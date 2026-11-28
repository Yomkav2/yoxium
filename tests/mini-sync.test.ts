import {expect,mock,test} from 'bun:test';
mock.module('../src/lib/ipc',()=>({inTauri:false,ipc:async()=>null}));
class FakeAudio { preload='';crossOrigin='';src='';volume=1;muted=false;paused=true;currentTime=0;duration=60;addEventListener(){}removeAttribute(){}load(){}pause(){} async play(){} }
class Channel {
 static instance:Channel;sent:any[]=[];listeners:((event:any)=>void)[]=[];
 constructor(){Channel.instance=this;}postMessage(value:any){this.sent.push(value);}addEventListener(_name:string,fn:any){this.listeners.push(fn);}removeEventListener(){}
 request(){for(const fn of this.listeners)fn({data:{type:'REQUEST_STATE'}});}
}
const timers:{fn:()=>void;delay:number}[]=[];
const originalInterval=globalThis.setInterval,originalNow=Date.now;let now=1000;
Object.assign(globalThis,{Audio:FakeAudio,BroadcastChannel:Channel,requestAnimationFrame:()=>0,cancelAnimationFrame:()=>{},setInterval:(fn:()=>void,delay:number)=>{timers.push({fn,delay});return 0;}});Date.now=()=>now;
const {usePlayer}=await import('../src/lib/player');
const {useConfig}=await import('../src/lib/config');
test('closed mini player receives no frame stream; opening and reopening get current state',()=>{
 const channel=Channel.instance,frame=timers.find(t=>t.delay===40)!.fn;
 usePlayer.setState({playing:true});frame();expect(channel.sent.length).toBe(0);
 useConfig.setState(s=>({config:{...s.config,glassBlurScene:true}}));
 channel.request();expect(channel.sent.at(-1).glassBlurScene).toBe(true);expect(channel.sent.at(-1).type).toBe('STATE_SYNC');const count=channel.sent.length;frame();expect(channel.sent.length).toBe(count+1);
 now+=11000;const expired=channel.sent.length;frame();expect(channel.sent.length).toBe(expired);
 useConfig.setState(s=>({config:{...s.config,glassBlurScene:false}}));
 usePlayer.setState({playing:false});channel.request();expect(channel.sent.at(-1).glassBlurScene).toBe(false);expect(channel.sent.at(-1).playing).toBe(false);
 globalThis.setInterval=originalInterval;Date.now=originalNow;
});
