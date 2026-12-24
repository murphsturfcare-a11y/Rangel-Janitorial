import Image from 'next/image';
import Link from 'next/link';
import {ToolLink} from './Paths';

export function SearchIntro({title, intro, image, action,target="#cleaning-calculator"}: {title:string;intro:string;image:string;action:string;target?:string}) {
  return <section className="bg-forest text-white">
    <div className="max-w-7xl mx-auto grid md:grid-cols-[1.35fr_1fr] items-stretch">
      <div className="py-10 md:py-16 px-6 lg:px-14">
        <h1 className="font-heading font-bold text-4xl lg:text-5xl tracking-tight leading-tight">{title}</h1>
        <p className="max-w-xl mt-4 text-base sm:text-lg leading-relaxed">{intro}</p>
        <Link href={target} className="inline-block mt-6 py-3 px-5 rounded-md font-semibold text-forest bg-cream">{action}</Link>
        {target==='#cleaning-calculator' && <ToolLink className="inline-block mt-3 px-4 py-3 font-semibold underline underline-offset-4" href="/compare-cleaning-bids">Compare two bids</ToolLink>}
        {target==='#walkthrough' && <Link href="#cleaning-calculator" className="inline-block mt-3 px-4 py-3 font-semibold underline underline-offset-4">Estimate a price first</Link>}
      </div>
      <div className="relative min-h-44 md:min-h-72"><Image src={image} alt="" fill className="object-cover" priority /></div>
    </div>
  </section>;
}

export function ScopeGuide({items}: {items: [string,string][]}) {
  return <section className="mx-auto max-w-3xl px-6 py-12">
    {items.map(([title,text]) => <div key={title} className="py-6 border-t border-gray-200">
      <h2 className="font-heading text-xl font-bold text-forest">{title}</h2>
      <p className="mt-2 leading-relaxed text-gray-700">{text}</p>
    </div>)}
  </section>;
}
