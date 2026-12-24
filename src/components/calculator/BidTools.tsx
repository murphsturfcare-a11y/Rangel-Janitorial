'use client';

import {Fragment, useState} from 'react';
import {Printer, ArrowDown} from 'lucide-react';
import {facilities,totalBid,difference,type Sample,type Facility,type BidFields} from '@/lib/bids';
import {Walkthrough} from './Walkthrough';
import styles from './BidTools.module.css';

const labels:Record<keyof BidFields,string>={
  monthly:'Monthly fee ($)',annual:'Known annual extras ($)',startup:'One-time setup ($)',visits:'Visits per year'
};
const keys=Object.keys(labels) as (keyof BidFields)[];
const blank={monthly:'',annual:'',startup:'',visits:''};
const example=[{monthly:'1500',annual:'300',startup:'300',visits:'156'},{monthly:'1600',annual:'0',startup:'0',visits:'156'}];
const sides=['Bid A','Bid B'];
const usd=(cents:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const headings=<><b className={styles.topic}>Contract terms</b><b>Bid A</b><b>Bid B</b></>;
export default function BidTools({samples}:{samples:Sample}) {
  const [bids,set]=useState([blank,blank]);
  const [facility,choose]=useState<Facility>('Office');
  const [status,mark]=useState<Record<string,string>>({});
  const [locked,lock]=useState(false);
  const [demo,showExample]=useState(false);
  const topics=samples[facility];
  const totals=bids.map((b,n)=>topics.some((_,i)=>status[i+'-'+n]==='Priced extra') && !Number(b.annual)?null:totalBid(b));
  const [a,b]=totals;
  const unanswered=topics.flatMap((topic,i)=>sides.flatMap((side,n)=>{
    const value=status[i+'-'+n];
    if (value==='Included' || value==='Priced extra') return [];
    return [side+' · '+topic+' — '+(value==='Excluded'?'Ask what it costs to add.':'Confirm in writing.')];
  }));
  return <>
    <section className={styles.sheet} id="compare">
      <b className={styles.printOnly}>Rangel Janitorial · Bid comparison worksheet</b>
      <div className={styles.line}>
        <div><span className={styles.kicker}>01 / Cost</span><h2>Put both bids on the same schedule</h2></div>
        <div className={styles.buttons}>
          <button disabled={locked} onClick={()=>{set(example);showExample(true);mark({'0-0':'Included','1-0':'Excluded','3-0':'Priced extra','0-1':'Included','1-1':'Included','2-1':'Included','3-1':'Included'});}}>Try an example</button>
          <button disabled={locked} onClick={()=>{set([blank,blank]);showExample(false);mark({});}}>Clear bids</button>
        </div>
      </div>
      <p>Enter the first 12 months of charges. Use zero for confirmed zero fees. Count regular visits after holiday closures.</p>
      {demo && <p role="status"><b>Fictional example.</b> These amounts are for practice only. Clear bids to enter your own.</p>}
      <div className={styles.grid}>
        {headings}
        {keys.map(key=><Fragment key={key}><span className={styles.topic}>{labels[key]}</span>
          {bids.map((bid,n)=><input key={n} aria-label={sides[n]+' '+labels[key]} autoComplete="off" type="number" min={key==='visits'?1:key==='monthly'?0.01:0}
            max={key==='visits'?99999:99999999.99} step={key==='visits'?1:0.01} inputMode={key==='visits'?'numeric':'decimal'} value={bid[key]}
            aria-invalid={!!bid[key]&& (key==='visits'?!/^[1-9]\d{0,4}$/.test(bid[key]):!/^\d{1,8}(\.\d{1,2})?$/.test(bid[key])||(key==='monthly'&&!Number(bid[key])))}
            onChange={e=>set(bids.map((v,i)=>i===n?{...v,[key]:e.target.value}:v))}/>)}
        </Fragment>)}
        <strong className={styles.topic}>First-year cost</strong>{totals.map((v,n)=><output key={n}>{v?usd(v.cents):'Pending'}</output>)}
        <span className={styles.topic}>Cost per regular visit</span>{totals.map((v,n)=><strong key={n}>{v?usd(v.cents/v.visits):'Pending'}</strong>)}
      </div>
      <div className={styles.summary} aria-live="polite">
        <h3>{difference(a,b)}</h3>
        {a&&b&&a.visits===b.visits&&a.cents!==b.cents?<p>If the lower offer needs {usd(Math.abs(a.cents-b.cents))} more in unpriced work than the other, the two costs tie. Check the scope below before choosing.</p>:
        <p>First-year cost equals 12 monthly fees plus annual extras and setup. Divide by contracted visits for the cost per visit. Unpriced work stays open.</p>}
      </div>
      <div className={styles.line}>
        <div><span className={styles.kicker}>02 / Coverage</span><h2>What does each crew include?</h2></div>
        <label>Sample scope<select value={facility} disabled={locked} onChange={e=>{choose(e.target.value as Facility);mark({});}}>{facilities.map(f=><option key={f}>{f}</option>)}</select></label>
      </div>
      <p>These four checks are a sample. Choose “Included” only for matching work and frequency. Enter any priced extras once in the annual row. Changing buildings resets the checks.</p>
      <div className={styles.grid}>
        {headings}
        {topics.map((t,i)=><Fragment key={t}><span className={styles.topic}>{t}</span>{sides.map((side,n)=>{
          const key=i+'-'+n;
          return <select aria-label={side+' '+t} key={key} value={status[key]||'Confirm'} onChange={e=>mark({...status,[key]:e.target.value})}>
            {['Confirm','Included','Excluded','Priced extra'].map(value=><option key={value}>{value}</option>)}
          </select>;
        })}</Fragment>)}
      </div>
      {sides.map((side,n)=>topics.some((_,i)=>status[i+'-'+n]==='Priced extra')&&!Number(bids[n].annual) &&
        <p key={side} role="alert">{side} needs an annual extras amount. If the price is unknown, choose Confirm.</p>)}
      <div className={styles.notes}>
        <h3>Questions for your walkthrough</h3>
        {a&&b&&a.visits!==b.visits&&<p>Ask both bidders for the same calendar and holiday coverage.</p>}
        {unanswered.length?<ul>{unanswered.map(q=><li key={q}>{q}</li>)}</ul>:<p>All four checks are answered. Confirm access, exclusions and the service calendar on site.</p>}
      </div>
      <div className={styles.buttons}>
        <button onClick={()=>{
          document.body.setAttribute('data-print-bids','');
          window.addEventListener('afterprint',()=>document.body.removeAttribute('data-print-bids'),{once:true});
          window.print();
        }}><Printer size={17}/> Print comparison</button>
        <a href="#walkthrough">Request the full scope <ArrowDown size={17}/></a>
      </div>
    </section>
    <Walkthrough key={facility} comparison={{facility,topics,locked,lock}}/>
  </>;
}
