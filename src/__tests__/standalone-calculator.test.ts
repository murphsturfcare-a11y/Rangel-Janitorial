import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import release from '../../netlify/lib/calculator-release.json';
import estimate from '../../netlify/functions/cleaning-estimate.mjs';
import lead from '../../netlify/functions/lead.mjs';
import {sendScope} from '../../netlify/lib/scope-mail';

const host='officecleaningcalculator.com', origin='https://'+host;
const submissionId='8b75ba63-7b5d-4aa7-8e25-a4b9b3b3ef42';
const price={industry:'Office',squareFootage:5000,daysPerWeek:3,package:'standard',tasks:[]};
const body={
  submissionId, entryDomain:host,regionSlug:'sacramento',sourcePage:'/cleaning-calculator',formPlacement:'bottom',
  firstName:'Sample',lastName:'Buyer',phone:'9165550100',email:'buyer@example.test',website:'',
  attribution:{source:host,medium:'referral',campaign:'occ-sacramento-guide'},
  requestConsent:{noticeVersion:'request-followup-v1',privacyAcknowledged:true,followUpRequested:true},
  requestType:'quote',scopeEmail:true,cleaningEstimate:price,
};
const request=(path:string,payload:unknown,from=origin,target='https://rangeljanitorial.com',method='POST')=>
 new Request(target+'/.netlify/functions/'+path,{headers:{Origin:from,'Content-Type':'application/json'},method,body:method==='POST'?JSON.stringify(payload):undefined});
let settings:Record<string,string>;
const upstream=vi.fn<typeof fetch>();
beforeEach(()=>{
 settings={GHL_API_KEY:'test-only',GHL_LOCATION_ID:'dummy-location',RANGEL_INTAKE_TOKEN:'test',OFFICE_CALCULATOR_ENABLED:'true'};
 vi.stubGlobal('fetch',upstream);upstream.mockReset();
 vi.stubGlobal('Netlify',{env:{get:(key:string)=>settings[key]}});
 vi.spyOn(console,'info').mockImplementation(()=>{});
});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
describe('Standalone calculator boundary',()=>{
 it.each(['bridge', 'api', 'standalone', 'invalid'])('defaults to the tracked %s release mode', async mode => {
  delete settings.OFFICE_CALCULATOR_ENABLED;
  const previous = release.mode;
  try {
   release.mode = mode;
   for (const fn of [lead, estimate]) {
    expect((await fn(request('endpoint', null, origin, undefined, 'OPTIONS'))).status)
      .toBe(['api', 'standalone'].includes(mode) ? 204 : 403);
   }
  } finally { release.mode = previous; }
  expect(upstream).not.toHaveBeenCalled();
 });
 it('requires a deliberate switch for both functions and the original mail path',async()=>{
  settings.OFFICE_CALCULATOR_ENABLED='false';
  settings.LEAD_ALLOWED_ORIGINS=origin;
  expect((await estimate(request('cleaning-estimate',price))).status).toBe(403);
  expect((await lead(request('lead',body))).status).toBe(403);
  expect(await sendScope(request('lead',body),{id:'client',email:body.email},body.email,'Office','mock',submissionId)).toBe(false);
  expect(upstream).not.toHaveBeenCalled();
 });
 it.each(['http://officecleaningcalculator.com','https://officecleaningcalculator.com.example.org','https://www.officecleaningcalculator.com','https://preview.invalid'])('blocks %s',async from=>{
  for(const fn of [lead,estimate]){
   const res=await fn(request('endpoint',{},from));
   expect(res.status).toBe(403);expect(res.headers.has('Access-Control-Allow-Origin')).toBe(false);
  }
 });
 it('limits the new origin to the production target and handles preflight',async()=>{
  for(const fn of [lead,estimate]){
   expect((await fn(request('endpoint',body,origin,'https://preview.example.org'))).status).toBe(403);
   const response=await fn(request('endpoint',null,origin,undefined,'OPTIONS'));
   expect(response.status).toBe(204);expect(response.headers.get('Access-Control-Allow-Origin')).toBe(origin);
  }
 });
 it('accepts a valid request once and sends only the confirmed price to the portal',async()=>{
  const {pricingVersion}=await (await estimate(request('cleaning-estimate',price))).json();
  upstream.mockResolvedValueOnce(Response.json({contact:{id:'dummy-contact',email:body.email,dnd:true}})).mockResolvedValueOnce(Response.json({id:submissionId}));
  const r=await lead(request('lead',{...body,cleaningEstimateVersion:pricingVersion,total:1}));
  const receipt=await r.json();
  expect(receipt.outcome).toBe('accepted');expect(receipt.scopeEmail).toBe('unconfirmed');
  expect(receipt.proposal).toBeUndefined();expect(upstream).toHaveBeenCalledTimes(2);
  const [crm,mirror]=upstream.mock.calls.map(args=>JSON.parse(String(args[1]?.body)));
  expect(crm.tags).toContain('office-cleaning-calculator');
  expect(mirror.context.sampleRequested).toBe(true);expect(mirror.proposal.monthly).toBe(2574);
 });
 it('holds the standalone sample when the signed PDF is missing or belongs to another facility',async()=>{
  const customer={id:'practice',email:body.email};
  for(const file of [undefined,'https://example.test/file.pdf','https://ybydyeafnjduypzatpse.supabase.co/storage/v1/object/sign/rangel-originals/rangel-sample-v2-school.pdf?token=demo']){
   expect(await sendScope(request('lead',body),customer,body.email,'Office','mock',submissionId,file)).toBe(false);
  }
  expect(upstream).not.toHaveBeenCalled();
 });
 it('rejects invalid city, request, permission, package, metadata and stale prices before reaching the CRM',async()=>{
  const {pricingVersion}=await (await estimate(request('cleaning-estimate',price))).json();
  for(const patch of [{entryDomain:''},{sourcePage:'/'},{regionSlug:'murrieta'},{regionSlug:'elsewhere'},{requestConsent:null},{scopeEmail:false},{attribution:null},{cleaningEstimateVersion:'old'},{cleaningEstimate:{...price,package:'platinum'}}]){
   expect((await lead(request('lead',{...body,cleaningEstimateVersion:pricingVersion,...patch}))).status).toBeGreaterThanOrEqual(400);
  }
  expect(upstream).not.toHaveBeenCalled();
 });
});
