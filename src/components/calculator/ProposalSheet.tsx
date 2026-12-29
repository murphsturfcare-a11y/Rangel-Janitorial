'use client';

import { useEffect, useRef, useState } from 'react';
import { Printer, Phone } from 'lucide-react';
import type { Proposal } from '@/lib/proposal';
import styles from './ProposalSheet.module.css';

import {scopeExample,sampleFrequency} from '@/lib/scope-example';

export default function ProposalSheet({proposal:p, name, phone, phoneHref, reference, scopeEmail}: {
  proposal:Proposal | import('@/lib/bids').WalkScope; name:string; phone:string; phoneHref:string; reference:string; scopeEmail?:'accepted'|'unconfirmed';
}) {
  const example='monthly' in p ? scopeExample(p.facility) : null;
  const [marks,mark]=useState<Record<string,string>>({});
  const [compare,toggle]=useState(false);
  const gaps=Object.values(marks).filter(v=>v==='Missing'||v==='Unsure').length;
  const sheet = useRef<HTMLElement>(null);
  useEffect(() => {
    sheet.current?.focus({preventScroll:true});
    sheet.current?.scrollIntoView({block:'start',behavior:'instant'});
  }, []);
  return <article className={styles.sheet} ref={sheet} tabIndex={-1} aria-label={example?'Sample scope of work':'Walkthrough checklist'}>
    <div className={styles.top}>Rangel Janitorial {!example && <span>Request {reference.slice(0,8).toUpperCase()}</span>}</div>
    {example ? <>
      <p role="status" className={styles.delivery}>{scopeEmail==='accepted'?'Your sample is queued for email. Check your inbox and spam folder.':'We received your request but couldn’t confirm email delivery. Save the copy below or call us for help.'}</p>
      <h3>{example.label} · Sample scope of work</h3>
      {example.terms && <div className={styles.amount}><b>Example only</b><p>{example.terms}</p></div>}
      <p>{example.note}</p>
    </> : <>
      <h3>{p.facility} walkthrough checklist</h3>
      <p>Prepared for {name}</p>
      <p>An on-site walkthrough is required to verify the rooms, task schedule and final pricing.</p>
    </>}
    <div className={styles.actions}>
      <button type="button" onClick={() => window.print()}><Printer size={16}/> Print or save PDF</button>
      <a href={phoneHref}><Phone size={16}/> Arrange a walkthrough</a>
    </div>
    <h4>Cleaning tasks by room</h4>
    <p>Tasks are scheduled for each visit unless another frequency is shown. We’ll confirm periodic work and any extra charges for large spills on site.</p>
    <div className={styles.actions}><button type="button" aria-pressed={compare} onClick={()=>toggle(!compare)}>{compare?'Hide comparison':'Compare with my current cleaner'}</button></div>
    {compare && <p aria-live="polite">{gaps} {gaps===1?'item':'items'} to review. Your choices stay on this page. Print a copy to share during the walkthrough.</p>}
    {p.rooms.map(r => <section key={r.room}>
      <h5>{r.room}</h5>
      <ul>{r.tasks.map(([task, frequency],i) => {
        const cadence=example?sampleFrequency(r.room,task,frequency):frequency;
        return <li key={i}><span>{task}</span>{cadence !== 'Routine' && <b>{cadence}</b>}
        {compare && <select aria-label={r.room+' '+task+' coverage'} value={marks[r.room+i]||''} onChange={e=>mark({...marks,[r.room+i]:e.target.value})}>
          <option value="">Review</option><option>Covered</option><option>Missing</option><option>Unsure</option>
        </select>}</li>;
      })}</ul>
    </section>)}
    <p>Rangel Janitorial · <a href={phoneHref}>{phone}</a></p>
    {!example && <p>Your request was received. A walkthrough time still needs to be confirmed.</p>}
  </article>;
}
