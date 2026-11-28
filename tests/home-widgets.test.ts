import {expect,test} from 'bun:test';
import {homeWidgets,newWidget,normalizeWidgets} from '../src/lib/homeWidgets';
test('saved empty Home remains empty, while old section settings migrate',()=>{
 expect(homeWidgets({homeWidgets:[]})).toEqual([]);
 const migrated=homeWidgets({homeSections:['wave','chart'],soundcloudChartsEnabled:false});
 expect(migrated.map(w=>w.kind)).toEqual(['welcome','wave','stations','connection']);
 expect(homeWidgets({homeSections:[]}).map(w=>w.kind)).toEqual(['welcome','connection']);
});
test('widget instances are independent and bad config cannot create an unbounded grid',()=>{
 const a=newWidget('chart','a'),b=newWidget('chart','b');a.genre='rock';
 expect(b.genre).toBe('all');
 const saved=normalizeWidgets([{...a,limit:500,title:'x'.repeat(200)},b,{...b},{kind:'unknown'},null]);
 expect(saved).toHaveLength(2);expect(saved[0].limit).toBe(40);expect(saved[0].title.length).toBe(120);
 expect(normalizeWidgets(Array.from({length:100},(_,i)=>newWidget('pinned',String(i))))).toHaveLength(32);
 expect(JSON.parse(JSON.stringify(saved))).toEqual(saved);
});
