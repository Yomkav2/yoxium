import {useEffect,useRef} from 'react';
import {useNavigate} from 'react-router';
import {listen} from '@tauri-apps/api/event';
import {ipc,inTauri} from '../lib/ipc';
import {useYoxiumAuth} from '../lib/yoxiumAuth';

export function CommunityLinks(){
 const navigate=useNavigate();const userId=useYoxiumAuth(s=>s.user?.discordId);
 const navigation=useRef(navigate);navigation.current=navigate;
 useEffect(()=>{
  if(!inTauri)return;
  let active=true;let stop:(()=>void)|undefined;
  const open=(id:string)=>{if(active&&/^[A-Za-z0-9_-]{22}$/.test(id))navigation.current(`/shared/${id}`);};
  void listen<string>('yoxium-shared-link',event=>open(event.payload)).then(unlisten=>{if(active)stop=unlisten;else unlisten();});
  void ipc<string|null>('shared_initial_link').then(id=>{if(id)open(id);}).catch(()=>{});
  return()=>{active=false;stop?.();};
 },[]);
 useEffect(()=>{
  if(!userId)return;
  let busy=false;const sync=async()=>{if(busy)return;busy=true;try{await ipc('community_sync');}catch{}finally{busy=false;}};
  void sync();const timer=setInterval(()=>void sync(),300_000);return()=>clearInterval(timer);
 },[userId]);
 return null;
}
