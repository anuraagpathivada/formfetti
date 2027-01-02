// The chart part's markup ("Label, value" per line), self-contained so every place draws the same chart: the canvas and
// the exported app through rich.ts, and templates published into Pega, which ship this file as chart-renderer.ts and
// draw a chart whose values come from the case at run time (Pega's publish lint checks it as it is).
// A line's value may be a case property, "Parts, {.RepairEstimate.PartsCost}": it reads the case wherever the design is
// drawn ({.Property} text, src/record-source.ts fillScoped, StudioCase.tsx filledMarkup, the template's t). A value that
// is still a placeholder (no case value) or is not a number draws as 0.

/** What a chart reads of its part. */
export interface ChartSpec { text: string; detail: string; options: Record<string, unknown> }

/** The part's own surface settings (onSurface). */
export interface SurfaceSpec { background?: unknown; gradient?: unknown; color?: unknown }

const lines = (text: string) => text.split('\n').map(item => item.trim()).filter(Boolean);
/** A line's label and the rest after its first comma (the rest stays together: "1,250" is one value). */
const labelAndValue = (entry: string): [string, string] => { const [a = '', ...rest] = entry.split(','); return [a.trim(), rest.join(',').trim()]; };
/** A value that is a case property: "{.Prop}" or "{@P .Prop}" (the case's, also inside a record layout). */
const CASE_VALUE = /^\{(?:@P\s+)?\.([A-Za-z_][\w.]*)\}$/;

/** The case properties a chart's lines take their values from. */
export const chartCaseProperties = (detail: string): string[] => lines(detail).map(entry => CASE_VALUE.exec(labelAndValue(entry)[1])?.[1] ?? '').filter(Boolean);

/** A point's number: digits, sign and decimal point of the value ("£1,250.50" → 1250.5), never below 0. A placeholder no
 * case value replaced, or a value without a number, is 0. */
export function chartValue(raw: string): number {
  // Only a plain amount counts (review 2026-12-21): an optional currency sign, digits with comma thousands, an optional
  // decimal part ("£1,250.50", "1850", "-200" → 0). Dates, words, "1.850,00", "1e3" or huge numbers are not amounts: 0.
  const amount = String(raw ?? '').trim().replace(/^[£$€¥₹]\s*/, '').replace(/\s*[£$€¥₹]$/, '');
  if (!/^-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(amount)) return 0;
  const value = Number(amount.replace(/,/g, ''));
  return Number.isFinite(value) && value > 0 && value < 1e15 ? value : 0;
}
/** A number as a chart shows it: at most two decimals (0.1 + 0.2 is 0.3), grouped like the stat tile ("21,000"; unslop
 * pass 2026-12-24: "21000" sat beside "48,200" on one dashboard). A fixed 'en' format, as data-source.ts formatNumber:
 * a chart drawn at publish or export time must not take the designer's locale ("1.200" read as 1.2 elsewhere). */
const chartFormat = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
export const chartNumber = (value: number): string => chartFormat.format(Math.round(value * 100) / 100);

export const chartData = (detail: string) => lines(detail).map(entry => { const [label, raw] = labelAndValue(entry); return { label, value: chartValue(raw) }; });

/** The lines with each case-property value read through `read` (a published template's t: the open case's value, ''
 * when there is none). Labels stay as they are (the template's text pass fills their {.Property}). */
export function chartWithCaseValues(detail: string, read: (placeholder: string) => string): string {
  return detail.split('\n').map(entry => {
    const [label, raw] = labelAndValue(entry);
    if (!CASE_VALUE.test(raw)) return entry;
    let value = '';
    try { value = String(read(raw) ?? ''); } catch { value = ''; }
    return `${label}, ${value.replace(/[\r\n]/g, ' ')}`;
  }).join('\n');
}

const escapeText = (text: string) => text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);

const palette = ['fill-primary', 'fill-primary/70', 'fill-primary/45', 'fill-primary/25', 'fill-muted-foreground/40', 'fill-muted-foreground/20'];
const swatch = ['bg-primary', 'bg-primary/70', 'bg-primary/45', 'bg-primary/25', 'bg-muted-foreground/40', 'bg-muted-foreground/20'];

type Point = { label: string; value: number };
/** Pie and donut: a slice per point; a donut shows the total (the sum of the points) in its middle. */
function roundChart(item: ChartSpec, e: (text: string) => string, data: Point[], type: string, title: string): string {
  const total = data.reduce((sum, point) => sum + point.value, 0) || 1;
  const outer = 80, inner = type === 'donut' ? 48 : 0, cx = 100, cy = 100;
  let angle = -Math.PI / 2;
  const at = (radius: number, theta: number) => `${(cx + radius * Math.cos(theta)).toFixed(2)} ${(cy + radius * Math.sin(theta)).toFixed(2)}`;
  const slices = data.map((point, index) => {
    const sweep = Math.min(point.value / total, 0.9999) * Math.PI * 2;
    const start = angle, end = angle + sweep;
    angle = end;
    const large = sweep > Math.PI ? 1 : 0;
    const path = inner ? `M${at(outer, start)} A${outer} ${outer} 0 ${large} 1 ${at(outer, end)} L${at(inner, end)} A${inner} ${inner} 0 ${large} 0 ${at(inner, start)} Z`
      : `M${cx} ${cy} L${at(outer, start)} A${outer} ${outer} 0 ${large} 1 ${at(outer, end)} Z`;
    const mid = (start + end) / 2;
    const label = item.options.values && point.value ? `<text x="${(cx + (inner ? 64 : 52) * Math.cos(mid)).toFixed(1)}" y="${(cy + (inner ? 64 : 52) * Math.sin(mid) + 4).toFixed(1)}" text-anchor="middle" font-size="11" class="fill-background">${Math.round(point.value / total * 100)}%</text>` : '';
    return `<path d="${path}" class="${palette[index % palette.length]} stroke-background" stroke-width="2"><title>${e(point.label)}: ${chartNumber(point.value)}</title></path>${label}`;
  }).join('');
  const centre = inner ? `<text x="100" y="98" text-anchor="middle" font-size="22" font-weight="600" class="fill-foreground">${total === 1 && data.every(point => !point.value) ? 0 : chartNumber(total)}</text><text x="100" y="116" text-anchor="middle" font-size="11" class="fill-muted-foreground">Total</text>` : '';
  return `<div class="grid gap-3">${title}<div class="flex flex-wrap items-center gap-6"><svg viewBox="0 0 200 200" class="w-44 max-w-full" role="img" aria-label="${e(item.text)}">${slices}${centre}</svg>${item.options.legend ? `<ul class="m-0 list-none p-0 grid gap-1.5 text-sm">${data.map((point, index) => `<li class="flex items-center gap-2"><span class="size-3 rounded-sm ${swatch[index % swatch.length]}"></span><span>${e(point.label)}</span><span class="text-muted-foreground">${chartNumber(point.value)}</span></li>`).join('')}</ul>` : ''}</div></div>`;
}

/** Bars across: one labelled row per point, longest first is up to the data (Pega's "Bar chart"). */
function barsAcross(item: ChartSpec, e: (text: string) => string, data: Point[], title: string): string {
  const top = Math.max(...data.map(point => point.value)) || 1;
  return `<div class="grid gap-3">${title}<div class="grid gap-2" role="img" aria-label="${e(item.text)}">${data.map(point => `<div class="grid items-center gap-2" style="grid-template-columns:minmax(0,9rem) 1fr auto"><span class="text-xs leading-tight text-muted-foreground wrap-break-word" title="${e(point.label)}">${e(point.label)}</span><span class="h-3 rounded-full bg-muted"><span class="block h-3 rounded-full bg-primary" style="width:${Math.max(2, point.value / top * 100).toFixed(1)}%"></span></span>${item.options.values ? `<span class="text-xs font-medium">${chartNumber(point.value)}</span>` : '<span></span>'}</div>`).join('')}</div></div>`;
}

/** Bar, line, area, bubble and pareto charts on an axis. */
function axisChart(item: ChartSpec, e: (text: string) => string, data: Point[], type: string, title: string, legend: string): string {
  // Pareto: largest first, with the running share of the total as a line on a 0–100% scale.
  if (type === 'pareto') data.sort((a, b) => b.value - a.value);
  const max = Math.max(...data.map(point => point.value)) || 1;
  // The left margin fits the longest scale label (10-unit digits ~6 wide): "12000" was cut at the edge with a fixed 34.
  const width = 400, height = 200, left = Math.max(34, 10 + 6 * chartNumber(Math.round(max)).length), right = type === 'pareto' ? 34 : 8, top = 12, bottom = 26;
  const plotW = width - left - right, plotH = height - top - bottom;
  const y = (value: number) => top + plotH - value / max * plotH;
  // Small scales keep decimals: rounding a 0–1 axis gave the labels 0, 0, 1, 1, 1.
  const tickLabel = (value: number, scale: number) => chartNumber(scale < 4 ? Number(value.toFixed(2)) : Math.round(value));
  const grid = item.options.grid ? [0, 0.25, 0.5, 0.75, 1].map(step => `<line x1="${left}" x2="${width - right}" y1="${y(max * step).toFixed(1)}" y2="${y(max * step).toFixed(1)}" class="stroke-border" stroke-dasharray="3 3"/><text x="${left - 6}" y="${(y(max * step) + 4).toFixed(1)}" text-anchor="end" font-size="10" class="fill-muted-foreground">${tickLabel(max * step, max)}</text>`).join('') : '';
  const step = plotW / data.length;
  // Axis labels are shortened to their slot (full text in a tooltip) so long names never overlap.
  const fit = Math.max(3, Math.floor(step / 6.2));
  const short = (text: string) => text.length > fit ? `${text.slice(0, Math.max(1, fit - 1)).trimEnd()}…` : text;
  const labels = data.map((point, index) => `<text x="${(left + step * index + step / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="11" class="fill-muted-foreground"><title>${e(point.label)}</title>${e(short(point.label))}</text>`).join('');
  let marks: string;
  if (type === 'bubble') {
    // Bubbles: height and size both follow the value (one series, Pega's "Bubble chart" look).
    marks = data.map((point, index) => {
      const r = 6 + Math.sqrt(point.value / max) * Math.min(22, step * 0.45);
      return `<circle cx="${(left + step * index + step / 2).toFixed(1)}" cy="${y(point.value).toFixed(1)}" r="${r.toFixed(1)}" class="${palette[index % palette.length]}" fill-opacity="0.75"><title>${e(point.label)}: ${chartNumber(point.value)}</title></circle>${item.options.values ? `<text x="${(left + step * index + step / 2).toFixed(1)}" y="${(y(point.value) + 4).toFixed(1)}" text-anchor="middle" font-size="10" class="fill-foreground">${chartNumber(point.value)}</text>` : ''}`;
    }).join('');
  } else if (type === 'bar' || type === 'pareto') {
    const barW = Math.min(48, step * 0.6);
    marks = data.map((point, index) => {
      const x = left + step * index + (step - barW) / 2;
      const valueLabel = item.options.values ? `<text x="${(x + barW / 2).toFixed(1)}" y="${(y(point.value) - 4).toFixed(1)}" text-anchor="middle" font-size="10" class="fill-foreground">${chartNumber(point.value)}</text>` : '';
      return `<rect x="${x.toFixed(1)}" y="${y(point.value).toFixed(1)}" width="${barW.toFixed(1)}" height="${(top + plotH - y(point.value)).toFixed(1)}" rx="4" class="fill-primary"><title>${e(point.label)}: ${chartNumber(point.value)}</title></rect>${valueLabel}`;
    }).join('');
  } else {
    const points = data.map((point, index) => `${(left + step * index + step / 2).toFixed(1)},${y(point.value).toFixed(1)}`);
    const area = type === 'area' ? `<polygon points="${left + step / 2},${top + plotH} ${points.join(' ')} ${(left + step * (data.length - 1) + step / 2).toFixed(1)},${top + plotH}" class="fill-primary/15"/>` : '';
    marks = `${area}<polyline points="${points.join(' ')}" fill="none" class="stroke-primary" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${data.map((point, index) => `<circle cx="${(left + step * index + step / 2).toFixed(1)}" cy="${y(point.value).toFixed(1)}" r="3.5" class="fill-background stroke-primary" stroke-width="2"><title>${e(point.label)}: ${chartNumber(point.value)}</title></circle>${item.options.values ? `<text x="${(left + step * index + step / 2).toFixed(1)}" y="${(y(point.value) - 8).toFixed(1)}" text-anchor="middle" font-size="10" class="fill-foreground">${chartNumber(point.value)}</text>` : ''}`).join('')}`;
  }
  if (type === 'pareto') {
    // The running share of the total (0–100% on the right-hand scale).
    const total = data.reduce((sum, point) => sum + point.value, 0) || 1;
    let running = 0;
    const share = data.map((point, index) => { running += point.value; return { x: left + step * index + step / 2, y: top + plotH - running / total * plotH, pct: Math.round(running / total * 100) }; });
    marks += `<polyline points="${share.map(point => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')}" fill="none" class="stroke-foreground" stroke-width="2" stroke-linejoin="round"/>${share.map(point => `<circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="3" class="fill-foreground"><title>${point.pct}% of the total</title></circle>`).join('')}${[0, 50, 100].map(pct => `<text x="${width - right + 6}" y="${(top + plotH - pct / 100 * plotH + 4).toFixed(1)}" font-size="10" class="fill-muted-foreground">${pct}%</text>`).join('')}`;
  }
  // At most 20rem tall and 36rem wide: the drawing scales its text with its width, so a chart across a whole page grew
  // 20-pixel axis labels louder than the bars (seen 2026-12-22, unslop pass 2026-12-24). Phones keep today's size.
  return `<div class="grid gap-3">${title}<svg viewBox="0 0 ${width} ${height}" class="w-full max-w-xl max-h-80" role="img" aria-label="${e(item.text)}">${grid}${marks}${labels}</svg>${legend}</div>`;
}

export function chart(item: ChartSpec, e: (text: string) => string = escapeText): string {
  const data = chartData(item.detail);
  const type = String(item.options.type);
  const title = `<p class="text-sm font-medium">${e(item.text)}</p>`;
  if (!data.length) return `<div class="grid gap-2">${title}<p class="text-sm text-muted-foreground">Add one "Label, value" per line.</p></div>`;
  // Bar/line legends repeat the axis; with many points they only add noise.
  // One series has one colour, so the line under the axis gives the values and no colour key (pies draw their own).
  const legend = item.options.legend && data.length <= 8 ? `<ul class="m-0 list-none p-0 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">${data.map(point => `<li>${e(point.label)} ${chartNumber(point.value)}</li>`).join('')}</ul>` : '';
  if (type === 'pie' || type === 'donut') return roundChart(item, e, data, type, title);
  if (type === 'horizontal') return barsAcross(item, e, data, title);
  return axisChart(item, e, data, type, title, legend);
}

/** A part drawn on its own surface (a background, gradient or text colour) keeps its words readable there: the same
 * class changes for every rich part (rich.ts richMarkup) and a chart drawn at run time. */
export function onSurface(item: SurfaceSpec, html: string): string {
  let out = html;
  if (item.background || item.gradient) out = out.replace(/^(<[a-z]+ class="[^"]*?)\bbg-card\b/, '$1bg-transparent').replace(/^(<[a-z]+ class="[^"]*?)\bborder\b(?!-)/, '$1border-transparent');
  if (item.color) out = out.replace(/\btext-muted-foreground\b/g, 'opacity-80').replace(/\btext-(card-)?foreground\b/g, '')
    // Status chips become translucent white so they stay readable on a custom (often dark or gradient) surface.
    .replace(/\btext-(success|destructive|warning)\b/g, '').replace(/\bbg-(success|destructive|warning)\/10\b|\bbg-muted\b/g, 'bg-white/20');
  return out;
}

/** Marks the chart inside a published template's static part (studio-export.ts snapshot): drawn again at run time. */
export const LIVE_CHART_START = '<!--studio-chart-->';
export const LIVE_CHART_END = '<!--/studio-chart-->';

/** A published template's chart whose values are case properties: the static part's markup with the marked chart drawn
 * again from the case (`read`: the template's text filler, "{.Prop}" → the case's value, '' when it has none). Markup
 * without the marks is returned as it is. */
export function liveChartHtml(html: string, spec: ChartSpec & SurfaceSpec, read: (text: string) => string): string {
  const start = html.indexOf(LIVE_CHART_START);
  const end = html.indexOf(LIVE_CHART_END, start);
  if (start < 0 || end < 0) return html;
  const drawn = onSurface(spec, chart({ ...spec, detail: chartWithCaseValues(spec.detail, read) }));
  return `${html.slice(0, start)}${drawn}${html.slice(end + LIVE_CHART_END.length)}`;
}
