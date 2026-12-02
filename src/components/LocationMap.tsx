'use client';

import dynamic from 'next/dynamic';
import type { LocationMapProps } from './LeafletMapInner';

const DynamicLeafletMap = dynamic(() => import('./LeafletMapInner'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-56 rounded-xl border border-zinc-200 bg-zinc-100 animate-pulse flex items-center justify-center text-xs text-zinc-500">
      Loading map...
    </div>
  ),
});

export function LocationMap(props: LocationMapProps) {
  return <DynamicLeafletMap {...props} />;
}
