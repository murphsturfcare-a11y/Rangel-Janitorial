import { calculatorOrigin, calculatorHost, calculatorCampaign } from '../lib/calculator-origin';
import {returningReceipt} from '../lib/returning';
import { sendScope } from '../lib/scope-mail';
import { entryDomain, validDeadline } from '../../src/lib/bids';
import { walkthrough } from '../lib/scope-samples';
import { createProposal } from '../lib/proposal';
import { mirrorRequest, type RangelRequest } from '../lib/portal';
import { randomUUID } from 'node:crypto';
import regions from '../../src/data/regions.json';
import { facilityOptions, frequencyOptions, referralOptions, leadLimits, submissionIdPattern, REQUEST_FOLLOWUP_NOTICE_VERSION, type LeadResult } from '../../src/lib/leads';
import { adClickKeys, normalizeAdAttribution } from '../../src/lib/ad-clicks';
import { campaignLabelKeys, classifyLeadSource, normalizeCampaignLabels, normalizeLeadOrigin } from '../../src/lib/lead-source';
import { cleaningPackages, cleaningTasks, normalizeCleaningEstimateInput, type CleaningEstimate, type CleaningEstimateInput } from '../../src/lib/cleaning-estimate';
import { calculateCleaningEstimate, getCleaningPricingVersion, PricingConfigurationError, readCleaningPricingPolicy } from '../lib/cleaning-pricing';

declare const Netlify: { env: { get(name: string): string | undefined } };

const GHL_API_URL = 'https://services.leadconnectorhq.com/contacts/';
const MAX_BODY_BYTES = 16_384;
const UPSTREAM_TIMEOUT_MS = 8_000;
const CUSTOM_FIELD_IDS = {
  facilityType: 'fVouV566y2CSCh8GmHzp',
  frequency: 'npSugoNIifW9NuoWENST',
  referralSource: '35dEadwR8DjeqFd7wiKH',
  message: 'V3Is6asWPYYuj2lWnjIG',
  requestDetails: 'swxhJlbYtJHOTPi41zwy',
};

// Netlify enforces this across invocations, before calling the function.
// https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/
export const config = {
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 10 },
};

function getEnv(name: string): string | undefined {
  return typeof Netlify === 'undefined' ? undefined : Netlify.env.get(name);
}

function allowedOrigins(): Set<string> {
  const origins = new Set(['https://rangeljanitorial.com', 'https://www.rangeljanitorial.com', 'http://localhost:3000']);
  // Explicit preview origins only, with sandbox CRM credentials configured for that deploy context.
  for (const value of (getEnv('LEAD_ALLOWED_ORIGINS') || '').split(',')) {
    try {
      const url = new URL(value.trim());
      if (url.protocol === 'https:' && url.origin === value.trim()) origins.add(url.origin);
    } catch { /* Ignore invalid deployment configuration entries. */ }
  }
  return origins;
}

class InputError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  const declaredLength = Number(req.headers.get('content-length'));
  if (declaredLength > MAX_BODY_BYTES) throw new InputError('The request is too large.', 413);
  const reader = req.body?.getReader();
  if (!reader) throw new InputError('Please complete the quote form.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new InputError('The request is too large.', 413);
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    const body: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body as Record<string, unknown>;
  } catch { throw new InputError('Please submit a valid quote form.'); }
}

function field(body: Record<string, unknown>, key: string, maxLength: number, required = false): string {
  const value = body[key] ?? '';
  if (typeof value !== 'string' || value.length > maxLength || /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) {
    throw new InputError('Please check the ' + key.replace(/([A-Z])/g, ' $1').toLowerCase() + ' field.');
  }
  const trimmed = value.trim();
  if (required && !trimmed) throw new InputError('Please fill in all required fields.');
  return trimmed;
}

function choice(body: Record<string, unknown>, key: string, choices: readonly string[]): string {
  const value = field(body, key, 100);
  if (value && !choices.includes(value)) throw new InputError('Please select an available form option.');
  return value;
}

function attribution(body: Record<string, unknown>): string[] {
  // Only conventional campaign labels: never copy arbitrary query strings or URLs into CRM/analytics.
  if (body.attribution == null) return [];
  if (typeof body.attribution !== 'object' || Array.isArray(body.attribution)) throw new InputError('Invalid attribution.');
  const values = normalizeCampaignLabels(body.attribution);
  return campaignLabelKeys.flatMap(key => values[key] ? [key + ': ' + values[key]] : []);
}

function adAttribution(body: Record<string, unknown>): string[] {
  if (body.adAttribution == null) return [];
  const clean = normalizeAdAttribution(body.adAttribution);
  if (!clean) throw new InputError('Please reload the form to refresh advertising preferences.');
  return ['Advertising measurement consent: granted', 'Ad click captured: ' + clean.capturedAt,
    ...adClickKeys.flatMap(key => clean.clickIds[key] ? [key + ': ' + clean.clickIds[key]] : [])];
}

function requestAcknowledgment(body: Record<string, unknown>): string[] {
  if (body.requestType !== 'quote' && body.requestType !== 'walkthrough') {
    throw new InputError('Please reload the form to confirm the type of request.');
  }
  const raw = body.requestConsent;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new InputError('Please acknowledge the privacy policy and request-specific follow-up before submitting.');
  }
  const consent = raw as Record<string, unknown>;
  if (consent.noticeVersion !== REQUEST_FOLLOWUP_NOTICE_VERSION
    || consent.privacyAcknowledged !== true || consent.followUpRequested !== true) {
    throw new InputError('Please acknowledge the privacy policy and request-specific follow-up before submitting.');
  }
  // Record only the known notice and server receipt time, never client-supplied
  // timestamps, channels or broader marketing permissions. This is not ad consent.
  return [
    'Request type: ' + body.requestType,
    'Request acknowledgment version: ' + REQUEST_FOLLOWUP_NOTICE_VERSION,
    'Privacy policy acknowledged: yes',
    'Follow-up requested: phone/email about this ' + body.requestType + ' only',
    'Promotional campaigns and SMS: not authorized by this acknowledgment',
    'Acknowledgment received by server: ' + new Date().toISOString(),
  ];
}

/** Prices and descriptions are rebuilt from validated choices, never supplied by the browser. */
function cleaningEstimateSummary(input: CleaningEstimateInput, estimate: CleaningEstimate): string {
  const selected = estimate.packages[input.package];
  const packageLabel = cleaningPackages.find(option => option.id === input.package)!.label;
  const taskLabels = cleaningTasks.filter(task => input.tasks.includes(task.id)).map(task => task.label);
  const money = (amount: number) => '$' + amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return [
    'Cleaning calculator estimate (budget only)',
    'Industry: ' + (input.facility ? input.facility + ' (office budget benchmark)' : input.industry),
    'Facility size: ' + input.squareFootage.toLocaleString('en-US') + ' sq ft',
    'Cleaning schedule: ' + input.daysPerWeek + (input.daysPerWeek === 1 ? ' day per week' : ' days per week'),
    'Estimated visits per month: ' + estimate.visitsPerMonth,
    'Selected tasks: ' + (taskLabels.length ? taskLabels.join('; ') : 'None'),
    'Package: ' + packageLabel,
    'Estimated hours per visit: ' + estimate.hoursPerVisit.toFixed(2),
    'Estimated cost per visit: ' + money(selected.costPerVisit),
    'Estimated monthly cost: ' + money(selected.monthlyCost),
    'An on-site walkthrough is required to confirm the final scope and price. This is not a booking or final quote.',
  ].join('\n');
}

function cleaningEstimateFacility(input: CleaningEstimateInput): string {
  if (input.facility) return input.facility === 'Medical / Dental' ? input.facility : input.facility === 'School' ? 'School / Educational' : 'Other';
  if (input.industry === 'Office' || input.industry.startsWith('Large Office')) return 'Office Building';
  return input.industry === 'Industrial' ? 'Industrial / Warehouse' : 'Other';
}

function cleaningEstimateFrequency(input: CleaningEstimateInput): string {
  if (input.daysPerWeek === 1) return 'Weekly';
  if (input.daysPerWeek === 5) return 'Daily (5x/week)';
  return input.daysPerWeek + 'x per week';
}

export default async function lead(req: Request): Promise<Response> {
  let mailRequested = false;
  let scopeEmail: LeadResult['scopeEmail'];
  let record: RangelRequest | undefined;
  const origin = req.headers.get('origin') || '';
  const standalone = calculatorOrigin(req);
  // A preview allowlist must not bypass the calculator's dedicated origin gate.
  const isAllowed = origin === 'https://' + calculatorHost ? standalone : !origin || allowedOrigins().has(origin);
  let submissionId: string = randomUUID();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin',
    'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type',
  };
  if (origin && isAllowed) headers['Access-Control-Allow-Origin'] = origin;
  function respond(status: number, outcome: LeadResult['outcome'], code: string, message: string, retryAllowed = false) {
    return new Response(JSON.stringify({ success: outcome === 'accepted', outcome, code, message, submissionId, retryAllowed, scopeEmail, ...(outcome === 'accepted' && record?.scope ? { scope:record.scope } : {}), ...(!standalone && outcome === 'accepted' && record?.proposal ? { proposal: record.proposal } : {}) } satisfies LeadResult), { status, headers });
  }
  if (!isAllowed) return respond(403, 'rejected', 'ORIGIN_REJECTED', 'Please use the quote form on our website.');
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') {
    headers.Allow = 'POST, OPTIONS';
    return respond(405, 'rejected', 'METHOD_NOT_ALLOWED', 'Method not allowed.');
  }
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return respond(415, 'rejected', 'INVALID_CONTENT_TYPE', 'Please submit the quote form as JSON.');
  }

  let details='';
  let payload: Record<string, unknown>;
  try {
    const body = await readBody(req);
    const submittedId = field(body, 'submissionId', 36, true);
    if (!submissionIdPattern.test(submittedId)) throw new InputError('Please reload the form and try again.');
    submissionId = submittedId;
    if (field(body, 'website', 200)) return respond(400, 'rejected', 'FORM_REJECTED', 'We could not process this form. Please call your local office.');
    const regionSlug = field(body, 'regionSlug', 60, true);
    const region = regions.find(region => region.slug === regionSlug);
    if (!region) throw new InputError('Please choose a valid service region.');
    const placement = field(body, 'formPlacement', 20, true);
    if (!['hero', 'bottom'].includes(placement)) throw new InputError('Please use a current quote form.');
    const normalizedEstimate = body.cleaningEstimate === undefined ? null : normalizeCleaningEstimateInput(body.cleaningEstimate);
    if (normalizedEstimate && !normalizedEstimate.success) throw new InputError(normalizedEstimate.error);
    const cleaningEstimate = normalizedEstimate?.success ? normalizedEstimate.data : null;
    const sourcePage = field(body, 'sourcePage', 200, true);
    const direct = body.scopeRequest == null ? null : walkthrough(body.scopeRequest);
    if (body.scopeRequest != null && (!direct || cleaningEstimate || body.requestType!=='walkthrough' ||
       !['/commercial-cleaning-quote','/compare-cleaning-bids'].includes(sourcePage) ||
       (sourcePage!=='/compare-cleaning-bids' && direct.questions.length))) {
      throw new InputError('Please review your requested scope.');
    }
    const deadline=field(body,'bidDeadline',10);
    if (deadline && !validDeadline(deadline)) throw new InputError('Please check your bid deadline.');
    const domain=entryDomain(body.entryDomain);
    const sourcePages = ['/locations/' + region.slug, '/quote/' + region.slug, ...(direct ? [sourcePage] : []), ...(cleaningEstimate ? ['/', '/cleaning-calculator', '/commercial-cleaning-quote', ...(region.slug === 'murrieta' ? ['/locations/murrieta/riverside'] : [])] : [])];
    if (!sourcePages.includes(sourcePage)) throw new InputError('Please use your regional quote form.');
    const acknowledgment = requestAcknowledgment(body);
    mailRequested = !!cleaningEstimate && body.scopeEmail === true && body.requestType === 'quote';
    const firstName = field(body, 'firstName', leadLimits.name, true);
    const lastName = field(body, 'lastName', leadLimits.name, true);
    const phone = field(body, 'phone', leadLimits.phone, true);
    const email = field(body, 'email', leadLimits.email, true);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new InputError('Please enter a valid email address.');
    if (!/^[+()\d\s.-]+$/.test(phone) || phone.replace(/\D/g, '').length < 7 || phone.replace(/\D/g, '').length > 15) {
      throw new InputError('Please enter a valid phone number.');
    }
    const facilityType = cleaningEstimate ? cleaningEstimateFacility(cleaningEstimate)
      : direct ? ({Office:'Office Building',Industrial:'Industrial / Warehouse',School:'School / Educational','Medical / Dental':'Medical / Dental'} as Record<string,string>)[direct.scope.facility] || 'Other'
      : choice(body, 'facilityType', facilityOptions);
    const frequency = cleaningEstimate ? cleaningEstimateFrequency(cleaningEstimate) : choice(body, 'frequency', frequencyOptions);
    const referralSource = choice(body, 'referralSource', referralOptions);
    const message = field(body, 'message', leadLimits.message);
    const campaignMetadata = attribution(body);
    if (standalone && (domain!==calculatorHost || sourcePage!=='/cleaning-calculator' ||
        !cleaningEstimate || cleaningEstimate.package!=='standard' ||
        (body.requestType==='quote' ? !mailRequested : body.scopeEmail!==false) ||
        !calculatorCampaign(campaignMetadata,region.slug) || body.adAttribution || body.leadOrigin)) {
      throw new InputError('Review the calculator, building city and request type.');
    }
    const clickMetadata = adAttribution(body);
    const leadOrigin = body.leadOrigin == null ? null : normalizeLeadOrigin(body.leadOrigin);
    if (body.leadOrigin != null && !leadOrigin) throw new InputError('Please reload the form to refresh the request source.');
    const leadSource = classifyLeadSource(body.attribution, body.adAttribution, leadOrigin);
    if(standalone && leadSource.channel==='website'){
      leadSource.label='Office Cleaning Calculator';
      leadSource.evidence='Standalone calculator request';
    }
    let proposal = null;
    let estimateSummary = '';
    let pricingVersion = '';
    if (cleaningEstimate) {
      const policy = readCleaningPricingPolicy(getEnv);
      pricingVersion = getCleaningPricingVersion(policy);
      if (typeof body.cleaningEstimateVersion !== 'string' || !body.cleaningEstimateVersion.trim()) {
        return respond(409, 'rejected', 'ESTIMATE_EXPIRED', 'Please reload this page and review your refreshed estimate before sending it.', false);
      }
      if (body.cleaningEstimateVersion !== pricingVersion) {
        return respond(409, 'rejected', 'ESTIMATE_EXPIRED', 'Your estimate needs to be refreshed. Please edit your estimate and review the updated price before sending it.', true);
      }
      const totals = calculateCleaningEstimate(cleaningEstimate, policy);
      proposal = createProposal(cleaningEstimate, totals);
      estimateSummary = cleaningEstimateSummary(cleaningEstimate, totals)
        + '\nProposed areas: ' + proposal.rooms.map(item => item.room).join(', ');

    }
    const questions=direct?.questions ?? [];
    const additional = [
      ...(mailRequested ? ['Requested a sample scope by email. Confirm delivery in Conversations before following up.'] : []),
      ...(domain ? ['Entry domain: '+domain] : []),
      ...(deadline ? ['Bid due: '+deadline] : []),
      ...(direct ? ['Walkthrough requested for '+direct.scope.facility+'. Confirm area and pricing on site.'] : []),
      ...questions.map(topic=>'Review on site: '+topic),
    ];
    record = {
      id: submissionId, name: firstName + ' ' + lastName, email, phone,
      region: region.slug, page: sourcePage, channel: leadSource.label, requestType: String(body.requestType),
      ...(direct ? {scope:direct.scope} : {}),
      context:{domain,deadline,questions,pricingVersion,campaign:campaignMetadata},
      notes: message, proposal, facility: proposal?.facility || direct?.scope.facility || facilityType || 'Commercial facility', frequency: frequency || '',
    };
    details = [
      'Website request reference: ' + submissionId,
      'Lead channel: ' + leadSource.label,
      'Attribution evidence: ' + leadSource.evidence,
      'Page: ' + sourcePage, 'Form: ' + placement,
      ...additional, ...campaignMetadata, ...clickMetadata, ...acknowledgment,
      ...(pricingVersion ? ['Estimate pricing revision: ' + pricingVersion] : []),
      ...(estimateSummary ? ['', estimateSummary] : []),
    ].join('\n');
    // The existing owner email template reads questions/comments. Include the estimate
    // there as well as in the audit so no live workflow/template change is needed.
    const ownerNotes = [message,additional.join('\n'),estimateSummary].filter(Boolean).join('\n\n') || 'No additional notes provided.';
    const customFields = [
      ...(facilityType ? [{ id: CUSTOM_FIELD_IDS.facilityType, field_value: facilityType }] : []),
      ...(frequency ? [{ id: CUSTOM_FIELD_IDS.frequency, field_value: frequency }] : []),
      ...(referralSource ? [{ id: CUSTOM_FIELD_IDS.referralSource, field_value: referralSource }] : []),
      { id: CUSTOM_FIELD_IDS.message, field_value: ownerNotes },
      { id: CUSTOM_FIELD_IDS.requestDetails, field_value: details },
    ];
    payload = {
      firstName, lastName, phone, email,
      source: leadSource.label + ' - ' + region.city,
      tags: ['website-lead', ...(standalone ? ['office-cleaning-calculator'] : []), 'location-' + region.slug, 'lead-channel-' + leadSource.channel,
        facilityType ? 'facility-' + facilityType.toLowerCase().replace(/[\s\/]+/g, '-') : '',
        frequency ? 'freq-' + frequency.toLowerCase().replace(/[\s\/()]+/g, '-') : '',
        referralSource ? 'ref-' + referralSource.toLowerCase().replace(/\s+/g, '-') : '',
      ].filter(Boolean),
      customFields,
    };
  } catch (error) {
    if (error instanceof InputError) return respond(error.status, 'rejected', 'INVALID_INPUT', error.message, true);
    if (error instanceof PricingConfigurationError) return respond(503, 'rejected', 'ESTIMATE_UNAVAILABLE', 'Cleaning estimates are temporarily unavailable. Please contact your local office for a quote.', true);
    return respond(400, 'rejected', 'INVALID_INPUT', 'We could not read the form. Please try again.', true);
  }

  const apiKey = getEnv('GHL_API_KEY');
  const locationId = getEnv('GHL_LOCATION_ID');
  if (!apiKey || !locationId) {
    console.error('lead_delivery', { submissionId, code: 'CONFIGURATION_MISSING' });
    return respond(503, 'rejected', 'SERVICE_UNAVAILABLE', 'Online quotes are temporarily unavailable. Please call your local office.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    // Keep the existing API version and create contract. Never retry a POST automatically.
    const result = await fetch(GHL_API_URL, {
      method: 'POST', signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey, Version: '2021-07-28' },
      body: JSON.stringify({ ...payload, locationId }),
    });
    const existing=!result.ok&&record?await returningReceipt(result,record,locationId,apiKey,controller.signal,details):null;
    if (!result.ok&&!existing) {
      console.error('lead_delivery', { submissionId, code: 'PROVIDER_REJECTED', status: result.status });
      // A server-side provider failure may happen after creating the contact.
      if (result.status >= 500 || result.status === 408) return respond(502, 'unknown', 'DELIVERY_UNCONFIRMED', 'We could not confirm receipt. Please call your local office before submitting again.');
      if (result.status === 429) {
        headers['Retry-After'] = '60';
        return respond(429, 'rejected', 'RATE_LIMITED', 'Please wait a minute before trying again, or call your local office.', true);
      }
      return respond(502, 'rejected', 'PROVIDER_REJECTED', 'Your request was not accepted. Please call your local office so we can help.');
    }
    const receipt: unknown = existing||await result.json();
    const contact = receipt && typeof receipt === 'object' && 'contact' in receipt ? receipt.contact : null;
    if (!contact || typeof contact !== 'object' || !('id' in contact) || typeof contact.id !== 'string' || !contact.id.trim()) {
      console.error('lead_delivery', { submissionId, code: 'INVALID_PROVIDER_RECEIPT' });
      return respond(502, 'unknown', 'DELIVERY_UNCONFIRMED', 'We could not confirm receipt. Please call your local office before submitting again.');
    }
    if (record) {
      if(record.context){
        if(/^[a-zA-Z0-9_-]{5,90}$/.test(contact.id)&&/^[a-zA-Z0-9_-]{5,90}$/.test(locationId)){
          record.context.crm={contact:contact.id,location:locationId};
        }
        if(mailRequested)record.context.sampleRequested=true;
      }
      const live=['https://rangeljanitorial.com','https://www.rangeljanitorial.com'].includes(new URL(req.url).origin);
      const sample=live||!getEnv('SITE_NAME')?await mirrorRequest(record,getEnv):undefined;
      if(mailRequested){
        const accepted=record.proposal&&await sendScope(req,contact as {id:string},record.email,record.facility,apiKey,submissionId,sample);
        scopeEmail=accepted?'accepted':'unconfirmed';
      }
    }
    console.info('lead_delivery', { submissionId, code: 'ACCEPTED' });
    return respond(200, 'accepted', 'ACCEPTED', 'Your quote request has been received.');
  } catch {
    // Do not log the provider body, contact details, credentials, or exception text.
    console.error('lead_delivery', { submissionId, code: controller.signal.aborted ? 'UPSTREAM_TIMEOUT' : 'DELIVERY_UNCONFIRMED' });
    return respond(controller.signal.aborted ? 504 : 502, 'unknown', 'DELIVERY_UNCONFIRMED', 'We could not confirm receipt. Please call your local office before submitting again.');
  } finally { clearTimeout(timeout); }
}
