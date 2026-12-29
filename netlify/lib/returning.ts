import type {RangelRequest} from './portal';

const digits=(s:string)=>s.replace(/\D/g,'').replace(/^1(?=\d{10}$)/,'');
const endpoint='https://services.leadconnectorhq.com/contacts/';

// On an explicit duplicate rejection only, look up the provider's match. Never
// overwrite the original attribution, contact details, tags, or opt-outs.
export async function returningReceipt(response:Response,row:RangelRequest,locationId:string,apiKey:string,signal:AbortSignal,details:string){
 if(![400,409,422].includes(response.status))return;
 const refusal=await response.json().catch(()=>null);
 const id=refusal?.meta?.contactId;
 if(typeof id!=='string'||!/^[A-Za-z0-9_-]{5,90}$/.test(id)||!/duplicat/i.test(String(refusal.message)))return;
 const headers={Authorization:'Bearer '+apiKey,Version:'2021-07-28','Content-Type':'application/json'};
 const lookup=await fetch(endpoint+id,{signal,headers,redirect:'error'});
 if(!lookup.ok)return;
 const c=(await lookup.json())?.contact;
 if(!c||c.locationId!==locationId||c.id!==id||typeof c.email!=='string'||typeof c.phone!=='string'||
   c.email.trim().toLowerCase()!==row.email.trim().toLowerCase()||digits(row.phone)!==digits(c.phone))return;
 // Put the new building and price before longer attribution in the CRM preview.
 const p=row.proposal;
 const summary=[row.id.slice(0,8).toUpperCase(),row.region,row.facility,
   p?p.area+' sq ft, '+p.days+' visits/week, $'+p.monthly+'/month (estimate)':row.frequency]
    .filter(Boolean).join(' | ');
 const body=['Website request from a returning contact',summary,details,row.notes].join('\n').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const note=await fetch(endpoint+id+'/notes',{method:'POST',headers,signal,redirect:'error',body:JSON.stringify({body})});
 if(!note.ok){
  if(note.status>=500||note.status===408)throw Error('Unconfirmed note');
  return;
 }
 const saved=(await note.json())?.note;
 if(!saved?.id||(saved.contactId&&saved.contactId!==id))throw Error('Unconfirmed note');
 return {contact:c};
}
