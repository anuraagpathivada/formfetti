// App navigation's menu items ("Label | target" lines), read and written as the runtime reads them (rich.ts,
// runtime/StudioCase.tsx AppNav). Pure, so tests and the exporter can use it.
export interface MenuItem { label: string; target: string }
export interface MenuChoices { caseTypes: readonly { name: string; id: string }[]; pages: readonly { id: string; name: string }[] }

export function parseMenuItems(detail: string): MenuItem[] {
  return detail.split('\n').filter(line => line.trim()).map(line => {
    const [label = '', ...rest] = line.split('|');
    // A line with a label only uses it as the target, as the runtime does (rich.ts, StudioCase.tsx AppNav).
    const target = rest.join('|').trim() || label.trim();
    return { label: label.trim(), target: /^(work|cases|signout)$/i.test(target) ? target.toLowerCase() : target };
  });
}
export const formatMenuItems = (items: readonly MenuItem[]) => items.map(item => `${item.label.replace(/[|\n]/g, ' ').trim()} | ${item.target}`).join('\n');

/** What a menu target opens, in words (also for targets this list does not offer, so nothing is lost silently). */
export function targetLabel(target: string, choices: MenuChoices): string {
  if (target === 'work') return 'My work';
  if (target === 'cases') return 'My cases';
  if (target === 'queues') return 'Work queues';
  if (target === 'create') return 'New case of the app\'s case type';
  if (/^create:/i.test(target)) { const id = target.slice(7); return `New ${choices.caseTypes.find(type => type.id === id)?.name ?? id}`; }
  if (/^page:/i.test(target)) { const id = target.slice(5); const page = choices.pages.find(entry => entry.id === id); return page ? `Page: ${page.name}` : 'A page that is not in this browser'; }
  return target ? `Other: ${target}` : 'Nothing yet';
}

