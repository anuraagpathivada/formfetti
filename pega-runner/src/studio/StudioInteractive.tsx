// Interactive studio components as real controls inside Pega (published form templates): tabs switch, sections open,
// slides move, menus open, dialogs and popovers open and close. Buttons, menu items, quick links and dialog buttons do
// what the design says (user's choice, 2026-11-23): open a link in a new tab, run one of the case's own Pega actions
// (opened by Pega in a modal, like its Actions menu; Pega decides who may run it), or open a case by its ID.
// A target is written as "https://…", "action:<action ID>" or "case:<case ID>".
// Shipped as text by scripts/sync-runtime.mjs (src/runtime/studio-interactive-source.ts) and built by Pega's component
// builder: it must pass Pega's publish lint as it is.
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import styled from 'styled-components';
import { Button, Lightbox, Link, MenuButton, Tabs, Text } from '@pega/cosmos-react-core';

export const INTERACTIVE_KINDS = ['tabs', 'accordion', 'carousel', 'tree', 'popover', 'dialog', 'toast', 'lightbox', 'menubutton', 'button', 'link', 'quicklinks', 'video', 'search'];

export interface InteractiveSpec { kind: string; text: string; detail: string; options: Record<string, unknown> }
type Json = Record<string, any>;
interface PConnect { getValue?: (path: string, ...rest: unknown[]) => unknown; getActionsApi?: () => any; [name: string]: unknown }

const pcore = (): any => (window as unknown as { PCore?: any }).PCore;
const lines = (text: string) => String(text ?? '').split('\n').map(line => line.trim()).filter(Boolean);
const parts = (line: string) => line.split('|').map(part => part.trim());
// Layout and frames as styled-components (Pega's component check refuses inline styles). Lines take the text colour
// (currentColor), so they follow the application's theme in light and dark.
const frame = 'border: 0.0625rem solid color-mix(in srgb, currentColor 25%, transparent); border-radius: 0.5rem;';
const Stack = styled.div`display: flex; flex-direction: column; gap: 0.5rem;`;
const WideStack = styled.div`display: flex; flex-direction: column; gap: 0.75rem;`;
const Row = styled.div`display: flex; align-items: center; gap: 0.5rem;`;
const CenterRow = styled(Row)`justify-content: center;`;
const EndRow = styled(Row)`justify-content: flex-end;`;
const SpreadRow = styled(Row)`justify-content: space-between;`;
const WrapRow = styled(Row)`flex-wrap: wrap;`;
const Panel = styled.div`${frame} padding: 0.75rem;`;
const Slide = styled(Panel)`text-align: center; padding: 1.5rem;`;
const Section = styled.details`${frame} padding: 0.75rem;`;
const SectionTitle = styled.summary`cursor: pointer; font-weight: 600;`;
const Spaced = styled.div`margin-top: 0.5rem;`;
const TreeList = styled.ul`list-style: none; margin: 0; padding-left: 1rem;`;
const Branch = styled.summary`cursor: pointer;`;
const NativeDialog = styled.dialog`${frame} margin: auto; padding: 1.25rem; max-width: 30rem; background: Canvas; color: CanvasText;`;
const Anchor = styled.div`position: relative; display: inline-block;`;
const PopoverPanel = styled(Panel)`position: absolute; z-index: 10; margin-top: 0.25rem; min-width: 15rem; background: Canvas; color: CanvasText;`;
const ToastBox = styled(Panel)`display: flex; align-items: flex-start; gap: 0.75rem;`;
const Grow = styled.div`flex: 1;`;
const Picture = styled.img`max-width: 100%; border-radius: 0.5rem;`;
const Shown = styled(Picture)`display: block; margin: auto; max-height: 40rem;`;
const Page = styled.object`display: block; width: 100%; height: 40rem; ${frame}`;
const Player = styled.video`width: 100%; border-radius: 0.5rem;`;
const LinkGrid = styled.div`display: grid; gap: 0.5rem; grid-template-columns: repeat(auto-fill, minmax(11.25rem, 1fr));`;
const SearchBox = styled.input`${frame} padding: 0.375rem 0.625rem; flex: 1;`;
const StepRow = styled.ol`list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 1rem; align-items: center;`;
const StepColumn = styled.ol`list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.75rem;`;
const StepItem = styled.li`display: flex; align-items: center; gap: 0.5rem;`;
const StepMark = styled.span`display: inline-flex; align-items: center; justify-content: center; width: 1.75rem; height: 1.75rem; border-radius: 50%; border: 0.125rem solid color-mix(in srgb, currentColor 30%, transparent); font-weight: 600; font-size: 0.8125rem; &[data-state='current'] { border-color: currentColor; } &[data-state='done'] { background: color-mix(in srgb, currentColor 15%, transparent); }`;
const Hidden = styled.span`position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap;`;
const ClickArea = styled.div`cursor: pointer; border-radius: 0.5rem; &:hover { filter: brightness(0.97); } &:focus-visible { outline: 0.125rem solid currentColor; outline-offset: 0.125rem; }`;

/** What a click does: a link, a case action, a case to open, or nothing. */
export interface Target { type: 'link' | 'action' | 'case' | 'record' | 'none'; value: string }
export function targetOf(text: string): Target {
  const value = String(text ?? '').trim();
  if (/^https:\/\/[^\s]+$/i.test(value)) return { type: 'link', value };
  if (/^record:$/i.test(value)) return { type: 'record', value: '' };
  const match = /^(action|case):\s*([A-Za-z0-9_.\- ]+)$/i.exec(value);
  if (match) return { type: match[1].toLowerCase() as 'action' | 'case', value: match[2].trim() };
  return { type: 'none', value: '' };
}

/** The record a clicked part sits in (a record layout's row or record) and how that layout reads it. */
export interface RecordOrigin { row?: Record<string, unknown>; page?: string; mode?: string }
/** The data page and keys that open a record's own page in Pega (Pega's catalog: pcore-rest-data-details.md
 *  DataTypeUtils). One record: the layout's own page data page, its keys from getDataPageKeys. A row of a list: the
 *  lookup data page of the row's class (getLookUpDataPage) with its parameters (getLookUpDataPageInfo, "@P .X" = the
 *  row's X). Undefined when Pega cannot name the page or a key has no value. */
export function recordPageOf(origin: RecordOrigin): { page: string; params: Record<string, unknown> } | undefined {
  const row = origin.row;
  const types = pcore()?.getDataTypeUtils?.();
  if (!row || !types) return undefined;
  const params: Record<string, unknown> = {};
  let page = '';
  try {
    if (origin.mode === 'single' && origin.page) {
      page = origin.page;
      const keys: unknown = types.getDataPageKeys?.(page);
      for (const key of Array.isArray(keys) ? keys as Array<{ keyName?: string; linkedField?: string }> : []) if (key?.keyName) params[key.keyName] = row[key.linkedField || key.keyName];
    } else {
      const type = String(row.pxObjClass ?? row.classID ?? '');
      page = type ? String(types.getLookUpDataPage?.(type) ?? '') : '';
      const info = (type ? types.getLookUpDataPageInfo?.(type) : undefined) as { parameters?: Record<string, unknown> } | undefined;
      for (const [name, from] of Object.entries(info?.parameters ?? {})) params[name] = row[String(from).replace(/^@P\s*\./, '')];
    }
  } catch { return undefined; }
  const values = Object.values(params);
  if (!page || !values.length || values.some(value => value === undefined || value === null || value === '')) return undefined;
  return { page, params };
}

/** Opens a record's own Pega page (Open this record); what to tell the person when it cannot open here. Its own function
 * so runTarget stays inside Pega's lint limit (sonarjs/cognitive-complexity 45), which refuses any publish over it. */
function openRecord(pConnect: PConnect | undefined, origin?: RecordOrigin): string {
  const actions = pConnect?.getActionsApi?.();
  if (!actions?.showData) return 'This works inside Pega only.';
  // The studio's runner (Pega's React SDK) cannot draw Pega's record page: there showData replaced the open step and
  // drew nothing (default container) or an empty "Edit Record" dialog with a Submit button (modal container); seen
  // live 2026-12-22 on 26.1 (M-15001). So the runner says where the record opens and leaves the step as it is.
  if (typeof document !== 'undefined' && document.documentElement.dataset.formfettiSdkRunner === '1') return 'This record opens on its own page in the Work Portal: the runner cannot show Pega\'s record pages.';
  if (!origin?.row) return 'Open this record works on a part inside a record layout.';
  const opened = recordPageOf(origin);
  if (!opened) return 'Pega names no page that opens this record: give its data type a record lookup data page (Data type → Settings → Default data sources; for an external source tick "Is this page used for alternate key storage?") and make sure the record has a key value.';
  // Pega's documented way to show a record's own page (catalog pconnect-actions-api.md: showData).
  // Pega reports a record it cannot open itself.
  void Promise.resolve(actions.showData('pyDetails', opened.page, opened.params)).catch(() => undefined);
  return '';
}

/** Runs a target as the signed-in user. Returns what to tell the person when it cannot run here ('' when it ran). */
export function runTarget(target: Target, _label: string, pConnect: PConnect | undefined, origin?: RecordOrigin): string {
  if (target.type === 'record') return openRecord(pConnect, origin);
  if (target.type === 'link') {
    window.open(target.value, '_blank', 'noopener,noreferrer');
    return '';
  }
  if (target.type === 'none') return '';
  const actions = pConnect?.getActionsApi?.();
  const caseInfoId = pcore()?.getConstants?.()?.CASE_INFO?.CASE_INFO_ID;
  let caseKey = '';
  try { caseKey = String((caseInfoId && pConnect?.getValue?.(caseInfoId)) ?? ''); } catch { caseKey = ''; }
  if (!actions) return 'This works inside Pega only.';
  if (target.type === 'action') {
    if (!caseKey) return 'Case actions work on an open case.';
    // While the case is being created (its first steps run in a dialog), a case action would replace that dialog and
    // lose the step (seen live on 26.1.1): Pega offers no Actions menu there either.
    let context = '';
    try { context = String((pConnect as { getContextName?: () => string } | undefined)?.getContextName?.() ?? ''); } catch { context = ''; }
    // The same refusal inside a case action's own modal (a design that opens in a modal, Design.opensIn): not seen live
    // what Pega does there, so it is not tried.
    if (/modal/i.test(context)) return 'Case actions open on the case page, not from inside a dialog (such as the steps that create the case, or another case action).';
    // As Pega's own Actions menu opens it (React SDK CaseViewActionsMenu): the case's available action entry spread in,
    // containerName 'modal', type 'express'. Pega titles the dialog with the entry's name (constellation-core reads
    // actionName from options.name); with the ID alone it titled Edit details "Create <case type>" whether type was
    // 'Express' or 'Case' (live 2026-11-28, 26.1.1). Pega's Actions menu offers only the case's available actions and
    // the open step its own: an ID in neither opened Pega's dialog with "The requested action … could not be found"
    // and no way to close it (live 2026-11-29, RC-17003), so it is refused here. Lists that cannot be read: by its ID.
    let available: unknown = [];
    let steps: unknown = [];
    try {
      const info = pcore()?.getConstants?.()?.CASE_INFO;
      available = info?.AVAILABLEACTIONS ? pConnect?.getValue?.(info.AVAILABLEACTIONS) : [];
      steps = pConnect?.getValue?.('caseInfo.assignments');
    } catch { available = []; }
    const entry = Array.isArray(available) ? available.find((item: { ID?: string }) => item?.ID === target.value) : undefined;
    const stepActions = Array.isArray(steps) ? steps.flatMap((step: { actions?: Array<{ ID?: string }> }) => (Array.isArray(step?.actions) ? step.actions : [])) : [];
    if (!entry && Array.isArray(available) && available.length > 0 && !stepActions.some(item => item?.ID === target.value)) {
      return `This case does not offer the action ${target.value}.`;
    }
    actions.openLocalAction(target.value, { ...(entry ?? {}), containerName: 'modal', type: 'express' });
    return '';
  }
  // A case ID such as "RC-44" opens with the open case's work pool prefix; a full key is used as it is. Pega needs
  // the case's class to open it (an empty class made the portal leave the page, seen live): read it through DX first.
  const key = target.value.includes(' ') ? target.value : `${caseKey.split(' ')[0]} ${target.value.toUpperCase()}`;
  if (!key.trim() || key.startsWith(' ')) return 'Open a case first, or give the case\'s full key.';
  const options = { method: 'GET', body: '', headers: {}, withoutDefaultHeaders: false };
  pcore().getRestClient().invokeCustomRestApi(`/api/application/v2/cases/${encodeURIComponent(key)}?viewType=none`, options as unknown, '')
    .then((response: any) => {
      const info = response?.data?.data?.caseInfo ?? {};
      actions.openWorkByHandle(String(info.ID ?? key), String(info.caseTypeID ?? ''));
    }, () => undefined);
  return '';
}

/** What an action did: ran (ok) or not, with the reason. A toast set to show "after an action" shows it. */
export interface ActionResult { ok: boolean; label: string; message: string }
/** The event a result goes out on through Pega's pub/sub (PCore.getPubSubUtils(): publish(type, payload); subscribe(type,
 *  callback, id) and unsubscribe(type, id), the argument order Pega's own React SDK components use, e.g. ListView's
 *  'update-advanced-search-selections'), so a toast in another component on the page hears it too. */
export const ACTION_RESULT_EVENT = 'constellation-studio-action-result';
const resultListeners = new Set<(result: ActionResult) => void>();
/** Tells the page's toasts what an action did: through Pega's pub/sub inside Pega, else within this component. */
export function announce(result: ActionResult): void {
  const pubsub = pcore()?.getPubSubUtils?.();
  if (pubsub?.publish) { try { pubsub.publish(ACTION_RESULT_EVENT, result); return; } catch { /* below */ } }
  resultListeners.forEach(listener => listener(result));
}
/** Runs a target and tells the page's toasts what happened ('' = ran, else the reason). */
export function runAndTell(target: Target, label: string, pConnect: PConnect | undefined, origin?: RecordOrigin): string {
  const note = runTarget(target, label, pConnect, origin);
  if (target.type !== 'none') announce({ ok: !note, label, message: note });
  return note;
}
/** The last action result while `on` (a toast shown after actions), null before the first one. */
function useActionResult(on: boolean): [ActionResult | null, () => void] {
  const id = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const [result, setResult] = useState<ActionResult | null>(null);
  useEffect(() => {
    if (!on) return undefined;
    const listener = (next: ActionResult) => setResult({ ...next });
    const pubsub = pcore()?.getPubSubUtils?.();
    const name = `studio-toast-${id}`;
    if (pubsub?.subscribe && pubsub?.publish) {
      try {
        pubsub.subscribe(ACTION_RESULT_EVENT, listener, name);
        return () => { try { pubsub.unsubscribe?.(ACTION_RESULT_EVENT, name); } catch { /* gone */ } };
      } catch { /* below */ }
    }
    resultListeners.add(listener);
    return () => { resultListeners.delete(listener); };
  }, [on, id]);
  return [result, () => setResult(null)];
}
/** The open case's key (caseInfo.ID), '' outside a case. */
function openCaseKey(pConnect: PConnect | undefined): string {
  const caseInfoId = pcore()?.getConstants?.()?.CASE_INFO?.CASE_INFO_ID;
  try { return String((caseInfoId && pConnect?.getValue?.(caseInfoId)) ?? ''); } catch { return ''; }
}
/** A DX API v2 read through Pega's own rest client (Pega signs it). */
async function dxRead(path: string): Promise<any> {
  const options = { method: 'GET', body: '', headers: {}, withoutDefaultHeaders: false };
  const response = await pcore().getRestClient().invokeCustomRestApi(`/api/application/v2/${path}`, options as unknown, '');
  return response?.data ?? {};
}
/** The first list in a DX answer (ancestors come nested under a name; as StudioCaseLive.tsx reads them). */
const firstList = (value: unknown): Json[] => {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  const found = Object.values(value as Json).find(item => Array.isArray(item));
  return Array.isArray(found) ? found : [];
};

function Note({ text }: { text: string }) {
  return text ? <Text variant='secondary' role='status'>{text}</Text> : null;
}

function TabsView({ spec }: { spec: InteractiveSpec }) {
  // Unique ids per widget: Cosmos tabs point at a panel with the id "<tab id>-panel" (aria-controls).
  const base = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const tabs = lines(spec.detail).map((line, index) => { const [name = '', body = ''] = parts(line); return { id: `${base}t${index}`, name, body }; });
  const [current, setCurrent] = useState(`${base}t0`);
  const open = tabs.find(tab => tab.id === current) ?? tabs[0];
  if (!open) return null;
  return <WideStack>
    <Tabs tabs={tabs.map(tab => ({ id: tab.id, name: tab.name }))} currentTabId={open.id} onTabClick={setCurrent} />
    <div role='tabpanel' id={`${open.id}-panel`} aria-labelledby={open.id}><Text>{open.body || spec.text}</Text></div>
  </WideStack>;
}

function AccordionView({ spec }: { spec: InteractiveSpec }) {
  const sections = lines(spec.detail).map(line => { const [title = '', body = ''] = parts(line); return { title, body: body || spec.text }; });
  return <Stack>
    {sections.map(section => <Section key={section.title}>
      <SectionTitle>{section.title}</SectionTitle>
      <Spaced><Text>{section.body}</Text></Spaced>
    </Section>)}
  </Stack>;
}

function CarouselView({ spec }: { spec: InteractiveSpec }) {
  const slides = lines(spec.detail).map(line => { const [title = '', caption = ''] = parts(line); return { title, caption }; });
  const [index, setIndex] = useState(0);
  const count = slides.length;
  useEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (spec.options.autoplay !== true || count < 2 || still) return undefined;
    const timer = setInterval(() => setIndex(at => (at + 1) % count), 5000);
    return () => clearInterval(timer);
  }, [spec.options.autoplay, count]);
  if (!count) return null;
  const slide = slides[index % count];
  return <Stack>
    <Text variant='h3'>{spec.text}</Text>
    <Slide aria-live='polite'>
      <Text variant='h3'>{slide.title}</Text>
      <Text variant='secondary'>{slide.caption}</Text>
    </Slide>
    <CenterRow>
      {spec.options.arrows !== false && <Button variant='simple' label='Previous slide' icon onClick={() => setIndex(at => (at + count - 1) % count)}>‹</Button>}
      {spec.options.dots !== false && <Text variant='secondary'>{`${(index % count) + 1} of ${count}`}</Text>}
      {spec.options.arrows !== false && <Button variant='simple' label='Next slide' icon onClick={() => setIndex(at => (at + 1) % count)}>›</Button>}
    </CenterRow>
  </Stack>;
}

interface TreeNode { text: string; children: TreeNode[] }
function treeOf(detail: string): TreeNode[] {
  const root: TreeNode = { text: '', children: [] };
  const stack: { depth: number; node: TreeNode }[] = [{ depth: -1, node: root }];
  for (const line of lines(detail)) {
    const depth = /^>+/.exec(line)?.[0].length ?? 0;
    const node: TreeNode = { text: line.replace(/^>+\s*/, ''), children: [] };
    while (stack.length > 1 && stack[stack.length - 1].depth >= depth) stack.pop();
    stack[stack.length - 1].node.children.push(node);
    stack.push({ depth, node });
  }
  return root.children;
}
function TreeBranch({ nodes, open }: { nodes: TreeNode[]; open: boolean }) {
  return <TreeList>
    {nodes.map(node => <li key={node.text}>
      {node.children.length ? <details open={open}><Branch>{node.text}</Branch><TreeBranch nodes={node.children} open={open} /></details> : <Text>{node.text}</Text>}
    </li>)}
  </TreeList>;
}
function TreeView({ spec }: { spec: InteractiveSpec }) {
  return <nav aria-label={spec.text}>
    <Text variant='h3'>{spec.text}</Text>
    <TreeBranch nodes={treeOf(spec.detail)} open={spec.options.expanded === true} />
  </nav>;
}

/** A native dialog: Escape and the close button close it; focus returns to the button that opened it. */
function Dialog({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return <NativeDialog ref={ref} aria-label={title} onClose={onClose}>
    <WideStack>{children}</WideStack>
  </NativeDialog>;
}

function DialogView({ spec, pConnect }: { spec: InteractiveSpec; pConnect: PConnect | undefined }) {
  const [body = '', buttons = 'Confirm|Cancel', target = ''] = lines(spec.detail);
  const [primary = 'Confirm', secondary = 'Cancel'] = parts(buttons);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const confirm = () => { setNote(runAndTell(targetOf(target), primary, pConnect)); setOpen(false); };
  return <div>
    <Button variant='secondary' onClick={() => setOpen(true)}>{spec.text}</Button>
    <Dialog title={spec.text} open={open} onClose={() => setOpen(false)}>
      <Text variant='h3'>{spec.text}</Text>
      <Text>{body}</Text>
      <EndRow>
        <Button variant='secondary' onClick={() => setOpen(false)}>{secondary}</Button>
        <Button variant='primary' onClick={confirm}>{primary}</Button>
      </EndRow>
    </Dialog>
    <Note text={note} />
  </div>;
}

function PopoverView({ spec }: { spec: InteractiveSpec }) {
  const [open, setOpen] = useState(false);
  return <Anchor>
    <Button variant='simple' aria-expanded={open} onClick={() => setOpen(value => !value)}>{spec.text}</Button>
    {open && <PopoverPanel role='dialog' aria-label={spec.text}>
      {lines(spec.detail).map(line => <div key={line}><Text>{line}</Text></div>)}
      <Spaced><Button variant='secondary' onClick={() => setOpen(false)}>Close</Button></Spaced>
    </PopoverPanel>}
  </Anchor>;
}

/** The designed toast. Shown (options.show): always; after an action on the page ("action": the design's words when it
 *  ran, the reason when it could not); or only when an action could not run ("failure"). × dismisses it. */
function ToastView({ spec }: { spec: InteractiveSpec }) {
  const show = String(spec.options?.show ?? 'always');
  const [shown, setShown] = useState(true);
  const [result, clear] = useActionResult(show !== 'always');
  const failed = !!result && !result.ok;
  if (show === 'always' && !shown) return null;
  if (show !== 'always' && !result) return null;
  if (show === 'failure' && !failed) return null;
  const detail = failed && result?.message ? result.message : spec.detail;
  return <ToastBox role={failed ? 'alert' : 'status'}>
    <Grow><Text variant='h4' status={failed ? 'error' : undefined}>{spec.text}</Text><Text variant='secondary'>{detail}</Text></Grow>
    <Button variant='simple' label='Dismiss' icon onClick={() => { setShown(false); clear(); }}>×</Button>
  </ToastBox>;
}

const imageOf = (value: string) => (/^https:\/\/[^\s"'<>]+$/i.test(value) ? value : '');
/** Picture files among a case's attachments, by their name (DX cases/{ID}/attachments: ID, name/fileName, type). */
const PICTURE = /\.(png|jpe?g|gif|webp|bmp)$/i;
const PDF = /\.pdf$/i;
const fileNameIn = (file: Json) => String(file.fileName ?? file.name ?? '');
/** A PDF's base64 text as an address of this page (the browser's PDF viewer takes no long data: address). */
function pdfAddress(content: string): string {
  const text = atob(content);
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index);
  return URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
}
const pictureType = (name: string) => { const ext = (PICTURE.exec(name)?.[1] ?? 'png').toLowerCase(); return ext === 'jpg' ? 'jpeg' : ext; };
/** The open case's picture attachments (as the attachments widget lists them); each picture's content is read when it
 *  is opened (DX attachments/{ID} answers the file as base64 text, as the widget's download reads it). */
/** The event StudioCaseLive's announceAttachments publishes (its ATTACHMENTS_CHANGED; the runtimes ship as separate files). */
const ATTACHMENTS_CHANGED = 'StudioAttachmentsChanged';
/** Counts up when a file is added to this case elsewhere on the page. */
function useAnnounced(caseKey: string): number {
  // Read again when an attachments part or upload on the page adds a file (StudioCaseLive announceAttachments publishes
  // 'StudioAttachmentsChanged'; Pega fires no event of its own): the lightbox missed a picture added on the same step
  // (live 2026-11-30, RC-17004).
  const [tick, setTick] = useState(0);
  const listenerId = useId().replace(/[^A-Za-z0-9_-]/g, '');
  useEffect(() => {
    const pubsub = caseKey ? pcore()?.getPubSubUtils?.() : null;
    if (!pubsub?.subscribe) return undefined;
    const name = `studio-lightbox-${listenerId}`;
    try {
      pubsub.subscribe(ATTACHMENTS_CHANGED, (payload: unknown) => {
        const announced = String((payload as { caseID?: unknown } | undefined)?.caseID ?? '');
        if (!announced || announced === caseKey) setTick(value => value + 1);
      }, name);
    } catch { return undefined; }
    return () => { try { pubsub.unsubscribe?.(ATTACHMENTS_CHANGED, name); } catch { /* gone with the page */ } };
  }, [caseKey, listenerId]);
  return tick;
}
/** The address a file shows at; '' when Pega's answer is not a file. */
async function fileAddress(file: Json): Promise<string> {
  const content = String(await dxRead(`attachments/${encodeURIComponent(String(file.ID))}`) ?? '').trim();
  if (!/^[A-Za-z0-9+/=\s]+$/.test(content)) return '';
  const plain = content.replace(/\s/g, '');
  return PDF.test(fileNameIn(file)) ? pdfAddress(plain) : `data:image/${pictureType(fileNameIn(file))};base64,${plain}`;
}
const letGo = (urls: string[]) => urls.filter(url => url.startsWith('blob:')).forEach(url => URL.revokeObjectURL(url));
function useCasePictures(on: boolean, pConnect: PConnect | undefined, pdf = false) {
  const caseKey = on ? openCaseKey(pConnect) : '';
  const [files, setFiles] = useState<Json[] | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const tick = useAnnounced(caseKey);
  useEffect(() => {
    if (!caseKey || !pcore()) return undefined;
    let active = true;
    dxRead(`cases/${encodeURIComponent(caseKey)}/attachments`).then(data => {
      const list: Json[] = Array.isArray(data?.attachments) ? data.attachments : [];
      if (active) setFiles(list.filter(file => file.type !== 'URL' && (PICTURE.test(fileNameIn(file)) || (pdf && PDF.test(fileNameIn(file))))));
    }, () => { if (active) setFiles([]); });
    return () => { active = false; };
  }, [caseKey, tick, pdf]);
  // Each file is read once (also while a read is under way); a failed or unusable read is remembered ('' = failed).
  const asked = useRef(new Set<string>());
  // PDF addresses hold the whole file in memory: they go when the part goes.
  const held = useRef<string[]>([]);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; letGo(held.current); held.current = []; asked.current.clear(); };
  }, []);
  const load = (file: Json) => {
    const id = String(file.ID ?? '');
    if (!id || asked.current.has(id)) return;
    asked.current.add(id);
    fileAddress(file).catch(() => '').then(url => {
      if (!here.current) { letGo([url]); return; }
      held.current.push(url);
      setUrls(known => ({ ...known, [id]: url }));
    });
  };
  const shots = (files ?? []).map(file => ({ id: String(file.ID ?? ''), caption: String(file.name ?? file.fileName ?? ''), url: urls[String(file.ID ?? '')] ?? '', failed: urls[String(file.ID ?? '')] === '', file }));
  return { live: !!caseKey, loaded: files !== null, shots, load };
}
/** What the lightbox says while a picture is not shown. */
function pictureNote(live: boolean, failed: boolean): string {
  if (!live) return 'No picture for this item yet.';
  return failed ? 'This picture could not be read.' : 'Loading the picture…';
}
interface Shot { id: string; caption: string; url: string; failed: boolean; file: Json }
/** The format decides which viewer Pega opens; it does not know webp, which the browser shows like any picture. */
const formatOf = (file: Json) => (/\.([a-z0-9]+)$/i.exec(fileNameIn(file))?.[1] ?? '').toLowerCase().replace('webp', 'png');
/** Saves a file that was read already, under its own name. */
function saveShot(shot: Shot | undefined) {
  if (!shot?.url) return;
  const link = document.createElement('a');
  link.href = shot.url;
  link.download = fileNameIn(shot.file) || 'attachment';
  link.click();
}
/** One file in the page: a picture, or a PDF in the browser's own viewer (with a way out where the browser has none). */
function ShownFile({ shot }: { shot: Shot }) {
  if (!shot.url) return <Text variant='secondary' role='status'>{shot.failed ? 'This file could not be read.' : 'Loading the file…'}</Text>;
  if (!PDF.test(fileNameIn(shot.file))) return <Shown src={shot.url} alt={shot.caption} />;
  return <Page key={shot.id} data={shot.url} type='application/pdf' aria-label={shot.caption}>
    <Text>This PDF cannot be shown here. Download it to read it.</Text>
  </Page>;
}
/** The case's pictures and PDFs: in Pega's own viewer over the page, or in the page beside the form. */
function CaseFiles({ title, shots, load, inPage }: { title: string; shots: Shot[]; load: (file: Json) => void; inPage: boolean }) {
  const [chosen, setChosen] = useState('');
  const index = shots.findIndex(shot => shot.id === chosen);
  const shown = inPage ? shots[Math.max(index, 0)] : undefined;
  const shownId = shown?.id ?? '';
  useEffect(() => { if (shown) load(shown.file); }, [shownId]);
  return <Stack>
    <Text variant='h3'>{title}</Text>
    <WrapRow role='group' aria-label={title}>
      {shots.map(shot => <Button key={shot.id} variant={!inPage || shot.id === shownId ? 'secondary' : 'simple'} aria-pressed={inPage ? shot.id === shownId : undefined} onClick={() => setChosen(shot.id)}>{shot.caption}</Button>)}
    </WrapRow>
    {shown && <ShownFile shot={shown} />}
    {shown?.url && <div><Button variant='link' onClick={() => saveShot(shown)}>Download</Button></div>}
    {/* Pega's viewer counts by place and reads its start once: a list that changed while it is open starts it again at the same file. */}
    {!inPage && index >= 0 && <Lightbox
      key={shots.map(shot => shot.id).join('|')}
      items={shots.map(shot => ({ id: shot.id, name: shot.caption, description: shot.caption, src: shot.url || null, format: formatOf(shot.file), error: shot.failed }))}
      defaultIndex={index}
      onNavigate={id => { const next = shots.find(shot => shot.id === id); if (next) { setChosen(next.id); load(next.file); } }}
      onItemDownload={id => saveShot(shots.find(shot => shot.id === id))}
      onAfterClose={() => setChosen('')}
    />}
  </Stack>;
}
function LightboxView({ spec, pConnect }: { spec: InteractiveSpec; pConnect: PConnect | undefined }) {
  const withPdf = spec.options.files === 'pictures and PDFs';
  const inPage = spec.options.opens === 'in the page';
  const attached = useCasePictures(String(spec.options.from ?? '') === 'attachments', pConnect, withPdf);
  const designed = lines(spec.detail).map(line => { const [caption = '', url = ''] = parts(line); return { id: caption, caption, url: imageOf(url), file: {} as Json }; });
  const shots = attached.live ? attached.shots : designed;
  const [open, setOpen] = useState(-1);
  const shot = shots[open];
  // Opening a picture reads its file (only then: a case may hold many).
  const show = (index: number) => { setOpen(index); const next = shots[index]; if (attached.live && next) attached.load(next.file); };
  if (attached.live && attached.loaded && !shots.length) return <Stack><Text variant='h3'>{spec.text}</Text><Text variant='secondary'>{withPdf ? 'No pictures or PDFs attached to this case yet.' : 'No pictures attached to this case yet.'}</Text></Stack>;
  if (attached.live && (withPdf || inPage)) return <CaseFiles title={spec.text} shots={attached.shots} load={attached.load} inPage={inPage} />;
  return <Stack>
    <Text variant='h3'>{spec.text}</Text>
    <WrapRow>
      {shots.map((item, index) => <Button key={item.id} variant='secondary' onClick={() => show(index)}>{item.caption}</Button>)}
    </WrapRow>
    <Dialog title={shot?.caption ?? spec.text} open={!!shot} onClose={() => setOpen(-1)}>
      {shot?.url ? <Picture src={shot.url} alt={shot.caption} /> : <Text variant='secondary'>{pictureNote(attached.live, !!shot && 'failed' in shot && shot.failed === true)}</Text>}
      <Text>{shot?.caption ?? ''}</Text>
      <SpreadRow>
        <Button variant='simple' onClick={() => show((open + shots.length - 1) % shots.length)}>Previous</Button>
        <Button variant='secondary' onClick={() => setOpen(-1)}>Close</Button>
        <Button variant='simple' onClick={() => show((open + 1) % shots.length)}>Next</Button>
      </SpreadRow>
    </Dialog>
  </Stack>;
}

function MenuView({ spec, pConnect }: { spec: InteractiveSpec; pConnect: PConnect | undefined }) {
  const items = lines(spec.detail).map((line, index) => { const [label = '', target = ''] = parts(line); return { id: `m${index}`, label, target: targetOf(target) }; });
  const [note, setNote] = useState('');
  const variant = ['primary', 'secondary', 'simple'].includes(String(spec.options.variant)) ? String(spec.options.variant) as 'primary' | 'secondary' | 'simple' : 'secondary';
  const pick = (id: string) => {
    const item = items.find(entry => entry.id === id);
    if (!item) return;
    setNote(item.target.type === 'none' ? `"${item.label}" has no action yet.` : runAndTell(item.target, item.label, pConnect));
  };
  return <div>
    <MenuButton text={spec.text} variant={variant} menu={{ items: items.map(item => ({ id: item.id, primary: item.label })), onItemClick: pick }} />
    <Note text={note} />
  </div>;
}

function ButtonView({ spec, pConnect }: { spec: InteractiveSpec; pConnect: PConnect | undefined }) {
  const [note, setNote] = useState('');
  const target = targetOf(spec.detail);
  const variant = String(spec.options.variant ?? '') === 'secondary' ? 'secondary' : 'primary';
  return <div>
    <Button type='button' variant={variant} disabled={target.type === 'none'} onClick={() => setNote(runAndTell(target, spec.text, pConnect))}>{spec.text}</Button>
    <Note text={note} />
  </div>;
}

function LinkView({ spec, pConnect }: { spec: InteractiveSpec; pConnect: PConnect | undefined }) {
  const target = targetOf(spec.detail);
  const [note, setNote] = useState('');
  if (target.type === 'link') return <Link href={target.value} target='_blank'>{spec.text}</Link>;
  return <div>
    <Button variant='link' disabled={target.type === 'none'} onClick={() => setNote(runAndTell(target, spec.text, pConnect))}>{spec.text}</Button>
    <Note text={note} />
  </div>;
}

function QuickLinksView({ spec, pConnect }: { spec: InteractiveSpec; pConnect: PConnect | undefined }) {
  const links = lines(spec.detail).map(line => { const [label = '', description = '', target = ''] = parts(line); return { label, description, target: targetOf(target) }; });
  const [note, setNote] = useState('');
  return <Stack as='nav' aria-label={spec.text}>
    {spec.text && <Text variant='h3'>{spec.text}</Text>}
    <LinkGrid>
      {links.map(link => <Panel key={link.label}>
        <Button variant='link' disabled={link.target.type === 'none'} onClick={() => setNote(runAndTell(link.target, link.label, pConnect))}>{link.label}</Button>
        <Text variant='secondary'>{link.description}</Text>
      </Panel>)}
    </LinkGrid>
    <Note text={note} />
  </Stack>;
}

function VideoView({ spec }: { spec: InteractiveSpec }) {
  const url = String(spec.detail ?? '').trim();
  if (!/^https:\/\/[^\s"'<>]+\.(mp4|webm|ogg)(\?[^\s"'<>]*)?$/i.test(url)) return <Text variant='secondary'>{`${spec.text}: add the address of an .mp4, .webm or .ogg file to play it here.`}</Text>;
  return <Player src={url} controls={spec.options.controls !== false} aria-label={spec.text} />;
}

/** Search opens a case by its ID. */
function SearchView({ spec, pConnect }: { spec: InteractiveSpec; pConnect: PConnect | undefined }) {
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const submit = () => {
    const id = value.trim();
    // No example ID: a prefix this app does not use would mislead (live 2026-12-23).
    if (!/^[A-Za-z]+-\d+$/.test(id)) { setNote('Enter a case ID: letters, a dash and a number.'); return; }
    setNote(runAndTell({ type: 'case', value: id }, id, pConnect));
  };
  // Not a <form>: inside Pega's own form, Enter would submit Pega's form (seen live: the portal left the page).
  return <Row role='search' aria-label={spec.text}>
    <SearchBox aria-label={spec.text} placeholder={!spec.detail || /^Case ID, for example C-1001$/.test(spec.detail.trim()) ? 'Case ID' : spec.detail} value={value} onChange={event => setValue(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); submit(); } }} />
    <Button variant='secondary' type='button' onClick={submit}>Open</Button>
    <Note text={note} />
  </Row>;
}


/** Breadcrumb and stepper are live when bound (the studio's liveNavigationOf, the same rule): a breadcrumb of the case
 *  hierarchy or with targets on its lines, a stepper of the case's stages or with its position in a property. */
export function liveNavigation(spec: { kind: string; detail: string; options: Record<string, unknown> }): boolean {
  const from = String(spec.options?.from ?? 'fixed');
  if (spec.kind === 'breadcrumb') return from === 'hierarchy' || lines(spec.detail).some(line => /\|\s*(https:\/\/\S+|(action|case):\s*\S+)\s*$/i.test(line));
  if (spec.kind === 'stepper') return from === 'stages' || (from === 'property' && /^[A-Za-z_][\w.]{0,120}$/.test(String(spec.options?.positionProperty ?? '').trim().replace(/^\./, '')));
  return false;
}
interface Crumb { label: string; target: Target }
/** A breadcrumb: fixed lines ("Label | target", the last is where you are) or the open case's hierarchy: its parent
 *  cases (DX cases/{ID}/ancestors, as the case hierarchy widget reads them), each opening its case, then the case. */
function BreadcrumbView({ spec, pConnect }: { spec: InteractiveSpec; pConnect: PConnect | undefined }) {
  const hierarchy = String(spec.options.from ?? '') === 'hierarchy';
  const caseKey = hierarchy ? openCaseKey(pConnect) : '';
  const [family, setFamily] = useState<Crumb[] | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!caseKey || !pcore()) return undefined;
    let active = true;
    const id = encodeURIComponent(caseKey);
    Promise.all([dxRead(`cases/${id}/ancestors`).then(firstList, () => []), dxRead(`cases/${id}?viewType=none`)]).then(([ancestors, opened]) => {
      if (!active) return;
      const info: Json = opened?.data?.caseInfo ?? opened?.caseInfo ?? {};
      const parents: Crumb[] = ancestors.map(item => ({ label: String(item.name ?? item.ID ?? ''), target: { type: 'case', value: String(item.ID ?? '') } as Target })).filter(crumb => crumb.label);
      setFamily([...parents, { label: String(info.name ?? info.businessID ?? caseKey), target: { type: 'none', value: '' } }]);
    }, () => { if (active) setFamily([{ label: caseKey, target: { type: 'none', value: '' } }]); });
    return () => { active = false; };
  }, [caseKey]);
  const fixed: Crumb[] = lines(spec.detail).map(line => { const [label = '', target = ''] = parts(line); return { label, target: targetOf(target) }; });
  // On an open case the hierarchy is drawn only once read (never the design's sample lines as if they were real).
  if (hierarchy && caseKey && !family) return null;
  const crumbs = hierarchy && family ? family : fixed;
  return <nav aria-label={spec.text || 'Breadcrumb'}>
    <WrapRow as='ol' role='list'>
      {crumbs.map((crumb, index) => {
        const last = index === crumbs.length - 1;
        if (last) return <li key={crumb.label} aria-current='page'><Text>{crumb.label}</Text></li>;
        return <li key={crumb.label}>
          {crumb.target.type === 'none' ? <Text variant='secondary'>{crumb.label}</Text> : <Button variant='link' onClick={() => setNote(runTarget(crumb.target, crumb.label, pConnect))}>{crumb.label}</Button>}
          <Text variant='secondary' aria-hidden='true'> / </Text>
        </li>;
      })}
    </WrapRow>
    <Note text={note} />
  </nav>;
}

interface Step { name: string; done: boolean; current: boolean }
function stateOf(step: Step): string {
  if (step.current) return 'current';
  return step.done ? 'done' : 'next';
}
/** Pega's own stage list: alternate stages only while active (react-sdk-components Stages.js getFilteredStages). */
function stagesOf(stages: unknown, current: string): Step[] {
  const list: Json[] = Array.isArray(stages) ? stages : [];
  return list.filter(stage => stage.type !== 'Alternate' || stage.visited_status === 'active')
    .map(stage => ({ name: String(stage.name ?? ''), done: stage.visited_status === 'completed', current: String(stage.ID ?? stage.id ?? '') === current }));
}
/** A stepper: the open case's stages with the current one (Pega's store: CASE_INFO.STAGES / STAGEID, as Pega's Stages
 *  reads STAGEID; else DX cases/{ID} like the stages widget), or the designed steps at the position a number property
 *  holds (1 = first). */
function StepperView({ spec, pConnect }: { spec: InteractiveSpec; pConnect: PConnect | undefined }) {
  const fromStages = String(spec.options.from ?? '') === 'stages';
  const info = pcore()?.getConstants?.()?.CASE_INFO ?? {};
  const read = (path: unknown): unknown => { try { return typeof path === 'string' && path ? pConnect?.getValue?.(path) : undefined; } catch { return undefined; } };
  const stored = fromStages ? stagesOf(read(info.STAGES), String(read(info.STAGEID) ?? '')) : [];
  const caseKey = fromStages && !stored.length ? openCaseKey(pConnect) : '';
  const [loaded, setLoaded] = useState<Step[]>([]);
  useEffect(() => {
    if (!caseKey || !pcore()) return undefined;
    let active = true;
    dxRead(`cases/${encodeURIComponent(caseKey)}?viewType=none`).then(opened => {
      const caseInfo: Json = opened?.data?.caseInfo ?? opened?.caseInfo ?? {};
      if (active) setLoaded(stagesOf(caseInfo.stages, String(caseInfo.stageID ?? '')));
    }, () => undefined);
    return () => { active = false; };
  }, [caseKey]);
  let steps: Step[];
  if (fromStages) steps = stored.length ? stored : loaded;
  else {
    const property = String(spec.options.positionProperty ?? '').trim().replace(/^\./, '');
    const position = Math.round(Number(read(`.${property}`)) || 0);
    steps = lines(spec.detail).map((name, index) => ({ name, done: index + 1 < position, current: index + 1 === position }));
  }
  if (!steps.length) return <Text variant='secondary'>{fromStages ? 'Stages show on an open case.' : 'No steps.'}</Text>;
  const vertical = spec.options.orientation === 'vertical';
  const Steps = vertical ? StepColumn : StepRow;
  return <Steps aria-label={spec.text || 'Steps'}>
    {steps.map((step, index) => <StepItem key={step.name} aria-current={step.current ? 'step' : undefined}>
      <StepMark data-state={stateOf(step)} aria-hidden='true'>{step.done ? '✓' : index + 1}</StepMark>
      <Text variant={step.current ? 'h4' : 'secondary'}>{step.name}</Text>
      {step.done && <Hidden>(done)</Hidden>}
    </StepItem>)}
  </Steps>;
}

const VIEWS: Record<string, (props: { spec: InteractiveSpec; pConnect: PConnect | undefined }) => ReactNode> = {
  tabs: TabsView, accordion: AccordionView, carousel: CarouselView, tree: TreeView, popover: PopoverView, dialog: DialogView,
  toast: ToastView, lightbox: LightboxView, menubutton: MenuView, button: ButtonView, link: LinkView, quicklinks: QuickLinksView,
  video: VideoView, search: SearchView, breadcrumb: BreadcrumbView, stepper: StepperView,
};

/** "{.Property}" in a component's text or lines is the open case's value: labels, tab text, menu items and targets
 * (e.g. "case:{.RelatedCaseID}") can come from the case. */
export function fillCase(text: string, pConnect: PConnect | undefined): string {
  return String(text ?? '').replace(/\{\.[A-Za-z_][\w.]*\}/g, (found: string) => {
    try {
      const value = pConnect?.getValue?.(`.${found.slice(2, -1)}`);
      if (value === undefined || value === null || typeof value === 'object') return '';
      return /^\d{4}-\d{2}-\d{2}T/.test(String(value)) ? new Date(String(value)).toLocaleString() : String(value);
    } catch { return ''; }
  });
}

/** One interactive component. getPConnect is Pega's (its typedefs differ between 25.1 and 26.1, so taken loosely). */
export function StudioInteractive({ spec, getPConnect }: { spec: InteractiveSpec; getPConnect?: () => any }) {
  const pConnect: PConnect | undefined = getPConnect ? getPConnect() : undefined;
  const View = VIEWS[spec.kind];
  if (!View) return null;
  const filled = { ...spec, text: fillCase(spec.text, pConnect), detail: fillCase(spec.detail, pConnect) };
  return <div data-studio-interactive={spec.kind}><View spec={filled} pConnect={pConnect} /></div>;
}

/** A whole part that runs a target when clicked (a metric, a card without controls, a hero's call to action): the part
 * is drawn as designed inside; Enter and Space work like a click. Same targets and rules as buttons. */
export function StudioClick({ target, label, getPConnect, record, recordPage, recordMode, children }: { target: string; label: string; getPConnect?: () => any; record?: Record<string, unknown>; recordPage?: string; recordMode?: string; children: ReactNode }) {
  const pConnect: PConnect | undefined = getPConnect ? getPConnect() : undefined;
  const [note, setNote] = useState('');
  const run = () => setNote(runAndTell(targetOf(fillCase(target, pConnect)), label, pConnect, { row: record, page: recordPage, mode: recordMode }));
  return <div>
    <ClickArea role='button' tabIndex={0} aria-label={label ? fillCase(label, pConnect) : undefined} onClick={run}
      onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); run(); } }}>{children}</ClickArea>
    <Note text={note} />
  </div>;
}

/** The targets a design names (for the publish dialog: what each click will do). */
export const targetsIn = (spec: Json): Target[] => lines(String(spec.detail ?? '')).map(line => targetOf(parts(line).pop() ?? ''));
