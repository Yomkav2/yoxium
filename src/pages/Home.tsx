import {useEffect,useMemo,useState} from 'react';
import {ArrowDown,ArrowUp,Plus,Settings2,Trash2} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import {useConfig} from '../lib/config';
import {useLibrary} from '../lib/library';
import {homeWidgets,useHomeEditor,type HomeWidget} from '../lib/homeWidgets';
import {HomeWidgetContent} from '../components/HomeWidgets';
import {HomeWidgetDialog} from '../components/HomeWidgetDialog';
import {IconButton} from '../components/IconButton';
import {cn} from '../lib/format';
export function Home(){
 const {t}=useTranslation();const config=useConfig(s=>s.config);const update=useConfig(s=>s.update);const editing=useHomeEditor(s=>s.open);const setEditing=useHomeEditor(s=>s.setOpen);
 const [dialog,setDialog]=useState<HomeWidget|null|undefined>(undefined);
 const widgets=useMemo(()=>homeWidgets(config),[config]);
 const load=useLibrary(s=>s.load);const state=useLibrary(s=>s.state);
 const feedKey=widgets.filter(w=>['liked','playlists','chart','stream','playlist'].includes(w.kind)).map(w=>`${w.kind}:${w.kind==='chart'?w.limit:0}`).sort().join(',');
 useEffect(()=>{if(feedKey)void load();},[feedKey,load]);
 const save=(next:HomeWidget[])=>update({homeWidgets:next});
 const move=(index:number,delta:number)=>{const next=[...widgets];[next[index],next[index+delta]]=[next[index+delta],next[index]];save(next);};
 return <div className="flex flex-col gap-5 p-4 sm:p-6 fade-in">
 <div className="flex justify-end gap-2">{editing&&<button type="button" disabled={widgets.length>=32} onClick={()=>setDialog(null)} className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-xs text-text-1 hover:bg-surface-3"><Plus size={15}/>{t('widgets.add')}</button>}<button type="button" aria-pressed={editing} onClick={()=>setEditing(!editing)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-text-2 hover:bg-surface-2 hover:text-text-1"><Settings2 size={15}/>{t(editing?'widgets.done':'widgets.customize')}</button></div>
 {state==='error'&&feedKey&&<button onClick={()=>void load(true)} className="text-left text-xs text-text-3">{t('common.error')} · {t('common.retry')}</button>}
 <div className="grid min-w-0 grid-cols-1 items-start gap-5 md:grid-cols-2">{widgets.map((widget,index)=><section key={widget.id} data-widget={widget.id} className={cn('min-w-0',editing?'home-widget-editing':'home-widget',widget.size==='wide'?'md:col-span-2':'md:col-span-1',editing&&'rounded-xl border border-white/10 p-3')}>
 {editing?<div className="mb-3 flex items-center gap-1 border-b border-white/10 pb-2"><span className="min-w-0 flex-1 truncate text-xs font-medium text-text-2">{widget.title||t(`widgets.types.${widget.kind}`)}</span><IconButton aria-label={t('widgets.moveUp')} disabled={index===0} onClick={()=>move(index,-1)}><ArrowUp size={14}/></IconButton><IconButton aria-label={t('widgets.moveDown')} disabled={index===widgets.length-1} onClick={()=>move(index,1)}><ArrowDown size={14}/></IconButton><IconButton aria-label={t('widgets.configure')} onClick={()=>setDialog(widget)}><Settings2 size={14}/></IconButton><IconButton aria-label={t('widgets.remove')} onClick={()=>save(widgets.filter(w=>w.id!==widget.id))}><Trash2 size={14}/></IconButton></div>:(widget.kind!=='welcome'&&(widget.title||!['wave','stations','liked','activity','connection'].includes(widget.kind)))&&<h2 className="mb-4 font-syncopate uppercase text-lg font-bold tracking-wider">{widget.title||t(`widgets.types.${widget.kind}`)}</h2>}
 <HomeWidgetContent widget={widget}/>
 </section>)}</div>
 {dialog!==undefined&&<HomeWidgetDialog key={dialog?.id??'new'} widget={dialog} onClose={()=>setDialog(undefined)} onSave={widget=>{save(dialog?widgets.map(w=>w.id===widget.id?widget:w):[...widgets,widget]);setDialog(undefined);}}/>}
 </div>;
}
