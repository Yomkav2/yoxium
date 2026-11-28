import {expect,mock,test} from 'bun:test';
const requests:{args:any;resolve:(value:any)=>void}[]=[];
const config={yandexToken:'a',homeWidgets:[],soundcloudToken:null,soundcloudUser:null,spotifyToken:null} as any;
mock.module('../src/lib/config',()=>({useConfig:{getState:()=>({config})}}));
mock.module('../src/lib/ipc',()=>({ipc:(_cmd:string,args:any)=>new Promise(resolve=>requests.push({args,resolve}))}));
const {useLibrary}=await import('../src/lib/library');
test('Home feed coalesces duplicates and discards an old account response',async()=>{
 const a=useLibrary.getState().load(),duplicate=useLibrary.getState().load(true);
 expect(requests.length).toBe(1);expect(requests[0].args.widgets).toEqual([]);
 config.yandexToken='b';const b=useLibrary.getState().load();expect(requests.length).toBe(2);
 requests[0].resolve({yandex:{status:{login:'old'}}});await Promise.all([a,duplicate]);
 expect(useLibrary.getState().feed).toBeNull();
 requests[1].resolve({yandex:{status:{login:'new'}}});await b;
 expect(useLibrary.getState().feed?.yandex?.status.login).toBe('new');
});
