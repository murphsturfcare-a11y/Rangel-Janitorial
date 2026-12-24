import {getStore} from '@netlify/blobs';
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {relay,type RangelRequest} from './portal';

export const storage=()=>getStore({name:'rangel-intake-retries',consistency:'strong'});
type Queue=Pick<ReturnType<typeof storage>,'list'|'get'|'set'|'delete'>;
function key(raw:string) {
 if(!/^[a-f0-9]{64}$/i.test(raw))throw Error('Retry key unavailable');
 return Buffer.from(raw,'hex');
}
// Only failed website-to-portal copies enter this store. No CRM credentials or retryable CRM call.
export async function hold(store:Queue,row:RangelRequest,raw:string){
 const iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',key(raw),iv);
 cipher.setAAD(Buffer.from(row.id));
 const encrypted=Buffer.concat([cipher.update(JSON.stringify(row)),cipher.final()]);
 await store.set(row.id,Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64'),{onlyIfNew:true});
}
export async function drain(store:Queue,raw:string,secret:string){
 const {blobs}=await store.list();
 const start=blobs.length>10?(Math.floor(Date.now()/300000)*10)%blobs.length:0;
 const batch=blobs.slice(start).concat(blobs.slice(0,start)).slice(0,10);
 const results=await Promise.allSettled(batch.map(async({key:id})=>{
  const value=await store.get(id,{type:'text'});
  if(!value)return;
  const bytes=Buffer.from(value,'base64');
  const decipher=createDecipheriv('aes-256-gcm',key(raw),bytes.subarray(0,12));
  decipher.setAAD(Buffer.from(id));
  decipher.setAuthTag(bytes.subarray(12,28));
  const row=JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8'));
  if(row.id!==id||!await relay(row,secret))throw Error('Missing receipt');
  await store.delete(id);
 }));
 const failed=results.filter(r=>r.status==='rejected').length;
 return {attempted:batch.length,failed,remaining:blobs.length-batch.length+failed};
}
