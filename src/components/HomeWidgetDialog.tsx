import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {X} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import {WIDGET_KINDS,SC_GENRES,newWidget,type HomeWidget} from '../lib/homeWidgets';
import {ipc} from "../lib/ipc";
import type {HomeFeed} from "../lib/types";
import {useLibrary} from '../lib/library';
import {usePinned} from '../lib/pinned';
import {WaveStationSettings} from './WaveStationSettings';
import {cn} from '../lib/format';
import {useSharedPlaylists} from '../lib/community';
export function HomeWidgetDialog({widget,onSave,onClose}:{widget:HomeWidget|null;onSave:(widget:HomeWidget)=>void;onClose:()=>void}){
 const {t}=useTranslation();const [draft,setDraft]=useState(()=>widget??newWidget('wave'));const feed=useLibrary(s=>s.feed);const [catalog,setCatalog]=useState<HomeFeed|null>(null);const pinned=usePinned(s=>s.playlists);
 const source=catalog??feed;
 const imported=useSharedPlaylists(s=>s.playlists);const loadImported=useSharedPlaylists(s=>s.load);
 useEffect(()=>{if(draft.kind==='playlist')void loadImported().catch(()=>{});},[draft.kind,loadImported]);
 useEffect(()=>{if(draft.kind!=="playlist")return;let alive=true;void ipc<HomeFeed>("home_feed",{widgets:[newWidget("playlists","picker")]}).then(value=>{if(alive)setCatalog(value);}).catch(()=>{});return()=>{alive=false;};},[draft.kind]);
 const playlists=[...pinned,...imported,...(draft.playlist?[draft.playlist]:[]),...(source?.yandex?.playlists??[]),...(source?.soundcloudPlaylists??[]),...(source?.spotifyPlaylists??[]),...(source?.deezerPlaylists??[]),...(source?.vkPlaylists??[])].filter((p,i,a)=>a.findIndex(x=>x.provider===p.provider&&x.id===p.id)===i);
 const update=(partial:Partial<HomeWidget>)=>setDraft(d=>({...d,...partial}));
 const range='h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent';
 const genreIndex=Math.max(0,SC_GENRES.indexOf(draft.genre));
 const playlistIndex=draft.playlist?playlists.findIndex(p=>p.provider===draft.playlist!.provider&&p.id===draft.playlist!.id)+1:0;
 const playlistLabel=draft.playlist?`${draft.playlist.title} · ${draft.playlist.provider}`:t('widgets.choosePlaylist');
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[onClose]);
 const input='w-full rounded-lg border border-white/10 bg-surface-2 px-3 py-2 text-sm text-text-1 outline-none focus:border-white/25';
 return createPortal(<div className="fixed inset-0 z-50 grid place-items-center dialog-backdrop p-4 backdrop-in" onClick={onClose}><form role="dialog" aria-modal="true" aria-label={t(widget?'widgets.configure':'widgets.add')} onSubmit={e=>{e.preventDefault();onSave(draft);}} onClick={e=>e.stopPropagation()} className="dialog-surface cover-enter max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/10 p-5 shadow-2xl">
 <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{t(widget?'widgets.configure':'widgets.add')}</h2><button type="button" aria-label={t('common.close')} onClick={onClose} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-surface-2"><X size={18}/></button></div>
 {!widget&&<div className="mt-4 grid grid-cols-2 gap-2">{WIDGET_KINDS.filter(kind=>kind!=='wave').map(kind=><button type="button" key={kind} onClick={()=>setDraft({...newWidget(kind,draft.id)})} className={cn('rounded-md border px-3 py-2.5 text-left text-sm',draft.kind===kind?'border-accent/40 bg-accent/10 text-accent':'border-white/10 text-text-2 hover:text-text-1')}>{t(`widgets.types.${kind}`)}</button>)}</div>}
 <label className="mt-4 block text-xs text-text-3">{t('widgets.title')}<input autoFocus value={draft.title} onChange={e=>update({title:e.target.value})} maxLength={120} placeholder={t(`widgets.types.${draft.kind}`)} className={cn(input,'mt-1.5')}/></label>
 <div className="mt-4 flex items-center justify-between gap-3"><span className="text-sm text-text-2">{t('widgets.width')}</span><div className="flex gap-1 rounded-lg bg-surface-2 p-1">{(['compact','wide'] as const).map(size=><button type="button" key={size} onClick={()=>update({size})} className={cn('rounded-md px-3 py-1.5 text-xs',draft.size===size?'bg-text-1 text-black':'text-text-2')}>{t(`widgets.${size}`)}</button>)}</div></div>
 {['chart','stream','pinned','recent','playlists','playlist'].includes(draft.kind)&&<label className="mt-4 flex flex-col gap-2"><span className="flex justify-between text-xs text-text-2"><span>{t('widgets.limit')}</span><span className="tabular-nums text-text-1">{draft.limit}</span></span><input aria-label={t('widgets.limit')} type="range" min={1} max={40} step={1} value={draft.limit} onChange={e=>update({limit:Number(e.target.value)})} className={range}/></label>}
 {draft.kind==='chart'&&<label className="mt-4 flex flex-col gap-2"><span className="flex justify-between gap-3 text-xs text-text-2"><span>{t('widgets.genre')}</span><span className="text-text-1">{draft.genre==='all'?t('common.all'):draft.genre}</span></span><input aria-label={t('widgets.genre')} aria-valuetext={draft.genre==='all'?t('common.all'):draft.genre} type="range" min={0} max={SC_GENRES.length-1} step={1} value={genreIndex} onChange={e=>update({genre:SC_GENRES[Number(e.target.value)]})} className={range}/></label>}
 {draft.kind==='playlist'&&<label className="mt-4 flex flex-col gap-2"><span className="text-xs text-text-2">{t('widgets.choosePlaylist')}</span><span className="break-words text-sm text-text-1">{playlistLabel}</span><input aria-label={t('widgets.choosePlaylist')} aria-valuetext={playlistLabel} type="range" min={0} max={Math.max(1,playlists.length)} step={1} disabled={!playlists.length} value={Math.max(0,playlistIndex)} onChange={e=>update({playlist:playlists[Number(e.target.value)-1]??null})} className={cn(range,'disabled:cursor-default disabled:opacity-40')}/>{!playlists.length&&<span className="text-xs text-text-3">{t('widgets.noPlaylists')}</span>}</label>}
 {draft.kind==='stations'&&<WaveStationSettings value={draft.stationModes} onChange={stationModes=>update({stationModes})}/>}
 <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-text-2 hover:bg-surface-2">{t('common.cancel')}</button><button type="submit" className="rounded-lg bg-text-1 px-4 py-2 text-sm font-semibold text-black">{t('common.save')}</button></div>
 </form></div>,document.body);
}
