import {create} from 'zustand';
import {ipc} from './ipc';
import type {PlaylistMeta} from './types';
import {usePinned} from './pinned';
import {useConfig} from './config';

export const useSharedPlaylists=create<{
 playlists:PlaylistMeta[];loaded:boolean;load:()=>Promise<void>;
 importLink:(link:string)=>Promise<PlaylistMeta>;remove:(id:string)=>Promise<void>;
}>((set,get)=>({
 playlists:[],loaded:false,
 load:async()=>{if(get().loaded)return;const playlists=await ipc<PlaylistMeta[]>('shared_list');set({playlists,loaded:true});},
 importLink:async(link)=>{const playlist=await ipc<PlaylistMeta>('shared_import',{link});const playlists=await ipc<PlaylistMeta[]>('shared_list');set({playlists,loaded:true});return playlist;},
 remove:async(id)=>{
  await ipc('shared_remove',{id});set({playlists:get().playlists.filter(p=>p.id!==id)});
  usePinned.setState(s=>({playlists:s.playlists.filter(p=>!(p.provider==='local'&&p.id===id))}));
  const widgets=useConfig.getState().config.homeWidgets;
  if(widgets?.some(w=>w.playlist?.provider==='local'&&w.playlist.id===id))useConfig.getState().update({homeWidgets:widgets.map(w=>w.playlist?.provider==='local'&&w.playlist.id===id?{...w,playlist:null}:w)});
 },
}));

export function communityError(error:unknown){
 const message=String(error);
 if(message.includes('album_sync_locked'))return 'albums.syncLocked';
 if(message.includes('album_owner_required'))return 'albums.ownerRequired';
 if(message.includes('local_tracks_not_shareable'))return 'albums.localNotShareable';
 if(message.includes('invalid_cover'))return 'albums.invalidCover';
 if(message.includes('premium_required'))return 'sharing.premiumRequired';
 if(message.includes('session_expired'))return 'sharing.sessionExpired';
 if(message.includes('login_required'))return 'sharing.loginRequired';
 if(message.includes('invalid_share_link'))return 'sharing.invalidLink';
 if(message.includes('share_not_found'))return 'sharing.notFound';
 if(message.includes('rate_limited'))return 'sharing.rateLimited';
 return 'sharing.unavailable';
}
