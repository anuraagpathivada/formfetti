// Simple mode's twenty parts as pictures (UX round 2026-12-05, mockup 03: "part pictures replace icons so the palette
// can be scanned without reading"). Small wireframes drawn with currentColor and the accent, 64 × 40.
import type { ReactElement } from 'react';
import type { Kind } from './studio';

/** The twenty parts Simple mode shows, in the mockup's four groups. Everything else is one tile away. */
export const SIMPLE_GROUPS: { group: string; kinds: Kind[] }[] = [
  { group: 'Fields', kinds: ['input', 'textarea', 'select', 'date', 'checkbox', 'radio', 'switch', 'multiselect', 'fileupload'] },
  { group: 'Layout', kinds: ['card', 'row', 'tabs'] },
  { group: 'Content', kinds: ['heading', 'text', 'alert', 'button', 'image'] },
  { group: 'Data from Pega', kinds: ['datatable', 'details', 'list'] },
];
export const SIMPLE_KINDS: ReadonlySet<Kind> = new Set(SIMPLE_GROUPS.flatMap(group => group.kinds));

const line = (x: number, y: number, w: number, o = .45) => <rect x={x} y={y} width={w} height="3" rx="1.5" fill="currentColor" opacity={o} />;
const box = (x: number, y: number, w: number, h: number) => <rect x={x} y={y} width={w} height={h} rx="3" fill="none" stroke="currentColor" strokeOpacity=".5" />;
const accent = 'var(--c-blue)';

const DRAWINGS: Partial<Record<Kind, ReactElement>> = {
  input: <>{line(8, 8, 18)}{box(8, 15, 48, 14)}{line(12, 20.5, 16, .25)}</>,
  textarea: <>{line(8, 6, 18)}{box(8, 12, 48, 22)}{line(12, 17, 30, .25)}{line(12, 23, 22, .25)}</>,
  select: <>{line(8, 8, 18)}{box(8, 15, 48, 14)}{line(12, 20.5, 18, .25)}<path d="m47 20 3 3 3-3" fill="none" stroke="currentColor" strokeOpacity=".6" strokeWidth="1.4" /></>,
  date: <>{line(8, 8, 18)}{box(8, 15, 48, 14)}{line(12, 20.5, 20, .25)}<rect x="45" y="18" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" strokeOpacity=".6" /></>,
  checkbox: <><rect x="10" y="14" width="11" height="11" rx="2.5" fill={accent} /><path d="m12.8 19.6 2 2 3.6-4" fill="none" stroke="#fff" strokeWidth="1.5" />{line(26, 18, 26)}</>,
  radio: <><circle cx="15" cy="12" r="5" fill="none" stroke={accent} strokeWidth="1.5" /><circle cx="15" cy="12" r="2.3" fill={accent} />{line(24, 10.5, 24)}<circle cx="15" cy="27" r="5" fill="none" stroke="currentColor" strokeOpacity=".5" />{line(24, 25.5, 20)}</>,
  switch: <><rect x="10" y="14" width="22" height="12" rx="6" fill={accent} /><circle cx="26" cy="20" r="4.2" fill="#fff" />{line(37, 18.5, 18)}</>,
  multiselect: <>{line(8, 6, 18)}{box(8, 13, 48, 18)}<rect x="11" y="17" width="16" height="9" rx="4.5" fill={accent} opacity=".25" /><rect x="30" y="17" width="14" height="9" rx="4.5" fill={accent} opacity=".25" /></>,
  fileupload: <><rect x="8" y="7" width="48" height="26" rx="4" fill="none" stroke="currentColor" strokeOpacity=".5" strokeDasharray="3 2.5" /><path d="M32 25v-10m-4 4 4-4 4 4" fill="none" stroke={accent} strokeWidth="1.6" /></>,
  card: <><rect x="8" y="6" width="48" height="28" rx="4" fill="currentColor" opacity=".08" stroke="currentColor" strokeOpacity=".35" />{line(13, 11, 20, .6)}{line(13, 18, 34)}{line(13, 24, 26)}</>,
  row: <><rect x="8" y="7" width="22" height="26" rx="3" fill="currentColor" opacity=".1" /><rect x="34" y="7" width="22" height="26" rx="3" fill="currentColor" opacity=".1" /></>,
  tabs: <>{line(8, 8, 12, .8)}<rect x="8" y="12" width="12" height="2" fill={accent} />{line(24, 8, 12)}{line(40, 8, 12)}<rect x="8" y="16" width="48" height="1" fill="currentColor" opacity=".3" />{line(8, 22, 36)}{line(8, 28, 26)}</>,
  heading: <><rect x="8" y="12" width="36" height="7" rx="2" fill="currentColor" opacity=".75" />{line(8, 24, 44)}</>,
  text: <>{line(8, 10, 48)}{line(8, 17, 44)}{line(8, 24, 48)}{line(8, 31, 28)}</>,
  alert: <><rect x="8" y="9" width="48" height="22" rx="4" fill={accent} opacity=".14" /><rect x="8" y="9" width="3" height="22" rx="1.5" fill={accent} />{line(16, 15, 28, .7)}{line(16, 22, 34)}</>,
  button: <><rect x="14" y="12" width="36" height="16" rx="5" fill={accent} /><rect x="22" y="18.5" width="20" height="3" rx="1.5" fill="#fff" opacity=".9" /></>,
  image: <><rect x="8" y="6" width="48" height="28" rx="4" fill="currentColor" opacity=".1" /><circle cx="20" cy="15" r="3.5" fill="currentColor" opacity=".35" /><path d="m12 31 13-11 9 7 7-5 11 9" fill="currentColor" opacity=".3" /></>,
  datatable: <>{[8, 16, 23, 30].map((y, i) => <rect key={y} x="8" y={y} width="48" height={i ? 5 : 6} rx="1" fill="currentColor" opacity={i ? .12 : .35} />)}</>,
  details: <>{[8, 16, 24].map(y => <g key={y}>{line(8, y, 14, .3)}{line(28, y, 26, .6)}</g>)}</>,
  list: <>{[8, 17, 26].map(y => <g key={y}><circle cx="11" cy={y + 1.5} r="2.5" fill={accent} opacity=".6" />{line(17, y, 34)}</g>)}</>,
};

/** The picture for a Simple-mode part (undefined for the rest: they keep their icon). */
export function PartPicture({ kind }: { kind: Kind }) {
  const drawing = DRAWINGS[kind];
  if (!drawing) return null;
  return <svg className="part-picture" viewBox="0 0 64 40" width="64" height="40" aria-hidden="true" focusable="false">{drawing}</svg>;
}
