import scopes from './scopes.json';
import {facilities, type Facility, type Sample} from '../../src/lib/bids';

// Publish only the selected examples. The complete schedules stay on the server.
const picks:Record<Facility,[number,number][]>={
  Office:[[1,8],[1,9],[5,13]], Dealership:[[0,5],[3,7],[4,0]],
  School:[[4,5],[10,12],[12,4]], 'Medical / Dental':[[0,2],[0,7],[4,6]],
  Restaurant:[[4,1],[4,4],[4,5]], Retail:[[2,3],[2,11],[3,9]],
  Industrial:[[4,3],[6,10],[7,13]], Church:[[2,2],[2,6],[3,9]],
};
export function sampleFor(facility:Facility) {
  return [...picks[facility].map(([r,t])=>{
    const room=scopes[facility][r];
    const [task,cadence]=room.tasks[t];
    return room.room+' · '+task+' ('+(cadence==='Routine'?'each visit':cadence.toLowerCase())+')';
  }), 'Restroom supplies · Who buys the soap, paper and liners?'];
}
export function publicSamples():Sample {
  return Object.fromEntries(facilities.map(f=>[f,sampleFor(f)])) as Sample;
}
export function walkthrough(raw:unknown) {
  if (!raw || typeof raw!=='object' || Array.isArray(raw)) return null;
  const {facility,questions}=raw as Record<string,unknown>;
  if(typeof facility!=='string'||!Object.hasOwn(scopes,facility)||!Array.isArray(questions)
      ||questions.length>4||new Set(questions).size!==questions.length
      ||!questions.every(q=>Number.isInteger(q)&&q>=0&&q<4))return null;
  const key=facility as Facility;
  const samples=sampleFor(key);
  return {scope:{facility:key,rooms:scopes[key]},questions:questions.map(i=>samples[i])};
}
