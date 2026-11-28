import {ArrowLeft,FolderPlus,Link2,Loader2,Pencil,Play,Trash2,ExternalLink} from 'lucide-react';
import {useEffect,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useNavigate,useParams} from 'react-router';
import {openUrl} from '@tauri-apps/plugin-opener';
import {useAlbums,useToast} from '../lib/albums';
import {usePlayer} from '../lib/player';
import {useYoxiumAuth} from '../lib/yoxiumAuth';
import {communityError} from '../lib/community';
import {AlbumCoverPicker} from '../components/AlbumCoverPicker';
import {OpenCodeSwitch} from '../components/OpenCodeSwitch';
import {EmptyState} from '../components/EmptyState';
import {TrackCollection} from '../components/TrackCollection';

const input='h-10 rounded-lg border border-white/10 bg-surface-2 px-3.5 text-sm text-text-1 outline-none placeholder:text-text-3 focus:border-white/25';
const secondary='flex w-fit items-center gap-2 rounded-full border border-white/10 bg-surface-2 px-4 py-2 text-sm text-text-1 transition-colors hover:bg-surface-3 disabled:cursor-default disabled:opacity-40';
export function NewAlbumPage(){
 const {t}=useTranslation();const navigate=useNavigate();const create=useAlbums(s=>s.create);const toast=useToast(s=>s.show);
 const [name,setName]=useState('');const [cover,setCover]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const submit=async()=>{if(!name.trim()||busy)return;setBusy(true);const album=await create(name.trim(),cover);setBusy(false);if(album){toast(t('albums.created',{name:album.name}));navigate(`/album/${album.id}`);}else toast(t('common.error'));};
 return <form onSubmit={e=>{e.preventDefault();void submit();}} className="mx-auto flex max-w-md flex-col gap-6 p-6 fade-in">
  <button type="button" onClick={()=>navigate('/')} className={secondary}><ArrowLeft size={14}/>{t('common.back')}</button>
  <h1 className="font-syncopate uppercase tracking-wider text-2xl font-bold">{t('albums.new')}</h1>
  <div className="flex flex-col gap-4 rounded-xl glass-surface border border-white/10 bg-surface-1 p-4">
   <label className="flex flex-col gap-1.5 text-sm text-text-2">{t('albums.name')}<input autoFocus maxLength={200} value={name} onChange={e=>setName(e.target.value)} placeholder={t('albums.namePlaceholder')} className={input}/></label>
   <label className="text-sm text-text-2">{t('albums.cover')} <span className="text-text-3">({t('common.optional')})</span></label>
   <AlbumCoverPicker value={cover} onChange={setCover}/>
   <button type="submit" disabled={busy||!name.trim()} className="flex h-10 items-center justify-center gap-2 rounded-lg bg-accent text-sm font-semibold text-white hover:bg-accent-strong disabled:opacity-40"><FolderPlus size={15}/>{t('albums.create')}</button>
  </div>
 </form>;
}
export function AlbumPage(){
 const {t}=useTranslation();const {id=''}=useParams();const navigate=useNavigate();
 const album=useAlbums(s=>s.albums.find(a=>a.id===id));const loaded=useAlbums(s=>s.loaded);const syncError=useAlbums(s=>s.syncErrors[id]);
 const toast=useToast(s=>s.show);const premium=useYoxiumAuth(s=>s.user?.hasPremium===true);const play=usePlayer(s=>s.playQueue);
 const [busy,setBusy]=useState(false);const [editing,setEditing]=useState(false);const [name,setName]=useState('');
 useEffect(()=>{setEditing(false);setBusy(false);},[id]);
 const act=async(fn:()=>Promise<void>,message?:string)=>{if(busy)return;setBusy(true);try{await fn();if(message)toast(t(message));}catch(error){toast(t(communityError(error)));}finally{setBusy(false);}};
 if(!album)return loaded?<EmptyState icon={FolderPlus} title={t('albums.notFound')} action={<button onClick={()=>navigate('/albums/new')} className={secondary}>{t('albums.new')}</button>}/>:null;
 const following=album.subscription?.enabled===true;
 const updateCover=(cover:string|null)=>act(async()=>{const current=useAlbums.getState().albums.find(a=>a.id===id);if(current)await useAlbums.getState().update(id,current.name,cover);});
 const saveName=()=>act(async()=>{const current=useAlbums.getState().albums.find(a=>a.id===id);await useAlbums.getState().update(id,name,current?.cover);setEditing(false);});
 return <div className="flex flex-col gap-6 p-4 sm:p-6 fade-in">
  <button onClick={()=>navigate('/')} className={secondary}><ArrowLeft size={14}/>{t('common.back')}</button>
  <header className="flex flex-col items-start gap-5 sm:flex-row sm:items-end">
   <AlbumCoverPicker key={album.id} value={album.cover} onChange={updateCover} compact disabled={following||busy}/>
   <div className="flex min-w-0 flex-1 flex-col gap-3">
    <span className="text-[11px] font-semibold uppercase tracking-wider text-text-2">{t('nav.albums')}</span>
    <h1 className="font-syncopate uppercase tracking-wider break-words text-2xl md:text-3xl font-bold">{album.name}</h1>
    <p className="text-sm text-text-2">{t('albums.trackCount',{count:album.tracks.length})}</p>
    {album.subscription&&<button type="button" onClick={()=>void openUrl(album.subscription!.author.profileUrl)} className="flex w-fit items-center gap-2 text-sm text-text-2 hover:text-text-1">{album.subscription.author.name}<ExternalLink size={13}/></button>}
    <div className="flex flex-wrap items-center gap-2">
     <button disabled={!album.tracks.length} onClick={()=>play(album.tracks,0,album.name)} className="flex items-center gap-2 rounded-full bg-text-1 px-5 py-2 text-sm font-semibold text-black disabled:opacity-40"><Play size={15} fill="currentColor" strokeWidth={0}/>{t('playlist.play')}</button>
     {!following&&<button type="button" disabled={!premium||busy} title={premium?t('sharing.copyLink'):t('sharing.premiumRequired')} onClick={()=>void act(()=>useAlbums.getState().publish(id,album.publication?.syncEnabled??false),'albums.linkCopied')} className={secondary}>{busy?<Loader2 size={15} className="animate-spin"/>:<Link2 size={15}/>} {t('sharing.copyLink')}<span className="text-[10px] text-accent">Premium</span></button>}
     {!following&&<button type="button" disabled={busy} onClick={()=>{setName(album.name);setEditing(!editing);}} aria-label={t('albums.edit')} className={secondary}><Pencil size={15}/>{t('albums.edit')}</button>}
     <button type="button" disabled={busy} onClick={()=>void act(async()=>{await useAlbums.getState().remove(id);navigate('/');},'albums.deleted')} aria-label={t(album.publication?'albums.deletePublished':'albums.delete')} title={t(album.publication?'albums.deletePublished':'albums.delete')} className="grid h-9 w-9 place-items-center rounded-full bg-surface-2 text-text-2 hover:text-accent disabled:opacity-40"><Trash2 size={15}/></button>
    </div>
   </div>
  </header>
  {editing&&!following&&<form onSubmit={e=>{e.preventDefault();void saveName();}} className="flex flex-wrap gap-3 rounded-xl border border-white/10 bg-surface-1 p-4"><label className="flex min-w-0 flex-1 flex-col gap-2 text-sm text-text-2">{t('albums.name')}<input value={name} maxLength={200} onChange={e=>setName(e.target.value)} className={input}/></label><button disabled={busy||!name.trim()} className={secondary}>{t('common.save')}</button></form>}
  <div className="flex flex-col gap-3 rounded-xl border border-white/10 glass-surface bg-surface-1 p-4">
   {album.subscription?<><div className="flex items-center justify-between gap-5"><div><p className="text-sm font-medium">{t('albums.followAuthor')}</p><p className="mt-1 text-xs text-text-3">{t('albums.followHint')}</p></div><OpenCodeSwitch on={following} label={t('albums.followAuthor')} onChange={enabled=>void act(()=>useAlbums.getState().follow(id,enabled))}/></div><p className="text-xs text-text-3">{t(album.subscription.missing?'albums.sourceDeleted':following?(album.subscription.syncActive?'albums.following':'albums.authorPaused'):'albums.ownCopy')}</p></>:<div className="flex items-center justify-between gap-5"><div><p className="text-sm font-medium">{t('albums.publishSync')}</p><p className="mt-1 text-xs text-text-3">{t('albums.publishSyncHint')}</p></div><OpenCodeSwitch on={album.publication?.syncEnabled??false} label={t('albums.publishSync')} onChange={sync=>{if(!premium&&sync){toast(t('sharing.premiumRequired'));return;}void act(()=>useAlbums.getState().publish(id,sync,false));}}/></div>}
   {following&&<p className="text-xs text-text-3">{t('albums.syncLocked')}</p>}
   {album.publication?.dirty&&<p className="text-xs text-text-3">{t('albums.pendingSync')}</p>}
   {syncError&&<p className="text-xs text-accent">{t(communityError(syncError))}</p>}
  </div>
  {album.tracks.length?<TrackCollection tracks={album.tracks} albumId={following?undefined:album.id} onPlay={i=>play(album.tracks,i,album.name)}/>:<EmptyState icon={FolderPlus} title={t('albums.empty')} hint={t('albums.hint')}/>}
 </div>;
}
