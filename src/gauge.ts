export interface GaugeConfig {
  label: string;
  unit: string;
  value: unknown;
  max: number;
  reverse: boolean;
  ticks: boolean;
  showValue: boolean;
}

/** The reading as a number, or null when there is none (empty, not a number). */
function readingOf(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  return typeof value === 'string' && value.trim() && Number.isFinite(Number(value)) ? Number(value) : null;
}

/** Self-contained so published components use exactly the same dial as the canvas (published templates ship this file
 * as gauge-renderer.ts, the exported app as gauge.ts). */
export function gaugeMarkup(config: GaugeConfig): string {
  const escape = (value: string) => value.replace(/[&<>"'{}]/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '{': '&#123;', '}': '&#125;',
  })[char]!);
  const max = Number.isFinite(config.max) && config.max > 0 ? config.max : 100;
  const value = readingOf(config.value);
  const clamped = value === null ? 0 : Math.max(0, Math.min(max, value));
  const fraction = clamped / max;
  const at = (portion: number, radius: number) => {
    const angle = Math.PI * (1 - portion);
    return [160 + radius * Math.cos(angle), 148 - radius * Math.sin(angle)].map(n => Number(n.toFixed(3)));
  };
  const arc = (start: number, end: number, colour: string) => {
    const [x1, y1] = at(start, 116), [x2, y2] = at(end, 116);
    return `<path d="M${x1} ${y1} A116 116 0 0 1 ${x2} ${y2}" fill="none" stroke="${colour}" stroke-width="18" />`;
  };
  const colours = config.reverse ? ['#dc2626', '#d97706', '#16a34a'] : ['#16a34a', '#d97706', '#dc2626'];
  const ticks = config.ticks ? Array.from({ length: 11 }, (_, i) => {
    const [x1, y1] = at(i / 10, 96), [x2, y2] = at(i / 10, i % 5 === 0 ? 85 : 90);
    return `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="currentColor" stroke-width="${i % 5 === 0 ? 2 : 1}" opacity="0.5" />`;
  }).join('') : '';
  const [nx, ny] = at(fraction, 78);
  const reading = value === null ? 'No value' : `${value}${config.unit ? ` ${config.unit}` : ''}`;
  const accessible = value === null ? 'role="img"' : `role="meter" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${clamped}" aria-valuetext="${escape(reading)}"`;
  return `<div class="studio-gauge" ${accessible} aria-label="${escape(config.label)}" style="width:100%;min-width:0;color:inherit">
<p style="margin:0 0 8px;font-size:var(--text-sm,14px);font-weight:500">${escape(config.label)}</p>
<svg viewBox="0 0 320 198" width="100%" aria-hidden="true" style="display:block;max-height:280px">
${arc(0, 0.6, colours[0])}${arc(0.6, 0.8, colours[1])}${arc(0.8, 1, colours[2])}${ticks}
${value === null ? '' : `<path d="M160 148 L${nx} ${ny}" stroke="currentColor" stroke-width="4" stroke-linecap="round" data-gauge-needle="true" /><circle cx="160" cy="148" r="7" fill="currentColor" />`}
<text x="35" y="174" text-anchor="middle" fill="currentColor" font-size="12">0</text>
<text x="285" y="174" text-anchor="middle" fill="currentColor" font-size="12">${max}</text>
${config.showValue ? `<text x="160" y="190" text-anchor="middle" fill="currentColor" font-size="20" font-weight="700">${escape(reading)}</text>` : ''}
</svg></div>`;
}
