'use client';

import regions from '@/data/regions.json';

import { useState } from 'react';
import { ToolLink } from '@/components/calculator/Paths';
import { Phone, ArrowRight, MapPin, X } from 'lucide-react';

const locations = regions.map((region) => ({...region, tel: region.phoneHref.replace('tel:', '')}));

export default function MobileStickyQuote() {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<'call' | 'quote'>('call');

  function openPicker(mode: 'call' | 'quote') {
    setPickerMode(mode);
    setPickerOpen(true);
  }

  return (
    <>
      {/* Location picker overlay */}
      {pickerOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden flex items-end">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setPickerOpen(false)}
          />
          <div className="relative w-full bg-white rounded-t-2xl shadow-xl p-5 pb-8 animate-slide-up">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-forest font-heading">
                {pickerMode === 'call' ? 'Call Your Local Office' : 'Select Your Area'}
              </h3>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="p-2 -mr-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-charcoal-light hover:text-charcoal transition-colors"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2">
              {locations.map((loc) => (
                pickerMode === 'call' ? (
                  <a
                    key={loc.slug}
                    href={`tel:${loc.tel}`}
                    className="flex items-center gap-3 p-4 rounded-xl border border-gray-100 hover:border-sage/30 hover:bg-cream transition-all"
                    onClick={() => setPickerOpen(false)}
                  >
                    <div className="w-10 h-10 bg-sage/15 rounded-lg flex items-center justify-center shrink-0">
                      <Phone className="w-5 h-5 text-sage" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className="block font-semibold text-charcoal font-body text-sm">
                        {loc.name}
                      </span>
                      <span className="block text-sage font-bold font-body text-sm">
                        {loc.phone}
                      </span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-sage shrink-0" />
                  </a>
                ) : (
                  <ToolLink
                    key={loc.slug}
                    href={`/locations/${loc.slug}#quote-form`}
                    className="flex items-center gap-3 p-4 rounded-xl border border-gray-100 hover:border-sage/30 hover:bg-cream transition-all"
                    onClick={() => setPickerOpen(false)}
                  >
                    <div className="w-10 h-10 bg-sage/15 rounded-lg flex items-center justify-center shrink-0">
                      <MapPin className="w-5 h-5 text-sage" />
                    </div>
                    <span className="font-semibold text-charcoal font-body text-sm flex-1">
                      {loc.name}
                    </span>
                    <ArrowRight className="w-4 h-4 text-sage shrink-0" />
                  </ToolLink>
                )
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Sticky bottom bar */}
      <div
        data-mobile-quote
        className="fixed bottom-0 left-0 right-0 z-50 lg:hidden bg-forest py-2 px-4 shadow-[0_-2px_10px_rgba(0,0,0,0.1)]"
        style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
      >
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => openPicker('call')}
            className="flex-1 inline-flex items-center justify-center gap-2 bg-white text-forest py-3 rounded-lg font-semibold font-body text-sm min-h-[44px] transition-colors hover:bg-cream"
          >
            <Phone className="w-4 h-4" />
            Call Now
          </button>
          <button
            type="button"
            onClick={() => openPicker('quote')}
            className="flex-1 inline-flex items-center justify-center gap-2 bg-sage text-white py-3 rounded-lg font-semibold font-body text-sm min-h-[44px] transition-colors hover:bg-sage-dark"
          >
            Get Free Quote
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </>
  );
}
