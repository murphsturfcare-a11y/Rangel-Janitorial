type Json=Record<string,unknown>;
type Crm=(path:string,data?:object,version?:string,method?:'PUT')=>Promise<unknown>;
type Stage={id:string;name:string};
type Pipeline={id:string;name:string;stages:Stage[]};
const pipelineName='Commercial Cleaning Customer Journey';
const phases=['new','contacted','scheduled','held','bid','follow','won','lost','abandoned'] as const;
type Phase=typeof phases[number];
type Sale={ref:string;location:string;contact:string;email:string;building:string;phase:Phase;amount:number;opportunity?:string};
const obj=(v:unknown):v is Json=>!!v&&typeof v==='object'&&!Array.isArray(v);
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{5,90}$/.test(v);
const text=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=180&&!/[<>@\p{Cc}]|https?:\/\//iu.test(v);
const label=(v:unknown):v is string=>text(v)&&!/(?:\d[ .()-]*){7}/.test(v);
const internal=(v:string)=>/^TEST QA .+/i.test(v.trim());
function valid(v:unknown,location:string):v is Sale {
 return obj(v)&&v.location===location&&id(location)&&id(v.contact)&&
  Object.keys(v).every(k=>['location','ref','contact','email','building','phase','amount','opportunity'].includes(k))&&
  typeof v.ref==='string'&&/^[A-F0-9]{8}$/.test(v.ref)&&text(v.building)&&!v.building.includes('|')&&
  typeof v.email==='string'&&v.email.length<=254&&/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(v.email)&&
  typeof v.amount==='number'&&Number.isSafeInteger(Math.round(v.amount*100))&&v.amount>=0&&Math.round(v.amount*100)/100===v.amount&&
  (v.opportunity===undefined||id(v.opportunity))&&phases.some(p=>p===v.phase)&&
  (!['bid','follow','won'].includes(String(v.phase))||v.amount>0)&&
  (!['new','contacted','scheduled','held','abandoned'].includes(String(v.phase))||v.amount===0)&&
  (v.phase!=='abandoned'||!!v.opportunity&&v.email.toLowerCase()==='info@tothemaxmedia.com'&&internal(v.building));
}
function code(response:unknown){
 const status=obj(response)?response.error:undefined;
 return typeof status==='number'&&Number.isInteger(status)&&status>=400&&status<=599?status:502;
}
async function pipelineList(crm:Crm,location:string):Promise<{status:number;pipelines:Pipeline[]}>{
 const invalid={status:502,pipelines:[]};
 try {
  const raw=await crm('/opportunities/pipelines?locationId='+location,undefined,'v3');
  if(!obj(raw)||raw.error||!Array.isArray(raw.pipelines)||raw.locationId!==undefined&&raw.locationId!==location)return {status:code(raw),pipelines:[]};
  const pipelines:Pipeline[]=[];
  for(const p of raw.pipelines){
   if(!obj(p)||!id(p.id)||p.locationId!==undefined&&p.locationId!==location||!label(p.name)||!Array.isArray(p.stages))return invalid;
   const stages:Stage[]=[];
   for(const s of p.stages){
    if(!obj(s)||!id(s.id)||!label(s.name)||stages.some(v=>v.id===s.id))return invalid;
    stages.push({id:s.id,name:s.name});
   }
   if(pipelines.some(v=>v.id===p.id))return invalid;
   pipelines.push({name:p.name,id:p.id,stages});
  }
  return {status:200,pipelines};
 }catch{return invalid;}
}
export async function pipelineHealth(crm:Crm,location:string){
 const {status,pipelines}=await pipelineList(crm,location);
 return {status,pipelines:pipelines.map(p=>({name:p.name,stages:p.stages.map(s=>s.name)}))};
}
const stageNames:Record<Exclude<Phase,'abandoned'>,string[]>={
 new:['prospects','new lead','new leads','new inquiry','new'],
 contacted:['warm lead','contacted','initial contact','contact made'],
 scheduled:['consultation or site visit scheduled','walkthrough scheduled','walkthrough booked','appointment scheduled','appointment booked'],
 held:['consultation or site visit completed','walkthrough completed','walkthrough held','appointment completed','appointment held'],
 bid:['bid sent','proposal sent','quote sent','estimate sent'],
 follow:['negotiation and follow up','follow up','proposal follow up','bid follow up','quote follow up'],
 won:['won','closed won','contract signed'],lost:['lost','closed lost']
};
function stageFor(pipeline:Pipeline,phase:Phase,prior?:Json){
 if(phase==='abandoned')return pipeline.stages.find(s=>s.id===prior?.pipelineStageId);
 const matches=pipeline.stages.filter(s=>stageNames[phase].includes(s.name.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()));
 // This office has no completed visit column. Do not fake another booking
 // or say a proposal was sent before the operator actually sends it.
 if(!matches.length&&phase==='held'){
  const qualified=pipeline.stages.filter(s=>s.name.trim().toLowerCase()==='warm lead');
  return qualified.length===1?qualified[0]:undefined;
 }
 if(!matches.length&&(phase==='won'||phase==='lost'))return pipeline.stages.find(s=>s.id===prior?.pipelineStageId);
 return matches.length===1?matches[0]:undefined;
}
function related(v:unknown,b:Sale,p:Pipeline):v is Json & {id:string;name:string}{
 return obj(v)&&id(v.id)&&v.locationId===b.location&&v.pipelineId===p.id&&v.contactId===b.contact&&
   typeof v.name==='string'&&(!obj(v.contact)||v.contact.id===undefined||v.contact.id===b.contact);
}
function tagged(name:string,ref:string){
 return name.startsWith('Rangel | ')&&name.endsWith(' | '+ref)&&name.split('|').length===3;
}

function opportunityName(b:Sale){
 return 'Rangel | '+b.building.trim()+' | '+b.ref;
}

// This lookup is shared by initial sync, read-only review and recovery. A short
// reference is not enough on its own to link a new request to an existing deal.
type Lookup={error:string}|{found?:Json & {id:string;name:string}};
async function lookup(crm:Crm,b:Sale,p:Pipeline):Promise<Lookup>{
 let existing=b.opportunity;
 if(!existing){
  const query=new URLSearchParams({locationId:b.location,pipelineId:p.id,contactId:b.contact,status:'all',limit:'100',query:b.ref});
  const page=await crm('/opportunities/search?'+query,undefined,'v3');
  if(!obj(page)||page.error)return {error:'search-read-'+code(page)};
  const rows=page.opportunities;
  // Some provider responses include a cursor even on the final page.
  // Check the complete count rather than trusting or following that URL.
  if(!Array.isArray(rows)||rows.length>=100||!obj(page.meta))return {error:'search-incomplete'};
  const total=page.meta.total;
  if(!(typeof total==='number'||typeof total==='string'&&/^\d+$/.test(total))||
     Number(total)!==rows.length)return {error:'search-incomplete'};
  if(!rows.every(r=>related(r,b,p)))return {error:'search-identity'};
  const hits=rows.filter(r=>r.name.toUpperCase().includes(b.ref));
  if(hits.length>1||hits.length&&hits[0].name!==opportunityName(b))return {error:'opportunity-conflict'};
  existing=hits[0]?.id;
 }
 if(!existing)return {};
 const before=await crm('/opportunities/'+existing,undefined,'v3');
 if(!obj(before)||before.error)return {error:'opportunity-read-'+code(before)};
 const old=before.opportunity;
 // A known, server-owned link can predate a more specific walkthrough
 // address. Never rename the provider's record from a changed portal label.
 if(!related(old,b,p)||old.id!==existing||!tagged(old.name,b.ref)||!p.stages.some(s=>s.id===old.pipelineStageId)||
   (!b.opportunity||b.phase==='abandoned')&&old.name!==opportunityName(b))return {error:'opportunity-mismatch'};
 return {found:old};
}

// The bridge's check action strips write capability and independently stops
// before the mutation path. A caller cannot turn a check into a sync via JSON.
export function salesCheck(crm:Crm,location:string,body:unknown){
 return reconcile((path,_,version)=>crm(path,undefined,version),location,body,true);
}
export function salesSync(crm:Crm,location:string,body:unknown){
 return reconcile(crm,location,body,false);
}

async function reconcile(crm:Crm,location:string,body:unknown,checkOnly:boolean){
 let writing=false;
 const fail=(error:string)=>({ok:false,error,...(writing?{uncertain:true}:{})});
 if(!valid(body,location))return fail('invalid-sale');
 const b=body;
 try{
  const raw=await crm('/contacts/'+b.contact);
  if(!obj(raw)||raw.error)return fail('contact-read-'+code(raw));
  const c=raw.contact;
  if(!obj(c)||c.id!==b.contact||c.locationId!==location||c._id!==undefined&&c._id!==c.id||
   typeof c.email!=='string'||c.email.trim().toLowerCase()!==b.email.toLowerCase())return fail('contact-mismatch');
  // The contact detail API may omit the global flag when only a channel
  // preference is set. This is a CRM record, never permission for outreach.
  if(c.dnd!=null&&c.dnd!==false)return fail('contact-restricted');
  if(c.dndSettings!=null){
   if(!obj(c.dndSettings))return fail('settings-unknown');
   for(const [channel,setting] of Object.entries(c.dndSettings)){
    if(!['email','all'].includes(channel.toLowerCase())||setting==null)continue;
    if(!obj(setting))return fail('settings-unknown');
    if(setting.status!=null&&setting.status!==''&&String(setting.status).toLowerCase()!=='inactive')
     return fail('channel-restricted');
   }
  }
  const {status,pipelines}=await pipelineList(crm,location);
  if(status!==200)return fail('pipeline-read-'+status);
  const choices=pipelines.filter(p=>p.name===pipelineName);
  if(choices.length!==1)return fail('pipeline-mismatch');
  const p=choices[0];

  const current=await lookup(crm,b,p);
  if('error' in current)return fail(current.error);
  const prior=current.found;
  const existing=prior?.id;
  if(checkOnly&&!existing)return fail('opportunity-missing');
  const stage=stageFor(p,b.phase,prior);
  if(!stage)return fail('stage-mismatch');
  const state=['won','lost','abandoned'].includes(b.phase)?b.phase:'open';
  const matches=(value:Json)=>value.pipelineStageId===stage.id&&value.status===state&&value.monetaryValue===b.amount;
  const success=(opportunity:string)=>({ok:true,opportunity,stage:stage.name});
  if(prior&&matches(prior))return success(prior.id);
  // We may observe another process's commit after a timeout. A previously
  // unlinked record with different terms must never be rolled back by a retry.
  if(checkOnly||prior&&!b.opportunity)return fail('opportunity-drift');
  if(prior&&prior.status!=='open')return fail('already-closed');
  const name=prior?.name??opportunityName(b);
  const change={pipelineStageId:stage.id,status:state,monetaryValue:b.amount};
  // A failed create can still have committed. Recheck once with GET only,
  // without adopting provider-suggested IDs or repeating POST/PUT.
  async function recover(error:string,refused=false){
   try{
    const checked=await lookup(crm,b,p);
    if('found' in checked&&checked.found){
     const saved=checked.found;
     return saved.name===name&&matches(saved)?success(saved.id):fail('opportunity-drift');
    }
    if('error' in checked&&['opportunity-mismatch','opportunity-conflict','search-identity'].includes(checked.error))
     return fail(checked.error);
   }catch{/* Preserve the original write result if the read is unavailable. */}
   return refused?{ok:false,error}:fail(error);
  }
  writing=true;
  let result:unknown;
  try{
   result=existing?await crm('/opportunities/'+existing,change,'v3','PUT'):
    await crm('/opportunities/',{...change,contactId:b.contact,locationId:location,pipelineId:p.id,name},'v3');
  }catch{return recover('write-unconfirmed');}
  if(!existing&&obj(result)&&result.error===400){
   if(result.reason==='OPPORTUNITY_NO_DUPLICATE')return recover('duplicate-policy',true);
   if(result.reason==='OPPORTUNITY_NO_OWNER_PERMISSION')return recover('pipeline-owner',true);
  }
  if(!obj(result)||result.error)return recover('opportunity-write-'+code(result));
  const ref=obj(result.opportunity)?result.opportunity.id:undefined;
  if(!id(ref)||existing&&ref!==existing)return recover('opportunity-unconfirmed');
  const after=await crm('/opportunities/'+ref,undefined,'v3');
  if(!obj(after)||after.error)return fail('verify-read-'+code(after));
  const saved=after.opportunity;
  if(!related(saved,b,p)||saved.id!==ref||saved.name!==name||!matches(saved))return fail('verify-mismatch');
  return success(ref);
 }catch{return fail(writing?'write-unconfirmed':'read-unavailable');}
}
