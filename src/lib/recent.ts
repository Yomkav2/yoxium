import {create} from 'zustand';
import {ipc} from './ipc';
import type {Track} from './types';
let pending:Promise<void>|null=null;
let revision=0;
export const useRecent=create<{tracks:Track[];loaded:boolean;load:()=>Promise<void>;record:(track:Track)=>void}>(set=>({
 tracks:[],loaded:false,
 load:async()=>{
  if(pending)return pending;
  const started=revision;
  pending=ipc<Track[]>('recent_list').then(tracks=>{if(started===revision)set({tracks,loaded:true});}).catch(()=>set({loaded:true})).finally(()=>{pending=null;});
  return pending;
 },
 record:track=>{const started=++revision;void ipc<Track[]>('recent_record',{track}).then(tracks=>{if(started===revision)set({tracks,loaded:true});}).catch(()=>{});}
}));
