import { encode } from "uqr";

/** One SVG path for a QR code, one unit per square, with the quiet border scanners need. */
export function qrPath(text: string): { d: string; size: number } {
  const { data, size } = encode(text, { ecc: "M", border: 2 });
  let d = "";
  data.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x} ${y}h1v1h-1z`; }));
  return { d, size };
}

export function QrCode({ text, label, className = "" }: { text: string; label: string; className?: string }) {
  const { d, size } = qrPath(text);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className={className} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#ffffff" />
      <path d={d} fill="#0d213d" />
    </svg>
  );
}
