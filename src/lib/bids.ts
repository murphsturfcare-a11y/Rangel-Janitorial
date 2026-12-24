import domains from '../data/entry-domains.json';

export const facilities = ['Office','Dealership','Industrial','Restaurant','Medical / Dental','School','Church','Retail'] as const;
export type Facility = typeof facilities[number];
export type Sample = Record<Facility,string[]>;
export type ScopeRequest = { facility: Facility; questions: number[] };
export type WalkScope = {facility: Facility; rooms:{room:string;tasks:string[][]}[]};
export type BidFields = {monthly:string;annual:string;startup:string;visits:string};
export type BidAmount = {cents:number;visits:number};
export function entryDomain(value:unknown) {
  return typeof value==='string' && Object.hasOwn(domains,value) ? value : '';
}

export function validDeadline(value:string) {
  return /^20\d\d-\d\d-\d\d$/.test(value) && !isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0,10)===value;
}

export function totalBid(fields:BidFields):BidAmount|null {
  const prices=[fields.monthly,fields.annual,fields.startup];
  if (!prices.every(s=>/^\d{1,8}(\.\d{1,2})?$/.test(s)) || !/^[1-9]\d{0,4}$/.test(fields.visits)) return null;
  const [base,annual,startup]=prices.map(v=>Math.round(Number(v)*100));
  return base ? {cents:base*12+annual+startup, visits:Number(fields.visits)} : null;
}

export function difference(a:BidAmount|null,b:BidAmount|null) {
  if (!a || !b) return 'Enter both offers to compare first-year costs.';
  if (a.visits!==b.visits) return 'Ask for matching visit counts before comparing prices.';
  if (a.cents===b.cents) return 'The known totals match. Check what each bid excludes.';
  const delta=(Math.abs(a.cents-b.cents)/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
  return 'Bid '+(a.cents<b.cents?'A':'B')+' starts '+delta+' lower in year one.';
}
