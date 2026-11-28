import {useEffect,useRef,useState} from 'react';
import {Upload, X} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import {getCurrentWebview} from '@tauri-apps/api/webview';
import {getCurrentWindow} from '@tauri-apps/api/window';
import {inTauri,ipc} from '../lib/ipc';
import {useToast} from '../lib/albums';
import {Cover} from './Cover';
import {cn} from '../lib/format';

async function normalize(source:string):Promise<string>{
 const image=new Image();await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=reject;image.src=source;});
 if(!image.naturalWidth||!image.naturalHeight)throw new Error('invalid_cover');
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;
 const context=canvas.getContext('2d');if(!context)throw new Error('invalid_cover');
 context.fillStyle='#000';context.fillRect(0,0,512,512);
 const side=Math.min(image.naturalWidth,image.naturalHeight);
 context.drawImage(image,(image.naturalWidth-side)/2,(image.naturalHeight-side)/2,side,side,0,0,512,512);
 return canvas.toDataURL('image/jpeg',.85);
}
export function AlbumCoverPicker({value,onChange,compact=false,disabled=false}:{value?:string|null;onChange:(cover:string|null)=>void|Promise<void>;compact?:boolean;disabled?:boolean}){
 const {t}=useTranslation();const root=useRef<HTMLDivElement>(null);const input=useRef<HTMLInputElement>(null);
 const [hover,setHover]=useState(false);const [busy,setBusy]=useState(false);const toast=useToast(s=>s.show);
 const generation=useRef(0);
 useEffect(()=>()=>{generation.current++;},[]);
 const handlers=useRef({onChange,disabled});handlers.current={onChange,disabled};
 const receive=async(source:string,ticket:number)=>{try{const cover=await normalize(source);if(ticket===generation.current&&!handlers.current.disabled)await handlers.current.onChange(cover);}catch{if(ticket===generation.current)toast(t('albums.invalidCover'));}finally{if(ticket===generation.current)setBusy(false);}};
 const receiveRef=useRef(receive);receiveRef.current=receive;
 const file=async(value:File)=>{if(value.size>10*1024*1024||!(/image\/(png|jpeg|webp|gif)/.test(value.type))){toast(t('albums.invalidCover'));return;}const ticket=++generation.current;setBusy(true);const reader=new FileReader();reader.onload=()=>{if(typeof reader.result==='string')void receiveRef.current(reader.result,ticket);};reader.onerror=()=>{if(ticket===generation.current){setBusy(false);toast(t('albums.invalidCover'));}};reader.readAsDataURL(value);};
 useEffect(()=>{
  if(!inTauri)return;let active=true;let stop:(()=>void)|undefined;
  void getCurrentWindow().scaleFactor().then(scale=>getCurrentWebview().onDragDropEvent(({payload})=>{
   if(!active||handlers.current.disabled)return;
   if(payload.type==='leave'){setHover(false);return;}
   const rect=root.current?.getBoundingClientRect();const point=payload.position;
   const inside=!!rect&&point.x/scale>=rect.left&&point.x/scale<=rect.right&&point.y/scale>=rect.top&&point.y/scale<=rect.bottom;
   setHover(inside&&payload.type!=='drop');
   if(payload.type==='drop'&&inside&&payload.paths[0]){const ticket=++generation.current;setBusy(true);void ipc<string>('album_cover_read',{path:payload.paths[0]}).then(source=>receiveRef.current(source,ticket)).catch(()=>{if(ticket===generation.current){setBusy(false);toast(t('albums.invalidCover'));}});}
  })).then(unlisten=>{if(active)stop=unlisten;else unlisten();}).catch(()=>{});
  return()=>{active=false;stop?.();};
 },[t,toast]);
 if(disabled)return <div data-album-cover><Cover src={value} rounded="rounded-xl" className="aspect-square w-32 sm:w-40"/></div>;
 return <div ref={root} data-album-cover role="button" tabIndex={busy?-1:0} aria-label={t('albums.chooseCover')} aria-busy={busy}
  onClick={()=>{if(!busy)input.current?.click();}} onKeyDown={event=>{if(event.target===event.currentTarget&&(event.key==='Enter'||event.key===' ')){event.preventDefault();input.current?.click();}}}
  onDragEnter={e=>{e.preventDefault();e.stopPropagation();setHover(true);}} onDragOver={e=>{e.preventDefault();e.stopPropagation();}} onDragLeave={()=>setHover(false)}
  onDrop={e=>{e.preventDefault();e.stopPropagation();setHover(false);const selected=e.dataTransfer.files[0];if(selected)void file(selected);}}
  className={cn('relative cursor-pointer overflow-hidden rounded-xl border border-dashed border-white/15 bg-surface-2/40 transition-colors outline-none focus-visible:ring-1 focus-visible:ring-white/30',compact?'aspect-square w-32 shrink-0 sm:w-40':'min-h-40',hover&&'border-accent/60 bg-surface-2/80',busy&&'pointer-events-none opacity-60')}>
  {value?<Cover src={value} rounded="rounded-xl" className={compact?'h-full w-full':'aspect-square max-h-64 w-full'}/>:<div className={cn('flex h-full flex-col items-center justify-center gap-2 p-5 text-center',!compact&&'min-h-40')}><Upload size={22} className="text-text-3"/><p className="text-xs text-text-2">{t('albums.coverDrop')}</p></div>}
  {value&&<button type="button" aria-label={t('albums.removeCover')} onClick={e=>{e.stopPropagation();void onChange(null);}} className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-lg border border-white/10 bg-black/70 text-white"><X size={14}/></button>}
  {!compact&&<p className="p-3 text-center text-xs text-text-3">{t('albums.coverFormats')}</p>}
  <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={e=>{const selected=e.target.files?.[0];if(selected)void file(selected);e.target.value='';}}/>
 </div>;
}
