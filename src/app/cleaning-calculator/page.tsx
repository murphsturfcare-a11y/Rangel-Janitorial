import CleaningCalculator from '@/components/calculator/CleaningCalculator';
import { SearchIntro, ScopeGuide } from '@/components/calculator/SearchIntro';
import { generatePageMetadata } from '@/lib/seo/metadata';

export const metadata = generatePageMetadata('Office Cleaning Cost Calculator', 'Estimate monthly office cleaning costs by square footage, weekly visits and tasks. Compare schedules and request a sample scope of work by email.', '/cleaning-calculator');

export default function OfficeCalculator() {
  return <>
    <SearchIntro title="Office cleaning cost calculator" intro="How much would one more cleaning day cost? Try your current schedule first, then change the number of visits to see the difference per month." image="/images/services/janitorial-cleaning.png" action="Calculate my monthly cost" />
    <CleaningCalculator sourcePage="/cleaning-calculator" />
    <ScopeGuide items={[
      ['Which square footage should I enter?', 'Use the area the crew can clean, including shared rooms, corridors and restrooms. Leave out space leased to other tenants or maintained by your building manager.'],
      ['How can I compare two schedules?', 'Keep your area, tasks and plan the same while switching days. Compare monthly totals as well as cost per visit. A less frequent visit may take longer.'],
      ['What will the sample scope cover?', 'See the routine for the lobby, conference rooms, workspaces, halls, restrooms and lunch rooms. The office example shows three visits per week regardless of your calculator settings. Bring it and your current checklist to the walkthrough so we can identify gaps and agree on the final price.'],
    ]} />
  </>;
}
