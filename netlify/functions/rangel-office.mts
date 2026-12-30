import {pipelineHealth,salesCheck,salesSync} from '../lib/opportunity';
import {maxEncodedBid,readBid,uploadBid} from '../lib/bid-attachment';
import {screenQuery,screenPage} from '../lib/contact-screen';
import {readAppointment} from '../lib/appointment-read';
import {initialize,matches,settings} from '../lib/connection';
declare const Netlify:{env:{get:(k:string)=>string|undefined}};
const title='Rangel Janitorial Walkthrough';
const id=(s:unknown)=>typeof s==='string'&&/^[a-zA-Z0-9_-]{5,90}$/.test(s);
const fail=(status=403)=>new Response(null,{status});
const ok=(body:object)=>Response.json(body,{headers:{'Cache-Control':'private, no-store'}});
const env=(k:string)=>Netlify.env.get(k);
export default async function office(req:Request){
 if(req.method!=='POST'||new URL(req.url).origin!=='https://rangeljanitorial.com'||env('SITE_NAME')!=='rngl'
  ||!matches(req.headers.get('X-Rangel-Office')||'','office'))return fail();
 try{
  const raw=await req.text();
  if(raw.length>64000+maxEncodedBid)return fail(413);
  const input=JSON.parse(raw);
  const {action,token,path,body}=input;
  // Separate action so an older bridge can never send a bid without its PDF.
  const isBid=action==='bid-email';
  const isSale=action==='sales-sync'||action==='sales-check';
  const encoded=isBid&&typeof body?.bidPdf?.base64==='string'?body.bidPdf.base64.length:0;
  if(encoded>maxEncodedBid||raw.length-encoded>64000)return fail(413);
  if(action==='activate')return await initialize(token)?ok({linked:true}):fail();
  const key=env('GHL_API_KEY'),loc=env('GHL_LOCATION_ID');
  if(!key||!loc||!id(loc)){
   if(action==='pipeline-health')return ok({status:503,pipelines:[]});
   if(isSale)return ok({ok:false,error:'configuration-503'});
   return fail(503);
  }
  if(action==='bid-capability')return ok({bidPdf:true});
  async function crm(route:string,data?:object,version='2021-07-28',method?:'PUT'){
   const r=await fetch('https://services.leadconnectorhq.com'+route,{method:method||(data?'POST':'GET'),
    headers:{Authorization:'Bearer '+key,Accept:'application/json','Content-Type':'application/json',Version:version},
    ...(data?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(8500),redirect:'error'});
   if(r.status===400&&action==='sales-sync'&&route==='/opportunities/'&&data&&!method){
    const rejection=await r.json().catch(()=>null);
    // No provider messages or existing deal IDs should ever leave this bridge.
    if(rejection?.code==='OPPORTUNITY_NO_DUPLICATE'||rejection?.code==='OPPORTUNITY_NO_OWNER_PERMISSION'){
     return {error:400,reason:rejection.code};
    }
   }
   if(!r.ok)return {error:r.status};
   return await r.json();
  }
  // Never forward caller-supplied URLs, headers, locations, or arbitrary provider bodies.
  if(action==='pipeline-health'||isSale){
   if(Object.keys(input).some(k=>k!=='action'&&k!=='body'))return fail();
   if(action==='sales-check')return ok(await salesCheck(crm,loc,body));
   if(action==='sales-sync')return ok(await salesSync(crm,loc,body));
   if(body!==undefined&&(!body||typeof body!=='object'||Array.isArray(body)||
      Object.keys(body).some(k=>k!=='location')||('location' in body&&body.location!==loc)))return fail();
   return ok(await pipelineHealth(crm,loc));
  }
  if(action==='contact-screen'){
   if(Object.keys(input).some(k=>k!=='action'&&k!=='body'))return fail();
   const query=screenQuery(body,loc);
   if(!query)return fail();
   const page=screenPage(await crm(query.route),loc,query.previous);
   return page?ok(page):fail(502);
  }
  async function calendars(){
    const r=await crm('/calendars/?locationId='+loc);
    const list=(r.calendars||[]).filter((c:{name:string;locationId:string;isActive:boolean})=>c.name===title&&c.isActive&&c.locationId===loc);
    const c=list.length===1?list[0]:null;
    return {status:r.error||200,calendar:c?{id:c.id,locationId:loc,name:title,isActive:true,slotDuration:c.slotDuration,slotDurationUnit:c.slotDurationUnit}:null};
  }
  if(action==='status'){
   const config=await settings(env);
   const r=await calendars();
   return ok({linked:!!config('RANGEL_INTAKE_TOKEN'),location:loc,...r});
  }
  if(action==='email'||isBid){
   if(!id(body?.contact)||typeof body.subject!=='string'||typeof body.email!=='string'||/[,;<>]/.test(body.email)||!/^\S+@\S+\.\S+$/.test(body.email)||
     !/^(Cleaning bid|Preliminary cleaning proposal|Cleaning follow-up) \| Rangel Janitorial \| [0-9A-F]{8}$/.test(body.subject)||
     body.subject.startsWith('Cleaning bid |')!==isBid||
     typeof body.text!=='string'||!body.text.endsWith('Reference '+body.subject.slice(-8)))return fail();
   const bid=isBid?readBid(body.bidPdf,body.subject.slice(-8)):null;
   if((isBid&&!bid)||(!isBid&&'bidPdf' in body)||'attachments' in body||'attachmentUrls' in body)return fail();
   const {contact:c}=await crm('/contacts/'+body.contact);
   if(!c||c.locationId!==loc||c.id!==body.contact||c.dnd||c.email?.trim().toLowerCase()!==body.email.toLowerCase()||
     (c.dndSettings?.Email?.status&&c.dndSettings.Email.status.toLowerCase()!=='inactive'))return fail();
   const html='<div style="font:16px/1.6 Arial,sans-serif;color:#1e3925">'+body.text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br>')+'</div>';
   const attachment=bid?await uploadBid(key,c.id,bid):null;
   if(isBid&&!attachment)return fail(502);
   const sent=await crm('/conversations/messages',{type:'Email',contactId:c.id,subject:body.subject,html,
     ...(attachment?{attachments:[attachment],emailTo:body.email}:{})});
   const messageId=sent.messageId||sent.emailMessageId;
   return id(messageId)?ok(attachment?{messageId,attached:true}:{messageId}):fail(502);
  }
  if(action!=='visit'||typeof path!=='string'||!path.startsWith('/')||path.length>800)return fail();
  const u=new URL('https://local.invalid'+path);
  if(u.pathname==='/contacts/search/duplicate'&&!body){
   const q=new URLSearchParams({locationId:loc});
   const field=u.searchParams.get('email')?'email':'number';
   const value=u.searchParams.get(field);
   if(u.searchParams.get('locationId')!==loc||!value||value.length>254)return fail();
   q.set(field,value);
   const result=await crm('/contacts/search/duplicate?'+q);
   if(!result||result.error)return fail(502);
   const c=result.contact;
   if(c===null)return ok({contact:null});
   if(!id(c?.id)||c.locationId!==loc)return fail(502);
   return ok({contact:{id:c.id,locationId:loc,email:c.email,phone:c.phone,dnd:c.dnd,dndSettings:c.dndSettings}});
  }
  const {calendar:c}=await calendars();
  if(!c||!id(c.id))return fail(503);
  const base='/calendars/'+c.id,events='/calendars/events/appointments';
  if(!body&&path===base)return ok({calendar:c});
  if(!body&&u.pathname===base+'/free-slots'){
    const start=Number(u.searchParams.get('startDate')),end=Number(u.searchParams.get('endDate'));
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<Date.now()-86400000||end<=start||end-start>90000000)return fail();
    const result=await crm(base+'/free-slots?'+new URLSearchParams({startDate:String(start),endDate:String(end),timezone:'America/Los_Angeles'}));
    return result.error?fail(502):ok(result);
  }
  let event;
  if(body&&path===events&&body.locationId===loc&&body.calendarId===c.id&&id(body.contactId)&&typeof body.address==='string'&&
    Date.parse(body.startTime)>Date.now()&&Date.parse(body.endTime)-Date.parse(body.startTime)===Number(c.slotDuration)*(c.slotDurationUnit==='hours'?3600000:60000)){
   event=await crm(events,{locationId:loc,calendarId:c.id,contactId:body.contactId,title,startTime:body.startTime,endTime:body.endTime,address:body.address,
    appointmentStatus:'confirmed',toNotify:true,ignoreFreeSlotValidation:false,ignoreDateRange:false});
  }else if(!body&&path.startsWith(events+'/')){
   event=await readAppointment((route,version)=>crm(route,undefined,version),path,loc,c.id);
  }
  if(!event||event.calendarId!==c.id||event.locationId!==loc)return fail(502);
  const value={id:event.id,locationId:loc,calendarId:c.id,contactId:event.contactId,appointmentStatus:event.appointmentStatus,startTime:event.startTime,endTime:event.endTime};
  return ok(body?value:{event:value});
 }catch{return fail(502);}
}
