'use client';

import {useState} from 'react';
import {facilities,type Facility} from '@/lib/bids';
import regions from '@/data/regions.json';
import LeadForm from '../forms/LeadForm';
import {useEntry} from './Paths';
import styles from './BidTools.module.css';

export function Walkthrough({comparison}:{comparison?:{
  facility:Facility; topics:string[]; locked:boolean; lock:(locked:boolean)=>void;
}}) {
  const [choice,setChoice]=useState<Facility>('Office');
  const [selection,setOffice]=useState<string>();
  const [pending,lock]=useState(false);
  const [shared,setShared]=useState<number[]>([]);
  const entry=useEntry();
  const office=selection??entry.office;
  const facility=comparison?.facility??choice;
  const locked=comparison?.locked??pending;
  return <section id="walkthrough" className={styles.walk}>
    <div>
      <span className={styles.kicker}>On-site walkthrough</span>
      <h2>{comparison?'Take your questions to a walkthrough':'Where do you need cleaning?'}</h2>
      <p>Choose the office closest to your building. After you send your request, you can print a room checklist. We’ll confirm the schedule and price with you on site.</p>
      <fieldset disabled={locked}>
        <label>Local office<select value={office} onChange={e=>setOffice(e.target.value)}>
          <option value="">Choose your service area</option>{regions.map(r=><option key={r.slug} value={r.slug}>{r.name}</option>)}
        </select></label>
        {!comparison && <label>Building type<select value={choice} onChange={e=>setChoice(e.target.value as Facility)}>
          {facilities.map(f=><option key={f}>{f}</option>)}
        </select></label>}
        {comparison && <><h3>Share selected topics with Rangel</h3>
          <p>Optional. Only checked topics go with your request. The two offers and your ratings stay private.</p>
          {comparison.topics.map((t,i)=><label className={styles.tick} key={t}>
            <input type="checkbox" checked={shared.includes(i)} onChange={e=>setShared(e.target.checked?[...shared,i]:shared.filter(q=>q!==i))}/>{t}
          </label>)}</>}
      </fieldset>
    </div>
    <div className={styles.form}>
      {office ? <LeadForm sourcePage={comparison?'/compare-cleaning-bids':'/commercial-cleaning-quote'} regionSlug={office}
        variant="compact" formPlacement="bottom" requestType="walkthrough" scopeRequest={{facility,questions:shared}}
        onSubmissionLockedChange={comparison?.lock??lock}/> :
        <div className={styles.prompt}><h3>Your local team</h3><p>Choose Sacramento, Murrieta or Walnut Creek to open the request form. A visit is scheduled only after we confirm a time with you.</p></div>}
    </div>
  </section>;
}
