import {describe,it,expect,vi,afterEach} from 'vitest';
import office from '../../netlify/functions/rangel-office.mjs';
import {matches} from '../../netlify/lib/connection';
describe('private office link',()=>{
 afterEach(()=>vi.unstubAllGlobals());
 it('keeps production credentials and customer data out of previews and untrusted requests',async()=>{
  const request=vi.fn();
  vi.stubGlobal('Netlify',{env:{get:()=> 'rngl'}});
  vi.stubGlobal('fetch',request);
  for(const domain of ['rangeljanitorial.com','preview.netlify.app']){
   const result=await office(new Request('https://'+domain+'/.netlify/functions/rangel-office',{method:'POST',headers:{'X-Rangel-Office':'0'.repeat(64)},body:'{"action":"status"}'}));
   expect(result.status).toBe(403);
  }
  expect(matches('0'.repeat(64),'intake')).toBe(false);
  expect(request).not.toHaveBeenCalled();
 });
});
