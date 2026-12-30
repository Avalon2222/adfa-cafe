import type { SVGProps } from "react";

const PATHS: Record<string, string> = {
  cart: "M5 6h15l-1.6 8.2a2 2 0 0 1-2 1.6H9.2a2 2 0 0 1-2-1.7L5.6 3.6H3M9.5 20.2h.01M17 20.2h.01",
  burger: "M4 7.5h16M4 12h16M4 16.5h16",
  close: "M6 6l12 12M18 6L6 18",
  arrow: "M5 12h14M13 6l6 6-6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  check: "M5 12.5l4.5 4.5L19 7.5",
  clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  pin: "M12 21s7-6.1 7-11.5A7 7 0 0 0 5 9.5C5 14.9 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  cup: "M5 8h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5V8zM17 9.5h1.5a2.5 2.5 0 0 1 0 5H17M8 3.5c0 1 1 1 1 2M12 3.5c0 1 1 1 1 2",
  send: "M4 12l16-8-6 16-2.5-6.5L4 12z",
  search: "M20 20l-4.2-4.2M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0z",
  wifi: "M3 9.5a14 14 0 0 1 18 0M6.3 13a9 9 0 0 1 11.4 0M9.5 16.3a4.2 4.2 0 0 1 5 0M12 19.5h.01",
  plug: "M9 3v5M15 3v5M6.5 8h11v3a5.5 5.5 0 0 1-11 0V8zM12 16.5V21",
  leaf: "M5 19c0-8 5-14 14-14 0 9-6 14-14 14zM5 19l7-7",
  star: "M12 4l2.5 5.1 5.5.8-4 3.9.9 5.6L12 16.8 7.1 19.4l.9-5.6-4-3.9 5.5-.8L12 4z",
  print: "M7 8V4h10v4M7 17H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 14h10v6H7v-6z",
  trash: "M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5",
  user: "M19 20a7 7 0 0 0-14 0M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  table: "M4 9h16M6 9v9M18 9v9M3 6h18v3H3V6z",
  flame: "M12 21a6 6 0 0 0 6-6c0-4-3-5-3.5-9C11 7.5 9.5 10 9.5 12.5 8 12 7.5 10.5 7.5 10.5 6.5 12 6 13.5 6 15a6 6 0 0 0 6 6z",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16zM10 20a2 2 0 0 0 4 0",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  pos: "M5 4h14v9H5V4zM3 13h18v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6zM8 16.5h.01M12 16.5h.01M16 16.5h.01",
  kitchen: "M6 3v8M9 3v8M6 7h3M7.5 11v10M17 3c-2 1.5-3 4-3 7h3M17 3v18",
  external: "M14 4h6v6M20 4l-9 9M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6",
  spark: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z",
  download: "M12 4v11M7 11l5 5 5-5M5 20h14",
  refresh: "M20 11a8 8 0 0 0-14.6-3.5M4 4v4h4M4 13a8 8 0 0 0 14.6 3.5M20 20v-4h-4",
  calendar: "M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
  gift: "M4 11h16v9H4v-9zM3 7h18v4H3V7zM12 7v13M12 7C10 3 6 4 7.5 7M12 7c2-4 6-3 4.5 0",
  bag: "M6 8h12l1 12H5L6 8zM9 8V6a3 3 0 0 1 6 0v2",
  info: "M12 11v6M12 7.5h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  phone: "M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3zM11 18h2",
  qr: "M4 4h6v6H4V4zM14 4h6v6h-6V4zM4 14h6v6H4v-6zM14 14h2.5v2.5H14V14zM20 14v.01M20 17.500V20h-3M14 20v-.01",
  sound: "M4 9.5v5h3.500L12 18.500v-13L7.500 9.500H4zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11",
  mute: "M4 9.500v5h3.500L12 18.500v-13L7.500 9.500H4zM16 9.500l5 5M21 9.500l-5 5",
  wallet: "M4 7.500A2.500 2.500 0 0 1 6.500 5H18v3M4 7.500V17a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H4.500M16 13.500h.01",
  monitor: "M4 5h16v11H4V5zM9 20h6M12 16v4",
  people: "M15.500 19.500a6 6 0 0 0-12 0M9.500 11.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM20.500 19a5 5 0 0 0-4-5M15.500 5a3.300 3.300 0 0 1 0 6",
  drop: "M12 3.500c3.500 4 5.500 6.800 5.500 10a5.500 5.500 0 0 1-11 0c0-3.200 2-6 5.500-10z",
  receipt: "M6 3h12v18l-3-1.800L12 21l-3-1.800L6 21V3zM9 8h6M9 12h6",
  hand: "M8 12V6.500a1.500 1.500 0 0 1 3 0V11M11 10.500V4.500a1.500 1.500 0 0 1 3 0V11M14 6.500a1.500 1.500 0 0 1 3 0V14a7 7 0 0 1-7 7c-3 0-4.300-1.500-5.500-4L3 13.500a1.400 1.400 0 0 1 2.400-1.400L8 15",
  walk: "M13 5.200a1.200 1.200 0 1 0 0-2.400 1.200 1.200 0 0 0 0 2.400zM9 21l2.500-6-2-2.500L11 7.500l3.500 3 3 .5M11.500 15l3 2 .5 4M8.500 12l.5-3L11 7.500",
  copy: "M9 9h10v11H9V9zM6 15H5V4h10v2",
  zap: "M13 3L5 14h6l-1 7 8-11h-6l1-7z",
};

export function Icon({ name, ...props }: { name: keyof typeof PATHS | string } & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" width="20" height="20" {...props}>
      <path d={PATHS[name] || ""} />
    </svg>
  );
}

/** Tanda ADFA Cafe: cangkir dilihat dari atas, dengan satu daun latte art. */
export function Mark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" {...props}>
      <circle cx="14.5" cy="16" r="11" stroke="currentColor" strokeWidth="2" />
      <path d="M25 11.5c3 0 4.5 2 4.5 4.5S28 20.500 25 20.500" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M14.500 9.500c3 2.200 4.300 4.600 4.300 7 0 2.600-1.900 4.600-4.300 6-2.400-1.400-4.300-3.400-4.300-6 0-2.400 1.300-4.800 4.300-7z" fill="currentColor" />
      <path d="M14.500 12.500v8.500" stroke="var(--mark-cut, #f5f1ea)" strokeWidth="1.300" strokeLinecap="round" />
    </svg>
  );
}
