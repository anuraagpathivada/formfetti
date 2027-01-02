// Formfetti docs: search, the phone menu, old links to moved sections, and the mark in "On this page". Every page
// reads the same without it. Loaded from the site itself (CSP script-src 'self').
(() => {
  let index;
  const load = () => index ??= import('./docs-search.js').then(async search => ({ search, sections: await search.loadDocsIndex('.') })).catch(error => { index = undefined; throw error; });

  // A link to a section that moved to another page (pages were split): go to the page that has it now.
  const wanted = decodeURIComponent(location.hash.slice(1));
  if (wanted && !document.getElementById(wanted)) load().then(({ sections }) => {
    const found = sections.find(section => section.anchor === wanted);
    if (found) location.replace(`${found.page}#${found.anchor}`);
  }).catch(() => {});

  const button = document.querySelector('.menu');
  const menu = document.getElementById('menu');
  if (button && menu) {
    button.hidden = false;
    document.body.classList.add('has-menu');
    button.addEventListener('click', () => {
      const open = document.body.classList.toggle('menu-open');
      button.setAttribute('aria-expanded', String(open));
      if (open) window.scrollTo(0, 0);
    });
  }

  const box = document.querySelector('.search');
  if (!box) return;
  box.hidden = false;
  const input = box.querySelector('input');
  const hits = box.querySelector('.hits');
  const close = () => { hits.hidden = true; };
  let turn = 0;
  const say = text => { const note = document.createElement('p'); note.textContent = text; note.setAttribute('role', 'status'); hits.replaceChildren(note); hits.hidden = false; };
  const run = async () => {
    const mine = ++turn;
    const query = input.value.trim();
    if (query.length < 2) return close();
    try {
      const { search, sections } = await load();
      if (mine !== turn) return;
      const found = search.searchDocs(sections, query, '.', 8);
      if (!found.length) return say(`Nothing found for "${query}". Try fewer or other words.`);
      hits.replaceChildren(...found.map(hit => {
        const link = document.createElement('a');
        link.href = hit.url;
        const head = document.createElement('b'), where = document.createElement('span'), text = document.createElement('small');
        head.textContent = hit.section.heading; where.textContent = hit.section.pageTitle === hit.section.heading ? '' : hit.section.pageTitle; text.textContent = hit.excerpt;
        link.append(head, where, text);
        link.addEventListener('click', close);
        return link;
      }));
      hits.hidden = false;
      hits.scrollTop = 0;
    } catch { if (mine === turn) say('Search did not load. Reload the page and try again.'); }
  };
  input.addEventListener('focus', () => { load().catch(() => {}); if (input.value.trim()) run(); });
  input.addEventListener('input', run);
  box.addEventListener('keydown', event => {
    const links = [...hits.querySelectorAll('a')];
    const at = links.indexOf(document.activeElement);
    if (event.key === 'Escape') { close(); input.focus(); close(); }
    else if (event.key === 'Enter' && document.activeElement === input && links[0] && !hits.hidden) { event.preventDefault(); links[0].click(); }
    else if (event.key === 'ArrowDown' && links.length) { event.preventDefault(); links[Math.min(at + 1, links.length - 1)].focus(); }
    else if (event.key === 'ArrowUp' && at >= 0) { event.preventDefault(); (at === 0 ? input : links[at - 1]).focus(); }
  });
  document.addEventListener('click', event => { if (!box.contains(event.target)) close(); });
  box.addEventListener('focusout', event => { if (event.relatedTarget && !box.contains(event.relatedTarget)) close(); });
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '')) { event.preventDefault(); input.focus(); }
  });
})();
(() => {
  const links = [...document.querySelectorAll('.toc a[href^="#"], .toc-inline a[href^="#"]')];
  if (!links.length || !('IntersectionObserver' in window)) return;
  const headings = [...new Set(links.map(link => decodeURIComponent(link.getAttribute('href').slice(1))))]
    .map(id => document.getElementById(id)).filter(Boolean);
  const visible = new Set();
  const mark = id => {
    for (const link of links) {
      const current = decodeURIComponent(link.getAttribute('href').slice(1)) === id;
      link.classList.toggle('active', current);
      if (current) link.setAttribute('aria-current', 'location'); else link.removeAttribute('aria-current');
    }
    // Keep the marked entry in view inside a long panel.
    const active = document.querySelector('.toc a.active');
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
  };
  // The section being read: the first heading on screen, or the last one scrolled past.
  const update = () => {
    const onScreen = headings.find(heading => visible.has(heading));
    if (onScreen) return mark(onScreen.id);
    const passed = headings.filter(heading => heading.getBoundingClientRect().top < 80).pop();
    mark(passed ? passed.id : headings[0].id);
  };
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) entry.isIntersecting ? visible.add(entry.target) : visible.delete(entry.target);
    update();
  }, { rootMargin: '-64px 0px -55% 0px' });
  headings.forEach(heading => observer.observe(heading));
  update();
})();
