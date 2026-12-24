import { generatePageMetadata } from '@/lib/seo/metadata';
import BidTools from '@/components/calculator/BidTools';
import {SearchIntro,ScopeGuide} from '@/components/calculator/SearchIntro';
import {publicSamples} from '../../../netlify/lib/scope-samples';

export const metadata=generatePageMetadata('Compare Janitorial Bids, Costs and Exclusions','Compare two cleaning proposals by annual cost and visits. Check excluded work and print questions for your walkthrough without entering contact details.','/compare-cleaning-bids');

export default function CompareBids() {
  return <>
    <SearchIntro title="Compare cleaning bids" intro="Is the lower bid still cheaper after extras? Compare costs and check what each crew will do. Your numbers stay in this browser." image="/images/services/floor-care.png" action="Compare two offers" target="#compare" />
    <BidTools samples={publicSamples()} />
    <ScopeGuide items={[
      ['Why compare first-year costs?', 'A $1,500 monthly fee with $600 in extras and setup costs $18,600 in year one. At $1,600 a month with no extras, the other offer costs $19,200. In this example, another $600 of missing work on the first bid would erase the difference.'],
      ['Is a monthly task included on every visit?', 'Our sample office scope lists conference room vacuuming on each visit. Detailed edges and corners are monthly. Check both frequencies with each bidder.'],
      ['Who pays for paper and soap?', 'Refilling dispensers and providing supplies are separate duties. Confirm who buys the products and how they are billed.'],
    ]} />
  </>;
}
