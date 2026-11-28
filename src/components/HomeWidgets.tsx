import {memo,useEffect,useState} from 'react';
import {Heart,Play,RotateCw} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import {useNavigate} from 'react-router';
import {useConfig} from '../lib/config';
import {useLibrary} from '../lib/library';
import {usePlayer} from '../lib/player';
import {usePinned} from '../lib/pinned';
import {useRecent} from '../lib/recent';
import {useSharedPlaylists} from '../lib/community';
import {useYoxiumAuth} from '../lib/yoxiumAuth';
import {ipc} from '../lib/ipc';
import {listeningTotal,type ListenStats} from '../lib/listenStats';
import type {HomeWidget} from '../lib/homeWidgets';
import type {PlaylistDetail,PlaylistMeta,Track,YtHomeSection} from '../lib/types';
import {WavePanel} from './WavePanel';
import {Cover} from './Cover';
import {TrackCard} from './TrackCard';
import {CenteredSpinner} from './Spinner';
import {ErrorNote} from './EmptyState';

const trackCache=new Map<string,{expires:number;tracks:Track[]}>();
const pending=new Map<string,Promise<Track[]>>();
async function widgetTracks(key:string,request:()=>Promise<Track[]>,force=false){
 const cached=trackCache.get(key);if(!force&&cached&&cached.expires>Date.now())return cached.tracks;
 const shared=pending.get(key);if(shared)return shared;
 const promise=request().then(tracks=>{trackCache.delete(key);trackCache.set(key,{tracks,expires:Date.now()+60_000});while(trackCache.size>24)trackCache.delete(trackCache.keys().next().value!);return tracks;}).finally(()=>{if(pending.get(key)===promise)pending.delete(key);});
 pending.set(key,promise);return promise;
}
function Tracks({tracks,limit,context}:{tracks:Track[];limit:number;context:string}){
 const playQueue=usePlayer(s=>s.playQueue);
 return <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">{tracks.slice(0,limit).map((track,i)=><TrackCard key={`${track.provider}:${track.id}`} track={track} onPlay={()=>playQueue(tracks,i,context)}/>)}</div>;
}
function Playlists({playlists,limit}:{playlists:PlaylistMeta[];limit:number}){
 const navigate=useNavigate();const {t}=useTranslation();
 return <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">{playlists.slice(0,limit).map(p=><button key={`${p.provider}:${p.id}`} onClick={()=>navigate(`/playlist/${p.provider}/${p.id}`)} className="flex min-w-0 flex-col gap-3 rounded-xl border border-white/5 glass-surface bg-surface-1 p-3 text-left hover:bg-surface-2"><Cover src={p.cover} className="aspect-square h-auto w-full"/><span className="truncate text-sm font-semibold">{p.title}</span><span className="text-xs text-text-3">{p.trackCount} {t('home.tracks')}</span></button>)}</div>;
}
function RemoteTracks({widget}:{widget:HomeWidget}){
 const {t}=useTranslation();const feed=useLibrary(s=>s.feed);const tokens=useConfig(s=>`${s.config.yandexToken??''}:${s.config.soundcloudToken??''}:${s.config.spotifyToken??''}`);
 const [state,setState]=useState<{key:string;tracks:Track[]|null;error:boolean}>({key:'',tracks:null,error:false});const [attempt,setAttempt]=useState(0);
 const key=`${widget.kind}:${widget.genre}:${widget.playlist?.provider??''}:${widget.playlist?.id??''}:${tokens}`;
 useEffect(()=>{
  if(widget.kind==='chart'&&widget.genre==='all')return;
  if(widget.kind==='playlist'&&!widget.playlist)return;
  let alive=true;setState({key,tracks:null,error:false});
  const request=()=>widget.kind==='playlist'?ipc<PlaylistDetail>('get_playlist',{provider:widget.playlist!.provider,id:widget.playlist!.id}).then(d=>d.tracks):ipc<Track[]>('soundcloud_chart_genre',{genre:widget.genre,limit:40});
  void widgetTracks(key,request,attempt>0).then(tracks=>{if(alive)setState({key,tracks,error:false});}).catch(()=>{if(alive)setState({key,tracks:null,error:true});});
  return()=>{alive=false;};
 },[key,attempt,widget.kind,widget.genre,widget.playlist]);
 if(widget.kind==='playlist'&&!widget.playlist)return <p className="text-sm text-text-3">{t('widgets.choosePlaylist')}</p>;
 const tracks=widget.kind==='chart'&&widget.genre==='all'?(feed?.soundcloudChart??[]):state.key===key?state.tracks:null;
 if(state.key===key&&state.error)return <ErrorNote message={t('common.error')} onRetry={()=>setAttempt(a=>a+1)}/>;
 if(!tracks)return <CenteredSpinner/>;
 return tracks.length?<Tracks tracks={tracks} limit={widget.limit} context={widget.kind==='playlist'?widget.playlist!.title:`SoundCloud Chart (${widget.genre})`}/>:<p className="text-sm text-text-3">{t('widgets.noTracks')}</p>;
}
function Activity(){
 const {t,i18n}=useTranslation();const navigate=useNavigate();const [stats,setStats]=useState<ListenStats|null>(null);
 useEffect(()=>{let alive=true;void ipc<ListenStats>('stats_get').then(s=>{if(alive)setStats(s);}).catch(()=>{});return()=>{alive=false;};},[]);
 return <button onClick={()=>navigate('/stats')} className="w-full rounded-xl border border-white/10 glass-surface bg-surface-1 p-5 text-left hover:bg-surface-2"><span className="block text-text-2 text-sm">{t('stats.totalHours')}</span><span className="mt-2 block text-3xl font-semibold tabular-nums">{stats?(listeningTotal(stats)/3600).toFixed(1):'—'} {i18n.language==='ru'?'ч':'h'}</span><span className="mt-3 block text-xs text-text-3">{t('nav.stats')}</span></button>;
}
function SavedTracks({kind,limit}:{kind:'recent'|'pinned';limit:number}){
 const {t}=useTranslation();const recent=useRecent(s=>s.tracks);const pins=usePinned(s=>s.tracks);const load=useRecent(s=>s.load);
 useEffect(()=>{if(kind==='recent')void load();},[kind,load]);
 const tracks=kind==='recent'?recent:pins;
 return tracks.length?<Tracks tracks={tracks} limit={limit} context={t(`widgets.types.${kind}`)}/>:<p className="text-sm text-text-3">{t('widgets.noTracks')}</p>;
}
function YtRecommendationsWidget({limit}:{limit:number}){
 const {t}=useTranslation();
 const [sections,setSections]=useState<YtHomeSection[]>([]);
 const [selectedIdx,setSelectedIdx]=useState(0);
 const [loading,setLoading]=useState(true);
 const fetchSections=()=>{
  setLoading(true);
  void ipc<YtHomeSection[]>("ytmusic_home_sections").then(res=>{
    setSections(res||[]);
    setLoading(false);
  }).catch(()=>{setLoading(false);});
 };
 useEffect(()=>{fetchSections();},[]);
 if(loading&&!sections.length)return <CenteredSpinner/>;
 if(!sections.length)return <p className="text-sm text-text-3">{t('widgets.noTracks')}</p>;
 const currentSection = sections[selectedIdx] || sections[0];
 return (
   <div className="flex flex-col gap-3">
     <div className="flex items-center justify-between gap-2 overflow-x-auto scrollbar-none pb-1">
       <div className="flex items-center gap-1.5">
         {sections.map((sec,idx)=>(
           <button
             key={sec.title}
             onClick={()=>setSelectedIdx(idx)}
             className={`h-7 rounded-lg px-2.5 text-xs font-semibold raised transition-colors whitespace-nowrap ${
               selectedIdx===idx ? "bg-text-1 text-black font-bold" : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1"
             }`}
           >
             {sec.title}
           </button>
         ))}
       </div>
       <button onClick={fetchSections} title={t("common.refresh","Refresh")} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-text-3 hover:text-text-1">
         <RotateCw size={13} className={loading?"animate-spin":""}/>
       </button>
     </div>
     <Tracks tracks={currentSection.items} limit={limit} context={`YouTube Music: ${currentSection.title}`}/>
   </div>
 );
}

export const HomeWidgetContent=memo(function HomeWidgetContent({widget}:{widget:HomeWidget}){
 const {t}=useTranslation();const feed=useLibrary(s=>s.feed);const token=useConfig(s=>s.config.yandexToken);const name=useYoxiumAuth(s=>s.user?.displayName||s.user?.username||'User');const navigate=useNavigate();
 const imported=useSharedPlaylists(s=>s.playlists);const loadImported=useSharedPlaylists(s=>s.load);
 useEffect(()=>{if(widget.kind==='playlists')void loadImported().catch(()=>{});},[widget.kind,loadImported]);
 if(widget.kind==='welcome')return <h1 className="font-syncopate uppercase text-xl md:text-2xl font-bold tracking-[.14em] break-words">{widget.title||t('home.welcome',{name})}</h1>;
 if(widget.kind==='connection')return !token?<div className="rounded-xl border border-white/10 glass-surface bg-surface-1 p-5"><p className="text-sm text-text-2">{t('home.connectHint')}</p><button onClick={()=>navigate('/settings')} className="mt-3 rounded-lg bg-surface-2 px-3 py-2 text-sm">{t('nav.connectYandex')}</button></div>:null;
 if(widget.kind==='wave'||widget.kind==='stations')return token?<WavePanel part={widget.kind==='wave'?'wave':'stations'} modes={widget.stationModes} fullWidth={widget.size==='wide'}/>:<p className="text-sm text-text-3">{t('nav.connectYandex')}</p>;
 if(widget.kind==='activity')return <Activity/>;
 if(widget.kind==='recent'||widget.kind==='pinned')return <SavedTracks kind={widget.kind} limit={widget.limit}/>;
 if(widget.kind==='chart'||widget.kind==='playlist')return <RemoteTracks widget={widget}/>;
 if(widget.kind==='stream')return (feed?.soundcloudStream?.length??0)>0?<Tracks tracks={feed!.soundcloudStream!} limit={widget.limit} context="SoundCloud Feed"/>:<p className="text-sm text-text-3">{t('widgets.noTracks')}</p>;
 if(widget.kind==='deezer_chart')return (feed?.deezerChart?.length??0)>0?<Tracks tracks={feed!.deezerChart!} limit={widget.limit} context="Deezer Chart"/>:<p className="text-sm text-text-3">{t('widgets.noTracks')}</p>;
 if(widget.kind==='yt_recommendations')return <YtRecommendationsWidget limit={widget.limit}/>;
 if(widget.kind==='playlists'){const lists=[...imported,...(feed?.yandex?.playlists??[]),...(feed?.soundcloudPlaylists??[]),...(feed?.spotifyPlaylists??[]),...(feed?.deezerPlaylists??[]),...(feed?.vkPlaylists??[])];return lists.length?<Playlists playlists={lists} limit={widget.limit}/>:<p className="text-sm text-text-3">{t('widgets.noPlaylists')}</p>;}
 return <button onClick={()=>navigate('/liked')} className="flex w-full items-center gap-4 rounded-xl border border-white/10 glass-surface bg-surface-1 p-5 text-left hover:bg-surface-2"><div className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-accent"><Heart size={24} fill="currentColor"/></div><span className="min-w-0"><span className="block text-sm font-semibold">{t('home.likedSongs')}</span><span className="mt-1 block text-xs text-text-3">{t('widgets.openCollection')}</span></span><Play size={16} className="ml-auto text-text-3"/></button>;
});
