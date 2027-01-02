import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, createNode } from './studio.ts';
import { buildPrototype, cleanScreenHtml, parsePrototype, prototypeFile, prototypeFileName, screenDocument } from './prototype.ts';

const design = (name: string) => {
  const value = createDesign('blank');
  value.name = name;
  value.root = { ...value.root, kind: 'column', children: [{ ...createNode('heading'), text: `${name} heading` }, { ...createNode('input'), text: 'Recipe title' }] };
  return value;
};

test('cleanScreenHtml removes scripts, handlers, frames, forms and script URLs', () => {
  const dirty = `<p onclick="x()">Hi</p><script>alert(1)</script><iframe src="https://x"></iframe><form action="https://x"><input></form>
<a href="javascript:alert(1)">a</a><img src="data:image/png;base64,AAA="><img src='data:text/html,<b>'><meta http-equiv="refresh" content="0;url=https://x"><base href="https://x/">
<style>@import url(https://x/a.css); .a{background:url(javascript:alert(1))}</style><!-- <script>bad</script> -->`;
  const html = cleanScreenHtml(dirty);
  assert.doesNotMatch(html, /<script|onclick|<iframe|<form|javascript:|<meta|<base|@import|<img[^>]*data:text/i);
  assert.match(html, /<p>Hi<\/p>/);
  assert.match(html, /data:image\/png;base64,AAA=/);
  assert.match(html, /<input>/);
});

test('a flow becomes ordered static screens; parse keeps them clean', () => {
  const data = buildPrototype('Recipe capture', [
    { id: 'a', title: 'Enter recipe', stage: 'Intake', design: design('Enter recipe') },
    { id: 'b', title: 'Approve', stage: 'Validation', design: design('Approve') },
  ], new Date('2026-11-17T10:00:00Z'));
  assert.equal(data.screens.length, 2);
  assert.equal(data.screens[1].stage, 'Validation');
  assert.match(data.screens[0].html, /^<!doctype html>/);
  assert.match(data.screens[0].html, /Enter recipe heading/);
  assert.doesNotMatch(data.screens[0].html, /<script/i);
  const round = parsePrototype(JSON.parse(JSON.stringify({ ...data, screens: [{ ...data.screens[0], html: data.screens[0].html + '<script>x</script>' }] })));
  assert.doesNotMatch(round.screens[0].html, /<script/);
  assert.throws(() => parsePrototype({ version: 2 }), /not a prototype/);
  assert.throws(() => buildPrototype('x', []), /Nothing to share/);
});

test('the downloaded file is one page with the viewer and the screens, safe to embed', () => {
  const data = buildPrototype('Tricky </script> name', [{ id: 'a', title: 'One', design: design('One') }]);
  const file = prototypeFile(data);
  assert.match(file, /function mountPrototype\(/);
  // The data never closes the script early.
  assert.equal(file.split('</script>').length, 2);
  assert.match(file, /<title>Tricky &lt;\/script&gt; name · prototype<\/title>/);
  assert.equal(prototypeFileName('Recipe capture / v2'), 'Recipe-capture-v2-prototype.html');
});

test('cleanScreenHtml is an allow-list: SVG handlers, encoded script URLs, outside stylesheets and refreshes are dropped', () => {
  const dirty = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=https://evil.example">
<link rel="stylesheet" href="https://evil.example/x.css"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter&display=swap"><base href="https://evil.example/">
<style>.x{background:image-set('https://evil.example/a.png' 1x)}</style></head><body>
<svg/onload=alert(1)><circle r="2" onmouseover="x()"/></svg><a href="&#106;avascript:alert(1)">a</a><a href="jav&#x09;ascript:alert(1)">b</a>
<a href="https://ok.example" target="_blank">c</a><form action="https://evil.example"><input name="n"></form><object data="x"></object><iframe srcdoc="<script>x</script>"></iframe>
<img src="https://ok.example/p.png" onerror="x()"><div style="background:url(https://evil.example/t.png);color:red">d</div><custom-el>e</custom-el></body></html>`;
  const html = cleanScreenHtml(dirty);
  assert.doesNotMatch(html, /onload|onmouseover|onerror|javascript|refresh|evil\.example|<base|<form|<object|<iframe|<custom-el|image-set|ascript/i);
  assert.match(html, /<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2\?family=Inter&amp;display=swap">/);
  assert.match(html, /<meta charset="utf-8">/);
  assert.match(html, /<svg><circle r="2" \/><\/svg>/);
  assert.match(html, /<a href="https:\/\/ok\.example" target="_blank" rel="noopener noreferrer">c<\/a>/);
  assert.match(html, /<input name="n">/);
  assert.match(html, /<img src="https:\/\/ok\.example\/p\.png">/);
  assert.match(html, /style="background:none;color:red"/);
  assert.match(html, />e</, 'unknown elements are dropped, their text stays');
});

test('the viewer frame never runs scripts; every screen gets a content policy; CSS with $ patterns is kept as written', async () => {
  const { mountPrototype, SCREEN_CSP } = await import('./prototype-viewer.ts');
  const source = mountPrototype.toString();
  const sandboxes = [...source.matchAll(/sandbox:\s*'([^']*)'/g)].map(match => match[1]);
  assert.deepEqual(sandboxes, ['allow-same-origin']);
  assert.doesNotMatch(source, /allow-scripts/);
  assert.doesNotMatch(SCREEN_CSP, /script-src|connect-src [^']/);
  assert.match(SCREEN_CSP, /default-src 'none'/);
  // A fake DOM: enough for mountPrototype to draw one screen into its frame.
  const made: Record<string, unknown>[] = [];
  const node = (tag: string) => { const attrs: Record<string, string> = {}; const item: Record<string, unknown> = { tag, attrs, style: {}, children: [] as unknown[], className: '', textContent: '', setAttribute: (key: string, value: string) => { attrs[key] = value; }, toggleAttribute: () => undefined, append: (...more: unknown[]) => { (item.children as unknown[]).push(...more); }, replaceChildren: () => undefined, addEventListener: () => undefined, querySelectorAll: () => [] }; made.push(item); return item; };
  const doc = { createElement: node, addEventListener: () => undefined, removeEventListener: () => undefined, defaultView: null };
  const root = { ...node('div'), ownerDocument: doc } as unknown as HTMLElement;
  const data = { version: 1 as const, name: 'P', created: '', css: '.a::after{content:"$&$`"}', screens: [{ id: 'a', title: 'A', stage: '', html: '<!doctype html><html><head></head><body><p onclick="x()">Hi</p><script>bad()</script></body></html>' }] };
  mountPrototype(root, data, undefined, cleanScreenHtml, SCREEN_CSP);
  const frame = made.find(item => item.tag === 'iframe')!;
  assert.equal((frame.attrs as Record<string, string>).sandbox, 'allow-same-origin');
  const srcdoc = String(frame.srcdoc);
  assert.match(srcdoc, /^<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none';/);
  assert.ok(srcdoc.includes('content:"$&$`"'), 'the shared CSS is inserted literally (no $ replacement patterns)');
  assert.doesNotMatch(srcdoc, /onclick|<script|bad\(\)/);
});

test('review Info: escaped function and at-rule names cannot slip a fetch past the prototype CSS cleaning; Tailwind escapes stay', async () => {
  const { cleanCss } = await import('./prototype-viewer.ts');
  const attacks = [
    'a{background:\\75 rl(https://evil.example/x)}',
    'a{background:u\\72l("https://evil.example/x")}',
    '@\\69mport "https://evil.example/x.css";',
    'a{background:\\69mage-set("https://evil.example/x" 1x)}',
    'a{background:image-set("https://evil.example/x" 1x)}',
    'a{background:-webkit-image-set("https://evil.example/x" 1x)}',
  ];
  for (const attack of attacks) {
    for (const [name, out] of [['cleanCss', cleanCss(attack)], ['cleanScreenHtml', cleanScreenHtml(`<style>${attack}</style><p>x</p>`)]]) {
      assert.doesNotMatch(out, /\\75|\\72|\\69|image-set\(|@import/i, `${name}: ${attack} → ${out}`);
      assert.ok(!/(?:^|[^\w-])url\(\s*['"]?https:/i.test(out), `${name}: ${attack} → ${out}`);
    }
  }
  // Tailwind's escaped selectors and real functions are untouched.
  const tailwind = '.md\\:flex{display:flex}.w-1\\/2{width:50%}.\\[\\&_svg\\]\\:size-4 svg{width:1rem}.hover\\:bg-x:hover:not(.y){color:rgb(0 0 0 / 50%)}@media (min-width:768px){.md\\:p-2{padding:calc(.5rem * 1)}}@container (min-width:42rem){.\\@2xl\\:hidden{display:none}}';
  assert.equal(cleanCss(tailwind), tailwind);
});


test('the shared page: comments on the right, side-by-side fields keep their columns with larger text, no Back / Next for one screen', async () => {
  const { PROTOTYPE_CSS } = await import('./prototype-viewer.ts');
  assert.match(PROTOTYPE_CSS, /\.proto-main\{grid-column:1;/);
  assert.match(PROTOTYPE_CSS, /\.proto-comments\{grid-column:2;/);
  assert.doesNotMatch(PROTOTYPE_CSS, /\.proto-main\{[^}]*overflow/, 'a scroll box of its own would cut off the Back / Next bar');
  const design = createDesign('blank');
  design.root = { ...createNode('column'), children: [{ ...createNode('row'), columns: 2, gap: 24, children: [createNode('input'), createNode('select')] }] };
  assert.match(screenDocument(design), /gap:1\.5rem;[^"]*\(100% - 1\.5rem\) \/ 2/);
});
