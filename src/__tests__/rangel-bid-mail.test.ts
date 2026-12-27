import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import office from '../../netlify/functions/rangel-office.mjs';
import {maxEncodedBid} from '../../netlify/lib/bid-attachment';

vi.mock('../../netlify/lib/connection',()=>({
  matches:(v:string,mode:string)=>mode==='office'&&v==='offline-test',
  initialize:vi.fn(),
  settings:vi.fn(),
}));

const account={SITE_NAME:'rngl',GHL_API_KEY:'dummy',GHL_LOCATION_ID:'location-123'};
const contact={id:'contact-123',locationId:account.GHL_LOCATION_ID,email:'buyer@example.invalid'};
const name='Rangel-Bid-AABBCCDD.pdf';
const header='%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n';
const sample=header+'xref\n0 2\n0000000000 65535 f \n0000000009 00000 n \ntrailer\n<< /Root 1 0 R /Size 2 >>\nstartxref\n'+header.length+'\n%%EOF\n';
const bidPdf={name,base64:btoa(sample)};
const bid={
  contact:contact.id,email:contact.email,subject:'Cleaning bid | Rangel Janitorial | AABBCCDD',
  text:'Hello <office>\nReference AABBCCDD',bidPdf,
};
const secure='https://services.leadconnectorhq.com/files/d/k3Jq9XwP2vLm';
const uploaded=(url=secure)=>({
  uploadedFiles:{[name]:url},uploadedFileDetails:[{name,url,assetId:'asset-id',size:sample.length}],
});
const request=vi.fn<typeof fetch>();
const receipt={messageId:'accepted-123'};
const ok=(data:object)=>Response.json(data);
function invoke(action:string,body?:object,auth='offline-test'){
  return office(new Request('https://rangeljanitorial.com/.netlify/functions/rangel-office',{
    method:'POST',headers:{'X-Rangel-Office':auth},body:JSON.stringify({action,body}),
  }));
}

describe('portal bid attachment, all provider calls intercepted',()=>{
  beforeEach(()=>{
    request.mockReset().mockRejectedValue(new Error('Unexpected fetch'));
    vi.stubGlobal('fetch',request);
    vi.stubGlobal('Netlify',{env:{get:(k:keyof typeof account)=>account[k]}});
  });
  afterEach(()=>vi.unstubAllGlobals());
  it('offers a private version check without uploading or sending',async()=>{
    expect((await invoke('bid-capability',undefined,'bad')).status).toBe(403);
    expect(await (await invoke('bid-capability')).json()).toEqual({bidPdf:true});
    expect(request).not.toHaveBeenCalled();
  });
  it('verifies contact then uploads one PDF securely and sends the exact provider URL once',async()=>{
    request.mockResolvedValueOnce(ok({contact})).mockResolvedValueOnce(Response.json(uploaded(),{status:201})).mockResolvedValueOnce(ok(receipt));
    const result=await invoke('bid-email',bid);
    expect(await result.json()).toEqual({...receipt,attached:true});
    const calls=request.mock.calls;
    expect(calls.map(([url])=>url)).toEqual([
      'https://services.leadconnectorhq.com/contacts/'+contact.id,
      'https://services.leadconnectorhq.com/conversations/messages/upload',
      'https://services.leadconnectorhq.com/conversations/messages',
    ]);
    for(const [,init] of calls){
      expect(init?.redirect).toBe('error');
      expect(init?.headers).toMatchObject({Authorization:'Bearer dummy',Version:'2021-07-28'});
    }
    const form=calls[1][1]?.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(calls[1][1]?.headers).not.toHaveProperty('Content-Type');
    expect(form.get('contactId')).toBe(contact.id);
    expect(form.get('isSecureAttachment')).toBe('true');
    expect(form.getAll('fileAttachment')).toHaveLength(1);
    const file=form.get('fileAttachment') as File;
    expect([file.name,file.type,file.size]).toEqual([name,'application/pdf',sample.length]);
    const fileContents=await new Promise((done,fail)=>{
      const reader=new FileReader();
      reader.onload=()=>done(reader.result);
      reader.onerror=()=>fail(reader.error);
      reader.readAsText(file);
    });
    expect(fileContents).toEqual(sample);
    expect(JSON.parse(String(calls[2][1]?.body))).toEqual({
      type:'Email',contactId:contact.id,emailTo:contact.email,subject:bid.subject,
      html:expect.stringContaining('Hello &lt;office&gt;<br>Reference AABBCCDD'),attachments:[secure],
    });
  });
  it('allows a generated file above 64k without increasing the text limit',async()=>{
    const largerHeader=header+'%'+('x'.repeat(96_000))+'\n';
    const large=sample.replace(header,largerHeader).replace('startxref\n'+header.length,'startxref\n'+largerHeader.length);
    const upload=uploaded();
    upload.uploadedFileDetails[0].size=large.length;
    request.mockResolvedValueOnce(ok({contact})).mockResolvedValueOnce(ok(upload)).mockResolvedValueOnce(ok({emailMessageId:receipt.messageId}));
    const result=await invoke('bid-email',{...bid,bidPdf:{name,base64:btoa(large)}});
    expect(await result.json()).toEqual({...receipt,attached:true});
    expect(request).toHaveBeenCalledTimes(3);
  });
  it('keeps the legacy action text only for proposals and reminders',async()=>{
    expect((await invoke('email',bid)).status).toBe(403);
    expect((await invoke('email',{...bid,bidPdf:undefined})).status).toBe(403);
    for(const label of ['Preliminary cleaning proposal','Cleaning follow-up']){
      const body={...bid,subject:bid.subject.replace('Cleaning bid',label)};
      expect((await invoke('email',body)).status).toBe(403);
      expect((await invoke('bid-email',body)).status).toBe(403);
      request.mockResolvedValueOnce(ok({contact})).mockResolvedValueOnce(ok(receipt));
      expect(await (await invoke('email',{...body,bidPdf:undefined})).json()).toEqual(receipt);
      expect(JSON.parse(String(request.mock.calls.at(-1)?.[1]?.body))).not.toHaveProperty('attachments');
    }
    expect(request).toHaveBeenCalledTimes(4);
  });
  it('rejects untrusted or malformed attachments and references before CRM access',async()=>{
    expect((await invoke('bid-email',bid,'wrong')).status).toBe(403);
    for(const candidate of [
      undefined,null,{},'https://example.invalid', {...bidPdf,name:'other.pdf'}, {...bidPdf,url:secure},
      {name,base64:'not a pdf'},{name,base64:btoa('wrong prefix')},
      {name,base64:btoa(sample.slice(0,-7))},{name,base64:btoa(sample.replace('/Catalog','/OpenAction'))},
      {name,base64:btoa(sample.replace('/Catalog','/Encrypt'))},{name,base64:btoa(sample.replace('xref\n0','xxxx\n0'))},
    ])expect((await invoke('bid-email',{...bid,bidPdf:candidate})).status).toBe(403);
    for(const props of [{attachments:[secure]},{attachmentUrls:[secure]},{text:'Reference 01020304'}]){
      expect((await invoke('bid-email',{...bid,...props})).status).toBe(403);
    }
    expect((await invoke('bid-email',{...bid,bidPdf:{name,base64:'A'.repeat(maxEncodedBid+4)}})).status).toBe(413);
    expect((await invoke('bid-email',{...bid,text:'x'.repeat(64000)+bid.text})).status).toBe(413);
    expect(request).not.toHaveBeenCalled();
  });
  it('checks DND, location, contact and primary address before any upload',async()=>{
    for(const patch of [{dnd:true},{dndSettings:{Email:{status:'active'}}},{locationId:'other-location'},
                         {id:'other-contact'},{email:'someoneelse@example.invalid'}]){
      request.mockResolvedValueOnce(ok({contact:{...contact,...patch}}));
      expect((await invoke('bid-email',bid)).status).toBe(403);
    }
    expect(request).toHaveBeenCalledTimes(5);
    expect(request.mock.calls.every(([,init])=>init?.method==='GET')).toBe(true);
  });
  it('cannot send a text fallback if upload fails or receipt is mismatched',async()=>{
    for(const response of [
      new Response('no',{status:403}),ok({}),ok({uploadedFiles:{[name]:secure}}),
      ok(uploaded('https://example.invalid/files/d/xyz')),ok(uploaded(secure+'?x=yes')),
      ok({...uploaded(),uploadedFiles:{wrong:secure}}),
      ok({...uploaded(),uploadedFileDetails:[{name,url:secure,size:99}]}),
    ]){
      request.mockResolvedValueOnce(ok({contact})).mockResolvedValueOnce(response);
      expect((await invoke('bid-email',bid)).status).toBe(502);
    }
    expect(request.mock.calls.some(([url])=>String(url).endsWith('/messages'))).toBe(false);
  });
  it('does not retry or report acceptance if the provider never confirms',async()=>{
    request.mockResolvedValueOnce(ok({contact})).mockResolvedValueOnce(ok(uploaded())).mockRejectedValueOnce(new Error('timeout'));
    const result=await invoke('bid-email',bid);
    expect(result.status).toBe(502);
    expect(request).toHaveBeenCalledTimes(3);
    expect(await result.text()).toBe('');
  });
});
