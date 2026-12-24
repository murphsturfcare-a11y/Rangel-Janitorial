import {it,expect,vi,afterEach} from 'vitest';
import {hold,drain,type storage} from '../../netlify/lib/recovery';
import type {RangelRequest} from '../../netlify/lib/portal';

const id='10000000-0000-4000-8000-000000000001';
const row={id,name:'Example Customer',email:'sample@example.test'} as RangelRequest;
const key='cd'.repeat(32);
function fixture(){
 const records=new Map<string,string>();
 const store={
   list:async()=>({blobs:[...records.keys()].map(key=>({key}))}),
   get:async(k:string)=>records.get(k)||null,
   set:async(k:string,v:string)=>{if(!records.has(k))records.set(k,v);},
   delete:async(k:string)=>{records.delete(k);}
 } as unknown as ReturnType<typeof storage>;
 return {records,store};
}
afterEach(()=>vi.unstubAllGlobals());
it('holds encrypted copies, retries only the portal and waits for the matching receipt',async()=>{
 const {records,store}=fixture();
 await hold(store,row,key);
 await hold(store,row,key);
 expect(records.size).toBe(1);
 expect(records.get(id)).not.toContain(row.email);
 const post=vi.fn().mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce(Response.json({id:'other'})).mockResolvedValueOnce(Response.json({id}));
 vi.stubGlobal('fetch',post);
 expect((await drain(store,key,'mock')).failed).toBe(1);
 expect((await drain(store,key,'mock')).remaining).toBe(1);
 expect((await drain(store,key,'mock')).remaining).toBe(0);
 expect(post.mock.calls.every(v=>new URL(v[0]).pathname==='/functions/v1/rangel-intake')).toBe(true);
 expect(records.size).toBe(0);
});
it('rejects wrong keys without sending or discarding a lead',async()=>{
 const {records,store}=fixture();await hold(store,row,key);
 const post=vi.fn();vi.stubGlobal('fetch',post);
 expect((await drain(store,'ed'.repeat(32),'mock')).failed).toBe(1);
 expect(records.size).toBe(1);
 expect(post).not.toHaveBeenCalled();
});
