import { bars, barcodeText } from './code128';

/**
 * Code 128 barcode of the registration ID. It holds only the ID, never personal details,
 * and it proves nothing by itself: the booking page still checks the private access key.
 */
export default function TicketBarcode({ value }: { value: string }) {
  const { bars: list, modules } = bars(value);
  const quiet = 10;
  const total = modules + quiet * 2;
  return (
    <figure className="rounded-xl bg-ice px-3 pb-1.5 pt-2.5">
      <svg viewBox={`0 0 ${total} 40`} preserveAspectRatio="none" className="block h-14 w-full" role="img" aria-label={`Barcode for registration ${value}`} shapeRendering="crispEdges">
        {list.map(([x, w]) => <rect key={x} x={x + quiet} y={0} width={w} height={40} fill="#0B0F1E" />)}
      </svg>
      <figcaption className="mt-1 truncate text-center font-mono text-[10px] tracking-wider text-[#3A4256]">{barcodeText(value)}</figcaption>
    </figure>
  );
}
