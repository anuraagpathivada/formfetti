// Runs inside the studio page (see scripts/audit-layout.ts). Loads every template at every artboard size and
// reports anything that escapes the artboard, overlaps a sibling component or spills out of its own box.
async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const setSelect = (select, value) => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, value); select.dispatchEvent(new Event('change', { bubbles: true })); };
  const inScroller = (element, stop) => { for (let parent = element.parentElement; parent && parent !== stop; parent = parent.parentElement) if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(parent).overflowX)) return true; return false; };
  const editorOnly = element => element.closest('.selection-label,.resize-handle,.spacing-handle,.bound-chip,style');
  const name = element => element.closest('[data-node-id]')?.className.match(/kind-(\w+)/)?.[1] || '?';
  function measure() {
    const sheet = document.querySelector('.canvas-sheet');
    const sheetBox = sheet.getBoundingClientRect();
    const issues = [];
    for (const element of sheet.querySelectorAll('*')) {
      if (editorOnly(element) || inScroller(element, sheet)) continue;
      const box = element.getBoundingClientRect();
      if (box.width && box.height && (box.right > sheetBox.right + 2 || box.left < sheetBox.left - 2)) issues.push(`escapes artboard: ${name(element)}`);
    }
    for (const node of sheet.querySelectorAll('.canvas-node')) {
      const nodeBox = node.getBoundingClientRect();
      for (const element of node.querySelectorAll('.rich-node *')) {
        if (element.closest('.canvas-node') !== node || inScroller(element, node)) continue;
        const box = element.getBoundingClientRect();
        if (box.width && box.right > nodeBox.right + 2) { issues.push(`wider than component: ${name(node)} +${Math.round(box.right - nodeBox.right)}px`); break; }
      }
    }
    for (const content of sheet.querySelectorAll('.node-content')) {
      const children = [...content.children].filter(child => child.classList.contains('canvas-node')).map(child => [child, child.getBoundingClientRect()]);
      for (let i = 0; i < children.length; i++) for (let j = i + 1; j < children.length; j++) {
        const [a, boxA] = children[i], [b, boxB] = children[j];
        const x = Math.min(boxA.right, boxB.right) - Math.max(boxA.left, boxB.left), y = Math.min(boxA.bottom, boxB.bottom) - Math.max(boxA.top, boxB.top);
        if (x > 2 && y > 2) issues.push(`overlap: ${name(a)} x ${name(b)}`);
      }
    }
    for (const element of sheet.querySelectorAll('.rich-node *, .design-heading, .design-text, .design-metric strong, .canvas-node label, .canvas-node button')) {
      const style = getComputedStyle(element);
      if (style.overflowX !== 'visible' || style.textOverflow === 'ellipsis' || inScroller(element, sheet)) continue;
      if (element.scrollWidth > element.clientWidth + 2 && element.clientWidth > 0 && [...element.childNodes].some(child => child.nodeType === 3 && child.textContent.trim())) issues.push(`text spills: ${name(element)} "${element.textContent.trim().slice(0, 24)}"`);
    }
    return [...new Set(issues)];
  }
  const report = {};
  // Simple mode (the default since the UX round) keeps Designs out of the rail: switch to Everything.
  if (!document.querySelector('[aria-label="My designs"]')) { [...document.querySelectorAll('.mode-switch [role=radio]')].find(button => button.textContent.trim() === 'Everything')?.click(); await wait(300); }
  // Templates sit under New design on the Projects home (brand mark).
  const showTemplates = async () => { document.querySelector('button.brand-mark')?.click(); await wait(300); [...document.querySelectorAll('.home-project-head button')].find(button => /New design/.test(button.textContent))?.click(); await wait(200); };
  if (!document.querySelector('.home-template')) await showTemplates();
  const count = document.querySelectorAll('.home-template').length;
  for (let index = 0; index < count; index++) {
    if (!document.querySelector('.home-template')) await showTemplates();
    const card = document.querySelectorAll('.home-template')[index];
    const title = card.querySelector('strong').textContent;
    card.click(); await wait(600);
    setSelect(document.querySelector('select[aria-label="Canvas zoom"]'), '100'); await wait(150);
    for (const device of ['Desktop', 'Tablet', 'Mobile']) {
      document.querySelector(`[title^="${device} artboard"]`).click(); await wait(400);
      const found = measure();
      if (found.length) report[`${title} @ ${device}`] = found;
    }
  }
  if (!count) report.setup = ['No templates found: the Projects home or its New design list changed.'];
  return { templates: count, report };
}
