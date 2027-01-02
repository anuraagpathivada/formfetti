import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { auditReadability, backgroundOf, blend, contrast, describe, parseColor } from './readability-audit.ts';
import type { AuditElement, AuditStyle } from './readability-audit.ts';
import { PEGA_SURFACES, surfaceFindings } from './pega-surfaces.ts';
import { checkDesign } from './guidelines.ts';
import { createDesign } from './studio.ts';

// A stand-in for the DOM: elements with a style each, children, optional shadow root.
type Fake = AuditElement & { style: Partial<AuditStyle> };
const base: AuditStyle = { color: 'rgb(0, 0, 0)', backgroundColor: 'rgba(0, 0, 0, 0)', fontSize: '16px', fontWeight: '400', visibility: 'visible', display: 'block', opacity: '1', borderBottomWidth: '0px', borderBottomColor: 'rgb(0, 0, 0)' };
function el(tagName: string, style: Partial<AuditStyle>, kids: Fake[] = [], extra: Partial<AuditElement> & { text?: string; shadow?: Fake[] } = {}): Fake {
  const node: Fake = {
    tagName, style, parentElement: null, children: kids,
    childNodes: extra.text ? [{ nodeType: 3, textContent: extra.text }] : [],
    getBoundingClientRect: () => ({ width: 200, height: 32, top: 100 }),
    getAttribute: (name: string) => (name === 'aria-label' ? (extra as { label?: string }).label ?? null : null),
    ...extra,
  };
  kids.forEach(kid => { kid.parentElement = node; });
  if (extra.shadow) {
    node.shadowRoot = { children: extra.shadow };
    extra.shadow.forEach(kid => { kid.parentElement = null; kid.getRootNode = () => ({ host: node }); });
  }
  return node;
}
const styleOf = (element: AuditElement) => ({ ...base, ...(element as Fake).style });

test('colours parse in the forms browsers report, and the WCAG maths matches known ratios', () => {
  assert.deepEqual(parseColor('rgb(24, 24, 27)'), { r: 24, g: 24, b: 27, a: 1 });
  assert.deepEqual(parseColor('rgba(0, 0, 0, 0.5)'), { r: 0, g: 0, b: 0, a: 0.5 });
  assert.deepEqual(parseColor('rgb(23 26 39 / 50%)'), { r: 23, g: 26, b: 39, a: 0.5 });
  assert.deepEqual(parseColor('#333'), { r: 51, g: 51, b: 51, a: 1 });
  assert.equal(parseColor('var(--x)'), null);
  assert.equal(Math.round(contrast(parseColor('#000')!, parseColor('#fff')!) * 10) / 10, 21);
  // Half-transparent black over white is mid grey.
  assert.deepEqual(blend({ r: 0, g: 0, b: 0, a: 0.5 }, { r: 255, g: 255, b: 255, a: 1 }), { r: 127.5, g: 127.5, b: 127.5, a: 1 });
});

test('the live dark-mode findings of 2026-12-07: a dark value on the dark page and fields without an edge', () => {
  // Pega's dark page (Aries 2023 Dark card #333333) with a template inside a shadow root drawing the Recipe title value
  // in rgb(24, 24, 27) and four fields with no border and no fill of their own.
  const value = el('INPUT', { color: 'rgb(24, 24, 27)' }, [], { type: 'text', value: 'QA reload switch', label: 'Recipe title' } as never);
  const fields = ['Cooking notes', 'Main ingredient', 'Difficulty'].map(label => el('INPUT', { color: 'rgb(250, 250, 250)' }, [], { type: 'text', value: '', label } as never));
  const host = el('DIV', {}, [], { shadow: [el('DIV', {}, [value, ...fields])] });
  const page = el('BODY', { backgroundColor: 'rgb(51, 51, 51)', color: 'rgb(255, 255, 255)' }, [el('H2', { color: 'rgb(255, 255, 255)' }, [], { text: 'Recipe Capture' }), host]);
  const report = auditReadability(page, styleOf);
  assert.equal(report.mode, 'dark');
  const text = report.items.find(item => item.kind === 'text');
  assert.ok(text && text.text === 'QA reload switch' && text.ratio < 1.5 && text.required === 4.5 && text.inTemplate, 'the dark value is reported as drawn by the template');
  const edges = report.items.filter(item => item.kind === 'field');
  assert.equal(edges.length, 4, 'every field without border or own fill');
  assert.ok(edges.every(item => item.ratio === 1 && item.required === 3));
  assert.ok(!report.items.some(item => item.text === 'Recipe Capture'), "Pega's white heading on its dark page reads");
  const lines = describe(report);
  assert.match(lines[0], /Checked in dark mode.*check again/);
  assert.match(lines.join('\n'), /Input boxes you cannot see: .*"Cooking notes"/);
  assert.match(lines.join('\n'), /Fix: publish the template with "Follow the app's Pega theme"|Fix in the design: Look/);
  assert.ok(lines.length <= 5, 'grouped by cause, not one line per field');
});

test('a field with a visible border passes, large text needs 3:1, hidden and checkbox fields are left out', () => {
  const bordered = el('INPUT', { color: 'rgb(255, 255, 255)', borderBottomWidth: '1px', borderBottomColor: 'rgb(147, 147, 147)' }, [], { type: 'text', value: 'x', label: 'Bordered' } as never);
  const checkbox = el('INPUT', {}, [], { type: 'checkbox', label: 'Tick' } as never);
  const hidden = el('P', { color: 'rgb(40, 40, 40)', display: 'none' }, [], { text: 'Hidden' });
  const large = el('H1', { color: 'rgb(150, 150, 150)', fontSize: '24px' }, [], { text: 'Big grey' });
  const report = auditReadability(el('BODY', { backgroundColor: 'rgb(51, 51, 51)' }, [bordered, checkbox, hidden, large]), styleOf);
  assert.deepEqual(report.items, [], `nothing to report, got ${JSON.stringify(report.items)}`);
  assert.equal(report.checked.fields, 1);
});

test('backgrounds composite through ancestors and cross the shadow host', () => {
  const inner = el('SPAN', {}, [], { text: 'x' });
  const host = el('DIV', { backgroundColor: 'rgba(255, 255, 255, 0.5)' }, [], { shadow: [inner] });
  el('BODY', { backgroundColor: 'rgb(0, 0, 0)' }, [host]);
  const seen = backgroundOf(inner, styleOf);
  assert.deepEqual([Math.round(seen.r), seen.a], [128, 1]);
});

test('the runner ships the same audit file', () => {
  assert.equal(readFileSync(new URL('../pega-runner/src/studio/readability-audit.ts', import.meta.url), 'utf8'), readFileSync(new URL('./readability-audit.ts', import.meta.url), 'utf8'));
});

test("Pega's surfaces are the documented Cosmos values; a light design is checked against the dark mode only", () => {
  assert.deepEqual(PEGA_SURFACES.map(surface => [surface.mode, surface.page, surface.card, surface.text]), [['light', '#e9eef3', '#ffffff', '#000000'], ['dark', '#222222', '#333333', '#ffffff']]);
  const light = { background: '#ffffff', foreground: '#18181b', card: '#ffffff', border: '#e4e4e7', input: '#e4e4e7' };
  const findings = surfaceFindings(light, { pegaFields: true });
  // A light border (#e4e4e7) still stands out on Pega's dark card; the live 1:1 fields had no border at all, which only
  // the live audit sees.
  assert.deepEqual(findings.map(finding => `${finding.kind}:${finding.mode}`), ['text:dark', 'pega-fields:dark']);
  const darkEdges = surfaceFindings({ ...light, border: '#3f3f46', input: '#3f3f46' });
  assert.ok(darkEdges.some(finding => finding.kind === 'field' && finding.need === 3), 'a dark border disappears on the dark card');
  const text = findings.find(finding => finding.kind === 'text')!;
  assert.ok(text.ratio < 1.5, `the live 1.4:1 (got ${text.ratio})`);
  // A design whose colours read on both of Pega's dark surfaces raises nothing for them.
  assert.deepEqual(surfaceFindings({ background: '#ffffff', foreground: '#a1a1aa', card: '#ffffff', border: '#a1a1aa', input: '#a1a1aa' }).filter(f => f.kind !== 'pega-fields').map(f => f.kind), []);
});

test("Checks warn about Pega's other mode only for a template that keeps the design's own colours", () => {
  const design = createDesign('application');
  const rules = (options: Parameters<typeof checkDesign>[1]) => checkDesign(design, options).filter(issue => issue.rule === 'pega-dark-mode');
  assert.deepEqual(rules({}), [], 'never published: the dialog starts with the theme look');
  assert.deepEqual(rules({ look: 'theme' }), []);
  const own = rules({ look: 'design' });
  assert.ok(own.length >= 1 && own.every(issue => issue.severity === 'warning'));
  assert.match(own[0].message, /dark mode \(Aries 2023 Dark\)/);
  assert.match(own[0].fix ?? '', /Follow the app's Pega theme/);
});

test("the live light-mode page of 2026-12-08 (RC-27001): Pega's own border, a combobox wrapper and a read-only field", () => {
  const pegaBorder = { borderBottomWidth: '1px', borderBottomColor: 'rgb(207, 207, 207)' };
  const notes = el('INPUT', { color: 'rgb(0, 0, 0)', ...pegaBorder }, [], { type: 'text', value: '', label: 'Validation notes' } as never);
  // Pega's combobox: a borderless input inside a bordered box of the same height.
  const comboInput = el('INPUT', { color: 'rgb(0, 0, 0)' }, [], { type: 'text', value: '', label: 'Recipe collection' } as never);
  const combo = el('DIV', { borderBottomWidth: '1px', borderBottomColor: 'rgb(110, 110, 110)' }, [comboInput]);
  const score = el('INPUT', { color: 'rgb(0, 0, 0)', backgroundColor: 'rgb(245, 245, 245)' }, [], { type: 'text', value: '0%', label: 'Score', readOnly: true } as never);
  // Pega's border on a card the template painted grey in dark mode is the template's doing, not Pega's look.
  const onGrey = el('INPUT', { color: 'rgb(255, 255, 255)', borderBottomWidth: '1px', borderBottomColor: 'rgb(147, 147, 147)' }, [], { type: 'text', value: '', label: 'On the grey card' } as never);
  const greyCard = el('DIV', { backgroundColor: 'rgb(118, 118, 118)' }, [onGrey], { getBoundingClientRect: () => ({ width: 700, height: 300, top: 80 }) });
  const report = auditReadability(el('BODY', { backgroundColor: 'rgb(255, 255, 255)' }, [notes, combo, score, greyCard]), styleOf);
  assert.equal(report.checked.fields, 3, 'the read-only field is left out');
  assert.deepEqual(report.items.map(item => [item.text, !!item.pegaStyle]), [['On the grey card', false], ['Validation notes', true]]);
  const lines = describe(report);
  assert.match(lines[0], /; 1 are hard to see/);
  assert.match(lines.join('\n'), /One field keeps Pega's own border \("Validation notes"\): that is the app's Pega theme/);
});

test("the runner's fields of 2026-12-08: a focus ring drawn with box-shadow and MUI's outline on a sibling fieldset", () => {
  // shadcn's focused input: transparent border, a white then a blue ring.
  const focused = el('INPUT', { color: 'rgb(0, 0, 0)', borderBottomWidth: '1px', borderBottomColor: 'rgba(0, 0, 0, 0)', boxShadow: 'rgb(255, 255, 255) 0px 0px 0px 1.76px, rgb(7, 107, 201) 0px 0px 0px 2.88px, rgba(7, 107, 201, 0.2) 0px 0px 0px 6px' }, [], { type: 'text', value: '', label: 'Validation notes' } as never);
  // MUI outlined combobox: a borderless input in a 40px box whose outline is a sibling fieldset in the design's #e4e4e7.
  const muiInput = el('INPUT', { color: 'rgb(0, 0, 0)' }, [], { type: 'text', value: '', label: 'Recipe collection', getBoundingClientRect: () => ({ width: 665, height: 28, top: 300 }) } as never);
  const outline = el('FIELDSET', { borderBottomWidth: '1px', borderBottomColor: 'rgb(228, 228, 231)' }, [], { getBoundingClientRect: () => ({ width: 710, height: 45, top: 295 }) });
  const muiRoot = el('DIV', { backgroundColor: 'rgb(255, 255, 255)' }, [muiInput, outline], { getBoundingClientRect: () => ({ width: 710, height: 40, top: 295 }) });
  const report = auditReadability(el('BODY', { backgroundColor: 'rgb(255, 255, 255)' }, [focused, muiRoot]), styleOf);
  assert.deepEqual(report.items.map(item => [item.text, item.ratio, item.color]), [['Recipe collection', 1.27, 'rgb(228, 228, 231)']], 'the ring reads; the outline is measured, not taken for missing');
  const lines = describe(report, 'runner');
  assert.match(lines[0], /as the runner draws it .*1 are hard to see/);
  assert.match(lines[1], /Input boxes that hardly stand out: "Recipe collection"\. Their edge is the design's border colour/);
  assert.ok(!lines.join(' ').includes("Follow the app's Pega theme"), 'no portal advice in the runner');
});

test('a Set up hint on the screen is reported first: people see an instruction instead of a field', () => {
  const hint = el('P', {}, [], { text: 'Add the field Save confirmation (.SaveConfirmation) here in App Studio (Add → Fields), or run Set up in Pega.', getAttribute: (name: string) => (name === 'class' ? 'studio-slot-help' : null) });
  const hidden = el('P', { display: 'none' }, [], { text: 'Add the field Hidden here', getAttribute: (name: string) => (name === 'class' ? 'studio-slot-help' : null) });
  const page = el('BODY', { backgroundColor: 'rgb(255, 255, 255)' }, [], { shadow: [el('SECTION', {}, [hint, hidden])] });
  const report = auditReadability(page, styleOf);
  assert.deepEqual(report.gaps, ['Add the field Save confirmation (.SaveConfirmation) here in App Studio (Add → Fields), or run Set up in Pega.']);
  for (const where of ['portal', 'runner'] as const) {
    const lines = describe(report, where);
    assert.match(lines[0], /^Not set up: one region of this screen is empty where Pega's field belongs/);
    assert.match(lines[0], /older copy of the template/);
  }
  assert.deepEqual(auditReadability(el('BODY', { backgroundColor: 'rgb(255, 255, 255)' }), styleOf).gaps, []);
  // Pilot P-7: published templates hide the hint from people (the hidden attribute); it still counts as a gap, unless
  // the part around it is hidden.
  const attr = (name: string) => (name === 'class' ? 'studio-slot-help' : name === 'hidden' ? '' : null);
  const quiet = el('P', { display: 'none' }, [], { text: 'Add the field Servings here', getAttribute: attr });
  const inHidden = el('SECTION', { display: 'none' }, [el('P', { display: 'none' }, [], { text: 'Add the field Gone here', getAttribute: attr })]);
  const silent = el('BODY', { backgroundColor: 'rgb(255, 255, 255)' }, [], { shadow: [el('SECTION', {}, [quiet, inHidden])] });
  assert.deepEqual(auditReadability(silent, styleOf).gaps, ['Add the field Servings here']);
  // …nor when the part around it is invisible, transparent or collapsed to a zero box (review of P-7).
  const hintIn = (style: Partial<AuditStyle>, hintStyle: Partial<AuditStyle> = { display: 'none' }, box?: { width: number; height: number; top: number }) =>
    el('SECTION', style, [el('P', hintStyle, [], { text: 'Add the field Hidden here', getAttribute: attr })], box ? { getBoundingClientRect: () => box } : {});
  const gapsOf = (part: Fake) => auditReadability(el('BODY', { backgroundColor: 'rgb(255, 255, 255)' }, [], { shadow: [part] }), styleOf).gaps;
  assert.deepEqual(gapsOf(hintIn({ visibility: 'hidden' }, { display: 'none', visibility: 'hidden' })), []);
  assert.deepEqual(gapsOf(hintIn({ opacity: '0' })), []);
  assert.deepEqual(gapsOf(hintIn({}, { display: 'none' }, { width: 0, height: 0, top: 0 })), []);
  assert.deepEqual(gapsOf(hintIn({})), ['Add the field Hidden here']);
  // A published template's empty field section takes no room (display: contents, zero box): its hint is still a gap.
  assert.deepEqual(gapsOf(hintIn({ display: 'contents' }, { display: 'none' }, { width: 0, height: 0, top: 0 })), ['Add the field Hidden here']);
});

test('text on a picture is not judged (nobody can tell its colours), text on a plain card inside it is (live 2027-01-01)', () => {
  const words = (text: string, color: string) => el('P', { color }, [], { text });
  const card = el('DIV', { backgroundColor: 'rgb(255, 255, 255)' }, [words('On the card', 'rgb(240, 240, 240)')]);
  const picture = el('DIV', { backgroundColor: 'rgb(255, 255, 255)', backgroundImage: 'linear-gradient(rgba(0, 0, 0, 0.6), rgba(0, 0, 0, 0.6)), url("data:image/jpeg;base64,AAAA")', backgroundSize: 'cover' }, [words('On the picture', 'rgb(255, 255, 255)'), card]);
  const arrow = el('DIV', { backgroundColor: 'rgb(255, 255, 255)', backgroundImage: 'url("data:image/svg+xml,arrow")', backgroundSize: 'auto' }, [words('Beside an arrow', 'rgb(240, 240, 240)')]);
  const report = auditReadability(el('BODY', { backgroundColor: 'rgb(255, 255, 255)' }, [picture, arrow]), styleOf);
  assert.deepEqual(report.items.map(item => item.text), ['On the card', 'Beside an arrow']);
});
