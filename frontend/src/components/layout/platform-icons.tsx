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
  mail: "M3 5h18v14H3zM3 6l9 7 9-7",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2",
  eye: "M2 12q10-15 20 0-10 15-20 0Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  hidden: "M3 3l18 18M9 5q7-2 13 7l-3 4M5 8l-3 4q6 9 13 7",
  person: "M5 21v-2a7 6 0 1 1 14 0v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  target: "M21 12a9 9 0 1 1-9-9m5 9a5 5 0 1 1-5-5m0 5 8-8m-3 3V3m0 4h4",
  star: "m12 3 3 6 6 1-4.5 4.5 1 6-5.5-3-5.5 3 1-6L3 10l6-1z",
  bulb: "M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9zM10 21h4",
  menu: "M4 6h16M4 12h16M4 18h16",
  chevron: "m9 6 6 6-6 6",
  check: "m5 12 4 4L19 6",
} as const;
export type PlatformIcon = keyof typeof paths;
export function Icon({ name, size = 20 }: { name: PlatformIcon; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
