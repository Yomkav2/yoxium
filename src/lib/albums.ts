import { create } from "zustand";
import { inTauri, ipc } from "./ipc";
import { listen } from "@tauri-apps/api/event";
import type { Album, Track } from "./types";

let listening = false;
let syncTimer: ReturnType<typeof setTimeout>|null = null;
function scheduleSync() {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { void useAlbums.getState().syncNow().catch(() => {}); }, 800);
}
interface AlbumsState {
 albums:Album[];loaded:boolean;syncErrors:Record<string,string>;
 load:()=>Promise<void>;syncNow:()=>Promise<void>;
 create:(name:string,cover?:string|null)=>Promise<Album|null>;
 update:(id:string,name:string,cover?:string|null)=>Promise<void>;
 publish:(id:string,sync:boolean,copy?:boolean)=>Promise<void>;
 importLink:(link:string)=>Promise<Album>;
 follow:(id:string,enabled:boolean)=>Promise<void>;
 addTrack:(id:string,track:Track)=>Promise<void>;removeTrack:(id:string,track:Track)=>Promise<void>;
 reorder:(id:string,order:number[])=>Promise<void>;remove:(id:string)=>Promise<void>;
 isTrackIn:(album:Album,track:Track)=>boolean;
}
export const useAlbums=create<AlbumsState>((set,get)=>{
 const acceptAll=(albums:Album[])=>set(state=>{
  const current=new Map(state.albums.map(album=>[album.id,album]));
  return {albums:albums.map(album=>{const previous=current.get(album.id);return previous&&(previous.localVersion??0)>=(album.localVersion??0)?previous:album;}),loaded:true};
 });
 const accept=(album:Album)=>set(s=>({albums:s.albums.some(a=>a.id===album.id)?s.albums.map(a=>a.id===album.id&&(a.localVersion??0)<=(album.localVersion??0)?album:a):[album,...s.albums]}));
 return {
 albums:[],loaded:false,syncErrors:{},
 load:async()=>{
  if(inTauri&&!listening){listening=true;try{
   await listen<Album[]>('albums-updated',({payload})=>acceptAll(payload));
   await listen<Record<string,string>>('album-sync-status',({payload})=>set({syncErrors:payload}));
  }catch{listening=false;}}
  try{acceptAll(await ipc<Album[]>('albums_list'));}catch{set({loaded:true});}
 },
 syncNow:async()=>{const result=await ipc<{albums:Album[];errors:Record<string,string>}>('album_sync_tick');acceptAll(result.albums);set({syncErrors:result.errors});},
 create:async(name,cover)=>{try{const album=await ipc<Album>('album_create',{name,cover:cover??null});accept(album);return album;}catch{return null;}},
 update:async(id,name,cover)=>{accept(await ipc<Album>('album_update',{id,name,cover:cover??null}));scheduleSync();},
 publish:async(id,sync,copy=true)=>{const result=await ipc<{album:Album;url:string;copied:boolean}>('album_publish',{id,syncEnabled:sync,copyLink:copy});accept(result.album);if(copy&&!result.copied)await navigator.clipboard.writeText(result.url);scheduleSync();},
 importLink:async(link)=>{const album=await ipc<Album>('shared_album_import',{link});await get().load();return album;},
 follow:async(id,enabled)=>{accept(await ipc<Album>('album_subscription_set',{id,enabled}));},
 addTrack:async(id,track)=>{accept(await ipc<Album>('album_add_track',{id,track}));scheduleSync();},
 removeTrack:async(id,track)=>{accept(await ipc<Album>('album_remove_track',{id,provider:track.provider,trackId:track.id}));scheduleSync();},
 reorder:async(id,order)=>{accept(await ipc<Album>('album_reorder_tracks',{id,order}));scheduleSync();},
 remove:async(id)=>{await ipc('album_delete',{id});set(s=>({albums:s.albums.filter(a=>a.id!==id)}));},
 isTrackIn:(album,track)=>album.tracks.some(t=>t.provider===track.provider&&t.id===track.id),
 };
});

interface ToastState {
  message: string | null;
  show: (message: string) => void;
  hide: () => void;
}

export const useToast = create<ToastState>((set) => ({
  message: null,
  show: (message) => set({ message }),
  hide: () => set({ message: null }),
}));
