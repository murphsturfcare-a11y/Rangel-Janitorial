export const extraFacilities = ['Church', 'Medical / Dental', 'School', 'Retail'] as const;
export type ExtraFacility = (typeof extraFacilities)[number];

export interface Proposal {
  facility: string;
  area: number;
  days: number;
  plan: string;
  monthly: number;
  visit: number;
  extras: string[];
  officeBenchmark: boolean;
  rooms: {room: string; tasks: string[][]}[];
}
