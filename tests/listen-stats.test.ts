import {expect,test} from 'bun:test';
import {listeningSources,listeningTotal} from '../src/lib/listenStats';
test('source chart includes sources outside the top five and unlabelled history',()=>{
 const stats={days:{a:100},tracks:{},contexts:{a:20,b:18,c:15,d:12,e:10,f:8,g:5}};
 const sources=listeningSources(stats);
 expect(sources).toHaveLength(6);expect(sources[5]).toEqual(['__other__',25]);
 expect(sources.reduce((n,[,s])=>n+s,0)).toBe(listeningTotal(stats));
});
