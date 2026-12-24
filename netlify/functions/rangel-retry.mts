import {settings} from '../lib/connection';
import {drain,storage} from '../lib/recovery';
declare const Netlify:{env:{get:(k:string)=>string|undefined}};
export const config={schedule:'*/5 * * * *'};
export default async function retry(){
 const get=await settings((name:string)=>Netlify.env.get(name));
 const key=get('RANGEL_RETRY_KEY'),secret=get('RANGEL_INTAKE_TOKEN');
 if(get('RANGEL_RETRY_CONTEXT')!=='production'||!key||!secret)return;
 const result=await drain(storage(),key,secret);
 if(result.remaining)console.error('rangel_retries_outstanding',result);
}
