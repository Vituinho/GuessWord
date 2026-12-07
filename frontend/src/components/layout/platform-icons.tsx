const paths = {
  brand: "M3 5.5c3.5-.5 6 .4 9 2.4 3-2 5.5-2.9 9-2.4v12c-3.5-.5-6 .4-9 2.4-3-2-5.5-2.9-9-2.4zm9 2.4v12",
  home: "m3 10 9-7 9 7v10h-6v-6H9v6H3z",
  book: "M5 3h14v18H6a2 2 0 0 1 0-4h13M5 3v15m4-10h6m-6 4h4",
  learn: "m4 16 11-11 4 4-11 11H4zm9-9 4 4",
  review: "M3 11a9 9 0 1 1 2.6 7M3 5v6h6m3-4v5l3 2",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  chart: "M4 4v16h16M8 15v-3m5 3V8m5 7V5",
  settings: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0-5v2m0 14v2m9-9h-2M5 12H3m15.4-6.4L17 7m-10 10-1.4 1.4m12.8 0L17 17M7 7 5.6 5.6",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  menu: "M4 6h16M4 12h16M4 18h16",
  chevron: "m9 6 6 6-6 6",
  check: "m5 12 4 4L19 6",
} as const;
export type PlatformIcon = keyof typeof paths;
export function Icon({ name, size = 20 }: { name: PlatformIcon; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
