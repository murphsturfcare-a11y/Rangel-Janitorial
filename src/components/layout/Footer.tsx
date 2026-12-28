'use client';

import Link from 'next/link';
import { ToolLink } from '@/components/calculator/Paths';
import Image from 'next/image';
import { Instagram, Facebook, Youtube } from 'lucide-react';
import { GA_MEASUREMENT_ID } from '@/lib/analytics/gtag';
import { GOOGLE_ADS_CONFIGURED } from '@/lib/analytics/ads';
import NewsletterForm from '@/components/forms/NewsletterForm';
import business from '@/data/business.json';
import type { SocialMedia } from '@/types';

/* ------------------------------------------------------------------ */
/*  Data                                                               */
/* ------------------------------------------------------------------ */

const servicesLinks = [
  { label: 'Compare Cleaning Bids', href: '/compare-cleaning-bids' },
  { label: 'Commercial Cleaning Quote', href: '/commercial-cleaning-quote' },
  { label: 'Janitorial Cleaning', href: '/services/janitorial-cleaning' },
  { label: 'Day Porter', href: '/services/day-porter' },
  { label: 'Electrostatic Disinfection', href: '/services/electrostatic-disinfection' },
  { label: 'Floor Care', href: '/services/floor-care' },
  { label: 'Office Cleaning', href: '/services/office-cleaning' },
];

const locationsLinks = [
  { label: 'Sacramento', href: '/locations/sacramento' },
  { label: 'Murrieta / Inland Empire', href: '/locations/murrieta' },
  { label: 'Walnut Creek / East Bay', href: '/locations/walnut-creek' },
];

const socialProfiles: SocialMedia = business.socialLinks;
const socialLinks = [
  { name: 'Instagram', href: socialProfiles.instagram, icon: Instagram },
  { name: 'Facebook', href: socialProfiles.facebook, icon: Facebook },
  { name: 'YouTube', href: socialProfiles.youtube, icon: Youtube },
].filter((social) => Boolean(social.href));

/* ------------------------------------------------------------------ */
/*  Footer                                                             */
/* ------------------------------------------------------------------ */

export default function Footer() {
  return (
    <footer className="bg-charcoal text-white" role="contentinfo">
      {/* ---- Newsletter row ---- */}
      <div className="border-b border-charcoal-light">
        <div className="mx-auto max-w-7xl px-4 py-10 lg:px-8">
          <div className="flex flex-col items-center gap-6 md:flex-row md:justify-between">
            <div className="text-center md:text-left">
              <h3 className="font-heading text-xl font-bold text-white">
                Cleaning Resources
              </h3>
              <p className="mt-1 font-body text-sm text-gray-400">
                Explore practical cleaning guides or contact your regional team.
              </p>
            </div>
            <div className="w-full max-w-md">
              <NewsletterForm />
            </div>
          </div>
        </div>
      </div>

      {/* ---- Main grid ---- */}
      <div className="mx-auto max-w-7xl px-4 py-12 lg:px-8">
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-3">
          {/* Column 1 — Company info */}
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-white"
              aria-label="Rangel Janitorial — Home"
            >
              <Image
                src="/images/logo-small.webp"
                alt="Rangel Janitorial"
                width={420}
                height={206}
                className="h-14 w-auto object-contain"
              />
            </Link>
            <p className="mt-4 font-body text-sm leading-relaxed text-gray-400">
              California&apos;s trusted commercial cleaning experts. Specializing in janitorial
              services, floor care, electrostatic disinfection, and facility maintenance. Serving California.
            </p>
            {/* Social links only — address and phone removed per client request */}
            {/* Social Media Links */}
            {socialLinks.length > 0 && <div className="mt-6 flex items-center gap-4">
              {socialLinks.map((social) => {
                const Icon = social.icon;
                return (
                  <a
                    key={social.name}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={social.name}
                    className="flex items-center justify-center w-10 h-10 text-gray-400 transition-colors hover:text-sage"
                  >
                    <Icon className="h-5 w-5" />
                  </a>
                );
              })}
            </div>}
          </div>

          {/* Column 2 — Services */}
          <div>
            <h4 className="font-heading text-base font-semibold text-white">
              Our Services
            </h4>
            <ul className="mt-4 space-y-1">
              {servicesLinks.map((link) => (
                <li key={link.href}>
                  <ToolLink
                    href={link.href}
                    className="inline-block py-2 font-body text-sm text-gray-300 transition-colors hover:text-sage"
                  >
                    {link.label}
                  </ToolLink>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3 — Locations */}
          <div>
            <h4 className="font-heading text-base font-semibold text-white">
              Service Areas
            </h4>
            <ul className="mt-4 space-y-1">
              {locationsLinks.map((link) => (
                <li key={link.href}>
                  <ToolLink
                    href={link.href}
                    className="inline-block py-2 font-body text-sm text-gray-300 transition-colors hover:text-sage"
                  >
                    {link.label}
                  </ToolLink>
                </li>
              ))}
            </ul>
          </div>

        </div>
      </div>

      {/* ---- Bottom bar ---- */}
      <div className="border-t border-charcoal-light">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-6 sm:flex-row lg:px-8">
          <div className="text-center sm:text-left">
            <p className="font-body text-sm text-gray-400">
              &copy; {new Date().getFullYear()} Rangel Janitorial. All rights reserved.
            </p>
            <p className="mt-1 font-body text-xs text-gray-400">
              Website by{' '}
              <a
                href="https://tothemaxmedia.com"
                target="_blank"
                rel="nofollow noopener"
                className="text-gray-300 transition-colors hover:text-sage"
              >
                To The Max Media
              </a>
            </p>
          </div>
          <nav aria-label="Legal" className="flex gap-4 text-sm text-gray-300"><Link href="/privacy-policy">Privacy Policy</Link><Link href="/terms-of-service">Terms of Service</Link>{(GA_MEASUREMENT_ID || GOOGLE_ADS_CONFIGURED) && <button type="button" onClick={() => window.dispatchEvent(new Event('rangel:privacy-settings'))}>Privacy settings</button>}</nav>
          <p className="font-body text-sm text-gray-400">
            Professional Crews | Fully Insured | Satisfaction Guaranteed
          </p>
        </div>
      </div>
    </footer>
  );
}
