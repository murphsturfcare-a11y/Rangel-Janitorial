import {Walkthrough} from '@/components/calculator/Walkthrough';
import CleaningCalculator from '@/components/calculator/CleaningCalculator';
import { SearchIntro, ScopeGuide } from '@/components/calculator/SearchIntro';
import { generatePageMetadata } from '@/lib/seo/metadata';

export const metadata = generatePageMetadata('Commercial Cleaning Quote and Scope of Work', 'Compare commercial cleaning services for your building. Get a preliminary price and printable room checklist, then confirm the scope with a site visit.', '/commercial-cleaning-quote');
export default function CleaningQuote() {
  return <>
    <SearchIntro title="Get a commercial cleaning quote" intro="Request a walkthrough with a bid deadline, even if you don’t know the square footage. Or calculate a preliminary price before you ask for a proposal." image="/images/services/day-porter.png" action="Request a walkthrough" target="#walkthrough" />
    <Walkthrough />
    <CleaningCalculator sourcePage="/commercial-cleaning-quote" />
    <ScopeGuide items={[
      ['Which areas are included?', 'A dealership proposal separates the showroom from service desks and locker rooms. A restaurant plan focuses on guest areas. Confirm any kitchen, machinery or specialist cleaning separately during the walkthrough.'],
      ['What should I have ready?', 'Bring a floor plan or rough square footage, access hours and any areas that need special attention. Tell us which rooms are off limits and who supplies restroom products.'],
      ['When is the price final?', 'After we walk the facility with you, verify the schedule and agree on included tasks. You can print the sample scope as a checklist for that visit.'],
    ]} />
  </>;
}
