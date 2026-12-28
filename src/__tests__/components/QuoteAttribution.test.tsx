vi.hoisted(() => {
  process.env.NEXT_PUBLIC_GOOGLE_ADS_ID = 'AW-123456789';
  process.env.NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_LABEL = 'test_label';
});

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { setAdsConsent } from '@/lib/analytics/gtag';
import { ToolLink } from '@/components/calculator/Paths';
import Footer from '@/components/layout/Footer';
import MobileStickyQuote from '@/components/ui/MobileStickyQuote';
import QuotePage from '@/app/commercial-cleaning-quote/page';
import domains from '@/data/entry-domains.json';
import regions from '@/data/regions.json';

const example = 'worryfreecommercialcleaning.com';
const profile = 'utm_source=google&utm_medium=organic&utm_campaign=rangel-profile';
const quote = '/commercial-cleaning-quote';
const intercepted = vi.fn<typeof fetch>();

function visit(path: string) {
  window.history.replaceState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}
function link(label: string) {
  return screen.getByRole('link', { name: label }).getAttribute('href')!;
}
beforeEach(() => {
  vi.stubGlobal('fetch', intercepted);
  intercepted.mockReset();
  localStorage.clear();
  sessionStorage.clear();
  delete window.rangelAdsConsent;
  visit('/');
});
afterEach(() => {
  cleanup();
  delete window.rangelAdsConsent;
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  visit('/');
});

describe('quote link attribution', () => {
  it.each(Object.keys(domains))('keeps the recognized domain %s on quote routes without copying ad data', domain => {
    visit('/?src_domain=' + domain + '&' + profile + '&gclid=invalid&email=private@example.test');
    render(<Footer />);
    expect(link('Commercial Cleaning Quote')).toBe(quote + '?src_domain=' + domain);
    expect(link('Compare Cleaning Bids')).toBe('/compare-cleaning-bids?src_domain=' + domain);
    expect(link('Contact your local office')).toBe('/locations?src_domain=' + domain);
    expect(link('Sacramento')).toBe('/locations/sacramento?src_domain=' + domain);
    expect(link('Privacy Policy')).toBe('/privacy-policy');
    expect(link('Janitorial Cleaning')).toBe('/services/janitorial-cleaning');
    expect(sessionStorage.length).toBe(0);
    expect(intercepted).not.toHaveBeenCalled();
  });

  it('keeps the selected mobile region and anchor without inheriting a different office', () => {
    visit('/?src_domain=' + example + '&office=murrieta&' + profile);
    setAdsConsent('accepted');
    render(<MobileStickyQuote />);
    fireEvent.click(screen.getByRole('button', {name: /get free quote/i}));
    for (const region of regions) {
      expect(link(region.name)).toBe('/locations/' + region.slug + '?src_domain=' + example + '&' + profile + '#quote-form');
    }
  });

  it('respects an explicit office, removes labels when consent changes and updates on history navigation', () => {
    const href = quote + '?office=murrieta#walkthrough';
    visit('/?office=sacramento&src_domain=' + example + '&' + profile);
    render(<ToolLink href={href}>Book</ToolLink>);
    const plain = quote + '?office=murrieta&src_domain=' + example;
    expect(link('Book')).toBe(plain + '#walkthrough');
    act(() => setAdsConsent('accepted'));
    expect(link('Book')).toBe(plain + '&' + profile + '#walkthrough');
    act(() => setAdsConsent('declined'));
    expect(link('Book')).toBe(plain + '#walkthrough');
    act(() => visit('/?src_domain=unrecognized.example'));
    expect(link('Book')).toBe(href);
  });

  it('never copies unknown labels, ad IDs, visitor data, or labels under Global Privacy Control', () => {
    setAdsConsent('accepted');
    visit('/?' + profile + '&utm_campaign=unknown&gclid=fake&phone=12345678');
    render(<><ToolLink href={quote}>Quote</ToolLink><ToolLink href="https://example.test/">External</ToolLink></>);
    expect(link('Quote')).toBe(quote);
    act(() => visit('/?utm_source=google&utm_medium=organic&utm_campaign=private&email=private@example.test'));
    expect(link('Quote')).toBe(quote);
    vi.stubGlobal('navigator', {globalPrivacyControl: true});
    act(() => visit('/?' + profile));
    expect(link('Quote')).toBe(quote);
    expect(link('External')).toBe('https://example.test/');
  });

  it('keeps external and unrelated links clean even on a consented campaign', () => {
    setAdsConsent('accepted');
    visit('/?src_domain=' + example + '&' + profile);
    render(<>
      <ToolLink href="https://example.test/">External</ToolLink>
      <ToolLink href="/services/janitorial-cleaning">Service</ToolLink>
      <ToolLink href="/locations/walnut-creek#quote-form">Local form</ToolLink>
    </>);
    expect(link('External')).toBe('https://example.test/');
    expect(link('Service')).toBe('/services/janitorial-cleaning');
    expect(link('Local form')).toBe('/locations/walnut-creek?src_domain=' + example + '&' + profile + '#quote-form');
  });

  it('keeps clean server markup with no visitor query in static builds', () => {
    setAdsConsent('accepted');
    visit('/?src_domain=' + example + '&' + profile);
    expect(renderToStaticMarkup(<ToolLink href={quote}>Quote</ToolLink>)).toBe('<a href="/commercial-cleaning-quote">Quote</a>');
  });

  it.each([
    ['google','organic','rangel-profile'],
    ['grandranker','referral','rangel-blog'],
    ['linkedin','social','rangel-social'],
    ['instagram','social','rangel-social'],
    ['facebook','social','rangel-social'],
    ['listkit','email','medical'],
    ['listkit','email','school'],
    ['listkit','email','office'],
    ['listkit','email','church'],
    ['listkit','email','gym'],
  ])('carries the exact %s labels through the footer to a mocked quote request', async (source,medium,campaign) => {
    const query = new URLSearchParams({utm_source:source,utm_medium:medium,utm_campaign:campaign});
    setAdsConsent('accepted');
    visit('/?src_domain=' + example + '&office=murrieta&' + query + '&email=ignored@example.test&utm_content=ignored');
    render(<Footer />);
    const href = link('Commercial Cleaning Quote');
    expect(href).toBe(quote + '?office=murrieta&src_domain=' + example + '&' + query);
    cleanup();
    visit(href);
    render(<QuotePage />);
    expect(link('Request a walkthrough')).toBe('#walkthrough');
    const form = screen.getByRole('form');
    for (const [name,value] of Object.entries({firstName:'Test',lastName:'Quote',phone:'9165550101',email:'test@example.test'})) {
      fireEvent.change(form.querySelector('input[name="' + name + '"]')!, {target:{value}});
    }
    fireEvent.click(screen.getByRole('checkbox', {name:/I acknowledge/}));
    intercepted.mockImplementation(async (_,options) => {
      const body=JSON.parse(String(options?.body));
      return Response.json({success:true,outcome:'accepted',submissionId:body.submissionId});
    });
    fireEvent.submit(form);
    await waitFor(() => expect(intercepted).toHaveBeenCalledTimes(1));
    expect(intercepted.mock.calls[0][0]).toBe('/.netlify/functions/lead');
    const payload=JSON.parse(String(intercepted.mock.calls[0][1]?.body));
    expect(payload).toMatchObject({entryDomain:example, sourcePage:quote, regionSlug:'murrieta', requestType:'walkthrough'});
    expect(payload.attribution).toEqual({source,medium,campaign});
    expect(JSON.stringify(payload)).not.toContain('ignored');
  });
});
