import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import lead from '../../netlify/functions/lead.mjs';
import { REQUEST_FOLLOWUP_NOTICE_VERSION } from '@/lib/leads';
import { getCleaningPricingVersion, readCleaningPricingPolicy } from '../../netlify/lib/cleaning-pricing';

const submissionId = '8b75ba63-7b5d-4aa7-8e25-a4b9b3b3ef42';
const pricingSettings: Record<string, string> = {
  CLEANING_BASE_HOURLY_RATE: '45', CLEANING_OFFICE_MARKUP_PERCENT: '0',
  CALCULATOR_PAYROLL_TAX_INSURANCE_PERCENT: '0', CALCULATOR_OVERHEAD_PERCENT: '0',
  CALCULATOR_PROFIT_MARKUP_PERCENT: '0', CALCULATOR_MISC_MONTHLY_COST: '0',
};
const estimateVersion = getCleaningPricingVersion(readCleaningPricingPolicy(name => pricingSettings[name]));
let settings: Record<string, string>;
const estimate = { industry: 'Office', squareFootage: 10_000, daysPerWeek: 5, tasks: [], package: 'standard' };
const valid = {
  submissionId, regionSlug: 'sacramento', formPlacement: 'bottom', sourcePage: '/',
  website: '', firstName: 'Jamie', lastName: 'Test', phone: '(916) 555-0100', email: 'jamie@example.test',
  facilityType: '', frequency: '', referralSource: '', message: 'Please contact me about our office.',
  requestType: 'quote',
  requestConsent: { noticeVersion: REQUEST_FOLLOWUP_NOTICE_VERSION, privacyAcknowledged: true, followUpRequested: true },
  cleaningEstimate: estimate, cleaningEstimateVersion: estimateVersion,
};
const messageFieldId = 'V3Is6asWPYYuj2lWnjIG';
const detailsFieldId = 'swxhJlbYtJHOTPi41zwy';
const fetchMock = vi.fn<typeof fetch>();

function request(body: unknown) {
  return new Request('https://rangeljanitorial.com/.netlify/functions/lead', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://rangeljanitorial.com' },
    body: JSON.stringify(body),
  });
}

function upstreamPayload() {
  return JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
}

function customField(id: string): string {
  return upstreamPayload().customFields.find((entry: { id: string }) => entry.id === id).field_value;
}

beforeEach(() => {
  settings = { ...pricingSettings, GHL_API_KEY: 'test-only-key', GHL_LOCATION_ID: 'test-office' };
  vi.stubGlobal('Netlify', { env: { get: (key: string) => settings[key] } });
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(Response.json({ contact: { id: 'accepted' } }));
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('calculator lead delivery', () => {
  it('preserves customer notes and includes the selected estimate in the existing owner-email and audit fields', async () => {
    const response = await lead(request(valid));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, outcome: 'accepted', submissionId });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const notes = customField(messageFieldId);
    expect(notes.startsWith(valid.message + '\n\nCleaning calculator estimate (budget only)')).toBe(true);
    expect(notes).toContain('Industry: Office');
    expect(notes).toContain('Facility size: 10,000 sq ft');
    expect(notes).toContain('Cleaning schedule: 5 days per week');
    expect(notes).toContain('Estimated visits per month: 22');
    expect(notes).toContain('Selected tasks: None');
    expect(notes).toContain('Package: Standard');
    expect(notes).toContain('Estimated cost per visit: $180.00');
    expect(notes).toContain('Estimated monthly cost: $3,960.00');
    expect(notes).toContain('not a booking or final quote');
    const audit = customField(detailsFieldId);
    expect(audit).toContain('Page: /\nForm: bottom');
    expect(audit).toContain('Estimated monthly cost: $3,960.00');
    expect(audit).not.toContain(valid.message);
    expect(upstreamPayload().tags).toContain('facility-office-building');
    expect(upstreamPayload().tags).toContain('freq-daily-5x-week-');
  });

  it('recomputes prices and task descriptions instead of trusting client totals or form choices', async () => {
    const response = await lead(request({
      ...valid,
      facilityType: 'Medical / Dental', frequency: 'Monthly',
      cleaningEstimate: {
        ...estimate, package: 'detailed', tasks: ['door-handles', 'baseboards'],
        monthlyCost: 0, costPerVisit: 0, label: 'Platinum free forever',
      },
    }));
    expect(response.status).toBe(200);
    const notes = customField(messageFieldId);
    expect(notes).toContain('Package: Detailed');
    expect(notes).toContain('Estimated cost per visit: $216.70');
    expect(notes).toContain('Estimated monthly cost: $4,767.40');
    expect(notes).toMatch(/Selected tasks: .*Door Handles.*Baseboards/i);
    expect(JSON.stringify(upstreamPayload())).not.toMatch(/Platinum free forever|Medical \/ Dental|freq-monthly/);
    expect(upstreamPayload().tags).toContain('facility-office-building');
  });

  it.each([2, 4, 6, 7])('retains an exact %i-day schedule in CRM and the owner notification', async daysPerWeek => {
    const response = await lead(request({ ...valid, cleaningEstimate: { ...estimate, daysPerWeek } }));
    expect(response.status).toBe(200);
    expect(upstreamPayload().customFields).toContainEqual({ id: 'npSugoNIifW9NuoWENST', field_value: daysPerWeek + 'x per week' });
    expect(customField(messageFieldId)).toContain('Cleaning schedule: ' + daysPerWeek + ' days per week');
  });

  it.each([
    ['Office', 'Office Building'], ['Large Office [10-15]', 'Office Building'],
    ['Large Office [15-20]', 'Office Building'], ['Industrial', 'Industrial / Warehouse'],
    ['Restaurant', 'Other'], ['Dealership', 'Other'],
  ])('routes %s using its server-derived facility category', async (industry, facilityType) => {
    const response = await lead(request({ ...valid, cleaningEstimate: { ...estimate, industry } }));
    expect(response.status).toBe(200);
    expect(upstreamPayload().customFields).toContainEqual({ id: 'fVouV566y2CSCh8GmHzp', field_value: facilityType });
    expect(customField(messageFieldId)).toContain('Industry: ' + industry);
  });

  it.each(['sacramento', 'murrieta', 'walnut-creek'])('preserves paid source metadata for the %s landing page', async regionSlug => {
    const response = await lead(request({
      ...valid, regionSlug, sourcePage: '/quote/' + regionSlug,
      leadOrigin: { channel: 'google-ads', basis: 'current-google-paid-utm' },
    }));
    expect(response.status).toBe(200);
    expect(upstreamPayload().tags).toContain('location-' + regionSlug);
    expect(upstreamPayload().tags).toContain('lead-channel-google-ads');
    expect(customField(detailsFieldId)).toContain('Page: /quote/' + regionSlug);
    expect(customField(messageFieldId)).toContain('Estimated monthly cost: $3,960.00');
  });

  it.each([null, [], {}, false, 'Office',
    { ...estimate, squareFootage: 0 }, { ...estimate, squareFootage: -10 },
    { ...estimate, squareFootage: 1_000_001 }, { ...estimate, daysPerWeek: 8 },
    { ...estimate, industry: '<script>' }, { ...estimate, package: 'free' },
    { ...estimate, tasks: ['unlisted-task'] }, { ...estimate, tasks: ['baseboards', 'baseboards'] },
  ])('rejects a malformed estimate before contacting CRM: %j', async cleaningEstimate => {
    const response = await lead(request({ ...valid, cleaningEstimate }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ success: false, outcome: 'rejected', code: 'INVALID_INPUT', retryAllowed: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not extend homepage source permission to ordinary quote requests', async () => {
    const response = await lead(request({ ...valid, cleaningEstimate: undefined }));
    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('leaves ordinary regional quote notes unchanged', async () => {
    const response = await lead(request({ ...valid, cleaningEstimate: undefined, sourcePage: '/locations/sacramento' }));
    expect(response.status).toBe(200);
    expect(customField(messageFieldId)).toBe(valid.message);
    expect(customField(detailsFieldId)).not.toContain('calculator');
  });

  it('does not invent extra notes when only an estimate was supplied', async () => {
    const response = await lead(request({ ...valid, message: '' }));
    expect(response.status).toBe(200);
    expect(customField(messageFieldId).startsWith('Cleaning calculator estimate (budget only)')).toBe(true);
    expect(customField(messageFieldId)).not.toContain('No additional notes provided');
  });

  it('retains uncertain-delivery handling for calculator leads and never retries an upstream failure', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 503 }));
    const response = await lead(request(valid));
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ success: false, outcome: 'unknown', retryAllowed: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/Jamie|example\.test|calculator|3,960/);
  });

  it.each([undefined, null, '', '   ', 0, {}, []])('requires a reload for a missing or unusable preview revision: %j', async cleaningEstimateVersion => {
    const response = await lead(request({ ...valid, cleaningEstimateVersion }));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      success: false, outcome: 'rejected', code: 'ESTIMATE_EXPIRED', retryAllowed: false,
      message: 'Please reload this page and review your refreshed estimate before sending it.',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['old-revision', estimateVersion + ' '])('allows edit-and-refresh for a stale known preview revision: %j', async cleaningEstimateVersion => {
    const response = await lead(request({ ...valid, cleaningEstimateVersion }));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      success: false, outcome: 'rejected', code: 'ESTIMATE_EXPIRED', retryAllowed: true,
      message: 'Your estimate needs to be refreshed. Please edit your estimate and review the updated price before sending it.',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an old estimate after private pricing changes, without delivering a different quote', async () => {
    settings.CALCULATOR_OVERHEAD_PERCENT = '26';
    const response = await lead(request(valid));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'ESTIMATE_EXPIRED' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('accepts a refreshed preview and applies private costs without exposing the assumptions in customer-facing details', async () => {
    settings = {
      ...settings, CLEANING_BASE_HOURLY_RATE: '60', CLEANING_OFFICE_MARKUP_PERCENT: '10',
      CALCULATOR_PAYROLL_TAX_INSURANCE_PERCENT: '25', CALCULATOR_OVERHEAD_PERCENT: '26',
      CALCULATOR_PROFIT_MARKUP_PERCENT: '30',
    };
    const cleaningEstimateVersion = getCleaningPricingVersion(readCleaningPricingPolicy(name => settings[name]));
    const response = await lead(request({
      ...valid, cleaningEstimateVersion, cleaningEstimate: { ...estimate, squareFootage: 2000, daysPerWeek: 2 },
    }));
    expect(response.status).toBe(200);
    expect(customField(messageFieldId)).toContain('Estimated cost per visit: $128.70');
    expect(customField(messageFieldId)).toContain('Estimated monthly cost: $1,158.30');
    expect(customField(detailsFieldId)).toContain('Estimate pricing revision: ' + cleaningEstimateVersion);
    expect(customField(messageFieldId)).not.toMatch(/payroll|insurance|overhead|profit|misc|markup/i);
  });

  it.each([
    ['CALCULATOR_PAYROLL_TAX_INSURANCE_PERCENT', 'NaN'], ['CALCULATOR_OVERHEAD_PERCENT', ''],
    ['CALCULATOR_PROFIT_MARKUP_PERCENT', '-1'], ['CALCULATOR_MISC_MONTHLY_COST', 'Infinity'],
  ])('does not send a calculator lead with invalid private configuration %s', async (name, value) => {
    settings[name] = value;
    const response = await lead(request(valid));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ success: false, outcome: 'rejected', code: 'ESTIMATE_UNAVAILABLE', retryAllowed: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('delivers a matching inclusive estimate when all pricing environment settings are absent', async () => {
    settings = { GHL_API_KEY: 'test-only-key', GHL_LOCATION_ID: 'test-office' };
    const cleaningEstimateVersion = getCleaningPricingVersion(readCleaningPricingPolicy(() => undefined));
    const response = await lead(request({
      ...valid, cleaningEstimateVersion, cleaningEstimate: { ...estimate, squareFootage: 2000, daysPerWeek: 2 },
    }));
    expect(response.status).toBe(200);
    expect(customField(messageFieldId)).toContain('Estimated cost per visit: $79.20');
    expect(customField(messageFieldId)).toContain('Estimated monthly cost: $712.80');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps ordinary regional lead delivery available when calculator configuration is absent', async () => {
    settings = { GHL_API_KEY: 'test-only-key', GHL_LOCATION_ID: 'test-office' };
    const response = await lead(request({
      ...valid, sourcePage: '/locations/sacramento', cleaningEstimate: undefined, cleaningEstimateVersion: undefined,
    }));
    expect(response.status).toBe(200);
    expect(customField(messageFieldId)).toBe(valid.message);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('Rangel proposals', () => {
  it.each([
    ['Office','Conference Rooms'],['Industrial','Plant Offices'],['Restaurant','Bar'],['Dealership','Showroom'],
    ['School','Classrooms'],['Retail','Loading Dock'],['Church','Sanctuary Areas'],['Medical / Dental','Patient/Exam Areas'],
  ])('returns %s tasks only after a receipt', async (facility,room) => {
    const base = ['Office','Industrial','Restaurant','Dealership'].includes(facility);
    const data = await (await lead(request({...valid,cleaningEstimate:{...estimate,...(base ? {industry:facility} : {facility}), monthly:0, rooms:[]}}))).json();
    expect(data.proposal.rooms.map((r:{room:string}) => r.room)).toContain(room);
    expect(data.proposal.monthly).toBeGreaterThan(0);
    expect(data.proposal.days).toBe(5);
    expect(data.proposal.officeBenchmark).toBe(!base);
    expect(JSON.stringify(data)).not.toContain('example.test');
    expect(customField(messageFieldId)).toContain('on-site walkthrough');
  });
  it('does not mirror an uncertain receipt or expose the scope', async () => {
    settings.RANGEL_INTAKE_TOKEN = 'fixture';
    fetchMock.mockResolvedValueOnce(Response.json({}));
    const data = await (await lead(request(valid))).json();
    expect(data.outcome).toBe('unknown');
    expect(data.proposal).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('keeps the CRM receipt on a portal failure and mirrors only the server price', async () => {
    settings.RANGEL_INTAKE_TOKEN = 'fixture';
    fetchMock.mockResolvedValueOnce(Response.json({contact:{id:'ok'}})).mockRejectedValueOnce(Error('offline'));
    const data = await (await lead(request(valid))).json();
    expect(data.proposal.monthly).toBe(3960);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({id:submissionId, proposal:data.proposal});
    expect(console.error).toHaveBeenCalledWith('rangel_mirror_pending', {submissionId});
  });
  it('rejects a mismatched facility or service area', async () => {
    expect((await lead(request({...valid,cleaningEstimate:{...estimate,industry:'Industrial',facility:'Church'}}))).status).toBe(400);
    expect((await lead(request({...valid,sourcePage:'/locations/murrieta/riverside'}))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('Walkthrough without a floor plan',()=>{
  const direct={...valid,cleaningEstimate:undefined,cleaningEstimateVersion:undefined,requestType:'walkthrough',
    sourcePage:'/compare-cleaning-bids',entryDomain:'worryfreecommercialcleaning.com',bidDeadline:'2027-03-01',
    scopeRequest:{facility:'Office',questions:[1]},bidA:'do not relay'};
  it('sends only selected topics, releases scope after receipt and never fabricates pricing',async()=>{
    settings.RANGEL_INTAKE_TOKEN='fixture';
    fetchMock.mockResolvedValueOnce(Response.json({contact:{id:'ok'}})).mockResolvedValueOnce(Response.json({id:submissionId}));
    const response=await (await lead(request(direct))).json();
    expect(response.proposal).toBeUndefined();
    expect(response.scope.rooms.length).toBe(6);
    const row=JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(row.scope).toEqual(response.scope);
    expect(row.context).toMatchObject({deadline:direct.bidDeadline,domain:direct.entryDomain,questions:[expect.stringContaining('corners and edges')]});
    expect(customField(messageFieldId)).toContain('2027-03-01');
    expect(customField(messageFieldId)).not.toContain('refrigerator');
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain('do not relay');
  });
  it('rejects fabricated schedules and invalid deadlines before delivery',async()=>{
    for (const bad of [{requestType:'quote'},{sourcePage:'/locations/sacramento'},{scopeRequest:{facility:'Other',questions:[]}},{scopeRequest:{facility:'School',questions:[1,1]}},{bidDeadline:'2027-02-29'},{cleaningEstimate:estimate}]) {
      expect((await lead(request({...direct,...bad}))).status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('withholds the unpriced scope on an uncertain CRM response',async()=>{
    fetchMock.mockResolvedValueOnce(Response.json({}));
    const result=await (await lead(request(direct))).json();
    expect(result.scope).toBeUndefined();
    expect(result.outcome).toBe('unknown');
  });
});

const locks=vi.hoisted(()=>new Map<string,string>());
vi.mock('@netlify/blobs',()=>({getStore:()=>({
  get: async (key:string)=>locks.get(key),
  set: async (key:string,value:string,options?:{onlyIfNew?:boolean})=>{
    if (options?.onlyIfNew && locks.has(key)) return {modified:false};
    locks.set(key,value);
    return {modified:true};
  },
})}));

describe('requested fixed scope',()=>{
  const body = {...valid,scopeEmail:true,sourcePage:'/cleaning-calculator',attribution:{source:'listkit',medium:'email',campaign:'offices'}};
  const contact = {id:'example',email:valid.email,dnd:false};
  beforeEach(()=>locks.clear());
  it('preserves five days in the office record, sends the three-day example once and tags the source',async()=>{
    fetchMock.mockResolvedValueOnce(Response.json({contact})).mockResolvedValueOnce(Response.json({messageId:'sent'}));
    const result=await (await lead(request(body))).json();
    expect(result.scopeEmail).toBe('accepted');
    expect(upstreamPayload().source).toContain('ListKit email');
    expect(result.proposal.days).toBe(5);
    expect(fetchMock.mock.calls[1][0]).toBe('https://services.leadconnectorhq.com/conversations/messages');
    const mail=JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(mail.html).toContain('3 visits per week');
    expect(mail.html).not.toContain('$');
    expect(mail.html).not.toMatch(/Jamie|jamie@|10,000|5 visits|\{\{/);
    for(const room of result.proposal.rooms) expect(mail.html).toContain(room.room.replaceAll('&','&amp;'));
    fetchMock.mockResolvedValueOnce(Response.json({contact}));
    await lead(request({...body,cleaningEstimate:{...estimate,daysPerWeek:2}}));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
  it.each([{...contact,dnd:true},{...contact,dndSettings:{Email:{status:'active'}}},{...contact,email:'different@example.test'}])('respects contact restrictions',async blocked=>{
    fetchMock.mockResolvedValueOnce(Response.json({contact:blocked}));
    expect(await (await lead(request(body))).json()).toMatchObject({success:true,scopeEmail:'unconfirmed'});
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('returns only the right customer PDF after the private portal accepts the receipt',async()=>{
    settings.RANGEL_INTAKE_TOKEN='fixture';
    const pdf='https://ybydyeafnjduypzatpse.supabase.co/storage/v1/object/sign/rangel-originals/rangel-sample-v2-office.pdf?token=a.b.c';
    const {scopeMessage}=await import('../../netlify/lib/scope-mail');
    expect(scopeMessage('Office',pdf.replace('rangel-sample-v2-office','Office')).attachments).toBeUndefined();
    expect(scopeMessage('Office',pdf.replace('-v2-', '-')).attachments).toBeUndefined();
    expect(scopeMessage('Church',pdf).attachments).toBeUndefined();
    fetchMock.mockResolvedValueOnce(Response.json({contact})).mockResolvedValueOnce(Response.json({id:submissionId,sample:pdf})).mockResolvedValueOnce(Response.json({messageId:'sent'}));
    const result=await (await lead(request(body))).json();
    expect(result.scopeEmail).toBe('accepted');
    expect(JSON.stringify(result)).not.toContain('token=');
    const mail=JSON.parse(String(fetchMock.mock.calls[2][1]?.body));
    expect(new Headers(fetchMock.mock.calls[1][1]?.headers).get('X-Rangel-Sample-Version')).toBe('2');
    expect(mail.attachments).toEqual([pdf]);
    expect(mail.html).not.toContain('$');
    expect(mail.html).toContain('Download the sample PDF');
    expect(mail.html).not.toMatch(/Jamie|jamie@|10,000|5 visits/);
  });
  it('keeps the printable copy and never retries a failed email',async()=>{
    fetchMock.mockResolvedValueOnce(Response.json({contact})).mockResolvedValueOnce(new Response(null,{status:403}));
    const data=await (await lead(request(body))).json();
    expect(data).toMatchObject({success:true,scopeEmail:'unconfirmed'});
    expect(data.proposal.rooms.length).toBeGreaterThan(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it.each(['Office','Large Office [example]','Dealership','Restaurant','Retail','School','Church','Industrial','Medical / Dental'])('keeps all %s customer samples price-free and tied to the matching file', async facility=>{
    const {scopeMessage}=await import('../../netlify/lib/scope-mail');
    const kind=facility.startsWith('Large Office')?'office':facility==='Medical / Dental'?'medical':facility.toLowerCase();
    const file='https://ybydyeafnjduypzatpse.supabase.co/storage/v1/object/sign/rangel-originals/rangel-sample-v2-'+kind+'.pdf?token=a.b.c';
    expect(scopeMessage(facility,file).attachments).toEqual([file]);
    expect(scopeMessage(facility,file).html).not.toContain('$');
    expect(scopeMessage(facility).html).not.toContain('$');
  });
  it('keeps the school hallway exception out of the standard each-visit list', async()=>{
    const {scopeMessage}=await import('../../netlify/lib/scope-mail');
    expect(scopeMessage('School').html).toContain('36 in. scrubber <b>(3 days a week)</b>');
  });
  it('deduplicates the new scope across signed tokens without reusing an older priced receipt', async()=>{
    const {sendScope}=await import('../../netlify/lib/scope-mail');
    const {createHash}=await import('node:crypto');
    const day=new Date().toISOString().slice(0,10);
    const old=createHash('sha256').update(['pdf-v1',day,'Office',valid.email].join('|')).digest('hex');
    locks.set(old,'accepted');
    fetchMock.mockResolvedValueOnce(Response.json({messageId:'accepted-v2'}));
    const url='https://ybydyeafnjduypzatpse.supabase.co/storage/v1/object/sign/rangel-originals/rangel-sample-v2-office.pdf?token=';
    for(const token of ['one','two'])expect(await sendScope(request(body),contact,valid.email,'Office','fake',submissionId,url+token)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(locks.get(old)).toBe('accepted');
    expect(locks.size).toBe(2);
  });
  it.each(['Medical / Dental','Church','Industrial'])('omits contradictory terms for %s',async facility=>{
    const {scopeMessage}=await import('../../netlify/lib/scope-mail');
    expect(scopeMessage(facility).html).not.toMatch(/\$[0-9]|visits per week/);
  });
});
