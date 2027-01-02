// Look → Background picture: a picture behind a card or a group, how much it is darkened, and whether text on it reads.
import { useEffect, useRef, useState } from 'react';
import { PICTURE_SHADES, READABLE_SHADE } from './picture-background';
import { imageUrl } from './rich';
import { SectionHead } from './SectionHead';
import type { StudioNode } from './studio';

export function BackgroundPicture({ node, text, onUpload, onPicture, onShade, onRemove }: {
  node: StudioNode; /** Lowest contrast of the text on it, when there is text. */ text: number | null;
  onUpload: (file: File) => void; onPicture: (source: string) => void; onShade: (shade: number) => void; onRemove: () => void;
}) {
  const source = node.backgroundImage ?? '', uploaded = source.startsWith('data:');
  const file = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(uploaded ? '' : source), wrong = !!draft.trim() && !imageUrl(draft.trim());
  // The address follows the design (an undo, an upload), and the keyboard stays in this section.
  useEffect(() => setDraft(uploaded ? '' : source), [source]);
  const upload = useRef<HTMLButtonElement>(null);
  const use = () => { const next = draft.trim(); if (next === source || uploaded && !next) return; if (!next) onRemove(); else if (!wrong) onPicture(next); };
  const shade = node.backgroundShade ?? 0;
  return <section className="property-section" data-pane="style"><SectionHead>Background picture</SectionHead>
    {uploaded ? <p className="field-help">Uploaded picture ({Math.round(source.length * 0.75 / 1024)} KB, kept in the design).</p>
      : <label className="field-label">Address<input value={draft} placeholder="https:// address" aria-invalid={wrong || undefined} onChange={event => setDraft(event.target.value)} onBlur={use} onKeyDown={event => { if (event.key === 'Enter') use(); }} />
        {wrong && <span className="field-help field-error" role="alert">This is not a picture address that starts with https://.</span>}</label>}
    <div className="picture-actions">
      <button ref={upload} type="button" className="button secondary small" onClick={() => file.current?.click()}>{uploaded ? 'Replace picture' : 'Upload picture'}</button>
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden aria-label="Choose a background picture" onChange={event => { const picked = event.target.files?.[0]; event.target.value = ''; if (picked) onUpload(picked); }} />
      {source && <button type="button" className="button ghost small" onClick={() => { onRemove(); upload.current?.focus(); }}>Remove picture</button>}
    </div>
    {source ? <>
      <div className="field-label">Darken<div className="segmented-control" role="radiogroup" aria-label="Darken the picture">{PICTURE_SHADES.map(value => <button key={value} type="button" role="radio" aria-checked={shade === value} className={shade === value ? 'active' : ''} onClick={() => onShade(value)}>{value ? `${value}%` : 'Off'}</button>)}</div></div>
      {node.gradient ? <p className="field-help" role="status">The gradient covers the picture. Take it away under Colours.</p> : text !== null && <p className="field-help" role="status">{text >= 4.5 ? 'Text on it reads well, whatever the picture shows.' : `Text on it may not read on every picture. ${READABLE_SHADE}% with white text always does.`}</p>}
    </> : <p className="field-help">For a banner or a welcome card: a heading and a text. Other parts go in a plain card.</p>}
  </section>;
}
