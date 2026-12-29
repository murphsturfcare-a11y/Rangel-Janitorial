import {settings} from './connection';
import {sampleVersion} from '../../src/lib/scope-example';
import type { Proposal } from '../../src/lib/proposal';
import type { PricingEnvironment } from './cleaning-pricing';

export interface RangelRequest {
  id: string; name: string; email: string; phone: string; region: string; page: string;
  channel: string; requestType: string; notes: string; proposal: Proposal | null;
  facility: string; frequency: string;
  scope?: import('../../src/lib/bids').WalkScope;
  context?: {crm?:{contact:string;location:string};sampleRequested?:boolean;domain:string; deadline:string; questions:string[]; pricingVersion:string; campaign:string[]};
}

// Only an accepted CRM request may be mirrored. Never reissue a contact POST
// because the secondary destination failed. Log a reference for reconciliation.
async function receipt(row:RangelRequest, secret:string):Promise<{sample?:string}|null> {
  try {
    const response = await fetch('https://ybydyeafnjduypzatpse.supabase.co/functions/v1/rangel-intake', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5500),
      headers: { 'Content-Type': 'application/json', 'X-Rangel-Token': secret, 'X-Rangel-Sample-Version': sampleVersion },
      body: JSON.stringify(row),
    });
    const result=response.ok?await response.json():null;
    if(result?.id===row.id)return {sample:result.sample};
  } catch { /* A lost receipt must never send a second lead. */ }
  return null;
}
export async function relay(row:RangelRequest,secret:string){
 return !!(await receipt(row,secret));
}

export async function mirrorRequest(row:RangelRequest, env:PricingEnvironment) {
  try{env=await settings(env);}catch{console.error('rangel_link_unavailable',{submissionId:row.id});return;}
  const secret=env('RANGEL_INTAKE_TOKEN');
  if(!secret) return;
  const synced=await receipt(row,secret);
  if(synced)return synced.sample;
  try{
    if(env('RANGEL_RETRY_CONTEXT')==='production'&&env('RANGEL_RETRY_KEY')){
      const {hold,storage}=await import('./recovery');
      await hold(storage(),row,env('RANGEL_RETRY_KEY')!);
      console.error('rangel_mirror_queued',{submissionId:row.id});
      return;
    }
  } catch { /* Keep the accepted CRM receipt and flag for manual reconciliation. */ }
  console.error('rangel_mirror_pending',{submissionId:row.id});
}
