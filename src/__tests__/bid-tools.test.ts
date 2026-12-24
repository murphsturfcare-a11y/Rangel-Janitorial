import {describe,it,expect} from 'vitest';
import {totalBid,difference,validDeadline,entryDomain,facilities} from '../lib/bids';
import {walkthrough,publicSamples} from '../../netlify/lib/scope-samples';

describe('Private bid comparisons',()=>{
  const a={monthly:'1500',annual:'300',startup:'300',visits:'156'};
  const b={monthly:'1600',annual:'0',startup:'0',visits:'156'};
  it('compares integer cents only on matching calendars',()=>{
    expect(totalBid(a)).toEqual({visits:156,cents:1860000});
    expect(difference(totalBid(a),totalBid(b))).toContain('$600.00');
    expect(difference(totalBid({...a,annual:'901'}),totalBid(b))).toContain('B starts $1.00');
    expect(difference(totalBid({...a,annual:'900'}),totalBid(b))).toContain('match');
    expect(difference(totalBid({...a,visits:'150'}),totalBid(b))).toContain('matching visit counts');
    for(const value of ['0','1.5','-10','']) expect(totalBid({...a,visits:value})).toBeNull();
    for(const value of ['0','-1','0.125','1e10','']) expect(totalBid({...a,monthly:value})).toBeNull();
    expect(totalBid({...a,annual:''})).toBeNull();
    expect(validDeadline('2027-02-29')).toBe(false);
    expect(entryDomain('abc.example')).toBe('');
  });
  it.each(facilities)('derives the shared %s checks from the full schedule',facility=>{
    const samples=publicSamples()[facility];
    expect(samples.length).toBe(4);
    const result=walkthrough({facility,questions:[0,2]})!;
    expect(result.questions).toEqual([samples[0],samples[2]]);
    expect(result.scope.rooms.length).toBeGreaterThan(0);
    expect(walkthrough({facility,questions:[-1]})).toBeNull();
  });
});
