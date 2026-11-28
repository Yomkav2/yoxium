use crate::models::Track;
use id3::{Tag, TagLike, Version, frame::{Picture, PictureType}};
use std::{io::Cursor, path::{Path, PathBuf}};

pub fn clean_title(title: &str) -> String {
    let mut value = title.trim();
    loop {
        let Some((stem, ext)) = value.rsplit_once('.') else { break };
        if !["mp3", "flac", "wav", "ogg", "m4a", "aac", "mp4", "opus"].iter().any(|e| ext.eq_ignore_ascii_case(e)) { break }
        value = stem.trim_end();
    }
    value.to_owned()
}

pub fn safe_name(name: &str) -> String {
    let value: String = name.chars().map(|c| if c.is_control() || "/\\:*?\"<>|".contains(c) { '_' } else { c }).collect();
    let value = value.trim().trim_end_matches(['.', ' ']);
    if value.is_empty() { return "Untitled".into() }
    let stem = value.split('.').next().unwrap_or("").to_uppercase();
    if ["CON", "PRN", "AUX", "NUL"].contains(&stem.as_str()) || (stem.len() == 4 && (stem.starts_with("COM") || stem.starts_with("LPT")) && stem.ends_with(|c: char| c.is_ascii_digit())) {
        format!("_{value}")
    } else { value.to_owned() }
}

pub fn provider_folder(provider: &str) -> &'static str {
    match provider {
        "soundcloud" => "SoundCloud",
        "yandex" => "Yandex Music",
        "spotify" => "Spotify",
        "deezer" => "Deezer",
        "ytmusic" => "YouTube Music",
        "vk" => "VK Music",
        _ => "Other",
    }
}

pub fn track_filename(track: &Track) -> String {
    let ext = if track.provider == "soundcloud" && track.stream_ref.get("protocol").and_then(|v| v.as_str()) == Some("hls") {
        "m4a"
    } else {
        "mp3"
    };
    format!("{} - {}.{ext}", safe_name(&track.artist), safe_name(&clean_title(&track.title)))
}

pub fn unique_path(dir: &Path, filename: &str) -> PathBuf {
    let base = dir.join(filename);
    if !base.exists() { return base }
    let name = Path::new(filename);
    let stem = name.file_stem().and_then(|s| s.to_str()).unwrap_or("Untitled");
    let ext = name.extension().and_then(|s| s.to_str()).unwrap_or("mp3");
    for n in 2.. {
        let path = dir.join(format!("{stem} ({n}).{ext}"));
        if !path.exists() { return path }
    }
    unreachable!()
}

pub fn cover_picture(data: Vec<u8>) -> Option<Picture> {
    let mime = if data.starts_with(&[0xff, 0xd8, 0xff]) { "image/jpeg" }
        else if data.starts_with(b"\x89PNG\r\n\x1a\n") { "image/png" } else { return None };
    Some(Picture { mime_type: mime.into(), picture_type: PictureType::CoverFront, description: String::new(), data })
}

pub fn tagged_audio(bytes: Vec<u8>, track: &Track, cover: Option<Picture>) -> Result<Vec<u8>, String> {
    let mut file = Cursor::new(bytes);
    let mut tag = Tag::read_from2(&mut file).unwrap_or_default();
    tag.set_title(clean_title(&track.title));
    tag.set_artist(&track.artist);
    if let Some(album) = &track.album { tag.set_album(album); }
    if let Some(cover) = cover { tag.remove_all_pictures(); tag.add_frame(cover); }
    file.set_position(0);
    if tag.write_to_file(&mut file, Version::Id3v23).is_err() {
        return Ok(file.into_inner());
    }
    Ok(file.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cleans_extensions_and_unsafe_names() {
        assert_eq!(clean_title("Метель.mp3.MP3 "), "Метель");
        assert_eq!(clean_title("Part.2"), "Part.2");
        assert_eq!(safe_name("CON"), "_CON");
        assert_eq!(safe_name("../song\n"), ".._song_");
        assert_eq!(safe_name(".."), "Untitled");
    }
    #[test]
    fn metadata_roundtrip_preserves_audio_and_existing_tags() {
        let audio = b"\xff\xfb\x90\x00audio payload";
        let mut original = Tag::new();
        original.set_genre("Rock");
        let mut data = Vec::new(); original.write_to(&mut data, Version::Id3v24).unwrap(); data.extend_from_slice(audio);
        let track: Track = serde_json::from_value(serde_json::json!({"id":"1","provider":"yandex","title":"Метель.mp3.mp3","artist":"Артист","album":"Альбом","streamRef":{}})).unwrap();
        let image = b"\x89PNG\r\n\x1a\ncover".to_vec();
        let result = tagged_audio(data, &track, cover_picture(image.clone())).unwrap();
        assert!(result.ends_with(audio));
        let tag = Tag::read_from2(Cursor::new(&result)).unwrap();
        assert_eq!(tag.title(), Some("Метель")); assert_eq!(tag.artist(), Some("Артист"));
        assert_eq!(tag.genre(), Some("Rock")); assert_eq!(tag.pictures().next().unwrap().data, image);
        let twice = tagged_audio(result, &track, None).unwrap();
        assert!(twice.ends_with(audio));
        assert_eq!(Tag::read_from2(Cursor::new(twice)).unwrap().pictures().count(), 1);
    }
}
