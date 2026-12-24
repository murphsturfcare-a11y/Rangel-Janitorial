import scopes from './scopes.json';
import { cleaningPackages, cleaningTasks, type CleaningEstimate, type CleaningEstimateInput } from '../../src/lib/cleaning-estimate';
import type { Proposal } from '../../src/lib/proposal';

// Scope comes from the December 2026 room schedules. Never copy a sample bid,
// customer name or its inconsistent visit count into another customer's quote.
export function createProposal(input: CleaningEstimateInput, estimate: CleaningEstimate): Proposal {
  const facility = input.facility ?? input.industry;
  const key = facility.startsWith('Large Office') ? 'Office' : facility;
  const rows = scopes[key as keyof typeof scopes];
  if (!rows?.length) throw new Error('Unsupported facility');
  const price = estimate.packages[input.package];
  return {
    facility, area: input.squareFootage, days: input.daysPerWeek,
    plan: cleaningPackages.find(p => p.id === input.package)!.label,
    monthly: Number(price.monthlyCost.toFixed(2)), visit: Number(price.costPerVisit.toFixed(2)),
    extras: cleaningTasks.filter(t => input.tasks.includes(t.id)).map(t => t.label),
    officeBenchmark: !!input.facility, rooms: rows,
  };
}
