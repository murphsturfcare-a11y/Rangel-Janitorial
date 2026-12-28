import {Walkthrough} from '@/components/calculator/Walkthrough';
import { SearchIntro, ScopeGuide } from '@/components/calculator/SearchIntro';
import { generatePageMetadata } from '@/lib/seo/metadata';

export const metadata = generatePageMetadata('Commercial Cleaning Quote and Scope of Work', 'Request a free walkthrough and a commercial cleaning quote. Get a printable checklist and confirm the rooms, tasks and schedule with your local team.', '/commercial-cleaning-quote');
export default function CleaningQuote() {
  return <>
    <SearchIntro title="Get a commercial cleaning quote" intro="Tell us about your building and when you need a bid. We’ll arrange a free walkthrough to agree on what to clean and how often. You don’t need exact square footage." image="/images/services/day-porter.png" action="Request a walkthrough" target="#walkthrough" />
    <Walkthrough />
    <ScopeGuide items={[
      ['Which areas are included?', 'A dealership proposal separates the showroom from service desks and locker rooms. A restaurant plan focuses on guest areas. Confirm any kitchen, machinery or specialist cleaning separately during the walkthrough.'],
      ['What should I have ready?', 'Bring a floor plan or rough square footage, access hours and any areas that need special attention. Tell us which rooms are off limits and who supplies restroom products.'],
      ['When is the price final?', 'After we walk the facility with you, verify the schedule and agree on included tasks. You can print the sample scope as a checklist for that visit.'],
    ]} />
  </>;
}
