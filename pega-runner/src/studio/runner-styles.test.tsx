import { readFileSync } from 'fs';
import { join } from 'path';
import { RUNNER_NOTE, RUNNER_NOTE_EMBED } from './runner-note';

const css = readFileSync(join(__dirname, '../samples/StudioRunner/styles.css'), 'utf8').split('\n').join(' ');

/** The selectors and declarations of the rule that visually hides the container title. */
function titleRule() {
  const match = /(\.sr \.psdk-root:has\([^{]*)\{([^}]*)\}/.exec(css);
  return { selectors: (match?.[1] ?? '').split(/,(?![^(]*\))/).map(selector => selector.trim()).filter(Boolean), declarations: match?.[2] ?? '' };
}

// The DOM the SDK's FlowContainer draws (FlowContainer.js: a Card with a CardHeader whose title is a Typography h6; MUI 6
// puts the title and subheader in .MuiCardHeader-content and adds .MuiCardHeader-title only for non-Typography titles),
// with the assignment (MultiStep stepper, or none for a single-step card) beneath it.
const card = (stepper: string, displayOnly = false) => `
  <div class="sr"><div class="MuiCard-root psdk-root">
    ${displayOnly
      ? '<h6 class="MuiTypography-root MuiTypography-h6">Report incident</h6>'
      : `<div id="assignment-header" class="MuiCardHeader-root"><div class="MuiCardHeader-content">
           <h6 class="MuiTypography-root MuiTypography-h6">Report incident</h6>
           <span class="MuiTypography-root MuiTypography-body2 MuiCardHeader-subheader">In MC-1 • Priority 10</span>
         </div></div>`}
    <div id="Assignment">${stepper}</div>
  </div></div>`;
const horizontal = '<div class="psdk-horizontal-stepper"><div class="psdk-horizontal-step-label">Report incident</div></div>';
const vertical = '<div class="psdk-vertical-stepper"></div>';
const hiddenTitles = () => document.querySelectorAll(titleRule().selectors.join(', '));

describe('runner styles: the container title in a multi-step form', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('matches the SDK title (Typography h6) when Pega draws a stepper, horizontal or vertical', () => {
    for (const stepper of [horizontal, vertical]) {
      document.body.innerHTML = card(stepper);
      const hidden = hiddenTitles();
      expect(hidden).toHaveLength(1);
      expect(hidden[0].tagName).toBe('H6');
      expect(hidden[0].textContent).toBe('Report incident');
    }
  });

  it('matches the displayOnlyFA h6 too, but never the case id / priority line', () => {
    document.body.innerHTML = card(horizontal, true);
    expect(hiddenTitles()).toHaveLength(1);
    document.body.innerHTML = card(horizontal);
    expect(Array.from(hiddenTitles()).some(element => element.className.includes('subheader'))).toBe(false);
  });

  it('leaves the title alone in a single-step card (no stepper)', () => {
    document.body.innerHTML = card('<div>fields</div>');
    expect(hiddenTitles()).toHaveLength(0);
    document.body.innerHTML = card('<div>fields</div>', true);
    expect(hiddenTitles()).toHaveLength(0);
  });

  it('hides it visually only, so screen readers keep the step heading', () => {
    const { declarations } = titleRule();
    expect(declarations).toContain('clip');
    expect(declarations).toContain('position: absolute');
    expect(declarations).not.toContain('display: none');
    expect(declarations).not.toContain('visibility');
  });
});

describe('runner styles: the gap under the multi-step progress line', () => {
  const rule = (selector: string) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`${escaped} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
  };
  const px = (value: string, property: string) => {
    const match = new RegExp(`${property}: ([\\d.]+)(px|rem)`).exec(value);
    return match ? Number(match[1]) * (match[2] === 'rem' ? 16 : 1) : NaN;
  };
  const header = () => rule('.sr-card .psdk-horizontal-stepper-header-container .psdk-horizontal-step-header');
  const container = () => rule('.sr-card .psdk-horizontal-stepper-header-container');

  it("keeps the SDK's 72px step header from leaving ~36px of empty space under the line, only inside the stepper", () => {
    expect(px(header(), 'height')).toBeLessThanOrEqual(48);
    expect(px(header(), 'height')).toBeGreaterThanOrEqual(24); // the 24px icon still fits
    expect(container()).toContain('display: flex');
    // Space under the 24px icons: half of (header - icon) plus the margin = a normal section gap (16-24px).
    const gap = (px(header(), 'height') - 24) / 2 + px(container(), 'margin-bottom');
    expect(gap).toBeGreaterThanOrEqual(16);
    expect(gap).toBeLessThanOrEqual(24);
  });

  it('applies to the stepper header only: a single-step card has none, and no other rule resizes step headers', () => {
    document.body.innerHTML = card('<div>fields</div>');
    expect(document.querySelectorAll('.psdk-horizontal-step-header')).toHaveLength(0);
    expect(css.match(/step-header \{ height/g)).toHaveLength(1);
    document.body.innerHTML = '';
  });

  it('the hidden container title is out of flow (position: absolute), so it adds no space', () => {
    expect(titleRule().declarations).toContain('position: absolute');
  });
});

describe('runner styles: beats the embedded sample stylesheet', () => {
  // Live 2026-12-11: `#pega-part-of-page .psdk-horizontal-stepper-header-container { margin-bottom: 2rem }` (an ID selector)
  // won over the runner's class rule, so the gap stayed 48px. The runner's margin must be !important.
  it('keeps the progress line margin small even against an ID selector', () => {
    expect(css).toMatch(/\.sr-card \.psdk-horizontal-stepper-header-container \{[^}]*margin-bottom: 0\.5rem !important/);
  });
  it('hides the empty title row under the progress line', () => {
    expect(css).toMatch(/\.psdk-horizontal-stepper \.template-title-container:not\(:has\(:not\(:empty\)\)\) \{ display: none; \}/);
  });
});

describe('runner note', () => {
  it("says plainly that the Work Portal keeps Pega's look, as a small muted line (not a banner)", () => {
    expect(RUNNER_NOTE).toBe("Your design on Pega's SDK. The Work Portal keeps Pega's look.");
    expect(RUNNER_NOTE_EMBED).toBe("Pega's own look, drawn by Pega Web Embed. Your studio design is not applied here.");
    expect(css).toMatch(/\.sr-brand small \{[^}]*font-size: 12px[^}]*color: var\(--sc-muted-foreground, #71717a\)/);
  });
});
