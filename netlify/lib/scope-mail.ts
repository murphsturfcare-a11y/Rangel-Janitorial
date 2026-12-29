import {calculatorOrigin} from './calculator-origin';
import {createHash} from 'node:crypto';
import {getStore} from '@netlify/blobs';
import {scopeExample,sampleFrequency,sampleVersion} from '../../src/lib/scope-example';
import scopes from './scopes.json';

const escapeHtml = (s:string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

// Use only the selected room schedule. No form fields, calculated amounts or customer details.
export function scopeMessage(facility:string, sample?:string) {
  const {key,label,terms,note}=scopeExample(facility);
  const expected='https://ybydyeafnjduypzatpse.supabase.co/storage/v1/object/sign/rangel-originals/rangel-sample-v'+sampleVersion+'-'+(key==='Medical / Dental'?'medical':key.toLowerCase())+'.pdf?token=';
  const pdf=sample?.startsWith(expected)&&/^[a-zA-Z0-9._-]+$/.test(sample.slice(expected.length))?sample:undefined;
  const rooms=pdf?'<p><a style="color:#25452d;font-weight:bold" href="'+pdf+'">Download the sample PDF</a> · Link available for 30 days.</p>':scopes[key].map(room=>
    '<h2 style="font-size:18px;color:#294c24;margin:24px 0 6px">'+escapeHtml(room.room)+'</h2>'+
    '<ul style="padding-left:20px;margin:0">'+room.tasks.map(([task,frequency])=>{
      const cadence=sampleFrequency(room.room,task,frequency);
      return '<li>'+escapeHtml(task)+(cadence==='Routine'?'':' <b>('+escapeHtml(cadence)+')</b>')+'</li>';
    }).join('')+'</ul>'
  ).join('');
  return {
    ...(pdf?{attachments:[pdf]}:{}),
    subject: 'Your sample cleaning scope | '+label+' | Rangel Janitorial',
    html: '<div style="max-width:620px;margin:auto;font:16px/1.5 Arial,sans-serif;color:#20372a">'+
      '<div style="background:#25452d;color:#fff;padding:18px;font-weight:bold">Rangel Janitorial</div>'+
      '<h1 style="font-size:24px">'+label+' · Sample scope of work</h1>'+
      (terms?'<p style="background:#eff6ea;padding:14px"><b>Example only · '+terms+'</b></p>':'')+
      '<p>'+note+'</p>'+rooms+
      '<p><a href="https://rangeljanitorial.com/compare-cleaning-bids">Compare two bids</a> · '+
      '<a href="https://rangeljanitorial.com/commercial-cleaning-quote#walkthrough">Request a walkthrough</a></p>'+
      '<p>Questions about a room or a task? Reply to this email or call Rangel Janitorial at <a href="tel:+19164262311">(916) 426-2311</a>.</p></div>',
  };
}

type Contact={id:string;email?:string;dnd?:boolean;dndSettings?:{Email?:{status?:string}}};
export async function sendScope(req:Request, contact:Contact, address:string, facility:string, apiKey:string, id:string, sample?:string) {
  const origin=new URL(req.url).origin;
  if (!['https://rangeljanitorial.com','https://www.rangeljanitorial.com'].includes(origin)
      || (origin!==req.headers.get('origin') && !calculatorOrigin(req))) return false;
  try {
    const email=address.trim().toLowerCase();
    const dnd=contact.dndSettings?.Email?.status?.toLowerCase();
    if (contact.dnd || (dnd && dnd!=='inactive') || contact.email?.trim().toLowerCase()!==email
        || /[,;<>\r\n]/.test(email)) return false;
    const message=scopeMessage(facility,sample);
    // The standalone offer specifically promises a fixed PDF. Never silently
    // substitute the main site's inline fallback when portal signing failed.
    if(calculatorOrigin(req)&&!message.attachments?.length)return false;
    // Limit repeats across submissions, including uncertain provider receipts. Store no contact fields.
    // The version identifies a new sample, not a new token on every signed link.
    // Old deploys and their receipts keep the original pdf-v1 namespace.
    const key=createHash('sha256').update(['pdf-v'+sampleVersion,new Date().toISOString().slice(0,10),scopeExample(facility).key,email].join('|')).digest('hex');
    const store=getStore({name:'rangel-scope-receipts',consistency:'strong'});
    const lock=await store.set(key,'pending',{onlyIfNew:true});
    if (!lock.modified) return (await store.get(key,{type:'text'}))==='accepted';
    const response=await fetch('https://services.leadconnectorhq.com/conversations/messages',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+apiKey,Version:'v4'},
      body:JSON.stringify({type:'Email',contactId:contact.id,...message}),
    });
    const receipt=response.ok?await response.json():null;
    if (!receipt?.messageId && !receipt?.emailMessageId) {
      console.error('scope_delivery',{submissionId:id,status:response.status});
      return false;
    }
    await store.set(key,'accepted').catch(()=>undefined);
    return true;
  } catch {
    console.error('scope_delivery',{submissionId:id,code:'UNCONFIRMED'});
    return false;
  }
}
