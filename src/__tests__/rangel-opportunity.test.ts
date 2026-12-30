import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import office from '../../netlify/functions/rangel-office.mjs';
vi.mock('../../netlify/lib/connection',()=>({
 matches:(key:string,role:string)=>key==='test-bridge'&&role==='office',
 initialize:vi.fn(),settings:vi.fn()
}));
const base='https://services.leadconnectorhq.com';
const fetcher=vi.fn<typeof fetch>();
const location='test-office';
const env={GHL_LOCATION_ID:location,GHL_API_KEY:'test-token',SITE_NAME:'rngl'};
const contact={id:'contact-101',locationId:location,email:'Buyer@Example.org ',dnd:false};
const stages=['New Lead','Contacted','Consultation or Site Visit Scheduled','Walkthrough Held','Bid Sent','Follow Up','Closed Won','Closed Lost'];
const pipeline={id:'sales-pipeline',name:'Commercial Cleaning Customer Journey',locationId:location,
 stages:stages.map((name,i)=>({id:'stage-'+i,name}))};
const sale={ref:'ABCD1234',email:'buyer@example.org',contact:contact.id,location,building:'Example Office',phase:'new',amount:0};
const record={id:'opportunity-101',locationId:location,pipelineId:pipeline.id,pipelineStageId:'stage-0',
 contactId:contact.id,status:'open',monetaryValue:0,name:'Rangel | Example Office | ABCD1234'};
const near={...record,id:'opportunity-102',name:'Same contact, different building'};
const health={action:'pipeline-health'};
const sync=(body:object=sale)=>({action:'sales-sync',body});
const check=(body:object=sale)=>({action:'sales-check',body});
const invoke=(request:object,key='test-bridge')=>office(new Request('https://rangeljanitorial.com/.netlify/functions/rangel-office',
 {method:'POST',headers:{'X-Rangel-Office':key},body:JSON.stringify(request)}));
async function run(request:object){
 const response=await invoke(request);
 expect(response.status).toBe(200);
 expect(response.headers.get('cache-control')).toContain('no-store');
 const result=await response.json();
 expect(JSON.stringify(result)).not.toMatch(/@|Example Office|test-office|contact-101|sensitive|sales-pipeline/);
 return result;
}
function next(data:object,status=200){fetcher.mockResolvedValueOnce(Response.json(data,{status}));}
function page(rows:object[]){next({opportunities:rows,meta:{total:rows.length}});}
function start(c:object=contact,p:object=pipeline){next({contact:c});next({pipelines:[p]});}
function writes(){return fetcher.mock.calls.filter(([,init])=>init?.method!=='GET');}
function data(){return JSON.parse(String(writes()[0]?.[1]?.body));}

describe('isolated sales bridge with all provider traffic mocked',()=>{
 beforeEach(()=>{
  fetcher.mockReset().mockRejectedValue(Error('Unexpected call'));
  vi.stubGlobal('fetch',fetcher);
  vi.stubGlobal('Netlify',{env:{get:(key:keyof typeof env)=>env[key]}});
 });
 afterEach(()=>vi.unstubAllGlobals());
 it('requires the office token and rejects extra paths or location overrides',async()=>{
  for(const request of [health,sync(),check()]){
   expect((await invoke(request,'bad')).status).toBe(403);
   expect((await invoke({...request,path:'/contacts'})).status).toBe(403);
  }
  expect((await invoke({...health,body:{location:'another'}})).status).toBe(403);
  for(const changes of [{location:'other-office'},{ref:'ABCD'},{ref:'../../path'},{phase:'delete'},
    {contact:'bad/url'},{opportunity:''},{building:'QA | hijack'},{email:'bad,address@example.org'},
    {status:'won'},{amount:-1},{phase:'bid',amount:12.345},{phase:'won',amount:0},{phase:'new',amount:20}]){
   expect(await run(sync({...sale,...changes}))).toEqual({ok:false,error:'invalid-sale'});
  }
  expect(fetcher).not.toHaveBeenCalled();
 });
 it('reads pipeline names and stages only, retaining the provider status code',async()=>{
  next({pipelines:[{...pipeline,privateField:'sensitive'}]});
  expect(await run(health)).toEqual({status:200,pipelines:[{name:pipeline.name,stages}]});
  expect(fetcher).toHaveBeenCalledWith(base+'/opportunities/pipelines?locationId='+location,
    expect.objectContaining({method:'GET',redirect:'error',headers:expect.objectContaining({Version:'v3'})}));
  next({pipelines:[{...pipeline,locationId:undefined}]});
  expect(await run(health)).toEqual({status:200,pipelines:[{name:pipeline.name,stages}]});
  next({message:'sensitive'},401);
  expect(await run(health)).toEqual({status:401,pipelines:[]});
  for(const changes of [{locationId:'foreign'},{name:'sensitive@example.org'}]){
   next({pipelines:[{...pipeline,...changes}]});
   expect(await run(health)).toEqual({status:502,pipelines:[]});
  }
  expect(writes()).toHaveLength(0);
 });
 it('fails closed on unverifiable contact or suppression',async()=>{
  for(const changes of [{id:'wrong-101'},{locationId:'other'},{email:'other@example.org'},{dnd:true},{dnd:'false'},{dndSettings:{Email:'active'}},
    {dndSettings:{Email:{status:'active'}}},{dndSettings:{all:{status:'permanent'}}}]){
   next({contact:{...contact,...changes}});
   expect(await run(sync())).toMatchObject({ok:false});
  }
  expect(writes()).toHaveLength(0);
 });
 it('allows internal records with text-only DND, without changing preferences or sending',async()=>{
  for(const dnd of [undefined,null,false]){
   start({...contact,dnd,dndSettings:{SMS:{status:'permanent'},Email:{}}});
   page([record]);next({opportunity:record});
   expect(await run(sync())).toMatchObject({ok:true,opportunity:record.id});
  }
  expect(writes()).toHaveLength(0);
 });
 it('does not guess a pipeline, stage, or incomplete search page',async()=>{
  next({contact});next({message:'sensitive'},403);
  expect(await run(sync())).toEqual({ok:false,error:'pipeline-read-403'});
  for(const pipelines of [[{...pipeline,name:'Other'}],[pipeline,{...pipeline,id:'copy-pipeline'}]]){
   next({contact});next({pipelines});
   expect(await run(sync())).toEqual({ok:false,error:'pipeline-mismatch'});
  }
  start(contact,{...pipeline,stages:[...pipeline.stages,{id:'stage-copy',name:stages[0]}]});page([]);
  expect(await run(sync())).toEqual({ok:false,error:'stage-mismatch'});
  for(const bad of [{opportunities:[],meta:{total:1}},{opportunities:[],meta:{nextPageUrl:'sensitive'}},
   {opportunities:[],meta:{total:null}}]){
   start();next(bad);expect(await run(sync())).toEqual({ok:false,error:'search-incomplete'});
  }
  expect(writes()).toHaveLength(0);
 });
 it('refuses another contact even when a search matches the reference',async()=>{
  start();page([{...record,contactId:'wrong-contact'}]);
  expect(await run(sync())).toEqual({ok:false,error:'search-identity'});
  expect(writes()).toHaveLength(0);
 });
 it('uses the complete count for a reference-filtered result, ignoring unused page cursors',async()=>{
  start();next({opportunities:[record],meta:{total:'1',nextPageUrl:'untrusted',nextPage:2}});next({opportunity:record});
  expect(await run(sync())).toMatchObject({ok:true,opportunity:record.id});
  expect(writes()).toHaveLength(0);
  expect(fetcher.mock.calls.every(([url])=>String(url).startsWith(base+'/'))).toBe(true);
 });
 it('creates one new reference, preserving other buildings, and reads back the committed record',async()=>{
  start();page([near]);next({opportunity:{id:record.id}},201);next({opportunity:record});
  expect(await run(sync())).toEqual({ok:true,opportunity:record.id,stage:stages[0]});
  expect(String(fetcher.mock.calls[2][0])).toBe(base+'/opportunities/search?locationId=test-office&pipelineId=sales-pipeline&contactId=contact-101&status=all&limit=100&query=ABCD1234');
  expect(writes()).toHaveLength(1);
  expect(writes()[0][0]).toBe(base+'/opportunities/');
  expect(writes()[0][1]?.method).toBe('POST');
  expect(data()).toEqual({...record,id:undefined});
  expect(fetcher.mock.calls[4][0]).toBe(base+'/opportunities/'+record.id);
 });
 it('reuses a matching reference without an unnecessary write or touching unrelated records',async()=>{
  start();page([near,record]);next({opportunity:record});
  expect(await run(sync())).toEqual({ok:true,opportunity:record.id,stage:stages[0]});
  start();page([record,{...record,id:'different-id'}]);
  expect(await run(sync())).toEqual({ok:false,error:'opportunity-conflict'});
  start();page([{...record,name:'Different | ABCD1234'}]);
  expect(await run(sync())).toEqual({ok:false,error:'opportunity-conflict'});
  expect(writes()).toHaveLength(0);
 });
 it('checks without any mutation for absent, exact, mismatched and linked records',async()=>{
  start();page([near]);
  expect(await run(check())).toEqual({ok:false,error:'opportunity-missing'});
  start();page([record]);next({opportunity:record});
  expect(await run(check())).toEqual({ok:true,opportunity:record.id,stage:stages[0]});
  start();next({opportunity:record});
  expect(await run(check({...sale,phase:'bid',amount:2574,opportunity:record.id}))).toEqual({ok:false,error:'opportunity-drift'});
  start();next({opportunity:record});
  expect(await run(check({...sale,opportunity:record.id}))).toEqual({ok:true,opportunity:record.id,stage:stages[0]});
  expect(await run(check({...sale,mode:'force'}))).toEqual({ok:false,error:'invalid-sale'});
  expect(writes()).toHaveLength(0);
 });
 it('refuses reference collisions on search and on the authoritative read',async()=>{
  const collision={...record,name:'Rangel | Different Office | ABCD1234'};
  for(const action of [check,sync]){
   start();page([collision]);
   expect(await run(action())).toEqual({ok:false,error:'opportunity-conflict'});
   start();page([record]);next({opportunity:collision});
   expect(await run(action())).toEqual({ok:false,error:'opportunity-mismatch'});
   start();page([record]);next({opportunity:{...record,monetaryValue:910}});
   expect(await run(action())).toEqual({ok:false,error:'opportunity-drift'});
   start();page([record]);next({opportunity:{...record,pipelineStageId:'stage-4'}});
   expect(await run(action())).toEqual({ok:false,error:'opportunity-drift'});
  }
  expect(writes()).toHaveLength(0);
 });
 it.each(['timeout','unknown','duplicate','empty'])('recovers an exact committed create after %s using only GET',async failure=>{
  start();page([]);
  if(failure==='timeout')fetcher.mockRejectedValueOnce(Error('sensitive'));
  if(failure==='unknown')next({message:'sensitive'},502);
  if(failure==='duplicate')next({code:'OPPORTUNITY_NO_DUPLICATE',meta:{existingId:near.id}},400);
  if(failure==='empty')next({},201);
  page([record,near]);next({opportunity:record});
  expect(await run(sync())).toEqual({ok:true,opportunity:record.id,stage:stages[0]});
  expect(writes()).toHaveLength(1);
  expect(writes()[0][1]?.method).toBe('POST');
  expect(fetcher.mock.calls.slice(4).map(([url])=>url)).toEqual([fetcher.mock.calls[2][0],base+'/opportunities/'+record.id]);
 });
 it('rechecks duplicate-policy without ever targeting a contact-only suggestion',async()=>{
  start();page([]);next({code:'OPPORTUNITY_NO_DUPLICATE',meta:{existingId:near.id}},400);page([near]);
  expect(await run(sync())).toEqual({ok:false,error:'duplicate-policy'});
  expect(fetcher.mock.calls).toHaveLength(5);
  expect(fetcher.mock.calls.some(([url])=>String(url).endsWith(near.id))).toBe(false);
  expect(writes()).toHaveLength(1);
 });
 it('keeps uncertain creates on hold for conflicts, drift or an empty second read',async()=>{
  start();page([]);next({},503);page([record,{...record,id:'other-123'}]);
  expect(await run(sync())).toEqual({ok:false,error:'opportunity-conflict',uncertain:true});
  start();page([]);next({},503);page([record]);next({opportunity:{...record,status:'won'}});
  expect(await run(sync())).toEqual({ok:false,error:'opportunity-drift',uncertain:true});
  start();page([]);next({},503);page([]);
  expect(await run(sync())).toEqual({ok:false,error:'opportunity-write-503',uncertain:true});
  expect(writes()).toHaveLength(3);
  expect(writes().every(([,init])=>init?.method==='POST')).toBe(true);
 });
 it('checks a lost update by its pinned ID with no second PUT',async()=>{
  start();next({opportunity:record});fetcher.mockRejectedValueOnce(Error('timeout'));
  next({opportunity:{...record,pipelineStageId:'stage-1'}});
  expect(await run(sync({...sale,building:'More precise address',opportunity:record.id,phase:'contacted'})))
    .toEqual({ok:true,opportunity:record.id,stage:stages[1]});
  expect(writes()).toHaveLength(1);
  expect(data()).not.toHaveProperty('name');
  expect(fetcher.mock.calls[4][0]).toBe(base+'/opportunities/'+record.id);
 });
 it('does not claim a committed write if a building changed during verification',async()=>{
  start();page([]);next({opportunity:record},201);
  next({opportunity:{...record,name:'Rangel | Different Office | ABCD1234'}});
  expect(await run(sync())).toEqual({ok:false,error:'verify-mismatch',uncertain:true});
  expect(writes()).toHaveLength(1);
 });
 it('pins the opportunity, pipeline, location, reference, status and contact before updating',async()=>{
  for(const patch of [{id:'other-101'},{name:'Rangel | Other | 1234AAAA'},{pipelineId:'other-pipeline'},
    {contactId:'other-buyer'},{locationId:'other-location'},{status:'won'},{status:'lost'}]){
   start();next({opportunity:{...record,...patch}});
   expect(await run(sync({...sale,phase:'contacted',opportunity:record.id}))).toMatchObject({ok:false});
  }
  expect(writes()).toHaveLength(0);
 });
 it.each(['contacted','scheduled','held','bid','follow','won','lost'])('writes and verifies phase %s',async phase=>{
  const amount=['bid','follow','won','lost'].includes(phase)?1150.32:0;
  const index=['new','contacted','scheduled','held','bid','follow','won','lost'].indexOf(phase);
  const expected={status:['won','lost'].includes(phase)?phase:'open',monetaryValue:amount,pipelineStageId:'stage-'+index};
  start();next({opportunity:record});next({opportunity:{id:record.id}});next({opportunity:{...record,...expected}});
  expect(await run(sync({...sale,phase,amount,opportunity:record.id}))).toEqual({ok:true,opportunity:record.id,stage:stages[index]});
  expect(writes()).toHaveLength(1);
  expect(writes()[0][1]?.method).toBe('PUT');
  expect(fetcher.mock.calls.some(([url])=>String(url).includes('/opportunities/search'))).toBe(false);
  expect(data()).toEqual(expected);
 });
 it.each([['new',0],['contacted',4],['scheduled',5],['held',4],['bid',6],['follow',7],['won',8],['lost',0]] as const)(
  'matches the live Rangel journey for %s',async (phase,i)=>{
   const labels=['Prospects','Follow -UP Call','Cold Call - Interested','Follow-up Email Sent','Warm Lead',
    'Consultation or Site Visit Scheduled','Proposal Sent','Negotiation and Follow-up','Closed - Won','Service Started','Ongoing Customer Relationship'];
   const amount=['bid','follow','won','lost'].includes(phase)?2574:0;
   const updated={...record,status:['won','lost'].includes(phase)?phase:'open',monetaryValue:amount,pipelineStageId:'stage-'+i};
   start(contact,{...pipeline,stages:labels.map((name,k)=>({id:'stage-'+k,name}))});
   next({opportunity:record});next({opportunity:{id:record.id}});next({opportunity:updated});
   expect(await run(sync({...sale,phase,amount,opportunity:record.id}))).toEqual({ok:true,opportunity:record.id,stage:labels[i]});
  });
 it('allows abandoned only for a matching, labeled, previously linked internal test',async()=>{
  const request={...sale,building:'TEST QA Office Sacramento',email:'info@tothemaxmedia.com',phase:'abandoned',opportunity:record.id};
  for(const patch of [{email:sale.email},{building:'Office'},{opportunity:undefined}]){
   expect(await run(sync({...request,...patch}))).toEqual({ok:false,error:'invalid-sale'});
  }
  const qa={...contact,email:request.email};
  start(qa);next({opportunity:record});
  expect(await run(sync(request))).toEqual({ok:false,error:'opportunity-mismatch'});
  expect(writes()).toHaveLength(0);
  const test={...record,name:'Rangel | TEST QA Office Sacramento | ABCD1234'};
  start(qa);next({opportunity:test});next({opportunity:test});next({opportunity:{...test,status:'abandoned'}});
  expect(await run(sync(request))).toEqual({ok:true,opportunity:record.id,stage:stages[0]});
  expect(data()).toEqual({status:'abandoned',monetaryValue:0,pipelineStageId:record.pipelineStageId});
 });
 it.each([['OPPORTUNITY_NO_DUPLICATE','duplicate-policy'],['OPPORTUNITY_NO_OWNER_PERMISSION','pipeline-owner']])(
  'reports an explicit %s rejection without taking over a previous deal',async (code,error)=>{
   start();page([]);next({code,message:'sensitive',meta:{existingId:near.id}},400);
   expect(await run(sync())).toEqual({ok:false,error});
   expect(writes()).toHaveLength(1);
   expect(writes()[0][1]?.method).toBe('POST');
 });
 it('holds unrecognized failures for manual inspection',async()=>{
   start();page([]);next({code:'sensitive',meta:{existingId:near.id}},400);
   expect(await run(sync())).toEqual({ok:false,uncertain:true,error:'opportunity-write-400'});
 });
 it('reports every unconfirmed write without retry or returning provider payloads',async()=>{
  for(const patch of [{monetaryValue:99},{pipelineStageId:'stage-1'},{status:'won'},{contactId:'wrong-contact'}]){
   start();page([]);next({opportunity:record});next({opportunity:{...record,...patch}});
   expect(await run(sync())).toEqual({ok:false,uncertain:true,error:'verify-mismatch'});
  }
  start();page([]);next({message:'sensitive'},409);
  expect(await run(sync())).toEqual({ok:false,uncertain:true,error:'opportunity-write-409'});
  start();page([]);
  expect(await run(sync())).toEqual({ok:false,uncertain:true,error:'write-unconfirmed'});
  expect(writes()).toHaveLength(6);
 });
});
