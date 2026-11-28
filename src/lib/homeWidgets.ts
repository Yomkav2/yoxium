import {create} from 'zustand';
import type {AppConfig, PlaylistMeta} from './types';
export const WIDGET_KINDS = ['welcome','wave','stations','liked','playlists','chart','stream','pinned','recent','activity','playlist','connection','yt_recommendations','deezer_chart'] as const;
export type WidgetKind = typeof WIDGET_KINDS[number];
export interface HomeWidget { id: string; kind: WidgetKind; title: string; size: 'wide'|'compact'; limit: number; genre: string; playlist: PlaylistMeta|null; stationModes: string[]|null }
export function newWidget(kind: WidgetKind, id: string = crypto.randomUUID()): HomeWidget { return {id,kind,title:'',size:kind==='wave'||kind==='stations'||kind==='liked'||kind==='activity'?'compact':'wide',limit:12,genre:'all',playlist:null,stationModes:null}; }
export function normalizeWidgets(input: unknown): HomeWidget[] {
 if(!Array.isArray(input)) return [];
 const seen=new Set<string>();
 return input.slice(0,32).flatMap(value=>{
  if(!value || typeof value!=='object' || !WIDGET_KINDS.includes(value.kind))return [];
  const id=typeof value.id==='string'&&value.id?value.id:`widget-${seen.size}`;
  if(seen.has(id))return [];seen.add(id);
  const base=newWidget(value.kind,id);
  const playlist=value.playlist && typeof value.playlist.id==='string' && typeof value.playlist.title==='string' && ['yandex','soundcloud','spotify','deezer','ytmusic','vk','local'].includes(value.playlist.provider)?value.playlist:null;
  return [{...base,title:typeof value.title==='string'?value.title.slice(0,120):'',size:value.size==='compact'?'compact':'wide',limit:Number.isFinite(value.limit)?Math.max(1,Math.min(40,Math.round(value.limit))):12,genre:typeof value.genre==='string'?value.genre:'all',playlist,stationModes:Array.isArray(value.stationModes)?value.stationModes.filter((s:unknown)=>typeof s==='string'):null}];
 });
}
export function homeWidgets(config: Partial<AppConfig>): HomeWidget[] {
 if(Array.isArray(config.homeWidgets))return normalizeWidgets(config.homeWidgets);
 const sections=config.homeSections??['wave','library','playlists','chart','stream'];
 const kinds:WidgetKind[]=['welcome'];
 if(sections.includes('wave'))kinds.push('wave','stations');
 if(sections.includes('library'))kinds.push('liked');
 if(sections.includes('playlists'))kinds.push('playlists');
 if(sections.includes('chart')&&config.soundcloudChartsEnabled!==false)kinds.push('chart');
 if(sections.includes('stream')&&config.soundcloudStreamEnabled!==false)kinds.push('stream');
 kinds.push('connection');
 return kinds.map(kind=>newWidget(kind,`home-${kind}`));
}
export const SC_GENRES=['all','electronic','hip-hop','pop','rock','trap','house','indie','ambient','metal'];
export const useHomeEditor=create<{open:boolean;setOpen:(open:boolean)=>void}>(set=>({open:false,setOpen:open=>set({open})}));
