// The studio's mark (UX round 2026-12-05, identity mockup 00): a constellation drawn as a C on Night, ending in a gold
// four-point star. The same drawing is the favicon (index.html) and the docs site's.
export const MARK_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#14152B"/><path d="M21.5 9.2 12.4 8 7.8 16.6l5.4 7.2 8.6-1.4" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="21.5" cy="9.2" r="1.7" fill="#fff"/><circle cx="12.4" cy="8" r="1.4" fill="#fff"/><circle cx="7.8" cy="16.6" r="1.9" fill="#fff"/><circle cx="13.2" cy="23.8" r="1.4" fill="#fff"/><path d="M22.2 17.4Q22.2 22.4 27.2 22.4 22.2 22.4 22.2 27.4 22.2 22.4 17.2 22.4 22.2 22.4 22.2 17.4Z" fill="#F2B441"/></svg>';

export function BrandMark({ size = 24 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
    <rect width="32" height="32" rx="8" fill="#14152B" />
    <path d="M21.5 9.2 12.4 8 7.8 16.6l5.4 7.2 8.6-1.4" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="21.5" cy="9.2" r="1.7" fill="#fff" /><circle cx="12.4" cy="8" r="1.4" fill="#fff" /><circle cx="7.8" cy="16.6" r="1.9" fill="#fff" /><circle cx="13.2" cy="23.8" r="1.4" fill="#fff" />
    <path d="M22.2 17.4Q22.2 22.4 27.2 22.4 22.2 22.4 22.2 27.4 22.2 22.4 17.2 22.4 22.2 22.4 22.2 17.4Z" fill="#F2B441" />
  </svg>;
}
