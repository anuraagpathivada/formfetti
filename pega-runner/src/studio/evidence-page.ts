// Test evidence (studio src/evidence.ts): what the Constellation preview really drew for one state of a design. The
// studio judges it; this page only reports. Nothing here reads Pega.
export type EvidenceState = 'filled' | 'empty' | 'readonly' | 'errors';
export const EVIDENCE_STATES: readonly EvidenceState[] = ['filled', 'empty', 'readonly', 'errors'];
/** One drawn part: its words, the values its controls hold, and whether a person can change it. */
export interface DrawnNode { id: string; text: string; values: string[]; editable: boolean }
/** Parts drawn in a frame of their own: not in the picture, and the audit does not look inside. */
export const framedParts = (root: Element): string[] => [...new Set(Array.from(root.querySelectorAll('iframe')).map(frame => frame.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId ?? '').filter(Boolean))];
export interface EvidenceSnapshot { html: string; css: string; width: number; height: number }

const MAX_TEXT = 4000;
const controls = (root: Element) => Array.from(root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select'));
const ticks = (control: { type: string }) => control.type === 'checkbox' || control.type === 'radio';

/** The value a control shows; '' for an empty or unticked one. */
function shown(control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): string {
  if (ticks(control)) return (control as HTMLInputElement).checked ? control.value || 'on' : '';
  return control.value;
}

export function drawnNodes(root: Element): DrawnNode[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[data-node-id]')).slice(0, 2000).map(node => {
    const inside = controls(node);
    return {
      id: node.dataset.nodeId ?? '',
      text: (node.textContent ?? '').slice(0, MAX_TEXT),
      values: inside.map(shown).filter(Boolean).slice(0, 50).map(value => value.slice(0, 500)),
      editable: inside.some(control => !control.disabled && !(control as HTMLInputElement).readOnly) || !!node.querySelector('[contenteditable="true"]')
    };
  });
}

/** A still copy of what is drawn: no scripts, frames, links or handlers; typed values kept as attributes. */
export function snapshot(root: Element): EvidenceSnapshot {
  const copy = root.cloneNode(true) as HTMLElement;
  const from = controls(root), to = controls(copy);
  from.forEach((control, index) => {
    const twin = to[index];
    if (!twin) return;
    if (ticks(control)) twin.toggleAttribute('checked', (control as HTMLInputElement).checked);
    else if (control instanceof HTMLTextAreaElement) twin.textContent = control.value;
    else if (control instanceof HTMLSelectElement) Array.from((twin as HTMLSelectElement).options).forEach((option, at) => option.toggleAttribute('selected', at === control.selectedIndex));
    else twin.setAttribute('value', control.value);
  });
  copy.querySelectorAll('script, link, meta, base, object, embed').forEach(item => item.remove());
  copy.querySelectorAll('iframe').forEach(frame => {
    const note = document.createElement('p');
    note.textContent = `${frame.title || 'Live content'}: not in this picture`;
    note.setAttribute('style', 'margin:0;padding:12px;border:1px dashed currentColor;font:13px system-ui');
    frame.replaceWith(note);
  });
  copy.querySelectorAll('a, area').forEach(item => item.removeAttribute('href'));
  copy.querySelectorAll('*').forEach(item => Array.from(item.attributes).forEach(attribute => {
    if (/^on/i.test(attribute.name) || (/^(href|src|action|formaction|xlink:href)$/i.test(attribute.name) && /^\s*javascript:/i.test(attribute.value))) item.removeAttribute(attribute.name);
  }));
  const css = Array.from(document.styleSheets).flatMap(sheet => { try { return Array.from(sheet.cssRules).map(rule => rule.cssText); } catch { return []; } })
    .filter(rule => !/^@font-face|^@import/i.test(rule)).join('\n').replace(/<\/style/gi, '<\\/style');
  const box = root.getBoundingClientRect();
  // A free canvas is taller than what is on it: the picture ends below the last part.
  const parts = Array.from(root.querySelectorAll('[data-node-id]')).slice(1).map(part => part.getBoundingClientRect().bottom);
  const bottom = parts.length ? Math.max(...parts) - box.top + 16 : box.height;
  return { html: copy.innerHTML, css, width: Math.ceil(box.width), height: Math.ceil(bottom) };
}
