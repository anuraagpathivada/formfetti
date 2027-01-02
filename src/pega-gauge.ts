import type { Design, TemplateOptions } from './studio.ts';
import { STATIC_RENDER_TSX, staticMarkupFile } from './pega-static.ts';
import { flatten, propertyName } from './studio.ts';
import { GAUGE_TS } from './runtime/studio-case-source.ts';
import { BINDING, literal, nodeHash, property, styles } from './pega-components.ts';
import type { EmbeddedField } from './pega-fields.ts';

export function exportEmbeddedGauges(design: Design, colors: Record<string, string>, _options: TemplateOptions): EmbeddedField[] {
  return flatten(design.root).filter(node => node.kind === 'gauge').map(node => {
    const suffix = nodeHash(node.id), componentName = `EmbeddedGauge${suffix}`, sourceFile = `${componentName}.tsx`;
    const label = node.text || node.name;
    const path = propertyName(node);
    const definitions: [string, string, string, string | number | boolean][] = [
      ['value', 'numeric property', BINDING, `@P .${path}`],
      ['label', 'title', 'TEXT', label], ['unit', 'unit', 'TEXT', node.detail],
      ['max', 'scale maximum', 'NUMBER', Number(node.options.max ?? 100)],
      ['reverse', 'higher is better', 'BOOLEAN', node.options.reverse === true],
      ['ticks', 'show scale ticks', 'BOOLEAN', node.options.ticks !== false],
      ['showValue', 'show numeric reading', 'BOOLEAN', node.options.showValue !== false],
    ];
    const propNames = Object.fromEntries(definitions.map(([name]) => [name, `gauge${suffix}${name[0].toUpperCase()}${name.slice(1)}`]));
    const defaults = Object.fromEntries(definitions.map(([name, , , value]) => [propNames[name], value]));
    return {
      nodeId: node.id, componentName, sourceFile, propNames, defaults,
      properties: definitions.map(([name, caption, format, value]) => property(propNames[name], `${label} — ${caption}`, format, value)), label,
      files: {
        // The dial's own source file (not Function.toString, which a production build minifies): Pega's publish lints it.
        'gauge-renderer.ts': GAUGE_TS,
        [`${componentName}Styles.ts`]: styles(node, colors, design),
        // The dial is drawn as React elements from its SVG (no raw HTML: Pega's component rules, strict CSP).
        'static-render.tsx': STATIC_RENDER_TSX,
        'static-markup.ts': staticMarkupFile({}),
        [sourceFile]: `import StyledWrapper from './${componentName}Styles';
import { gaugeMarkup } from './gauge-renderer';
import { markupElements } from './static-render';

interface Props {
  value?: string | number | boolean | null;
  label?: string; unit?: string; max?: number | string;
  reverse?: boolean | string; ticks?: boolean | string; showValue?: boolean | string;
}
const enabled = (value: boolean | string | undefined) => value === true || value === 'true';
const same = (text: string): string => text;
export default function ${componentName}({
  value, label = ${literal(label)}, unit = ${literal(node.detail)}, max = ${Number(node.options.max ?? 100)},
  reverse = ${node.options.reverse === true}, ticks = ${node.options.ticks !== false}, showValue = ${node.options.showValue !== false}
}: Props) {
  const maximum = Number(max);
  if (!Number.isFinite(maximum) || maximum <= 0) return <StyledWrapper><p role='alert'>Gauge scale maximum must be greater than zero.</p></StyledWrapper>;
  const numeric = typeof value === 'number' && Number.isFinite(value) || typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value));
  return <StyledWrapper>
    <div>{markupElements(gaugeMarkup({ label, unit, value, max: maximum, reverse: enabled(reverse), ticks: enabled(ticks), showValue: enabled(showValue) }), same, true)}</div>
    {!numeric && <p className='studio-help' role='status'>Select a numeric property in the template settings. Empty values show no needle.</p>}
  </StyledWrapper>;
}
`,
      },
    };
  });
}
