import { qrPath } from "@/lib/qr";

/** Kode QR asli yang bisa dipindai, digambar sebagai SVG. */
export function Qr({ value, size = 160, label }: { value: string; size?: number; label: string }) {
  const { size: modules, d } = qrPath(value);
  return (
    <svg className="qr" role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${modules} ${modules}`} shapeRendering="crispEdges">
      <rect width={modules} height={modules} fill="#fff" />
      <path d={d} fill="#1b1613" />
    </svg>
  );
}
