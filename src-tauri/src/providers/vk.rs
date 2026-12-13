use crate::models::{ArtistRef, PlaylistDetail, PlaylistMeta, Track};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::Arc;
use std::collections::HashMap;
use tokio::sync::Mutex;

const VK: &str = "https://vk.com";
const VK_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VkUser { pub id: u64, pub name: String, pub photo: Option<String> }

#[derive(Clone)]
pub struct VkProvider {
    http: reqwest::Client,
    cookie: Arc<Mutex<Option<String>>>,
    user_id: Arc<Mutex<Option<u64>>>,
    user: Arc<Mutex<Option<VkUser>>>,
    audio_hashes: Arc<Mutex<HashMap<String, (String, String, String)>>>,
}

impl VkProvider {
    pub fn new(http: reqwest::Client, cookie: Option<String>, user_id: Option<u64>) -> Self {
        Self { http, cookie: Arc::new(Mutex::new(cookie)), user_id: Arc::new(Mutex::new(user_id)), user: Arc::new(Mutex::new(None)), audio_hashes: Arc::new(Mutex::new(HashMap::new())) }
    }
    pub async fn set_session(&self, cookie: Option<String>, user_id: Option<u64>) {
        *self.cookie.lock().await = cookie; *self.user_id.lock().await = user_id; *self.user.lock().await = None; self.audio_hashes.lock().await.clear();
    }
    pub async fn get_cookie(&self) -> Option<String> { self.cookie.lock().await.clone() }
    pub async fn get_user_id(&self) -> Option<u64> { *self.user_id.lock().await }
    pub async fn get_user(&self) -> Option<VkUser> { self.user.lock().await.clone() }

    async fn web_request(&self, url: &str, form: Option<&[(&str, String)]>) -> Result<String, String> {
        let cookie = self.cookie.lock().await.clone().ok_or("VK: войдите через встроенное окно")?;
        let req = match form { Some(form) => self.http.post(url).form(form), None => self.http.get(url) };
        let response = req.header("User-Agent", VK_UA).header(reqwest::header::COOKIE, cookie)
            .header("Origin", VK).header("Referer", format!("{VK}/audio"))
            .header("X-Requested-With", "XMLHttpRequest").send().await.map_err(|e| format!("VK request failed: {e}"))?;
        let status = response.status();
        let body = response.text().await.map_err(|e| e.to_string())?;
        if !status.is_success() { return Err(format!("VK вернул HTTP {status}")); }
        Ok(body)
    }
    async fn post_audio(&self, form: &[(&str, String)]) -> Result<Value, String> {
        let body = self.web_request(&format!("{VK}/al_audio.php"), Some(form)).await?;
        parse_ajax_json(&body)
            .map_err(|_| "VK вернул неожиданный ответ. Возможно, сессия истекла".into())
    }
    async fn post_player_audio(&self, form: &[(&str, String)]) -> Result<Value, String> {
        // VK's web audio actions are handled by al_audio.php. Posting these
        // forms to /audio returns the page shell, which looks like an empty library.
        let body = self.web_request(&format!("{VK}/al_audio.php"), Some(form)).await?;
        parse_ajax_json(&body).map_err(|_| format!("VK audio endpoint returned a non-JSON response: {}", body.chars().take(240).collect::<String>()))
    }
    async fn reload_audio_by_ids(&self, ids: &str) -> Result<Value, String> {
        // VK's web player resolves playable URLs through the mobile audio
        // endpoint. The desktop endpoint can return the list rows without
        // stream URLs for newer accounts.
        let mobile_form = vec![("act", "reload_audio".into()), ("ids", ids.into())];
        if let Ok(body) = self.web_request("https://m.vk.com/audio", Some(&mobile_form)).await {
            if let Ok(value) = parse_ajax_json(&body) {
                if parse_reloaded_tracks(&value).iter().any(|track|track.stream_ref["url"].as_str().is_some_and(|url|!url.is_empty())) { return Ok(value); }
            }
        }
        let desktop_form = vec![("al", "1".into()), ("act", "reload_audio".into()), ("ids", ids.into())];
        let body = self.web_request(&format!("{VK}/al_audio.php"), Some(&desktop_form)).await?;
        let value = parse_ajax_json(&body).map_err(|_| "VK не вернул данные потока аудио".to_string())?;
        if !parse_reloaded_tracks(&value).iter().any(|track|track.stream_ref["url"].as_str().is_some_and(|url|!url.is_empty())) {
            return Err("VK не вернул аудио по этому идентификатору".into());
        }
        Ok(value)
    }
    pub async fn validate_session(&self, cookie: &str) -> Result<VkUser, String> {
        let cookie = cookie.trim();
        if !cookie.split(';').any(|p| p.trim().starts_with("remixsid=")) { return Err("Сессия VK не найдена. Войдите в аккаунт и попробуйте снова".into()); }
        let html = self.http.get(format!("{VK}/audio")).header("User-Agent", VK_UA).header(reqwest::header::COOKIE, cookie)
            .send().await.map_err(|e| e.to_string())?.text().await.map_err(|e| e.to_string())?;
        if html.contains("login?act=") || html.contains("ВКонтакте | Добро пожаловать") { return Err("Сессия VK истекла. Войдите снова".into()); }
        let id_from_cookie = cookie.split(';').find_map(|p| { let (k,v)=p.trim().split_once('=')?; matches!(k,"remix_userid"|"remix_user_id").then(||v.parse().ok()).flatten() });
        let id_from_html = regex::Regex::new(r#"(?:"id"|\bid)\s*[:=]\s*"?(\d{3,})"?"#).ok().and_then(|r| r.captures(&html)).and_then(|c| c.get(1)).and_then(|m| m.as_str().parse().ok());
        let id = id_from_cookie.or(id_from_html).ok_or("Не удалось определить ID аккаунта VK")?;
        let user = VkUser { id, name: format!("VK · {id}"), photo: None };
        *self.cookie.lock().await = Some(cookie.to_string()); *self.user_id.lock().await = Some(id); *self.user.lock().await = Some(user.clone());
        Ok(user)
    }
    async fn load_list(&self, owner: u64, playlist: &str, offset: u32) -> Result<(Vec<Value>, bool), String> {
        let form = vec![("al","1".into()),("act","load_section".into()),("owner_id",owner.to_string()),("playlist_id",playlist.into()),("offset",offset.to_string()),("type","playlist".into()),("access_hash",String::new()),("is_loading_all","1".into())];
        let value = self.post_player_audio(&form).await?;
        let rows = find_list(&value).ok_or_else(|| format!("VK не вернул список аудио (ответ: {})", value.to_string().chars().take(240).collect::<String>()))?;
        let more = value["data"][0]["hasMore"].as_bool()
            .or_else(|| value["data"][0]["has_more"].as_bool())
            .unwrap_or(rows.len() >= 2000);
        Ok((rows, more))
    }
    async fn reload(&self, rows: &[Value]) -> Result<Vec<Track>, String> {
        let mut tracks = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for row in rows {
            let Some(a) = row.as_array() else { continue };
            let metadata = find_stream_metadata(row);
            let empty_meta = serde_json::Map::new();
            let Some(mut track) = parse_streamed_row(a, metadata.as_ref().unwrap_or(&empty_meta)) else { continue };

            // Legacy rows carry hashes for reload_audio and like actions.
            // Newer web rows can omit these, so playback also has an ID-only
            // reload fallback in resolve_stream().
            if let Some(raw) = a.get(13).and_then(Value::as_str) {
                if serde_json::from_str::<Value>(raw).is_err() {
                    let hashes = raw.split('/').collect::<Vec<_>>();
                    if hashes.len() > 5 && !hashes[2].is_empty() && !hashes[5].is_empty() {
                        let audio_id = as_text(a.first());
                        let owner_id = as_text(a.get(1));
                        let key = format!("{owner_id}_{audio_id}");
                        self.audio_hashes.lock().await.insert(key, (
                            hashes[2].to_string(),
                            hashes.get(3).unwrap_or(&"").to_string(),
                            as_text(a.get(20).filter(|v| !v.is_null())),
                        ));
                        track.stream_ref["reload_id"] = json!(format!("{owner_id}_{audio_id}_{}_{}", hashes[2], hashes[5]));
                    }
                }
            }
            if seen.insert(track.id.clone()) {
                tracks.push(track);
            }
        }
        Ok(tracks)
    }
    pub async fn search(&self, query: &str, count: u32, offset: u32) -> Result<Vec<Track>, String> {
        let uid=self.user_id.lock().await.unwrap_or(0);
        let form=vec![("al","1".into()),("act","section".into()),("claim","0".into()),("is_layer","0".into()),("owner_id",uid.to_string()),("section","search".into()),("q",query.into())];
        let value=self.post_audio(&form).await?; let rows=find_list(&value).ok_or("VK search returned no audio list")?;
        let rows=rows.into_iter().skip(offset as usize).take(count as usize).collect::<Vec<_>>(); self.reload(&rows).await
    }
    pub async fn user_audio(&self,count:u32,offset:u32)->Result<Vec<Track>,String>{let uid=self.user_id.lock().await.unwrap_or(0);let(rows,_)=self.load_list(uid,"-1",offset).await?;let mut tracks=self.reload(&rows.into_iter().take(count as usize).collect::<Vec<_>>()).await?;for t in &mut tracks{t.liked=true;}Ok(tracks)}
    pub async fn all_user_audio(&self)->Result<Vec<Track>,String>{let uid=self.user_id.lock().await.unwrap_or(0);let mut out=Vec::new();let mut offset=0;let mut seen=std::collections::HashSet::new();loop{let(rows,more)=self.load_list(uid,"-1",offset).await?;let n=rows.len();if n==0{break}let page=self.reload(&rows).await?;if page.is_empty(){return Err(format!("VK вернул {n} аудиозаписей, но строки не удалось разобрать ({})",describe_vk_row(&rows[0])))}for mut t in page{t.liked=true;if seen.insert(t.id.clone()){out.push(t)}}if !more||out.len()>=20000{break}offset+=n as u32;}out.truncate(20000);Ok(out)}
    pub async fn user_playlists(&self,count:u32,offset:u32)->Result<Vec<PlaylistMeta>,String>{let uid=self.user_id.lock().await.unwrap_or(0);let html=self.web_request(&format!("{VK}/audio?act=audio_playlists{uid}&offset={offset}"),None).await?;let re=regex::Regex::new(r#"(?s)audioPlaylistsPage__item.*?audio_playlist(-?\d+)_(\d+).*?audioPlaylistsPage__title[^>]*>(.*?)</[^>]+>"#).unwrap();Ok(re.captures_iter(&html).take(count as usize).map(|c|PlaylistMeta{id:format!("{}_{}",&c[1],&c[2]),provider:"vk".into(),title:clean_html(&c[3]),track_count:0,cover:None}).collect())}
    pub async fn playlist(&self,id:&str)->Result<PlaylistDetail,String>{let(owner,pid)=id.split_once('_').ok_or("Invalid VK playlist ID")?;let owner=owner.parse::<u64>().unwrap_or(0);let(rows,_)=self.load_list(owner,pid,0).await?;let tracks=self.reload(&rows).await?;Ok(PlaylistDetail{meta:PlaylistMeta{id:id.into(),provider:"vk".into(),title:format!("VK playlist {pid}"),track_count:tracks.len() as u64,cover:None},tracks})}
    pub async fn add_like(&self,audio_id:&str,owner_id:&str)->Result<(),String>{let key=format!("{owner_id}_{audio_id}");let hashes=self.audio_hashes.lock().await.get(&key).cloned().ok_or("VK: сначала обновите список треков")?;let form=vec![("act","add_audio".into()),("al","1".into()),("aid",audio_id.into()),("oid",owner_id.into()),("hash",hashes.0)];let _=self.post_audio(&form).await?;Ok(())}
    pub async fn remove_like(&self,audio_id:&str,owner_id:&str)->Result<(),String>{let key=format!("{owner_id}_{audio_id}");let hashes=self.audio_hashes.lock().await.get(&key).cloned().ok_or("VK: сначала обновите список треков")?;let form=vec![("act","delete_audio".into()),("al","1".into()),("aid",audio_id.into()),("oid",owner_id.into()),("hash",hashes.1),("restore","1".into()),("track_code",hashes.2)];let _=self.post_audio(&form).await?;Ok(())}
    pub async fn resolve_stream(&self, stream_ref: &Value, sc: &crate::providers::soundcloud::SoundCloud) -> Result<String, String> {
        let user_id = self.user_id.lock().await.unwrap_or(0);
        let mut url = stream_ref["url"].as_str().unwrap_or("").to_string();
        if url.contains("audio_api_unavailable") {
            url = decode_audio_api_url(&url, user_id).unwrap_or_default();
        }
        if url.is_empty() {
            let owner = stream_ref["owner_id"].as_str().unwrap_or("");
            let audio = stream_ref["audio_id"].as_str().unwrap_or("");
            if owner.is_empty() || audio.is_empty() {
                return Err("VK не вернул ссылку воспроизведения для трека".into());
            }
            let track_id=stream_ref["track_id"].as_str().unwrap_or("");
            let mut ids=vec![
                stream_ref["reload_id"].as_str().map(str::to_string).unwrap_or_default(),
                format!("{owner}_{audio}"),
                format!("{audio}_{owner}"),
            ];
            ids.retain(|candidate|!candidate.is_empty());
            ids.dedup();
            let mut resolved=None;
            for request_ids in ids {
                resolved=self.reload_audio_by_ids(&request_ids).await.ok()
                    .and_then(|value|parse_reloaded_tracks(&value).into_iter().find(|track|track.id==track_id))
                    .and_then(|track|track.stream_ref["url"].as_str().filter(|url|!url.is_empty()).map(str::to_string));
                if resolved.is_some(){break;}
            }
            url = resolved.filter(|candidate| !candidate.is_empty())
                .ok_or("VK не смог получить поток для этого трека. Попробуйте ещё раз позже")?;
            if url.contains("audio_api_unavailable") {
                url = decode_audio_api_url(&url, user_id).unwrap_or_default();
            }
            if url.is_empty() {
                return Err("VK вернул поток, который не удалось расшифровать".into());
            }
        }
        if url.contains(".m3u8") {
            sc.resolve_hls(&url, stream_ref["track_id"].as_str().unwrap_or("")).await
        } else {
            Ok(url)
        }
    }
}

fn parse_ajax_json(body:&str)->Result<Value,serde_json::Error>{
    let text=body.trim().trim_start_matches("<!--").trim_end_matches("-->").trim().trim_start_matches("<!>").trim();
    serde_json::from_str(text)
}
fn parse_streamed_row(row:&[Value],meta:&serde_json::Map<String,Value>)->Option<Track>{
    let id=as_text(row.first()); let owner=as_text(row.get(1));
    if id.is_empty() || owner.is_empty() { return None; }
    let url=find_audio_url(&Value::Object(meta.clone()))
        .or_else(||row.get(2).and_then(Value::as_str).filter(|url|url.starts_with("http")).map(str::to_string))
        .map(|url|clean_html(&url)).unwrap_or_default();
    let title=clean_html(row.get(3).and_then(Value::as_str).unwrap_or(""));
    let artist=clean_html(row.get(4).and_then(Value::as_str).filter(|s|!s.is_empty()).or_else(||row.get(5).and_then(Value::as_str)).unwrap_or(""));
    let track_id=format!("{owner}_{id}");
    let duration=row.get(5).and_then(Value::as_u64).filter(|seconds|*seconds>0)
        .or_else(||row.get(6).and_then(Value::as_u64)).unwrap_or(0);
    let cover=find_string_field(&Value::Object(meta.clone()), &["cover", "cover_url", "photo_600", "photo_300", "thumb", "thumb_photo"])
        .or_else(||row.get(14).and_then(Value::as_str).and_then(first_cover_url))
        .or_else(||row.iter().find_map(|value|value.as_str().and_then(first_cover_url)));
    let liked=find_bool_field(&Value::Object(meta.clone()), "like").unwrap_or(false);
    Some(Track{id:track_id.clone(),provider:"vk".into(),title,artist:artist.clone(),album:None,duration_ms:duration*1000,cover,stream_ref:json!({"url":url,"track_id":track_id,"audio_id":id,"owner_id":owner}),liked,permalink:None,artist_id:None,artists:vec![ArtistRef{id:None,name:artist}],release_date:None})
}
fn find_stream_metadata(value:&Value)->Option<serde_json::Map<String,Value>>{
    fn walk(value:&Value, depth:u8)->Option<serde_json::Map<String,Value>>{
        if depth>32 { return None; }
        match value {
            Value::Object(map) => {
                if map.contains_key("audio_streams") { return Some(map.clone()); }
                map.values().find_map(|value|walk(value,depth+1))
            }
            Value::Array(items) => items.iter().find_map(|value|walk(value,depth+1)),
            Value::String(text) if text.trim_start().starts_with('{') || text.trim_start().starts_with('[') => {
                serde_json::from_str::<Value>(text).ok().and_then(|parsed|walk(&parsed,depth+1))
            }
            _ => None,
        }
    }
    // VK sometimes embeds the audio metadata as a JSON-encoded string inside
    // the positional track row instead of returning it as an object.
    walk(value,0)
}
fn find_audio_url(value:&Value)->Option<String>{
    match value {
        Value::Object(map) => {
            for key in ["url", "stream_url", "audio_url", "src"] {
                if let Some(url)=map.get(key).and_then(Value::as_str).filter(|url|url.starts_with("http")) { return Some(url.to_string()); }
            }
            map.values().find_map(find_audio_url)
        }
        Value::Array(items) => items.iter().find_map(find_audio_url),
        Value::String(text) if text.trim_start().starts_with('{') || text.trim_start().starts_with('[') => serde_json::from_str::<Value>(text).ok().and_then(|parsed|find_audio_url(&parsed)),
        _ => None,
    }
}
fn find_string_field(value:&Value,keys:&[&str])->Option<String>{
    match value {
        Value::Object(map) => {
            for key in keys { if let Some(text)=map.get(*key).and_then(Value::as_str).filter(|text|text.starts_with("http")){return Some(text.to_string())} }
            map.values().find_map(|value|find_string_field(value,keys))
        }
        Value::Array(items)=>items.iter().find_map(|value|find_string_field(value,keys)),
        _=>None,
    }
}
fn first_cover_url(value:&str)->Option<String>{
    let url=value.split(',').map(str::trim).find(|url|url.starts_with("https://")||url.starts_with("http://"))?;
    let lower=url.to_ascii_lowercase();
    let path=lower.split('?').next().unwrap_or(&lower);
    let looks_like_image=[".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", "/impg/", "/photo/"]
        .iter().any(|marker|path.contains(marker))
        || ["userapi.com", "vkuserphoto.ru", "mycdn.me"].iter().any(|host|lower.contains(host));
    let looks_like_audio=[".mp3", ".m3u8", "audio_api_unavailable", "/audios/"].iter().any(|marker|lower.contains(marker));
    (looks_like_image && !looks_like_audio).then(||url.to_string())
}
fn parse_reloaded_tracks(value:&Value)->Vec<Track>{
    fn walk(value:&Value, output:&mut Vec<Track>){
        match value {
            Value::Array(items)=>{
                if items.len()>5 && items.first().is_some_and(|id|!id.is_array()&&!id.is_object())
                    && items.get(1).is_some_and(|owner|!owner.is_array()&&!owner.is_object())
                    && items.get(3).and_then(Value::as_str).is_some()
                {
                    let metadata=find_stream_metadata(value);
                    let empty_meta=serde_json::Map::new();
                    if let Some(track)=parse_streamed_row(items,metadata.as_ref().unwrap_or(&empty_meta)){
                        if !track.title.is_empty() || !track.artist.is_empty(){output.push(track);}
                    }
                } else {
                    for item in items { walk(item,output); }
                }
            }
            Value::Object(map)=>for item in map.values(){walk(item,output)},
            Value::String(text) if text.trim_start().starts_with('{')||text.trim_start().starts_with('[')=>{
                if let Ok(parsed)=serde_json::from_str::<Value>(text){walk(&parsed,output);}
            }
            _=>{}
        }
    }
    let mut tracks=Vec::new();
    walk(value,&mut tracks);
    tracks
}
fn find_bool_field(value:&Value,key:&str)->Option<bool>{
    match value {
        Value::Object(map)=>map.get(key).and_then(Value::as_bool).or_else(||map.values().find_map(|value|find_bool_field(value,key))),
        Value::Array(items)=>items.iter().find_map(|value|find_bool_field(value,key)),
        _=>None,
    }
}
fn describe_vk_row(row:&Value)->String{
    let Some(items)=row.as_array() else{return "строка не является массивом".into()};
    let metadata=find_stream_metadata(row);
    let stream_count=metadata.as_ref().and_then(|m|m.get("audio_streams")).and_then(Value::as_array).map(Vec::len).unwrap_or(0);
    let field_types=items.iter().enumerate().map(|(index,value)| {
        let kind=match value {
            Value::Null=>"null",
            Value::Bool(_)=>"bool",
            Value::Number(_)=>"num",
            Value::String(text)=>if serde_json::from_str::<Value>(text).is_ok(){"json-str"}else{"str"},
            Value::Array(_)=>"array",
            Value::Object(_)=>"object",
        };
        format!("{index}:{kind}")
    }).collect::<Vec<_>>().join(",");
    format!("полей: {}, метаданные аудио: {}, потоков: {}; типы полей: {field_types}",items.len(),metadata.is_some(),stream_count)
}
fn as_text(v:Option<&Value>)->String{v.map(|v|v.as_str().map(str::to_string).unwrap_or_else(||v.to_string())).unwrap_or_default()}
fn clean_html(s:&str)->String{
    let text=regex::Regex::new("<[^>]*>").unwrap().replace_all(s,"").replace("&amp;","&").replace("&quot;","\"").replace("&#39;", "'").replace("&lt;","<").replace("&gt;",">");
    regex::Regex::new(r"&#(x[0-9a-fA-F]+|[0-9]+);").unwrap().replace_all(&text,|caps:&regex::Captures|{
        let token=&caps[1];
        let number=if let Some(hex)=token.strip_prefix('x'){u32::from_str_radix(hex,16).ok()}else{token.parse::<u32>().ok()};
        number.and_then(char::from_u32).map(|c|c.to_string()).unwrap_or_else(||caps[0].to_string())
    }).trim().to_string()
}
fn find_list(v:&Value)->Option<Vec<Value>>{
    let known=v["data"][0]["list"].as_array().cloned()
        .or_else(||v["payload"][1][1]["playlist"]["list"].as_array().cloned())
        .or_else(||v["payload"][1][1]["playlists"][0]["list"].as_array().cloned());
    known.or_else(|| {
        fn walk(v:&Value)->Option<Vec<Value>> {
            if let Some(items)=v.as_array() {
                if items.iter().any(|item| item.as_array().is_some_and(|row| {
                    row.len()>5 && (find_stream_metadata(item).is_some() || row.get(13).is_some_and(|meta|meta.as_str().is_some() || meta["audio_streams"].is_array()))
                })) { return Some(items.clone()); }
                for item in items { if let Some(found)=walk(item) { return Some(found); } }
            } else if let Some(map)=v.as_object() {
                for item in map.values() { if let Some(found)=walk(item) { return Some(found); } }
            }
            None
        }
        walk(v)
    })
}
fn decode_audio_api_url(url:&str,user_id:u64)->Option<String>{
    let (encoded, extra)=url.split_once("?extra=")?; let (_,encoded_ops)=extra.split_once('#')?;
    let mut value=vk_decode64(encoded)?; let ops=vk_decode64(encoded_ops)?;
    for op in ops.split('\t').rev(){let mut parts=op.split('\u{000b}');match parts.next()?{"v"=>value=value.chars().rev().collect(),"r"=>{let shift=parts.next()?.parse::<usize>().ok()?;let abc="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMN0PQRSTUVWXYZO123456789+/=";let chars:Vec<char>=abc.chars().collect();value=value.chars().map(|ch|chars.iter().position(|v|v==&ch).map(|i|chars[(i+chars.len()*2-shift%chars.len())%chars.len()]).unwrap_or(ch)).collect();},"x"=>{let key=parts.next()?.chars().next()? as u32;value=value.chars().map(|ch|char::from_u32((ch as u32)^key).unwrap_or(ch)).collect();},"s"=>{let seed=parts.next()?.parse::<usize>().ok()?;value=vk_shuffle(&value,seed)?;},"i"=>{let seed=parts.next()?.parse::<usize>().ok()? ^ user_id as usize;value=vk_shuffle(&value,seed)?;},_=>return None}}
    Some(value)
}
fn vk_decode64(s:&str)->Option<String>{let abc="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMN0PQRSTUVWXYZO123456789+/=";let mut bits=0u32;let mut count=0u8;let mut out=Vec::new();for c in s.chars(){let n=abc.find(c)? as u32;bits=(bits<<6)|n;count+=6;if count>=8{count-=8;out.push(((bits>>count)&255) as u8);}}String::from_utf8(out).ok()}
fn vk_shuffle(input:&str,mut seed:usize)->Option<String>{let mut chars:Vec<char>=input.chars().collect();let n=chars.len();if n==0{return Some(String::new())}let mut order=Vec::with_capacity(n);for a in (0..n).rev(){seed=(n.wrapping_mul(a+1)^seed.wrapping_add(a))%n;order.push(seed);}order.reverse();for a in 1..n{let idx=*order.get(n-1-a)?;let temp=chars.get(a).copied()?;let displaced=std::mem::replace(chars.get_mut(idx)?,temp);chars[a]=displaced;}Some(chars.into_iter().collect())}

pub fn parse_vk_items(items:&Value)->Result<Vec<Track>,String>{let mut out=Vec::new();for it in items.as_array().cloned().unwrap_or_default(){let id=it["id"].to_string();let owner=it["owner_id"].to_string();let track_id=format!("{owner}_{id}");let artist=it["artist"].as_str().unwrap_or("").to_string();out.push(Track{id:track_id.clone(),provider:"vk".into(),title:it["title"].as_str().unwrap_or("").into(),artist:artist.clone(),album:it["album"]["title"].as_str().map(str::to_string),duration_ms:it["duration"].as_u64().unwrap_or(0)*1000,cover:it["album"]["thumb"]["photo_600"].as_str().map(str::to_string),stream_ref:json!({"url":it["url"].as_str().unwrap_or(""),"track_id":track_id,"audio_id":id,"owner_id":owner}),liked:false,permalink:None,artist_id:None,artists:vec![ArtistRef{id:None,name:artist}],release_date:None});}Ok(out)}
