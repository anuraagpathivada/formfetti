// Builds the public documentation site (docs/*.md → static HTML) in Vercel's Build Output format, deployed with
//   cd .vercel-docs && VERCEL_ORG_ID=… VERCEL_PROJECT_ID=… npx vercel deploy --prebuilt --prod
// The docs go on a public address, so the build removes what is private to this project's own Pega:
//  - screenshots and GIFs are scanned with macOS text recognition and private text is covered (scripts/redact-images.swift;
//    results cached in .vercel-docs/cache by file size + date), then scanned again to prove nothing is left;
//  - text names of the Pega operators are replaced;
//  - the build fails if any page still contains the server, client ID, a personal email or a name.
// Internal pages (INTERNAL: privacy, package versions, architecture, developing, security, the component QA checklist),
// the security test reports (docs/security/) and repository links (../) stay in the repository and are not published:
// links to them render as plain text and their rows leave the index table. The site runs only its own docs.js and
// Vercel Web Analytics (cookieless page views, served and reported on the site's own address /_vercel/insights).
import { stripTypeScriptTypes } from 'node:module';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { marked } from 'marked';

// The button at the top (a self-hosted copy sets STUDIO_URL to its own studio; otherwise it leads to the code) and this
// docs site's own address (DOCS_URL).
const STUDIO_URL = (process.env.STUDIO_URL || '').replace(/\/+$/, '');
const TOP_LINK = STUDIO_URL ? [STUDIO_URL, 'Open the studio'] : ['https://github.com/anuraagpathivada/formfetti', 'Get it on GitHub'];
const DOCS_ORIGIN = new URL(process.env.DOCS_URL || 'https://formfetti-docs.vercel.app').origin;
const root = '.vercel-docs';
const out = `${root}/.vercel/output`;
// The redaction cache (text recognition results per picture, keyed by the picture's content) is shared by every
// worktree of this repository: it lives in the main checkout's .vercel-docs/cache (git's common directory), so a fresh
// worktree, such as the public release's, scans only pictures that are new or changed. DOCS_CACHE picks another folder.
const commonDir = (() => { try { return execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim(); } catch { return ''; } })();
const cacheBase = process.env.DOCS_CACHE || (commonDir ? join(commonDir, '..', root, 'cache') : `${root}/cache`);
// What must never appear on the public site (text and screenshots).
// '(?-i:^AN$)': the account initials in the studio's avatar (exactly "AN", capitals only: the "Aa" icon reads as "An").
// Your own private words (your Pega host's name, people's names), '|'-separated, from DOCS_PRIVATE_TERMS: covered in
// images and refused in pages, next to the general rules (Pega Cloud hosts, long numbers such as client IDs, emails).
// Read from the environment or, when unset there, from .env.local (git-ignored), so no private word is ever written in
// this file (a merge into the public tree carried them once: release review 2026-12-11).
const localEnv = name => {
  if (process.env[name] !== undefined || !existsSync('.env.local')) return process.env[name] ?? '';
  const line = readFileSync('.env.local', 'utf8').split('\n').find(entry => entry.startsWith(`${name}=`));
  return line ? line.slice(name.length + 1).trim().replace(/^["']|["']$/g, '') : '';
};
const extra = localEnv('DOCS_PRIVATE_TERMS').split('|').map(term => term.trim().toLowerCase()).filter(term => /^[a-z0-9._-]{2,64}$/.test(term));
const escaped = extra.map(term => term.replace(/[.]/g, '\\.'));
// demo@example.com is the stand-in the film scripts write over real addresses; text recognition often misreads its end.
const PRIVATE_IMAGE = ['pegace', '\\b\\d{12,}\\b', '(?<![a-z0-9._%+-])(?!demo@ex)[a-z0-9._%+-]+@(?!example\\.)[a-z0-9.-]+\\.[a-z]{2,}', '(?-i:^AN$)', ...escaped].join('|');
const PRIVATE_TEXT = new RegExp(['pegace\\.net', '\\b\\d{12,}\\b', '[a-z0-9._%+-]+@(?!example\\.)[a-z0-9-]+\\.[a-z.]{2,}', ...escaped].join('|'), 'i');
// The owner's name, from NOTICE's copyright line, and the contact email the terms and privacy notice both give.
const OWNER = (/^Copyright \(c\) \d{4} ([^.\n]+)/m.exec(existsSync('NOTICE') ? readFileSync('NOTICE', 'utf8') : '') ?? [])[1] ?? '';
const emailsIn = file => new Set(existsSync(file) ? readFileSync(file, 'utf8').match(/[a-z0-9._%+-]+@[a-z0-9-]+\.[a-z.]{2,}/gi) ?? [] : []);
const CONTACT = [...emailsIn('docs/terms.md')].filter(email => emailsIn('docs/privacy-notice.md').has(email));
// Operator names in the text become "a Pega user" (DOCS_OPERATOR_NAMES, '|'-separated; environment or .env.local).
const REPLACE = localEnv('DOCS_OPERATOR_NAMES').split('|').map(name => name.trim()).filter(name => /^[\w.-]{2,64}$/.test(name)).map(name => [new RegExp(`\\b${name.replace(/[.]/g, '\\.')}\\b`, 'g'), 'a Pega user']);
// Kept in the repository (GitHub) only, never on the public site.
/**
 * The public site describes the product, not how we build and check it: sections that record our own verification
 * runs are dropped, and so are "Checked live …" sentences and asides, dated "Verified on …" notes and the generator notes
 * of the endpoint catalogue. The repository copy keeps all of it.
 */
export function publicText(markdown) {
  // 1. Whole sections recording our own checks (until the next heading of the same or a higher level).
  const lines = markdown.split('\n');
  const kept = [];
  let dropLevel = 0;
  let fence = false;
  for (const line of lines) {
    if (/^```/.test(line)) fence = !fence;
    const heading = !fence && /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      if (dropLevel && heading[1].length <= dropLevel) dropLevel = 0;
      if (!dropLevel && /^(What (has been|was) (verified|checked)|Checked live|Not yet verified|Verified live)/i.test(heading[2])) { dropLevel = heading[1].length; continue; }
    }
    if (!dropLevel) kept.push(line);
  }
  let text = kept.join('\n');
  // 2. The endpoint catalogue's generator notes, and its column of dated checks becomes plain notes.
  text = text.replace(/^Generated from `dxEndpoints`.*\n\n?/m, '').replace(/^Regenerate: .*\n\n?/m, '')
    .replace(/\| Checked live \|/g, '| Notes |').replace(/\s*\(?\b[Vv]erified on (?:Infinity )?\d[\d.]*\d(?: \([^)]*\))?\)?(?:: |; |\. |, )?/g, ' ');
  // 3. Asides and sentences about our own checks, outside code: "(checked live on 26.1: …)", "Checked on Pega 26.1 (…): …."
  const parts = text.split(/(```[\s\S]*?```)/);
  return parts.map((part, index) => index % 2 ? part : part
    .replace(/\s*\((?:checked|verified|tested)\b[^()]*(?:\([^()]*\)[^()]*)*\)/gi, '')
    .replace(/(^|[.!?:)]\s+|\n)((?:\*\*)?(?:Checked\s+(?:live|on\s+Pega|on\s+Infinity|against\s+(?:a\s+live\s+)?Pega)|Verified\s+(?:live|on\s+Pega)|Since\s+then\s+these\s+were\s+checked|The\s+other\s+error\s+paths)[\s\S]*?\.(?:\*\*)?)(?=\s+[A-Z*`([]|\s*\n\s*[-*|]|\s*\n\n|\s*$)/g, '$1')
  ).join('');
}

export const INTERNAL = ['privacy.md', 'operations.md', 'version-policy.md', 'architecture.md', 'developing.md', 'security.md', 'component-library-plan.md', 'ai-redesign-plan.md', 'qa/components.md', 'qa/behaviour.md', 'pega-configuration.md', 'pega-guidance.md', 'pega-docs-coverage.md', 'product-direction.md', 'binding-plan.md', 'history.md', 'backlog.md', 'pega-integration-plan.md', 'record-source-plan.md', 'release-plan-2026-12-16.md'];
const internalLink = href => INTERNAL.some(file => href === file || href.startsWith(`${file}#`)) || /^(qa|security)\//.test(href);

/** The menu: every public page, in the groups readers look for. A public page missing here stops the build. */
export const MENU = [
  ['Start', ['getting-started.md', 'installing.md', 'pega-setup.md']],
  ['Design', ['designing.md', 'designing-look.md', 'designing-rules.md', 'designing-data.md', 'designing-checks.md', 'designing-ai-and-sharing.md', 'own-ai-tool.md', 'sharing.md', 'your-components.md']],
  ['Put it into Pega', ['run-in-pega.md', 'publishing.md', 'set-up-in-pega.md', 'case-flows.md', 'exports.md']],
  ['Help', ['troubleshooting.md', 'pega-behaviours.md']],
  ['Learn', ['tour.md', 'tutorial.md', 'tutorial-demo.md', 'tutorial-app.md', 'tutorial-conversation.md']],
  ['Reference', ['components.md', 'publishing-reference.md', 'pega-integration.md', 'dx-api.md', 'dx-api-endpoints.md', 'web-embed-setup.md']],
  ['Hosting and plans', ['hosting.md', 'roadmap.md']],
];
/** Published, because the online studio and a few pages link to them, but not in the menu or the search: the documentation
 *  is about the studio on your own computer (owner, 2026-12-30). */
export const UNLISTED = ['hosted-studio.md', 'terms.md', 'privacy-notice.md'];
/** The reading paths: the foot of each page leads to the next one, so nobody has to go back to the menu to find it. The
 *  first path is the journey on the front page. [page, what you do there] */
export const PATHS = [
  [['getting-started.md', 'Make your first screen'], ['pega-setup.md', 'Prepare your Pega server'], ['designing.md', 'Design your screen'], ['designing-look.md', 'Give it your look'],
    ['designing-rules.md', 'Show, require or lock fields'], ['designing-data.md', 'Show data from Pega'], ['designing-checks.md', 'Check and test it'], ['run-in-pega.md', 'Try it on a real case'],
    ['publishing.md', 'Publish it to Pega'], ['set-up-in-pega.md', 'Put it on a step'], ['case-flows.md', 'Redesign a whole case type'], ['exports.md', 'Export an app']],
  [['installing.md', 'Install on your computer'], ['designing.md', 'Design your screen']],
  [['tour.md', 'Watch the tour'], ['tutorial.md', 'Follow the full tutorial'], ['tutorial-demo.md', 'Redesign a case type'], ['tutorial-app.md', 'Build a whole app'], ['tutorial-conversation.md', 'Make a form a conversation']],
];
const steps = file => {
  for (const path of PATHS) {
    const at = path.findIndex(([page]) => page === file);
    if (at >= 0 && (path[at - 1] || path[at + 1])) return { before: path[at - 1], after: path[at + 1], at: at + 1, of: path.length };
  }
  return {};
};
const listed = [...MENU.flatMap(([, files]) => files), ...UNLISTED];
const unlisted = readdirSync('docs').filter(file => file.endsWith('.md') && file !== 'README.md' && !INTERNAL.includes(file) && !listed.includes(file));
if (unlisted.length) throw new Error(`Not in the docs menu (MENU) and not INTERNAL: ${unlisted.join(', ')}`);
const pages = ['README.md', ...listed];
const htmlName = file => file === 'README.md' ? 'index.html' : file.replace(/\.md$/, '.html');

const slug = text => text.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');
marked.use({
  renderer: {
    heading({ tokens, depth, text }) { return `<h${depth} id="${slug(text)}">${this.parser.parseInline(tokens)}</h${depth}>\n`; },
    // Three columns and more: each cell carries its column's name, so a phone can show a row as a card (docs.css).
    table({ header, rows }) {
      const names = header.map(cell => cell.text.replace(/[*`]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'));
      const cells = (row, tag) => row.map((cell, at) => `<${tag}${tag === 'td' ? ` data-label="${names[at]}"` : ''}>${this.parser.parseInline(cell.tokens)}</${tag}>`).join('');
      return `<table${header.length > 2 ? ' class="wide"' : ''}><thead><tr>${cells(header, 'th')}</tr></thead><tbody>${rows.map(row => `<tr>${cells(row, 'td')}</tr>`).join('\n')}</tbody></table>\n`;
    },
    link({ href, title, tokens }) {
      const label = this.parser.parseInline(tokens);
      if (/^\.\.\//.test(href) || internalLink(href)) return label; // repository-only files are not part of the site
      const target = href.replace(/^([a-z0-9-]+)\.md(#.*)?$/i, (_, name, hash = '') => `${htmlName(`${name}.md`)}${hash}`);
      const external = /^https?:/.test(target);
      return `<a href="${target}"${title ? ` title="${title}"` : ''}${external ? ' rel="noopener noreferrer"' : ''}>${label}</a>`;
    },
  },
});

// 1. Images: redact (cached), then prove the published copies are clean.
const images = existsSync('docs/tutorial') ? readdirSync('docs/tutorial').filter(file => /\.(jpe?g|png|gif)$/i.test(file)) : [];
// A changed redaction rule or script redoes every image.
const rules = createHash('sha256').update(PRIVATE_IMAGE).update(readFileSync('scripts/redact-images.swift')).digest('hex').slice(0, 12);
// One folder per rule set (the public tree reads its private words from the environment, this repo has its own list),
// so builds with different rules never overwrite each other's redacted copies. A picture is redone when its content
// changes (not its file time: a fresh checkout gives every file a new time).
const cache = join(cacheBase, rules);
mkdirSync(cache, { recursive: true });
const stamp = file => createHash('sha256').update(readFileSync(join('docs/tutorial', file))).digest('hex').slice(0, 16);
// Once: adopt the earlier flat cache (stamped by size, file time and rules) for pictures that have not changed since.
if (!existsSync(`${cache}/stamps.json`) && existsSync(`${cacheBase}/stamps.json`)) {
  const old = JSON.parse(readFileSync(`${cacheBase}/stamps.json`, 'utf8'));
  const adopted = {};
  for (const file of images) {
    const info = statSync(join('docs/tutorial', file));
    if (old[file] === `${info.size}-${Math.round(info.mtimeMs)}-${rules}` && existsSync(join(cacheBase, file))) { copyFileSync(join(cacheBase, file), join(cache, file)); adopted[file] = stamp(file); }
  }
  writeFileSync(`${cache}/stamps.json`, JSON.stringify(adopted, null, 2));
}
const stamps = existsSync(`${cache}/stamps.json`) ? JSON.parse(readFileSync(`${cache}/stamps.json`, 'utf8')) : {};
const stale = images.filter(file => stamps[file] !== stamp(file) || !existsSync(join(cache, file)));
// In batches: macOS text recognition crashed (SIGSEGV) when given 171 images in one run (2026-11-30).
const swiftBatch = files => execFileSync('swift', ['scripts/redact-images.swift', ...files], { encoding: 'utf8', maxBuffer: 1 << 26 }).trim().split('\n').filter(Boolean).map(line => line.split('\t'));
const swift = ([dir, pattern, ...files]) => {
  const rows = [];
  // A GIF is one run on its own: every frame is scanned, and six recorded tour GIFs (~760 frames) in one run crashed
  // text recognition too (2026-12-06).
  const gifs = files.filter(file => /\.gif$/i.test(file)), stills = files.filter(file => !/\.gif$/i.test(file));
  const batches = [...gifs.map(file => [file]), ...Array.from({ length: Math.ceil(stills.length / 15) }, (_, i) => stills.slice(i * 15, i * 15 + 15))];
  for (const batch of batches) {
    try { rows.push(...swiftBatch([dir, pattern, ...batch])); }
    catch (error) { throw new Error(`Text recognition failed on ${batch.join(', ')}: ${error.signal ?? error.status}`); }
  }
  return rows;
};
if (stale.length) {
  console.log(`Redacting ${stale.length} image(s)…`);
  for (const [file, hits, texts] of swift([cache, PRIVATE_IMAGE, ...stale.map(file => join('docs/tutorial', file))])) {
    if (Number(hits) < 0) throw new Error(`${file}: ${texts}`);
    if (Number(hits)) console.log(`  covered in ${file}: ${hits} place(s)`);
  }
  // Second pass on the redacted copies: nothing private may be readable any more.
  const recheck = join(cache, 'recheck');
  mkdirSync(recheck, { recursive: true });
  const left = swift([recheck, PRIVATE_IMAGE, ...stale.map(file => join(cache, file))]).filter(([file, hits]) => Number(hits) > 0);
  rmSync(recheck, { recursive: true, force: true });
  if (left.length) throw new Error(`Private text still readable after redaction: ${left.map(row => `${row[0]} (${row[2]})`).join('; ')}`);
  for (const file of stale) stamps[file] = stamp(file);
  writeFileSync(`${cache}/stamps.json`, JSON.stringify(stamps, null, 2));
}

// 2. Pages.
rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/static/tutorial`, { recursive: true });
for (const file of images) copyFileSync(join(cache, file), `${out}/static/tutorial/${file}`);
// Videos (docs/videos, git-ignored; each one checked frame by frame for private text before it is put there).
const videos = existsSync('docs/videos') ? readdirSync('docs/videos').filter(file => /\.mp4$/i.test(file)) : [];
const series = existsSync('docs/videos/series') ? readdirSync('docs/videos/series').filter(file => /\.mp4$/i.test(file)) : [];
videos.push(...series.map(file => `series/${file}`));
if (videos.length) mkdirSync(`${out}/static/videos/series`, { recursive: true });
for (const file of videos) {
  copyFileSync(join('docs/videos', file), `${out}/static/videos/${file}`);
  // A still beside the film (same name, .jpg) shows before it plays.
  const still = file.replace(/\.mp4$/i, '.jpg');
  if (existsSync(join('docs/videos', still))) copyFileSync(join('docs/videos', still), `${out}/static/videos/${still}`);
}
const titleOf = markdown => /^#\s+(.+)$/m.exec(markdown)?.[1].replace(/[*`]/g, '').trim() ?? 'Documentation';
const titles = Object.fromEntries(pages.map(file => [file, titleOf(readFileSync(join('docs', file), 'utf8'))]));
const shortTitle = file => file === 'README.md' ? 'Overview' : titles[file].replace(/^Formfetti[:—-]?\s*/i, '');
const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** "On this page": the page's sections (## and ###) as links; plain anchors, since the site runs no scripts. */
function pageToc(markdown) {
  const headings = marked.lexer(markdown).filter(token => token.type === 'heading' && (token.depth === 2 || token.depth === 3));
  if (headings.length < 3) return '';
  const plain = text => text.replace(/[*`_]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  return headings.map(token => `<a class="toc-${token.depth}" href="#${slug(token.text)}">${escape(plain(token.text))}</a>`).join('');
}

function layout(title, body, current, toc = '') {
  const item = file => `<a href="${htmlName(file)}"${file === current ? ' aria-current="page"' : ''}>${escape(shortTitle(file).replace(/^Tutorial: (.)/, (_, first) => first.toUpperCase()))}</a>`;
  // Groups fold; the one you are in is open, and so is Start.
  const nav = item('README.md') + MENU.map(([name, files], at) => `<details${at === 0 || files.includes(current) ? ' open' : ''}><summary>${name}</summary>${files.map(item).join('')}</details>`).join('');
  const { before, after, at, of } = steps(current);
  const way = (to, label, name) => to ? `<a class="${name}" href="${htmlName(to[0])}"><span>${label}</span><b>${escape(to[1])}</b></a>` : '';
  const foot = before || after ? `<nav class="way" aria-label="Previous and next page">${way(before, 'Back', 'back')}<small>${at} of ${of}</small>${way(after, 'Next', 'next')}</nav>` : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Documentation for Formfetti, a visual designer for Pega Constellation screens.">
<title>${escape(title)} · Formfetti docs</title>
<link rel="stylesheet" href="docs.css">
<link rel="icon" type="image/svg+xml" href="icon.svg">
<script src="docs.js" defer></script>
<script src="/_vercel/insights/script.js" defer></script>
</head>
<body>
<header class="top"><a class="brand" href="index.html"><span class="logo" aria-hidden="true"><svg width="22" height="22" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#14152B"/><path d="M21.5 9.2 12.4 8 7.8 16.6l5.4 7.2 8.6-1.4" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="21.5" cy="9.2" r="1.7" fill="#fff"/><circle cx="12.4" cy="8" r="1.4" fill="#fff"/><circle cx="7.8" cy="16.6" r="1.9" fill="#fff"/><circle cx="13.2" cy="23.8" r="1.4" fill="#fff"/><path d="M22.2 17.4Q22.2 22.4 27.2 22.4 22.2 22.4 22.2 27.4 22.2 22.4 17.2 22.4 22.2 22.4 22.2 17.4Z" fill="#F2B441"/></svg></span>Formfetti <span>docs</span></a><div class="search" role="search" hidden><input type="search" placeholder="Search the docs" aria-label="Search the docs" autocomplete="off" spellcheck="false"><div class="hits" hidden></div></div><button type="button" class="menu" aria-expanded="false" aria-controls="menu" hidden>Menu</button><a class="open" href="${TOP_LINK[0]}">${TOP_LINK[1]}</a></header>
<div class="wrap">
<nav class="side" id="menu" aria-label="Documentation pages">${nav}</nav>
<main class="page">
${toc ? body.replace('</h1>', () => `</h1>\n<details class="toc-inline"><summary>On this page</summary><nav aria-label="On this page (sections)">${toc}</nav></details>`) : body}
${foot}
</main>
${toc ? `<aside class="toc" aria-label="On this page"><p>On this page</p><nav>${toc}</nav></aside>` : ''}
</div>
</body>
</html>
`;
}

const problems = [];
// The studio's docs helper (src/docs-search.ts) searches these sections and links to them: the public text only (the same
// filtering as the pages), one entry per heading, plain text.
const sections = [];
const plainText = markdown => markdown.replace(/^\|(?:\s*:?-+:?\s*\|)+\s*$/gm, ' ').replace(/^\s*(?:[-*]|\d+\.)\s+/gm, '').replace(/```[\s\S]*?```/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, ' ').replace(/[*_`>#|]/g, ' ').replace(/\s+/g, ' ').trim();
function addSections(file, markdown) {
  let heading = titles[file];
  let anchor = '';
  let lines = [];
  const flush = () => { const text = plainText(lines.join('\n')); if (text.length > 40) sections.push({ page: htmlName(file), pageTitle: titles[file], heading, anchor, text: text.slice(0, 6000) }); lines = []; };
  for (const line of markdown.split('\n')) {
    const match = /^(#{2,3})\s+(.+)$/.exec(line);
    if (match) { flush(); heading = plainText(match[2]); anchor = slug(match[2]); } else lines.push(line);
  }
  flush();
}
// Troubleshooting: every row is its own search result, named by the message a reader pastes in.
function addRows(file, markdown) {
  let anchor = '';
  for (const line of markdown.split('\n')) {
    const match = /^##\s+(.+)$/.exec(line);
    if (match) anchor = slug(match[1]);
    const cells = /^\|(?!\s*:?-)(.+)\|\s*$/.exec(line)?.[1].split(/(?<!\\)\|/).map(plainText);
    if (cells?.length === 2 && !/^Message/.test(cells[0])) sections.push({ page: htmlName(file), pageTitle: titles[file], heading: cells[0], anchor, text: cells[1] });
  }
}
for (const file of pages) {
  let markdown = readFileSync(join('docs', file), 'utf8');
  for (const [pattern, replacement] of REPLACE) markdown = markdown.replace(pattern, replacement);
  // Text marked <!-- repo-only --> … <!-- /repo-only --> (links to internal pages, notes for maintainers) is left out.
  markdown = markdown.replace(/<!-- repo-only -->[\s\S]*?<!-- \/repo-only -->/g, '');
  markdown = publicText(markdown);
  // <!-- video: tour.mp4 | Caption --> → a player for docs/videos/tour.mp4 (git-ignored: large files stay out of the
  // repository). A video missing on this machine is left out, so the page still builds.
  markdown = markdown.replace(/<!-- video: ((?:series\/)?[\w.-]+\.mp4) \| ([^>]*?) -->/g, (_, name, caption) => existsSync(join('docs/videos', name))
    ? `<figure class="video"><video controls preload="metadata" playsinline${existsSync(join('docs/videos', name.replace('.mp4', '.jpg'))) ? ` poster="videos/${name.replace('.mp4', '.jpg')}"` : ''} src="videos/${name}"></video><figcaption>${escape(caption.trim())}</figcaption></figure>`
    : '');
  // Index rows that only point at internal pages go away entirely.
  markdown = markdown.split('\n').filter(line => !/^\|/.test(line) || ![...line.matchAll(/\]\(([^)\s]+)\)/g)].some(match => internalLink(match[1]))).join('\n');
  if (file === 'troubleshooting.md') { addSections(file, markdown.replace(/^\|.*$/gm, '')); addRows(file, markdown); } else if (!UNLISTED.includes(file)) addSections(file, markdown);
  const html = layout(titles[file], marked.parse(markdown), file, pageToc(markdown));
  // The owner's full name (NOTICE's copyright line) is public in page text, and the contact email only on the terms and
  // privacy notice, which both name it; handles and screenshots stay redacted.
  let text = html.replace(/<[^>]+>/g, ' ');
  if (OWNER) text = text.split(OWNER).join('');
  if (file === 'terms.md' || file === 'privacy-notice.md') for (const email of CONTACT) text = text.split(email).join('');
  // The public repository's own address is the one place the owner's GitHub name may stand.
  const leak = PRIVATE_TEXT.exec(text.replaceAll('github.com/anuraagpathivada/formfetti', ''));
  if (leak) problems.push(`${file}: "${leak[0]}"`);
  writeFileSync(`${out}/static/${htmlName(file)}`, html);
}
if (problems.length) throw new Error(`Private text in the docs (add it to REPLACE or remove it): ${problems.join('; ')}`);
for (const file of INTERNAL) if (existsSync(`${out}/static/${htmlName(file)}`)) throw new Error(`Internal page published: ${file}`);
// A page that calls itself repo-only or internal at the top is never published, even when INTERNAL forgets it (found
// 2026-12-04: pega-integration-plan.md and record-source-plan.md had been on the site).
for (const file of pages) {
  const head = readFileSync(join('docs', file), 'utf8').slice(0, 600);
  if (/\brepo-only\b|\(internal\)|not user documentation/i.test(head.replace(/<!--[\s\S]*?(?:-->|$)/g, ''))) throw new Error(`Page marks itself internal but would be published: ${file} (add it to INTERNAL)`);
}
writeFileSync(`${out}/static/search-index.json`, JSON.stringify({ version: 1, sections }));
writeFileSync(`${out}/static/404.html`, layout('Page not found', `<h1>Page not found</h1><p>That page does not exist. Start from the <a href="index.html">overview</a>.</p>`, ''));
copyFileSync('scripts/docs.css', `${out}/static/docs.css`);
copyFileSync('scripts/docs-icon.svg', `${out}/static/icon.svg`); // a file: the page policy (img-src 'self') blocks data: pictures
copyFileSync('scripts/docs.js', `${out}/static/docs.js`);
// The site searches with the studio's own search (src/docs-search.ts), as plain JavaScript.
writeFileSync(`${out}/static/docs-search.js`, stripTypeScriptTypes(readFileSync('src/docs-search.ts', 'utf8')));
// Every link and anchor inside the docs must exist, so a moved section never leaves a dead link behind.
const ids = Object.fromEntries(pages.map(file => [htmlName(file), new Set([...readFileSync(`${out}/static/${htmlName(file)}`, 'utf8').matchAll(/ id="([^"]+)"/g)].map(match => match[1]))]));
const dead = pages.flatMap(file => [...readFileSync(`${out}/static/${htmlName(file)}`, 'utf8').matchAll(/href="([a-z0-9-]*(?:\.html)?)#([^"]+)"|href="([a-z0-9-]+\.html)"/g)]
  .filter(([, page, anchor, whole]) => whole ? !ids[whole] : !ids[page || htmlName(file)]?.has(decodeURIComponent(anchor))).map(match => `${file} → ${match[3] ?? `${match[1]}#${match[2]}`}`));
if (dead.length) throw new Error(`Dead links in the docs:\n  ${[...new Set(dead)].join('\n  ')}`);
// The studio's type (Geist, Geist Mono), served by the site itself: no font requests to other sites.
for (const [pkg, file] of [['geist', 'geist-latin-wght-normal.woff2'], ['geist-mono', 'geist-mono-latin-wght-normal.woff2']]) copyFileSync(`node_modules/@fontsource-variable/${pkg}/files/${file}`, `${out}/static/${file}`);

// 3. Routes and headers: only the site's own scripts (docs.js, the reading-position mark; Vercel Web Analytics, which
//    reports page views to /_vercel/insights on this address: connect-src 'self'), no framing, no sniffing.
const headers = {
  'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'self'; font-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Access-Control-Allow-Origin': DOCS_ORIGIN,
};
writeFileSync(`${out}/config.json`, JSON.stringify({
  version: 3,
  routes: [
    { src: '/(.*)', headers, continue: true },
    // The search index is public text the studio reads for its docs helper (any studio address, no cookies).
    { src: '/search-index.json', headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' }, continue: true },
    { handle: 'filesystem' },
    { src: '/(.*)', status: 404, dest: '/404.html' },
  ],
}, null, 2));
console.log(`Docs site ready in ${out}: ${pages.length} pages, ${images.length} images.`);
