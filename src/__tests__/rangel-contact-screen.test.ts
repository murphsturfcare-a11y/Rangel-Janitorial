import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import office from '../../netlify/functions/rangel-office.mjs'

vi.mock('../../netlify/lib/connection',()=>({
  matches:(key:string,role:string)=>role==='office' && key==='offline-test',
  initialize:vi.fn(),settings:vi.fn()
}))

const location='test-office'
const env={SITE_NAME:'rngl',GHL_API_KEY:'offline-credential',GHL_LOCATION_ID:location}
const base={id:'contact-101',locationId:location,email:' Buyer@Example.org ',dnd:false}
const url='https://rangeljanitorial.com/.netlify/functions/rangel-office'
const fetcher=vi.fn<typeof fetch>()
const after={startAfter:1200000,startAfterId:base.id}
const query={action:'contact-screen',body:{location}}
const duplicate={action:'visit',path:'/contacts/search/duplicate?locationId='+location+'&email=buyer%40example.org'}
const invoke=(request:object=query,credential='offline-test',endpoint=url)=>office(new Request(endpoint,{
  method:'POST',headers:{'X-Rangel-Office':credential},body:JSON.stringify(request)
}))
const page=(contacts:unknown[])=>({contacts,meta:{total:contacts.length}})

describe('private contact checks with all provider calls intercepted',()=>{
  beforeEach(()=>{
    fetcher.mockReset().mockRejectedValue(new Error('Unexpected request'))
    vi.stubGlobal('fetch',fetcher)
    vi.stubGlobal('Netlify',{env:{get:(k:keyof typeof env)=>env[k]}})
  })
  afterEach(()=>vi.unstubAllGlobals())

  it('restricts service, credentials, location and parameters before reading anything',async()=>{
    expect((await invoke(query,'wrong')).status).toBe(403)
    expect((await invoke(query,'offline-test','https://example.org/')).status).toBe(403)
    for (const body of [null,{location:'wrong'},{location,limit:300},{location,after:null},
      {location,after:{startAfter:123}},{location,after:{...after,startAfter:-1}},
      {location,after:{...after,startAfter:'123'}},{location,after:{...after,startAfterId:'url?x'}},
      {location,after:{...after,path:'/contacts/'}}]) {
      expect((await invoke({...query,body})).status).toBe(403)
    }
    expect((await invoke({...query,path:'https://example.org/'})).status).toBe(403)
    vi.stubGlobal('Netlify',{env:{get:(k:keyof typeof env)=>k==='GHL_API_KEY'?undefined:env[k]}})
    expect((await invoke()).status).toBe(503)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('only returns normalized emails, suppression status and identity, never raw records or provider links',async()=>{
    const row={...base,firstName:'Private',phone:'Private',tags:['Private'],additionalEmails:[
      'buyer@example.org',{email:' Extra@example.org ',other:'Private'},'third@example.org'
    ]}
    fetcher.mockResolvedValueOnce(Response.json({contacts:[row],meta:{total:2,...after,nextPageUrl:'https://example.org/private'}}))
    const response=await invoke()
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(await response.json()).toEqual({total:2,items:[{id:base.id,
      emails:['buyer@example.org','extra@example.org','third@example.org'],blocked:false}],next:after})
    expect(fetcher).toHaveBeenCalledTimes(1)
    const [target,config]=fetcher.mock.calls[0]
    expect(target).toBe('https://services.leadconnectorhq.com/contacts/?locationId=test-office&limit=100')
    expect(config).toMatchObject({method:'GET',redirect:'error',headers:{Version:'2021-07-28',Authorization:'Bearer offline-credential'}})
    expect(config).not.toHaveProperty('body')
  })

  it('uses only validated cursor fields and counts contacts with no email',async()=>{
    const row={...base,id:'contact-102',email:null}
    fetcher.mockResolvedValueOnce(Response.json({contacts:[row],meta:{total:2,nextPageUrl:null}}))
    const result=await invoke({...query,body:{location,after}})
    expect(await result.json()).toEqual({total:2,items:[{id:row.id,emails:[],blocked:false}],next:null})
    expect(fetcher.mock.calls[0][0]).toBe('https://services.leadconnectorhq.com/contacts/?locationId=test-office&limit=100&startAfter=1200000&startAfterId=contact-101')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('blocks global, email and uncertain restrictions without treating SMS-only status as email',async()=>{
    const variations=[{dnd:true},{dnd:undefined},{dnd:'false'},{dndSettings:null},
      ...['active','permanent','unknown',null].map(status=>({dndSettings:{Email:{status}}})),
      {dndSettings:{email:{status:'active'}}},{dndSettings:{Email:true}},{dndSettings:{all:{status:'active'}}},
      {dndSettings:{SMS:{status:'active'}}},{dndSettings:{Email:{status:'inactive'}}},{dndSettings:{}}]
    fetcher.mockResolvedValueOnce(Response.json(page(variations.map((patch,i)=>({...base,...patch,id:'contact-'+i})))))
    const {items}=await (await invoke()).json()
    expect(items.map((i:{blocked:boolean})=>i.blocked)).toEqual([...Array(11).fill(true),false,false,false])
  })

  it('does not silently approve an incomplete dataset, foreign contact or bad cursor',async()=>{
    for (const data of [
      {},{contacts:[]},{contacts:[],meta:{total:5}},page([base,base]),page([{...base,locationId:'another'}]),
      page([{...base,id:null}]),page([{...base,_id:'other-contact'}]),page([{...base,additionalEmails:[{}]}]),
      page([{...base,email:'not an email'}]),page([{...base,additionalEmails:'other@example.org'}]),
      page(Array.from({length:101},(_,i)=>({...base,id:'contact-'+i}))),
      {contacts:[base],meta:{total:0}},{contacts:[base],meta:{total:2}},{contacts:[base],meta:{total:2,startAfterId:base.id}},
      {contacts:[base],meta:{total:2,...after,startAfterId:'wrong-id'}},
      {contacts:[base],meta:{total:2,...after,nextPageUrl:null}},{contacts:[base],meta:{total:1,nextPageUrl:'https://example.org'}}
    ]) {
      fetcher.mockResolvedValueOnce(Response.json(data))
      expect((await invoke()).status).toBe(502)
    }
    fetcher.mockResolvedValueOnce(Response.json({contacts:[base],meta:{total:2}}))
    expect((await invoke({...query,body:{location,after}})).status).toBe(502)
  })

  it('distinguishes a confirmed empty list or null duplicate from an unavailable check',async()=>{
    fetcher.mockResolvedValueOnce(Response.json({contacts:[],count:0}))
    expect(await (await invoke()).json()).toEqual({total:0,items:[],next:null})
    fetcher.mockResolvedValueOnce(Response.json({contact:null}))
    expect(await (await invoke(duplicate)).json()).toEqual({contact:null})
    for (const request of [query,duplicate]) {
      for (const status of [401,403,429,500]) {
        fetcher.mockResolvedValueOnce(new Response('Private error',{status}))
        const response=await invoke(request)
        expect(response.status).toBe(502)
        expect(await response.text()).toBe('')
      }
      expect((await invoke(request)).status).toBe(502)
    }
    for (const data of [{},{contact:{...base,locationId:'wrong'}},{contact:{...base,id:''}}]) {
      fetcher.mockResolvedValueOnce(Response.json(data))
      expect((await invoke(duplicate)).status).toBe(502)
    }
  })
})
