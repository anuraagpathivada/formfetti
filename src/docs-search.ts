// The docs helper's search (Studio guide → Ask the docs): the docs site's search index (scripts/build-docs.mjs writes
// search-index.json: the public text of every section, nothing internal), searched in the browser with a small BM25.
// No AI and no tokens; "Ask" sends only the best few sections with the question (src/ai-server.ts /ask).

export interface DocSection { page: string; pageTitle: string; heading: string; anchor: string; text: string }
export interface DocHit { section: DocSection; score: number; url: string; excerpt: string }

const STOP = new Set('a an and are as at be but by can do does for from has have how i if in into is it its me my no not of on or so that the their then there these this to up use was what when where which who why will with you your'.split(' '));
/** Lower-case word stems (a light plural/verb trim), stop words left out. */
export function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9.+-]*/g) ?? [])
    .map(word => word.replace(/[.+-]+$/, ''))
    .filter(word => word.length > 1 && !STOP.has(word))
    .map(word => word.length > 4 ? word.replace(/(ing|ed|es|s)$/, '') : word);
}

export const docUrl = (base: string, section: Pick<DocSection, 'page' | 'anchor'>) => `${base.replace(/\/$/, '')}/${section.page}${section.anchor ? `#${section.anchor}` : ''}`;

/** A short piece of the section around the first query word (or its start). */
export function excerpt(text: string, query: string, size = 220): string {
  const words = tokens(query);
  const lower = text.toLowerCase();
  const at = words.map(word => lower.indexOf(word)).filter(index => index >= 0).sort((a, b) => a - b)[0] ?? 0;
  const start = Math.max(0, at - 60);
  return `${start ? '…' : ''}${text.slice(start, start + size).trim()}${start + size < text.length ? '…' : ''}`;
}

/** The best sections for a question: BM25 over heading (counted three times) and text. */
export function searchDocs(sections: readonly DocSection[], query: string, base: string, limit = 6): DocHit[] {
  const words = [...new Set(tokens(query))];
  if (!words.length || !sections.length) return [];
  const docs = sections.map(section => tokens(`${section.heading} ${section.heading} ${section.heading} ${section.pageTitle} ${section.text}`));
  const average = docs.reduce((sum, doc) => sum + doc.length, 0) / docs.length;
  const frequency = new Map(words.map(word => [word, docs.filter(doc => doc.includes(word)).length]));
  const k1 = 1.2, b = 0.75;
  return docs.map((doc, index) => {
    let score = 0;
    for (const word of words) {
      const count = doc.filter(token => token === word).length;
      if (!count) continue;
      const idf = Math.log(1 + (docs.length - frequency.get(word)! + 0.5) / (frequency.get(word)! + 0.5));
      score += idf * (count * (k1 + 1)) / (count + k1 * (1 - b + b * doc.length / average));
    }
    // A heading that is mostly the question ("run in pega" → Run in Pega) beats a section that only mentions the words.
    const heading = [...new Set(tokens(sections[index].heading))];
    const named = words.filter(word => heading.includes(word)).length;
    if (named) score *= 1 + 2 * (named / words.length) * (named / heading.length);
    return { section: sections[index], score };
  }).filter(hit => hit.score > 0).sort((a, b) => b.score - a.score).slice(0, limit)
    .map(hit => ({ ...hit, url: docUrl(base, hit.section), excerpt: excerpt(hit.section.text, query) }));
}

let loaded: Promise<DocSection[]> | null = null;
/** The docs site's index, read once per page (it is public text; the docs site allows any origin to read it). */
export function loadDocsIndex(base: string, fetcher: typeof fetch = (...args) => fetch(...args)): Promise<DocSection[]> {
  loaded ??= fetcher(`${base.replace(/\/$/, '')}/search-index.json`).then(async response => {
    if (!response.ok) throw new Error(`The docs search index answered ${response.status}.`);
    const body = await response.json() as { version?: number; sections?: unknown };
    if (!Array.isArray(body.sections)) throw new Error('The docs search index is not readable.');
    return body.sections.filter((item): item is DocSection => !!item && typeof item === 'object' && ['page', 'pageTitle', 'heading', 'anchor', 'text'].every(key => typeof (item as Record<string, unknown>)[key] === 'string')
      && /^[a-z0-9-]+\.html$/.test((item as DocSection).page) && /^[\w-]*$/.test((item as DocSection).anchor));
  }).catch(error => { loaded = null; throw error; });
  return loaded;
}

/** The answer's [n] citations as the sections they point at (only numbers that were sent). */
export function citations(answer: string, hits: readonly DocHit[]): DocHit[] {
  const numbers = [...new Set([...answer.matchAll(/\[(\d{1,2})\]/g)].map(match => Number(match[1])))];
  return numbers.filter(number => number >= 1 && number <= hits.length).map(number => hits[number - 1]);
}
