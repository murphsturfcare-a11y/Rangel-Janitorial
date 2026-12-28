import release from './calculator-release.json';

declare const Netlify: { env: { get(name: string): string | undefined } };
export const calculatorHost = 'officecleaningcalculator.com';

// "bridge" keeps the standalone origin off. "api" enables integration checks
// before "standalone" moves old links too. An explicit runtime flag can
// independently disable access or exercise the adapter in a local test.
export function calculatorOrigin(request: Request): boolean {
  if (typeof Netlify === 'undefined' || new URL(request.url).origin !== 'https://rangeljanitorial.com' ||
      request.headers.get('origin') !== 'https://' + calculatorHost) return false;
  const flag = Netlify.env.get('OFFICE_CALCULATOR_ENABLED');
  return flag == null ? ['api', 'standalone'].includes(release.mode) : flag === 'true';
}

export function calculatorCampaign(labels: string[], region: string): boolean {
  const base = 'campaign: occ-' + region + '-';
  return ['calculator', 'guide', 'facility', 'compare', 'scopes'].some(page => labels.includes(base + page)) &&
    ((labels.includes('source: ' + calculatorHost) && labels.includes('medium: referral')) ||
     (labels.includes('source: listkit') && labels.includes('medium: email')));
}
