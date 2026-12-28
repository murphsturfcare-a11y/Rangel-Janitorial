// Keep the location and page size under server control. The provider may return a
// nextPageUrl, but it is never fetched or returned to the caller.
type Json = Record<string,unknown>
type Cursor = {startAfter:number; startAfterId:string}
type Item = {id:string; emails:string[]; blocked:boolean}
const limit = 100
const object = (x:unknown):x is Json => x!==null && typeof x==='object' && !Array.isArray(x)
const validId = (x:unknown):x is string => typeof x==='string' && /^[a-zA-Z0-9_-]{5,90}$/.test(x)
const cursor = (x:Json):x is Json & Cursor =>
  typeof x.startAfter==='number' && Number.isSafeInteger(x.startAfter) && x.startAfter>0 && validId(x.startAfterId)

export function screenQuery(body:unknown,location:string) {
  if (!object(body) || !validId(location) || body.location!==location ||
      Object.keys(body).some(k=>k!=='location' && k!=='after')) return
  const params = new URLSearchParams({locationId:location,limit:String(limit)})
  const after = body.after
  if (after!==undefined) {
    if (!object(after) || !cursor(after) || Object.keys(after).length!==2) return
    params.set('startAfter',String(after.startAfter))
    params.set('startAfterId',after.startAfterId)
  }
  return {route:'/contacts/?'+params,previous:after?.startAfterId}
}

// A matching address always means an existing contact. This flag only explains
// email restrictions. A clear flag is never permission to enroll or send.
function blocked(row:Json) {
  if (row.dnd!==false) return true
  const settings=row.dndSettings
  if (settings===undefined) return false
  if (!object(settings)) return true
  for (const [key,value] of Object.entries(settings)) {
    if (!['email','all'].includes(key.toLowerCase())) continue
    if (!object(value) || typeof value.status!=='string' || value.status.toLowerCase()!=='inactive') return true
  }
  return false
}

function screenItem(row:unknown,location:string):Item|undefined {
  if (!object(row) || row.locationId!==location || !validId(row.id) ||
      (row._id!==undefined && row._id!==row.id)) return
  const extra=row.additionalEmails??[]
  if (!Array.isArray(extra)) return
  const emails=new Set<string>()
  const primary=row.email==null || row.email===''?[]:[row.email]
  for (const value of [...primary,...extra.map(v=>object(v)?v.email:v)]) {
    if (typeof value!=='string') return
    const address=value.trim().toLowerCase()
    if (address.length>254 || !/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(address)) return
    emails.add(address)
  }
  // Include contacts without an email in the count so the caller can prove it
  // saw the complete account, even if only a subset can be matched by email.
  return {id:row.id,emails:[...emails],blocked:blocked(row)}
}

export function screenPage(data:unknown,location:string,previous?:string) {
  if (!object(data) || data.error || !Array.isArray(data.contacts) || data.contacts.length>limit ||
      (data.locationId!==undefined && data.locationId!==location)) return
  const meta=data.meta===undefined?{}:data.meta
  if (!object(meta)) return
  const total=meta.total??data.count
  const size=data.contacts.length
  if (typeof total!=='number' || !Number.isSafeInteger(total) || total<size ||
      (!size && total>0) || (previous && total<=size)) return
  const items:Item[]=[]
  const ids=new Set<string>()
  for (const row of data.contacts) {
    const entry=screenItem(row,location)
    if (!entry || ids.has(entry.id) || entry.id===previous) return
    items.push(entry)
    ids.add(entry.id)
  }

  const link=meta.nextPageUrl
  if (link!=null && typeof link!=='string') return
  const hasCursor=meta.startAfter!=null || meta.startAfterId!=null
  if (hasCursor && !cursor(meta)) return
  // Later pages cannot know the cumulative offset. The portal must also check
  // the stable total and distinct IDs across pages before trusting any match.
  const more=!!link || (!previous && total>size) ||
    (previous && link===undefined && size===limit && hasCursor)
  let next:Cursor|null=null
  if (more) {
    if (!cursor(meta) || total<=size || meta.startAfterId!==items[size-1]?.id || link===null) return
    next={startAfter:meta.startAfter,startAfterId:meta.startAfterId}
  }
  return {total,items,next}
}
