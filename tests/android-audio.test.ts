import { expect, mock, test } from 'bun:test';
const calls: any[] = [];
const windowEvents = new EventTarget();
(globalThis as any).window = windowEvents;
(globalThis as any).document = new EventTarget();
mock.module('../src/lib/ipc', () => ({inTauri:false,ipc:async (_command:string,args:any) => {calls.push(JSON.parse(args.command));}}));
const { AndroidAudio } = await import('../src/lib/androidAudio');
function state(data:any) { windowEvents.dispatchEvent(new CustomEvent('yoxium-android-audio',{detail:data})); }
const tick = () => new Promise(r=>setTimeout(r,0));
test('native playback becomes ready only after the real decoder starts; stale track events are ignored',async()=> {
 const audio=new AndroidAudio(); audio.src='http://127.0.0.1/audio/one'; let started=false;
 const playing=audio.play().then(()=>{started=true}); await tick();
 expect(calls.at(-1).action).toBe('load');expect(started).toBe(false);
 state({url:'old-track',ready:true,playing:true,positionMs:5000,durationMs:10000}); await tick();expect(started).toBe(false);
 state({url:audio.src,ready:true,playing:true,positionMs:1000,durationMs:10000});await playing;
 expect(audio.paused).toBe(false);expect(audio.currentTime).toBe(1);expect(audio.duration).toBe(10);
 audio.pause();await tick();expect(calls.at(-1).action).toBe('pause');
 state({url:audio.src,ready:true,playing:false,positionMs:1000,durationMs:10000});expect(audio.paused).toBe(true);
});
test('seek and mute go through the serialized native command queue',async()=> {
 calls.length=0; const audio=new AndroidAudio();audio.volume=0.7;audio.muted=true;audio.currentTime=-1;await tick();
 expect(calls.map(c=>c.action)).toEqual(['volume','volume','seek']);expect(calls[1].value).toBe(0);expect(calls[2].positionMs).toBe(0);
});
test('metadata includes the current provider and heart state for system controls',async()=> {
 calls.length=0;const audio=new AndroidAudio();audio.metadata({provider:'soundcloud',id:'test',title:'Title',artist:'Artist'} as any,true);await tick();
 expect(calls[0]).toMatchObject({action:'metadata',id:'soundcloud:test',liked:true,title:'Title'});
});
test('repeat-one is delegated to the native Android player',async()=> {
 calls.length=0;const audio=new AndroidAudio();audio.setRepeatOne(true);await tick();
 expect(calls.at(-1)).toEqual({action:'repeat',enabled:true});
});

test('pausing while the decoder loads settles in the real paused state without restarting playback',async()=> {
 const audio=new AndroidAudio();audio.src='http://127.0.0.1/audio/paused';
 const ready=audio.play();await tick();
 state({url:audio.src,ready:false,playing:false,paused:true,positionMs:0,durationMs:0});
 state({url:audio.src,ready:true,playing:false,paused:true,positionMs:0,durationMs:12000});
 await ready;expect(audio.paused).toBe(true);expect(audio.duration).toBe(12);
});
