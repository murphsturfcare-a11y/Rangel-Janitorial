'use client';

import Link from 'next/link';
import {useSyncExternalStore, type ReactNode} from 'react';
import {entryDomain} from '@/lib/bids';
import regions from '@/data/regions.json';

function subscribe(fn:()=>void) {
  window.addEventListener('popstate',fn);
  return ()=>window.removeEventListener('popstate',fn);
}
export function useEntry(){
  const query=new URLSearchParams(useSyncExternalStore(subscribe,()=>window.location.search,()=>''));
  return {facility:query.get('facility')||'',office:regions.find(r=>r.slug===query.get('office'))?.slug||'',domain:entryDomain(query.get('src_domain'))};
}
export function ToolLink({href,area,children,className,onClick}:{onClick?:()=>void;href:string;area?:string;children:ReactNode;className?:string}) {
  const {office,domain}=useEntry();
  const [path,hash]=href.split('#');
  const params=new URLSearchParams();
  if(area||office)params.set('office',area||office);
  if(domain)params.set('src_domain',domain);
  return <Link onClick={onClick} className={className} href={path+(params.size?'?'+params.toString():'')+(hash?'#'+hash:'')}>{children}</Link>;
}
