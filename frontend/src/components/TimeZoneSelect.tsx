import { useMemo } from 'react';
import { allZones, chooseZone, localZone, useZone } from '../utils/format';

/** Optional: view times in another zone. The visitor's own zone is detected and used by default. */
export default function TimeZoneSelect({ className = '' }: { className?: string }) {
  const zone = useZone();
  const zones = useMemo(allZones, []);
  return (
    <label className={`inline-flex max-w-full items-center gap-2 text-sm text-soft ${className}`}>
      <span className="shrink-0">Time zone</span>
      <select className="input min-w-0 max-w-[16rem] py-2" value={zone === localZone ? '' : zone} onChange={(e) => chooseZone(e.target.value)}>
        <option value="">My time ({localZone.replace(/_/g, ' ')})</option>
        {zones.filter((z) => z !== localZone).map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
      </select>
    </label>
  );
}
