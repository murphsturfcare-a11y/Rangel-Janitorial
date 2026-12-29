import {facilities, type Facility} from './bids';

// Only examples with matching schedules in the supplied proposal and task list.
const examples: Partial<Record<Facility, string>> = {
  Office: '3 visits per week',
  Dealership: '7 visits per week',
  Restaurant: '7 visits per week',
  School: '5 visits per week',
  Retail: '5 visits per week',
};

export function scopeExample(facility: string) {
  const key = facilities.find(f => f === (facility.startsWith('Large Office [') ? 'Office' : facility));
  if (!key) throw Error('Unknown schedule');
  return {
    key, label: key === 'Restaurant' ? 'Restaurant common areas' : key,
    terms: examples[key],
    note: 'Use this sample to compare cleaning tasks by room. Your calculator estimate is separate. An on-site walkthrough is required to confirm the rooms, schedule and final price.',
  };
}

// This task occurs less often than the five example visits on Ralph's school sheet.
// Preserve the exception in fixed samples without changing any individual bid.
export function sampleFrequency(room:string, task:string, cadence:string) {
  return room==='School Hallways' && task==='Auto scrub hard surface floor - 36 in. scrubber' && cadence==='Routine'
    ? '3 days a week' : cadence;
}

export const sampleVersion='2';
