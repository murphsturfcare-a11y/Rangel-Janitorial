import type { Metadata } from 'next';
import Link from 'next/link';
import CleaningCalculator from '@/components/calculator/CleaningCalculator';
import { ScopeGuide } from '@/components/calculator/SearchIntro';

// Unlisted campaign landing. Retain the original sourcePage for CRM continuity.
export const metadata: Metadata = {
  title: { absolute: 'Office Cleaning Cost Calculator' },
  description: 'Estimate monthly cleaning costs, compare schedules and request a sample scope of work.',
  robots: { index: false, follow: true },
  openGraph: { title: 'Office Cleaning Cost Calculator', type: 'website' },
};

export default function OfficeCalculator() {
  return <main>
    <div className="bg-forest text-white py-6 px-5">
      <div className="max-w-6xl mx-auto">
        <p className="text-sm text-cream">Estimates by Rangel Janitorial</p>
        <h1 className="mt-1 font-heading font-bold text-2xl sm:text-3xl">Office cleaning cost calculator</h1>
      </div>
    </div>
    <CleaningCalculator sourcePage="/cleaning-calculator" />
    <ScopeGuide items={[
      ['Which square footage should I enter?', 'Use the area the crew can clean, including shared rooms, corridors and restrooms. Leave out space leased to other tenants or maintained by your building manager.'],
      ['How can I compare two schedules?', 'Keep your area, tasks and plan the same while switching days. Compare monthly totals as well as cost per visit. A less frequent visit may take longer.'],
      ['What will the sample scope cover?', 'See the routine for the lobby, conference rooms, workspaces, halls, restrooms and lunch rooms. The office example shows three visits per week regardless of your calculator settings. Bring it and your current checklist to the walkthrough so we can identify gaps and agree on the final price.'],
    ]} />
    <div className="flex justify-center gap-5 text-sm pb-8 text-forest underline underline-offset-4">
      <Link href="/privacy-policy">Privacy policy</Link>
      <Link href="/terms-of-service">Terms of service</Link>
    </div>
  </main>;
}
