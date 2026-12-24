import {facilities, type Facility} from './bids';

// Only examples with matching schedules in the supplied proposal and task list.
const examples: Partial<Record<Facility, string>> = {
  Office: '3 visits per week · $1,268 per month',
  Dealership: '7 visits per week · $4,436 per month',
  Restaurant: '7 visits per week · $4,436 per month',
  School: '5 visits per week · $8,449 per month',
  Retail: '5 visits per week · $2,112 per month',
};

export function scopeExample(facility: string) {
  const key = facilities.find(f => f === (facility.startsWith('Large Office [') ? 'Office' : facility));
  if (!key) throw Error('Unknown schedule');
  return {
    key, label: key === 'Restaurant' ? 'Restaurant common areas' : key,
    terms: examples[key],
    note: 'This is a sample for comparison. Your calculator estimate is separate. An on-site walkthrough is required to confirm the rooms, schedule and final price.',
  };
}
