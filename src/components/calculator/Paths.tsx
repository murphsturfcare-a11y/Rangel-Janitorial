'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSyncExternalStore, type ComponentProps } from 'react';
import { entryDomain } from '@/lib/bids';
import { GOOGLE_ADS_CONFIGURED } from '@/lib/analytics/ads-config';
import { hasAdsConsent } from '@/lib/analytics/gtag';
import regions from '@/data/regions.json';

// One listener per event for the site's shared header, footer and quote links.
const listeners = new Set<() => void>();
const events = ['popstate', 'pageshow', 'storage', 'rangel:consent'];
function refreshAll() { listeners.forEach(refresh => refresh()); }
function subscribe(refresh: () => void) {
  if (!listeners.size) for (const event of events) window.addEventListener(event, refreshAll);
  listeners.add(refresh);
  return () => {
    listeners.delete(refresh);
    if (!listeners.size) for (const event of events) window.removeEventListener(event, refreshAll);
  };
}

export function useEntry() {
  // Re-read on App Router navigation too. Persistent header/footer links
  // otherwise retain the initial route when history moves without popstate.
  usePathname();
  const query = new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search, () => ''));
  return {
    facility: query.get('facility') || '',
    office: regions.find(r => r.slug === query.get('office'))?.slug || '',
    domain: entryDomain(query.get('src_domain')),
  };
}

// Only the exact public link sets issued by Ralph's portal or ListKit. Never
// expose ad click IDs, contact details, arbitrary labels or storage on a link.
const campaigns = new Set([
  'google/organic/rangel-profile',
  'grandranker/referral/rangel-blog',
  ...['linkedin', 'facebook', 'instagram'].map(network => network + '/social/rangel-social'),
  ...['school', 'office', 'church', 'medical', 'gym'].map(name => 'listkit/email/' + name),
]);
const labelKeys = ['utm_source', 'utm_medium', 'utm_campaign'];
function visibleCampaign() {
  if (!GOOGLE_ADS_CONFIGURED || !window.location.search.includes('utm_source=')) return '';
  const query = new URLSearchParams(window.location.search);
  const labels = labelKeys.map(key => query.getAll(key).length === 1 ? query.get(key) : '');
  const key = labels.join('/');
  return campaigns.has(key) && hasAdsConsent() ? key : '';
}

type ToolLinkProps = Omit<ComponentProps<'a'>, 'href'> & { href: string; area?: string };
export function ToolLink({ href, area, ...props }: ToolLinkProps) {
  const { office, domain } = useEntry();
  const campaign = useSyncExternalStore(subscribe, visibleCampaign, () => '');
  if (href.startsWith('#')) return <a href={href} {...props} />;
  if (!/^\/(?:commercial-cleaning-quote|compare-cleaning-bids|locations(?:\/[a-z-]+){0,2})(?:[?#]|$)/.test(href)) {
    return <Link href={href} {...props} />;
  }

  const [path, hash] = href.split('#');
  const [route, search] = path.split('?');
  const params = new URLSearchParams(search);
  // An explicit destination (e.g. Riverside → Murrieta) takes precedence.
  if (route !== '/locations' && !route.startsWith('/locations/') && (area || office) && !params.has('office')) {
    params.set('office', area || office);
  }
  if (domain && !params.has('src_domain')) params.set('src_domain', domain);
  if (campaign && !labelKeys.some(key => params.has(key))) {
    campaign.split('/').forEach((value, index) => params.set(labelKeys[index], value));
  }
  const target = route + (params.size ? '?' + params.toString() : '') + (hash ? '#' + hash : '');
  return <Link href={target} {...props} />;
}
