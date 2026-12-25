import {describe,it,expect,vi} from 'vitest';
import {readAppointment} from '../../netlify/lib/appointment-read';

const route='/calendars/events/appointments/event1';
const path=route+'?contactId=contact1';
const event={id:'event1',locationId:'office1',calendarId:'calendar1',contactId:'contact1',startTime:'2026-12-28T16:00:00Z',endTime:'2026-12-28T17:00:00Z',appointmentStatus:'confirmed'};
const lookup=(read: Parameters<typeof readAppointment>[0],url=path)=>readAppointment(read,url,'office1','calendar1');
describe('verifying walkthroughs',()=>{
 it('keeps the original read route and never passes query data upstream',async()=>{
   const read=vi.fn(async()=>({event}));
   expect(await lookup(read,route)).toEqual(event);
   expect(await lookup(read)).toEqual(event);
   expect(read.mock.calls).toEqual([[route,'v4'],[route,'v4']]);
 });
 it('supports an explicit cancellation on the same contact and calendar',async()=>{
   const read=vi.fn(async(url:string)=>url===route?{}:{events:[{id:'other'},{id:event.id,calendarId:event.calendarId,status:'canceled'}]});
   expect(await lookup(read)).toMatchObject({id:event.id,contactId:event.contactId,locationId:event.locationId,calendarId:event.calendarId,appointmentStatus:'cancelled'});
   expect(read).toHaveBeenLastCalledWith('/contacts/contact1/appointments','v3');
 });
 it('rejects unrelated, ambiguous and missing contact receipts',async()=>{
   for(const events of [[],[event,event],[{...event,id:'other'}],[{...event,locationId:'other'}],[{...event,contactId:'other'}],[{...event,calendarId:'other'}],[{...event,startTime:''}]]){
     expect(await lookup(async()=>({events}))).toBeUndefined();
   }
 });
 it('rejects crossed primary IDs without retrying against the fallback',async()=>{
   for(const prop of ['id','calendarId','locationId','contactId']){
    const read=vi.fn(async()=>({event:{...event,[prop]:'other'}}));
    expect(await lookup(read)).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(1);
   }
 });
 it('rejects untrusted routes before making any requests',async()=>{
   const read=vi.fn(async()=>({event}));
   for(const url of [path+'&id=x',route+'/../abcde',path+'/notes',route+'?other=contact1'])
    expect(await lookup(read,url)).toBeUndefined();
   expect(read).not.toHaveBeenCalled();
 });
});
