// AI for your own components: the instructions and output format for building a
// template package from a description, and for reviewing one. Pure: shared by the dev server, the online AI function
// and tests. The studio checks decide; the AI only builds and explains.
import { BRIEF_MAX, CUSTOM_FORMAT, DESCRIPTION_MAX, THEME_TOKENS, fitText, parseCustom } from './custom-components.ts';
import type { CustomFinding, CustomPackage, PlanState } from './custom-components.ts';
export type { PlanState };

export const COMPONENT_PROMPT_MAX = 4000;

export const componentSchema = {
  type: 'object', additionalProperties: false,
  required: ['name', 'description', 'markup', 'settings', 'sample', 'why'],
  properties: {
    name: { type: 'string' },
    description: { type: 'string' },
    markup: { type: 'string' },
    settings: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'label', 'type', 'default', 'choices'], properties: {
      key: { type: 'string' }, label: { type: 'string' }, type: { type: 'string', enum: ['text', 'number', 'boolean', 'colour', 'select', 'property'] },
      default: { type: 'string' }, choices: { type: 'array', items: { type: 'string' } },
    } } },
    sample: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'value'], properties: { key: { type: 'string' }, value: { type: 'string' } } } },
    why: { type: 'string' },
  },
} as const;

export const componentSystemPrompt = () => `You build components for Formfetti, a designer for Pega Constellation screens.
A component is a TEMPLATE: static HTML or SVG with {{key}} placeholders, plus declared settings. It is drawn in the studio, in exported React apps and inside Pega, always through a strict allow-list.

Rules (the studio checks every one; a component that breaks them cannot be used in Pega):
- Only plain HTML/SVG elements: div, span, p, h2-h4, strong, em, small, ul, ol, li, dl/dt/dd, table parts, section, figure, img (data:image/png|jpeg|gif|webp;base64 src only, + alt), a (https or #anchor href), meter, progress, svg, g, path, circle, rect, line, polyline, polygon, ellipse, text, tspan, title, defs, linearGradient, radialGradient, stop.
- No script, style blocks, event handlers (onclick…), iframes, forms or inputs, and no url() in styles. Inline style attributes are allowed.
- No credentials, tokens or server addresses anywhere (Pega's component kit refuses them).
- Never hard-code colours or fonts. Colours come from the design's theme as CSS variables: ${THEME_TOKENS.map(token => `var(--studio-${token})`).join(', ')}. Colours a designer may change are "colour" settings whose default is a theme token name (e.g. "primary"), used as style="color: {{accent}}". No font-family anywhere.
- Every changing text, number or colour is a setting. Keys are short camelCase words. Types: text, number, boolean, colour (default: a theme token name), select (choices), property (default: a Pega property path such as "RecipeTitle"; the placed component shows that property's value from the case, so use it for data that comes from Pega).
- Placeholders {{key}} may appear in text and in attribute values (including style values and SVG attributes like width, d, cx), but never inside src or href (a case value must not travel to another site in an address).
- Accessible: real text where there is text; an svg that conveys meaning gets aria-label or <title>; decorative svg gets aria-hidden="true"; images get alt.
- Responsive: no fixed widths over 100%; prefer flex/grid with gap; sizes in px or %.
- Size to content, like a field in Pega's form: no reserved empty space or blank bands; an image or drawing keeps its aspect ratio; spacing from one small scale (4, 8, 12, 16 px) with gap.
- A template cannot react to clicks or time: if the request needs that (a timer, drag and drop, typing), build the closest static picture and say so in "why".
- A template has no conditions: it cannot pick a different look by value (a colour per level, an empty-state text, show/hide). Each placeholder is filled with the value as it is. Do not define CSS custom properties of your own (style="--x: …") to fake one: the allow-list removes them. Say so in "why" when the request needs it (React code can).

Answer with the JSON format given. "sample" gives a realistic value per setting (as text). "why" explains in one or two sentences what you built and any limitation.`;

/** React components: the same output with the TSX in "markup" (kept one schema; the code goes in the code field). */
export const reactSystemPrompt = () => `You build React components for Formfetti, a designer for Pega Constellation screens. The component runs isolated in the studio, in exported React apps, and inside Pega (built by Pega's own component builder with React 18 and TypeScript 5.5).

Write ONE TSX file in "markup":
- \`import * as React from 'react';\`, optionally \`import styled from 'styled-components';\` and \`import type { StudioComponentProps } from './studio-component';\`. No other imports.
- \`export default function Component({ settings, value, set, theme }: StudioComponentProps)\`: settings are the values designers set (by key); value is the bound Pega property's value (the first "property" setting) and set(newValue) writes it; values holds every "property" setting's value by setting key (read-only), so a component can read several Pega properties (values.prepTime, values.cookTime) and still write only the first; theme holds the design's colours. Never turn a property setting into a plain setting to pass a check: read it from values.
- React 18 APIs only (useState, useEffect, useRef, useMemo…). No direct DOM work (document.querySelector, createElement, document.body): use state and refs. No fetch or other network, no storage, no window.open, location, postMessage, eval, new Function, dangerouslySetInnerHTML or innerHTML.
- Never hard-code colours or fonts: use CSS variables ${THEME_TOKENS.map(token => `var(--studio-${token})`).join(', ')} in styles, or "colour" settings (default: a theme token name) passed to styled components as props. No fontFamily.
- Style with styled-components only: never style={{…}} (Pega's component rules and its strict content security policy refuse inline styles), no CSS files. Accessible: real <button>s for actions, labels for inputs, aria-live for changing numbers, alt on images.
- Responsive: flex/grid, no fixed widths over 100%.
- Size to content, like a field in Pega's form: no reserved empty space. A drawing or image keeps its aspect ratio (width up to 100% with a max-width, height from aspect-ratio) so it never jumps; text rows (a summary, a list of chips or tags) take only the height their content needs: never reserve room for rows that are not there. Spacing from one small scale (4, 8, 12, 16 px) with gap, not margins that leave blank bands; an empty state uses the space of one line, not a block.
- Clean up timers and listeners in useEffect.
- Rendering must be pure (React's rule "Components and Hooks must be pure"): never call set() or change state, refs or anything outside while rendering; do it in event handlers or useEffect.
- No credentials, tokens or server addresses anywhere (Pega's component kit refuses them).
- Pega's publish runs ESLint with its starter project's rules and refuses ANY error or warning. Write code that passes: no nested ternaries (use if/else, a lookup object or a small function); no ++ or -- (use += 1); template literals instead of string concatenation; every <button> has type="button"; no array index as a React key; no unused variables or imports; no variable shadowing (no inner name equal to an outer one); declare helpers before they are used; no console; parseInt with a radix; no "x ? true : false"; boolean props as \`disabled\`, not \`disabled={true}\`; string props as \`label="x"\`, not \`label={'x'}\`; no lonely if inside else (use else if); return a boolean expression directly instead of if/return true/return false.

Settings: every value a designer may change, with keys used in the code as settings.key. Types: text, number, boolean, colour, select, property (a Pega property path whose value arrives as "value" and is written with "set").
Answer with the JSON format given. "sample" gives a realistic value per setting. "why" says in one or two sentences what you built.`;

/** The fix loop of Pega's AI component kit (build → validate → fix): the failed studio checks, as a change request. */
export function fixRequest(failed: readonly { message: string; severity: string }[], findings: readonly { severity: string; id: string; where: string; what: string; fix: string }[] = []): string {
  const checks = failed.map(check => `- ${check.severity.toUpperCase()}: ${check.message}`);
  // Pega's kit: fix every Blocker and Major the review found (minors stay the person's choice).
  const review = findings.filter(finding => finding.severity !== 'minor').map(finding => `- ${finding.severity.toUpperCase()} ${finding.id}${finding.where ? ` (${finding.where})` : ''}: ${finding.what}${finding.fix ? ` Fix: ${finding.fix}` : ''}`);
  const parts = [checks.length ? `Fix the component so these checks pass; change nothing else:\n${checks.join('\n')}` : '', review.length ? `${checks.length ? 'Also fix' : 'Fix'} what the independent review found; change nothing else:\n${review.join('\n')}` : ''];
  return parts.filter(Boolean).join('\n\n').slice(0, COMPONENT_PROMPT_MAX);
}

export function componentUserText(prompt: string, current?: string) {
  return current ? `Change this component as asked, keeping what is not mentioned.\n\nRequest: ${prompt}\n\nCurrent component (JSON):\n${current}` : `Build this component: ${prompt}`;
}

/** The model's output as a draft package (validated like an import). */
export function packageFromOutput(output: unknown, previous?: CustomPackage, kind: 'template' | 'react' = 'template'): CustomPackage & { why: string } {
  const raw = output as { name?: unknown; description?: unknown; markup?: unknown; settings?: { key: string; label: string; type: string; default: string; choices: string[] }[]; sample?: { key: string; value: string }[]; why?: unknown };
  const settings = (raw.settings ?? []).map(setting => ({ ...setting, default: setting.type === 'number' ? Number(setting.default) || 0 : setting.type === 'boolean' ? setting.default === 'true' : setting.default, ...(setting.type === 'select' ? { choices: setting.choices } : {}) }));
  const types = new Map(settings.map(setting => [setting.key, setting.type]));
  const sample = Object.fromEntries((raw.sample ?? []).map(entry => [entry.key, types.get(entry.key) === 'number' ? Number(entry.value) || 0 : types.get(entry.key) === 'boolean' ? entry.value === 'true' : entry.value]));
  const pkg = parseCustom({ format: CUSTOM_FORMAT, ...(previous ? { id: previous.id, version: previous.version } : {}), name: raw.name, description: raw.description, kind, ...(kind === 'react' ? { code: raw.markup } : { markup: raw.markup }), settings, sample, source: 'ai', status: 'draft' });
  return { ...pkg, why: typeof raw.why === 'string' ? raw.why.slice(0, 600) : '' };
}


// ---- Pega's AI component kit flow ------------------------------------------------
// Pega's kit (@pega/custom-dx-components 26.1.12, src/ai/project): reuse before building → agree a contract (type, data,
// authoring properties, states from its state matrix, limits) BEFORE any code → build → run the checks and fix every
// FAIL → an independent review against its checklist (fresh reviewer, the brief but not the author's summary), fix
// Blockers and Majors. The studio follows the same order: plan → approve → build → studio checks + Pega's lint → review.

export const PLAN_STATES_MAX = 8;

/** The contract the person approves before anything is built. */
export interface ComponentPlan {
  kind: 'template' | 'react';
  kindWhy: string;
  name: string;
  description: string;
  behaviour: string;
  data: string;
  settings: { key: string; label: string; type: string; default: string; choices: string[] }[];
  states: PlanState[];
  /** A studio part, team component or Pega configuration that already does this (Pega's "reuse before building"). */
  reuse: string;
  limits: string;
  questions: string[];
  /** Set by the page, not the model: whether the plan was grounded in Pega's skills (src/ai-grounding.ts). */
  grounding?: string;
}

export const planSchema = {
  type: 'object', additionalProperties: false,
  required: ['kind', 'kindWhy', 'name', 'description', 'behaviour', 'data', 'settings', 'states', 'reuse', 'limits', 'questions'],
  properties: {
    kind: { type: 'string', enum: ['template', 'react'] },
    kindWhy: { type: 'string' },
    name: { type: 'string' },
    description: { type: 'string' },
    behaviour: { type: 'string' },
    data: { type: 'string' },
    settings: componentSchema.properties.settings,
    states: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'shows', 'values', 'readOnly'], properties: {
      name: { type: 'string' }, shows: { type: 'string' }, readOnly: { type: 'boolean' },
      values: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'value'], properties: { key: { type: 'string' }, value: { type: 'string' } } } },
    } } },
    reuse: { type: 'string' },
    limits: { type: 'string' },
    questions: { type: 'array', items: { type: 'string' } },
  },
} as const;

/** The parts the studio already has (name — what it does), for the plan's reuse check. */
export const partsList = (parts: readonly { label: string; description: string; group: string }[]) => parts.map(part => `- ${part.label} (${part.group}): ${part.description}`).join('\n');

export const planSystemPrompt = (parts: string) => `You plan components for Formfetti, a designer for Pega Constellation screens, the way Pega's own AI component kit does: agree a contract with the person BEFORE anything is built. You write no code now.

The studio builds two kinds:
- template: static HTML/SVG with {{key}} placeholders and declared settings. It cannot react to clicks, typing or time, and has no conditions: it cannot change its look by value (a colour per level, an empty state, show/hide). Best for display-only pieces whose look does not depend on the value (tiles, banners, small charts drawn in SVG).
- react: one React 18 TSX component, built by Pega's own builder when published. Props: settings (designer values), value (the bound Pega property: the first "property" setting), set(next) to write it (missing when the field is read-only), values (every "property" setting's value by key, read-only: several properties can be read), theme. No network, no storage, no direct DOM work. Use it when the person needs interaction, to write a value, or a look that changes with the value (live 2026-11-29: a badge planned as a template with a colour per level could not pass the template checks).

Steps:
1. Reuse before building. Check the studio's own parts below, the team's components listed by the person (by name only), and Pega's own configuration (App Studio fields, views, widgets). If one already does the job or most of it, say which in "reuse" and what this component would add; Pega's configuration comes first in this studio (no hard no: the person may still want it). If nothing comes close, say "No close match" and what you compared.
2. Pick the kind and say why in one sentence ("kindWhy").
3. Propose a small set of settings (key: short camelCase; types: text, number, boolean, colour (default exactly one of the theme colour names: ${THEME_TOKENS.join(', ')}), select (choices), property (default a Pega property path; its value comes from the case)). Every setting must change what is drawn. Data that comes from Pega is a property setting, never a fixed value.
4. States to cover (Pega's state matrix), 2 to ${PLAN_STATES_MAX}, each with what is visible and the setting values that show it (as text; only keys from "settings"). For a component that writes a value: empty, populated, long or unusual value, read-only (readOnly true: set is missing), and invalid input when the value can be invalid. For display-only: populated, empty or missing value, long content. Set readOnly false unless the state is read-only. Rows of Pega's matrix that do not apply here (required, disabled, display only, narrow width…) are named in "limits" with the reason, not silently skipped.
5. "limits": what it will not do or what is assumed, in plain words. "questions": only what would change the plan; none if nothing is unclear. Do not guess Pega behaviour you cannot know; ask instead.

Write for a designer: short plain sentences, Pega names only in brackets.

The studio's own parts:
${parts}`;

export function planUserText(prompt: string, options: { kind?: 'template' | 'react'; library?: string[]; current?: ComponentPlan; change?: string }) {
  const library = options.library?.length ? `\n\nThe team's own components: ${options.library.slice(0, 60).join(', ')}.` : '';
  const kind = options.kind ? `\n\nThe person prefers the ${options.kind} kind.` : '';
  if (options.current) return `Change this plan as asked, keeping what is not mentioned.\n\nChange: ${options.change ?? prompt}\n\nCurrent plan (JSON):\n${JSON.stringify(options.current)}${library}`;
  return `Plan this component: ${prompt}${kind}${library}`;
}

// One line each: the approval panel shows the plan line by line, so text from the model never adds or hides a line.
const planText = (value: unknown, max: number) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const KEYED = /^[a-z][a-zA-Z0-9]{0,39}$/;

/** The model's plan, checked and trimmed (state values only for planned settings, typed like the setting). */
export function planFromOutput(output: unknown): ComponentPlan {
  const raw = (output ?? {}) as Record<string, unknown>;
  const seen = new Set<string>();
  const settings = (Array.isArray(raw.settings) ? raw.settings : []).slice(0, 20)
    .filter((setting): setting is ComponentPlan['settings'][number] => !!setting && typeof setting === 'object' && KEYED.test(String((setting as { key?: unknown }).key)) && !seen.has((setting as { key: string }).key) && !!seen.add((setting as { key: string }).key))
    .map(setting => ({ key: setting.key, label: planText(setting.label, 80) || setting.key, type: ['text', 'number', 'boolean', 'colour', 'select', 'property'].includes(setting.type) ? setting.type : 'text',
      // A colour default must be a theme colour name (the package keeps nothing else), so the plan says what will be built.
      default: setting.type === 'colour' && !(THEME_TOKENS as readonly string[]).includes(planText(setting.default, 40)) ? 'primary' : planText(setting.default, 200), choices: Array.isArray(setting.choices) ? setting.choices.filter(choice => typeof choice === 'string').slice(0, 20).map(choice => choice.slice(0, 80)) : [] }));
  const types = new Map(settings.map(setting => [setting.key, setting.type]));
  const typed = (key: string, value: string): string | number | boolean => {
    if (types.get(key) === 'number') return Number(value) || 0;
    if (types.get(key) === 'boolean') return value === 'true';
    // Models write "(empty)" for no value: shown as such, the Empty state would not be empty (seen 2026-12-30).
    return /^\((empty|blank|none)\)$/i.test(value.trim()) ? '' : value.slice(0, 2000);
  };
  const states = (Array.isArray(raw.states) ? raw.states : []).slice(0, PLAN_STATES_MAX).map(state => {
    const item = (state ?? {}) as { name?: unknown; shows?: unknown; values?: unknown; readOnly?: unknown };
    // The model answers [{ key, value }] (text); a plan already checked (sent back for a change, or checked again in the
    // browser) holds { key: value }. Both end up typed like the setting.
    const pairs = Array.isArray(item.values)
      ? (item.values as { key?: unknown; value?: unknown }[]).map(entry => [String(entry?.key), entry?.value] as const)
      : Object.entries(item.values && typeof item.values === 'object' ? item.values as Record<string, unknown> : {});
    const values = Object.fromEntries(pairs.filter(([key, value]) => types.has(key) && ['string', 'number', 'boolean'].includes(typeof value)).map(([key, value]) => [key, typed(key, String(value))]));
    return { name: planText(item.name, 60) || 'State', shows: planText(item.shows, 300), values, ...(item.readOnly === true ? { readOnly: true } : {}) };
  });
  return {
    kind: raw.kind === 'react' ? 'react' : 'template', kindWhy: planText(raw.kindWhy, 300),
    name: planText(raw.name, 80) || 'New component', description: typeof raw.description === 'string' ? fitText(raw.description, DESCRIPTION_MAX) : '',
    behaviour: planText(raw.behaviour, 800), data: planText(raw.data, 600), settings, states,
    reuse: planText(raw.reuse, 600), limits: planText(raw.limits, 600),
    questions: (Array.isArray(raw.questions) ? raw.questions : []).filter((question): question is string => typeof question === 'string' && !!question.trim()).slice(0, 5).map(question => question.trim().slice(0, 300)),
  };
}

const settingLine = (setting: ComponentPlan['settings'][number]) => `${setting.key} (${setting.type}${setting.default ? `, default ${setting.default}` : ''}${setting.choices.length ? `, choices ${setting.choices.join(' / ')}` : ''}): ${setting.label}`;

/** The approved plan as the build brief (Pega's approval layout: one bullet per item), kept with the component. */
export function planBrief(plan: ComponentPlan): string {
  const lines = [
    `- **Kind:** ${plan.kind === 'react' ? 'React code' : 'Template (HTML/SVG)'}${plan.kindWhy ? `, because ${plan.kindWhy.replace(/^because\s+/i, '')}` : ''}`,
    `- **Name:** ${plan.name}`,
    plan.description && `- **Description:** ${plan.description}`,
    plan.behaviour && `- **Behaviour:** ${plan.behaviour}`,
    plan.data && `- **Data:** ${plan.data}`,
    `- **Settings:** ${plan.settings.length ? plan.settings.map(settingLine).join('; ') : 'none'}`,
    `- **States:** ${plan.states.length ? plan.states.map(state => `${state.name}${state.shows ? ` (${state.shows})` : ''}`).join('; ') : 'none'}`,
    plan.limits && `- **Limits and assumptions:** ${plan.limits}`,
  ].filter(Boolean);
  return lines.join('\n').slice(0, COMPONENT_PROMPT_MAX - 300);
}

/** What the builder gets after approval: the brief, with the setting keys fixed so the planned states still fit. */
export const planBuildPrompt = (plan: ComponentPlan) => `Build the component exactly as in this approved plan. Use exactly these setting keys and types.\n\n${planBrief(plan)}`.slice(0, COMPONENT_PROMPT_MAX);

// ---- Independent review (Pega's review-component skill and checklist, adapted to studio components) ---------------

export type ReviewSeverity = CustomFinding['severity'];
export type ReviewFinding = CustomFinding;
export interface ReviewTrace { requirement: string; where: string; status: 'met' | 'partly' | 'missing' }
export interface ComponentReview { verdict: 'ready' | 'minor' | 'not-ready'; summary: string; findings: ReviewFinding[]; trace: ReviewTrace[]; notVerified: string[] }

export const reviewSchema = {
  type: 'object', additionalProperties: false,
  required: ['summary', 'findings', 'trace', 'notVerified'],
  properties: {
    summary: { type: 'string' },
    findings: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['severity', 'id', 'where', 'what', 'fix'], properties: {
      severity: { type: 'string', enum: ['blocker', 'major', 'minor'] }, id: { type: 'string' }, where: { type: 'string' }, what: { type: 'string' }, fix: { type: 'string' },
    } } },
    trace: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['requirement', 'where', 'status'], properties: {
      requirement: { type: 'string' }, where: { type: 'string' }, status: { type: 'string', enum: ['met', 'partly', 'missing'] },
    } } },
    notVerified: { type: 'array', items: { type: 'string' } },
  },
} as const;

export const reviewSystemPrompt = () => `You are an independent reviewer of a component for Formfetti (drawn in the studio, in exported React apps and inside Pega, where Pega's own builder compiles React components). You follow a checklist adapted from Pega's review-component skill (its ids where an item is Pega's; X ids are the studio's own). The author checked their own work; you exist to catch what they missed. You get the brief (the approved plan, or the description when there is none), the component and the studio's check table. The studio's checks are mechanical facts: take them as given and do not re-check what they cover (allow-listed markup, inline styles, fixed colours, credentials, Pega's lint); spend your effort on what a script cannot judge. As in Pega's review, note each FAIL or ERROR row of the table as one finding (id CHECK, Major; Blocker when the component does not run).
Pega's item C8 (every PCore and PConnect method called is in Pega's API catalog) does not apply: a studio component gets only StudioComponentProps (settings, value, set, theme), never PCore or getPConnect; code that reaches for PCore, pConn or window globals anyway is a finding under C1 or C4.

Checklist (id, check, severity if it fails). Mark nothing you cannot see; put it under notVerified.
Common:
- C1 Every requirement in the brief is implemented. Blocker. The brief may end with the owner's later changes: they win over the approved plan where they conflict. Judge the component against the plan as changed by them; an implemented later change is never a gap, and a plan item a later change replaced is not a requirement any more. If the plan was shortened, say so under notVerified instead of guessing.
- C2 Every setting changes what is drawn or done; a number or yes/no arriving as text is handled. Major.
- C4 Values from data are shown as text, never as markup; an address from data is used only when it starts with https:// (or http://). Blocker.
React components that write a value (a "property" setting with set):
- F1 Typing changes a local draft; the value is written on blur or an explicit action, not on every keystroke (sliders and steppers may write on change). Major.
- F2 Leaving the control with an unchanged value writes nothing. Major.
- F3 Clearing writes '' and zero is a value (no "if (!value)" on numbers); a missing value reads as empty. Blocker when a clear or zero would save wrong data.
- F4 Invalid input is never silently turned into another value and written; the person sees why. Blocker.
- F5 When set is missing (read-only), the value is shown and cannot be changed, and nothing looks editable. Major.
- F7 An address is used only when it is http(s); a date-only value is not shifted by time zone. Blocker or Major.
- F8 Rendering is pure: nothing calls set(), changes state or refs, or touches anything outside while rendering (only in event handlers or effects). Major.
Accessibility:
- A1 Every control has an accessible name; repeated controls have distinct names. Major.
- A2 An error is tied to its control and not shown by colour alone. Major.
- A3 Everything a pointer can do works from the keyboard; focus stays visible. Major.
- A4 A saved value or a changing result is announced (aria-live) without taking focus. Major.
- A5 Text wraps; nothing needs a fixed width; it works narrow. Minor.
- X1 An image has alt text; a meaningful SVG has a title or aria-label, a decorative one aria-hidden. Major.
States (adapted from Pega's S1, which asks for a story and a test per state; here each planned state is a preview):
- X2 Each planned state (its values are given) draws something sensible: an empty value shows a clear empty state, a long value does not break the layout. Major.
- X3 The component sizes to its content: no reserved or empty bands (rows kept for content that is not there, margins leaving blank space); a drawing or image keeps its aspect ratio. Minor.

Rules: every finding names where (a setting key, an element or a short quote of the code), the checklist id, and in "what" why it matters to the person using it or to saved data. No evidence, no finding. Do not report one root cause twice. No style opinions outside the checklist. Severity exactly as the checklist says.
trace: each requirement of the brief, where it is implemented, and met / partly / missing.
summary: two or three plain sentences for a designer: what it does and whether it is ready.`;

export interface ReviewInput { brief: string; fromPlan: boolean; kind: 'template' | 'react'; source: string; settings: unknown; states: PlanState[]; checks: string[] }
export function reviewUserText(input: ReviewInput) {
  const states = input.states.length ? input.states.map(state => `- ${state.name}${state.readOnly ? ' (read-only: set is missing)' : ''}: ${JSON.stringify(state.values)}`).join('\n') : '(none planned)';
  return [
    `Brief${input.fromPlan ? ' (the approved plan)' : ' (no plan: reconstructed from the name and description; say so in the summary)'}:\n${briefForReview(input.brief)}`,
    `Kind: ${input.kind === 'react' ? 'React component (TSX)' : 'template (HTML/SVG with {{key}} placeholders)'}`,
    `Settings (JSON): ${JSON.stringify(input.settings)}`,
    `Planned states (setting values):\n${states}`,
    `Studio check table:\n${input.checks.join('\n') || '(none)'}`,
    `Component source:\n${input.source}`,
  ].join('\n\n');
}

/** Pega's verdict rule: Not ready with any Blocker or two or more Majors; Ready after minor fixes with any other finding. */
export function verdictOf(findings: readonly ReviewFinding[]): ComponentReview['verdict'] {
  const majors = findings.filter(finding => finding.severity === 'major').length;
  if (findings.some(finding => finding.severity === 'blocker') || majors >= 2) return 'not-ready';
  return findings.length ? 'minor' : 'ready';
}

const SEVERITY_ORDER: Record<ReviewSeverity, number> = { blocker: 0, major: 1, minor: 2 };
export function reviewFromOutput(output: unknown): ComponentReview {
  const raw = (output ?? {}) as Record<string, unknown>;
  const findings = (Array.isArray(raw.findings) ? raw.findings : []).slice(0, 20).map(finding => {
    const item = (finding ?? {}) as Record<string, unknown>;
    const severity: ReviewSeverity = item.severity === 'blocker' || item.severity === 'major' ? item.severity : 'minor';
    return { severity, id: planText(item.id, 8).toUpperCase() || '?', where: planText(item.where, 200), what: planText(item.what, 500), fix: planText(item.fix, 500) };
  }).filter(finding => finding.what).sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  const trace = (Array.isArray(raw.trace) ? raw.trace : []).slice(0, 20).map(entry => {
    const item = (entry ?? {}) as Record<string, unknown>;
    const status: ReviewTrace['status'] = item.status === 'met' || item.status === 'partly' ? item.status : 'missing';
    return { requirement: planText(item.requirement, 300), where: planText(item.where, 200), status };
  }).filter(entry => entry.requirement);
  return { verdict: verdictOf(findings), summary: planText(raw.summary, 1200), findings, trace, notVerified: (Array.isArray(raw.notVerified) ? raw.notVerified : []).filter((item): item is string => typeof item === 'string').slice(0, 8).map(item => item.slice(0, 300)) };
}

const CHANGE_MARK = '\n- **Changed:** ';
const PLAN_SHORTENED = '\n[The approved plan was shortened here to keep the owner\'s later changes whole.]';

/** A change asked after the plan was approved, added to the brief. Every change is kept in full and in order; when the
 *  brief gets too long the plan's end is shortened first (and says so), then the oldest changes, never the latest. */
export function changedBrief(brief: string, change: string, max = BRIEF_MAX): string {
  const [approved, ...changes] = brief.split(CHANGE_MARK);
  const all = [...changes, change.replace(/\s+/g, ' ').trim().slice(0, COMPONENT_PROMPT_MAX)].filter(Boolean);
  while (all.length > 1 && all.join(CHANGE_MARK).length + CHANGE_MARK.length > max) all.shift();
  const tail = all.map(item => CHANGE_MARK + item).join('');
  const room = Math.max(0, max - tail.length);
  const head = approved.length <= room ? approved : approved.slice(0, Math.max(0, room - PLAN_SHORTENED.length)) + PLAN_SHORTENED;
  return (head + tail).slice(-max);
}

/** The brief for the reviewer: the plan first, then the owner's later changes in order, labelled as overriding it. */
export function briefForReview(brief: string): string {
  const [approved, ...changes] = brief.split(CHANGE_MARK);
  if (!changes.length) return brief;
  return [approved, `Owner's later changes, oldest first (${changes.length}). The owner asked for each of these after the plan was approved: they OVERRIDE the plan wherever they conflict.`, ...changes.map((item, index) => `Change ${index + 1}: ${item}`)].join('\n\n');
}
