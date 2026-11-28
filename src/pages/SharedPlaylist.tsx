import {useEffect,useState} from 'react';
import {ArrowLeft,Download,Play,ExternalLink} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import {useNavigate,useParams} from 'react-router';
import {ipc} from '../lib/ipc';
import {openUrl} from '@tauri-apps/plugin-opener';
import {communityError,useSharedPlaylists} from '../lib/community';
import {useAlbums,useToast} from '../lib/albums';
import {usePlayer} from '../lib/player';
import type {SharedPreview} from '../lib/types';
import {Cover} from '../components/Cover';
import {TrackCollection} from '../components/TrackCollection';
import {CenteredSpinner} from '../components/Spinner';
import {ErrorNote} from '../components/EmptyState';

export function SharedPlaylist(){
 const {id=''}=useParams();const navigate=useNavigate();const {t}=useTranslation();
 const [detail,setDetail]=useState<SharedPreview|null>(null);const [error,setError]=useState<string|null>(null);const [attempt,setAttempt]=useState(0);const [busy,setBusy]=useState(false);
 const save=useSharedPlaylists(s=>s.importLink);const toast=useToast(s=>s.show);const playQueue=usePlayer(s=>s.playQueue);
 useEffect(()=>{let alive=true;setDetail(null);setError(null);void ipc<SharedPreview>('shared_fetch',{link:id}).then(result=>{if(alive)setDetail(result);}).catch(err=>{if(alive)setError(communityError(err));});return()=>{alive=false;};},[id,attempt]);
 const importPlaylist=async()=>{if(busy)return;setBusy(true);try{if(detail?.shared.kind==='album'){const album=await useAlbums.getState().importLink(id);toast(t('albums.imported'));navigate(`/album/${album.id}`);}else{const playlist=await save(id);toast(t('sharing.imported'));navigate(`/playlist/local/${playlist.id}`);}}catch(err){toast(t(communityError(err)));}finally{setBusy(false);}};
 if(error)return <ErrorNote message={t(error)} onRetry={()=>setAttempt(n=>n+1)}/>;
 if(!detail)return <CenteredSpinner/>;
 return <div className="flex flex-col gap-6 p-4 sm:p-6 fade-in"><button onClick={()=>navigate('/playlists')} className="flex w-fit items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-xs text-text-2"><ArrowLeft size={14}/>{t('common.back')}</button><header className="flex flex-col gap-5 sm:flex-row sm:items-end"><Cover src={detail.meta.cover} className="aspect-square w-32 sm:w-40"/><div className="flex min-w-0 flex-col gap-3"><h1 className="font-syncopate uppercase text-2xl font-bold tracking-wider break-words">{detail.meta.title}</h1>{detail.shared.author&&<button onClick={()=>void openUrl(detail.shared.author!.profileUrl)} className="flex w-fit items-center gap-2 text-sm text-text-2 hover:text-text-1">{detail.shared.author.name}<ExternalLink size={13}/></button>}<p className="text-sm text-text-2">{t('albums.trackCount',{count:detail.tracks.length})}</p><div className="flex flex-wrap gap-2"><button onClick={()=>playQueue(detail.tracks,0,detail.meta.title)} disabled={!detail.tracks.length} className="flex items-center gap-2 rounded-full bg-text-1 px-5 py-2 text-sm font-semibold text-black disabled:opacity-40"><Play size={15}/>{t('playlist.play')}</button><button onClick={()=>void importPlaylist()} disabled={busy} className="flex items-center gap-2 rounded-full border border-white/10 bg-surface-2 px-4 py-2 text-sm text-text-1 disabled:opacity-40"><Download size={15}/>{t(detail.shared.kind==='album'?'albums.saveAlbum':'sharing.savePlaylist')}</button></div></div></header><TrackCollection tracks={detail.tracks} onPlay={i=>playQueue(detail.tracks,i,detail.meta.title)}/></div>;
}

export function SharedPlaylistImport(){
 const {t}=useTranslation();const navigate=useNavigate();const toast=useToast(s=>s.show);const [link,setLink]=useState('');const [busy,setBusy]=useState(false);
 const open=async()=>{if(busy||!link.trim())return;setBusy(true);try{const detail=await ipc<SharedPreview>('shared_fetch',{link:link.trim()});navigate(`/shared/${detail.meta.id.replace(/^share-/,'')}`);}catch(error){toast(t(communityError(error)));}finally{setBusy(false);}};
 return <form onSubmit={event=>{event.preventDefault();void open();}} className="mx-auto flex max-w-md flex-col gap-5 p-6 fade-in"><h1 className="font-syncopate uppercase text-xl font-bold tracking-wider">{t('sharing.importLink')}</h1><label className="flex flex-col gap-2 text-sm text-text-2">{t('sharing.playlistLink')}<input autoFocus value={link} onChange={event=>setLink(event.target.value)} placeholder="https://yoxi-hub.fun/yoxium/liked/…" className="rounded-lg border border-white/10 bg-surface-2 px-3 py-2 text-sm text-text-1 outline-none focus:border-white/25"/></label><button type="submit" disabled={busy||!link.trim()} className="rounded-lg bg-text-1 px-4 py-2 text-sm font-semibold text-black disabled:opacity-40">{t('sharing.openPlaylist')}</button></form>;
}
