import assert from 'node:assert/strict';
import { routes, domainRules, destination } from './lib/domain-routes.mjs';
import { htmlPaths } from './lib/routes.mjs';

assert.deepEqual(domainRules(), []);
assert.equal(routes['commericalcleaningquote.com'], '/commercial-cleaning-quote');
assert.equal(routes['commercialcleaningservicesacramento.com'], '/locations/sacramento');
assert.equal(routes['commercialcleaningservicessacramento.com'], '/locations/sacramento');
assert.equal(Object.keys(routes).length, 8);
assert.throws(()=>domainRules('commercialcleaningquote.com'));
assert.throws(()=>domainRules('rangeljanitorial.com'));
assert.throws(()=>domainRules('riversidejanitorial.com'));
for (const [host, target] of Object.entries(routes)) {
  assert(htmlPaths().includes(target.split('#')[0]));
  assert.equal(new URL(destination(host)).searchParams.get('src_domain'),host);
  const rules = domainRules(host+','+host);
  assert.equal(new Set(rules).size,4);
  for(const rule of rules) assert(rule.endsWith(' '+destination(host)+' 301!'));
}
console.log('PASS 8 host mappings, 32 protocol and hostname cases, no aliases enabled by default');
