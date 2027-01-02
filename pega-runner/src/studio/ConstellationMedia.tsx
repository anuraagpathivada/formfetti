// Charts, gauge, calendar, carousel, video, map, range and Pulse in the Constellation preview. Cosmos has no component
// for these, so they are composed from Cosmos parts (Card, Text, Button, Avatar, Slider, Status, Image) and drawn in
// the Cosmos theme's own palette, as a Constellation app would build them. Same sample text and options as the studio
// (src/rich.ts): "Label, value" per line for charts, "day | event" for the calendar, "Title | Caption" per slide,
// "lat, lon" for the map, "Author | message | time" for Pulse.
import { useState } from 'react';
import { Avatar, Button, Card, CardContent, Slider, Status, Text, TextArea, useTheme } from '@pega/cosmos-react-core';
import type { PreviewNode } from './ConstellationPreview';

const lines = (text: string) => text.split('\n').map(item => item.trim()).filter(Boolean);
const pair = (entry: string, separator = '|') => { const [a = '', ...rest] = entry.split(separator); return [a.trim(), rest.join(separator).trim()] as const; };
const option = (item: PreviewNode, key: string) => item.options?.[key];
/** A slider's or range's scale: its Minimum, Maximum and Step options (0–100, step 1 by default), as the studio's scaleOf
 *  (src/rich.ts) and the published template's settings of the same names. */
export function scaleOf(item: PreviewNode): { min: number; max: number; step: number } {
  const read = (key: string, fallback: number) => { const value = option(item, key); return typeof value === 'number' && Number.isFinite(value) ? value : fallback; };
  const min = read('min', 0);
  return { min, max: Math.max(min, read('max', 100)), step: Math.max(Number.EPSILON, read('step', 1)) };
}
/** A number kept inside a scale (a sample or a case value outside it shows at the nearest end). */
export const withinScale = (value: number, scale: { min: number; max: number }) => Math.min(scale.max, Math.max(scale.min, Number.isFinite(value) ? value : scale.min));
const heading = (text: string) => text ? <Text variant='h3'>{text}</Text> : null;

export const chartData = (detail: string) => lines(detail).map(entry => { const [label, raw] = pair(entry, ','); return { label, value: Math.max(0, parseFloat(raw.replace(/[^\d.-]/g, '')) || 0) }; });

/** The colours charts use, from the Cosmos theme (brand first, then the status colours). */
function usePalette() {
  const palette = useTheme().base.palette;
  return {
    brand: palette['brand-primary'], text: palette['foreground-color'], line: palette['border-line'], surface: palette['primary-background'],
    series: [palette['brand-primary'], palette.success, palette.warn, palette.urgent, palette.info, palette.pending, palette.ai].filter(Boolean),
    success: palette.success, warn: palette.warn, urgent: palette.urgent
  };
}

export function Chart({ item }: { item: PreviewNode }) {
  const colors = usePalette();
  const data = chartData(item.detail);
  const type = String(option(item, 'type') ?? 'bar');
  if (!data.length) return <div className='cp-stack' style={{ gap: 8 }}>{heading(item.text)}<Text variant='secondary'>Add one "Label, value" per line.</Text></div>;
  const legend = option(item, 'legend') !== false;
  if (type === 'pie' || type === 'donut') {
    const total = data.reduce((sum, point) => sum + point.value, 0) || 1;
    const outer = 80, inner = type === 'donut' ? 48 : 0;
    const at = (radius: number, theta: number) => `${(100 + radius * Math.cos(theta)).toFixed(2)} ${(100 + radius * Math.sin(theta)).toFixed(2)}`;
    let angle = -Math.PI / 2;
    const slices = data.map((point, index) => {
      const sweep = Math.min(point.value / total, 0.9999) * Math.PI * 2;
      const start = angle; angle += sweep;
      const large = sweep > Math.PI ? 1 : 0;
      const d = inner ? `M${at(outer, start)} A${outer} ${outer} 0 ${large} 1 ${at(outer, angle)} L${at(inner, angle)} A${inner} ${inner} 0 ${large} 0 ${at(inner, start)} Z`
        : `M100 100 L${at(outer, start)} A${outer} ${outer} 0 ${large} 1 ${at(outer, angle)} Z`;
      return <path key={index} d={d} fill={colors.series[index % colors.series.length]} stroke={colors.surface} strokeWidth={2}><title>{`${point.label}: ${point.value}`}</title></path>;
    });
    return <div className='cp-stack' style={{ gap: 12 }}>
      {heading(item.text)}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 24 }}>
        <svg viewBox='0 0 200 200' style={{ width: 176, maxWidth: '100%' }} role='img' aria-label={item.text}>
          {slices}
          {inner > 0 && <><text x='100' y='98' textAnchor='middle' fontSize='22' fontWeight='700' fill={colors.text}>{total}</text><text x='100' y='116' textAnchor='middle' fontSize='11' fill={colors.text} opacity={0.7}>Total</text></>}
        </svg>
        {legend && <ul className='cp-legend'>{data.map((point, index) => <li key={index}><span style={{ background: colors.series[index % colors.series.length] }} />{point.label}<Text variant='secondary'>{point.value}</Text></li>)}</ul>}
      </div>
    </div>;
  }
  if (type === 'horizontal') {
    const most = Math.max(...data.map(point => point.value)) || 1;
    return <div className='cp-stack' style={{ gap: 12 }}>
      {heading(item.text)}
      <div style={{ display: 'grid', gap: 8 }} role='img' aria-label={item.text}>{data.map((point, index) => <div key={index} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 7rem) 1fr auto', alignItems: 'center', gap: 8 }}>
        <Text variant='secondary' style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={point.label}>{point.label}</Text>
        <span style={{ height: 12, borderRadius: 999, background: colors.line }}><span style={{ display: 'block', height: 12, borderRadius: 999, width: `${Math.max(2, point.value / most * 100)}%`, background: colors.brand }} /></span>
        <Text>{option(item, 'values') === true ? point.value : ''}</Text>
      </div>)}</div>
    </div>;
  }
  if (type === 'pareto') data.sort((a, b) => b.value - a.value);
  const width = 400, height = 200, left = 34, right = type === 'pareto' ? 34 : 8, top = 12, bottom = 26;
  const max = Math.max(...data.map(point => point.value)) || 1;
  const plotW = width - left - right, plotH = height - top - bottom;
  const y = (value: number) => top + plotH - value / max * plotH;
  const step = plotW / data.length;
  const fit = Math.max(3, Math.floor(step / 6.2));
  const short = (text: string) => text.length > fit ? `${text.slice(0, Math.max(1, fit - 1)).trimEnd()}…` : text;
  const tick = (value: number) => max < 4 ? String(Number(value.toFixed(2))) : String(Math.round(value));
  const values = option(item, 'values') === true;
  const x = (index: number) => left + step * index + step / 2;
  const points = data.map((point, index) => `${x(index).toFixed(1)},${y(point.value).toFixed(1)}`).join(' ');
  return <div className='cp-stack' style={{ gap: 12 }}>
    {heading(item.text)}
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%' }} role='img' aria-label={item.text}>
      {option(item, 'grid') !== false && [0, 0.25, 0.5, 0.75, 1].map(part => <g key={part}>
        <line x1={left} x2={width - right} y1={y(max * part)} y2={y(max * part)} stroke={colors.line} strokeDasharray='3 3' />
        <text x={left - 6} y={y(max * part) + 4} textAnchor='end' fontSize='10' fill={colors.text} opacity={0.7}>{tick(max * part)}</text>
      </g>)}
      {type === 'bubble' ? data.map((point, index) => <circle key={index} cx={x(index)} cy={y(point.value)} r={6 + Math.sqrt(point.value / max) * Math.min(22, step * 0.45)} fill={colors.series[index % colors.series.length]} fillOpacity={0.75}><title>{`${point.label}: ${point.value}`}</title></circle>)
      : type === 'bar' || type === 'pareto' ? data.map((point, index) => { const barW = Math.min(48, step * 0.6); return <g key={index}>
        <rect x={x(index) - barW / 2} y={y(point.value)} width={barW} height={top + plotH - y(point.value)} rx={4} fill={colors.brand}><title>{`${point.label}: ${point.value}`}</title></rect>
        {values && <text x={x(index)} y={y(point.value) - 4} textAnchor='middle' fontSize='10' fill={colors.text}>{point.value}</text>}
      </g>; }) : <>
        {type === 'area' && <polygon points={`${x(0)},${top + plotH} ${points} ${x(data.length - 1)},${top + plotH}`} fill={colors.brand} opacity={0.15} />}
        <polyline points={points} fill='none' stroke={colors.brand} strokeWidth={2.5} strokeLinejoin='round' strokeLinecap='round' />
        {data.map((point, index) => <g key={index}>
          <circle cx={x(index)} cy={y(point.value)} r={3.5} fill={colors.surface} stroke={colors.brand} strokeWidth={2}><title>{`${point.label}: ${point.value}`}</title></circle>
          {values && <text x={x(index)} y={y(point.value) - 8} textAnchor='middle' fontSize='10' fill={colors.text}>{point.value}</text>}
        </g>)}
      </>}
      {type === 'pareto' && (() => {
        // The running share of the total on a 0–100% scale (right).
        const total = data.reduce((sum, point) => sum + point.value, 0) || 1;
        let running = 0;
        const share = data.map((point, index) => { running += point.value; return [x(index), top + plotH - running / total * plotH] as const; });
        return <g>
          <polyline points={share.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(' ')} fill='none' stroke={colors.text} strokeWidth={2} />
          {share.map(([px, py], index) => <circle key={index} cx={px} cy={py} r={3} fill={colors.text} />)}
          {[0, 50, 100].map(pct => <text key={pct} x={width - right + 6} y={top + plotH - pct / 100 * plotH + 4} fontSize='10' fill={colors.text} opacity={0.7}>{pct}%</text>)}
        </g>;
      })()}
      {data.map((point, index) => <text key={index} x={x(index)} y={height - 8} textAnchor='middle' fontSize='11' fill={colors.text} opacity={0.7}><title>{point.label}</title>{short(point.label)}</text>)}
    </svg>
    {legend && data.length <= 8 && <ul className='cp-legend'>{data.map((point, index) => <li key={index}><span style={{ background: colors.brand }} />{point.label} · {point.value}</li>)}</ul>}
  </div>;
}

export function Gauge({ item }: { item: PreviewNode }) {
  const colors = usePalette();
  const max = Number(option(item, 'max')) > 0 ? Number(option(item, 'max')) : 100;
  const raw = option(item, 'reading');
  const value = typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
  const clamped = value === null ? 0 : Math.max(0, Math.min(max, value));
  const at = (portion: number, radius: number) => { const angle = Math.PI * (1 - portion); return [160 + radius * Math.cos(angle), 148 - radius * Math.sin(angle)] as const; };
  const arc = (start: number, end: number, color: string) => { const [x1, y1] = at(start, 116), [x2, y2] = at(end, 116); return <path d={`M${x1} ${y1} A116 116 0 0 1 ${x2} ${y2}`} fill='none' stroke={color} strokeWidth={18} />; };
  const bands = option(item, 'reverse') === true ? [colors.urgent, colors.warn, colors.success] : [colors.success, colors.warn, colors.urgent];
  const [nx, ny] = at(clamped / max, 78);
  const reading = value === null ? 'No value' : `${value}${item.detail ? ` ${item.detail}` : ''}`;
  return <div className='cp-stack' style={{ gap: 8 }} role={value === null ? 'img' : 'meter'} aria-label={item.text} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value === null ? undefined : clamped} aria-valuetext={reading}>
    {heading(item.text)}
    <svg viewBox='0 0 320 198' style={{ width: '100%', maxHeight: 280, color: colors.text }} aria-hidden='true'>
      {arc(0, 0.6, bands[0])}{arc(0.6, 0.8, bands[1])}{arc(0.8, 1, bands[2])}
      {option(item, 'ticks') !== false && Array.from({ length: 11 }, (_, index) => { const [x1, y1] = at(index / 10, 96), [x2, y2] = at(index / 10, index % 5 === 0 ? 85 : 90); return <path key={index} d={`M${x1} ${y1} L${x2} ${y2}`} stroke='currentColor' strokeWidth={index % 5 === 0 ? 2 : 1} opacity={0.5} />; })}
      {value !== null && <><path d={`M160 148 L${nx} ${ny}`} stroke='currentColor' strokeWidth={4} strokeLinecap='round' /><circle cx={160} cy={148} r={7} fill='currentColor' /></>}
      <text x='35' y='174' textAnchor='middle' fill='currentColor' fontSize='12'>0</text>
      <text x='285' y='174' textAnchor='middle' fill='currentColor' fontSize='12'>{max}</text>
      {option(item, 'showValue') !== false && <text x='160' y='190' textAnchor='middle' fill='currentColor' fontSize='20' fontWeight='700'>{reading}</text>}
    </svg>
  </div>;
}

export function Calendar({ item }: { item: PreviewNode }) {
  const parsed = new Date(`1 ${item.text}`);
  const start = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const [shift, setShift] = useState(0);
  const base = new Date(start.getFullYear(), start.getMonth() + shift, 1);
  const year = base.getFullYear(), month = base.getMonth();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  // Events belong to the month the component names; other months show none.
  const events = new Map(shift ? [] : lines(item.detail).map(entry => { const [day, title] = pair(entry); return [Number(day), title] as const; }).filter(([day]) => day >= 1 && day <= days));
  const title = base.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  return <Card style={{ width: '100%' }}><CardContent>
    <div className='cp-stack' style={{ gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant='h3'>{title}</Text>
        <span style={{ display: 'flex', gap: 4 }}>
          <Button variant='simple' label='Previous month' icon onClick={() => setShift(value => value - 1)}>‹</Button>
          <Button variant='simple' label='Next month' icon onClick={() => setShift(value => value + 1)}>›</Button>
        </span>
      </div>
      <div className='cp-calendar' role='grid' aria-label={title}>
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(day => <Text key={day} variant='secondary'>{day}</Text>)}
        {Array.from({ length: offset }, (_, index) => <span key={`gap${index}`} />)}
        {Array.from({ length: days }, (_, index) => { const day = index + 1; const event = events.get(day); return <span key={day} className={event ? 'cp-day cp-day-event' : 'cp-day'} title={event}>{day}</span>; })}
      </div>
      {events.size > 0 && <ul className='cp-events'>{[...events].sort(([a], [b]) => a - b).map(([day, event]) => <li key={day}><Status variant='info'>{String(day)}</Status><Text>{event}</Text></li>)}</ul>}
    </div>
  </CardContent></Card>;
}

export function Carousel({ item }: { item: PreviewNode }) {
  const slides = lines(item.detail).map(entry => pair(entry));
  const [index, setIndex] = useState(0);
  const count = Math.max(1, slides.length);
  const current = Math.min(index, count - 1);
  const [title, caption] = slides[current] ?? ['Add slides', 'One slide per line: Title | Caption'];
  const go = (next: number) => setIndex((next + count) % count);
  return <div className='cp-stack' style={{ gap: 8 }}>
    {heading(item.text)}
    <Card style={{ width: '100%' }}><CardContent>
      <div className='cp-carousel' aria-roledescription='carousel' aria-label={item.text}>
        {option(item, 'arrows') !== false && <Button variant='simple' label='Previous slide' icon onClick={() => go(current - 1)}>‹</Button>}
        <div className='cp-stack' aria-live='polite' style={{ gap: 4, flex: 1, textAlign: 'center', padding: '28px 0' }}>
          <Text variant='h2'>{title}</Text>
          {caption && <Text variant='secondary'>{caption}</Text>}
        </div>
        {option(item, 'arrows') !== false && <Button variant='simple' label='Next slide' icon onClick={() => go(current + 1)}>›</Button>}
      </div>
      {option(item, 'dots') !== false && <div className='cp-dots'>{slides.map((_, dot) => <button key={dot} type='button' aria-label={`Slide ${dot + 1}`} aria-current={dot === current} className={dot === current ? 'on' : ''} onClick={() => go(dot)} />)}</div>}
    </CardContent></Card>
  </div>;
}

const httpsUrl = (text: string) => { const value = text.trim(); if (value.length <= 500_000 && /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/]+=*$/i.test(value)) return value; try { const url = new URL(value); return url.protocol === 'https:' ? url.href : ''; } catch { return ''; } };

export function Video({ item }: { item: PreviewNode }) {
  const url = httpsUrl(item.detail);
  const file = url && /\.(mp4|webm|ogg)(\?|$)/i.test(url);
  return <Card style={{ width: '100%' }}><CardContent>
    <div className='cp-stack' style={{ gap: 8 }}>
      {file ? <video src={url} controls={option(item, 'controls') !== false} aria-label={item.text} style={{ width: '100%', aspectRatio: '16/9', borderRadius: 8, background: '#000' }} />
        : <div className='cp-media' role='img' aria-label={item.text}><span className='cp-play' aria-hidden='true'>▶</span></div>}
      <Text>{item.text}</Text>
      {!file && <Text variant='secondary'>Add an https link to an .mp4, .webm or .ogg file to play it.</Text>}
    </div>
  </CardContent></Card>;
}

function coordinates(detail: string) {
  const [lat, lon] = detail.split(',').map(part => Number(part.trim()));
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

export function MapView({ item }: { item: PreviewNode }) {
  const colors = usePalette();
  const point = coordinates(item.detail);
  const zoom = Number(option(item, 'zoom')) || 13;
  // Live tiles only when the designer switched them on (the coordinates then go to openstreetmap.org), as on the canvas.
  const live = option(item, 'live') === true && point;
  const span = 360 / 2 ** zoom;
  const src = live ? `https://www.openstreetmap.org/export/embed.html?bbox=${[point.lon - span, point.lat - span / 2, point.lon + span, point.lat + span / 2].map(value => value.toFixed(5)).join(',')}&layer=mapnik&marker=${point.lat},${point.lon}` : '';
  return <Card style={{ width: '100%' }}><CardContent>
    <div className='cp-stack' style={{ gap: 8 }}>
      {src ? <iframe title={item.text} src={src} loading='lazy' style={{ width: '100%', aspectRatio: '16/9', border: 0, borderRadius: 8 }} />
        : <svg viewBox='0 0 400 225' role='img' aria-label={item.text} style={{ width: '100%', borderRadius: 8, background: colors.line }}>
          <path d='M0 150 C80 120 140 190 220 150 S340 90 400 120' fill='none' stroke={colors.brand} strokeOpacity={0.25} strokeWidth={14} />
          <path d='M60 0 L120 225 M0 60 L400 40 M260 0 L300 225 M0 190 L400 170' fill='none' stroke={colors.surface} strokeWidth={8} />
          <path d='M200 112c0 0 14-12 14-24a14 14 0 1 0-28 0c0 12 14 24 14 24z' fill={colors.brand} stroke={colors.surface} strokeWidth={2} />
          <circle cx={200} cy={88} r={5} fill={colors.surface} />
        </svg>}
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><Text>{item.text}</Text><Text variant='secondary'>{point ? `${point.lat.toFixed(4)}, ${point.lon.toFixed(4)}` : 'Set "lat, lon"'}</Text></div>
    </div>
  </CardContent></Card>;
}

/** Two Cosmos sliders (lowest and highest), the way a Constellation form asks for a range. */
export function Range({ item }: { item: PreviewNode }) {
  const scale = scaleOf(item);
  const [low, setLow] = useState(withinScale(Math.min(item.value, Number(option(item, 'high') ?? 75)), scale));
  const [high, setHigh] = useState(withinScale(Math.max(item.value, Number(option(item, 'high') ?? 75)), scale));
  return <div className='cp-stack' style={{ gap: 8 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><Text variant='h3'>{item.text}{item.required && <span aria-hidden='true' className='cp-required'> *</span>}</Text><Text variant='secondary'>{low} – {high}</Text></div>
    <Slider label={`${item.text}: lowest`} min={scale.min} max={scale.max} step={scale.step} value={low} showProgress onChange={(next: number) => setLow(Math.min(next, high))} />
    <Slider label={`${item.text}: highest`} min={scale.min} max={scale.max} step={scale.step} value={high} showProgress onChange={(next: number) => setHigh(Math.max(next, low))} />
  </div>;
}

export function Pulse({ item }: { item: PreviewNode }) {
  const [draft, setDraft] = useState('');
  const [posted, setPosted] = useState<string[]>([]);
  const messages = [...posted.map(message => ['You', message, 'Just now']), ...lines(item.detail).map(entry => entry.split('|').map(part => part.trim()))];
  return <div className='cp-stack' style={{ gap: 12 }}>
    {heading(item.text)}
    {option(item, 'composer') !== false && <div className='cp-composer'>
      <Avatar name='You' />
      <TextArea label='Message' labelHidden placeholder='Start a conversation… use @ to mention' value={draft} onChange={event => setDraft(event.target.value)} />
      <Button variant='primary' disabled={!draft.trim()} onClick={() => { setPosted(list => [draft.trim(), ...list]); setDraft(''); }}>Post</Button>
    </div>}
    <ul className='cp-feed'>{messages.map(([author = '', message = '', time = ''], index) => <li key={index}>
      <Avatar name={author || '?'} />
      <div className='cp-stack' style={{ gap: 4 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}><Text variant='h4'>{author}</Text><Text variant='secondary'>{time}</Text></div>
        <Text>{message}</Text>
        {option(item, 'likes') !== false && <div style={{ display: 'flex', gap: 4 }}><Button variant='text'>Like</Button><Button variant='text'>Reply</Button></div>}
      </div>
    </li>)}</ul>
  </div>;
}

/** Related cases: "Case ID | Name | Status" per line, with Pega's status colours and the relate box. */
export function RelatedCases({ item, statusVariant }: { item: PreviewNode; statusVariant: (value: string) => 'success' | 'warn' | 'urgent' | 'pending' | 'info' }) {
  const rows = lines(item.detail).map(entry => entry.split('|').map(part => part.trim()));
  return <div className='cp-stack' style={{ gap: 12 }}>
    {heading(item.text)}
    <ul className='cp-feed'>{rows.map(([id = '', name = '', status = ''], index) => <li key={index} style={{ alignItems: 'center' }}>
      <div className='cp-stack' style={{ gap: 2, flex: 1 }}><Button variant='link'>{name || id}</Button><Text variant='secondary'>{id}</Text></div>
      {option(item, 'status') !== false && status && <Status variant={statusVariant(status)}>{status}</Status>}
    </li>)}</ul>
    {option(item, 'add') !== false && <div className='cp-composer'><TextArea label='Case ID' labelHidden placeholder='Relate a case by its ID…' rows={1} /><Button variant='secondary'>Relate</Button></div>}
  </div>;
}

/** The app menu: "Label | target" per line; create targets are the primary action, the current page is marked. */
export function AppMenu({ item }: { item: PreviewNode }) {
  const side = option(item, 'layout') !== 'top';
  const active = Number(item.value) || 0;
  const entries = lines(item.detail).map(entry => { const [label, target] = pair(entry); return { label, create: (target || label).toLowerCase().startsWith('create') }; });
  return <nav aria-label={item.text || 'Menu'} className={side ? 'cp-menu cp-menu-side' : 'cp-menu cp-menu-top'}>
    {item.text && <Text variant='h3'>{item.text}</Text>}
    <ul>{entries.map((entry, index) => <li key={index}>
      <Button variant={entry.create ? 'primary' : index + 1 === active ? 'secondary' : 'simple'} aria-current={!entry.create && index + 1 === active ? 'page' : undefined}>{entry.label}</Button>
    </li>)}
      {option(item, 'signout') !== false && <li className='cp-menu-end'><Button variant='simple'>Sign out</Button></li>}
    </ul>
  </nav>;
}
