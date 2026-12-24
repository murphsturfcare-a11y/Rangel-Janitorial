import {getStore} from '@netlify/blobs';
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import type {PricingEnvironment} from './cleaning-pricing';

// Only the fingerprints of two independent 256-bit server credentials are public.
// The CRM integration token never leaves the CRM client.
const pins={intake:'1d972ea2620c50f6438db684e3722c8ceb4c9ec0ed5e847027b6cee48783c5d2',office:'ced0baa6e2a2d94e4c9eb17b6fbf553590296b19423a290371c9c10bc0d91921'};
export function matches(value:string,role:keyof typeof pins){
 return /^[0-9a-f]{64}$/.test(value)&&timingSafeEqual(createHash('sha256').update(value).digest(),Buffer.from(pins[role],'hex'));
}
function vault(){return getStore({name:'rangel-portal-link',consistency:'strong'});}
export async function initialize(value:string){
 if(!matches(value,'intake'))throw Error('Not authorized');
 // One-time enrollment. No caller may read back or replace either value.
 await vault().set('v1',JSON.stringify({token:value,recovery:randomBytes(32).toString('hex')}),{onlyIfNew:true});
 const saved=await vault().get('v1',{type:'json'});
 return saved?.token===value && /^[a-f0-9]{64}$/.test(saved.recovery);
}
export async function settings(env:PricingEnvironment):Promise<PricingEnvironment>{
 if(env('RANGEL_INTAKE_TOKEN')||env('SITE_NAME')!=='rngl')return env;
 const v=await vault().get('v1',{type:'json'});
 if(!v?.token||!matches(v.token,'intake')||!/^[a-f0-9]{64}$/.test(v.recovery))throw Error('Not enrolled');
 return k=>k==='RANGEL_INTAKE_TOKEN'?v.token:k==='RANGEL_RETRY_KEY'?v.recovery:k==='RANGEL_RETRY_CONTEXT'?'production':env(k);
}
