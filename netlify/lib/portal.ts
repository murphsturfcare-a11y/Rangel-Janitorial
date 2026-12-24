import type { Proposal } from '../../src/lib/proposal';
import type { PricingEnvironment } from './cleaning-pricing';

export interface RangelRequest {
  id: string; name: string; email: string; phone: string; region: string; page: string;
  channel: string; requestType: string; notes: string; proposal: Proposal | null;
  facility: string; frequency: string;
  scope?: import('../../src/lib/bids').WalkScope;
  context?: {domain:string; deadline:string; questions:string[]; pricingVersion:string; campaign:string[]};
}

// Only an accepted CRM request may be mirrored. Never reissue a contact POST
// because the secondary destination failed. Log a reference for reconciliation.
export async function relay(row:RangelRequest, secret:string) {
  try {
    const response = await fetch('https://ybydyeafnjduypzatpse.supabase.co/functions/v1/rangel-intake', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(2500),
      headers: { 'Content-Type': 'application/json', 'X-Rangel-Token': secret },
      body: JSON.stringify(row),
    });
    if (response.ok && (await response.json())?.id === row.id) return true;
  } catch { /* A lost receipt must never send a second lead. */ }
  return false;
}

export async function mirrorRequest(row:RangelRequest, env:PricingEnvironment) {
  const secret=env('RANGEL_INTAKE_TOKEN');
  if(!secret) return;
  if(await relay(row,secret))return;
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
