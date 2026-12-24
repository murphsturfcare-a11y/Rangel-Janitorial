// Assign and verify domains with the registrar and hosting provider before enabling.
// Empty in every environment by default. No host inferred from the request or an order.
import {readFileSync} from 'node:fs';
// Riverside has existing content. Never enroll it in parked-domain forwarding.
export const routes = JSON.parse(readFileSync(new URL('../../src/data/entry-domains.json',import.meta.url),'utf8'));
export function destination(host) {
  if (!Object.hasOwn(routes,host)) throw Error('Unverified Rangel domain mapping');
  const url=new URL(routes[host], 'https://rangeljanitorial.com');
  url.searchParams.set('src_domain',host);
  return url.href;
}
export function domainRules(verified = '') {
  const enabled = [...new Set(verified.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean))];
  return enabled.flatMap(host => {
    if (!Object.hasOwn(routes,host)) throw Error('Unverified Rangel domain mapping');
    const target = destination(host);
    return ['https','http'].flatMap(proto => [host,'www.'+host].map(name =>
      proto+'://'+name+'/* '+target+' 301!'));
  });
}
