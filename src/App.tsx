import { firstThree } from './basics-first';
import { ProjectsHome } from './ProjectsHome';
import { MyWork } from './MyWork';
import { groupReleases, parsePins, PINS_KEY, RECENT, recentDesigns, togglePin } from './my-work';
import type { WorkTab } from './my-work';
import { designProjects, listConnections, moveDesign, projectKey, projectName } from './projects';
import { HOME_SHOWN_KEY } from './projects-events';
import { applyPresentation, presentationOn, setPresentation, shownServer, subscribePresentation } from './presentation.ts';
import { CatalogInput, PlaceholderTextarea } from './CatalogInput';
import { catalogMatch, choicesFromLabel, propertyMatchText } from './property-match.ts';
import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, DragEvent, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, CheckCircle2,
  ChevronDown, ChevronRight, CircleHelp, Columns3, Copy, Download, Eye,
  FileCode2, FolderOpen, EyeOff, Lock, LockOpen, Clipboard, ClipboardPaste, Scissors, AlignHorizontalJustifyStart, AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd, AlignVerticalJustifyStart, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignHorizontalSpaceAround, AlignVerticalSpaceAround, ZoomIn, ZoomOut, Play, BoxSelect, Heading, Layers, LayoutDashboard,
  LayoutTemplate, Maximize2, Monitor, PanelTop, Plus,
  Plug, Redo2, Search, ShieldCheck, Smartphone, Sparkles, Square,
  Tag, Tablet, Text, Trash2, Undo2, Upload, X, Minus, ChartNoAxesColumn,
  MoveVertical, StretchVertical, AlignStartVertical, AlignCenterVertical, AlignEndVertical, RotateCcw,
  TextCursorInput, ListChecks, ChevronsUpDown, CalendarDays, SquareCheck, ToggleRight, CircleDot, SlidersHorizontal,
  PanelsTopLeft, SquareDashed, ListCollapse, Table2, CircleUserRound, History as HistoryIcon, TriangleAlert, Loader, Palette, Info, Gauge, Wand2,
  ScrollText, LogOut, Signpost } from 'lucide-react';
import { PanelTabs, SectionHead } from './SectionHead';
import { HelpTip } from './HelpTip';
import type { LucideIcon } from 'lucide-react';
import { StudioChat } from './runtime/StudioChat';
import { StudioFold } from './runtime/StudioFold';
import { FOLD_CSS, foldOf } from './closed-sections';
import { chatFields, chatNodes, chatSpec } from './chat';
import { StudioWidget } from './runtime/StudioWidgets';
import { boundDynamicKinds, dynamicKinds, widgetColors, widgetSpec } from './widgets';
import { hidesTyping, htmlInputType, inputTypeOf, isNumericInput } from './field-types';
import { Sensitive } from './Sensitive';
import { kindRequirement, meets, requirementNote, requirementsOf } from './pega-requirements';
import { levelHelp, levelIn, partLevel, propertyPartHelp, propertyPartKinds } from './pega-support';
import type { PartLevel } from './pega-support';
import { InspectorLevel, LevelFilter, LevelMark } from './PartLevel';
import { reportedPatch } from './pega-detect';
import { PartPicture, SIMPLE_GROUPS, SIMPLE_KINDS } from './PartPictures';
import { CanvasTools } from './CanvasTools';
import { lineChoice, ownLine, placeAt, placeNear, sideBySide, typedOnPage } from './canvas-edit';
import type { Side } from './canvas-edit';
import { ClickTarget } from './ClickTarget';
import { BehaviourSwitches } from './BehaviourSwitches';
import { MessageSquareWarning, Lightbulb, Share2, ALargeSmall, ScanSearch } from 'lucide-react';
import { FeedbackDialog } from './FeedbackDialog';
import { auditConstellation, auditElement, drawn } from './a11y-run';
import type { AuditFinding } from './a11y';
import { ShareDialog } from './ShareDialog';
import { PegaOverview } from './PegaOverview';
import { rememberError, watchErrors } from './feedback';
import { logActivity } from './activity-log';
import { ActivityLog, useActivity } from './ActivityLog';
import { DocsHelper } from './DocsHelper';
import { keepActivity } from './activity-store';
import { shipActivity } from './activity-ship';
import { listenToRunners } from './runner-trace';
import { Keyboard, PanelRight, UserRound, Link2 as ReferenceIcon, PilcrowSquare, Hash, SquareMenu, AppWindow, BellRing, MessageSquareText, Images, Rows3, ListFilter, Headset, PhoneIncoming, Mail, Bot, SquareCheckBig, Shapes, Puzzle, Timer, Hourglass, Signature, MessagesSquare, CircleCheckBig, CircleAlert, Network, Smile, Link2, BookOpen, PlugZap, Database, Moon, Sun, Users, Workflow, Sheet, ChartColumnBig, TrendingUp, List, SquareKanban, Calendar, GalleryHorizontal, Image as ImageIcon, MapPin, Video, ChevronsRight, Ellipsis, ListOrdered, ArrowLeftRight, Star, FileUp, Tags, ToggleLeft, ScanLine, Mic, ShieldAlert, PanelRightOpen, Inbox, GitCommitHorizontal, PanelLeft, Pencil, Package, Terminal, Briefcase, Signpost as StagesIcon, ListTodo, MessageSquare, Paperclip, FileText, ListTree, CircleGauge, LayoutGrid, Megaphone } from 'lucide-react';
import { singleNodeDesign } from './flow.ts';
import { storyMarkdown, storyText } from './story.ts';
import { tokensCss, tokensJson } from './design-tokens.ts';
import { displayAsKey, ownFieldOf } from './pega-dx.ts';
import { displayAsFieldKinds } from './pega-fields.ts';
import { listDesigns, saveDesign, loadStoredDesign, isStoredShell, isStoredPage, publishedTemplates, publishRecords, deleteDesign, openInitial, rawDesign, storedSample, listVersions, commitVersion, deleteVersion, copyVersions, diffSummary, designKey, backfillOrigins, markRedesigns, renameDesign as renameStoredDesign, storedOrigin } from './store';
import type { DesignMeta, Version } from './store';
import { dxIssueList, lastFieldsPublish, publishedLook, startMode, usedForLabel, usedForOf, withUsedFor } from './publish-kinds';
import { headingLevelLabel, headingLevels, headingTag, type HeadingLevel } from './heading-level';
import { MAX_DESIGN_JSON, choiceParts, defaultOptions, isPegaOption, lookOf, optionSchema, pair, richMarkup, scaleOf, withinScale } from './rich';
import type { OptionValue } from './rich';
import { PegaConnect, liveProject, loadConfig, loadSavedConnection, pegaSession } from './PegaConnect';
import { getCatalog, showCatalogFor, subscribeCatalog } from './pega-catalog';
import { onlineErrorReporter } from './error-reporting';
import { PegaError, patchOf, runnerLaunch, runnerOrigin, setProxyAuth } from './pega';
import { canvasKey, canvasLayers, caseKeyClass, caseKeyFor, caseValueAt, caseValues, caseValuesFor, caseValuesVersion, contentWithView, fieldShownValue, forgetCaseValues, rememberCaseValues, subscribeCaseValues } from './case-values';
// Dialogs that are only needed on demand load as separate chunks.
const FromFigma = lazy(() => import('./FromFigma').then(module => ({ default: module.FromFigma })));
const OwnToolScreens = lazy(() => import('./OwnToolScreens').then(module => ({ default: module.OwnToolScreens })));
const PublishTemplate = lazy(() => import('./PublishTemplate').then(module => ({ default: module.PublishTemplate })));
const DxExport = lazy(() => import('./DxExport').then(module => ({ default: module.DxExport })));
const DxWorkbench = lazy(() => import('./DxWorkbench').then(module => ({ default: module.DxWorkbench })));
const FlowEditor = lazy(() => import('./FlowEditor').then(module => ({ default: module.FlowEditor })));
const CustomComponentDialog = lazy(() => import('./CustomComponentDialog').then(module => ({ default: module.CustomComponentDialog })));
const AiAssist = lazy(() => import('./AiAssist').then(module => ({ default: module.AiAssist })));
const Account = lazy(() => import('./Account').then(module => ({ default: module.Account })));
import { cloudEnabled, currentSession, friendlyError, initials, issueRunnerTicket, putRunnerPayload, sessionKnown, subscribeSession } from './cloud';
import { DOCS_URL, HOSTED } from './HostedGate';
import type { Space } from './cloud';
import { activeSpace, canEditSpace, uniqueName } from './scope';
import { importDeviceWork, pendingImport, startSync, subscribeSync, syncStatus, unsynced } from './sync';
import { leaveSpaces, settleSpace, signOutAndLeave, switchSpace } from './spaces';
import { holdLock, lockMessage, lockSnapshot, retryLock, subscribeLocks } from './locks';
import { CloudHistory } from './CloudHistory';

import { TrashPanel } from './TrashPanel';
import { SavedComponentsPanel } from './SavedComponentsPanel';
import { LibraryPanel } from './LibraryPanel';
import { PublishedComponentsPanel } from './PublishedComponentsPanel';
import type { PublishRecord } from './publish-kinds';
import { libraryApproved, listLibrary, unapprovedCodeQuestion } from './component-library';
import { listComponents } from './saved-components';
import { renderCustom, themeStyle, valuesOf } from './custom-components';
import { ReactSandbox } from './ReactSandbox';
import type { CustomPackage } from './custom-components';
import { AuditSection, ChecksPanel, loadDisabledRules, saveDisabledRules } from './ChecksPanel';
import type { AuditState } from './ChecksPanel';
import { applyAllAutofixes, checkDesign, issuesFor, summarize } from './guidelines';
import type { Issue } from './guidelines';
import { exportReactApp } from './react-export';
import { libraries, libraryInfo, librariesFor } from './libraries';
import type { Library } from './libraries';
import { CommandPalette } from './CommandPalette';
import ConstellationFrame from './ConstellationFrame';
import { EvidencePanel } from './EvidencePanel';
import { previewOrigin, previewPayload, studioCss } from './constellation-preview';
import { NEEDS_PEGA, needsPega } from './pega-parts';
import { answerPreviews, pegaRoot } from './preview-pass';
import { DataSourcePanel } from './DataSourcePanel';
import { RecordSourcePanel } from './RecordSourcePanel';
import { RECORD_KINDS, fillScoped, inRecordLayout, isRecordLayout, parseSample, recordScalarAt } from './record-source';
import { boundDisplayHelp, boundDisplayKinds } from './pega-bound-display';
import { appShellOf, flowSteps, linkedRedesignIds, loadFlows, stepVersions, viewIdForDesign } from './flow';
import { designInFlow, loadJourney, neighbourScreen, saveJourney } from './case-journey';
import type { CasePlace } from './case-journey';
import { exportFlowApp, flowDesignIds } from './flow-export';
import type { CaseFlow } from './flow';
import { isBindable, resolveParameters, snapshot } from './data-source';
import type { BindableKind } from './data-source';
import { DxApi, caseInfoOf } from './dx-api';
import type { Command } from './CommandPalette';
import { alignBoxes, applyPositions, findFreeSpot, fitInside, contrastGrade, contrastRatio, distributeBoxes, duplicateMany, nudge, parseClipboard, pasteInto, removeMany, serializeClipboard, sharedFreeParent, snapToGuides, topLevel } from './editing';
import type { AlignMode, Box, Guides } from './editing';
import { strToU8, zipSync } from 'fflate';
import { designFromFile } from './import-file';
import { screensOf } from './form-sections';
import { detailLabels, textLabels, toneKinds, valueLabels } from './inspector-labels';
import { freeWidth, DESIGN_WIDTH, freeName, freeStackCss, columnTemplate,
  catalogue, containers, createDesign, createNode, exportBlueprint, findNode,
  flatten, insertNode, isContainer, kinds, moveNode, parentOf, placeFree, freeHeight, parseDesign,
  reorderNode, updateNode, MIN_HEIGHT, MIN_WIDTH,
  exportReactSdk, fieldKinds, groups, lines, propertyName, tableRows, tones,
  buttonVariants, badgeVariantList, libraryOf, runPayload, exportSdkStarter, isRich, templates, usedForValues,
  PEGA_MODAL_WIDTH, opensInOf, withOpensIn, pegaGroupHeading,
} from './studio';
import { resolveTheme, themeCss, themes } from './themes';
import { ColorField, TextOption } from './InspectorFields';
import { canvasHooks, fontHref, gradientBox, gradientValue, neutralStyle, normalizeStyle, parseGradient, readableOnGradient, styleCss } from './style';
import { GradientField } from './StyleEditor';
import { BackgroundPicture } from './BackgroundPicture';
import { contrastOnPicture, pictureBehind, pictureKinds, textOnPicture, withPicture, withoutPicture } from './picture-background';
import { LookPanel } from './LookPanel';
import { blockContextFor, sections } from './sections';
import { MenuItemsEditor } from './MenuItemsEditor';
import { AppPreviewBar, AppPreviewPage, huePreviewLook, lookCss, menuPagesOf, pageForTarget, previewLookDark, sampleCaseName } from './AppPreview';
import type { AppPage, PreviewLook } from './AppPreview';
import { catalogCaseTypes, isShellDesign, isShellFrame, shellAreaOf, shellFrameLayout, shellScreenHeight, shellTemplates } from './shell-templates';
/** The canvas draws a shell design's areas as the app's frame (menu, header, work area, right pane). */
const shellFrameClass = (node: StudioNode) => { if (!isShellFrame(node)) return ''; const { side, right } = shellFrameLayout(node); return ` shell-frame ${side ? 'shell-frame-side' : 'shell-frame-top'}${right ? ' shell-frame-right' : ''}`; };
import { fxClasses, fxTooltip } from './interaction';
import { InteractionEditor } from './InteractionEditor';
import { RulesEditor } from './RulesEditor';
import { BrandMark } from './BrandMark';
import { inspectorChips } from './inspector-chips';
import { describeCondition, fieldWarning, ruleState, valueProblem, whenRuleName } from './rules';
import type { RuleField } from './RulesEditor';
import { BackupPanel } from './BackupPanel';
import { afterTeamFolder, TeamFolderPanel } from './TeamFolderPanel';
import { currentLimits, noRoomFor, refreshLimits, subscribeLimits } from './limits';
import { WorkFilePanel } from './WorkFilePanel';
import { ProfileMenu } from './ProfileMenu';
import { Tour } from './Tour';
import { tourDue, tourSeen } from './tour-steps';
import { sampleDue } from './sample-case';
import { backupNow, designCount, listBackups, restoreBackup, snapshotEntries } from './backup';
import type { ThemeSettings } from './themes';
import { Accordion, Avatar, Badge, Button, Card, Checkbox, Input, Label, Progress, RadioGroup, Select, Separator, Slider, Switch, Table, Tabs, Textarea, alertVariants, cn } from './ui';
import type { Align, Design, Kind, NodePatch, StudioNode, TemplateId, Tone, UsedFor } from './studio';
import { writeStored, writeStoredJson } from './storage';
import { useHistory } from './history';
import { usePersistentState } from './usePersistentState';
import { DOCK_TABS, EDITOR_LAYOUT_KEY, parseEditorLayout, type DockTab, type EditorLayout, type RightTab } from './editor-layout.ts';
import './layout-new.css';
import './my-work.css';
import './tactile.css';
import { PegaListPreview, pegaListOf } from './PegaListPreview';
// The hosted /pega proxy needs the studio session (the local dev proxy drops the header).
setProxyAuth(() => currentSession()?.access_token);

/** Built for the hosted studio (scripts/build-hosted.mjs): local-only features (backups to disk) are off. */

const PANELS_KEY = 'constellation-studio.panels.v2';
const LAYER_KEY = 'constellation-studio.layers.';
const CLIPBOARD_KEY = 'constellation-studio.clipboard.v1';
/** Editor-only layer flags (not part of the design, never exported). */
interface LayerState { locked: string[]; hidden: string[] }
function loadLayerState(id: string): LayerState {
  try {
    const value = JSON.parse(localStorage.getItem(LAYER_KEY + id) ?? '{}');
    const list = (items: unknown) => Array.isArray(items) ? items.filter((item): item is string => typeof item === 'string') : [];
    return { locked: list(value.locked), hidden: list(value.hidden) };
  } catch { return { locked: [], hidden: [] }; }
}
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl+';
const DRAG_TYPE = 'application/x-constellation-studio';
const icons: Record<Kind, LucideIcon> = {
  row: Columns3, column: Layers, free: SquareDashed, card: PanelTop, conversation: MessagesSquare, region: LayoutTemplate, spacer: MoveVertical,
  heading: Heading, text: Text, metric: ChartNoAxesColumn, badge: Tag,
  button: Square, divider: Minus,
  input: TextCursorInput, textarea: ListChecks, select: ChevronsUpDown, date: CalendarDays, checkbox: SquareCheck,
  switch: ToggleRight, radio: CircleDot, slider: SlidersHorizontal, tabs: PanelsTopLeft, accordion: ListCollapse,
  table: Table2, avatar: CircleUserRound, timeline: HistoryIcon, alert: TriangleAlert, progress: Loader,
  datatable: Sheet, chart: ChartColumnBig, gauge: Gauge, stat: TrendingUp, list: List, kanban: SquareKanban, calendar: Calendar,
  carousel: GalleryHorizontal, image: ImageIcon, map: MapPin, video: Video, breadcrumb: ChevronsRight, pagination: Ellipsis,
  stepper: ListOrdered, search: Search, range: ArrowLeftRight, rating: Star, fileupload: FileUp, tags: Tags,
  togglegroup: ToggleLeft, skeleton: ScanLine, empty: Inbox, custom: Puzzle,
  kbd: Keyboard, casepreview: PanelRight, inlineedit: Pencil, classification: ShieldAlert, relatedcontent: PanelRightOpen, selecteditems: ListChecks, richtext: PilcrowSquare, userref: UserRound, location: MapPin, reference: ReferenceIcon,
  link: Link2, confirmation: CircleCheckBig, errorstate: CircleAlert, stakeholders: Users, casehierarchy: Network, articles: BookOpen, guidance: Sparkles, sentiment: Smile, icon: Shapes, counter: Hash, menubutton: SquareMenu, dialog: AppWindow, toast: BellRing, popover: MessageSquareText, lightbox: Images, fieldgroups: Rows3, filters: ListFilter, interaction: Headset, callpop: PhoneIncoming, mailcompose: Mail, aicoach: Bot, multiselect: ListChecks, checkboxgroup: SquareCheckBig, timer: Timer, countdown: Hourglass, signature: Signature, ranking: ListOrdered,
  casesummary: Briefcase, stages: StagesIcon, todo: ListTodo, pulse: MessageSquare, attachments: Paperclip, details: FileText, relatedcases: Link2,
  hero: Megaphone, tree: ListTree, progressring: CircleGauge, quicklinks: LayoutGrid, appnav: PanelLeft,
};
const badgeVariant: Record<Tone, 'secondary' | 'default' | 'success' | 'warning' | 'destructive'> = { neutral: 'secondary', purple: 'default', green: 'success', amber: 'warning', red: 'destructive' };
type ResizeMode = 'right' | 'bottom' | 'corner' | 'move' | 'marginTop' | 'marginBottom' | 'padding' | 'gap';
const sizeLabels: Record<string, string> = { x: 'X', y: 'Y', w: 'W', height: 'H', marginTop: 'Above', marginBottom: 'Below', padding: 'Padding', gap: 'Gap' };
const alignSelf: Record<Align, string> = { stretch: 'stretch', start: 'flex-start', center: 'center', end: 'flex-end' };
const alignIcons: Record<Align, LucideIcon> = { stretch: StretchVertical, start: AlignStartVertical, center: AlignCenterVertical, end: AlignEndVertical };
const CHROME_KEY = 'constellation-studio.chrome';
/** Size of the studio's own interface (not the canvas): chrome.css scales it with --ui-zoom. */
const UI_SIZE_KEY = 'constellation-studio.ui-size';
const UI_SIZES = [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large'], ['xlarge', 'Extra large']] as const;
type UiSize = typeof UI_SIZES[number][0];
/** Preview renderer: 'constellation' (Pega's Cosmos components via the runner) or 'studio' (the canvas). */
const PREVIEW_ENGINE_KEY = 'constellation-studio.preview-engine';
type PreviewEngine = 'constellation' | 'studio';
const LIVE_KEY = 'constellation-studio.live';
const TEST_VALUES_KEY = 'constellation-studio.testvalues';
type Device = 'full' | 'wide' | 'desktop' | 'tablet' | 'mobile' | 'utility' | 'modal';
const VIEW_KEY = (id: string) => `constellation-studio.view.${id}`;
function loadView(id: string): { device: Device; zoom: number | 'fit' } | null {
  try {
    const value = JSON.parse(localStorage.getItem(VIEW_KEY(id)) ?? 'null');
    if (!value || !['full', 'wide', 'desktop', 'tablet', 'mobile', 'utility', 'modal'].includes(value.device)) return null;
    // Since 2026-12-22 a design opens fitted to the screen (Full): a view remembered before then on the old Desktop
    // default moves to Full once; one chosen after (v 2) stays as chosen.
    if (value.v !== 2 && value.device === 'desktop') value.device = 'full';
    const zoom = value.zoom === 'fit' || (typeof value.zoom === 'number' && value.zoom >= 25 && value.zoom <= 200) ? value.zoom : 'fit';
    return { device: value.device, zoom };
  } catch { return null; }
}
function saveView(id: string, view: { device: Device; zoom: number | 'fit' }) { writeStoredJson(VIEW_KEY(id), { ...view, v: 2 }); }
/** Fixed artboard widths so a design renders the same on any screen; the canvas zooms to fit instead of reflowing. */
const GROUPS_KEY = 'constellation-studio.panel-groups';
/** utility = what Pega 26.1 gives a widget in the case page's Utilities panel (400 px panel, 16 px padding; measured live 2026-11-19). */
/** modal = the content area of Pega's modal for a screen that opens as a case action (PEGA_MODAL_WIDTH in studio-model.ts:
 *  measured from the 26.1 React SDK's own code; the Work Portal's width still needs a live measurement). */
/** Artboard widths. Full has none of its own: it takes the canvas's whole width (at least the desktop width), to see how
 *  a page uses a big screen; Wide is a common large laptop screen. The design's own layout width stays DESIGN_WIDTH. */
const DEVICE_WIDTH = { full: DESIGN_WIDTH, wide: 1440, desktop: DESIGN_WIDTH, tablet: 768, mobile: 390, utility: 368, modal: PEGA_MODAL_WIDTH } as const;
/** A design's artboard when nothing is remembered for it: Pega's modal for a screen that opens in one. */
// An App shell opens on the wide artboard (its menu, work area and right pane need the width), fitted to the canvas.
const firstDevice = (design: Design): Device => {
  if (opensInOf(design) === 'modal') return 'modal';
  if (window.matchMedia('(max-width: 767px)').matches) return 'mobile';
  return isShellFrame(design.root) ? 'wide' : 'full';
};
function useMedia(query: string) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatch(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return match;
}
const PANEL_LIMITS = { library: [216, 480], inspector: [264, 520] } as const;
const PANEL_DEFAULTS = { library: 232, inspector: 280 } as const;
function loadPanels() {
  try {
    const saved = JSON.parse(localStorage.getItem(PANELS_KEY) ?? '{}');
    return {
      library: Math.min(PANEL_LIMITS.library[1], Math.max(PANEL_LIMITS.library[0], Number(saved.library) || PANEL_DEFAULTS.library)),
      inspector: Math.min(PANEL_LIMITS.inspector[1], Math.max(PANEL_LIMITS.inspector[0], Number(saved.inspector) || PANEL_DEFAULTS.inspector)),
    };
  } catch { return { ...PANEL_DEFAULTS }; }
}
type Modal = 'home' | 'export' | 'deploy' | 'dx' | 'api' | 'pega' | 'help' | 'rename' | 'versions' | 'ai' | 'account' | 'custom' | 'feedback' | 'share' | 'overview' | null;
declare const __STUDIO_VERSION__: string;
const STUDIO_VERSION = typeof __STUDIO_VERSION__ === 'string' ? __STUDIO_VERSION__ : 'dev';
type ExportTarget = 'sdk' | 'starter' | 'app' | 'blueprint' | 'flow';
/** The runner page of the Pega version chosen in Connect to Pega (25.1 → :3502, 26.1 → :3503). */
const runnerUrl = () => `${runnerOrigin(loadConfig().pegaVersion)}/studio`;
type Notice = { text: string; error: boolean };
type DragPayload = { kind: Kind } | { id: string };
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'An unexpected error occurred.';
function loadDesign(): { id: string; design: Design; error?: string; stored: boolean } {
  try {
    // Older redesigns get their guard mark before any design opens (docs/ai-redesign-plan.md 3a).
    markRedesigns(linkedRedesignIds());
    backfillOrigins();
    const { id, design } = openInitial();
    return { id, design: design ?? createDesign(), stored: Boolean(design) };
  } catch (error) {
    return { id: crypto.randomUUID(), design: createDesign(), error: `Could not restore the saved design: ${errorMessage(error)} It is unchanged; a new design was opened.`, stored: false };
  }
}
const timeAgo = (at: number) => {
  const seconds = Math.round((Date.now() - at) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`;
  return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};
function IconButton({ icon: Icon, label, onClick, disabled, active }: {
  icon: LucideIcon; label: string; onClick: () => void; disabled?: boolean; active?: boolean;
}) {
  return <button className={`icon-button ${active ? 'active' : ''}`} title={label} aria-label={label} onClick={onClick} disabled={disabled}><Icon size={17} /></button>;
}
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** Arrow keys move in a menu; Escape and Tab close it, and focus goes back to its button (`data-menu-button`). */
function menuKeys(event: ReactKeyboardEvent<HTMLElement>, button: string, close: () => void) {
  if (event.key === 'Escape' || event.key === 'Tab') {
    event.stopPropagation();
    if (event.key === 'Escape') event.preventDefault();
    close();
    document.querySelector<HTMLElement>(`[data-menu-button="${button}"]`)?.focus();
    return;
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  event.preventDefault();
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role^=menuitem]')];
  const at = items.indexOf(document.activeElement as HTMLElement);
  items[(at + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
}
function Dialog({ title, subtitle, close, children, wide = false, huge = false, fill = false }: {
  title: string; subtitle: string; close: () => void; children: ReactNode; wide?: boolean; huge?: boolean; fill?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.querySelector<HTMLElement>('button, input')?.focus();
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current();
      if (event.key !== 'Tab' || !ref.current) return;
      const elements = [...ref.current.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, textarea, a[href]')];
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', handler);
    return () => { document.removeEventListener('keydown', handler); if (previous instanceof HTMLElement) previous.focus(); };
  }, []);
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
    <div ref={ref} className={`modal ${wide ? 'wide' : ''} ${huge ? 'huge' : ''} ${fill ? 'fill' : ''}`} role="dialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="modal-subtitle">
      <header className="modal-header"><div><h2 id="modal-title">{title}</h2><p id="modal-subtitle">{subtitle}</p></div><IconButton icon={X} label="Close dialog" onClick={close} /></header>
      {children}
    </div>
  </div>;
}

/** The Export dialog's choices, by what the person wants to do with the design (the technical name in small print). */
const EXPORT_CHOICES: { id: ExportTarget; title: string; about: string; tech: string }[] = [
  { id: 'app', title: 'A React app I can run', about: 'A standalone front end with your design, in the component library you pick. Runs with npm.', tech: 'Vite + React 19 · all libraries' },
  { id: 'starter', title: "For Pega's SDK starter", about: "Your design, a settings patch and steps to run it in Pega's React SDK starter app against your server.", tech: 'SDK starter · Pega + shadcn/ui' },
  { id: 'sdk', title: 'One component for an SDK app', about: 'A single component that reads and saves case data, to add to a React SDK app you already have. Proof of concept.', tech: 'React SDK override · shadcn/ui' },
  { id: 'blueprint', title: 'A handover for engineers', about: 'HTML, CSS and notes to rebuild the screen in Constellation. Nothing connects to Pega.', tech: 'Constellation blueprint' },
];
/** Parts whose Data section starts with a Pega property box. */
const hasPropertySection = (kind: StudioNode['kind']) => fieldKinds.has(kind) || kind === 'gauge' || boundDynamicKinds.has(kind) || boundDisplayKinds.has(kind) || propertyPartKinds.has(kind);
/** Parts whose text can show case values with {.Property} (filled in by Pega, Run in Pega and the exported app). */
const caseValueKinds: ReadonlySet<string> = new Set(['heading', 'text', 'badge', 'button', 'metric', 'hero', 'alert', 'guidance', 'interaction', 'callpop']);
/** A record layout's sample record (src/record-source.ts), {} when it is not valid JSON. */
const sampleRecord = (node: StudioNode): Record<string, unknown> => { try { return parseSample(node.record?.sample ?? '{}'); } catch { return {}; } };
/** A part inside a record layout as the canvas shows it: "{.X}" from the sample record, a display bound to a property
 *  shows the record's value (plain values only). A value the sample lacks stays as typed on the canvas, so the designer
 *  sees it; Preview shows it as nothing, as Pega does. With the read layer (`caseValue`: a recorded case plus what the
 *  designer typed), `{@P .X}` and `{.X}` outside a record layout show those values; a value the layer lacks keeps the
 *  placeholder or sample, so the canvas never goes blank by itself (review M6). */
function withSampleRecord(node: StudioNode, record: Record<string, unknown> | undefined, preview = false, caseValue?: (path: string) => unknown): StudioNode {
  const readCase = caseValue ?? (() => undefined);
  const recordAt = record ? (path: string) => recordScalarAt(record, path) ?? (preview ? '' : `{.${path}}`) : undefined;
  const fill = (text: string) => fillScoped(text, recordAt, readCase);
  const isBound = !!node.property && boundDisplayKinds.has(node.kind);
  const value = isBound ? (record ? recordScalarAt(record, node.property) : caseValue?.(node.property)) : undefined;
  const scalar = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : undefined;
  // The published template feeds a bound display's record value to its value / picture / tone and keeps its title
  // (studio-export.ts, pega-bound-display.ts): the canvas does the same (T0-21). Metric, badge and avatar show it as
  // their text; progress, ring, counter and sentiment take it as their number; alert, image, video and hero keep the
  // designed title and sample (the tone / picture is Tier 1/2).
  const showsValue = isBound && scalar !== undefined && (node.kind === 'metric' || node.kind === 'badge' || node.kind === 'avatar');
  const takesNumber = isBound && scalar !== undefined && ['progress', 'progressring', 'counter', 'sentiment'].includes(node.kind) && Number.isFinite(Number(scalar));
  // A value the record or the case does not have keeps the sample text, as the canvas always showed it (review M6).
  const base = showsValue ? String(scalar) : node.text;
  const text = fill(base);
  const detail = fill(node.detail);
  const number = takesNumber ? Number(scalar) : undefined;
  if (text === node.text && detail === node.detail && (number === undefined || number === node.value)) return node;
  return { ...node, text, detail, ...(number === undefined ? {} : { value: number }) };
}

export default function App() {
  const [boot] = useState(loadDesign);
  const { history, record, undo: undoStep, redo: redoStep, reset: resetHistory } = useHistory<Design>(boot.design);
  const [designId, setDesignId] = useState(boot.id);
  // A redesign mark in storage always applies to the open design too (undo, an older version or a copy in memory
  // never drops it; review cb78c9d SAFETY 1). originBump re-reads it after the workspace marks designs.
  const [originBump, setOriginBump] = useState(0);
  const markedOrigin = useMemo(() => storedOrigin(designId), [designId, originBump]); // eslint-disable-line react-hooks/exhaustive-deps
  const markedSample = useMemo(() => storedSample(designId), [designId, originBump]); // eslint-disable-line react-hooks/exhaustive-deps
  const design = useMemo<Design>(() => {
    const present = history.present;
    if (!(markedOrigin && !present.origin) && !(markedSample && !present.sample)) return present;
    return { ...present, ...(markedOrigin && !present.origin ? { origin: markedOrigin } : {}), ...(markedSample ? { sample: true as const } : {}) };
  }, [history.present, markedOrigin, markedSample]);
  const [revision, setRevision] = useState(0);
  const [selectedId, setSelectedIdRaw] = useState(boot.design.root.children[1]?.children[0]?.id ?? boot.design.root.id);
  const selected = findNode(design.root, selectedId) ?? design.root;
  // Fields of this screen a rule can read (Behaviour → Rules); the selected component itself is left out.
  // When rules this design already uses (chosen here, or read from Pega views): suggested when choosing one.
  const whenRules = useMemo(() => [...new Set(flatten(design.root).flatMap(item => Object.values(item.rules?.pega ?? {}).map(whenRuleName).filter(Boolean)))].sort(), [design.root]);
  const ruleFields = useMemo<RuleField[]>(() => flatten(design.root).filter(item => fieldKinds.has(item.kind) && item.id !== selected.id).map(item => ({ property: propertyName(item), label: item.text, kind: item.kind, options: ['select', 'radio', 'togglegroup'].includes(item.kind) ? lines(item.detail) : [] })), [design.root, selected.id]);
  const [multiIds, setMultiIds] = useState<string[]>([]);
  /** Primary selection first, then any extra items added with Shift/Cmd-click. */
  const selection = [selected.id, ...multiIds.filter(id => id !== selected.id && findNode(design.root, id))].filter(id => id !== design.root.id);
  // The Data section: only for a component with something Pega-specific (its level in Pega, bindings, a data page, Pega's options).
  const pegaPane = (selection.length <= 1 && selected.id !== design.root.id) || selected.kind === 'region' || (optionSchema[selected.kind] ?? []).some(def => isPegaOption(def) && !def.key.startsWith('pegaGroup'));
  const selectionSet = new Set(selection);
  /** Ids exported as a DX component: the selection, or the whole page when nothing is selected. */
  const [dxIds, setDxIds] = useState<string[]>([]);
  // Nothing selected on a design with a single part (a Single field design, for one): that part is what is exported, so
  // your own component on a typed property publishes as a Field, not the page as a Widget (2026-12-11, damage map).
  function openDxExport() { const only = design.root.children.length === 1 ? design.root.children[0].id : ''; setDxIds(selection.length ? selection : [only || design.root.id]); setModal('dx'); }
  function selectOne(id: string) { if (id === selectedId && id !== design.root.id) setRightTab(tab => tab === 'history' ? 'settings' : tab); setSelectedIdRaw(id); setMultiIds([]); }
  function selectMany(ids: string[]) { const valid = [...new Set(ids)].filter(id => id !== design.root.id); // ids may belong to a design committed in this same event; `selection` drops missing ones at render
    setSelectedIdRaw(valid[0] ?? design.root.id); setMultiIds(valid.slice(1)); }
  function toggleSelect(id: string) {
    if (id === design.root.id) return;
    if (!selectionSet.has(id)) { selectMany([id, ...selection]); return; }
    selectMany(selection.filter(item => item !== id));
  }
  const [designs, setDesigns] = useState<DesignMeta[]>(listDesigns);
  const [versions, setVersions] = useState<Version[]>(() => listVersions(boot.id));
  const [versionMessage, setVersionMessage] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [libraryTab, setLibraryTab] = useState<'components' | 'templates' | 'layers' | 'themes' | 'checks'>('components');
  // Size of the primary selection as drawn on the artboard (design pixels), shown beside the selection on the canvas.
  const [selSize, setSelSize] = useState('');
  const [compTab, setCompTab] = usePersistentState<'components' | 'sections' | 'shells' | 'saved' | 'library'>('constellation-studio.components-tab', saved => saved === 'sections' || saved === 'shells' || saved === 'saved' || saved === 'library' ? saved : 'components');
  const [inspectorTab, setInspectorTabRaw] = useState<'properties' | 'style' | 'interaction' | 'pega' | 'checks'>('properties');
  // The right-hand pane's sections fold: one open at a time, a second click on the open one closes it.
  const [paneClosed, setPaneClosed] = useState(false);
  const setInspectorTab = (tab: 'properties' | 'style' | 'interaction' | 'pega' | 'checks') => { setInspectorTabRaw(tab); setPaneClosed(false); };
  const shownTab = inspectorTab === 'pega' && !pegaPane ? 'properties' : inspectorTab;
  // Settings Basics already shows in its first three (src/basics-first.ts) are not repeated below them.
  const firstIds: ReadonlySet<string> = selected && selected.id !== design.root.id && selection.length <= 1 ? new Set(firstThree(selected, toneKinds).map(item => item.id)) : new Set();
  // Simple by default (UX round 2026-12-05): 20 picture parts; Everything shows all parts with recent ones and level chips.
  const [editorMode, setEditorMode] = usePersistentState<'simple' | 'everything'>('constellation-studio.editor-mode', saved => saved === 'everything' ? 'everything' : 'simple');
  // The new editor layout, beside the classic one until the owner picks:
  // no rail, tabs left (Layers, Add, Look, Designs) and right (Settings, History, AI), Checks/Activity/API in a dock below.
  const [editorLayout, setEditorLayout] = usePersistentState<EditorLayout>(EDITOR_LAYOUT_KEY, parseEditorLayout);
  const newLayout = editorLayout === 'new';
  const [dock, setDock] = useState<DockTab | null>(null);
  const [rightTab, setRightTab] = useState<RightTab>('settings');
  // AI and the API workbench stay mounted once opened, so a prompt, a running answer or a case is not lost on a tab change.
  const [aiVisits, setAiVisits] = useState(0);
  const [apiVisited, setApiVisited] = useState(false);
  const [publishMenu, setPublishMenu] = useState(false);
  // Choosing or adding a part shows its settings; the AI tab stays, since its "add to" target follows the selection.
  useEffect(() => { if (selectedId !== design.root.id) setRightTab(tab => tab === 'history' ? 'settings' : tab); }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps
  // Simple has no Layers in the classic layout: an open Layers panel goes back to Insert when switching to Simple.
  useEffect(() => { if (!newLayout && editorMode === 'simple' && libraryTab === 'layers') setLibraryTab('components'); }, [newLayout, editorMode, libraryTab]);
  const [recentParts, setRecentParts] = usePersistentState<string>('constellation-studio.recent-parts', saved => saved ?? '');
  const [levelFilter, setLevelFilter] = useState<PartLevel | 'all'>('all');
  // The right-hand pane redesign, stage by stage behind a switch (UX decision 2026-12-05, option C; src/inspector-chips.ts).
  // Component groups in the side panel: collapsed by default except the first; remembered per browser.
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => { try { const saved = localStorage.getItem(GROUPS_KEY); if (saved) return new Set(JSON.parse(saved) as string[]); } catch { /* storage blocked */ } return new Set(['Form']); });
  const toggleGroup = (group: string) => setOpenGroups(current => { const next = new Set(current); if (next.has(group)) next.delete(group); else next.add(group); writeStoredJson(GROUPS_KEY, [...next]); return next; });
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState(false);
  // App preview of an App shell (AppPreview.tsx): what its Work area shows ('' = the design) and the look over it.
  const [appPage, setAppPage] = useState<AppPage>('');
  const [appLook, setAppLook] = useState<PreviewLook>('');
  const [chosenEngine, setPreviewEngine] = usePersistentState<PreviewEngine>(PREVIEW_ENGINE_KEY, saved => saved === 'studio' ? 'studio' : 'constellation');
  // An App shell never goes into Pega, so its preview is always the studio's: drawn as the exported app's frame.
  const shellOpen = isShellDesign(design);
  const previewEngine: PreviewEngine = shellOpen ? 'studio' : chosenEngine;
  // ---- Accessibility audit (Checks → Run audit): axe-core on the studio preview, then on the Constellation preview ----
  const [audit, setAudit] = useState<AuditState | null>(null);
  async function runAudit() {
    const before = { preview, engine: chosenEngine };
    setAudit(current => ({ at: current?.at ?? 0, findings: current?.findings ?? [], notes: [], running: true }));
    const findings: AuditFinding[] = [], notes: string[] = [];
    try {
      // The screen as people see it (Preview), without the editor's handles and labels.
      setPreview(true); setPreviewEngine('studio');
      await drawn(); await drawn();
      const canvas = document.querySelector('.canvas-document');
      if (canvas) findings.push(...await auditElement(canvas, 'canvas'));
      if (!shellOpen && needsPega(HOSTED)) notes.push(`Not checked with Pega's components. ${NEEDS_PEGA}`);
      else if (!shellOpen) {
        setPreviewEngine('constellation');
        await drawn();
        try { findings.push(...await auditConstellation(previewOrigin(loadConfig().pegaVersion))); }
        catch (error) { notes.push(error instanceof Error ? error.message : String(error)); }
      }
    } catch (error) { notes.push(`The audit stopped: ${error instanceof Error ? error.message : String(error)}`); }
    finally {
      setPreviewEngine(before.engine); setPreview(before.preview);
      setAudit({ running: false, at: Date.now(), findings, notes });
    }
  }
  const [fullWidth, setFullWidth] = useState(DESIGN_WIDTH);
  const [fullHeight, setFullHeight] = useState(0);
  const [device, setDevice] = useState<Device>(() => loadView(boot.id)?.device ?? firstDevice(boot.design));
  const [zoomSetting, setZoomSetting] = useState<number | 'fit'>(() => loadView(boot.id)?.zoom ?? 'fit');
  // Artboard and zoom are remembered per design (editor-only, never part of the design or exports).
  const viewDesign = useRef(designId);
  useEffect(() => {
    if (viewDesign.current !== designId) {
      viewDesign.current = designId;
      const stored = loadView(designId);
      setDevice(stored?.device ?? firstDevice(design));
      setZoomSetting(stored?.zoom ?? 'fit');
      return;
    }
    saveView(designId, { device, zoom: zoomSetting });
  }, [designId, device, zoomSetting]);
  const [fitZoom, setFitZoom] = useState(100);
  const zoom = zoomSetting === 'fit' ? fitZoom : zoomSetting;
  // Full fills the canvas at the chosen zoom (the canvas's width in design pixels), never narrower than the desktop layout.
  const deviceWidth = device === 'full' ? Math.max(DESIGN_WIDTH, Math.floor(fullWidth * 100 / zoom)) : DEVICE_WIDTH[device];
  const setZoom = (next: number | 'fit' | ((value: number) => number)) => setZoomSetting(typeof next === 'function' ? next(zoom) : next);
  const stageRef = useRef<HTMLDivElement | null>(null);
  // The stage element itself: the case type workspace replaces it, so the fit measure must follow the new one (seen
  // 2026-12-22: back from the workspace, Full width kept the old 1024 px and the page ran past the stage).
  const [stageElement, setStageElement] = useState<HTMLDivElement | null>(null);
  const stageCallback = useCallback((element: HTMLDivElement | null) => { stageRef.current = element; setStageElement(element); }, []);
  const compact = useMedia('(max-width: 1023px)');
  const dockInspector = useMedia('(min-width: 1280px)');
  // Studio chrome theme (the design keeps its own theme): stored choice, else the system setting.
  // Presentation mode (demos, screen shares): hides the Pega server, client IDs and people's names (src/presentation.ts).
  const presenting = useSyncExternalStore(subscribePresentation, presentationOn, () => false);
  useEffect(() => { applyPresentation(); }, []);
  const [chrome, setChrome] = useState<'light' | 'dark'>(() => {
    try { const stored = localStorage.getItem(CHROME_KEY); if (stored === 'light' || stored === 'dark') return stored; } catch { /* storage blocked */ }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  useEffect(() => { document.documentElement.dataset.studioTheme = chrome; }, [chrome]);
  const [uiSize, storeUiSize] = usePersistentState<UiSize>(UI_SIZE_KEY, stored => UI_SIZES.some(([id]) => id === stored) ? stored as UiSize : 'normal');
  const [sizeMenu, setSizeMenu] = useState(false);
  const [helpMenu, setHelpMenu] = useState(false);
  const [moreSettings, setMoreSettings] = useState(false);
  const [seeAsPega, setSeeAsPega] = useState(false);
  // Each part opens folded again in Simple.
  useEffect(() => { setMoreSettings(false); }, [selectedId]);
  useEffect(() => { if (uiSize === 'normal') delete document.documentElement.dataset.uiSize; else document.documentElement.dataset.uiSize = uiSize; }, [uiSize]);
  useEffect(() => {
    if (!sizeMenu) return undefined;
    const close = (event: MouseEvent) => { if (!(event.target as Element)?.closest?.('.ui-size-menu:not(.help-menu), [data-menu-button="display"]')) setSizeMenu(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [sizeMenu]);
  useEffect(() => {
    if (!helpMenu) return undefined;
    const close = (event: MouseEvent) => { if (!(event.target as Element)?.closest?.('.help-menu, [data-menu-button="help"]')) setHelpMenu(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [helpMenu]);
  useEffect(() => {
    if (!publishMenu) return undefined;
    const close = (event: MouseEvent) => { if (!(event.target as Element)?.closest?.('.publish-menu, [data-menu-button="publish"]')) setPublishMenu(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [publishMenu]);
  const setUiSize = (size: UiSize) => { storeUiSize(size); setSizeMenu(false); };
  const toggleChrome = () => setChrome(current => { const next = current === 'dark' ? 'light' : 'dark'; writeStored(CHROME_KEY, next); return next; });
  const [panelOpen, setPanelOpen] = useState(() => !window.matchMedia('(max-width: 1023px)').matches);
  useEffect(() => { setPanelOpen(!compact); }, [compact]);
  function showTab(tab: typeof libraryTab) {
    if (newLayout && tab === 'checks') { showDock('checks'); return; }
    setPreview(false); setLibraryTab(tab); setPanelOpen(true);
  }
  /** Opens a tab of the bottom dock, or closes the dock (null). Opening or leaving Activity marks its problems as seen. */
  function showDock(tab: DockTab | null) {
    if (tab === 'activity' || dock === 'activity') setSeenProblems(problemCount);
    if (tab === 'api') setApiVisited(true);
    setDock(tab);
  }
  function switchLayout(next: EditorLayout) {
    if (next === editorLayout) return;
    setEditorLayout(next);
    setDock(null); setActivityOpen(false); setRightTab('settings'); setAiVisits(0); setApiVisited(false); setPublishMenu(false); setSizeMenu(false);
    if (libraryTab === 'checks') setLibraryTab('components');
  }
  /** Right-hand tabs belong to the canvas: from Preview it goes back to the editor first. */
  function showRight(tab: RightTab) { setPreview(false); setModal(current => current === 'home' ? null : current); setRightTab(tab); if (tab === 'ai') setAiVisits(visits => Math.max(1, visits)); }
  const openHistory = () => { if (newLayout && viewRef.current !== 'case') { setModal(null); showRight('history'); } else setModal('versions'); };
  const openWorkbench = () => { if (newLayout) { setModal(null); showDock('api'); } else setModal('api'); };
  function toggleTab(tab: typeof libraryTab) { if (viewRef.current === 'case') { leaveCase(); showTab(tab); return; } if (tab === libraryTab && panelOpen && !preview) setPanelOpen(false); else showTab(tab); }
  useEffect(() => {
    const stage = stageElement;
    if (!stage) return;
    const measure = () => {
      const style = getComputedStyle(stage);
      const available = stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      setFullWidth(Math.floor(available));
      setFullHeight(Math.floor(stage.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)));
      // Fit to screen is at least the design width: on a narrower stage (both side panels open) it zooms out to fit
      // instead of running past the stage edge.
      setFitZoom(Math.max(25, Math.min(100, Math.floor(available / (device === 'full' ? DESIGN_WIDTH : DEVICE_WIDTH[device]) * 100))));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [device, preview, stageElement]);
  const [overId, setOverId] = useState<string | null>(null);
  const [overSide, setOverSide] = useState<Side | null>(null);
  // The part whose text is being typed on the page (src/CanvasTools.tsx).
  const [editingText, setEditingText] = useState('');
  // Projects home replaces opening straight into the editor: once per tab, not for a shared or embedded view.
  // Which Case flows tab opens first (⌘K "Redesign a case type" opens Redesign).
  // The case type workspace: a page in place of the canvas, opened from the rail's Case type item.
  // Where the person was (workspace or canvas, case type, step) is remembered on this device (src/case-journey.ts).
  const [journey, setJourney] = useState(loadJourney);
  // The very first start opens on the sample case type (src/sample-case.ts), behind the tour; the tour ends there too.
  const [firstStart] = useState(() => { try { return sampleDue({ firstVisit: tourDue(localStorage, location.search, navigator.webdriver === true), designs: listDesigns().length, flows: loadFlows().length, connected: !!loadConfig().server, space: !!activeSpace() }); } catch { return false; } });
  const [view, setView] = useState<'design' | 'case'>(() => { if (firstStart) return 'case'; try { return journey.place === 'case' && !new URLSearchParams(location.search).size ? 'case' : 'design'; } catch { return 'design'; } });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [caseRequest, setCaseRequest] = useState<{ flowId?: string; step?: CasePlace; caseType?: { id: string; name: string }; sample?: boolean; n: number }>(() => firstStart ? { sample: true, n: 1 } : { flowId: journey.flowId, step: journey.step, n: 0 });
  const [caseRefresh, setCaseRefresh] = useState(0);
  // Flow preview started from the workspace goes back to it when it ends.
  const previewFromCase = useRef(false);
  /** Opens the workspace: at the given step and case type, else where the person last was (review fb890da 6). A Pega
   *  case type with no recording yet is made there (FlowEditor), so it is saved with the workspace's own list (review 3). */
  function openCase(step?: CasePlace, flowId?: string, caseType?: { id: string; name: string }) {
    setModal(null); setPreview(false);
    setView('case');
    const memory = loadJourney();
    setCaseRequest(current => ({ flowId: flowId ?? (caseType ? undefined : memory.flowId), step: step ?? (flowId || caseType ? undefined : memory.step), caseType, n: current.n + 1 }));
    setJourney(saveJourney({ place: 'case', ...(flowId ? { flowId } : {}), ...(step && step !== 'application' ? { step } : {}) }));
  }
  const pictures = useRef(new Map<string, { raw: string; drawn: ReactNode }>());
  function openSample() { setModal(null); setPreview(false); setView('case'); setCaseRequest(current => ({ sample: true, n: current.n + 1 })); setJourney(saveJourney({ place: 'case' })); }
  function leaveCase() { setView('design'); setJourney(saveJourney({ place: 'design' })); }
  // Designs list: which case type (and step or app page) each design belongs to, and a filter on it.
  const [designFilter, setDesignFilter] = useState<'all' | 'case' | 'free'>('all');
  const catalog = useSyncExternalStore(subscribeCatalog, getCatalog);
  // Property suggestions for the open design: its case type's first, then those its recorded screens use.
  const propertyGroups = useMemo(() => {
    let flows: CaseFlow[] = [];
    try { flows = loadFlows(); } catch { return []; }
    const flow = flows.find(item => flowSteps(item).some(({ step }) => step.designId === designId || stepVersions(step).includes(designId)) || item.pages && Object.values(item.pages).includes(designId));
    if (!flow) return [];
    const classId = flow.caseTypeID.trim().toLowerCase();
    // Catalogues read before 2026-12-22 lack the class IDs: no case type group until the next Connect.
    const caseType = new Set(catalog.properties.filter(item => (item.caseTypeIds ?? []).some(id => id.toLowerCase() === classId)).map(item => item.id));
    const recorded = new Set<string>();
    for (const { step } of flowSteps(flow)) {
      if (!step.designId) continue;
      try { for (const node of flatten(loadStoredDesign(step.designId).root)) if (fieldKinds.has(node.kind)) recorded.add(propertyName(node)); } catch { /* a missing screen adds nothing */ }
    }
    return [{ label: 'This case type', ids: caseType }, { label: 'Used on its recorded screens', ids: recorded }];
    // Flows change in the case type workspace: leaving it (view) re-reads them; autosaves do not.
  }, [designId, catalog, view]); // eslint-disable-line react-hooks/exhaustive-deps
  const designPlaces = useMemo(() => {
    const places = new Map<string, string>();
    let flows: CaseFlow[] = [];
    try { flows = loadFlows(); } catch { return places; }
    const pageNames = { home: 'Home page', casePage: 'Case page', shell: 'App shell' } as const;
    for (const flow of flows) {
      for (const { step } of flowSteps(flow)) {
        const versions = stepVersions(step);
        if (step.designId && !places.has(step.designId)) places.set(step.designId, `${flow.name} › ${step.name} · as recorded`);
        versions.forEach((id, index) => { if (!places.has(id)) places.set(id, `${flow.name} › ${step.name} · ${id === step.redesignId && flow.screens !== 'recorded' ? 'in use' : 'not in use'}${versions.length > 1 ? ` (version ${index + 1})` : ''}`); });
      }
      for (const [page, id] of Object.entries(flow.pages ?? {})) if (id && !places.has(id)) places.set(id, `${flow.name} › ${pageNames[page as keyof typeof pageNames] ?? page}`);
    }
    return places;
  }, [designs, view, panelOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  // Which case type step (or app page) the open design belongs to, for the strip above the canvas.
  const stepPlace = useMemo(() => { try { return designInFlow(loadFlows(), designId, journey.flowId); } catch { return null; } }, [designId, view, journey.flowId]); // eslint-disable-line react-hooks/exhaustive-deps
  const stepVersionLabel = useMemo(() => {
    if (!stepPlace || stepPlace.role !== 'redesign') return '';
    const step = flowSteps(stepPlace.flow).find(entry => entry.step.id === stepPlace.stepId)?.step;
    const versions = step ? stepVersions(step) : [];
    const inUse = step?.redesignId === designId && stepPlace.flow.screens !== 'recorded';
    return versions.length > 1 ? `version ${versions.indexOf(designId) + 1} of ${versions.length}${inUse ? ', in use' : ', not in use'}` : inUse ? 'redesigned screen' : 'redesign, not in use';
  }, [stepPlace, designId]);
  const [modal, setModal] = useState<Modal>(() => { try { if (sessionStorage.getItem(HOME_SHOWN_KEY) || new URLSearchParams(location.search).size) return null; sessionStorage.setItem(HOME_SHOWN_KEY, '1'); return firstStart ? null : 'home'; } catch { return null; } });
  // "Use Pega's own fields": the publish window opens with Pega fields this once. Closing it leaves no choice behind.
  const [swapFields, setSwapFields] = useState(false);
  useEffect(() => { if (modal !== 'deploy') setSwapFields(false); }, [modal]);
  // The runner reports the Infinity version its server handed it; Connect to Pega preselects that patch.
  // My work (new layout): the page is the 'home' place, so everything that waits for a window to close waits for it too.
  const [workTab, setWorkTab] = useState<WorkTab>('designs');
  const [workNew, setWorkNew] = useState(false);
  const [pinned, setPinned] = usePersistentState<string>(PINS_KEY, saved => JSON.stringify(parsePins(saved)));
  const pins = useMemo(() => parsePins(pinned), [pinned]);
  const workOpen = newLayout && modal === 'home';
  const firstTourDone = useRef(false);
  const [touring, setTouring] = useState(() => tourDue(localStorage, location.search, navigator.webdriver === true));
  const openWork = (tab: WorkTab = 'designs', creating = false) => { setPreview(false); setWorkTab(tab); setWorkNew(creating); setModal('home'); };
  // The component window opened from My work goes back there.
  const customFromWork = useRef(false);
  const editCustom = (pkg: CustomPackage | undefined, fromWork = false) => { customFromWork.current = fromWork; setCustomEditing(pkg); setModal('custom'); };
  const closeCustom = () => { setModal(customFromWork.current ? 'home' : null); customFromWork.current = false; };
  const [customEditing, setCustomEditing] = useState<CustomPackage | undefined>(undefined);
  const [libraryRevision, setLibraryRevision] = useState(0);
  // A page or step screen of an app with an App shell is drawn with the shell's theme, as the exported app draws it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const appShell = useMemo(() => { const found = appShellOf(loadFlows(), designId); if (!found) return null; try { return { ...found, theme: loadStoredDesign(found.shellId).theme, shellName: listDesigns().find(item => item.id === found.shellId)?.name ?? 'App shell' }; } catch { return null; } }, [designId, modal]);
  const shownTheme = appShell?.theme ?? design.theme;
  const isDark = !!themes.find(theme => theme.id === shownTheme.theme)?.dark;
  // Signed-in studio account (Supabase), null when signed out or in local mode. Subscribing also finishes a magic-link sign-in.
  const account = useSyncExternalStore(subscribeSession, currentSession);
  // Spaces: the studio works in the signed-in person's space (personal or a team), synced to Supabase in the
  // background; signed out it works on this device only. `space` is the open one (null = this device only).
  const space = activeSpace();
  const sync = useSyncExternalStore(subscribeSync, syncStatus);
  const limits = useSyncExternalStore(subscribeLimits, currentLimits);
  useEffect(() => { if (sync.state === 'synced') refreshLimits().catch(() => undefined); }, [sync.at]);
  /** Says it and returns true when this many more designs do not fit in the person's account. */
  const noRoom = (count = 1) => { const problem = noRoomFor('design', count); if (problem) notify(problem, true); return !!problem; };
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [importable, setImportable] = useState(pendingImport);
  const readOnly = !canEditSpace();
  useEffect(() => {
    if (!cloudEnabled()) return;
    if (!account) {
      // Signed out (here or in another tab): forget the spaces' local copies and show this device's work.
      if (sessionKnown() && activeSpace()) { leaveSpaces(); window.location.reload(); }
      return;
    }
    let cancelled = false;
    settleSpace(account.user.id).then(result => {
      if (cancelled) return;
      if (result.reload) { window.location.reload(); return; }
      setSpaces(result.spaces);
      const pending = pendingImport();
      setImportable(pending);
      // First time in a space: the designs made before signing in are still on this device; say where they are.
      const open = activeSpace();
      if (open && canEditSpace() && !listDesigns().length && pending.designs + pending.flows + pending.components > 0)
        notify(`You are in ${open.personal ? 'your personal space' : open.name}. Your ${pending.designs} design${pending.designs === 1 ? '' : 's'} from before are safe on this device: Designs → "Copy into ${open.personal ? 'my space' : open.name}" brings them here, or pick "This device only" to work on them there.`);
    }).catch(error => notify(`Your spaces could not be loaded: ${errorMessage(error)}`, true));
    return () => { cancelled = true; };
  }, [account?.user.id, modal === 'account']);
  useEffect(() => { if (modal === null) showCatalogFor(loadConfig()); }, [modal]);
  const [aiTab, setAiTab] = useState<'generate' | 'settings'>('generate');
  const openAi = (tab: 'generate' | 'settings' = 'generate') => {
    setAiTab(tab);
    if (!newLayout || viewRef.current === 'case') { setModal('ai'); return; }
    setModal(null); showRight('ai');
    setAiVisits(visits => visits + 1); // shows the asked tab (AiAssist `visit`); the prompt being written stays
  };
  const [formValues, setFormValues] = useState<Record<string, unknown>>({});
  // Recorded case values on the canvas (W4, 2026-12-14): kept for this browser tab only by src/case-values.ts, never
  // written into the design, storage, exports or shares. A recorded screen opens with them; any other design starts clean.
  const caseVersion = useSyncExternalStore(subscribeCaseValues, () => caseValuesVersion(designId));
  const caseEntry = caseValues(designId);
  const caseLayer = caseEntry?.values;
  // One decision for both readers (src/case-values.ts canvasLayers, tested): Preview shows a recorded case with what the
  // designer typed on top; the design canvas shows the recorded case alone, never typed Preview answers. formValues stays
  // exactly as before (Preview's own answers, never reset): New case / Live data / Test values use it alone.
  const layers = useMemo(() => canvasLayers(preview, caseLayer, formValues), [preview, caseLayer, formValues]);
  const shownValues = layers.shown;
  const hasShownValues = Object.keys(shownValues).length > 0;
  // "Use another case…" beside the Live data toggle: one read of a case ID, values for this tab only.
  const [caseAsk, setCaseAsk] = useState('');
  const [caseAskOpen, setCaseAskOpen] = useState(false);
  const [caseBusy, setCaseBusy] = useState(false);
  // ---- Live data on the canvas: bound components show real rows while you design (not saved in the design) ----
  const [liveOn, setLiveOn] = useState(() => { try { return localStorage.getItem(LIVE_KEY) === 'on'; } catch { return false; } });
  const [liveData, setLiveData] = useState<Record<string, { key: string; rows?: Record<string, unknown>[]; error?: string; at: number; settled?: string }>>({});
  const [testValues, setTestValues] = useState<Record<string, string>>(() => { try { const value = JSON.parse(localStorage.getItem(TEST_VALUES_KEY) ?? '{}'); return value && typeof value === 'object' ? value : {}; } catch { return {}; } });
  const [liveTick, setLiveTick] = useState(0);
  const setTestValue = (path: string, value: string) => setTestValues(current => { const next = { ...current, [path]: value }; if (!value) delete next[path]; writeStoredJson(TEST_VALUES_KEY, next); return next; });
  /** Test values for "@P .Property" parameters while designing: typed under Data source, else Preview mode values. */
  const testLookup = (path: string) => testValues[path] || (formValues[path] as string | undefined) || undefined;
  const capture = (item: StudioNode) => (value: unknown) => setFormValues(current => ({ ...current, [canvasKey(propertyName(item))]: value }));
  const [notice, setNotice] = useState<Notice | null>(boot.error ? { text: boot.error, error: true } : null);
  const [saveStatus, setSaveStatus] = useState(boot.stored ? 'Saved on this device' : 'Not saved yet');
  const [exportFiles, setExportFiles] = useState<Record<string, string>>({});
  // The case flow's name for a flow app export (the ZIP is named after the flow, not the design that happens to be open).
  const [exportFlowName, setExportFlowName] = useState('');
  const [exportFlowId, setExportFlowId] = useState('');
  // Asked before the ZIP downloads when the exported designs carry React code nobody approved in the library.
  const [exportQuestion, setExportQuestion] = useState('');
  const [exportFile, setExportFile] = useState('template.html');
  const [exportTarget, setExportTarget] = useState<ExportTarget>('app');
  const [draftName, setDraftName] = useState(design.name);
  const [draftUsedFor, setDraftUsedFor] = useState<UsedFor | ''>(design.usedFor ?? '');
  const [draftAppPage, setDraftAppPage] = useState<'home' | 'casePage' | ''>(design.appPage ?? '');
  const [draftOpensIn, setDraftOpensIn] = useState(opensInOf(design));
  const openSettings = () => { setDraftName(design.name); setDraftUsedFor(design.usedFor ?? ''); setDraftAppPage(design.appPage ?? ''); setDraftOpensIn(opensInOf(design)); setModal('rename'); };
  const fileInput = useRef<HTMLInputElement>(null);
  const [panels, setPanels] = useState(loadPanels);
  const [layerState, setLayerState] = useState<LayerState>(() => loadLayerState(boot.id));
  useEffect(() => { setLayerState(loadLayerState(designId)); }, [designId]);
  const lockedIds = new Set(layerState.locked);
  const hiddenIds = new Set(layerState.hidden);
  function toggleLayerFlag(flag: keyof LayerState, id: string) {
    setLayerState(current => {
      const list = current[flag].includes(id) ? current[flag].filter(item => item !== id) : [...current[flag], id];
      const next = { ...current, [flag]: list };
      writeStoredJson(LAYER_KEY + designId, next);
      return next;
    });
  }
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [guides, setGuides] = useState<(Guides & { parentId: string }) | null>(null);
  const dragMoved = useRef(false);
  useEffect(() => { writeStoredJson(PANELS_KEY, panels); }, [panels]);
  function startPanelResize(event: ReactPointerEvent, panel: 'library' | 'inspector') {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = panels[panel];
    const [min, max] = PANEL_LIMITS[panel];
    const move = (moveEvent: PointerEvent) => {
      const delta = panel === 'library' ? moveEvent.clientX - startX : startX - moveEvent.clientX;
      setPanels(current => ({ ...current, [panel]: Math.round(Math.min(max, Math.max(min, startWidth + delta))) }));
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      document.body.classList.remove('is-resizing-panel');
    };
    document.body.classList.add('is-resizing-panel');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
  }
  function panelKey(event: ReactKeyboardEvent, panel: 'library' | 'inspector') {
    const step = event.shiftKey ? 40 : 10;
    const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!direction) return;
    event.preventDefault();
    const [min, max] = PANEL_LIMITS[panel];
    setPanels(current => ({ ...current, [panel]: Math.min(max, Math.max(min, current[panel] + direction * step * (panel === 'library' ? 1 : -1))) }));
  }
  const nodes = flatten(design.root);
  const regions = nodes.filter(item => item.kind === 'region');
  const [disabledRules, setDisabledRulesState] = useState(loadDisabledRules);

  const setDisabledRules = (ids: string[]) => { setDisabledRulesState(ids); saveDisabledRules(ids); };
  const [freeLayout, setFreeLayout] = useState<{ sizes: Record<string, { w: number; h: number }>; widths: Record<string, number> }>({ sizes: {}, widths: {} });
  useEffect(() => {
    // Measure free canvases on the desktop page only (other artboards may be stacked); offset sizes ignore CSS zoom.
    // Measured on the screen-sized artboards (Full, 1440, 1024): Checks judge the width you see; pick 1024 for a laptop.
    if (device !== 'desktop' && device !== 'full' && device !== 'wide') return;
    const frame = requestAnimationFrame(() => {
      const sizes: Record<string, { w: number; h: number }> = {}, widths: Record<string, number> = {};
      for (const canvas of flatten(design.root).filter(node => node.kind === 'free')) {
        const surface = document.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(canvas.id)}"] > .node-content`);
        if (!surface) continue;
        const style = getComputedStyle(surface);
        if (style.display === 'flex') continue; // stacked: positions are not in effect
        widths[canvas.id] = surface.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        for (const child of canvas.children) {
          const element = document.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(child.id)}"]`);
          if (element) sizes[child.id] = { w: element.offsetWidth, h: element.offsetHeight };
        }
      }
      setFreeLayout(current => JSON.stringify(current) === JSON.stringify({ sizes, widths }) ? current : { sizes, widths });
    });
    return () => cancelAnimationFrame(frame);
  }, [design, device]);
  // What the design is for (its own choice, else how a case flow uses it, else its content). Flows are re-read when a
  // dialog opens or closes, since the flow editor changes them.
  const usedFor = useMemo(() => usedForOf(design, designId, loadFlows()), [design, designId, modal]);
  // The canvas runs the used-for rules without the publish-only ones; the publish dialogs add those (atPublish).
  // The Pega version picked under Connect to Pega (only once a server is set): components needing a newer one are
  // reported (pega-requirements.ts). Re-read when a dialog closes (Connect is one).
  const pegaPatch = useMemo(() => { const config = loadConfig(); return config.server.trim() ? patchOf(config) : undefined; }, [modal]);
  // The connected app's properties: `{.Property}` placeholders not among them are reported (empty when not connected).
  const knownProperties = useMemo(() => catalog.properties.map(item => item.id), [catalog]);
  // The most characters Pega keeps per property, from the same metadata (Checks: a ranking or tags that may not fit).
  const propertyLengths = useMemo(() => Object.fromEntries(catalog.properties.flatMap(item => item.maxLength ? [[item.id, item.maxLength]] : [])), [catalog]);
  // How this design's form was last published (its look in Pega): with the design's own colours, Checks compare them
  // with Pega's other mode (rule 'pega-dark-mode'); a design never published follows the dialog's default (the theme).
  const lastFormPublish = useMemo(() => lastFieldsPublish(publishRecords(), designId), [designId, modal]);
  const designLook = publishedLook(lastFormPublish);
  // The flow steps that show this design: Pega titles each with the step name (rule heading-repeats-step).
  const stepNames = useMemo(() => { try { return [...new Set(loadFlows().flatMap(flow => flowSteps(flow).filter(({ step }) => step.designId === designId || step.redesignId === designId).map(({ step }) => step.name)))]; } catch { return [] as string[]; } }, [designId, modal]);
  const issues = useMemo(() => { try { return checkDesign(appShell ? { ...design, theme: shownTheme } : design, { colors: resolveTheme(shownTheme), disabled: disabledRules, layout: freeLayout, usedFor: usedFor.usedFor, pegaPatch, knownProperties, propertyLengths, dataPages: catalog.dataPages, look: designLook, lookAdjusted: lastFormPublish?.keepOwnColours === true, fieldsMode: lastFormPublish ? startMode(lastFormPublish) : undefined, stepNames }); } catch { return [] as Issue[]; } }, [design, shownTheme, appShell, disabledRules, freeLayout, usedFor, pegaPatch, knownProperties, propertyLengths, catalog, designLook, lastFormPublish, stepNames]);
  const publishing = modal === 'deploy' || modal === 'dx';
  // How this design's form was last published decides whether its fields are Pega's own (level 1) or drawn by the
  // template (custom); a design never published follows the dialog's default (Pega fields).
  const designFieldsMode = useMemo(() => startMode(lastFieldsPublish(publishRecords(), designId)), [designId, modal]);
  const publishIssues = useMemo(() => {
    if (!publishing) return issues;
    try { return checkDesign(appShell ? { ...design, theme: shownTheme } : design, { colors: resolveTheme(shownTheme), disabled: disabledRules, layout: freeLayout, usedFor: usedFor.usedFor, atPublish: true, pegaPatch, knownProperties, propertyLengths, dataPages: catalog.dataPages, look: designLook, lookAdjusted: lastFormPublish?.keepOwnColours === true, fieldsMode: lastFormPublish ? startMode(lastFormPublish) : undefined, stepNames }); } catch { return issues; }
  }, [publishing, issues, design, shownTheme, appShell, disabledRules, freeLayout, usedFor, pegaPatch, knownProperties, propertyLengths, catalog, designLook, lastFormPublish, stepNames]);
  const issueCounts = summarize(issues);
  // The activity log panel and the count of problems (warnings, errors) logged since it was last opened.
  const [activityOpen, setActivityOpen] = useState(false);
  const activity = useActivity();
  const problemCount = activity.filter(entry => !entry.earlier && (entry.status === 'warning' || entry.status === 'error')).length;
  const [seenProblems, setSeenProblems] = useState(0);
  const unseenProblems = activityOpen || dock === 'activity' ? 0 : Math.max(0, problemCount - Math.min(seenProblems, problemCount));
  const notify = (text: string, error = false) => { if (error) rememberError(text); else logActivity({ area: 'studio', status: 'info', title: text.split('\n')[0], detail: text.includes('\n') ? text : undefined }); setNotice({ text, error }); };
  // Online: uncaught errors are also sent (cleaned) so problems are seen before anyone reports them.
  const placeRef = useRef<string>('canvas');
  placeRef.current = modal ?? (view === 'case' ? 'case' : 'canvas');
  useEffect(() => watchErrors(onlineErrorReporter(STUDIO_VERSION, () => placeRef.current)), []);
  useEffect(() => HOSTED ? answerPreviews() : undefined, []);
  // Live timeline: what a running case (Run in Pega) asks Pega, as it happens.
  useEffect(() => listenToRunners([runnerOrigin('25.1'), runnerOrigin('26.1')].map(origin => new URL(origin).origin)), []);
  // The activity log: kept on this device for a week (rolling) and sent to the studio's server for its log tools.
  useEffect(() => { void keepActivity(); return shipActivity({ hosted: HOSTED, session: () => currentSession()?.access_token }); }, []);
  const [feedbackKind, setFeedbackKind] = useState<'bug' | 'suggestion'>('bug');
  const openFeedback = (kind: 'bug' | 'suggestion') => { setFeedbackKind(kind); setModal('feedback'); };
  // Automatic backups to .studio-backups/ every 2 minutes when something changed (browser storage alone is lost when
  // site data is cleared). On a studio with no designs but with backups, offer the latest one.
  const [restoreOffer, setRestoreOffer] = useState<{ file: string; at: string; designs: number } | null>(null);
  useEffect(() => {
    // The hosted studio keeps work in the person's space; backups to disk are a local-studio feature.
    if (HOSTED) return;
    const timer = window.setInterval(() => { backupNow().catch(() => undefined); }, 120_000);
    const first = window.setTimeout(() => { backupNow().catch(() => undefined); }, 15_000);
    if (designCount(snapshotEntries()) <= 1) listBackups().then(list => { const best = list.find(item => item.designs > designCount(snapshotEntries())); if (best) setRestoreOffer(best); }).catch(() => undefined);
    return () => { window.clearInterval(timer); window.clearTimeout(first); };
  }, []);

  useEffect(() => {
    if (!revision) return;
    try {
      saveDesign(designId, design);
      setDesigns(listDesigns());
      setSaveStatus(space ? 'Saved' : 'Saved on this device');
    } catch (error) {
      setSaveStatus('Not saved');
      setNotice({ text: `Local save failed: ${errorMessage(error)} Export your design to keep a copy.`, error: true });
    }
  }, [design, revision, designId]);
  // Items brought in from the team folder load the page again; what happened is said here.
  useEffect(() => { const said = afterTeamFolder(); if (said) notify(said.text, said.error); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Sync the open space: teammates' changes come in, this browser's edits go out (src/sync.ts).
  const designIdRef = useRef(designId);
  designIdRef.current = designId;
  useEffect(() => {
    if (!space) return;
    startSync({
      notice: text => notify(text),
      pulled: ids => {
        // A pulled flow can link designs: they get the mark here as at start (review db20419 S1a).
        try { markRedesigns(linkedRedesignIds()); } catch { /* the step links still hold them */ }
        setOriginBump(value => value + 1);
        const list = listDesigns();
        setDesigns(list);
        setImportable(pendingImport());
        const open = designIdRef.current;
        if (!ids.includes(open)) return;
        // The open design changed in the space (or was deleted there): show the space's version.
        try { openDesign(open, loadStoredDesign(open)); notify('This design was updated from the space.'); }
        catch {
          const next = list[0];
          try { if (next) { openDesign(next.id, loadStoredDesign(next.id), 'The open design was deleted in the space. Opened your most recent design.'); return; } } catch { /* fall through */ }
          openDesign(crypto.randomUUID(), createDesign('blank'), 'The open design was deleted in the space.');
        }
      },
    });
  }, []);
  // Edit lock on the open design (one editor at a time in a space).
  const locks = useSyncExternalStore(subscribeLocks, lockSnapshot);
  const designLock = locks[designId];
  // Only designs that are saved (the starter design is not, until its first edit) can be claimed.
  const designStored = designs.some(entry => entry.id === designId);
  useEffect(() => space && designStored ? holdLock(designId) : undefined, [designId, designStored]);
  const editBlocked = readOnly ? `You are a viewer in ${space?.name ?? 'this space'}: you can open and preview designs, not change them.` : lockMessage(designLock, 'design');
  const editBlockedRef = useRef(editBlocked);
  editBlockedRef.current = editBlocked;
  // Two tabs on the same design: the last save wins, so say so instead of silently overwriting the other tab's work.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== designKey(designId) || !event.newValue) return;
      // Another tab marked it as a redesign: this tab's design carries the mark at once (review db20419 S1b).
      setOriginBump(value => value + 1);
      // Only the mark changed: nothing to warn about.
      const without = (raw: string) => { try { const { origin: _mark, ...rest } = JSON.parse(raw) as Record<string, unknown>; return JSON.stringify(rest); } catch { return raw; } };
      if (event.oldValue && without(event.oldValue) === without(event.newValue)) return;
      setNotice({ text: 'This design was just changed in another browser tab. Edits here will overwrite those changes; reload this tab to see them instead.', error: true });
    };
    // Coming back to the tab re-reads the mark too (a missed event costs nothing then).
    const onFocus = () => setOriginBump(value => value + 1);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    return () => { window.removeEventListener('storage', onStorage); window.removeEventListener('focus', onFocus); };
  }, [designId]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      // AltGr on European Windows keyboards reports Ctrl+Alt: it types characters, it is not a shortcut.
      const mod = (event.ctrlKey || event.metaKey) && !event.altKey;
      const key = event.key.toLowerCase();
      if (mod && key === 'k') { event.preventDefault(); setPaletteOpen(open => !open); return; }
      // Ctrl/Cmd+S never opens the browser's "Save page" dialog, even in Preview or with a dialog open.
      if (mod && key === 's') {
        event.preventDefault();
        if (paletteOpen || modal || preview || viewRef.current === 'case') return;
        const naming = target?.closest<HTMLFormElement>('.version-commit');
        if (naming) naming.requestSubmit(); else openHistory();
        return;
      }
      // The workspace page has no canvas: Delete or Ctrl/Cmd+D there must not change the hidden design.
      if (paletteOpen || modal || viewRef.current === 'case') return;
      const typing = !!target?.closest('input, textarea, select, [contenteditable=true], [role=dialog]');
      if (event.key === 'Escape' && !typing) { selectOne(design.root.id); return; }
      if (typing || preview) return;
      // The dock and the History and AI tabs are not the canvas: only undo and redo reach it from there.
      if (target?.closest('.dock-panel, .right-body') && !(mod && (key === 'z' || key === 'y'))) return;
      if (!mod) {
        // Only when the canvas (or nothing in particular) has focus: Backspace on a rail button must not delete components.
        const onCanvas = !target || target === document.body || !!target.closest('.canvas-stage, .layer-row') && !target.closest('.canvas-tools');
        if ((event.key === 'Delete' || event.key === 'Backspace') && selection.length && onCanvas) { event.preventDefault(); deleteSelected(); return; }
        const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        const step = event.shiftKey ? 8 : 1;
        if (arrows[event.key] && nudgeSelection(arrows[event.key][0] * step, arrows[event.key][1] * step)) event.preventDefault();
        return;
      }
      if (key === 'z' && !event.shiftKey) { event.preventDefault(); undo(); }
      else if (key === 'y' || (key === 'z' && event.shiftKey)) { event.preventDefault(); redo(); }
      else if (key === 'd' && selection.length) { event.preventDefault(); duplicateSelected(); }
      // Copying text the user selected on the page (messages, results) keeps working.
      else if ((key === 'c' || key === 'x') && String(window.getSelection() ?? '').trim()) return;
      else if (key === 'c' && selection.length) { event.preventDefault(); copySelection(); }
      else if (key === 'x' && selection.length) { event.preventDefault(); copySelection(true); }
      else if (key === 'v') { event.preventDefault(); pasteClipboard(); }
      else if (key === 'a') { event.preventDefault(); selectSiblings(); }
      else if (key === 'p' && event.shiftKey) { event.preventDefault(); setPreview(value => !value); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });
  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

  // Undo history (src/history.ts): typing in one inspector field or holding an arrow key becomes one undo step.
  function commit(next: Design, coalesce?: string) {
    if (editBlockedRef.current) { notify(editBlockedRef.current, true); return false; }
    try { parseDesign(next); }
    catch (error) { notify(errorMessage(error), true); return false; }
    record(next, coalesce);
    setRevision(value => value + 1);
    return true;
  }
  function undo() {
    if (editBlockedRef.current) { notify(editBlockedRef.current, true); return; }
    undoStep();
    setRevision(value => value + 1);
  }
  function redo() {
    if (editBlockedRef.current) { notify(editBlockedRef.current, true); return; }
    redoStep();
    setRevision(value => value + 1);
  }
  /** Picking a property Pega listed fills the field's label (if still the sample one) and its choices (if Pega has a picklist). */
  function fromCatalog(node: StudioNode, property: string): Partial<StudioNode> {
    const item = catalog.properties.find(entry => entry.id === property);
    if (!item) return {};
    const sample = createNode(node.kind);
    return {
      ...(node.text === sample.text || !node.text.trim() ? { text: item.label, name: item.label } : {}),
      ...(item.options.length && ['select', 'radio', 'togglegroup', 'tags', 'multiselect', 'checkboxgroup'].includes(node.kind) && (node.detail === sample.detail || !node.detail.trim()) ? { detail: item.options.join('\n') } : {}),
    };
  }
  /** Picking a gradient also makes text readable on it: this component and, for layouts, the texts inside that still use theme colours. */
  function applyGradient(gradient: string) {
    const parsed = parseGradient(gradient);
    if (!parsed) { patch({ gradient }); return; }
    const text = readableOnGradient(parsed, contrastRatio);
    const textKinds = new Set(['heading', 'text', 'metric', 'alert', 'stat', 'list', 'timeline']);
    const paint = (node: StudioNode, top: boolean): StudioNode => ({
      ...node,
      ...(top ? { gradient } : {}),
      ...(!node.color && (top || textKinds.has(node.kind)) ? { color: text } : {}),
      children: node.children.map(child => paint(child, false)),
    });
    const target = findNode(design.root, selected.id);
    if (!target) return;
    const painted = paint(target, true);
    const replace = (node: StudioNode): StudioNode => node.id === painted.id ? painted : { ...node, children: node.children.map(replace) };
    commit({ ...design, root: replace(design.root) }, `patch:${selected.id}:gradient`);
  }
  const designNow = useRef(design);
  designNow.current = design;
  /** One part changed together with what is inside it, on the design as it is now (an upload takes a moment). */
  function changePart(id: string, change: (node: StudioNode) => StudioNode, key: string) {
    const replace = (node: StudioNode): StudioNode => node.id === id ? change(node) : { ...node, children: node.children.map(replace) };
    return commit({ ...designNow.current, root: replace(designNow.current.root) }, `patch:${id}:${key}`);
  }
  async function uploadBackground(id: string, file: File) {
    try {
      const { imageToDataUrl } = await import('./image-upload');
      const url = await imageToDataUrl(file), now = designNow.current, old = findNode(now.root, id);
      if (!old) throw new Error('That part is no longer in the design, so the picture was not added.');
      if (JSON.stringify(now).length - (old.backgroundImage ?? '').length + url.length > MAX_DESIGN_JSON) throw new Error('This design has no room for another uploaded picture (2 MB per design). Use an https address, or remove another picture.');
      if (changePart(id, node => withPicture(node, url), 'backgroundImage')) notify(`Added ${file.name}: it is part of the design now (scaled to fit).`);
    } catch (error) { notify(error instanceof Error ? error.message : String(error), true); }
  }
  function patch(patch: Parameters<typeof updateNode>[2]) {
    return commit({ ...design, root: updateNode(design.root, selected.id, patch) }, `patch:${selected.id}:${Object.keys(patch).sort().join(',')}`);
  }
  const [live, setLive] = useState<{ id: string; patch: NodePatch; label: string; others?: Record<string, NodePatch> } | null>(null);
  /** Freehand canvas resizing: preview on pointer move, commit a single history entry on release. */
  function startResize(event: ReactPointerEvent, item: StudioNode, mode: ResizeMode) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    const node = (event.currentTarget as HTMLElement).closest<HTMLElement>('[data-node-id]');
    const parent = node?.parentElement;
    if (!node || !parent) return;
    if (!selectionSet.has(item.id) && !(event.shiftKey || event.metaKey || event.ctrlKey)) selectOne(item.id);
    const scale = zoom / 100;
    const parentStyle = getComputedStyle(parent);
    let parentContent = parent.getBoundingClientRect().width - (parseFloat(parentStyle.paddingLeft) + parseFloat(parentStyle.paddingRight)) * scale;
    if (parentStyle.display === 'grid') {
      const columns = parentStyle.gridTemplateColumns.split(' ').length;
      parentContent = (parentContent - (parseFloat(parentStyle.columnGap) || 0) * scale * (columns - 1)) / columns;
    }
    const start = { x: event.clientX, y: event.clientY, rect: node.getBoundingClientRect(), parentWidth: Math.max(1, parentContent) };
    const freeCanvas = parentOf(design.root, item.id);
    const inFree = freeCanvas?.kind === 'free';
    let latest: NodePatch = {};
    // Group move: other selected siblings on the same free canvas travel with the dragged item.
    const group = mode === 'move' && inFree && selectionSet.has(item.id)
      ? selection.filter(id => id !== item.id && freeCanvas!.children.some(child => child.id === id) && !lockedIds.has(id)).map(id => findNode(design.root, id)!)
      : [];
    const movingIds = new Set([item.id, ...group.map(entry => entry.id)]);
    const others = mode === 'move' && inFree ? freeCanvas!.children.filter(child => !movingIds.has(child.id) && !hiddenIds.has(child.id)).map(measure) : [];
    const ownSize = mode === 'move' && inFree ? measure(item) : null;
    // The page edge: items may not be dragged or resized past the free canvas's content width.
    const pageWidth = inFree ? start.parentWidth / scale : Infinity;
    const maxX = (width: number) => Math.max(0, pageWidth - width);
    const groupWidths = Object.fromEntries(group.map(entry => [entry.id, measure(entry).w]));
    let latestOthers: Record<string, NodePatch> = {};
    const clamp = (value: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, value)));
    const snap = (value: number, step: number, free: boolean) => free ? value : Math.round(value / step) * step;
    const move = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - start.x;
      const dy = (moveEvent.clientY - start.y) / scale;
      const free = moveEvent.altKey;
      const next: NodePatch = {};
      if (inFree) {
        const dxs = dx / scale;
        if (mode === 'move') {
          next.x = clamp(snap(item.x + dxs, 8, free), 0, maxX(ownSize?.w ?? 0)); next.y = clamp(snap(item.y + dy, 8, free), 0, 20000);
          if (!free && ownSize && others.length) {
            // Smart guides take priority over the 8px grid when an edge or centre lines up with a sibling.
            const raw = snapToGuides({ ...ownSize, x: item.x + dxs, y: item.y + dy }, others, 6);
            if (raw.snappedX) next.x = clamp(raw.x, 0, maxX(ownSize.w));
            if (raw.snappedY) next.y = clamp(raw.y, 0, 20000);
            setGuides(raw.snappedX || raw.snappedY ? { parentId: freeCanvas!.id, v: raw.snappedX ? raw.guides.v : [], h: raw.snappedY ? raw.guides.h : [] } : null);
          }
          const ddx = next.x - item.x, ddy = next.y - item.y;
          latestOthers = Object.fromEntries(group.map(entry => [entry.id, { x: clamp(entry.x + ddx, 0, maxX(groupWidths[entry.id] ?? 0)), y: clamp(entry.y + ddy, 0, 20000) }]));
        }
        if (mode === 'right' || mode === 'corner') next.w = clamp(snap(start.rect.width / scale + dxs, 8, free), 40, Math.max(40, pageWidth - item.x));
        if (mode === 'bottom' || mode === 'corner') next.height = clamp(snap(start.rect.height / scale + dy, 8, free), MIN_HEIGHT, 4000);
        latest = next;
        setLive({ id: item.id, patch: next, others: latestOthers, label: Object.entries(next).map(([key, value]) => `${sizeLabels[key] ?? key} ${value}`).join(' · ') + (group.length ? ` · ${group.length + 1} items` : '') });
        return;
      }
      if (mode === 'right' || mode === 'corner') next.width = clamp(snap((start.rect.width + dx) / start.parentWidth * 100, 5, free), MIN_WIDTH, 100);
      if (mode === 'bottom' || mode === 'corner') next.height = clamp(snap(start.rect.height / scale + dy, 8, free), MIN_HEIGHT, 1200);
      if (mode === 'marginTop') next.marginTop = clamp(snap(item.marginTop - dy, 4, free), 0, 160);
      if (mode === 'marginBottom') next.marginBottom = clamp(snap(item.marginBottom + dy, 4, free), 0, 160);
      if (mode === 'padding') next.padding = clamp(snap(item.padding + dy, 4, free), 0, 96);
      if (mode === 'gap') next.gap = clamp(snap(item.gap + dy, 4, free), 0, 96);
      latest = next;
      const label = Object.entries(next).map(([key, value]) => key === 'width' ? `W ${value}%` : `${sizeLabels[key]} ${value}px`).join(' · ');
      setLive({ id: item.id, patch: next, label });
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      document.body.classList.remove('is-resizing');
      setLive(null);
      setGuides(null);
      if (mode === 'move' && latest.x === item.x && latest.y === item.y) latest = {};
      if (Object.keys(latest).length) {
        if (mode === 'move') dragMoved.current = true;
        let root = updateNode(design.root, item.id, latest);
        for (const [id, value] of Object.entries(latestOthers)) root = updateNode(root, id, value);
        commit({ ...design, root });
      }
    };
    document.body.classList.add('is-resizing');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }
  function resetSize(event: ReactMouseEvent, item: StudioNode, reset: NodePatch) {
    event.preventDefault();
    event.stopPropagation();
    commit({ ...design, root: updateNode(design.root, item.id, reset) });
  }
  function addComponent(kind: Kind, targetId?: string) {
    setRecentParts([kind, ...recentParts.split(',').filter(item => item && item !== kind)].slice(0, 6).join(','));
    const target = targetId ? findNode(design.root, targetId) : isContainer(selected) ? selected : parentOf(design.root, selected.id);
    if (!target) { notify('Select a layout to add a component.', true); return; }
    const child = createNode(kind);
    if (kind === 'region') child.name = `Content region ${regions.length + 1}`;
    if (target.kind === 'free') {
      const bottom = Math.max(0, ...target.children.map(item => item.y + (document.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(item.id)}"]`)?.offsetHeight ?? item.height ?? 80)));
      try { if (commit({ ...design, root: placeFree(design.root, target.id, child, 24, bottom ? bottom + 16 : 24) })) selectOne(child.id); }
      catch (error) { notify(errorMessage(error), true); }
      return;
    }
    try {
      if (commit({ ...design, root: insertNode(design.root, target.id, child) })) { selectOne(child.id); if (compact) setPanelOpen(false); }
    } catch (error) { notify(errorMessage(error), true); }
  }
  /** A part chosen from the "+" between parts: placed right there, its text ready to type over. */
  function insertBeside(kind: Kind, targetId: string, place: 'before' | 'after' | 'right'): string | undefined {
    const child = createNode(kind);
    if (kind === 'region') child.name = `Content region ${regions.length + 1}`;
    setRecentParts([kind, ...recentParts.split(',').filter(item => item && item !== kind)].slice(0, 6).join(','));
    try {
      const root = place === 'right' ? placeAt(design.root, targetId, child, 'right') : placeNear(design.root, targetId, child, place);
      if (commit({ ...design, root })) { selectOne(child.id); if (typedOnPage(child)) setTimeout(() => setEditingText(child.id), 60); return child.id; }
    } catch (error) { notify(errorMessage(error), true); }
    return undefined;
  }
  function deleteSelected() {
    // Locked layers are protected from deletion like they are from moving.
    const ids = topLevel(design.root, selection).filter(id => !lockedIds.has(id));
    if (!ids.length) { if (selection.length) notify('Unlock the layer in Layers to delete it.', true); return; }
    const parent = parentOf(design.root, ids[0]);
    if (commit({ ...design, root: removeMany(design.root, ids) })) { selectOne(parent?.id ?? design.root.id); if (ids.length > 1) notify(`Deleted ${ids.length} components.`); }
  }
  function duplicateSelected() {
    const ids = topLevel(design.root, selection);
    if (!ids.length) return;
    const result = duplicateMany(design.root, ids);
    if (commit({ ...design, root: result.root })) selectMany(result.ids);
  }
  function copySelection(cut = false) {
    const ids = topLevel(design.root, selection);
    if (!ids.length) return;
    const text = serializeClipboard(ids.map(id => findNode(design.root, id)!));
    try { localStorage.setItem(CLIPBOARD_KEY, text); } catch { notify('Could not use the Studio clipboard in this browser.', true); return; }
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    if (cut) deleteSelected();
    notify(`${cut ? 'Cut' : 'Copied'} ${ids.length} component${ids.length > 1 ? 's' : ''}.`);
  }
  function pasteClipboard() {
    let nodes: StudioNode[];
    try { nodes = parseClipboard(localStorage.getItem(CLIPBOARD_KEY) ?? ''); }
    catch (error) { notify(errorMessage(error), true); return; }
    const target = isContainer(selected) ? selected : parentOf(design.root, selected.id) ?? design.root;
    try {
      const result = pasteInto(design.root, target.id, nodes);
      if (commit({ ...design, root: result.root })) selectMany(result.ids);
    } catch (error) { notify(errorMessage(error), true); }
  }
  function nudgeSelection(dx: number, dy: number) {
    const movable = selection.filter(id => parentOf(design.root, id)?.kind === 'free' && !lockedIds.has(id));
    if (!movable.length) return false;
    commit({ ...design, root: nudge(design.root, movable, dx, dy) }, `nudge:${[...movable].sort().join(',')}`);
    return true;
  }
  /** Canvas size of a node in design px (rendered size divided by zoom). */
  function measure(item: StudioNode): Box {
    const element = document.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(item.id)}"]`);
    const rect = element?.getBoundingClientRect();
    const scale = zoom / 100;
    return { id: item.id, x: item.x, y: item.y, w: rect ? rect.width / scale : item.w || 320, h: rect ? rect.height / scale : item.height || 80 };
  }
  const freeParent = selection.length > 1 ? sharedFreeParent(design.root, selection) : undefined;
  function arrange(mode: AlignMode | 'distribute-x' | 'distribute-y') {
    if (!freeParent) return;
    const boxes = selection.map(id => measure(findNode(design.root, id)!));
    const positions = mode === 'distribute-x' ? distributeBoxes(boxes, 'x') : mode === 'distribute-y' ? distributeBoxes(boxes, 'y') : alignBoxes(boxes, mode);
    if (Object.keys(positions).length) commit({ ...design, root: applyPositions(design.root, positions) });
  }
  function selectSiblings() {
    const parent = selected.id === design.root.id ? design.root : parentOf(design.root, selected.id);
    if (parent?.children.length) selectMany(parent.children.filter(child => !lockedIds.has(child.id)).map(child => child.id));
  }
  function runInPega() {
    const pega = loadConfig();
    const launch = runnerLaunch(pega);
    if ('error' in launch) { notify(launch.error, true); return; }
    const runnerPage = runnerUrl();
    // Online, the runner opens at its address now (pop-ups need the click) and gets its ticket by message once ready.
    const runner = window.open(launch.url, launch.name);
    if (!runner) { notify('Allow pop-ups to open the Pega runner.', true); return; }
    // Same-origin studio CSS (Tailwind utilities + theme mapping) styles the static component snapshots in the runner;
    // its @font-face rules stay behind (the runner serves the studio fonts itself: studioCss).
    const css = studioCss();
    // preview: the whole design, for views that use a template published from the studio (the runner draws it itself).
    // templates: every design published as a FORM template (by component key), so the runner draws the right screen
    // for each assignment, including other steps of a case flow. They share the studio CSS sent once in the payload.
    const templates: Record<string, unknown> = {};
    for (const [key, id] of Object.entries(publishedTemplates())) {
      try {
        const source = id === designId ? design : loadStoredDesign(id);
        templates[key] = previewPayload(source, resolveTheme(source.theme), { dark: isDark, css: '' });
        // Its Display-as companion Fields (chips, stars, slider, tags shown for Pega's field): one node each, by their key.
        for (const node of flatten(source.root)) if (displayAsFieldKinds.has(node.kind) && node.property) templates[displayAsKey(key, node)] = previewPayload(singleNodeDesign(source, node), resolveTheme(source.theme), { dark: isDark, css: '' });
      }
      catch { /* design deleted since it was published */ }
    }
    // Your own components published as Pega Fields (Display as in Pega's own form): one node each, by their key.
    for (const [key, record] of Object.entries(publishRecords())) {
      if (record.kind !== 'field' || record.whole || record.selection.length !== 1 || key in templates) continue;
      try {
        const source = record.designId === designId ? design : loadStoredDesign(record.designId);
        const node = findNode(source.root, record.selection[0]);
        if (node && ownFieldOf(source, [node])) templates[key] = previewPayload(singleNodeDesign(source, node), resolveTheme(source.theme), { dark: isDark, css: '' });
      } catch { /* design deleted since it was published */ }
    }
    const payload = { ...runPayload(design, resolveTheme(design.theme), isDark, pega.caseType, css), preview: previewPayload(design, resolveTheme(design.theme), { dark: isDark, css, live: previewLive }), templates };
    if (HOSTED) {
      // The design goes to the online runner through the database (readable only with this account's runner ticket).
      // The ticket goes only to the runner's own origin; the runner waits for it before it starts (config-override.ts).
      Promise.all([issueRunnerTicket(), putRunnerPayload(payload)])
        .then(([ticket]) => {
          const origin = new URL(runnerPage).origin;
          const give = () => { try { runner.postMessage({ type: 'studio-runner-ticket', ticket, root: pegaRoot() }, origin); } catch { /* closed */ } };
          const onAsk = (event: MessageEvent) => { if (event.origin === origin && (event.data?.type === 'studio-runner-ticket-request' || event.data?.type === 'studio-runner-ready')) give(); };
          window.addEventListener('message', onAsk);
          give();
          [500, 1500, 3000, 6000].forEach(delay => setTimeout(give, delay));
          setTimeout(() => window.removeEventListener('message', onAsk), 60000);
        })
        .catch(error => { notify(friendlyError(error), true); });
    } else {
      // Also hand the design to the studio server: any runner tab (even one this window has no link to) loads it from there.
      fetch('/runner-payload', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-studio-run': '1' }, body: JSON.stringify(payload) }).catch(() => undefined);
    }
    const send = () => runner.postMessage(payload, new URL(runnerPage).origin);
    const onReady = (event: MessageEvent) => { if (event.origin === new URL(runnerPage).origin && event.data?.type === 'studio-runner-ready') send(); };
    window.addEventListener('message', onReady);
    [1500, 4000, 9000].forEach(delay => setTimeout(send, delay));
    setTimeout(() => window.removeEventListener('message', onReady), 30000);
    notify(`Opening the Pega ${pega.pegaVersion} React SDK runner on ${new URL(runnerPage).host}${HOSTED ? '' : ' (started by npm start)'}.`);
  }
  function openExport(target: ExportTarget = exportTarget, source: Design = design) {
    // A case type's app is exported from its workspace (Export app); the top-bar Export always offers the screen's choices.
    if (target === 'flow') target = 'app';
    try {
      const files = target === 'sdk' ? exportReactSdk(source) : target === 'app' ? exportReactApp(source) : target === 'starter' ? exportSdkStarter(source, resolveTheme(source.theme), isDark) : exportBlueprint(source);
      setExportTarget(target);
      setExportQuestion(unapprovedCodeQuestion([source]));
      setExportFiles(files);
      setExportFile(Object.keys(files)[0]);
      setModal('export');
    } catch (error) { notify(errorMessage(error), true); }
  }
  /** Copy as story: a Jira / Azure DevOps user story for this screen (src/story.ts), put on the clipboard. */
  function copyStory(format: 'markdown' | 'text') {
    const text = format === 'markdown' ? storyMarkdown(design, issues) : storyText(design, issues);
    if (!navigator.clipboard) { notify('This browser does not allow copying here. Use a secure (https or localhost) page.', true); return; }
    navigator.clipboard.writeText(text).then(() => notify(`User story copied as ${format === 'markdown' ? 'Markdown' : 'plain text'}. Paste it into Jira or Azure DevOps and fill in the "As a …" line.`), () => notify('Could not copy the story: the browser refused the clipboard.', true));
  }
  /** Design tokens of this design's look (src/design-tokens.ts): W3C Design Tokens JSON or CSS custom properties. */
  function downloadTokens(format: 'json' | 'css') {
    const name = `${design.name.replace(/[^a-zA-Z0-9-]/g, '-').toLowerCase() || 'design'}-tokens`;
    if (format === 'json') download(new Blob([tokensJson(design)], { type: 'application/json' }), `${name}.tokens.json`);
    else download(new Blob([tokensCss(design)], { type: 'text/css' }), `${name}.css`);
    notify(format === 'json' ? 'Design tokens downloaded (W3C Design Tokens format).' : 'Design tokens downloaded as CSS custom properties.');
  }
  const setTheme = (theme: Partial<ThemeSettings>) => commit({ ...design, theme: { ...design.theme, ...theme } });
  function exportZip() {
    if (exportQuestion && !window.confirm(exportQuestion)) return;
    const files = Object.fromEntries(Object.entries(exportFiles).map(([name, text]) => [name, strToU8(text)]));
    const bytes = zipSync(files);
    download(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }), `${(exportTarget === 'flow' && exportFlowName ? exportFlowName : design.name).replace(/[^a-zA-Z0-9-]/g, '-').toLowerCase()}-${exportTarget === 'sdk' ? 'react-sdk' : exportTarget === 'starter' ? 'sdk-starter' : exportTarget === 'app' ? 'react-app' : exportTarget === 'flow' ? 'case-flow-app' : 'blueprint'}.zip`);
    if (exportTarget === 'flow' && exportFlowId) {
      const screens = Object.keys(exportFiles).filter(name => name.startsWith('src/screens/')).length;
      setJourney(saveJourney({ exported: { ...loadJourney().exported, [exportFlowId]: { at: Date.now(), screens } } }));
      setCaseRefresh(count => count + 1);
    }
    notify(exportTarget === 'sdk' ? 'React SDK component downloaded. Follow README.txt to add it to your SDK app.' : exportTarget === 'app' || exportTarget === 'flow' ? 'React app downloaded. Run npm install, then npm run dev (see README.md).' : 'Blueprint downloaded. Pega integration and validation are still required.');
  }
  async function importDesign(file?: File) {
    if (!file) return;
    try {
      // A design JSON or a ZIP exported from the studio (its design.json).
      if (noRoom()) return;
      const imported = designFromFile(new Uint8Array(await file.arrayBuffer()));
      // Always a new design: importing must never overwrite the design that happens to be open (in a team space that
      // would replace a shared item for everyone).
      openDesign(crypto.randomUUID(), { ...imported, name: uniqueName(imported.name, listDesigns().map(entry => entry.name)) }, `Imported "${imported.name}" as a new design. Your previous design is in My designs.`);
    } catch (error) { notify(`Import failed: ${errorMessage(error)}`, true); }
  }
  /** Opens a design in the editor. History starts fresh; the previous design is already saved. */
  function openDesign(id: string, next: Design, message?: string) {
    setDesignId(id);
    resetHistory(next);
    setVersions(listVersions(id));
    selectOne(next.root.id);
    setRevision(value => value + 1);
    if (message) notify(message);
  }
  /** Insert → App shells: a new shell design from a template (its own design, so any case type can use it and a team
   *  space shares it), opened to change. */
  function newShell(template: (typeof shellTemplates)[number]) {
    if (readOnly) { notify(editBlocked || 'You are a viewer in this space: you cannot add designs.', true); return; }
    if (noRoom()) return;
    const created = createDesign('blank');
    const newId = crypto.randomUUID();
    const project = liveProject()?.key ?? '';
    if (project) moveDesign(newId, project);
    const name = uniqueName(`${template.title} shell`, listDesigns().map(entry => entry.name));
    // The Work Portal's own items come attached: one New item per case type of the connected application (else per
    // case type Connect read into the catalogue; else the exported app's own case type).
    const live = liveProject();
    const types = live?.caseTypes.length ? live.caseTypes.map(type => ({ name: type.name, id: type.id })) : catalogCaseTypes(catalog?.properties ?? []);
    const appName = live ? projectName(loadConfig()) || 'My app' : 'My app';
    openDesign(newId, { ...created, name, root: { ...template.build(appName, types), padding: 0 } }, `New App shell "${name}". Change its menu and areas; a case type uses it from App pages → App shell → My design.`);
  }
  function loadTemplate(id: TemplateId, project = liveProject()?.key ?? '', name?: string) {
    if (noRoom()) return;
    const created = createDesign(id);
    const newId = crypto.randomUUID();
    // Projects home: made while connected = in the live project; offline = My designs.
    if (project) moveDesign(newId, project);
    openDesign(newId, { ...created, name: uniqueName(name ? `${name} screen` : created.name, listDesigns().map(entry => entry.name)) }, `${id === 'blank' ? 'New blank design created' : 'New design created from the template'}. Your previous design is in My designs.`);
  }
  /** My work → New → From your AI tool: a screen file always becomes a new design, so nothing is ever written over. */
  function openOwnScreen(next: Design) {
    if (readOnly) { notify(editBlocked || 'You are a viewer in this space: you cannot add designs.', true); return; }
    if (noRoom()) return;
    const newId = crypto.randomUUID(), project = liveProject()?.key ?? '';
    if (project) moveDesign(newId, project);
    const name = uniqueName(next.name, listDesigns().map(entry => entry.name));
    setModal(null); leaveCase();
    openDesign(newId, { ...next, name }, `Opened “${name}” as a new design. Your previous design is in My designs.`);
  }
  /** Insert → Yours → Published to Pega → Republish: opens the design a component was published from and the same
   *  publish dialog (Publish to Pega for a whole-design form template, the DX export for the rest), which suggests the
   *  same name from the publish record, so the views that use it keep working (src/component-health.ts). */
  function republishFrom(key: string, record: PublishRecord, pegaFields = false) {
    let next: Design;
    try { next = record.designId === designId ? design : loadStoredDesign(record.designId); }
    catch { notify(`The design ${key} was published from is not in this browser any more.`, true); return; }
    if (record.designId !== designId) openDesign(record.designId, next, `Opened "${next.name}" to republish ${key}.`);
    if (record.kind === 'form' && record.whole) { setSwapFields(pegaFields); setModal('deploy'); return; }
    const ids = record.whole ? [] : record.selection.filter(id => !!findNode(next.root, id));
    setDxIds(ids.length ? ids : [next.root.id]);
    setModal('dx');
  }
  function openSaved(id: string) {
    if (id === designId) return;
    try { openDesign(id, loadStoredDesign(id), 'Design opened'); }
    catch (error) { notify(errorMessage(error), true); }
  }
  // ---- Case flow preview: click through each designed step of a flow in Preview mode ----
  const [flowRun, setFlowRun] = useState<{ flow: CaseFlow; index: number } | null>(null);
  // Each flow step starts at the top: a short screen after a long scrolled one would otherwise look empty.
  useEffect(() => { stageRef.current?.scrollTo({ top: 0 }); }, [flowRun?.index, flowRun?.flow.id]);
  const runSteps = flowRun ? flowSteps(flowRun.flow).filter(({ step }) => step.designId && designs.some(entry => entry.id === step.designId)) : [];
  /** Shows one screen of a flow preview; false when it could not (no screens, or the design cannot be read). */
  function showFlowStep(flow: CaseFlow, index: number): boolean {
    const steps = flowSteps(flow).filter(({ step }) => step.designId && listDesigns().some(entry => entry.id === step.designId));
    const entry = steps[index];
    if (!entry) { notify('This flow has no designed screens yet.', true); return false; }
    try { if (entry.step.designId !== designId) openDesign(entry.step.designId, loadStoredDesign(entry.step.designId)); }
    catch (error) { notify(errorMessage(error), true); return false; }
    setFlowRun({ flow, index });
    setPreview(true);
    return true;
  }
  // Leaving Preview mode (Edit button, Esc in the top bar) ends the flow preview.
  useEffect(() => {
    // A flow preview started from the workspace goes back to it, at the place it left (review fb890da 6, 14).
    if (!preview) { setFlowRun(null); if (previewFromCase.current) { previewFromCase.current = false; openCase(); } }
  }, [preview]); // eslint-disable-line react-hooks/exhaustive-deps
  function startFlowPreview(flow: CaseFlow) {
    setModal(null);
    const fromCase = viewRef.current === 'case';
    if (fromCase) setView('design');
    const started = showFlowStep(flow, 0);
    // Only a preview that started comes back to the workspace on exit; one that could not start stays on the workspace.
    previewFromCase.current = fromCase && started;
    if (fromCase && !started) setView('case');
  }
  function exitFlowPreview() { setFlowRun(null); setPreview(false); }
  function openFlowExport(flow: CaseFlow) {
    try {
      // The step screens, the app pages designed for the flow (home, case page, shell) and the pages its menu opens.
      const seen = new Map<string, Design | undefined>();
      const read = (id: string) => { if (!seen.has(id)) { try { seen.set(id, id === designId ? design : loadStoredDesign(id)); } catch { seen.set(id, undefined); } } return seen.get(id); };
      const loaded = Object.fromEntries(flowDesignIds(flow, read).flatMap(id => { const found = read(id); return found ? [[id, found]] : []; }));
      const files = exportFlowApp(flow, loaded);
      setExportTarget('flow'); setExportFlowName(flow.name); setExportFlowId(flow.id); setExportQuestion(unapprovedCodeQuestion(Object.values(loaded))); setExportFiles(files); setExportFile('src/FlowApp.tsx'); setModal('export');
    } catch (error) { notify(errorMessage(error), true); }
  }
  function saveNewDesign(next: Design) { const full = noRoomFor('design'); if (full) { notify(full, true); throw new Error(full); } const id = crypto.randomUUID(); saveDesign(id, { ...next, name: uniqueName(next.name, listDesigns().map(entry => entry.name)) }); setDesigns(listDesigns()); return id; }
  function duplicateDesign(id: string) {
    if (noRoom()) return;
    try {
      const source = id === designId ? design : loadStoredDesign(id);
      const copyId = crypto.randomUUID();
      saveDesign(copyId, { ...structuredClone(source), name: uniqueName(`${source.name} copy`, listDesigns().map(entry => entry.name)) });
      copyVersions(id, copyId);
      saveDesign(designId, design);
      setDesigns(listDesigns());
      notify('Design duplicated.');
    } catch (error) { notify(errorMessage(error), true); }
  }
  function removeDesign(id: string) {
    // In a space a redesign is not deleted before its mark has reached the space: deleted, an unmarked copy would be all
    // the space keeps (review afe8fbf SAFETY).
    const isRedesign = !!storedOrigin(id) || linkedRedesignIds().includes(id);
    if (activeSpace() && isRedesign && (!canEditSpace() || unsynced(id))) {
      setConfirmDelete(null);
      const sync = syncStatus();
      notify(!canEditSpace() ? 'Viewers cannot delete a redesigned screen in a team space.'
        : !navigator.onLine ? 'Not deleted: you are offline, and this redesign has not reached the space with its mark yet.'
        : `Not deleted yet: this redesign has not reached the space with its mark${sync.state === 'error' && sync.message ? ` (${sync.message})` : ' (someone may have it open)'}. Try again later.`, true);
      return;
    }
    deleteDesign(id);
    setConfirmDelete(null);
    const remaining = listDesigns();
    setDesigns(remaining);
    if (id !== designId) { notify('Design deleted.'); return; }
    let next: Design | null = null;
    try { if (remaining[0]) next = loadStoredDesign(remaining[0].id); } catch { /* unreadable: start blank below */ }
    if (remaining[0] && next) openDesign(remaining[0].id, next, 'Design deleted. Opened your most recent design.');
    else openDesign(crypto.randomUUID(), createDesign('blank'), 'Design deleted. Started a blank design.');
  }
  function saveVersion() {
    try {
      commitVersion(designId, design, versionMessage);
      setVersions(listVersions(designId));
      setVersionMessage('');
      notify('Version saved.');
    } catch (error) { notify(`Could not save the version: ${errorMessage(error)}`, true); }
  }
  function restoreVersion(version: Version) {
    try {
      const restored = parseDesign(structuredClone(version.design));
      if (commit(restored)) { selectOne(restored.root.id); notify(`Restored "${version.message}". Use Undo to go back.`); }
    } catch (error) { notify(errorMessage(error), true); }
  }
  function onDrop(event: DragEvent, target: StudioNode, side: Side | null = null) {
    event.preventDefault();
    event.stopPropagation();
    setOverId(null);
    setOverSide(null);
    if (side) {
      try {
        const value: unknown = JSON.parse(event.dataTransfer.getData(DRAG_TYPE));
        if (!value || typeof value !== 'object') throw new Error('Drag a component from this studio.');
        let child: StudioNode | undefined;
        if ('kind' in value && typeof value.kind === 'string' && kinds.includes(value.kind as Kind)) child = createNode(value.kind as Kind);
        else if ('id' in value && typeof value.id === 'string') child = findNode(design.root, value.id);
        if (!child) throw new Error('This component cannot be dropped here.');
        const root = placeAt(design.root, target.id, child, side);
        if (root === design.root || commit({ ...design, root })) selectOne(child.id);
      } catch (error) { notify(errorMessage(error), true); }
      return;
    }
    if (target.kind === 'free') {
      try {
        const value: unknown = JSON.parse(event.dataTransfer.getData(DRAG_TYPE));
        if (!value || typeof value !== 'object') throw new Error('Drag a component from this studio.');
        let child: StudioNode | undefined;
        if ('kind' in value && typeof value.kind === 'string' && kinds.includes(value.kind as Kind)) child = createNode(value.kind as Kind);
        else if ('id' in value && typeof value.id === 'string') child = findNode(design.root, value.id);
        if (!child) throw new Error('This component cannot be dropped here.');
        const surface = (event.currentTarget as HTMLElement).querySelector<HTMLElement>(':scope > .node-content') ?? (event.currentTarget as HTMLElement);
        const rect = surface.getBoundingClientRect();
        const scale = zoom / 100;
        const snap = (value: number) => event.altKey ? value : Math.round(value / 8) * 8;
        // Keep the drop inside the page and off other components.
        const pageWidth = surface.clientWidth - parseFloat(getComputedStyle(surface).paddingLeft) - parseFloat(getComputedStyle(surface).paddingRight);
        const size = findNode(design.root, child.id) ? measure(child) : { w: freeWidth(child), h: child.height || 80 };
        const wanted = { id: child.id, x: Math.max(0, snap((event.clientX - rect.left) / scale - 12)), y: Math.max(0, snap((event.clientY - rect.top) / scale - 12)), w: size.w, h: size.h };
        const inside = { ...wanted, ...fitInside(wanted, pageWidth) };
        const spot = findFreeSpot(inside, target.children.filter(sibling => sibling.id !== child!.id && !hiddenIds.has(sibling.id)).map(measure));
        const placed = inside.w !== wanted.w ? { ...child, w: inside.w } : child;
        if (commit({ ...design, root: placeFree(design.root, target.id, placed, spot.x, spot.y) })) selectOne(child.id);
      } catch (error) { notify(errorMessage(error), true); }
      return;
    }
    try {
      const value: unknown = JSON.parse(event.dataTransfer.getData(DRAG_TYPE));
      if (!value || typeof value !== 'object') throw new Error('Drag a component from this studio.');
      if ('kind' in value && typeof value.kind === 'string' && kinds.includes(value.kind as Kind)) {
        addComponent(value.kind as Kind, target.id);
      } else if ('id' in value && typeof value.id === 'string') {
        if (commit({ ...design, root: moveNode(design.root, value.id, target.id) })) selectOne(value.id);
      } else throw new Error('This component cannot be dropped here.');
    } catch (error) { notify(errorMessage(error), true); }
  }
  function startDrag(event: DragEvent, payload: DragPayload) {
    event.stopPropagation();
    event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(payload));
    event.dataTransfer.effectAllowed = 'id' in payload ? 'move' : 'copy';
  }
  /** A section that starts closed (src/closed-sections.ts): in Preview it opens and closes as in Pega; while editing it stays open, with a note. */
  function foldedSection(item: StudioNode, inner: ReactNode, scope: { record?: Record<string, unknown>; ghost?: boolean }): ReactNode {
    const fold = foldOf(item, design.root)!;
    if (!preview) return <><span className="starts-closed"><ChevronDown size={14} aria-hidden="true" /> Starts closed</span>{inner}</>;
    return <><style>{FOLD_CSS}</style><StudioFold title={fold.title} heading={renderNode(fold.heading, false, scope)}>
      <div className="layout-column node-content" style={{ gap: item.gap }}>{fold.rest.map(child => renderNode(child, false, scope))}</div>
    </StudioFold></>;
  }
  /** scope.record: the sample record of the record layout around (src/record-source.ts), "{.X}" shows its values;
   *  scope.ghost: the second sample row of a repeat, drawn without selection, dragging or ids. */
  function renderNode(source: StudioNode, inFree = false, scope: { record?: Record<string, unknown>; ghost?: boolean; of?: Design } = {}): ReactNode {
    if (!preview && hiddenIds.has(source.id) && source.id !== design.root.id) return null;
    const locked = !preview && lockedIds.has(source.id);
    const dragged = live?.id === source.id ? { ...source, ...live.patch } : live?.others?.[source.id] ? { ...source, ...live.others[source.id] } : source;
    const moved = appPreviewOn && dragged.kind === 'appnav' ? { ...dragged, value: activeMenuItem(dragged) } : dragged;
    const record = isRecordLayout(moved) ? sampleRecord(moved) : scope.record;
    const caseReader = hasShownValues ? (path: string) => caseValueAt(shownValues, path) : undefined;
    const item = record || caseReader ? withSampleRecord(moved, record, preview, caseReader) : moved;
    // Rules (src/rules.ts): in Preview a component shows, is required or read-only as its conditions say.
    const rule = item.rules ? ruleState(item.rules, item.required, property => shownValues[canvasKey(property)]) : null;
    if (preview && rule && !rule.visible) return null;
    // T0-4: a disabled fieldset disables native controls, but Radix's slider (role=slider) must be told itself.
    const readOnlyField = preview && rule?.readOnly === true;
    const Icon = icons[item.kind];
    const chosen = selected.id === item.id && !preview;
    const inMulti = !preview && !chosen && selectionSet.has(item.id);
    const container = isContainer(item);
    const isRoot = item.id === design.root.id;
    const layoutStyle: CSSProperties = {
      gap: item.gap, padding: item.padding,
      ...(item.height && container ? { minHeight: '100%' } : {}),
      ...(item.kind === 'free' ? { minHeight: freeHeight(item) } : {}),
      ...(item.kind === 'row' ? { gridTemplateColumns: columnTemplate(item.columns, item.gap) } : {}),
    };
    const boxStyle: CSSProperties = {
      width: item.width ? `${item.width}%` : undefined,
      minHeight: item.height || undefined,
      marginTop: item.marginTop || undefined,
      marginBottom: item.marginBottom || undefined,
      alignSelf: item.align === 'stretch' ? undefined : alignSelf[item.align],
      justifySelf: item.align === 'stretch' ? undefined : item.align,
    };
    if (inFree) Object.assign(boxStyle, { position: 'absolute', left: item.x, top: item.y, width: item.w || undefined, height: item.height || undefined, minHeight: undefined, marginTop: undefined, marginBottom: undefined, alignSelf: undefined, justifySelf: undefined });
    const colorStyle: CSSProperties = {
      color: item.color || undefined, background: item.background || undefined, ...gradientBox(item, containers),
      ...(item.borderColor ? { border: `1px solid ${item.borderColor}` } : {}),
    };
    if (!['button', 'badge', 'card'].includes(item.kind)) Object.assign(boxStyle, colorStyle);
    let content: ReactNode;
    if (container) {
      const inner = <>
        {item.children.map(child => renderNode(child, item.kind === 'free', { record, ghost: scope.ghost }))}
        {guides?.parentId === item.id && <>{guides.v.map(x => <span key={`v${x}`} className="smart-guide guide-v" style={{ left: x }} />)}{guides.h.map(y => <span key={`h${y}`} className="smart-guide guide-h" style={{ top: y }} />)}</>}
        {!item.children.length && <div className="empty-layout"><Plus size={20} /><span>{preview ? 'Empty layout' : item.kind === 'free' ? 'Free canvas: drop components anywhere, then drag to move and pull the handles to resize' : 'Drop components here'}</span>
          {!preview && item.id === design.root.id && <div className="empty-starts" onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
            <span>Or start from</span>
            <button type="button" className="button secondary small" onClick={() => { setCompTab('sections'); showTab('components'); }}>A section</button>
            <button type="button" className="button secondary small" onClick={() => newLayout ? openWork('designs', true) : setModal('home')}>A template</button>
            <button type="button" className="button secondary small" onClick={() => openAi()}>A description (AI)</button>
          </div>}</div>}
      </>;
      content = item.kind === 'conversation'
        ? preview
          // Preview: the real conversation, answers kept with the other preview values.
          ? <div className="node-content layout-conversation" style={{ padding: item.padding }}><StudioChat {...chatSpec(item, resolveTheme(shownTheme), shownTheme.radius)} summary={item.options?.summary !== false} values={shownValues} ruleOf={field => ruleState(chatNodes(item).find(question => question.id === field.id)?.rules, field.required, property => shownValues[property])} check={(field, answer, label) => valueProblem(answer, chatNodes(item).find(question => question.id === field.id)?.rules?.check, false, label)} set={(property, value) => setFormValues(current => ({ ...current, [property]: value }))} /></div>
          // Editing: the questions as fields, under a note on how they are asked.
          : <div className={`node-content layout-conversation layout-column`} style={layoutStyle}>
              <p className="conversation-note"><MessagesSquare size={14} /> {item.text || 'Conversation'} · asks {chatFields(item).length} question{chatFields(item).length === 1 ? '' : 's'} one at a time (Preview to try it)</p>
              {inner}
            </div>
        : item.kind === 'card'
        // A card set to be a Pega group shows Pega's group heading (its text), with the fold arrow when it can collapse.
        ? <Card className={`node-content layout-${item.kind}`} style={{ ...layoutStyle, ...colorStyle }}>{item.options?.pegaGroup === true && item.options?.pegaGroupNewScreen === true && (() => { const screens = screensOf(design); const at = screens.findIndex(screen => screen.sections[0]?.id === item.id); return at > 0 ? <div className="pega-screen-break" title="Pega's multi-step form: this section starts a new screen (Next / Previous)">Screen {at + 1} of {screens.length} · {screens[at].title}</div> : null; })()}{item.options?.pegaGroup === true && <div className="pega-group-title">{item.options?.pegaGroupCollapsible === true && <ChevronDown size={16} aria-hidden="true" />}<b>{pegaGroupHeading(item)}</b></div>}{foldOf(item, design.root) ? foldedSection(item, inner, { record, ghost: scope.ghost }) : inner}</Card>
        : <div className={`node-content layout-${item.kind}${shellFrameClass(item)}`} style={layoutStyle}>{inner}</div>;
    if (item.kind === 'free') content = <>{content}<style>{freeStackCss(item, `.${freeName(item)}`, `.${freeName(item)} > .node-content`)}</style></>;
    }
    // A display part in a style other than Classic (rich.ts PART_LOOKS): drawn by the studio's markup, as in the export.
    else if (lookOf(item) && !isRich(item.kind)) content = <div className="rich-node" dangerouslySetInnerHTML={{ __html: richMarkup(withLiveRows(item)) }} />;
    else switch (item.kind) {
      case 'region': content = appPreviewOn && !scope.ghost && shellAreaOf(item.name) === 'work'
        ? <AppPreviewPage page={appPage as Exclude<AppPage, ''>} flow={shellFlow} shellName={sampleCaseName(shellNav, design.name)} inPane={previewPane} homeDesign={previewDesign(shellFlow?.pages?.home)} caseDesign={previewDesign(shellFlow?.pages?.casePage)} pageDesign={appPage.startsWith('page:') ? previewDesign(appPage.slice(5)) : undefined} draw={shown => <div inert>{renderNode(stampLibrary(shown.root, shown.library), false, { ghost: true })}</div>} />
        : pegaListOf(item) ? <PegaListPreview node={item} /> : <div className="pega-region"><div className="region-symbol"><LayoutTemplate size={21} /></div><strong>{item.name || 'Content region'}</strong><span>{item.detail}</span>{!shellAreaOf(item.name) && <small><span className="tiny-dot" /> Pega content region</small>}</div>; break;
      case 'heading': {
        // Tag and size follow the level and where the design lands; "See it as Pega" shows the published size.
        const Tag = headingTag(item, seeAsPega && usedFor.usedFor !== 'page' ? 'pega' : usedFor.usedFor === 'step' ? 'step' : 'page');
        content = <Tag className={`${item.level === 'page' ? 'text-2xl' : item.level === 'subsection' ? 'text-base' : 'text-xl'} font-semibold tracking-tight text-foreground whitespace-pre-wrap break-words ${item.level && seeAsPega ? 'pega-level' : ''}`}>{item.text}</Tag>; break;
      }
      case 'text': content = <p className={cn('text-sm whitespace-pre-wrap break-words', { neutral: 'text-muted-foreground', purple: 'text-primary font-semibold', green: 'text-success', amber: 'text-warning', red: 'text-destructive' }[item.tone])}>{item.text}</p>; break;
      case 'metric': {
        // With a recorded case's value on the canvas, the note "not connected" would be untrue.
        const fromCase = !!caseLayer && !!item.property && caseValueAt(shownValues, item.property) !== undefined;
        content = <div className="design-metric"><span>{item.detail}</span><strong className={`tone-${item.tone}`}>{item.text}</strong>{!fromCase && <small>Sample value · not connected</small>}</div>; break;
      }
      case 'badge': content = <Badge variant={(item.variant || badgeVariant[item.tone]) as BadgeVariant} style={colorStyle}>{item.text}</Badge>; break;
      case 'button': content = <Button variant={(item.variant || (item.tone === 'neutral' ? 'outline' : item.tone === 'red' ? 'destructive' : 'default')) as ButtonVariant} style={colorStyle} className="h-auto min-h-9 max-w-full whitespace-normal text-left" type="button" aria-disabled="true" title="Visual placeholder. Bind an action during Pega integration." onClick={event => event.preventDefault()}>{item.text}<ArrowRight /></Button>; break;
      case 'divider': content = <Separator />; break;
      case 'input': case 'date': case 'textarea': case 'select': case 'slider': {
        const id = `c-${item.id}`;
        const set = capture(item);
        // A recorded case's value (W4): shown once when the screen opens (and again after another case is picked); a
        // field the case has no value for stays empty. Uncontrolled, so typing works exactly as before.
        const shown = fieldShownValue(item, item.property ? caseValueAt(shownValues, item.property) : undefined);
        const sliderStart = shown !== '' && Number.isFinite(Number(shown)) ? Number(shown) : item.value;
        const area = item.kind === 'textarea' ? item.options?.voice === true
          ? <span className="scan-input voice-input"><Textarea id={id} placeholder={item.detail} defaultValue={shown || undefined} onChange={event => set(event.target.value)} /><span className="scan-button" title="Voice input (Pega's SpeechToTextButton, Infinity 25.1.2+)" aria-hidden="true"><Mic size={16} /></span></span>
          : <Textarea id={id} placeholder={item.detail} defaultValue={shown || undefined} onChange={event => set(event.target.value)} /> : null;
        // Only Pega and the runner have this button (it calls Pega's own AI), so the exported app's picture goes without.
        const control = area ? item.options?.rewrite === true && seeAsPega ? <span className="rewrite-input">{area}<span className="rewrite-button" title="Opens Pega's AI rewrite window, where Pega's GenAI is switched on" aria-hidden="true">Rewrite with AI</span></span> : area
          : item.kind === 'select' ? <Select id={id} options={lines(item.detail).map(entry => choiceParts(entry))} defaultValue={shown || undefined} onValueChange={set} />
          : item.kind === 'slider' ? <Slider key={`${item.value}:${scaleOf(item).min}:${scaleOf(item).max}:${scaleOf(item).step}`} defaultValue={[withinScale(sliderStart, scaleOf(item))]} min={scaleOf(item).min} max={scaleOf(item).max} step={scaleOf(item).step} disabled={readOnlyField} onValueChange={([value]) => set(value)} />
          : inputTypeOf(item) === 'scan'
            // A barcode / QR field: Pega's Scanner draws a camera button at the end of the input (published fields).
            ? <span className="scan-input"><Input id={id} type="text" placeholder={item.detail} defaultValue={shown || undefined} onChange={event => set(event.target.value)} /><span className="scan-button" title="Scan a barcode or QR code (Pega's Scanner, Infinity 26.1.1+)" aria-hidden="true"><ScanLine size={16} /></span></span>
          : <Input id={id} type={htmlInputType(item)} placeholder={item.detail} defaultValue={shown || undefined} onChange={event => set(isNumericInput(item) && event.target.value !== '' ? Number(event.target.value) : event.target.value)} />;
        content = <div className="grid gap-2"><Label htmlFor={id}>{item.text}{item.required && <span className="text-destructive"> *</span>}</Label>{hidesTyping(item) ? <Sensitive label={item.text}>{control}</Sensitive> : control}</div>; break;
      }
      case 'checkbox': case 'switch': {
        const id = `c-${item.id}`;
        const checkedValue = item.property ? caseValueAt(shownValues, item.property) : undefined;
        const checked = checkedValue === true || checkedValue === 'true';
        content = <div className="flex items-center gap-2">{item.kind === 'switch' ? <Switch id={id} defaultChecked={checked} onCheckedChange={capture(item)} /> : <Checkbox id={id} defaultChecked={checked} onCheckedChange={value => capture(item)(value === true)} />}<Label htmlFor={id}>{item.text}{item.required && <span className="text-destructive"> *</span>}</Label></div>; break;
      }
      case 'radio': content = <div className="grid gap-3"><Label>{item.text}{item.required && <span className="text-destructive"> *</span>}</Label><RadioGroup name={`c-${item.id}`} options={lines(item.detail).map(entry => choiceParts(entry))} defaultValue={fieldShownValue(item, item.property ? caseValueAt(shownValues, item.property) : undefined) || undefined} onValueChange={capture(item)} /></div>; break;
      case 'tabs': content = <Tabs tabs={lines(item.detail).map(entry => { const [label, shown] = pair(entry); return { label, body: shown || item.text }; })} />; break;
      case 'accordion': content = <Accordion items={lines(item.detail).map(entry => { const [label, shown] = pair(entry); return { label, body: shown || item.text }; })} />; break;
      case 'table': content = <div className="grid gap-2"><p className="text-sm font-medium">{item.text}</p><Table rows={tableRows(item.detail)} label={item.text || item.name} /></div>; break;
      case 'avatar': content = <div className="flex items-center gap-3"><Avatar name={item.text} /><div><p className="text-sm font-medium">{item.text}</p><p className="text-sm text-muted-foreground">{item.detail}</p></div></div>; break;
      case 'timeline': content = <ol className="relative ms-2 border-s ps-5" aria-label={item.text}>{lines(withLiveRows(item).detail).map((entry, index) => { const [title, time = ''] = entry.split('|').map(part => part.trim()); return <li key={index} className="relative pb-4 last:pb-0"><span className="absolute -start-[1.6rem] top-1 size-2.5 rounded-full border-2 border-background bg-primary" /><p className="text-sm font-medium">{title}</p><p className="text-xs text-muted-foreground">{time}</p></li>; })}</ol>; break;
      case 'alert': {
        const variant = item.tone === 'red' ? 'destructive' : item.tone === 'green' ? 'success' : item.tone === 'amber' ? 'warning' : 'default';
        content = <div role="alert" className={alertVariants({ variant })}>{item.tone === 'neutral' || item.tone === 'purple' ? <Info /> : <TriangleAlert />}<div className="col-start-2 font-medium">{item.text}</div><div className="col-start-2 text-sm text-muted-foreground">{item.detail}</div></div>; break;
      }
      case 'progress': { const value = Math.min(100, Math.max(0, item.value)); content = <div className="grid gap-2"><div className="flex justify-between text-sm"><span className="font-medium">{item.text}</span><span className="text-muted-foreground">{value}%</span></div><Progress value={value} aria-label={item.text || 'Progress'} /></div>; break; }
      default: if (item.kind === 'custom') {
        // Your own component, drawn from the design's copy of its package (safe markup, the design's theme).
        const pkg = item.custom ? design.custom?.[item.custom.id] : undefined;
        const values = pkg ? Object.fromEntries(Object.entries(valuesOf(pkg, item.custom?.values)).map(([key, value]) => { const setting = pkg.settings.find(entry => entry.key === key); return [key, setting?.type === 'property' ? (caseValueAt(shownValues, String(value)) ?? pkg.sample[key] ?? `(${setting.label})`) : value]; })) : {};
        // React code runs isolated in the sandbox frame; its bound property is the first "Pega property" setting.
        const bound = pkg?.settings.find(setting => setting.type === 'property' && item.custom?.values[setting.key] !== '');
        const boundPath = bound ? String(item.custom?.values[bound.key] ?? bound.default) : '';
        const propertyValues = pkg ? Object.fromEntries(pkg.settings.filter(setting => setting.type === 'property').map(setting => { const path = String(item.custom?.values[setting.key] ?? setting.default ?? ''); return [setting.key, path ? (caseValueAt(shownValues, path) ?? pkg.sample[setting.key] ?? '') : (pkg.sample[setting.key] ?? '')]; })) : {};
        content = !pkg ? <div className="rich-node" dangerouslySetInnerHTML={{ __html: richMarkup(item) }} />
          : pkg.kind === 'react' ? <div className="custom-node"><ReactSandbox title={pkg.name} code={pkg.code ?? ''} settings={values} theme={resolveTheme(shownTheme)} value={boundPath ? caseValueAt(shownValues, boundPath) : undefined} values={propertyValues} onSet={boundPath ? value => setFormValues(current => ({ ...current, [boundPath.replace(/^\./, '')]: value })) : undefined} /></div>
          : <div className="custom-node" style={themeStyle(resolveTheme(shownTheme))} dangerouslySetInnerHTML={{ __html: renderCustom(pkg, values) }} />;
      } else if (isRich(item.kind)) content = preview && dynamicKinds.has(item.kind)
        // Dynamic components run in Preview; their value is kept with the other preview values.
        ? <StudioWidget spec={widgetSpec(item)} colors={widgetColors(resolveTheme(shownTheme))} radius={shownTheme.radius} value={caseValueAt(shownValues, propertyName(item))} set={value => setFormValues(current => ({ ...current, [canvasKey(propertyName(item))]: value }))} />
        : <div className="rich-node" dangerouslySetInnerHTML={{ __html: richMarkup(withLiveRows(item)) }} />; break;
      case 'spacer': content = <div className="design-spacer" style={{ height: item.height || 32 }}>{!preview && <span>{item.height || 32}px space</span>}</div>; break;
    }
    // Fields: helper text under the field and more information behind ⓘ (Pega's helper text / additional info).
    if (fieldKinds.has(item.kind) && (item.helper || item.info)) content = <div className="grid gap-1">{content}
      {item.helper && <p className="field-helper">{item.helper}</p>}
      {item.info && <details className="field-info"><summary aria-label={`More information about ${item.text}`}>ⓘ More information</summary><p>{item.info}</p></details>}
    </div>;
    if (preview && rule && fieldKinds.has(item.kind)) {
      const property = canvasKey(propertyName(item));
      // A problem shows once the field was touched (or the rule made it required and it is still empty after a value elsewhere).
      // Only what the designer typed (or touched) drives problem lines: a recorded case's values never show one by themselves.
      const problem = property in formValues ? valueProblem(formValues[property], item.rules?.check, rule.required, item.text) : '';
      // Warn only (Pega '25+ field warning): the message while "warn when" holds; it never stops anything.
      const warning = !problem && !rule.readOnly ? fieldWarning(item.rules, name => shownValues[canvasKey(name)]) : '';
      content = <div className="grid gap-1">
        {rule.readOnly ? <fieldset className="rule-readonly" disabled aria-label={`${item.text} (read-only)`}>{content}</fieldset> : content}
        {rule.required && !item.required && !problem && <p className="field-helper">Required now.</p>}
        {problem && <p className="field-problem" role="alert">{problem}</p>}
        {warning && <p className="field-warning" role="status"><span aria-hidden="true">⚠ </span>{warning}</p>}
      </div>;
    }
    const handles = locked ? null : chosen && !isRoot && inFree ? <>
      <span className="resize-handle handle-right" title="Drag to resize width · Alt for free sizing · Double-click for auto" onPointerDown={event => startResize(event, source, 'right')} onDoubleClick={event => resetSize(event, source, { w: 0 })} />
      <span className="resize-handle handle-bottom" title="Drag to resize height · Double-click for auto" onPointerDown={event => startResize(event, source, 'bottom')} onDoubleClick={event => resetSize(event, source, { height: 0 })} />
      <span className="resize-handle handle-corner" title="Drag to resize · Double-click to reset" onPointerDown={event => startResize(event, source, 'corner')} onDoubleClick={event => resetSize(event, source, { w: 0, height: 0 })} />
    </> : chosen && !isRoot && <>
      <span className="margin-zone margin-top" style={{ height: item.marginTop }} aria-hidden="true" />
      <span className="margin-zone margin-bottom" style={{ height: item.marginBottom }} aria-hidden="true" />
      <span className="resize-handle handle-right" title="Drag to resize width · Alt for free sizing · Double-click for auto" onPointerDown={event => startResize(event, source, 'right')} onDoubleClick={event => resetSize(event, source, { width: 0 })} />
      <span className="resize-handle handle-bottom" title="Drag to resize height · Double-click for auto" onPointerDown={event => startResize(event, source, 'bottom')} onDoubleClick={event => resetSize(event, source, { height: item.kind === 'spacer' ? 32 : 0 })} />
      <span className="resize-handle handle-corner" title="Drag to resize · Double-click to reset" onPointerDown={event => startResize(event, source, 'corner')} onDoubleClick={event => resetSize(event, source, { width: 0, height: item.kind === 'spacer' ? 32 : 0 })} />
      <span className="spacing-handle handle-margin-top" title="Drag to change space above · Double-click to clear" style={{ top: -item.marginTop - 9 }} onPointerDown={event => startResize(event, source, 'marginTop')} onDoubleClick={event => resetSize(event, source, { marginTop: 0 })}><MoveVertical size={11} /></span>
      <span className="spacing-handle handle-margin-bottom" title="Drag to change space below · Double-click to clear" style={{ bottom: -item.marginBottom - 9 }} onPointerDown={event => startResize(event, source, 'marginBottom')} onDoubleClick={event => resetSize(event, source, { marginBottom: 0 })}><MoveVertical size={11} /></span>
    </>;
    const spacingHandles = !locked && chosen && container && item.kind !== 'free' && <>
      <span className="spacing-handle handle-padding" title="Drag to change inner padding" style={{ top: Math.max(4, item.padding / 2 - 9) }} onPointerDown={event => startResize(event, source, 'padding')} onDoubleClick={event => resetSize(event, source, { padding: 0 })}>P</span>
      {item.children.length > 1 && <span className="spacing-handle handle-gap" title="Drag to change space between fields" onPointerDown={event => startResize(event, source, 'gap')} onDoubleClick={event => resetSize(event, source, { gap: 16 })}>G</span>}
    </>;
    if (scope.ghost) return <div key={item.id} data-node-kind={item.kind} data-shell-area={shellAreaOf(item.name) || undefined} style={boxStyle} className={`canvas-node kind-${item.kind} lib-${libraryOf(scope.of ?? design, item)}`}>{content}</div>;
    const drawn = <div key={item.id} data-node-id={item.id} data-node-kind={item.kind} data-shell-area={shellAreaOf(item.name) || undefined} style={boxStyle}
      className={`canvas-node kind-${item.kind} ${item.color ? 'has-color' : ''} ${item.gradient || item.background ? 'has-surface' : ''} ${item.kind === 'free' ? freeName(item) : ''} lib-${libraryOf(design, item)} ${chosen ? 'selected' : ''} ${inMulti ? 'multi-selected' : ''} ${locked ? 'is-locked' : ''} ${overId === item.id ? (overSide ? `drop-${overSide}` : 'drop-over') : ''} ${isRoot ? 'root-node' : ''} ${item.width ? 'has-width' : ''} ${inFree ? 'free-item' : ''} ${fxClasses(item.interaction)} ${seeAsPega && !preview && !isRoot && (lookOf(item) || ['app', 'mockup'].includes(partLevel(item, { fieldsMode: designFieldsMode }).level) || (designFieldsMode === 'pega' && fieldKinds.has(item.kind))) ? 'pega-differs' : ''}`}
      {...(fxTooltip(item.interaction) ? (preview ? { 'data-tip': fxTooltip(item.interaction), 'aria-description': fxTooltip(item.interaction) } : { title: fxTooltip(item.interaction) }) : {})}
      tabIndex={preview ? undefined : 0} role={preview ? undefined : 'group'}
      aria-label={preview ? undefined : `${item.name}, ${catalogue.find(entry => entry.kind === item.kind)?.label}`}
      draggable={!preview && !isRoot && !live && !inFree && !locked}
      onPointerDown={event => {
        if (!inFree || preview || locked || event.button !== 0) return;
        const target = event.target as HTMLElement;
        if (target.closest('.resize-handle, .spacing-handle, input, textarea, select, [contenteditable=true]')) return;
        if (target.closest('[data-node-id]') !== event.currentTarget) return;
        startResize(event, source, 'move');
      }}
      onDragStart={event => {
        if ((event.target as HTMLElement).closest('.resize-handle, .spacing-handle')) { event.preventDefault(); event.stopPropagation(); return; }
        startDrag(event, { id: item.id });
      }}
      onDragEnd={() => setOverId(null)}
      onClick={event => {
        if (preview || locked) return;
        event.stopPropagation();
        if (dragMoved.current) { dragMoved.current = false; return; }
        if (event.shiftKey || event.metaKey || event.ctrlKey) toggleSelect(item.id); else selectOne(item.id);
      }}
      onDoubleClick={event => {
        if (preview || locked || (event.target as HTMLElement).closest('.resize-handle, .spacing-handle, .canvas-marker, input, textarea, select') || !typedOnPage(item)) return;
        event.stopPropagation(); event.preventDefault(); selectOne(item.id); setEditingText(item.id);
      }}
      onKeyDown={event => {
        if (preview || event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); if (event.key === 'Enter' && chosen && !locked && typedOnPage(item)) setEditingText(item.id); else selectOne(item.id); }
      }}
      onDragOver={event => {
        if (preview || !event.dataTransfer.types.includes(DRAG_TYPE)) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const edge = Math.min(rect.width * 0.25, 80);
        let side: Side | null = isRoot || inFree || item.kind === 'free' ? null : event.clientX < rect.left + edge ? 'left' : event.clientX > rect.right - edge ? 'right' : null;
        let over = item.id;
        // Above or below a part: on a field its nearer half, on a layout only its very edge.
        const stacked = !isRoot && !inFree && ['column', 'card', 'conversation'].includes(parentOf(design.root, item.id)?.kind ?? '');
        if (!side && stacked) {
          const reach = container ? Math.min(10, rect.height * 0.2) : rect.height / 2;
          if (event.clientY <= rect.top + reach) side = 'top'; else if (event.clientY >= rect.bottom - reach) side = 'bottom';
        }
        // Between the parts of a layout: the place under the pointer, not always the end.
        if (!side && container && !['row', 'free'].includes(item.kind)) {
          // (In a layout of several columns: the first part to the right of the pointer on its line, else the next line's first.)
          const next = item.children.find(child => { const box = document.querySelector(`.canvas-document [data-node-id="${CSS.escape(child.id)}"]`)?.getBoundingClientRect(); if (!box) return false; return item.columns > 1 ? event.clientY < box.top || (event.clientY < box.bottom && event.clientX < box.left + box.width / 2) : event.clientY < box.top + box.height / 2; });
          if (next) { over = next.id; side = 'top'; }
        }
        if (!side && !container) return;
        if (inFree && !container && !side) return;
        event.preventDefault(); event.stopPropagation();
        event.dataTransfer.dropEffect = event.dataTransfer.effectAllowed === 'move' ? 'move' : 'copy';
        setOverId(over); setOverSide(side);
      }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOverId(current => current === item.id || item.children.some(child => child.id === current) ? null : current); }}
      onDrop={event => { if (preview || !(overSide || container)) return; const inside = overSide && overId !== item.id ? item.children.find(child => child.id === overId) : undefined; onDrop(event, inside ?? item, inside || overId === item.id ? overSide : null); }}>
      {item.source && !preview && (() => { const entry = liveOn && liveConnected ? liveData[item.id] : undefined; const state = entry?.error ? 'error' : entry?.rows ? 'live' : 'sample'; return <span className={`bound-chip bound-${state}`} title={state === 'error' ? entry!.error : state === 'live' ? `Live: ${entry!.rows!.length} rows from ${item.source.dataPage} at ${new Date(entry!.at).toLocaleTimeString()}` : `Bound to ${item.source.dataPage || 'a Pega data page'}; showing the saved sample. Turn on Live data to see real rows.`}><Database size={11} />{item.source.dataPage || 'Data page'}{state === 'live' ? ' · live' : state === 'error' ? ' · !' : ''}</span>; })()}
      {chosen && <span className="selection-label"><Icon size={12} />{item.name}{selection.length > 1 && <b>+{selection.length - 1}</b>}{locked ? <Lock size={11} /> : null}</span>}
      {chosen && !isRoot && selSize && !live && <span className="selection-size" aria-hidden="true">{selSize}</span>}
      {/* Checks on the canvas (UX round 2026-12-05, mockup 09): a marker on a part that must or should be fixed. */}
      {!preview && !scope.ghost && (() => { const own = issuesFor(issues, item.id).filter(issue => issue.severity !== 'info' && issue.nodeId === item.id); if (!own.length) return null; const error = own.some(issue => issue.severity === 'error');
        return <button type="button" className={`canvas-marker ${error ? 'marker-error' : 'marker-warning'}`} title={own.map(issue => issue.title).join('\n')} aria-label={`${own.length} to fix on ${item.name}: ${own[0].title}`} onClick={event => { event.stopPropagation(); selectOne(item.id); }}>{own.length}</button>; })()}
      {/* Property and rule chips share one row at the corner, so a long condition never covers the property (pilot P-4). */}
      {!preview && (item.rules || fieldKinds.has(item.kind)) && <span className="node-chips" aria-hidden="true">
      {fieldKinds.has(item.kind) && <span className={`prop-chip ${item.property ? '' : 'prop-guess'}`} title={item.property ? `Bound to .${item.property}` : `Not bound yet: Pega property would be .${propertyName(item)}`}>.{propertyName(item)}</span>}
      {item.rules && <span className="rule-chip" title={[item.rules.visible && `Shown when ${describeCondition(item.rules.visible)}`, item.rules.required && `Required when ${describeCondition(item.rules.required)}`, item.rules.readOnly && `Read-only when ${describeCondition(item.rules.readOnly)}`, item.rules.check && 'Value checked', item.rules.warn && `Warns when ${describeCondition(item.rules.warn)}`].filter(Boolean).join(' · ')}>{item.rules.visible ? `If ${describeCondition(item.rules.visible) || '…'}` : 'Rules'}</span>}
      </span>}
      {live?.id === item.id && <span className="resize-readout">{live.label}</span>}
      {item.record && !preview && <span className="bound-chip bound-sample" title={`${item.record.mode === 'repeat' ? 'One per row of' : 'One record of'} ${item.record.dataPage || '(no data page yet)'}; the canvas shows the sample record`} aria-hidden="true"><Database size={11} />{item.record.dataPage || 'Record'}</span>}
      {content}
      {handles}
      {spacingHandles}
    </div>;
    // A repeat shows its sample record twice: the second row as a quiet copy (Pega shows one per row of the data page).
    return isRecordLayout(item) && item.record?.mode === 'repeat' ? <Fragment key={item.id}>{drawn}<div className="record-ghost" aria-hidden="true" inert>{renderNode(source, inFree, { record, ghost: true })}</div></Fragment> : drawn;
  }
  function renderLayer(item: StudioNode, depth = 0): ReactNode {
    const Icon = icons[item.kind];
    const isRoot = item.id === design.root.id;
    const hidden = hiddenIds.has(item.id), locked = lockedIds.has(item.id);
    const open = !collapsed.has(item.id);
    const toggleOpen = () => setCollapsed(current => { const next = new Set(current); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; });
    return <div key={item.id} role="treeitem" aria-expanded={item.children.length ? open : undefined} aria-selected={selectionSet.has(item.id)}>
      <div className={`layer-row ${selected.id === item.id ? 'selected-layer' : selectionSet.has(item.id) ? 'multi-layer' : ''} ${hidden ? 'layer-hidden' : ''}`} style={{ paddingLeft: 8 + depth * 16 }}>
        {item.children.length ? <button className="layer-caret" aria-label={open ? `Collapse ${item.name}` : `Expand ${item.name}`} onClick={toggleOpen}>{open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}</button> : <span className="layer-spacer" />}
        <button className="layer-item" title="Click to select · Shift/⌘-click to add to selection" onClick={event => { if ((event.shiftKey || event.metaKey || event.ctrlKey) && !isRoot) toggleSelect(item.id); else selectOne(item.id); }}>
          <Icon size={15} /><span>{item.name}</span>
        </button>
        {!isRoot && <span className="layer-flags">
          <button className={hidden ? 'on' : ''} aria-pressed={hidden} title={hidden ? 'Show on canvas' : 'Hide on canvas (editor only — still in Preview and exports)'} aria-label={`${hidden ? 'Show' : 'Hide'} ${item.name}`} onClick={() => toggleLayerFlag('hidden', item.id)}>{hidden ? <EyeOff size={13} /> : <Eye size={13} />}</button>
          <button className={locked ? 'on' : ''} aria-pressed={locked} title={locked ? 'Unlock' : 'Lock on canvas (prevents selecting, moving and resizing there)'} aria-label={`${locked ? 'Unlock' : 'Lock'} ${item.name}`} onClick={() => toggleLayerFlag('locked', item.id)}>{locked ? <Lock size={13} /> : <LockOpen size={13} />}</button>
        </span>}
      </div>
      {open && item.children.map(child => renderLayer(child, depth + 1))}
    </div>;
  }
  const selectedIndex = parentOf(design.root, selected.id)?.children.findIndex(child => child.id === selected.id) ?? -1;
  const siblingCount = parentOf(design.root, selected.id)?.children.length ?? 0;
  const SelectedIcon = icons[selected.kind];
  const visibleCatalogue = catalogue.filter(item => item.kind !== 'custom' && !item.retired && `${item.label} ${item.description}`.toLowerCase().includes(query.toLowerCase()));
  // One built copy per block for its miniature in Insert → Blocks (built once; inserting builds a fresh copy).
  // Pega-aware blocks: a design that is a screen or page of a case type fills its blocks from that
  // case type's properties and lists, as read by Connect; otherwise blocks keep their samples.
  const blockContext = useMemo(() => {
    let flows: CaseFlow[] = [];
    try { flows = loadFlows(); } catch { return undefined; }
    const flow = flows.find(item => flowSteps(item).some(({ step }) => step.designId === designId || stepVersions(step).includes(designId)) || item.pages && Object.values(item.pages).includes(designId));
    // A step screen or the Case page has an open case; the Home page and the menu do not (review 968ebb8 F4).
    const onCase = !!flow && flow.pages?.home !== designId && flow.pages?.shell !== designId && (flowSteps(flow).some(({ step }) => step.designId === designId || stepVersions(step).includes(designId)) || flow.pages?.casePage === designId);
    return blockContextFor(flow, catalog, onCase);
  }, [designId, catalog, view]);
  const sectionPreviews = useMemo(() => Object.fromEntries(sections.map(section => [section.id, section.build(blockContext)])), [blockContext]);
  const shellPreviews = useMemo(() => Object.fromEntries(shellTemplates.map(template => [template.id, template.build('My app')])), []);
  // Your shells: designs here (and in the open team space) that hold an App navigation part. Read only while the tab is open.
  // Cheap text test first (this runs after every save while the tab is open); only a match is parsed to confirm.
  const openIsShell = isShellDesign(design);
  // The case type this App shell is linked to (App pages → App shell), for the preview's samples and look.
  // Read again on return from the case type workspace (view), where its pages and look are chosen.
  const shellFlow = useMemo(() => { if (!openIsShell) return undefined; try { return loadFlows().find(entry => entry.pages?.shell === designId); } catch { return undefined; } }, [openIsShell, designId, view]);
  useEffect(() => { setAppPage(''); const chosen = shellFlow?.shellDesignLook; setAppLook(chosen === 'kit' && shellFlow?.designLookKit ? `kit:${shellFlow.designLookKit.id}` : chosen === 'hue' && shellFlow?.shellHue ? huePreviewLook(shellFlow.shellHue) : chosen && chosen !== 'classic' ? chosen as PreviewLook : ''); }, [designId, shellFlow]);
  // An App shell is drawn as one screen, as tall as the canvas shows: the menu, work area and right pane scroll inside it.
  const fitsScreen = openIsShell && isShellFrame(design.root) && fullHeight > 0;
  const shellNav = openIsShell ? flatten(design.root).find(node => node.kind === 'appnav') : undefined;
  const previewMenuPages = menuPagesOf(shellNav);
  // The shell's right pane (Pega's Utilities): its Attachments and Pulse stand in for the cockpit's own cards.
  const previewRight = openIsShell && isShellFrame(design.root) ? design.root.children.find(child => shellAreaOf(child.name) === 'right') : undefined;
  const previewPane = previewRight ? { attachments: flatten(previewRight).some(node => node.kind === 'attachments'), pulse: flatten(previewRight).some(node => node.kind === 'pulse') } : undefined;
  // A page shown in the preview, read once per id while the preview is on: drawn with its own parts library (stamped
  // on parts without one), never another shell.
  const previewCache = useRef(new Map<string, Design | null>());
  useEffect(() => { previewCache.current.clear(); }, [designId, shellFlow]);
  const previewDesign = (id: string | undefined): Design | undefined => {
    if (!id || id === designId) return undefined;
    if (!previewCache.current.has(id)) {
      let found: Design | null = null;
      try { found = loadStoredDesign(id); } catch { found = null; }
      previewCache.current.set(id, found && !flatten(found.root).some(node => node.kind === 'appnav') ? found : null);
    }
    return previewCache.current.get(id) ?? undefined;
  };
  const stampLibrary = (node: StudioNode, library: Design['library']): StudioNode => ({ ...node, library: node.library || library, children: node.children.map(child => stampLibrary(child, library)) });
  // A page item removed from the menu: the preview goes back to the design.
  useEffect(() => { if (appPage.startsWith('page:') && !previewMenuPages.some(entry => `page:${entry.id}` === appPage)) setAppPage(''); }, [appPage, previewMenuPages]);
  const appPreviewOn = openIsShell && appPage !== '';
  const darkThemeIds = useMemo(() => new Set(themes.filter(theme => theme.dark).map(theme => theme.id)), []);
  /** The menu item the preview's page belongs to (App navigation's Current item, counted from 1). */
  const activeMenuItem = (nav: StudioNode) => {
    const targets = String(nav.detail ?? '').split('\n').filter(line => line.trim()).map(line => line.split('|').slice(1).join('|').trim());
    const want = appPage === 'case' ? 'cases' : appPage;
    const at = targets.indexOf(want);
    return at >= 0 ? at + 1 : 0;
  };
  /** In the App preview a click on a menu item opens its page in the Work area, as the exported app does. */
  const previewMenuClick = (event: ReactMouseEvent) => {
    if (!openIsShell || !appPreviewOn) return;
    const item = (event.target as HTMLElement).closest('[data-studio-nav]');
    const next = item ? pageForTarget(item.getAttribute('data-studio-nav') ?? '') : null;
    if (next) { event.preventDefault(); event.stopPropagation(); setAppPage(next); }
  };
  // What a menu item can open (App navigation's Menu items): the connected app's case types and your page designs.
  const navSelected = selected?.kind === 'appnav';
  const menuChoices = useMemo(() => {
    if (!navSelected) return { caseTypes: [], pages: [] };
    const live = liveProject();
    const caseTypes = live?.caseTypes.length ? live.caseTypes.map(type => ({ name: type.name, id: type.id })) : catalogCaseTypes(catalog?.properties ?? []);
    return { caseTypes, pages: designs.filter(entry => entry.id !== designId && isStoredPage(entry.id)).map(entry => ({ id: entry.id, name: entry.name })) };
  }, [navSelected, designs, designId, catalog]);
  const myShells = useMemo(() => compTab !== 'shells' && !(workOpen && workTab === 'shells') ? [] : designs.filter(entry => entry.id === designId ? openIsShell : isStoredShell(entry.id)),
    [compTab, designs, designId, openIsShell, workOpen, workTab]);
  const visibleSections = sections.filter(section => !query.trim() || `${section.title} ${section.detail} ${section.group} section`.toLowerCase().includes(query.trim().toLowerCase()));

  const themeColors = resolveTheme(shownTheme);
  const nodeNames = Object.fromEntries(nodes.map(node => [node.id, node.id === design.root.id ? 'Page / theme' : node.name]));
  const dxIssues = dxIssueList(design, dxIds, publishIssues);
  function fixIssues(list: Issue[]) {
    const fixable = list.filter(issue => issue.autofix);
    if (!fixable.length) return;
    try {
      const next = applyAllAutofixes(design, fixable);
      if (next !== design && commit(next)) notify(fixable.length === 1 ? `Fixed: ${fixable[0].title}.` : `Applied ${fixable.length} automatic fixes. Undo with ${MOD}Z.`);
    } catch (error) { notify(errorMessage(error), true); }
  }
  /** Adds a component to the selected container, or right after the selected part in its own container (the page when
   *  nothing is selected), and selects it. */
  function insertComponent(node: StudioNode, note: string, wide = false, extra: Partial<Design> = {}): boolean {
    const target = isContainer(selected) ? selected : parentOf(design.root, selected.id) ?? design.root;
    const after = !isContainer(selected) && target.children.some(child => child.id === selected.id) ? selected.id : undefined;
    try {
      // Sections on a free canvas: full content width, below what is already there (measured sizes when known).
      const bottom = target.kind === 'free' ? Math.max(0, ...target.children.map(child => child.y + (freeLayout.sizes[child.id]?.h ?? child.height ?? 160))) : 0;
      const placed = wide && target.kind === 'free' ? { ...node, w: Math.max(320, freeLayout.widths[target.id] ?? DESIGN_WIDTH - target.padding * 2) } : node;
      const root = target.kind === 'free'
        ? placeFree(design.root, target.id, placed, wide ? 0 : 40, wide ? (target.children.length ? bottom + 24 : 0) : freeHeight(target) - 40)
        : insertNode(design.root, target.id, node, after);
      if (commit({ ...design, ...extra, root })) { selectOne(node.id); notify(note); return true; }
    } catch (error) { notify(errorMessage(error), true); }
    return false;
  }
  /** Your own component: a "custom" node, and a copy of its package kept in the design (the version placed). */
  function insertCustom(pkg: CustomPackage, draft: boolean) {
    const node = { ...createNode('custom'), name: pkg.name, text: pkg.name, custom: { id: pkg.id, values: {} } };
    insertComponent(node, `Added “${pkg.name}”${draft ? ' (a draft: only you can use it until it is approved, and it cannot be published to Pega)' : ''}.`, false, { custom: { ...(design.custom ?? {}), [pkg.id]: pkg } });
  }
  /** Room the AI may use when adding a section to the insert target: studio limits are 500 components and 12 levels. */
  function aiRoom() {
    const target = isContainer(selected) ? selected : design.root;
    const depth = (node: StudioNode, level: number): number => node.id === target.id ? level : Math.max(-1, ...node.children.map(child => depth(child, level + 1)));
    return { nodes: 500 - flatten(design.root).length - 1, depth: 12 - (depth(design.root, 0) + 1) };
  }
  const reviewChecks = () => { setModal(null); showTab('checks'); };
  function buildCommands(): Command[] {
    const has = selection.length > 0;
    const list: Command[] = [
      { id: 'preview', group: 'Actions', label: preview ? 'Back to editor' : 'Preview design', icon: Eye, hint: `${MOD}⇧P`, run: () => setPreview(value => !value) },
      ...(shellOpen ? [] : [{ id: 'preview-engine', group: 'Actions', label: previewEngine === 'constellation' ? 'Preview with studio components' : 'Preview with Pega Constellation components', icon: Eye, keywords: 'cosmos pega constellation preview renderer', run: () => { setPreviewEngine(previewEngine === 'constellation' ? 'studio' : 'constellation'); setPreview(true); } }]),
      ...sections.map((section): Command => ({ id: `section-${section.id}`, group: 'Sections', label: section.title, icon: LayoutDashboard, keywords: `add section ${section.detail} gallery template widget`, run: () => { insertComponent(section.build(blockContext), `Added the ${section.title} section.`, true); } })),
      { id: 'pega-overview', group: 'Actions', label: 'Explain the Pega application…', icon: ScanSearch, keywords: 'overview case types views templates summary application explain pega 26 authoring', run: () => setModal('overview') },
      { id: 'share', group: 'Actions', label: 'Share clickable prototype…', icon: Share2, keywords: 'prototype link review comments stakeholders click through', run: () => setModal('share') },
      { id: 'export', group: 'Actions', label: 'Export…', icon: Download, keywords: 'download zip react sdk blueprint', run: () => openExport() },
      { id: 'run-in-pega', group: 'Actions', label: 'Run in Pega', icon: Play, keywords: 'try it test a real case runner sdk', run: () => { if ('error' in runnerLaunch(loadConfig())) setModal('pega'); else runInPega(); } },
      { id: 'publish', group: 'Actions', label: 'Publish to Pega…', icon: Upload, keywords: 'deploy template app studio dx component', run: () => setModal('deploy') },
      { id: 'checks', group: 'Actions', label: `Pega guideline checks (${issueCounts.error} errors, ${issueCounts.warning} warnings)`, icon: ShieldCheck, keywords: 'lint validate accessibility wcag rules', run: reviewChecks },
      { id: 'fix-all', group: 'Actions', label: 'Apply all automatic guideline fixes', icon: Wand2, keywords: 'autofix checks', run: () => fixIssues(issues) },
      { id: 'dx-api', group: 'Actions', label: 'Pega DX API workbench…', icon: Terminal, keywords: 'cases assignments data views explorer rest', run: openWorkbench },
      { id: 'copy-story', group: 'Actions', label: 'Copy as story (Markdown)', icon: Copy, keywords: 'jira azure devops ado user story acceptance criteria ticket backlog', run: () => copyStory('markdown') },
      { id: 'copy-story-text', group: 'Actions', label: 'Copy as story (plain text)', icon: Copy, keywords: 'jira azure devops ado user story acceptance criteria ticket backlog', run: () => copyStory('text') },
      { id: 'tokens-json', group: 'Actions', label: 'Download design tokens (JSON)', icon: Palette, keywords: 'w3c dtcg design tokens theme colours figma style dictionary', run: () => downloadTokens('json') },
      { id: 'tokens-css', group: 'Actions', label: 'Download design tokens (CSS)', icon: Palette, keywords: 'css custom properties variables theme colours', run: () => downloadTokens('css') },
      { id: 'export-app', group: 'Actions', label: 'Export React app (all libraries)…', icon: Download, keywords: 'mui antd fluent mantine carbon bootstrap', run: () => openExport('app') },
      ...libraries.map((library): Command => ({ id: `library-${library}`, group: 'Theme', label: `Default library: ${libraryInfo[library].label}`, icon: Sparkles, keywords: libraryInfo[library].description, run: () => commit({ ...design, library }) })),
      { id: 'dx', group: 'Actions', label: selection.length ? 'Export selection as DX component…' : 'Export page as DX component…', icon: Package, keywords: 'field widget template custom dx component publish storybook', run: openDxExport },
      { id: 'ai-generate', group: 'Actions', label: 'Generate with AI…', icon: Sparkles, keywords: 'claude prompt screenshot figma image assist design', run: () => openAi() },
      { id: 'ai-settings', group: 'Actions', label: 'AI settings (API key)…', icon: Sparkles, keywords: 'claude anthropic key model assist', run: () => openAi('settings') },
      { id: 'connect', group: 'Actions', label: 'Connect to Pega…', icon: PlugZap, keywords: 'dx api oauth case types run', run: () => setModal('pega') },
      { id: 'history', group: 'Actions', label: 'Version history', icon: GitCommitHorizontal, hint: `${MOD}S`, run: openHistory },
      { id: 'rename', group: 'Actions', label: 'Rename design…', icon: Pencil, run: openSettings },
      { id: 'design-settings', group: 'Actions', label: 'Design settings…', icon: Pencil, keywords: 'rename name used for step form page content widget single field app page publish kind', run: openSettings },
      { id: 'undo', group: 'Edit', label: 'Undo', icon: Undo2, hint: `${MOD}Z`, disabled: !history.past.length, run: undo },
      { id: 'redo', group: 'Edit', label: 'Redo', icon: Redo2, hint: isMac ? '⌘⇧Z' : 'Ctrl+Y', disabled: !history.future.length, run: redo },
      { id: 'duplicate', group: 'Edit', label: 'Duplicate selection', icon: Copy, hint: `${MOD}D`, disabled: !has, run: duplicateSelected },
      { id: 'copy', group: 'Edit', label: 'Copy selection', icon: Clipboard, hint: `${MOD}C`, disabled: !has, run: () => copySelection() },
      { id: 'cut', group: 'Edit', label: 'Cut selection', icon: Scissors, hint: `${MOD}X`, disabled: !has, run: () => copySelection(true) },
      { id: 'paste', group: 'Edit', label: 'Paste', icon: ClipboardPaste, hint: `${MOD}V`, run: pasteClipboard },
      { id: 'select-all', group: 'Edit', label: 'Select all siblings', icon: BoxSelect, hint: `${MOD}A`, run: selectSiblings },
      { id: 'delete', group: 'Edit', label: 'Delete selection', icon: Trash2, hint: 'Del', disabled: !has, run: deleteSelected },
      ...(freeParent ? ([
        ['left', 'Align left edges', AlignHorizontalJustifyStart], ['hcenter', 'Align horizontal centres', AlignHorizontalJustifyCenter], ['right', 'Align right edges', AlignHorizontalJustifyEnd],
        ['top', 'Align top edges', AlignVerticalJustifyStart], ['vcenter', 'Align vertical centres', AlignVerticalJustifyCenter], ['bottom', 'Align bottom edges', AlignVerticalJustifyEnd],
        ['distribute-x', 'Distribute horizontally', AlignHorizontalSpaceAround], ['distribute-y', 'Distribute vertically', AlignVerticalSpaceAround],
      ] as const).map(([mode, label, icon]): Command => ({ id: `arrange-${mode}`, group: 'Arrange', label, icon, disabled: mode.startsWith('distribute') && selection.length < 3, run: () => arrange(mode) })) : []),
      ...(has ? [
        { id: 'lock', group: 'Arrange', label: lockedIds.has(selected.id) ? `Unlock ${selected.name}` : `Lock ${selected.name}`, icon: Lock, run: () => toggleLayerFlag('locked', selected.id) },
        { id: 'hide', group: 'Arrange', label: hiddenIds.has(selected.id) ? `Show ${selected.name}` : `Hide ${selected.name}`, icon: EyeOff, run: () => toggleLayerFlag('hidden', selected.id) },
      ] : []),
      { id: 'zoom-in', group: 'View', label: 'Zoom in', icon: ZoomIn, run: () => setZoom(value => Math.min(200, value + 10)) },
      { id: 'zoom-out', group: 'View', label: 'Zoom out', icon: ZoomOut, run: () => setZoom(value => Math.max(50, value - 10)) },
      { id: 'zoom-reset', group: 'View', label: 'Reset zoom to 100%', icon: Maximize2, run: () => setZoom(100) },
      { id: 'zoom-fit', group: 'View', label: 'Zoom to fit', icon: Maximize2, run: () => setZoom('fit') },
      ...UI_SIZES.map(([id, name]) => ({ id: `ui-size-${id}`, group: 'View', label: `Text size: ${name}${uiSize === id ? ' (current)' : ''}`, icon: ALargeSmall, keywords: 'font size bigger smaller zoom accessibility larger text', run: () => setUiSize(id) })),
      { id: 'toggle-chrome', group: 'View', label: chrome === 'dark' ? 'Light studio' : 'Dark studio', icon: chrome === 'dark' ? Sun : Moon, keywords: 'dark mode theme night appearance', run: toggleChrome },
      { id: 'editor-layout', group: 'View', label: newLayout ? 'Use the classic layout' : 'Use the new layout', icon: PanelLeft, keywords: 'editor layout new classic old switch compare simpler dock tabs', run: () => switchLayout(newLayout ? 'classic' : 'new') },
      { id: 'toggle-presentation', group: 'View', label: presenting ? 'Stop presentation mode' : 'Presentation mode (hide server and names)', icon: presenting ? Eye : EyeOff, keywords: 'demo screen share record privacy hide server client id names email', run: () => setPresentation(!presenting) },
      { id: 'projects-home', group: 'Actions', label: newLayout ? 'My work' : 'Projects home', icon: FolderOpen, keywords: 'projects home start carry on case types designs', run: () => newLayout ? openWork() : setModal('home') },
      { id: 'case-flows', group: 'Actions', label: 'Open the case type workspace', icon: Workflow, keywords: 'case flows stages steps screens process record redesign publish export journey', run: () => openCase() },
      { id: 'record-case-type', group: 'Actions', label: 'Record a case type from Pega…', icon: Workflow, keywords: 'record walk real case screens steps stages', run: () => openCase('record') },
      { id: 'sample-case-type', group: 'Actions', label: 'Try the sample claim', icon: Workflow, keywords: 'sample demo example without pega case type motor claim', run: () => openSample() },
      { id: 'redesign-case-type', group: 'Actions', label: 'Redesign a case type…', icon: Workflow, keywords: 'whole case type all screens steps look kit layout versions', run: () => openCase('redesign') },
      { id: 'redesign-application', group: 'Actions', label: 'Redesign all case types together…', icon: Workflow, keywords: 'whole application every case type same look kit own ai tool', run: () => openCase('application') },
      { id: 'app-pages', group: 'Actions', label: 'App menu, look, home and case page…', icon: AppWindow, keywords: 'app shell menu rail look theme daylight dusk aurora bloom tactile home case page cockpit exported app', run: () => openCase('pages') },
      { id: 'publish-case-type', group: 'Actions', label: 'Publish the case type to Pega…', icon: Upload, keywords: 'publish set up branch views all screens guarded put back', run: () => openCase('publish') },
      { id: 'export-case-app', group: 'Actions', label: 'Export the app…', icon: Download, keywords: 'export react app case flow download zip', run: () => openCase('export') },
      { id: 'toggle-panel', group: 'View', label: 'Show or hide the side panel', icon: PanelLeft, run: () => setPanelOpen(open => !open) },
      ...(['desktop', 'tablet', 'mobile', 'utility'] as const).map((value): Command => ({ id: `device-${value}`, group: 'View', label: value === 'utility' ? 'Pega Utilities panel viewport (368 px)' : `${value[0].toUpperCase()}${value.slice(1)} viewport`, icon: value === 'desktop' ? Monitor : value === 'tablet' ? Tablet : Smartphone, run: () => setDevice(value) })),
      ...(opensInOf(design) === 'modal' ? [{ id: 'device-modal', group: 'View', label: `Pega modal viewport (${PEGA_MODAL_WIDTH} px)`, icon: Monitor, keywords: 'case action dialog edit details', run: () => setDevice('modal') } satisfies Command] : []),
      ...(['components', 'templates', 'layers', 'themes'] as const).map((tab): Command => ({ id: `tab-${tab}`, group: 'View', label: `Open ${({ components: 'Insert', templates: 'My designs', layers: 'Layers', themes: 'Look' } as const)[tab]}`, icon: tab === 'components' ? LayoutDashboard : tab === 'templates' ? FolderOpen : tab === 'layers' ? Layers : Palette, run: () => showTab(tab) })),
      ...themes.map((theme): Command => ({ id: `theme-${theme.id}`, group: 'Theme', label: `Theme: ${theme.label}`, icon: Palette, keywords: theme.dark ? 'dark' : 'light', run: () => setTheme({ theme: theme.id, primary: '' }) })),
      ...catalogue.filter(entry => !entry.retired).map((entry): Command => ({ id: `add-${entry.kind}`, group: 'Add component', label: `Add ${entry.label}`, icon: icons[entry.kind], keywords: `${entry.description} ${entry.group} insert new`, run: () => addComponent(entry.kind) })),
      ...nodes.filter(node => node.id !== design.root.id).map((node): Command => ({ id: `go-${node.id}`, group: 'Go to layer', label: node.name || 'Untitled', icon: icons[node.kind], keywords: `select layer ${node.kind}`, run: () => { if (hiddenIds.has(node.id)) toggleLayerFlag('hidden', node.id); selectOne(node.id); } })),
      { id: 'help', group: 'Help', label: 'Studio guide', icon: CircleHelp, run: () => setModal('help') },
      { id: 'ask-docs', group: 'Help', label: 'Ask the docs…', icon: CircleHelp, keywords: 'help question search documentation how', run: () => setModal('help') },
      { id: 'report-problem', group: 'Help', label: 'Report a problem', icon: MessageSquareWarning, run: () => openFeedback('bug') },
      { id: 'suggest-idea', group: 'Help', label: 'Suggest an idea', icon: Lightbulb, run: () => openFeedback('suggestion') },
      { id: 'docs', group: 'Help', label: 'Documentation (opens in a new tab)', icon: BookOpen, run: () => { window.open(DOCS_URL, '_blank', 'noopener,noreferrer'); } },
      { id: 'account', group: 'Help', label: account ? 'Account and teams' : 'Sign in', icon: Users, run: () => setModal('account') },
      ...(account ? [{ id: 'sign-out', group: 'Help', label: 'Sign out', icon: LogOut, keywords: 'log out logout leave account', run: () => { void signOutAndLeave().then(({ unsaved }) => { if (unsaved) { notify(`${unsaved} change${unsaved === 1 ? ' is' : 's are'} not saved to your account yet. Sign out from Your account if you want to leave anyway.`, true); setModal('account'); } }).catch(error => notify(errorMessage(error), true)); } }] : []),
    ];
    // The workspace has no canvas: only commands that do not act on the hidden design (review fb890da 5); the rest come
    // back with "Back to the canvas".
    if (view === 'case') return [
      { id: 'back-to-canvas', group: 'Actions', label: `Back to “${design.name}”`, icon: ArrowLeft, run: leaveCase },
      ...list.filter(command => command.group === 'Help' || ['projects-home', 'case-flows', 'record-case-type', 'redesign-case-type', 'app-pages', 'publish-case-type', 'export-case-app', 'connect', 'dx-api', 'pega-overview', 'ai-settings'].includes(command.id)),
    ];
    // One heading per group, in the order the groups first appear.
    const groups = [...new Set(list.map(command => command.group))];
    return groups.flatMap(group => list.filter(command => command.group === group));
  }
  const onCard = selected.kind === 'card' || !!(parentOf(design.root, selected.id) && flatten(design.root).some(node => node.kind === 'card' && findNode(node, selected.id)));
  const themeFallback = {
    color: onCard ? themeColors['card-foreground'] : themeColors.foreground,
    background: onCard ? themeColors.card : themeColors.background,
    borderColor: themeColors.border,
  };
  // With a gradient, text must be readable on both ends: report the weaker one.
  const selectedGradient = parseGradient(selected.gradient);
  const behind = pictureBehind(design.root, selected.id);
  const contrast = ['divider', 'spacer'].includes(selected.kind) || selected.backgroundImage ? null
    : behind ? contrastOnPicture(selected.color || themeFallback.color, behind.backgroundShade ?? 0)
    : selectedGradient ? Math.min(...[selectedGradient.from, selectedGradient.to].map(stop => contrastRatio(selected.color || themeFallback.color, stop) ?? 21))
    : contrastRatio(selected.color || themeFallback.color, selected.background || themeFallback.background);
  const liveConnected = !!pegaSession()?.connected;
  const boundNodes = flatten(design.root).filter(node => isBindable(node.kind) && node.source?.dataPage);
  const liveSignature = JSON.stringify(boundNodes.map(node => [node.id, node.source, (() => { try { return resolveParameters(node.source!.parameters, testLookup); } catch (error) { return errorMessage(error); } })()]));
  useEffect(() => {
    if (!liveOn || !liveConnected) return undefined;
    const client = pegaSession();
    if (!client?.connected) return undefined;
    const api = new DxApi(client);
    let active = true;
    const timer = setTimeout(() => {
      for (const node of boundNodes) {
        const source = node.source!;
        let resolved: ReturnType<typeof resolveParameters>;
        try { resolved = resolveParameters(source.parameters, testLookup); }
        catch (error) { setLiveData(current => ({ ...current, [node.id]: { key: '', error: errorMessage(error), at: Date.now() } })); continue; }
        const key = JSON.stringify([source.dataPage, resolved.params, source.limit, liveTick]);
        if (resolved.missing.length) { setLiveData(current => ({ ...current, [node.id]: { key, error: `Needs a test value for ${resolved.missing.map(path => '.' + path).join(', ')} (Data → Data source).`, at: Date.now() } })); continue; }
        if (liveData[node.id]?.key === key && !liveData[node.id]?.error) continue;
        // Pega said this data page does not exist or may not be read (400/403/404): asked again only when its source or
        // parameters change or Live data is turned back on, not every 30 s (seen 2026-12-05: a problem logged each time).
        const asked = JSON.stringify([source.dataPage, resolved.params, source.limit]);
        if (liveData[node.id]?.settled === asked) continue;
        api.table(source.dataPage, { parameters: resolved.params, paging: { pageNumber: 1, pageSize: Math.min(source.limit, 100) } })
          .then(table => { if (active) setLiveData(current => ({ ...current, [node.id]: { key, rows: table.rows, at: Date.now() } })); })
          .catch(error => {
            if (!active) return;
            // Expired sign-in: stop polling every 30 s with a failing token and ask to reconnect once.
            if (error instanceof PegaError && error.status === 401) {
              active = false;
              setLiveOn(false);
              writeStored(LIVE_KEY, 'off');
              notify('Your Pega session has expired, so Live data was turned off. Connect to Pega again, then turn it back on.', true);
              return;
            }
            const settled = error instanceof PegaError && [400, 403, 404].includes(error.status) ? asked : undefined;
            setLiveData(current => ({ ...current, [node.id]: { key, error: errorMessage(error), at: Date.now(), ...(settled ? { settled } : {}) } }));
          });
      }
    }, 500);
    return () => { active = false; clearTimeout(timer); };
    // liveSignature covers the bound nodes, their sources and resolved parameters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveOn, liveConnected, liveSignature, liveTick]);
  useEffect(() => {
    if (!liveOn) return undefined;
    const interval = setInterval(() => setLiveTick(tick => tick + 1), 30000);
    return () => clearInterval(interval);
  }, [liveOn]);
  function toggleLive() {
    if (!pegaSession()?.connected) { notify('Connect to Pega to show live data on the canvas.'); setModal('pega'); return; }
    setLiveOn(current => { const next = !current; writeStored(LIVE_KEY, next ? 'on' : 'off'); return next; });
    // Turning it on again asks Pega again for data pages it refused before (fixed in Pega meanwhile).
    setLiveData(current => Object.fromEntries(Object.entries(current).filter(([, entry]) => !entry.settled)));
    setLiveTick(tick => tick + 1);
  }
  /** Reads a case with the same DX case read the recorder uses and shows its values on this screen (this tab only). */
  async function readAnotherCase() {
    const client = pegaSession();
    if (!client?.connected) { notify('Connect to Pega to read a case\'s values.'); setModal('pega'); return; }
    const typed = caseAsk.trim();
    // A case read needs the full key (pzInsKey). A short ID uses the recorded case's class; without one, only a full key.
    const key = caseKeyFor(typed, caseEntry?.caseKey ?? '');
    if (!key) {
      notify(caseEntry?.caseKey
        ? `Type a case ID like ${caseEntry.caseId}, or the full case key (the class and its ID).`
        : 'Type the full case key: the case class and its ID, e.g. ORG-APP-WORK C-1001.', true);
      return;
    }
    setCaseBusy(true);
    try {
      const api = new DxApi(client);
      const response = await api.getCase(key, { viewType: 'none' });
      const info = caseInfoOf(response.data, response.eTag);
      // A plain case read carries only the case's top-level values. The view this design was recorded from also holds
      // its embedded pages (views/InjuryAndDamageAssessment → DamageAssessment.DamagedVehicleAreas, live 2026-12-14),
      // so that view's values are merged over the case read. A failed view read leaves today's behaviour. The case's
      // class picks the view when the design is a step in flows of more than one case type.
      const caseClass = info.caseTypeId || caseKeyClass(key);
      const viewId = viewIdForDesign(loadFlows(), designId, caseClass);
      const content = await contentWithView(info.content, async () => {
        const view = await api.getCaseView(info.id || key, viewId);
        return caseInfoOf(view.data, view.eTag).content;
      });
      const shownId = info.businessId || typed;
      rememberCaseValues([designId], shownId, caseValuesFor(design, content), info.id || key);
      setCaseAskOpen(false);
      setCaseAsk('');
      notify(`Values from ${shownId} are on this screen for this tab only. Nothing is saved.`);
    } catch (error) {
      notify(`Could not read case ${typed}: ${errorMessage(error)}`, true);
    } finally { setCaseBusy(false); }
  }
  /** What the canvas shows for a bound component: its live rows when Live data is on, else its saved sample. */
  function withLiveRows(item: StudioNode): StudioNode {
    const entry = liveOn && liveConnected && item.source?.dataPage ? liveData[item.id] : undefined;
    return entry?.rows ? { ...item, ...snapshot(item.kind as BindableKind, item.source!, entry.rows) } : item;
  }
  // Constellation preview inputs, memoised so the runner only gets a new payload when something changed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const previewLive = useMemo(() => (item: StudioNode) => withLiveRows(item), [liveOn, liveConnected, liveData]);
  const previewColors = useMemo(() => resolveTheme(shownTheme), [shownTheme]);
  const capturePreview = useMemo(() => (property: string, value: unknown) => setFormValues(current => ({ ...current, [canvasKey(property)]: value })), []);
  useEffect(() => {
    const element = !preview && selected.id !== design.root.id ? document.querySelector<HTMLElement>(`.canvas-document [data-node-id="${CSS.escape(selected.id)}"]`) : null;
    if (!element) { setSelSize(''); return; }
    const measure = () => setSelSize(`${Math.round(element.offsetWidth)} × ${Math.round(element.offsetHeight)}`);
    measure();
    const observer = new ResizeObserver(measure); observer.observe(element);
    return () => observer.disconnect();
  }, [selected.id, design, device, preview]);
  const selectionPath: StudioNode[] = (() => { const path: StudioNode[] = []; let at: StudioNode | undefined = selected; while (at) { path.unshift(at); at = at.id === design.root.id ? undefined : parentOf(design.root, at.id) ?? undefined; } return path; })();
  const dockHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (dock) dockHeading.current?.focus({ preventScroll: true }); }, [dock]);
  const dockKeys = (event: ReactKeyboardEvent) => {
    if (event.key !== 'Escape' || !dock) return;
    event.stopPropagation();
    const from = dock;
    showDock(null);
    document.getElementById(`dock-tab-${from}`)?.focus();
  };
  const openIdRef = useRef(designId);
  openIdRef.current = designId;
  const inspectorOpen = view !== 'case' && !preview && (dockInspector || selected.id !== design.root.id || (newLayout && rightTab !== 'settings'));
  const libraryOpen = view !== 'case' && !preview && panelOpen;
  // One body for each of these, drawn in a window (classic layout) or in a side tab or the dock (new layout).
  const displayMenu = sizeMenu && <div className="ui-size-menu" role="menu" aria-label="Display" onKeyDown={event => menuKeys(event, 'display', () => setSizeMenu(false))}><b>Text size</b>{UI_SIZES.map(([id, name]) => <button key={id} role="menuitemradio" aria-checked={uiSize === id} className={uiSize === id ? 'active' : ''} autoFocus={uiSize === id} onClick={() => setUiSize(id)}><span className="font-sample" style={{ fontSize: { small: 11, normal: 13, large: 15, xlarge: 17 }[id] }}>Aa</span>{name}</button>)}<small>The canvas keeps its real size.</small>
          <b>Studio</b>{(['light', 'dark'] as const).map(mode => <button key={mode} role="menuitemradio" aria-checked={chrome === mode} className={chrome === mode ? 'active' : ''} onClick={() => { if (chrome !== mode) toggleChrome(); }}>{mode === 'dark' ? <Moon size={14} /> : <Sun size={14} />}{mode === 'dark' ? 'Dark' : 'Light'}</button>)}
      <b>Layout</b>{(['new', 'classic'] as const).map(choice => <button key={choice} role="menuitemradio" aria-checked={editorLayout === choice} className={editorLayout === choice ? 'active' : ''} onClick={() => switchLayout(choice)}><PanelLeft size={14} />{choice === 'new' ? 'New' : 'Classic'}</button>)}
      {newLayout && <><b>Parts and settings</b>{(['simple', 'everything'] as const).map(mode => <button key={mode} role="menuitemradio" aria-checked={editorMode === mode} className={editorMode === mode ? 'active' : ''} onClick={() => { setEditorMode(mode); setSizeMenu(false); }}><LayoutGrid size={14} />{mode === 'simple' ? 'Simple' : 'Everything'}</button>)}</>}</div>;
  const helpMenuList = helpMenu && <div className="ui-size-menu help-menu" role="menu" aria-label="Help" onKeyDown={event => menuKeys(event, 'help', () => setHelpMenu(false))}>
          <button role="menuitem" autoFocus onClick={() => { setHelpMenu(false); setModal('help'); }}><CircleHelp size={14} />Studio guide</button>
          <a role="menuitem" href={DOCS_URL} target="_blank" rel="noopener noreferrer" onClick={() => setHelpMenu(false)}><BookOpen size={14} />Documentation<span className="sr-only"> (opens in a new tab)</span></a>
          <button role="menuitem" onClick={() => { setHelpMenu(false); setTouring(true); }}><Signpost size={14} />Take the tour</button>
          <button role="menuitem" onClick={() => { setHelpMenu(false); openFeedback('bug'); }}><MessageSquareWarning size={14} />Report a problem</button>
        </div>;
  const historyBody = space ? <CloudHistory key={designId} item={designId} what="design" notify={notify} onRestore={data => {
      // Beside the canvas another design can be opened while the version loads: it must not land in that one.
      if (openIdRef.current !== designId) { notify(`“${design.name}” is no longer open, so the version was not restored. Open it and restore again.`, true); return false; }
        try { const restored = parseDesign(data); if (commit({ ...restored, name: design.name })) { selectOne(restored.root.id); return true; } }
        catch (error) { notify(`This version could not be opened: ${errorMessage(error)}`, true); }
        return false;
      }} />
    : <div className="versions">
        <form className="version-commit" onSubmit={event => { event.preventDefault(); saveVersion(); }}>
          <input value={versionMessage} maxLength={120} placeholder="Describe this version, e.g. Added KPI row" aria-label="Version message" onChange={event => setVersionMessage(event.target.value)} />
          <button className="button primary" type="submit"><GitCommitHorizontal size={16} />Commit version</button>
        </form>
        <p className="field-help">{versions[0] ? `Since last version: ${diffSummary(versions[0].design, design)}` : 'No versions yet. Commit one to create a restore point.'}<br />Undo ({MOD}Z) covers the last 50 edits.</p>
        <ol className="version-list">{versions.map((version, index) => <li key={version.id}>
          <span className="version-dot" />
          <div><strong>{version.message}</strong><small>{new Date(version.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · {index < versions.length - 1 ? diffSummary(versions[index + 1].design, version.design) : 'First version'}</small></div>
          <span className="version-actions"><button className="button secondary" onClick={() => restoreVersion(version)}><RotateCcw size={14} />Restore</button><button className="icon-button" title="Delete version" aria-label={`Delete version ${version.message}`} onClick={() => { deleteVersion(designId, version.id); setVersions(listVersions(designId)); }}><Trash2 size={15} /></button></span>
        </li>)}</ol>
      </div>;
  // Another server, application or sign-in starts the workbench clean: a case or form of the first one must not go to the second.
  const connection = loadConfig();
  const connectionKey = [connection.server, connection.appPath, connection.appAlias, connection.grant, connection.clientId, connection.username].join('|');
  const apiBody = <Suspense fallback={<p className="field-help dialog-loading">Loading…</p>}><DxWorkbench key={connectionKey} openConnect={() => setModal('pega')} onInsert={(node, note) => { if (view === 'case') leaveCase(); setModal(current => current === 'home' ? null : current); insertComponent(node, note); }} /></Suspense>;
  // An answer can arrive after the person edited on or opened something else: AiAssist asks for the design as it is then.
  // Only the assistant's own window is closed by an answer, never another one the person has open meanwhile.
  const closeAi = () => setModal(current => current === 'ai' ? null : current);
  const aiBody = () => <Suspense fallback={<p className="field-help dialog-loading">Loading…</p>}><AiAssist design={design} designId={designId} startTab={aiTab} visit={aiVisits} away={newLayout && (modal !== null && modal !== 'ai' || view === 'case' || preview)} room={aiRoom()} targetName={isContainer(selected) ? selected.name : design.root.name}
        onCreate={result => { if (noRoom()) return false; closeAi(); openDesign(crypto.randomUUID(), result.design, `Created “${result.design.name}” with AI (${result.count} components${result.warnings.length ? `, ${result.warnings.length} adjusted` : ''}). Your previous design is in My designs.`); return true; }}
        onInsert={result => { const added = insertComponent(result.design.root, `Added ${result.count} AI-generated components${result.warnings.length ? ` (${result.warnings.length} adjusted)` : ''}. Undo with ${MOD}Z.`); if (added) closeAi(); return added; }}
        onReplace={result => { if (commit(result.design) === false) return false; selectOne(result.design.root.id); closeAi(); notify(`Changed “${design.name}” with AI (${result.count} components${result.warnings.length ? `, ${result.warnings.length} adjusted` : ''}). Undo with ${MOD}Z.`); return true; }}
        draw={drawSmall} onOwnTool={next => { if (commit(next) === false) return false; selectOne(next.root.id); closeAi(); notify(`Changed “${design.name}” with your own tool. Undo with ${MOD}Z.`); return true; }} /></Suspense>;
  const checksBody = <><ChecksPanel docked={newLayout} issues={issues} names={nodeNames} disabled={disabledRules} setDisabled={setDisabledRules} onSelect={id => { toCanvas(); setPreview(false); if (id === design.root.id) showTab('themes'); else { setRightTab('settings'); selectOne(id); if (compact) setPanelOpen(false); } }} onFix={issue => { if (workOpen) setModal(null); fixIssues([issue]); }} onFixAll={() => { if (workOpen) setModal(null); fixIssues(issues); }} />
          <AuditSection audit={audit} run={() => void runAudit()} issues={issues} names={nodeNames} onSelect={id => { toCanvas(); setPreview(false); setRightTab('settings'); selectOne(id); if (compact) setPanelOpen(false); }} onFix={issue => fixIssues([issue])} />
          {!shellOpen && <EvidencePanel design={design} designId={designId} colors={previewColors} dark={isDark} />}</>;
  const sideLimit = query.trim() ? 20 : RECENT;
  const sideDesigns = recentDesigns(designs, pins);
  const designRow = (entry: (typeof designs)[number]) => <div key={entry.id} className={`design-row ${entry.id === designId ? 'current' : ''}`}>
            <button className="design-open" onClick={() => openSaved(entry.id)} title={entry.id === designId ? 'Currently open' : 'Open design'}><strong>{entry.name}</strong>{designPlaces.get(entry.id) && <span className="design-place">{designPlaces.get(entry.id)}</span>}<small>{entry.id === designId ? 'Open now · ' : ''}{entry.components} components · {timeAgo(entry.updatedAt)}</small></button>
            {confirmDelete === entry.id
              ? <span className="design-confirm"><button className="danger" onClick={() => removeDesign(entry.id)}>Delete</button><button onClick={() => setConfirmDelete(null)}>Keep</button></span>
              : <span className="design-actions">
                {entry.id === designId && <button title="Rename" aria-label={`Rename ${entry.name}`} onClick={openSettings}><Pencil size={14} /></button>}
                <button title="Duplicate" aria-label={`Duplicate ${entry.name}`} onClick={() => duplicateDesign(entry.id)}><Copy size={14} /></button>
                <button title="Delete" aria-label={`Delete ${entry.name}`} className="danger" onClick={() => setConfirmDelete(entry.id)}><Trash2 size={14} /></button>
              </span>}
          </div>;
  const spaceBar = cloudEnabled() && account && <div className="space-bar">
            <label className="field-label">Space<select value={space?.space ?? ''} aria-label="Space" onChange={event => { const next = spaces.find(item => item.id === event.target.value) ?? null; if (newLayout) try { sessionStorage.removeItem(HOME_SHOWN_KEY); } catch { /* the editor opens instead */ } /* the page reloads: come back to My work, where the space was picked */ void switchSpace(account.user.id, next); }}>
              {spaces.map(item => <option key={item.id} value={item.id}>{item.personal ? 'Personal space' : `${item.name} (team)`}</option>)}
              <option value="">This device only (not synced)</option>
            </select></label>
            <p className="field-help">{!space ? 'Work here stays in this browser and is not synced.' : space.personal ? 'Only you can see this space. It is saved to your account.' : `Shared with everyone in ${space.name}. You are ${space.role === 'owner' ? 'an owner' : `a ${space.role}`}${readOnly ? ': you can open and preview, not change' : ''}.`}</p>
            {space && limits?.maxDesigns != null && <p className="field-help">You have {limits.designs} of {limits.maxDesigns} designs{limits.maxFlows != null ? ` and ${limits.flows} of ${limits.maxFlows} case type${limits.maxFlows === 1 ? '' : 's'}` : ''}.</p>}
            {space && !readOnly && importable.designs + importable.flows + importable.components > 0 && <div className="space-import">
              <span>{[importable.designs && `${importable.designs} design${importable.designs === 1 ? '' : 's'}`, importable.flows && `${importable.flows} case flow${importable.flows === 1 ? '' : 's'}`, importable.components && `${importable.components} component${importable.components === 1 ? '' : 's'}`].filter(Boolean).join(', ')} on this device {importable.designs + importable.flows + importable.components === 1 ? 'is' : 'are'} not in this space yet.</span>
              <button className="button secondary" onClick={() => { const full = (importable.designs ? noRoomFor('design', importable.designs) : null) ?? (importable.flows ? noRoomFor('flow', importable.flows) : null); if (full) { notify(full, true); return; } try { const done = importDeviceWork(); setDesigns(listDesigns()); setImportable(pendingImport()); notify(`Copied ${done.designs} designs, ${done.flows} case flows and ${done.components} components into ${space.name}. The originals stay on this device.`); } catch (error) { notify(errorMessage(error), true); } }}><Upload size={14} />Copy into {space.personal ? 'my space' : space.name}</button>
            </div>}
          </div>;
  /** Opens a design from Projects or My work, with its project's saved connection. */
  const openFromHome = (id: string) => {
    setModal(null); leaveCase(); openSaved(id);
    // A design of another project switches to that project's saved connection (one is live at a time).
    const key = designProjects()[id]; const live = liveProject()?.key; const saved = key ? listConnections().find(entry => entry.key === key) : undefined;
    if (saved && live !== key && projectKey(loadConfig()) !== key) { loadSavedConnection(saved); notify(`${saved.name} on ${shownServer(saved.host)} is now the connection: Connect to Pega to sign in.`); }
  };
  const toCanvas = () => { setModal(null); if (view === 'case') leaveCase(); };
  /** The tour points at the canvas's own panels, so its second card opens the canvas with the parts beside it. */
  const tourStep = (id: string) => { if (id === 'welcome') return; toCanvas(); setPreview(false); if (id === 'places') { setLibraryTab('components'); setPanelOpen(!window.matchMedia('(max-width: 1023px)').matches); setInspectorTab('properties'); } };
  const saveState = (() => { const text = readOnly ? 'View only' : space && sync.state !== 'off' && saveStatus !== 'Not saved' ? sync.message : saveStatus; const bad = saveStatus === 'Not saved' || (!!space && (sync.state === 'error' || sync.state === 'offline'));
          const where = space ? (space.personal ? 'Personal space' : space.name) : '';
          return <span className={`save-status ${bad ? 'save-error' : ''} ${readOnly ? 'view-only' : ''}`} title={space ? `${text} · ${space.name}` : text}>{bad && <span className="tiny-dot" />}<span className="save-text">{where ? `${where} · ${text}` : text}</span></span>; })();
  /** A stored screen drawn small in its own look, for the sample case type's screens. */
  function screenPicture(id: string): ReactNode {
    const raw = rawDesign(id) ?? '';
    const known = pictures.current.get(id);
    if (known?.raw === raw) return known.drawn; // the same element: React skips it, and the design is read once per change
    let shown: Design;
    try { shown = loadStoredDesign(id); } catch { return null; }
    const drawn = drawSmall(shown, id);
    pictures.current.set(id, { raw, drawn });
    return drawn;
  }
  /** Any design drawn small in its own look; `id` only keeps its colours apart from those of other pictures. */
  function drawSmall(shown: Design, id: string): ReactNode {
    const scope = `.pic-${id.replace(/[^A-Za-z0-9-]/g, '')}`;
    return <div className={`screen-pic sc-scope device-desktop ${scope.slice(1)}`}>
      <style>{themeCss(shown.theme, scope, '--sc-')}{styleCss({ ...normalizeStyle(shown.theme.style), motion: 'off' }, resolveTheme(shown.theme), canvasHooks(scope))}</style>
      {renderNode(shown.root, false, { ghost: true, of: shown })}</div>;
  }
  const publishToPega = () => { if (stepPlace?.role === 'redesign') { openCase('publish', stepPlace.flow.id); notify(`A redesigned screen goes into Pega from its case type: ${stepPlace.flow.name} → Publish to Pega.`); } else setModal('deploy'); };
  const runOrConnect = () => { if ('error' in runnerLaunch(loadConfig())) setModal('pega'); else runInPega(); };
  const toFix = issueCounts.error + issueCounts.warning;
  const pegaOn = !!pegaSession()?.connected;
  return <div className={`studio ${preview ? 'is-preview' : ''} ${view === 'case' ? 'is-case' : ''} ${inspectorOpen ? '' : 'no-inspector'} ${libraryOpen ? '' : 'no-library'} ${dockInspector ? 'inspector-docked' : 'inspector-floating'} ${newLayout ? 'layout-new' : ''} ${workOpen ? 'is-work' : ''}`} style={{ '--library-width': `${panels.library}px`, '--inspector-width': `${panels.inspector}px` } as CSSProperties}>
    <style>{themeCss(shownTheme, ':root', '--sc-')}{openIsShell ? lookCss(appLook) : ''}</style>
    {/* Design style (src/style.ts): looks always; motion only in Preview so editing never replays animations. */}
    <style>{styleCss({ ...normalizeStyle(shownTheme.style), motion: 'off' }, previewColors, canvasHooks('.canvas-sheet'))}</style>
    {fontHref(normalizeStyle(shownTheme.style)) && <link rel="stylesheet" href={fontHref(normalizeStyle(shownTheme.style))} />}
    {preview && <style>{styleCss({ ...neutralStyle, motion: normalizeStyle(shownTheme.style).motion }, previewColors, canvasHooks('.canvas-sheet'))}</style>}
    {!newLayout && <aside className="nav-rail" aria-label="Workspace navigation">
      <button className={`rail-button ${view === 'case' ? 'rail-active' : ''}`} data-rail-tip="Case type: record, redesign, publish and export" aria-label="Case type" aria-pressed={view === 'case'} onClick={() => view === 'case' ? leaveCase() : openCase()}><Workflow size={21} /><span className="rail-label">Case type</span></button>
      <div className="rail-divider" />
      <button className={`rail-button ${libraryTab === 'components' && panelOpen && !preview && view !== 'case' ? 'rail-active' : ''}`} data-rail-tip="Insert parts and blocks" aria-label="Insert" aria-pressed={panelOpen && !preview && view !== 'case' && libraryTab === 'components'} onClick={() => toggleTab('components')}><LayoutDashboard size={21} /><span className="rail-label">Insert</span></button>
      <button className={`rail-button ${libraryTab === 'templates' && panelOpen && !preview && view !== 'case' ? 'rail-active' : ''}`} data-rail-tip="My designs" aria-label="My designs" aria-pressed={panelOpen && !preview && view !== 'case' && libraryTab === 'templates'} onClick={() => toggleTab('templates')}><FolderOpen size={21} /><span className="rail-label">Designs</span></button>
      {/* Layers (the page structure) only in Everything: on simple screens the canvas shows everything. */}
      {editorMode === 'everything' && <button className={`rail-button ${libraryTab === 'layers' && panelOpen && !preview && view !== 'case' ? 'rail-active' : ''}`} data-rail-tip="Layers" aria-label="Layers" aria-pressed={panelOpen && !preview && view !== 'case' && libraryTab === 'layers'} onClick={() => toggleTab('layers')}><Layers size={21} /><span className="rail-label">Layers</span></button>}
      <button className={`rail-button ${libraryTab === 'themes' && panelOpen && !preview && view !== 'case' ? 'rail-active' : ''}`} data-rail-tip="Look: kits, colours, type and style" aria-label="Look" aria-pressed={panelOpen && !preview && view !== 'case' && libraryTab === 'themes'} onClick={() => toggleTab('themes')}><Palette size={21} /><span className="rail-label">Look</span></button>
      <button className="rail-button" data-rail-tip="Connect to Pega: server, sign-in and the runner" aria-label={`Connect to Pega${pegaSession()?.connected ? ' (connected)' : ''}`} onClick={() => setModal('pega')}><Plug size={21} />{pegaSession()?.connected && <span className="rail-dot" aria-hidden="true" />}<span className="rail-label">Connect</span></button>
      
      {editorMode === 'everything' && <><div className="rail-divider" />
      <button className="rail-button" data-rail-tip="Pega DX API workbench" aria-label="Pega DX API workbench" onClick={() => setModal('api')}><Terminal size={21} /><span className="rail-label">API</span></button></>}
      <div className="rail-bottom">
        {/* Display: text size and light or dark studio in one menu. */}
        <button className="rail-button" data-menu-button="display" data-rail-tip="Display: text size, light or dark" aria-label="Display: text size, light or dark studio" aria-haspopup="menu" aria-expanded={sizeMenu} onClick={() => { setSizeMenu(open => !open); setHelpMenu(false); }}><ALargeSmall size={20} /></button>
        {displayMenu}
        <button className={`rail-button ${activityOpen ? 'active' : ''}`} data-rail-tip="Activity log: what the studio did and what Pega answered" aria-label={`Activity log${unseenProblems ? `, ${unseenProblems} new problem${unseenProblems > 1 ? 's' : ''}` : ''}`} aria-pressed={activityOpen} onClick={() => { setActivityOpen(open => !open); setSeenProblems(problemCount); }}><ScrollText size={20} />{unseenProblems > 0 && !activityOpen && <span className={`rail-badge ${activity.some(entry => !entry.earlier && entry.status === "error") ? "badge-error" : "badge-warning"}`} aria-hidden="true">{unseenProblems > 9 ? '9+' : unseenProblems}</span>}</button>
        {/* Help: the guide, the documentation and Report a problem in one menu. */}
        <button className="rail-button" data-menu-button="help" data-rail-tip="Help, documentation and feedback" aria-label="Help, documentation and feedback" aria-haspopup="menu" aria-expanded={helpMenu} onClick={() => { setHelpMenu(open => !open); setSizeMenu(false); }}><CircleHelp size={21} /><span className="rail-label">Help</span></button>
        {helpMenuList}
        <ProfileMenu rail email={account?.user.email ?? (account ? 'Signed in' : undefined)} initials={initials(account?.user.email ?? '')} tip={account ? `Signed in as ${account.user.email}` : cloudEnabled() ? 'Sign in' : 'Account (local mode)'} openAccount={() => setModal('account')} onOpen={() => { setSizeMenu(false); setHelpMenu(false); setPublishMenu(false); }} keys={menuKeys} /></div>
    </aside>}

    {newLayout && <header className="topbar">
      <div className="workspace-heading">
        <button type="button" className="brand-mark" title="My work" aria-label="My work" aria-current={workOpen ? 'page' : undefined} onClick={() => openWork()}><BrandMark size={24} /></button>
        <nav className="top-places" aria-label="Places">
          <button type="button" aria-current={view === 'case' && !workOpen ? 'page' : undefined} onClick={() => { if (view !== 'case') openCase(); else setModal(null); }} title="Record, redesign, publish and export a case type">Case type</button>
          <button type="button" aria-current={view !== 'case' && !workOpen ? 'page' : undefined} onClick={() => { if (workOpen) toCanvas(); else if (view === 'case') leaveCase(); }} title={view === 'case' || workOpen ? `Back to “${design.name}”` : `Open now: “${design.name}”`}>Design</button>
        </nav>
        {view !== 'case' && !workOpen && <button type="button" className="top-name" onClick={openSettings} title="Design settings (name, used for)"><span>{design.name}</span><ChevronDown size={14} aria-hidden="true" /></button>}
        {(view !== 'case' && !workOpen || !!space || saveStatus === 'Not saved') && saveState}
      </div>
      <button className="search-button" onClick={() => setPaletteOpen(true)} title={`Search components and commands (${MOD}K)`} aria-label="Search components and commands"><Search size={14} /><span className="btn-label">Search</span><kbd>{MOD}K</kbd></button>
      <div className="top-actions">
        {presenting && <button className="checks-chip chip-presenting" onClick={() => setPresentation(false)} title="Presentation mode is on: the Pega server, client IDs and people's names are hidden. Click to turn it off." aria-label="Presentation mode on. Turn it off"><EyeOff size={13} aria-hidden="true" /><span className="btn-label">Presenting</span></button>}
        <button className={`button secondary top-connect ${pegaOn ? 'on' : ''}`} onClick={() => setModal('pega')} title={pegaOn ? 'Connected. Open the connection to change the server or application' : 'Sign in to a Pega server and pick the application'} aria-label={pegaOn ? `Pega ${loadConfig().pegaVersion} connected` : 'Connect to Pega'}><span className="status-dot" aria-hidden="true" /><span className="btn-label">{pegaOn ? `Pega ${loadConfig().pegaVersion}` : 'Connect'}</span></button>
        <span className="top-menu"><button className="top-icon" data-menu-button="display" title="Display" aria-label="Display: text size, light or dark, layout" aria-haspopup="menu" aria-expanded={sizeMenu} onClick={() => { setSizeMenu(open => !open); setHelpMenu(false); setPublishMenu(false); }}><ALargeSmall size={17} /></button>{displayMenu}</span>
        <span className="top-menu"><button className="top-icon" data-menu-button="help" title="Help" aria-label="Help, documentation and feedback" aria-haspopup="menu" aria-expanded={helpMenu} onClick={() => { setHelpMenu(open => !open); setSizeMenu(false); setPublishMenu(false); }}><CircleHelp size={16} /></button>{helpMenuList}</span>
        <ProfileMenu email={account?.user.email ?? (account ? 'Signed in' : undefined)} initials={initials(account?.user.email ?? '')} tip={account ? 'Your account' : 'Sign in'} openAccount={() => setModal('account')} onOpen={() => { setSizeMenu(false); setHelpMenu(false); setPublishMenu(false); }} keys={menuKeys} />
        {view !== 'case' && !workOpen && <span className="top-menu"><button className="button primary top-publish" data-menu-button="publish" aria-haspopup="menu" aria-expanded={publishMenu} aria-label="Publish" title={publishMenu ? undefined : 'Send to Pega, export, share a link or try it. You choose next.'} onClick={() => { setPublishMenu(open => !open); setSizeMenu(false); setHelpMenu(false); }}><Upload size={14} className="publish-icon" /><span className="btn-label">Publish</span></button>
          {publishMenu && <div className="ui-size-menu publish-menu" role="menu" aria-label="Publish" onKeyDown={event => menuKeys(event, 'publish', () => setPublishMenu(false))}>
            {([
              ['To Pega', 'A template for App Studio', Upload, publishToPega],
              ['As an app or code', 'React app, SDK, handover', Package, () => openExport()],
              ['As a link', 'Clickable, with comments', Share2, () => setModal('share')],
              ['Run in Pega', 'A real case with this design', Play, runOrConnect],
            ] as const).map(([label, about, Icon, run], index) => <button key={label} type="button" role="menuitem" autoFocus={index === 0} onClick={() => { setPublishMenu(false); run(); }}><Icon size={15} aria-hidden="true" /><span><b>{label}</b><small>{about}</small></span></button>)}
          </div>}</span>}
      </div>
    </header>}
    {!newLayout && <header className="topbar">
      <div className="workspace-heading">
        <button type="button" className="brand-mark" title="Projects" aria-label="Projects home" onClick={() => setModal('home')}><BrandMark size={24} /></button>
        {view === 'case' ? <span className="design-title static"><span>Case type</span></span> : <button className="design-title" title="Design settings (name, used for)" onClick={openSettings}><span>{design.name}</span><ChevronDown size={14} /></button>}
        {saveState}
  <div className="mode-switch" role="radiogroup" aria-label="Editor mode">{(['simple', 'everything'] as const).map(mode => <button key={mode} role="radio" aria-checked={editorMode === mode} className={editorMode === mode ? 'active' : ''} onClick={() => setEditorMode(mode)} title={mode === 'simple' ? 'Simple: twenty parts as pictures and five places' : 'Everything: every part, recent ones and all tools'}>{mode === 'simple' ? 'Simple' : 'Everything'}</button>)}</div>
      </div>
      <button className="search-button" onClick={() => setPaletteOpen(true)} title={`Search components and commands (${MOD}K)`} aria-label="Search components and commands"><Search size={14} /><span className="btn-label">Search or run a command</span><kbd>{MOD}K</kbd></button>
      <div className="top-actions">
        {view === 'case' && <button className="button secondary small" onClick={leaveCase} title="Back to the canvas with the design that was open">Back to “{design.name}”</button>}
        {view !== 'case' && <>
        {presenting && <button className="checks-chip chip-presenting" onClick={() => setPresentation(false)} title="Presentation mode is on: the Pega server, client IDs and people's names are hidden. Click to turn it off." aria-label="Presentation mode on. Turn it off"><EyeOff size={13} aria-hidden="true" /><span className="btn-label">Presenting</span></button>}
        <button className={`checks-chip ${issueCounts.error ? 'chip-error' : issueCounts.warning ? 'chip-warning' : 'chip-ok'}`} onClick={reviewChecks} title={`Pega checks: ${issueCounts.error} errors, ${issueCounts.warning} warnings`} aria-label={`Pega checks: ${issueCounts.error} errors, ${issueCounts.warning} warnings`}><span className="chip-dot" aria-hidden="true" /><span className="btn-label">{issueCounts.error + issueCounts.warning ? `${issueCounts.error + issueCounts.warning} to fix` : 'Checks pass'}</span></button>
        <span className="toolbar-divider" />
        <button className="button ghost top-ai" onClick={() => openAi()} title="AI assist: generate or change a design from a description, screenshot or Figma frame" aria-label="AI assist"><Sparkles size={15} /><span className="btn-label">AI</span></button>
        <button className={`top-icon ${preview ? 'pressed' : ''}`} onClick={() => setPreview(!preview)} aria-label={preview ? 'Back to editor' : 'Preview'} aria-pressed={preview} title={preview ? 'Back to editor' : 'Preview'}>{preview ? <Pencil size={16} /> : <Eye size={16} />}</button>
        <button className="top-icon" onClick={runOrConnect} title="Run in Pega: a real case in the Pega React SDK with this design (opens Pega settings first when they are incomplete)" aria-label="Run in Pega"><Play size={16} /></button>
        <span className="toolbar-divider" />
        <button className="button ghost top-share" onClick={() => setModal('share')} title="Share a clickable prototype: a file, or a private link with comments" aria-label="Share prototype">Share</button>
        <button className="button secondary top-export" onClick={() => openExport()} title="Export this screen: code, an app, a blueprint or a DX component. A whole case type's app: Case type → Export app" aria-label="Export this screen">Export</button>
        <button className="button primary top-publish" onClick={publishToPega} title={stepPlace?.role === 'redesign' ? `Open Publish for ${stepPlace.flow.name}: redesigned screens go into Pega from their case type` : 'Publish to Pega: form template for App Studio'} aria-label="Publish to Pega"><Upload size={14} className="publish-icon" /><span className="btn-label">Publish</span></button>
        </>}
      </div>
    </header>}

    {libraryOpen && compact && <div className="drawer-scrim" onClick={() => setPanelOpen(false)} aria-hidden="true" />}
    {libraryOpen && <aside className="library-panel" aria-label="Side panel">
      {newLayout ? <div className="side-tabs"><PanelTabs label="Side panel" value={libraryTab === 'checks' ? 'components' : libraryTab} onChange={setLibraryTab} tabs={[['layers', 'Layers'], ['components', 'Add'], ['themes', 'Look'], ['templates', 'Designs']]} />{compact && <button className="inspector-close" onClick={() => setPanelOpen(false)} title="Hide panel" aria-label="Hide panel"><X size={16} /></button>}</div>
      : <div className="panel-head"><h2>{({ components: 'Insert', templates: 'Designs', layers: 'Layers', themes: 'Look', checks: 'Checks' } as const)[libraryTab]}</h2>{libraryTab === 'components' && <span className="group-count">{catalogue.filter(item => item.kind !== 'custom' && !item.retired).length}</span>}<button className="inspector-close" onClick={() => setPanelOpen(false)} title="Hide panel" aria-label="Hide panel"><X size={16} /></button></div>}
      <div className="library-scroll">
        {libraryTab === 'components' && <>
          <label className="search-field"><Search size={16} /><input placeholder="Search"  value={query} onChange={event => setQuery(event.target.value)} aria-label="Search components" />{query && <button aria-label="Clear search" onClick={() => setQuery('')}><X size={13} /></button>}</label>
          <PanelTabs label="Insert" value={compTab === 'library' ? 'saved' : compTab} onChange={setCompTab} tabs={[['components', 'Parts', query ? visibleCatalogue.length : undefined], ['sections', 'Blocks', query ? visibleSections.length : undefined], ['shells', 'App shells'], ['saved', 'Yours']]} />
          {(compTab === 'saved' || compTab === 'library') && <SavedComponentsPanel query={query} limit={newLayout ? sideLimit : undefined} notify={notify}
            selection={topLevel(design.root, selection).map(id => findNode(design.root, id)).filter((node): node is StudioNode => !!node)}
            onInsert={(node, name) => insertComponent(node, `Added "${name}". Every part stays editable.`)} />}
          {(compTab === 'saved' || compTab === 'library') && <LibraryPanel query={query} colors={resolveTheme(shownTheme)} revision={libraryRevision} notify={notify}
            onNew={() => editCustom(undefined)} onEdit={pkg => editCustom(pkg)} onInsert={insertCustom} limit={newLayout ? sideLimit : undefined} />}
          {newLayout && (compTab === 'saved' || compTab === 'library') && <div className="see-all"><button type="button" className="button secondary small" onClick={() => openWork('components')}>See all components</button><button type="button" className="button secondary small" onClick={() => openWork('published')}>Published to Pega</button></div>}
          {!newLayout && (compTab === 'saved' || compTab === 'library') && <PublishedComponentsPanel query={query} notify={notify} onRepublish={republishFrom} />}
          {compTab === 'sections' && <section className="catalogue-group section-gallery open">
            <p className="field-help block-source" data-testid="block-source">{blockContext ? <>Blocks marked <b>From {blockContext.caseType}</b> fill in with its fields and lists from Pega.</> : catalog.properties.length ? 'Open a screen of a case type to fill blocks with its fields and lists from Pega.' : 'Connect to Pega and open a screen of a case type to fill blocks with its fields and lists.'}</p>
            {visibleSections.length ? <div className="section-list">{[...visibleSections].sort((a, b) => Number(a.group === 'Layout') - Number(b.group === 'Layout')).map(section => <div key={section.id} className="section-card">
              {/* T0-18: a block card cannot be a <button> (blocks hold button parts, and a button inside a button is invalid
                  HTML): one real button covers the card for clicks and keyboard, and the miniature is drawn beside it,
                  inert and hidden from assistive tech. */}
              <button type="button" className="section-card-button" aria-label={`${section.title}: ${section.detail}.${section.group === 'Layout' ? ' Layout only.' : blockContext && section.pegaAware?.(blockContext) ? ` Fills in from ${blockContext.caseType}.` : ''} Click to add to the selected layout.`} onClick={() => insertComponent(section.build(blockContext), `Added the ${section.title} section. Every part stays editable.`, true)} />
              {/* A miniature of the block, drawn like the canvas (ghost: no selection or ids), so people see what they add. */}
              <span className="section-thumb" aria-hidden="true" inert><span className="section-thumb-inner">{renderNode(sectionPreviews[section.id], false, { ghost: true })}</span></span>
              {/* The button's accessible name already holds the title and detail, so the visible copy is hidden from screen readers. */}
              <strong aria-hidden="true">{section.title}</strong><small aria-hidden="true">{section.detail}</small>
              {section.group === 'Layout' ? <span className="block-tag layout" aria-hidden="true">Layout only</span> : blockContext && section.pegaAware?.(blockContext) ? <span className="block-tag pega" aria-hidden="true">From {blockContext.caseType}</span> : null}
            </div>)}</div> : <div className="empty-search">No sections match "{query}".</div>}</section>}
          {compTab === 'shells' && <section className="catalogue-group section-gallery shell-gallery open">
            {!newLayout && <p className="field-help block-source"><span className="scope-chip app-only">Exported app only</span> An App shell is the exported app's frame: its menu and the areas around every page. Pega's portal keeps its own. Start one here, then pick it in a case type: <b>App pages → App shell → My design</b>.{space && !space.personal && !readOnly ? ` Shells you make here are shared with ${space.name}.` : ''}</p>}
            {!newLayout && <><h3 className="shell-heading">Start a shell</h3>
            <div className="section-list">{shellTemplates.filter(template => !query.trim() || `${template.title} ${template.detail}`.toLowerCase().includes(query.trim().toLowerCase())).map(template => <div key={template.id} className="section-card">
              <button type="button" className="section-card-button" aria-label={`${template.title}: ${template.detail}. Click to start a new App shell design from it.`} onClick={() => newShell(template)} />
              <span className="section-thumb" aria-hidden="true" inert><span className="section-thumb-inner">{renderNode(shellPreviews[template.id], false, { ghost: true })}</span></span>
              <strong aria-hidden="true">{template.title}</strong><small aria-hidden="true">{template.detail}</small>
            </div>)}</div></>}
            <h3 className="shell-heading">Your shells</h3>
            {myShells.length ? <ul className="shell-mine" aria-label="Your shells">{myShells.filter(entry => !query.trim() || entry.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, newLayout ? sideLimit : undefined).map(entry => <li key={entry.id}><span>{entry.name}</span>{entry.id === designId ? <small>Open now</small> : <button type="button" className="button ghost small" aria-label={`Open ${entry.name}`} onClick={() => { try { openDesign(entry.id, loadStoredDesign(entry.id)); } catch { notify(`"${entry.name}" could not be opened.`, true); } }}>Open</button>}</li>)}</ul>
              : <p className="field-help">None yet. A design with an App navigation part is a shell.</p>}
            {newLayout && <div className="see-all"><button type="button" className="button secondary small" onClick={() => openWork('shells')}>See all shells, or start one</button></div>}
          </section>}
          {compTab === 'components' && editorMode === 'simple' && !query && <div className="simple-parts">
            {SIMPLE_GROUPS.map(({ group, kinds }) => <section className="simple-group" key={group}><h3>{group}</h3><div className="picture-grid">{kinds.map(kind => { const item = catalogue.find(entry => entry.kind === kind); if (!item) return null;
              return <button key={kind} className="picture-tile" draggable onDragStart={event => startDrag(event, { kind })} onClick={() => addComponent(kind)} title={item.description}><PartPicture kind={kind} /><span>{item.label}</span></button>; })}</div></section>)}
            <button className="picture-tile more-tile" onClick={() => setEditorMode('everything')}><span className="more-count">{catalogue.filter(item => item.kind !== 'custom' && !item.retired && !SIMPLE_KINDS.has(item.kind)).length} more</span><span>Show everything</span></button>
          </div>}
          {compTab === 'components' && (editorMode === 'everything' || query) && <>
            {/* The way back from "Show everything": the twenty parts as pictures again. */}
            {!query && editorMode === 'everything' && <button type="button" className="button secondary small show-fewer" onClick={() => setEditorMode('simple')}>Show fewer parts (Simple)</button>}
            {!query && recentParts && <section className="recent-parts"><h3>Used lately</h3><div className="recent-row">{recentParts.split(',').filter(Boolean).map(kind => { const item = catalogue.find(entry => entry.kind === kind); if (!item) return null; const Icon = icons[item.kind];
              return <button key={kind} className="recent-chip" onClick={() => addComponent(item.kind)} title={item.description}><Icon size={14} strokeWidth={1.7} />{item.label}</button>; })}</div></section>}
            {visibleCatalogue.length > 0 && <LevelFilter value={levelFilter} onChange={setLevelFilter} />}
          </>}
          {compTab === 'components' && (editorMode === 'everything' || query) && groups.map(group => { const items = visibleCatalogue.filter(item => item.group === group && (levelFilter === 'all' || partLevel({ kind: item.kind, source: null, property: '' }).level === levelFilter)); if (!items.length) return null; const open = !!query || openGroups.has(group);
            return <section className={`catalogue-group ${open ? 'open' : ''}`} key={group}>
            <button className="group-head" aria-expanded={open} onClick={() => toggleGroup(group)}><span>{group}</span><span className="group-count">{items.length}</span></button>
            {open && <div className="catalogue-grid">{items.map(item => {
              const Icon = icons[item.kind];
              // A component Pega added in a later patch: marked with the version it needs; greyed out (not added) when
              // the connected server is older (src/pega-requirements.ts).
              const needs = kindRequirement(item.kind);
              const tooOld = !!needs && !!pegaPatch && !meets(pegaPatch, needs);
              // Level of the part as it is added (no property or data page yet): Pega, Custom, App only or Mockup.
              const level = partLevel({ kind: item.kind, source: null, property: '' });
              return <button key={item.kind} draggable={!tooOld} aria-disabled={tooOld || undefined} onDragStart={event => { if (tooOld) { event.preventDefault(); return; } startDrag(event, { kind: item.kind }); }} className={`catalogue-card${tooOld ? ' needs-newer' : ''}`}
                title={tooOld ? `${item.label} needs Pega Infinity ${needs!.minPatch} or newer; your server is ${pegaPatch} (Connect to Pega). ${needs!.instead}` : `${item.description}. ${level.label}: ${level.state === 'picture' ? 'a picture in Pega for now. ' : level.state === 'unverified' ? 'not proven live in Pega yet. ' : ''}${levelHelp[level.level]} Drag onto the canvas, or click to add to the selected layout.`}
                onClick={() => { if (tooOld) { notify(`${item.label} needs Pega Infinity ${needs!.minPatch} or newer; your server is ${pegaPatch}. ${needs!.instead}`, true); return; } addComponent(item.kind); }}>
                <span className={`catalogue-icon ${item.kind === 'region' ? 'region-icon' : ''}`}><Icon size={15} strokeWidth={1.7} /></span><span className="catalogue-name">{item.label}</span>{item.kind === 'region' && <span className="pega-indicator" />}{needs && <span className="catalogue-version">{needs.minPatch}+</span>}<LevelMark info={level} />
              </button>;
            })}</div>}</section>; })}
          {compTab === 'components' && !visibleCatalogue.length && <div className="empty-search">No components match "{query}".</div>}
        </>}
        {libraryTab === 'templates' && <div className="template-list">
          {!newLayout && spaceBar}
          {newLayout && <>
          {!readOnly && <button type="button" className="button secondary small new-design" onClick={() => openWork('designs', true)}><Plus size={14} />New design</button>}
          {sideDesigns.pinned.length > 0 && <><h3 className="side-heading">Pinned</h3><div className="design-list">{sideDesigns.pinned.map(designRow)}</div></>}
          <h3 className="side-heading">Recent</h3><div className="design-list">{sideDesigns.recent.map(designRow)}{!designs.length && <p className="field-help">Your designs appear here once you start editing.</p>}</div>
          <div className="see-all"><button type="button" className="button secondary small" onClick={() => openWork('designs')}>See all {designs.length} designs</button></div></>}
          {!newLayout && <button type="button" className="button secondary small home-open" onClick={() => setModal('home')}>All projects</button>}
          {!newLayout && <>
          <button type="button" className="button secondary small new-design" onClick={() => setModal('home')}><Plus size={14} />New design</button>
          <div className="design-filter" role="radiogroup" aria-label="Show designs">{([['all', 'All'], ['case', 'In a case type'], ['free', 'Not in one']] as const).map(([value, label]) => <button type="button" key={value} role="radio" aria-checked={designFilter === value} className={designFilter === value ? 'on' : ''} onClick={() => setDesignFilter(value)}>{label}</button>)}</div>
          <div className="design-list">{designs.filter(entry => designFilter === 'all' || (designFilter === 'case') === !!designPlaces.get(entry.id)).map(entry => designRow(entry))}
          {!designs.length && <p className="field-help">Your designs appear here once you start editing.</p>}</div>
          {space && <TrashPanel notify={notify} />}
          {!HOSTED && !space && <TeamFolderPanel notify={notify} />}
          {!HOSTED && <BackupPanel notify={notify} />}</>}
</div>}
        {libraryTab === 'themes' && <LookPanel design={design} designId={designId} colors={themeColors} readOnly={!!editBlocked} pegaLook={designLook} pegaFields={lastFormPublish ? startMode(lastFormPublish) === 'pega' : true} onTheme={setTheme} onDesign={next => commit(next)} notify={notify}
          appShell={appShell} openShell={() => { if (!appShell) return; try { openDesign(appShell.shellId, loadStoredDesign(appShell.shellId)); } catch (error) { notify(errorMessage(error), true); } }} />}
        {libraryTab === 'checks' && checksBody}
        {libraryTab === 'layers' && <><div className="layers-heading"><span>Page structure</span><span>{nodes.length} items</span></div><div className="layer-tree" role="tree" aria-label="Page structure" aria-multiselectable="true">{renderLayer(design.root)}</div><p className="field-help layer-help">Shift/{MOD}-click to multi-select. Hidden and locked are editor-only and never change exports.</p></>}
      </div>
      <div className="library-footer"><button onClick={() => fileInput.current?.click()}><Upload size={15} />Import design</button><button onClick={() => download(new Blob([JSON.stringify(design, null, 2)], { type: 'application/json' }), 'design.json')} title="Save editable design" aria-label="Save editable design"><Download size={15} /></button></div>
      <div className="panel-resizer resizer-library" role="separator" aria-orientation="vertical" aria-label="Resize component panel" aria-valuenow={panels.library} aria-valuemin={PANEL_LIMITS.library[0]} aria-valuemax={PANEL_LIMITS.library[1]} tabIndex={0} title="Drag to resize · Double-click to reset" onPointerDown={event => startPanelResize(event, 'library')} onKeyDown={event => panelKey(event, 'library')} onDoubleClick={() => setPanels(current => ({ ...current, library: PANEL_DEFAULTS.library }))} />
    </aside>}

    {workOpen && <MyWork tab={workTab} onTab={setWorkTab} creating={workNew} onCreating={setWorkNew} backTo={view === 'case' ? 'Back to the case type' : `Back to “${design.name}”`} onClose={() => setModal(null)}
      unsaved={designs.some(item => item.id === designId) || nodes.length < 2 ? undefined : { id: designId, name: design.name, updatedAt: Date.now(), components: nodes.length - 1 }}
      designs={designs} designId={designId} places={designPlaces} pins={pins} onPin={id => setPinned(JSON.stringify(togglePin(pins, id)))} readOnly={readOnly} live={liveProject()} templates={templates}
      shells={myShells} shellTemplates={shellTemplates} shellPicture={(from, id) => { try { return renderNode(from === 'template' ? shellPreviews[id] : id === designId ? design.root : loadStoredDesign(id).root, false, { ghost: true }); } catch { return null; } }}
      componentCount={listLibrary().length + listComponents().length} publishedCount={(() => { const records = publishRecords(); return groupReleases(Object.keys(records), records).length; })()}
      library={text => <div className="work-library"><LibraryPanel query={text} colors={resolveTheme(shownTheme)} revision={libraryRevision} notify={notify} onNew={() => editCustom(undefined, true)} onEdit={pkg => editCustom(pkg, true)} onInsert={(pkg, draft) => { toCanvas(); insertCustom(pkg, draft); }} />
        <SavedComponentsPanel full query={text} notify={notify} selection={[]} onInsert={(node, name) => { toCanvas(); insertComponent(node, `Added "${name}". Every part stays editable.`); }} /></div>}
      published={text => <PublishedComponentsPanel full query={text} notify={notify} onRepublish={(key, record, pegaFields) => { toCanvas(); republishFrom(key, record, pegaFields); }} />}
      spaceBar={spaceBar} extras={<div className="work-extras">{space && <TrashPanel notify={notify} />}{space && <WorkFilePanel notify={notify} onAdded={() => setDesigns(listDesigns())} />}{!HOSTED && !space && <TeamFolderPanel notify={notify} />}{!HOSTED && <BackupPanel notify={notify} />}</div>}
      onOpen={openFromHome} onNew={(template, project) => { setModal(null); leaveCase(); loadTemplate(template, project); }} onDuplicate={duplicateDesign} onDelete={removeDesign}
      onConnect={connection => { loadSavedConnection(connection); setModal('pega'); }} onCaseType={({ flowId, caseType, step, sample }) => sample ? openSample() : openCase(step, flowId, caseType)}
      onNewShell={id => { const template = shellTemplates.find(item => item.id === id); if (template) { toCanvas(); newShell(template); } }}
      figma={HOSTED ? undefined : <Suspense fallback={<p className="field-help" role="status">Loading…</p>}><FromFigma draw={drawSmall} onOpen={openOwnScreen} /></Suspense>}
      ownTool={HOSTED ? undefined : <Suspense fallback={<p className="field-help" role="status">Loading…</p>}><OwnToolScreens draw={drawSmall} onOpen={openOwnScreen} /></Suspense>} />}
    {view === 'case' && <main className="builder-main case-workspace">
      <Suspense fallback={<p className="field-help dialog-loading">Loading…</p>}><FlowEditor picture={screenPicture} request={caseRequest} exported={journey.exported} refresh={`${caseRefresh}-${liveConnected}-${modal ?? ''}`} onPlace={(flowId, step) => {
        setJourney(saveJourney({ place: 'case', flowId, step }));
        // Coming back (after a preview, say) opens this place again, not what was asked for first.
        setCaseRequest(current => ({ flowId, step, n: current.n }));
      }}
        designs={designs} createDesign={saveNewDesign} dropDesign={id => { deleteDesign(id); setDesigns(listDesigns()); }} openDesign={id => { leaveCase(); openSaved(id); }}
        onLinked={ids => { if (markRedesigns(ids)) setOriginBump(value => value + 1); }}
        renameDesign={(id, name) => {
          if (id === designId) { commit({ ...design, name }); setDesigns(listDesigns()); return; }
          // Someone else editing it in a shared space: not renamed here (review cb78c9d 6).
          if (lockSnapshot()[id]?.state === 'theirs') { notify(lockMessage(lockSnapshot()[id], 'design'), true); return; }
          try { renameStoredDesign(id, name); } catch (error) { notify(errorMessage(error), true); }
          setDesigns(listDesigns());
        }} preview={startFlowPreview} exportApp={flow => openFlowExport(flow)} openConnect={() => setModal('pega')} /></Suspense>
    </main>}
    {view !== 'case' && <main className="builder-main">
      {stepPlace && !preview && !flowRun && <div className="case-strip" role="navigation" aria-label="Case type">
        <span className="case-strip-text">{stepPlace.flow.name} › {stepPlace.role === 'redesign' || stepPlace.role === 'recorded' ? <>{stepPlace.stage} › <b>{stepPlace.step}</b> · {stepPlace.role === 'redesign' ? `${stepVersionLabel} (${stepPlace.index} of ${stepPlace.total})` : 'as recorded. Keep it as the baseline; change a redesign instead.'}</> : <>App pages › <b>{stepPlace.role === 'home' ? 'Home page' : stepPlace.role === 'casePage' ? 'Case page' : 'Menu and look'}</b></>}</span>
        {(stepPlace.role === 'redesign' || stepPlace.role === 'recorded') && <>
          {stepPlace.index > 1 && <button type="button" className="case-strip-link" onClick={() => { const id = neighbourScreen(stepPlace, -1); if (id) openSaved(id); }}>‹ Previous screen</button>}
          {stepPlace.index < stepPlace.total && <button type="button" className="case-strip-link" onClick={() => { const id = neighbourScreen(stepPlace, 1); if (id) openSaved(id); }}>Next screen ›</button>}
        </>}
        <button type="button" className="case-strip-link strong" onClick={() => openCase(stepPlace.role === 'home' || stepPlace.role === 'casePage' || stepPlace.role === 'shell' ? 'pages' : 'redesign', stepPlace.flow.id)}>Back to case type</button>
      </div>}
      {editBlocked && !preview && <div className="lock-banner" role="status"><Lock size={15} /><span>{editBlocked}</span>
        {designLock?.state === 'theirs' && <button className="button secondary" onClick={() => { void retryLock(designId).then(info => { if (info.state === 'mine') notify('You can edit this design now.'); }); }}>Try again</button>}
      </div>}
      <div className="canvas-toolbar" role="toolbar" aria-label="Canvas">
        <div className="float-bar">
          {preview && !shellOpen && <div className="preview-engine" role="group" aria-label="Preview renders with">{([['constellation', 'Constellation', "Pega's own Constellation (Cosmos) components, from the runner of the Pega version chosen in Connect to Pega"], ['studio', 'Studio', 'The studio canvas components (shadcn and the other libraries)']] as const).map(([value, label, title]) => <button key={value} className={previewEngine === value ? 'active' : ''} aria-pressed={previewEngine === value} title={title} onClick={() => setPreviewEngine(value)}>{label}</button>)}</div>}
          {!preview && <span className="panel-toggle"><IconButton icon={PanelLeft} label={libraryOpen ? 'Hide side panel' : 'Show side panel'} active={libraryOpen} onClick={() => setPanelOpen(open => !open)} /><span className="bar-divider" /></span>}
          <IconButton icon={Undo2} label={`Undo (${MOD}Z)`} onClick={undo} disabled={!history.past.length} /><IconButton icon={Redo2} label={`Redo (${MOD}Y)`} onClick={redo} disabled={!history.future.length} />
          {!newLayout && <button className="history-button icon-only" onClick={() => setModal('versions')} title={`Version history (${MOD}S saves a version)`} aria-label="Version history"><HistoryIcon size={15} />{versions.length > 0 && <span className="count-pill">{versions.length}</span>}</button>}
          <span className="bar-divider" />
          {/* See it as Pega: parts that look different or are missing in Pega get a dashed outline. */}
          {!preview && !openIsShell && <span className="see-as" role="radiogroup" aria-label="See it as">{([['app', 'Exported app'], ['pega', 'Pega']] as const).map(([id, label]) => <button key={id} type="button" role="radio" aria-checked={seeAsPega === (id === 'pega')} className={seeAsPega === (id === 'pega') ? 'active' : ''} title={id === 'pega' ? 'Outlined, dashed: looks different in Pega (drawn in Pega\'s look, drawn by Pega\'s own field, or only a picture). The canvas itself does not change' : 'The design as the exported app draws it'} onClick={() => setSeeAsPega(id === 'pega')}>{label}</button>)}</span>}
          {!preview && !openIsShell && <span className="bar-divider" />}
          {openIsShell && <AppPreviewBar page={appPage} setPage={setAppPage} look={appLook} setLook={setAppLook} menuPages={previewMenuPages} ownLook="Design's own" hue={shellFlow?.shellHue} />}
          {openIsShell && <span className="bar-divider" />}
          <button className={`history-button live-toggle ${liveOn && liveConnected ? 'on' : ''}`} role="switch" aria-checked={liveOn && liveConnected} onClick={toggleLive} title={liveConnected ? (liveOn ? 'Live data is on: bound components show real rows from Pega (refreshes every 30 s)' : 'Show real rows from Pega in bound components') : 'Connect to Pega to show live data'}><Database size={14} /><span className="btn-label">Live data</span>{liveOn && liveConnected && <span className="live-dot" aria-hidden="true" />}</button>
          {caseEntry && !caseAskOpen && <span className="case-values-chip" title={`This screen shows case ${caseEntry.caseId}'s own values. They stay in this browser tab: they are never saved in the design, exports or shares.`}>
            <Clipboard size={13} aria-hidden="true" /><span className="case-values-label">Values from <b>{caseEntry.caseId}</b></span>
            <button type="button" className="case-values-use" title="Read another case's values" onClick={() => { setCaseAsk(caseEntry.caseId); setCaseAskOpen(true); }}>Use another case…</button>
            <button type="button" className="case-values-clear" title="Clear these values (the screen keeps its design)" aria-label={`Clear the values from ${caseEntry.caseId}`} onClick={() => forgetCaseValues(designId)}><X size={13} /></button>
          </span>}
          {caseAskOpen && <form className="case-values-ask" aria-label="Read values from a case" onSubmit={event => { event.preventDefault(); void readAnotherCase(); }}>
            <input aria-label={caseEntry?.caseKey ? 'Case ID or full case key to read values from' : 'Full case key to read values from'} value={caseAsk}
              placeholder={caseEntry?.caseKey ? caseEntry.caseId : 'Full key, e.g. ORG-APP-WORK C-1001'}
              title={caseEntry?.caseKey ? `A case ID like ${caseEntry.caseId}, or the full case key (the class and its ID)` : 'Type the full case key: the case class and its ID, e.g. ORG-APP-WORK C-1001'}
              spellCheck={false} onChange={event => setCaseAsk(event.target.value)} />
            <button type="submit" className="button primary small" disabled={caseBusy || !caseAsk.trim()}>{caseBusy ? 'Reading…' : 'Read'}</button>
            <button type="button" className="button ghost small" onClick={() => { setCaseAskOpen(false); setCaseAsk(''); }}>Cancel</button>
          </form>}
        </div>
        <div className="float-bar mono-bar">
          <div className="device-controls" role="group" aria-label="Artboard size">{([
            ['full', 'Fit to screen'], ['wide', 'Wide screen'], ['desktop', 'Desktop'], ['tablet', 'Tablet'], ['mobile', 'Mobile'], ['utility', 'Pega Utilities panel'],
            ...(opensInOf(design) === 'modal' || device === 'modal' ? [['modal', 'Pega modal (case action)']] as const : []),
          ] as const).map(([value, label]) => <button key={value} className={`device-button ${device === value ? 'active' : ''}`} aria-pressed={device === value} aria-label={value === 'full' ? 'Full width artboard: fills the canvas' : `${label} artboard, ${DEVICE_WIDTH[value]} pixels wide`} title={value === 'full' ? `Full width: the page fills the canvas (${Math.max(DESIGN_WIDTH, Math.floor(fullWidth * 100 / zoom))}px wide here) and grows with the window` : `${label} artboard (${DEVICE_WIDTH[value]}px wide)`} onClick={() => setDevice(value)}>{value === 'full' ? 'Full' : DEVICE_WIDTH[value]}</button>)}</div>
          <span className="bar-divider" />
          <label className="zoom-controls" title="Canvas zoom"><select aria-label="Canvas zoom" value={zoomSetting} onChange={event => setZoom(event.target.value === 'fit' ? 'fit' : Number(event.target.value))}>
            <option value="fit">Zoom to fit · {fitZoom}%</option>{[50, 75, 100, 125, 150, 200].map(value => <option key={value} value={value}>{value}%</option>)}
            {zoomSetting !== 'fit' && ![50, 75, 100, 125, 150, 200].includes(zoomSetting) && <option value={zoomSetting}>{zoomSetting}%</option>}
          </select><ChevronDown size={12} aria-hidden="true" /></label>
          {newLayout && <><span className="bar-divider" /><button className={`history-button preview-button ${preview ? 'on' : ''}`} onClick={() => setPreview(!preview)} aria-pressed={preview} title={preview ? 'Back to the editor' : 'Preview'}>{preview ? <Pencil size={14} /> : <Eye size={14} />}<span className="btn-label">{preview ? 'Edit' : 'Preview'}</span></button></>}
        </div>
      </div>
      {flowRun && <div className="flow-bar" role="navigation" aria-label="Case flow preview">
        <span className="flow-bar-title"><Workflow size={15} />{flowRun.flow.name}</span>
        <ol className="flow-bar-stages">{flowRun.flow.stages.filter(stage => stage.steps.length).map(stage => { const at = runSteps.findIndex(entry => entry.stage.id === stage.id); const current = runSteps[flowRun.index]?.stage.id === stage.id; const done = at >= 0 && at < flowRun.index && !current; return <li key={stage.id} className={current ? 'current' : done ? 'done' : ''}>{done ? <Check size={12} /> : null}{stage.name}</li>; })}</ol>
        <span className="flow-bar-step">Step {flowRun.index + 1} of {runSteps.length}: <b>{runSteps[flowRun.index]?.step.name}</b></span>
        <span className="flow-bar-actions">
          <button className="button secondary small" disabled={flowRun.index === 0} onClick={() => showFlowStep(flowRun.flow, flowRun.index - 1)}><ArrowLeft size={14} />Back</button>
          {flowRun.index < runSteps.length - 1 ? <button className="button primary small" onClick={() => showFlowStep(flowRun.flow, flowRun.index + 1)}>Next<ArrowRight size={14} /></button> : <span className="flow-bar-done"><CheckCircle2 size={14} />End of flow</span>}
          <button className="button ghost small" onClick={exitFlowPreview}><X size={14} />Exit</button>
        </span>
      </div>}
      <div className="canvas-stage" ref={stageCallback}>
        {preview && previewEngine === 'constellation'
          ? <ConstellationFrame design={appShell ? { ...design, theme: shownTheme } : design} colors={previewColors} dark={isDark} width={deviceWidth} zoom={zoom} minHeight={device === 'full' && fullHeight ? Math.floor(fullHeight * 100 / zoom) : undefined} live={previewLive} values={shownValues} onValue={capturePreview} useStudio={() => setPreviewEngine('studio')} origin={previewOrigin(loadConfig().pegaVersion)} />
          : <div className={`canvas-sheet sc-scope device-${device}${device === 'utility' ? ' device-mobile' : ''}${device === 'full' || device === 'wide' ? ' device-desktop' : ''} ${isDark || (openIsShell && previewLookDark(appLook, darkThemeIds)) ? 'theme-dark' : ''}${openIsShell && appLook ? ' app-look' : ''}${appPreviewOn ? ` app-preview-on${appPage === 'case' ? ' app-preview-case' : ''}` : ''}${fitsScreen ? ' fits-screen' : ''}`} style={{ width: deviceWidth, minHeight: device === 'full' && fullHeight ? Math.floor(fullHeight * 100 / zoom) : undefined, zoom: zoom === 100 ? undefined : zoom / 100, ...(fitsScreen ? { '--screen-height': `${shellScreenHeight(fullHeight, zoom)}px` } : {}) } as CSSProperties}>
          <div className="canvas-document" key={`${flowRun ? `flow-step-${flowRun.index}` : designId}:${caseVersion}`} onClickCapture={previewMenuClick}>{renderNode(design.root)}</div>
        </div>}
        <CanvasTools stage={stageElement} root={design.root} selected={selected} many={selection.length > 1} locked={lockedIds.has(selected.id) || hiddenIds.has(selected.id)} off={preview || !!flowRun || !!live || !!editBlocked}
          drawn={`${zoom}|${device}|${deviceWidth}`} editing={editingText} setEditing={setEditingText}
          onText={(id, text) => commit({ ...design, root: updateNode(design.root, id, { text }) })}
          onRequired={() => patch({ required: !selected.required })}
          onLine={() => {
            const beside = lineChoice(design.root, selected.id) === 'beside', around = parentOf(design.root, selected.id)?.children ?? [];
            const above = around[around.findIndex(child => child.id === selected.id) - 1];
            if (beside && above && lockedIds.has(above.id)) { notify(`${above.name} is locked. Unlock it in Layers first.`, true); return; }
            const root = beside ? sideBySide(design.root, selected.id) : ownLine(design.root, selected.id);
            if (root !== design.root) commit({ ...design, root });
          }}
          design={designId} onLost={text => notify(`Not saved: "${text.slice(0, 120)}". The design changed while you were typing.`, true)}
          onDuplicate={duplicateSelected} onRemove={() => { const name = selected.name; deleteSelected(); notify(`Removed ${name}. ${MOD}Z brings it back.`); }}
          onMove={by => commit({ ...design, root: reorderNode(design.root, selected.id, by) })} onInsert={insertBeside}
          onDragStart={(event, id) => startDrag(event, { id })}
          onSettings={() => { setInspectorTab('properties'); setTimeout(() => document.querySelector<HTMLElement>('.basics-first :is(input, textarea)')?.focus(), 60); }} />
      </div>
    </main>}

    {/* The AI tab stays mounted (hidden) in Preview and the case type page: its prompt and a running answer are kept. */}
    {(inspectorOpen || (newLayout && aiVisits > 0)) && <aside className="inspector-panel" hidden={!inspectorOpen}>
      <div className="panel-resizer resizer-inspector" role="separator" aria-orientation="vertical" aria-label="Resize properties panel" aria-valuenow={panels.inspector} aria-valuemin={PANEL_LIMITS.inspector[0]} aria-valuemax={PANEL_LIMITS.inspector[1]} tabIndex={0} title="Drag to resize · Double-click to reset" onPointerDown={event => startPanelResize(event, 'inspector')} onKeyDown={event => panelKey(event, 'inspector')} onDoubleClick={() => setPanels(current => ({ ...current, inspector: PANEL_DEFAULTS.inspector }))} />
      {newLayout && <div className="side-tabs"><PanelTabs label="Right panel" value={rightTab} onChange={showRight} tabs={[['settings', 'Settings'], ['history', 'History'], ['ai', 'AI']]} controls={rightTab === 'settings' ? undefined : `right-body-${rightTab}`} />{!dockInspector && <button className="inspector-close" onClick={() => { setRightTab('settings'); selectOne(design.root.id); }} title="Close panel" aria-label="Close panel"><X size={16} /></button>}</div>}
      {newLayout && inspectorOpen && rightTab === 'history' && <div className="right-body" id="right-body-history" role="tabpanel" aria-label="History" tabIndex={-1}>{historyBody}</div>}
      {newLayout && aiVisits > 0 && <div className="right-body" id="right-body-ai" role="tabpanel" aria-label="AI" tabIndex={-1} hidden={rightTab !== 'ai'}>{aiBody()}</div>}
      {inspectorOpen && (!newLayout || rightTab === 'settings') && <>
      <div className="inspector-header">
        <span className="selected-type-icon" aria-hidden="true"><SelectedIcon size={14} strokeWidth={1.8} /></span>
        <div className="inspector-title"><h2>{selected.name || 'Untitled'}</h2><span>{catalogue.find(item => item.kind === selected.kind)?.label}{selected.id === design.root.id ? ' · Page root' : parentOf(design.root, selected.id) ? ` in ${parentOf(design.root, selected.id)!.name}` : ''}{(() => { const level = selected.id !== design.root.id && selection.length <= 1 ? levelIn(design, selected.id, { fieldsMode: designFieldsMode }) : undefined; return level ? <span className={`level-chip level-${level.level}`} title={level.note}><span className={`level-mark level-${level.level}`} aria-hidden="true" />{level.label}</span> : null; })()}</span></div>
        {selected.id !== design.root.id && <button className="inspector-close" aria-label="Close properties" title="Close properties (Esc)" onClick={() => selectOne(design.root.id)}><X size={15} /></button>}
      </div>
      {/* Structure: the component's actions, one row of icons under its name (was a section of its own). */}
      <div className="node-actions inspector-actions" role="toolbar" aria-label="Component actions"><button disabled={selectedIndex <= 0} onClick={() => commit({ ...design, root: reorderNode(design.root, selected.id, -1) })} title="Move up" aria-label="Move up"><ArrowUp size={15} /></button><button disabled={selectedIndex < 0 || selectedIndex === siblingCount - 1} onClick={() => commit({ ...design, root: reorderNode(design.root, selected.id, 1) })} title="Move down" aria-label="Move down"><ArrowDown size={15} /></button><button disabled={selected.id === design.root.id} onClick={duplicateSelected} title="Duplicate" aria-label="Duplicate"><Copy size={14} /></button><button className="danger" disabled={selected.id === design.root.id} onClick={deleteSelected} aria-label="Delete selected component" title="Delete selected component"><Trash2 size={15} /></button>
        <span className="structure-info"><Layers size={13} aria-hidden="true" />{isContainer(selected) ? `${selected.children.length} inside` : 'In ' + (parentOf(design.root, selected.id)?.name ?? 'Page')}</span>
        <button className="inspector-export" onClick={openDxExport} aria-label="Export" title="Export: package this part (or the whole page) as a Pega Field, Widget or Template"><Package size={15} /></button></div>
      {(() => { const own = issuesFor(issues, selected.id).filter(issue => issue.severity !== 'info'); 
        const chips = selected.id !== design.root.id ? inspectorChips(selected, pegaPane) : [];
        return <>{chips.length > 0 && <div className="inspector-chips" role="group" aria-label="At a glance">{chips.map(chip => <button key={chip.id} className={`inspector-chip chip-${chip.id} ${chip.state === 'none' ? 'is-default' : ''}`} title={chip.title} aria-label={`${chip.title}. Open ${({ properties: 'Basics', interaction: 'Rules', pega: 'Data' } as const)[chip.tab]}`} onClick={() => { setMoreSettings(true); setInspectorTab(chip.tab); }}>{chip.label}</button>)}</div>}
          {own.length > 0 && <ul className="inspector-problems" aria-label={`${own.length} to fix on this part`}>{own.map((issue, index) => <li key={`${issue.rule}-${index}`} className={`check-row check-${issue.severity}`}><span className="chip-dot" aria-hidden="true" /><button className="check-row-title" title={issue.message} onClick={() => { setMoreSettings(true); setInspectorTab('checks'); }}>{issue.title}</button>{issue.autofix && <button className="button secondary small" title={issue.autofix.label} onClick={() => fixIssues([issue])}>Fix</button>}</li>)}</ul>}
          {(() => {
            // The right-hand pane (UX round 2026-12-05): four folding sections; a folded one still shows its answer.
            const sections = ([['properties', 'Basics'], ['pega', 'Data'], ['interaction', 'Rules'], ['style', 'Look']] as const).filter(([value]) => value !== 'pega' || pegaPane);
            const active = sections.findIndex(([value]) => value === shownTab);
            const chipOf = (id: string) => inspectorChips(selected, pegaPane).find(chip => chip.id === id);
            const ownProperties = selected.custom ? (design.custom?.[selected.custom.id]?.settings ?? []).filter(setting => setting.type === 'property').map(setting => String(selected.custom!.values[setting.key] ?? setting.default)).filter(Boolean) : [];
            const summary: Record<string, string> = {
              properties: ((isContainer(selected) ? selected.name : selected.text || selected.name) || '').split('\n')[0].slice(0, 60),
              pega: chipOf('saves')?.title ?? (selected.source?.dataPage ? `Data page ${selected.source.dataPage}` : ownProperties.length ? `${ownProperties.length === 1 ? 'Property' : 'Properties'} ${ownProperties.join(', ')}` : 'Nothing from Pega'),
              interaction: [chipOf('shown')?.title, chipOf('required')?.state === 'set' ? chipOf('required')?.title : '', chipOf('readonly')?.title].filter(Boolean).join(' · '),
              style: [lookOf(selected) ? `Style: ${lookOf(selected)}` : '', selected.variant ? `Variant: ${selected.variant}` : selected.color || selected.background ? 'Own colours' : '', selected.interaction && (selected.interaction.hover || selected.interaction.enter || selected.interaction.tooltip) ? 'Motion' : ''].filter(Boolean).join(' · ') || "Pega's look",
            };
            return sections.map(([value, label], index) => <button key={value} type="button" className={`pane-section-head ${shownTab === value && !paneClosed ? 'open' : ''}`} style={{ order: index <= Math.max(active, 0) ? 1 : 3 }} aria-expanded={shownTab === value && !paneClosed} aria-controls="inspector-pane" onClick={() => { if (shownTab === value && !paneClosed) setPaneClosed(true); else setInspectorTab(value); }}>
              <span className="pane-section-title">{label}</span>{(shownTab !== value || paneClosed) && <span className="pane-section-answer">{summary[value]}</span>}<ChevronDown size={14} className="pane-section-caret" aria-hidden="true" /></button>);
          })()}</>; })()}
      <div className={`inspector-scroll pane-sections-body ${editorMode === 'simple' && !moreSettings && selected.id !== design.root.id && selection.length <= 1 ? 'fewer-settings' : ''}`} id="inspector-pane" role="region" hidden={paneClosed} aria-label={({ properties: 'Basics', pega: 'Data', interaction: 'Rules', style: 'Look', checks: 'Basics' } as const)[shownTab]} data-tab={shownTab === 'checks' ? 'properties' : shownTab}>
        {/* Data section: everything that only matters for Pega (the part's level, bindings, data page, Pega's own options). */}
        {/* The part's level and Pega-only settings: the "In Pega" section at the end of the Data section. */}
        {selection.length > 1 && <section className="property-section selection-section"><SectionHead>Selection<span className="section-tag">{selection.length} items</span></SectionHead>
          {freeParent ? <>
            <div className="arrange-grid" role="group" aria-label="Align selection">{([
              ['left', AlignHorizontalJustifyStart, 'Align left edges'], ['hcenter', AlignHorizontalJustifyCenter, 'Align horizontal centres'], ['right', AlignHorizontalJustifyEnd, 'Align right edges'],
              ['top', AlignVerticalJustifyStart, 'Align top edges'], ['vcenter', AlignVerticalJustifyCenter, 'Align vertical centres'], ['bottom', AlignVerticalJustifyEnd, 'Align bottom edges'],
            ] as const).map(([mode, Icon, label]) => <button key={mode} title={label} aria-label={label} onClick={() => arrange(mode)}><Icon size={16} /></button>)}
              <button title="Distribute horizontally (3+ items)" aria-label="Distribute horizontally" disabled={selection.length < 3} onClick={() => arrange('distribute-x')}><AlignHorizontalSpaceAround size={16} /></button>
              <button title="Distribute vertically (3+ items)" aria-label="Distribute vertically" disabled={selection.length < 3} onClick={() => arrange('distribute-y')}><AlignVerticalSpaceAround size={16} /></button>
            </div>
            <p className="field-help">Drag any selected item to move the group. Arrow keys nudge 1px, Shift+arrow 8px.</p>
          </> : <p className="field-help">Align and distribute work on items that share one free canvas. Other layouts arrange automatically.</p>}
          <div className="node-actions selection-actions">
            <button onClick={duplicateSelected} title={`Duplicate (${MOD}D)`}><Copy size={14} />Duplicate</button>
            <button onClick={() => copySelection()} title={`Copy (${MOD}C)`} aria-label="Copy selection"><Clipboard size={14} /></button>
            <button onClick={openDxExport} title="Export the selection as a Pega DX component" aria-label="Export selection as DX component"><Package size={14} /></button>
            <button className="danger" onClick={deleteSelected} title="Delete (Del)" aria-label="Delete selection"><Trash2 size={15} /></button>
          </div>
          <p className="field-help">Properties below edit <b>{selected.name}</b>, the primary selection.</p>
        </section>}
        {/* The page root: what this design is and where it is used. */}
        {selected.id === design.root.id && <section className="property-section this-design"><SectionHead>This design</SectionHead>
          <dl className="this-design-facts"><dt>Name</dt><dd>{design.name}</dd><dt>Used for</dt><dd>{usedForLabel(usedFor.usedFor)}</dd><dt>Where</dt><dd>{designPlaces.get(designId) ?? 'Not in a case type'}</dd></dl>
          <button type="button" className="button secondary small" onClick={openSettings}>Design settings…</button>
        </section>}
        {/* Basics opens with the part's first three settings (src/basics-first.ts); everything else follows. */}
        {selected.id !== design.root.id && selection.length <= 1 && <section className="property-section basics-first" aria-label="Most used">
          {firstThree(selected, toneKinds).map(item => {
            const id = `first-${item.id}`;
            if (item.id === 'saves') return <label key={id} className="field-label">Saves to<CatalogInput source="properties" spellCheck={false} groups={propertyGroups} value={selected.property} placeholder={propertyName({ ...selected, property: '' })} onChange={event => { const value = event.target.value.replace(/^\./, ''); if (!value || /^[A-Za-z_][\w.]{0,120}$/.test(value)) patch({ property: value, ...fromCatalog(selected, value) }); }} /><span className="field-help">The case property this field reads and writes. Empty: a property named from the label.</span>{catalog.properties.length > 0 && <span className={`field-help property-match${catalogMatch(catalog.properties, selected) ? ' is-match' : ''}`} data-testid="property-match">{propertyMatchText(catalog.properties, selected)}</span>}</label>;
            if (item.id === 'detail' && selected.kind === 'appnav') return <MenuItemsEditor key={id} value={selected.detail} onChange={detail => patch({ detail })} choices={menuChoices} />;
            if (item.id === 'level') return <label key={id} className="field-label">Level<select value={selected.level ?? ''} onChange={event => patch({ level: event.target.value as HeadingLevel })}>
              {!selected.level && <option value="" disabled>Not set</option>}
              {headingLevels.map(level => <option key={level} value={level}>{headingLevelLabel[level]}</option>)}</select></label>;
            if (item.id === 'required') return <label key={id} className="check-label"><input type="checkbox" checked={selected.required} onChange={event => patch({ required: event.target.checked })} />Required</label>;
            if (item.id === 'tone') return <div key={id} className="field-label">{item.label}<div className="tone-options">{tones.map(tone => <button key={tone} type="button" className={`tone-swatch swatch-${tone} ${selected.tone === tone ? 'chosen' : ''}`} aria-label={`${tone} tone`} aria-pressed={selected.tone === tone} onClick={() => patch({ tone })}>{selected.tone === tone && <Check size={15} />}</button>)}</div></div>;
            if (item.id === 'gap' || item.id === 'padding') return <label key={id} className="field-label">{item.label}<input type="number" min={0} max={96} value={selected[item.id]} onChange={event => patch({ [item.id]: Math.max(0, Math.min(96, Number(event.target.value) || 0)) })} /></label>;
            const key = item.id === 'name' ? 'name' : item.id === 'helper' ? 'helper' : item.id;
            const value = String(selected[key] ?? '');
            return <label key={id} className="field-label">{item.label}{item.multiline
              ? <textarea rows={3} value={value} maxLength={4000} onChange={event => patch({ [key]: event.target.value, ...(key === 'text' ? choicesFromLabel(catalog.properties, selected, event.target.value) : {}) })} />
              : <input value={value} maxLength={400} onChange={event => patch({ [key]: event.target.value, ...(key === 'text' ? choicesFromLabel(catalog.properties, selected, event.target.value) : {}) })} />}</label>;
          })}
        </section>}
        {/* Simple shows the three settings above; the rest waits behind one button. */}
        {editorMode === 'simple' && selected.id !== design.root.id && selection.length <= 1 && <button type="button" className="button ghost small more-settings" aria-expanded={moreSettings} onClick={() => setMoreSettings(open => !open)}>{moreSettings ? 'Fewer settings' : 'More settings'}<ChevronDown size={14} aria-hidden="true" style={{ transform: moreSettings ? 'rotate(180deg)' : undefined }} /></button>}
        <section className="property-section"><SectionHead>General</SectionHead>{!firstIds.has('name') && <label className="field-label">Name<input value={selected.name} maxLength={120} onChange={event => patch({ name: event.target.value })} /></label>}
          {selected.kind === 'conversation' && <>
            {!firstIds.has('text') && <label className="field-label">Opening message<textarea rows={2} value={selected.text} maxLength={400} onChange={event => patch({ text: event.target.value })} /></label>}
            {!firstIds.has('detail') && <label className="field-label">Assistant name<input value={selected.detail} maxLength={60} onChange={event => patch({ detail: event.target.value })} /></label>}
          </>}
          {!firstIds.has('text') && !isContainer(selected) && !['region', 'spacer', 'divider'].includes(selected.kind) && <label className="field-label">{textLabels[selected.kind] ?? 'Content'}<PlaceholderTextarea rows={selected.kind === 'text' ? 3 : 2} value={selected.text} onChange={text => patch({ text, ...choicesFromLabel(catalog.properties, selected, text) })} />{caseValueKinds.has(selected.kind) && <span className="field-help">Type {'{.'} to insert a case value, e.g. {'{.Customer.FirstName}'}. <HelpTip id="case-values" label="How case values in text work">Pega, Run in Pega and the exported app fill it in; an empty value shows as nothing. The canvas shows the placeholder.</HelpTip></span>}</label>}
          {selected.kind === 'image' && <div className="field-label">Image
            {selected.detail.startsWith('data:') ? <span className="field-help">Uploaded image ({Math.round(selected.detail.length * 0.75 / 1024)} KB, part of the design) <button type="button" className="button ghost small" onClick={() => patch({ detail: '' })}>Remove</button></span>
              : <input value={selected.detail} placeholder="https:// address" onChange={event => patch({ detail: event.target.value })} />}
            <label className="button secondary small image-upload">Upload image<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={async event => {
              const file = event.target.files?.[0]; event.target.value = '';
              if (!file) return;
              try {
                const { imageToDataUrl } = await import('./image-upload');
                const url = await imageToDataUrl(file);
                // Designs sync online up to 2 MB: refuse a picture that would not fit instead of losing the change.
                if (JSON.stringify(design).length - selected.detail.length + url.length > MAX_DESIGN_JSON) throw new Error('This design has no room for another uploaded picture (2 MB per design). Use an https address, or remove another picture.');
                if (patch({ detail: url })) notify(`Added ${file.name}: it is part of the design now (scaled to fit).`);
              }
              catch (error) { notify(error instanceof Error ? error.message : String(error), true); }
            }} /></label>
            <span className="field-help">An https address, or upload a picture (scaled down and kept in the design; it shows in every export and in Pega).</span>
          </div>}
          {!firstIds.has('detail') && selected.kind === 'appnav' && <MenuItemsEditor value={selected.detail} onChange={detail => patch({ detail })} choices={menuChoices} />}
          {!firstIds.has('detail') && detailLabels[selected.kind] && selected.kind !== 'image' && selected.kind !== 'appnav' && <label className="field-label">{detailLabels[selected.kind]![0]}{detailLabels[selected.kind]![1] ? <PlaceholderTextarea rows={4} value={selected.detail} onChange={detail => patch({ detail })} /> : <input value={selected.detail} onChange={event => patch({ detail: event.target.value })} />}{detailLabels[selected.kind]![1] && <span className="field-help">{detailLabels[selected.kind]![1]}</span>}</label>}
          {valueLabels[selected.kind] && !(selected.kind === 'stat' && selected.source) && (([title, min, max, unit]) => <label className="field-label">{title}: {selected.value}{unit}<input type="range" min={min} max={max} value={Math.min(max, Math.max(min, selected.value))} onChange={event => patch({ value: Number(event.target.value) })} /></label>)(valueLabels[selected.kind]!)}
          {selected.kind === 'table' && <div className="static-note"><Database size={13} />A static table from an older design: it shows only the rows you type. Switch to Table to show rows from a Pega data page or an editable page list of the case (keeps the title and rows as its sample). <button type="button" className="button secondary small" data-testid="table-to-datatable" onClick={() => {
            const swap = (node: StudioNode): StudioNode => node.id === selected.id ? { ...node, kind: 'datatable', options: defaultOptions('datatable') } : { ...node, children: node.children.map(swap) };
            if (commit({ ...design, root: swap(design.root) }, `kind:${selected.id}:datatable`)) notify('Switched to Table: choose a data page under Data source, or a page list under Case property (Data section).');
          }}>Switch to Table</button></div>}
        </section>
        {(fieldKinds.has(selected.kind) || selected.kind === 'gauge' || boundDynamicKinds.has(selected.kind) || boundDisplayKinds.has(selected.kind) || propertyPartKinds.has(selected.kind)) && !(firstIds.has('saves') && !propertyPartHelp[selected.kind] && !(optionSchema[selected.kind] ?? []).some(def => isPegaOption(def) && def.type === 'text')) && <section className="property-section pega-data" data-pane="pega"><SectionHead id="Pega data">Case data</SectionHead>
          {(fieldKinds.has(selected.kind) || selected.kind === 'gauge' || boundDynamicKinds.has(selected.kind) || boundDisplayKinds.has(selected.kind) || propertyPartKinds.has(selected.kind)) && !firstIds.has('saves') && <label className="field-label">Pega property<CatalogInput source="properties" spellCheck={false} groups={propertyGroups} value={selected.property} placeholder={propertyName({ ...selected, property: '' })} onChange={event => { const value = event.target.value.replace(/^\./, ''); if (!value || /^[A-Za-z_][\w.]{0,120}$/.test(value)) patch({ property: value, ...fromCatalog(selected, value) }); }} />{selected.kind === 'gauge' && <span className="field-help">Read-only numeric property for published Pega forms. Canvas and SDK export show the sample reading.</span>}{boundDisplayKinds.has(selected.kind) && <span className="field-help">{boundDisplayHelp[selected.kind] ?? "Optional: shows this case property's value in Pega and the exported app (the canvas keeps the sample)."}</span>}{catalog.properties.length > 0 && <span className={`field-help property-match${catalogMatch(catalog.properties, selected) ? ' is-match' : ''}`} data-testid="property-match">{propertyMatchText(catalog.properties, selected)}</span>}</label>}
          {propertyPartHelp[selected.kind] && <p className="field-help">{propertyPartHelp[selected.kind]}</p>}
          {(optionSchema[selected.kind] ?? []).some(def => isPegaOption(def) && def.type === 'text') && <div className="option-list">{(optionSchema[selected.kind] ?? []).filter(def => isPegaOption(def) && def.type === 'text').map(def => <TextOption key={def.key} def={def as Extract<typeof def, { type: 'text' }>} value={String(selected.options[def.key] ?? def.default ?? '')} onChange={value => patch({ options: { ...selected.options, [def.key]: value } })} />)}</div>}
        </section>}
        {/* Required, helper text and ⓘ apply in every export (Pega's field settings when published), so they sit in Properties. */}
        {fieldKinds.has(selected.kind) && <section className="property-section"><SectionHead id="Field settings">Field</SectionHead>
          {!firstIds.has('required') && fieldKinds.has(selected.kind) && <label className="check-label"><input type="checkbox" checked={selected.required} onChange={event => patch({ required: event.target.checked })} />Required field</label>}
          {!firstIds.has('helper') && fieldKinds.has(selected.kind) && <label className="field-label">Helper text<input value={selected.helper ?? ''} maxLength={400} placeholder="Shown under the field (Pega helper text)" onChange={event => patch({ helper: event.target.value || undefined })} /></label>}
          {fieldKinds.has(selected.kind) && <label className="field-label">More information (ⓘ)<textarea rows={2} value={selected.info ?? ''} maxLength={400} placeholder="Behind an ⓘ next to the field" onChange={event => patch({ info: event.target.value || undefined })} /></label>}
        </section>}
        {isBindable(selected.kind) && <div data-pane="pega"><DataSourcePanel key={selected.id} node={selected} testValues={testValues} setTestValue={setTestValue} testLookup={testLookup} live={liveOn && liveConnected ? liveData[selected.id] : undefined} onPatch={(change, note) => { patch(change); if (note) notify(note); }} openConnect={() => setModal('pega')} /></div>}
        {RECORD_KINDS.has(selected.kind) && selected.id !== design.root.id && selection.length <= 1 && <div data-pane="pega"><RecordSourcePanel key={selected.id} node={selected} testLookup={testLookup} onPatch={(change, note) => { patch(change); if (note) notify(note); }} openConnect={() => setModal('pega')} /></div>}
        {selected.kind === 'custom' && (() => {
          const pkg = selected.custom ? design.custom?.[selected.custom.id] : undefined;
          if (!pkg) return <section className="property-section"><SectionHead>Your component</SectionHead><p className="field-help">This component’s package is not in the design any more. Add it again from Your library.</p></section>;
          const values = selected.custom!.values;
          const setValue = (key: string, value: string | number | boolean | undefined) => { const next = { ...values }; if (value === undefined || value === '') delete next[key]; else next[key] = value; patch({ custom: { id: pkg.id, values: next } }); };
          const latest = listLibrary().find(entry => entry.id === pkg.id)?.approved;
          // As publishing decides it: one placed as a draft counts as approved once the library approves exactly this code.
          const approved = libraryApproved(pkg);
          // Pega properties sit in Data, like every other part's; the rest are Basics.
          const properties = pkg.settings.filter(setting => setting.type === 'property');
          return <><section className="property-section"><SectionHead>Settings<span className="section-tag">{pkg.name} · v{pkg.version}{approved ? '' : ' · draft'}</span></SectionHead>
            {pkg.settings.filter(setting => setting.type !== 'property').map(setting => {
              const current = values[setting.key];
              return setting.type === 'boolean' ? <label key={setting.key} className="check-label"><input type="checkbox" checked={(current ?? setting.default) === true} onChange={event => setValue(setting.key, event.target.checked)} />{setting.label}</label>
                : setting.type === 'colour' ? <label key={setting.key} className="field-label">{setting.label}<select value={String(current ?? setting.default)} onChange={event => setValue(setting.key, event.target.value)}>{['primary', 'primary-foreground', 'secondary', 'secondary-foreground', 'accent', 'accent-foreground', 'background', 'foreground', 'card', 'card-foreground', 'muted', 'muted-foreground', 'border', 'ring', 'success', 'warning', 'destructive'].map(token => <option key={token} value={token}>Theme: {token}</option>)}</select></label>
                : setting.type === 'select' ? <label key={setting.key} className="field-label">{setting.label}<select value={String(current ?? setting.default)} onChange={event => setValue(setting.key, event.target.value)}>{(setting.choices ?? []).map(choice => <option key={choice} value={choice}>{choice}</option>)}</select></label>
                : <label key={setting.key} className="field-label">{setting.label}<input type={setting.type === 'number' ? 'number' : 'text'} value={String(current ?? setting.default)} onChange={event => setValue(setting.key, setting.type === 'number' ? (event.target.value === '' ? undefined : Number(event.target.value)) : event.target.value)} /></label>;
            })}
            {latest && latest.version > pkg.version && <button className="secondary-button" onClick={() => commit({ ...design, custom: { ...(design.custom ?? {}), [pkg.id]: latest } })}>Update to approved version {latest.version}</button>}
            {!approved && <p className="field-help">A draft: it cannot be published to Pega until the owner approves it.</p>}
          </section>
          {properties.length > 0 && <div data-pane="pega"><section className="property-section"><SectionHead>{properties.length === 1 ? 'Pega property' : 'Pega properties'}</SectionHead>
            {properties.map((setting, index) => {
              const current = values[setting.key];
              return <label key={setting.key} className="field-label">{setting.label.replace(/\s*\((Pega )?property\)\s*$/i, '')} (Pega property)<CatalogInput source="properties" spellCheck={false} value={String(current ?? setting.default)} onChange={event => { const value = event.target.value.replace(/^\./, ''); if (!value || /^[A-Za-z_][\w.]{0,120}$/.test(value)) setValue(setting.key, value); }} /><span className="field-help">{pkg.kind === 'react' && index === 0 ? 'Shows the case’s value of this property and saves changes to it.' : 'Shows the case’s value of this property.'}</span></label>;
            })}
          </section></div>}</>;
        })()}
        {(() => {
          // Each setting in one place: Options (Properties), data links (Data section, with the property), Pega-only
          // settings and the part's level ("In Pega", end of the Data section), What clicking does (Behaviour).
          const all = (optionSchema[selected.kind] ?? []).filter(def => def.key !== 'target' && !(selected.source?.dataPage && ['selectable', 'pageSize'].includes(def.key)));
          const renderOption = (def: (typeof all)[number]) => {
            const current = selected.options[def.key] ?? def.default;
            const set = (value: OptionValue) => patch({ options: { ...selected.options, [def.key]: value } });
            if (def.type === 'boolean') return <label key={def.key} className="option-toggle"><span>{def.label}{def.help && <small>{def.help}</small>}</span><input type="checkbox" role="switch" checked={current === true} onChange={event => set(event.target.checked)} /></label>;
            if (def.type === 'select') return <label key={def.key} className="field-label">{def.label}<select value={String(current)} onChange={event => set(event.target.value)}>{def.choices.map(value => { const needs = requirementsOf({ kind: selected.kind, options: { ...selected.options, [def.key]: value } })[0]; return <option key={value} value={value}>{def.shown?.[value] ?? value}{needs ? ` (${requirementNote(needs)})` : ''}</option>; })}</select>{def.help ? <span className="field-help">{def.help}</span> : null}</label>;
            if (def.type === 'text') return <TextOption key={def.key} def={def} value={String(current ?? '')} onChange={set} />;
            return <label key={def.key} className="field-label">{def.label}: {String(current)}<input type="range" min={def.min} max={def.max} value={Number(current)} onChange={event => set(Number(event.target.value))} />{def.help && <span className="field-help">{def.help}</span>}</label>;
          };
          // A part's Style sits at the top of Look, marked as exported app only.
          const styleDef = all.find(def => def.key === 'look');
          const plain = all.filter(def => !isPegaOption(def) && def !== styleDef);
          const data = all.filter(def => isPegaOption(def) && def.type === 'text');
          const inPega = all.filter(def => isPegaOption(def) && def.type !== 'text' && !(selected.id === design.root.id && def.key.startsWith('pegaGroup')) && !(def.key === 'pegaGroupCollapsible' && !selected.options.pegaGroup));
          const info = selected.id !== design.root.id && selection.length <= 1 ? levelIn(design, selected.id, { fieldsMode: designFieldsMode }) : undefined;
          return <>
            {styleDef && <section className="property-section" data-pane="style"><SectionHead id="Style">Style<span className="scope-chip app-only" title="Drawn this way in the studio and the exported app. Pega draws Pega's look.">Exported app only</span></SectionHead><div className="option-list">{renderOption(styleDef)}</div></section>}
            {plain.length > 0 && <section className="property-section"><SectionHead id="Options">Options<span className="section-tag">{catalogue.find(item => item.kind === selected.kind)?.label}</span></SectionHead><div className="option-list">{plain.map(renderOption)}</div></section>}
            {data.length > 0 && !hasPropertySection(selected.kind) && <section className="property-section" data-pane="pega"><SectionHead id="Pega data">Case data</SectionHead><div className="option-list">{data.map(renderOption)}</div></section>}
            {(info || inPega.length > 0) && <section className="property-section in-pega" data-pane="pega"><SectionHead id="In Pega">In Pega</SectionHead>
              {info && <InspectorLevel info={info} patch={(() => { const config = loadConfig(); return reportedPatch(config.server, patchOf(config)); })()} />}
              {inPega.length > 0 && <div className="option-list">{inPega.map(renderOption)}</div>}
            </section>}
          </>;
        })()}
        {selected.id !== design.root.id && selected.kind !== 'spacer' && <section className="property-section" data-pane="style"><SectionHead>Colours<span className="section-tag">Custom</span></SectionHead>
          {(selected.kind === 'button' || selected.kind === 'badge') && <label className="field-label">Variant<select value={selected.variant} onChange={event => patch({ variant: event.target.value })}><option value="">From tone</option>{(selected.kind === 'button' ? buttonVariants : badgeVariantList).map(value => <option key={value} value={value}>{value}</option>)}</select></label>}
          {([['color', 'Text colour', themeFallback.color], ['background', 'Background', themeFallback.background], ['borderColor', 'Border', themeFallback.borderColor]] as const).map(([key, title, fallback]) => <ColorField key={key + selected.id} label={title} value={selected[key]} placeholder={fallback} onChange={value => patch({ [key]: value })} />)}
          {!['divider'].includes(selected.kind) && <GradientField value={selected.gradient} colors={themeColors} onChange={gradient => (selected.gradient ? patch({ gradient }) : applyGradient(gradient))} />}
          {contrast !== null && <div className={`contrast-check ${contrast < 4.5 ? 'contrast-low' : ''}`} role="status"><span className="contrast-sample" style={{ color: selected.color || themeFallback.color, background: selected.background || themeFallback.background, backgroundImage: gradientValue(selected.gradient) || undefined }}>Aa</span><span><strong>Contrast {contrast.toFixed(2)}:1</strong><small>{contrast < 4.5 ? 'Below WCAG AA for body text (4.5:1).' : 'Meets WCAG for body text.'}</small></span><b>{contrastGrade(contrast)}</b></div>}
          <p className="field-help">Empty colours follow the theme (shown faded). Overrides are exported to both the React SDK and blueprint.</p>
        </section>}
        {selected.id !== design.root.id && pictureKinds.has(selected.kind) && <BackgroundPicture key={selected.id} node={selected}
          text={(() => { const shown = textOnPicture(selected); return shown.length ? Math.min(...shown.map(item => contrastOnPicture(item.color || themeFallback.color, selected.backgroundShade ?? 0))) : null; })()}
          onUpload={file => void uploadBackground(selected.id, file)} onPicture={source => changePart(selected.id, node => withPicture(node, source), 'backgroundImage')}
          onShade={shade => patch({ backgroundShade: shade })} onRemove={() => changePart(selected.id, withoutPicture, 'backgroundImage')} />}
        {selected.id !== design.root.id && <ul className="rule-sentences" data-pane="interaction" aria-label="Rules in words">{inspectorChips(selected, pegaPane).filter(chip => chip.id !== 'saves').map(chip => <li key={chip.id} className={chip.state === 'none' ? 'is-default' : ''}>{chip.title}.</li>)}</ul>}
        {selected.id !== design.root.id && <div data-pane="interaction"><RulesEditor key={selected.id} value={selected.rules} field={fieldKinds.has(selected.kind)} numeric={isNumericInput(selected) || ['slider', 'rating', 'range'].includes(selected.kind)} fields={ruleFields} whenRules={whenRules} onChange={rules => patch({ rules })} /></div>}
        {selected.id !== design.root.id && (optionSchema[selected.kind] ?? []).some(def => def.key === 'target') && <div data-pane="interaction"><ClickTarget key={selected.id} value={String(selected.options.target ?? '')} inRecord={inRecordLayout(design.root, selected.id)} note={selected.kind === 'card' ? 'Only for a card with no fields or buttons inside.' : undefined} onChange={next => patch({ options: { ...selected.options, target: next } })} /></div>}
        {selected.id !== design.root.id && selection.length <= 1 && <div data-pane="interaction"><BehaviourSwitches key={selected.id} node={selected} onPatch={change => patch(change)} /></div>}
        <div data-pane="style">{selected.id !== design.root.id ? <InteractionEditor key={selected.id} value={selected.interaction} container={isContainer(selected)} onChange={interaction => patch({ interaction })} /> : null}</div>
        {isContainer(selected) && selected.kind !== 'free' && <section className="property-section" data-pane="style"><SectionHead>Layout<span className="section-tag">Responsive</span></SectionHead>
          {selected.kind === 'row' && <label className="field-label">Columns<div className="segmented-control">{[1, 2, 3, 4].map(count => <button key={count} className={selected.columns === count ? 'active' : ''} onClick={() => patch({ columns: count })}>{count}</button>)}</div></label>}
          <div className="field-row"><label className="field-label">Padding<div className="number-field"><input type="number" min={0} max={96} value={selected.padding} onChange={event => { if (event.target.value) patch({ padding: Math.min(96, Math.max(0, Math.round(Number(event.target.value)))) }); }} /><span>px</span></div></label>
            <label className="field-label">Gap between fields<div className="number-field"><input type="number" min={0} max={96} value={selected.gap} onChange={event => { if (event.target.value) patch({ gap: Math.min(96, Math.max(0, Math.round(Number(event.target.value)))) }); }} /><span>px</span></div></label></div>
          <p className="field-help">Columns stack automatically on narrow screens. On the canvas, drag <b>P</b> for padding and <b>G</b> for space between fields.</p>
        </section>}
        {selected.id !== design.root.id && parentOf(design.root, selected.id)?.kind === 'free' && <section className="property-section" data-pane="style"><SectionHead>Position &amp; size<span className="section-tag">Free canvas</span></SectionHead>
          <div className="field-row">
            {(['x', 'y'] as const).map(key => <label key={key} className="field-label">{key.toUpperCase()}<div className="number-field"><input type="number" min={0} value={selected[key]} onChange={event => patch({ [key]: Math.min(key === 'x' ? 4000 : 20000, Math.max(0, Math.round(Number(event.target.value) || 0))) })} /><span>px</span></div></label>)}
          </div>
          <div className="field-row">
            <label className="field-label">Width<div className="number-field"><input type="number" min={0} placeholder="Auto" value={selected.w || ''} onChange={event => patch({ w: event.target.value ? Math.min(4000, Math.max(40, Math.round(Number(event.target.value)))) : 0 })} /><span>px</span></div></label>
            <label className="field-label">Height<div className="number-field"><input type="number" min={0} placeholder="Auto" value={selected.height || ''} onChange={event => patch({ height: event.target.value ? Math.min(4000, Math.max(MIN_HEIGHT, Math.round(Number(event.target.value)))) : 0 })} /><span>px</span></div></label>
          </div>
          <p className="field-help">Drag the component on the canvas to move it; pull the blue handles to resize. Positions snap to 8px · hold <kbd>Alt</kbd> for free placement.</p>
        </section>}
        {selected.id !== design.root.id && parentOf(design.root, selected.id)?.kind !== 'free' && <section className="property-section" data-pane="style"><SectionHead>Size &amp; spacing<span className="section-tag">Freehand</span></SectionHead>
          <div className="field-row">
            <label className="field-label">Width<div className="number-field"><input type="number" min={0} max={100} placeholder="Auto" value={selected.width || ''} onChange={event => patch({ width: event.target.value ? Math.min(100, Math.max(MIN_WIDTH, Math.round(Number(event.target.value)))) : 0 })} /><span>%</span></div></label>
            <label className="field-label">Height<div className="number-field"><input type="number" min={0} max={1200} placeholder="Auto" value={selected.height || ''} onChange={event => patch({ height: event.target.value ? Math.min(1200, Math.max(MIN_HEIGHT, Math.round(Number(event.target.value)))) : 0 })} /><span>px</span></div></label>
          </div>
          <div className="field-row">
            <label className="field-label">Space above<div className="number-field"><input type="number" min={0} max={160} value={selected.marginTop} onChange={event => patch({ marginTop: Math.min(160, Math.max(0, Math.round(Number(event.target.value) || 0))) })} /><span>px</span></div></label>
            <label className="field-label">Space below<div className="number-field"><input type="number" min={0} max={160} value={selected.marginBottom} onChange={event => patch({ marginBottom: Math.min(160, Math.max(0, Math.round(Number(event.target.value) || 0))) })} /><span>px</span></div></label>
          </div>
          <label className="field-label">Alignment<div className="segmented-control">{(Object.keys(alignIcons) as Align[]).map(value => { const AlignIcon = alignIcons[value]; return <button key={value} title={value === 'stretch' ? 'Fill available space' : `Align ${value}`} aria-label={`Align ${value}`} aria-pressed={selected.align === value} className={selected.align === value ? 'active' : ''} onClick={() => patch({ align: value })}><AlignIcon size={16} /></button>; })}</div></label>
          <button className="reset-size" disabled={!selected.width && !selected.marginTop && !selected.marginBottom && selected.align === 'stretch' && selected.height === (selected.kind === 'spacer' ? 32 : 0)} onClick={() => patch({ width: 0, height: selected.kind === 'spacer' ? 32 : 0, marginTop: 0, marginBottom: 0, align: 'stretch' })}><RotateCcw size={14} />Reset to automatic</button>
          <p className="field-help">Drag the blue handles on the canvas. Sizes snap to a grid — hold <kbd>Alt</kbd> for free sizing. Double-click a handle to reset.</p>
        </section>}
        {toneKinds.has(selected.kind) && <section className="property-section" data-pane="style"><SectionHead>Tone</SectionHead><label className="field-label">Semantic tone<div className="tone-options">{tones.map(tone => <button key={tone} className={`tone-swatch swatch-${tone} ${selected.tone === tone ? 'chosen' : ''}`} aria-label={`${tone} tone`} aria-pressed={selected.tone === tone} onClick={() => patch({ tone })}>{selected.tone === tone && <Check size={15} />}</button>)}</div></label></section>}
        {librariesFor(selected.kind).length > 1 && <section className="property-section" data-pane="style"><SectionHead>Component library<span className="section-tag">{libraryInfo[libraryOf(design, selected)].short}</span></SectionHead>
          <label className="field-label"><span>Library<HelpTip id="render-with" label="What does this change?" width={300} height={280}>Mix libraries per component: {selected.kind} is available in {librariesFor(selected.kind).length} libraries. The canvas only approximates a library: text inputs, dropdowns, labels and the Button part take its shape and size; everything else keeps the default style. A small tag on the part names its library. Pega and Material UI draw with Pega's own SDK components in the live runner; the React app export uses each library's real components. Publish to Pega does not use this choice.</HelpTip></span><select value={selected.library} onChange={event => patch({ library: event.target.value as '' | Library })}>
            <option value="">Design default ({libraryInfo[design.library].label}{librariesFor(selected.kind).includes(design.library) ? '' : ' → shadcn/ui'})</option>
            {librariesFor(selected.kind).map(library => <option key={library} value={library}>{libraryInfo[library].label}</option>)}
          </select></label>
        </section>}
        {selected.kind === 'region' && <section className="property-section" data-pane="pega"><SectionHead>Pega content region</SectionHead><div className="region-info"><LayoutTemplate size={19} /><p>A named slot for Pega content. Engineers populate this region with fields, views, widgets, or insights after integration.</p></div><div className="region-types"><span>Fields</span><span>Views</span><span>Widgets</span><span>Insights</span></div><p className="field-help">This preview is not connected to a Pega environment.</p></section>}
      </div>
      </>}
    </aside>}

    {newLayout && <section className={`dock-panel ${dock ?? ''}`} id="dock-panel" hidden={!dock} tabIndex={-1} aria-label={DOCK_TABS.find(([id]) => id === dock)?.[1]} onKeyDown={dockKeys}>
      <div className="dock-head"><h2 ref={dockHeading} tabIndex={-1}>{DOCK_TABS.find(([id]) => id === dock)?.[1]}</h2>{dock === 'checks' && <span>{design.name}</span>}<button className="inspector-close" onClick={() => showDock(null)} title="Close (Esc)" aria-label="Close the dock"><X size={16} /></button></div>
      {dock === 'checks' && <div className="dock-body">{checksBody}</div>}
      {dock === 'activity' && <ActivityLog close={() => showDock(null)} notify={notify} docked />}
      {apiVisited && <div className="dock-body" hidden={dock !== 'api'}>{apiBody}</div>}
    </section>}
    <footer className="statusbar">
      {newLayout && <div className="dock-tabs" role="group" aria-label="Checks, activity and API" onKeyDown={dockKeys}>{DOCK_TABS.map(([id, label]) => {
        const Icon = { checks: ShieldCheck, activity: ScrollText, api: Terminal }[id];
        const count = id === 'checks' ? toFix : id === 'activity' ? unseenProblems : 0;
        const bad = id === 'checks' ? issueCounts.error > 0 : activity.some(entry => !entry.earlier && entry.status === 'error');
        const what = id === 'checks' ? `${label}: ${toFix ? `${toFix} to fix` : 'all pass'}` : id === 'activity' && count ? `${label}: ${count} new problem${count > 1 ? 's' : ''}` : label;
        return <button key={id} id={`dock-tab-${id}`} type="button" className={dock === id ? 'active' : ''} aria-expanded={dock === id} aria-controls="dock-panel" aria-label={what} title={what} onClick={() => showDock(dock === id ? null : id)}><Icon size={14} aria-hidden="true" /><span className="btn-label">{label}</span>{count > 0 && <span className={`dock-count ${bad ? 'bad' : ''}`} aria-hidden="true">{count > 99 ? '99+' : count}</span>}</button>;
      })}</div>}
      <div className="status-path">{view === 'case' ? <span>Case type</span> : preview ? <span>{previewEngine === 'constellation' ? 'Preview · Constellation' : 'Preview'}</span> : selection.length > 1 ? <span>{selection.length} selected</span> : selectionPath.map((entry, index) => <span key={entry.id} className="status-crumb">{index > 0 && <ChevronRight size={11} aria-hidden="true" />}<button onClick={() => selectOne(entry.id)} aria-current={index === selectionPath.length - 1 ? 'true' : undefined}>{entry.name || 'Untitled'}</button></span>)}</div>
      <div className="status-meta">{view !== 'case' && <><span>{nodes.length - 1} {nodes.length === 2 ? 'component' : 'components'}</span><span className="status-wide">{regions.length} {regions.length === 1 ? 'region' : 'regions'}</span><span className="mono">{deviceWidth} · {zoom}%</span></>}
        {!newLayout && <button className={`status-pega ${liveConnected ? 'on' : ''}`} onClick={() => setModal('pega')} title={liveConnected ? 'Connected to Pega. Open the Pega settings' : 'Not connected. Connect to Pega'}><span className="status-dot" aria-hidden="true" />{liveConnected ? `Pega ${loadConfig().pegaVersion} connected` : 'Connect to Pega'}</button>}</div>
    </footer>
    {/* Suggestions read from the connected Pega application (Connect to Pega), shared by every property / data page box. */}
    {paletteOpen && <CommandPalette commands={!workOpen ? buildCommands() : buildCommands().map(command => command.id === 'projects-home' || /^(ui-size-|toggle-chrome|toggle-presentation|editor-layout|docs$)/.test(command.id) ? command : { ...command, run: () => { setModal(null); command.run(); } })} close={() => setPaletteOpen(false)} />}
    <input ref={fileInput} hidden type="file" accept=".json,application/json,.zip,application/zip" aria-label="Import design file (JSON or studio ZIP)" onChange={event => { void importDesign(event.target.files?.[0]); event.target.value = ''; }} />
    {restoreOffer && <div className="toast restore-offer" role="alert"><HistoryIcon size={19} /><span>This browser has lost studio data. A backup from {new Date(restoreOffer.at).toLocaleString()} has {restoreOffer.designs} designs.</span>
      <button className="button primary small" onClick={async () => { try { await restoreBackup(restoreOffer.file); window.location.reload(); } catch (error) { notify(errorMessage(error), true); } }}>Restore it</button>
      <button aria-label="Dismiss" onClick={() => setRestoreOffer(null)}><X size={16} /></button></div>}
    {notice && <div className={`toast ${notice.error ? 'toast-error' : ''}`} role={notice.error ? 'alert' : 'status'}>{notice.error ? <CircleHelp size={19} /> : <CheckCircle2 size={19} />}<span>{notice.text}</span><button aria-label="Dismiss notification" onClick={() => setNotice(null)}><X size={16} /></button></div>}

    {modal === 'versions' && space && <Dialog title="Version history" subtitle={`Every change to "${design.name}" in ${space.personal ? 'your personal space' : space.name}, with who made it. Restore any version.`} close={() => setModal(null)}>
      {historyBody}
    </Dialog>}
    {modal === 'versions' && !space && <Dialog title="Version history" subtitle={`Commit named versions of "${design.name}" and restore any of them. Stored on this device.`} close={() => setModal(null)}>
      {historyBody}
    </Dialog>}

    {modal === 'export' && <Dialog title={exportTarget === 'flow' ? 'Export the app' : 'Export this screen'} subtitle={exportTarget === 'flow' ? `Download ${exportFlowName || 'the case type'} as a React app on Pega's DX API.` : 'Download this design as code. Pick what you want to do with it.'} close={() => setModal(null)} wide>
      {issueCounts.error + issueCounts.warning > 0 && <div className="checks-passable" role="note"><span className="chip-dot" aria-hidden="true" /><span>{issueCounts.error + issueCounts.warning} to fix in this design. You can carry on; the parts are marked on the canvas.</span><button className="button secondary small" onClick={() => { setModal(null); reviewChecks(); }}>Review</button></div>}
      {exportTarget !== 'flow' && <div className="export-choices" role="radiogroup" aria-label="What do you want?">
        {EXPORT_CHOICES.map(choice => <button key={choice.id} type="button" role="radio" aria-checked={exportTarget === choice.id} className={`export-choice${exportTarget === choice.id ? ' active' : ''}`} onClick={() => openExport(choice.id)}>
          <b>{choice.title}</b><span>{choice.about}</span><small>{choice.tech}</small>
        </button>)}
      </div>}
      {(exportTarget === 'app' || exportTarget === 'starter') && <div className="export-library">
        <label className="library-picker" title={libraryInfo[design.library].description}><span>Component library</span>
          <select aria-label="Component library" value={design.library} onChange={event => { const next = { ...design, library: event.target.value as Library }; if (commit(next)) openExport(exportTarget, next); }}>{(exportTarget === 'starter' ? (['shadcn', 'pega'] as Library[]) : libraries).map(library => <option key={library} value={library}>{libraryInfo[library].label}</option>)}</select><ChevronDown size={13} />
        </label>
        <p className="field-help">{exportTarget === 'starter' ? 'Default for every field. Components set to their own library (Look section) keep it.' : `${libraryInfo[design.library].description} Default for every component; components set to their own library (Look section) keep it, and kinds the library lacks use shadcn/ui.`}</p>
      </div>}
      {exportTarget !== 'flow' && <div className="export-handover" role="group" aria-label="Hand over without code">
        <span>Also</span>
        <button type="button" className="button secondary small" onClick={() => copyStory('markdown')} title="Copy a Jira / Azure DevOps user story for this screen: fields, rules, acceptance criteria and the Checks summary (Markdown)"><Copy size={14} />Copy as story</button>
        <button type="button" className="button secondary small" onClick={() => copyStory('text')} title="The same user story as plain text, for trackers that do not show Markdown">Plain text</button>
        <button type="button" className="button secondary small" onClick={() => downloadTokens('json')} title="Download this design's colours, radius, fonts, spacing and component sizes as W3C Design Tokens (JSON)"><Palette size={14} />Design tokens</button>
        <button type="button" className="button secondary small" onClick={() => downloadTokens('css')} title="The same design tokens as CSS custom properties">CSS</button>
      </div>}
      {exportTarget === 'flow' && <div className="export-warning export-note"><ShieldCheck size={19} /><div><strong>Case flow app: {Object.keys(exportFiles).filter(name => name.startsWith('src/screens/')).length} screens</strong><p>Runs a real case through the DX API: creates it, shows each assignment with the screen designed for its step, and submits with eTags until Pega has no assignment left. Without a Pega token it is a click-through prototype. See README.md and FLOW.json.</p></div></div>}
      {(exportTarget === 'starter' || exportTarget === 'sdk' || exportTarget === 'blueprint') && flatten(design.root).some(isRecordLayout) && <div className="export-warning"><Database size={19} /><div><strong>Record layouts do not load records here</strong><p>{exportTarget === 'blueprint' ? 'The handover shows each record layout once, as designed, with no data page behind it.' : "Pega's React SDK has no layout sourced by a data page: this export draws a record layout as designed, without loading its record."} Records load in a published Pega template, Run in Pega and the React app export.</p></div></div>}
      <details className="export-files pt-details"><summary>Look at the files ({Object.keys(exportFiles).length})</summary>
      <div className="export-workspace"><nav aria-label="Export files">{Object.keys(exportFiles).map(name => <button key={name} className={exportFile === name ? 'active' : ''} title={name} onClick={() => setExportFile(name)}><FileCode2 size={15} /><span>{name}</span></button>)}</nav><pre><code>{exportFiles[exportFile]}</code></pre></div>
      </details>
      <div className="modal-footer"><span>{Object.keys(exportFiles).length} files · {regions.length} named {regions.length === 1 ? 'region' : 'regions'}</span><button className="button primary" onClick={exportZip}><Download size={16} />Download .zip</button></div>
    </Dialog>}
    {modal === 'pega' && <Dialog title="Connect to Pega" subtitle="Sign in once; the studio then reads your case types and data, records flows and runs your designs in Pega." close={() => setModal(null)} wide>
      <PegaConnect values={layers.create} close={() => setModal(null)} onRun={() => { runInPega(); setModal(null); }} onInsert={card => {
        try { if (commit({ ...design, root: insertNode(design.root, design.root.id, card) })) { selectOne(card.id); notify(`Added ${card.name}.`); } }
        catch (error) { notify(errorMessage(error), true); }
      }} />
    </Dialog>}
    {modal === 'deploy' && <Dialog title="Publish to Pega" subtitle="Turn this design's look into a Constellation form template that Pega developers pick in App Studio." close={() => setModal(null)} wide>
      <Suspense fallback={<p className="field-help dialog-loading">Loading…</p>}><PublishTemplate startWith={swapFields ? 'pega' : undefined} design={design} designId={designId} usedFor={usedFor} colors={resolveTheme(design.theme)} openConnect={() => setModal('pega')} onRunInPega={() => { setModal(null); runInPega(); }} onClose={() => setModal(null)} issues={publishIssues} onReview={reviewChecks} onFixAll={() => fixIssues(publishIssues.filter(issue => issue.severity !== 'info'))} onDesign={editBlocked ? undefined : next => commit(next)} /></Suspense>
    </Dialog>}
    {modal === 'dx' && <Dialog title="Export as DX component" subtitle="Package the selection as a Pega-standard custom DX component: a Field, Widget or view Template with stories, tests and docs." close={() => setModal(null)} wide>
      <Suspense fallback={<p className="field-help dialog-loading">Loading…</p>}><DxExport design={design} designId={designId} usedFor={usedFor} colors={resolveTheme(design.theme)} ids={dxIds} notify={notify} openConnect={() => setModal('pega')} issues={dxIssues} onReview={reviewChecks} onFixAll={() => fixIssues(dxIssues.filter(issue => issue.severity !== 'info'))} /></Suspense>
    </Dialog>}
    {modal === 'api' && <Dialog title="DX API workbench" subtitle="Work real cases and data views over the Pega DX API v2, call any endpoint, and insert live data into your design." close={() => setModal(null)} fill>
      {apiBody}
    </Dialog>}
    {modal === 'custom' && <Dialog title={customEditing ? `Edit “${customEditing.name}”` : 'New component'} subtitle="Your own component: a template with settings. The studio checks it (safety, theme, accessibility); approve it to use it everywhere, including Pega." close={closeCustom} fill>
      <Suspense fallback={<p className="field-help dialog-loading">Loading…</p>}><CustomComponentDialog initial={customEditing} colors={resolveTheme(shownTheme)} generate={(prompt, current, kind) => import('./ai-client').then(module => module.generateComponent(prompt, current, kind))} review={(pkg, checks) => import('./ai-client').then(module => module.reviewComponent(pkg, checks))} plan={(prompt, options) => import('./ai-client').then(module => module.planComponent(prompt, options))} library={listLibrary().map(entry => entry.draft.name)} lint={pkg => import('./pega-lint').then(module => module.lintWithPega(pkg, resolveTheme(shownTheme), loadConfig(), currentSession()?.access_token))} notify={notify}
        onSaved={() => { setLibraryRevision(revision => revision + 1); closeCustom(); }} /></Suspense>
    </Dialog>}
    {modal === 'ai' && <Dialog title="Design with AI" subtitle="Describe a screen, or attach a screenshot or Figma frame, and Claude builds it with studio components." close={() => setModal(null)} wide>
      {aiBody()}
    </Dialog>}
    {modal === 'account' && <Dialog title={account ? 'Account and teams' : 'Sign in to the studio'} subtitle={account ? 'Your personal space is private; teams share their work with their members only.' : 'Your designs and teams, on any computer.'} close={() => setModal(null)} wide={!!account}>
      <Suspense fallback={<p className="field-help dialog-loading">Loading…</p>}><Account /></Suspense>
    </Dialog>}
    {touring && <Tour onStep={tourStep} onClose={() => { tourSeen(localStorage); setTouring(false); if (firstStart && !firstTourDone.current) { firstTourDone.current = true; openSample(); } }} />}
    {modal === 'home' && !newLayout && <Dialog title="Projects" subtitle="One project per Pega application on each server. Pick up where you left off, or start something new." close={() => setModal(null)} wide>
      <ProjectsHome designs={designs} designId={designId} templates={templates} live={liveProject()}
        onOpen={openFromHome}
        onNew={(template, project, name) => { setModal(null); leaveCase(); loadTemplate(template, project, name); }}
        onConnect={connection => { if (connection) loadSavedConnection(connection); setModal('pega'); }}
        onCaseType={({ flowId, caseType, step }) => openCase(step, flowId, caseType)}
        onPublish={() => { leaveCase(); setModal('deploy'); }} />
    </Dialog>}
    {modal === 'share' && <Dialog title="Share a clickable prototype" subtitle="People click through the screens without Pega or the studio, and can comment on a private link." close={() => setModal(null)}>
      {issueCounts.error + issueCounts.warning > 0 && <div className="checks-passable" role="note"><span className="chip-dot" aria-hidden="true" /><span>{issueCounts.error + issueCounts.warning} to fix in this design. You can carry on; the parts are marked on the canvas.</span><button className="button secondary small" onClick={() => { setModal(null); reviewChecks(); }}>Review</button></div>}
      <ShareDialog design={design} designId={designId} notify={notify} />
    </Dialog>}
    {modal === 'overview' && <Dialog title="Explain the Pega application" subtitle="What the application you are connected to holds, before you redesign it." close={() => setModal(null)}>
      <PegaOverview notify={notify} />
    </Dialog>}
    {activityOpen && !newLayout && <ActivityLog close={() => { setActivityOpen(false); setSeenProblems(problemCount); }} notify={notify} />}
    {modal === 'feedback' && <Dialog title={feedbackKind === 'bug' ? 'Report a problem' : 'Suggest an idea'} subtitle="Thank you for taking the time." close={() => setModal(null)}>
      <FeedbackDialog design={design} version={STUDIO_VERSION} initialKind={feedbackKind} notify={notify} close={() => setModal(null)}
        place={{ panel: panelOpen ? libraryTab : 'closed', inspectorTab, selection: selected.kind, components: nodes.length - 1, preview, device, kit: design.kit?.name ?? '', pegaConnected: liveConnected, pegaVersion: loadConfig().pegaVersion ?? '', space: space ? (space.personal ? 'personal' : 'team') : 'device', hosted: HOSTED }} />
    </Dialog>}
    {modal === 'help' && <Dialog title="How Formfetti works" subtitle="From a blank page to a real Pega case." close={() => setModal(null)} wide>
      <DocsHelper docsUrl={DOCS_URL} context={[selected.id !== design.root.id ? `Selected part: ${selected.kind} "${selected.name}"` : '', (() => { const problem = [...activity].reverse().find(entry => !entry.earlier && (entry.status === 'error' || entry.status === 'warning')); return problem ? `Latest problem in the activity log: ${problem.title}${problem.detail ? ` (${problem.detail.slice(0, 400)})` : ''}` : ''; })()].filter(Boolean).join('\n')} />
      <ol className="guide-steps">
        {[
          ['Design', 'Start from a template or a section, or drag parts onto the page. Checks at the bottom cover Pega’s guidelines and accessibility.'],
          ['Connect', 'Sign in to Pega 25.1 or newer. The studio then suggests real properties and data pages.'],
          ['Record', 'Case type → Record walks one real case and saves each screen with its fields.'],
          ['Redesign', 'Change a copy of each recorded screen. The recording stays as it was.'],
          ['Preview', 'Click through every screen here, or run a real case with Publish → Run in Pega.'],
          ['Publish', 'Send a screen to Pega as a form template, then let Set up put it on its step.'],
          ['Data', 'API at the bottom reads data pages and adds tables, lists and charts.'],
          ['Export app', 'A complete front end on Pega: sign-in, worklist, cases and your screens.'],
        ].map(([title, text]) => <li key={title}><b>{title}</b><p>{text}</p></li>)}
      </ol>
      <p className="field-help guide-note">Designs are saved in this browser. Formfetti is independent and not a Pega product.</p><div className="modal-footer"><button className="button secondary" onClick={() => setModal('pega')}><PlugZap size={15} />Connect to Pega</button><button className="button primary" onClick={() => setModal(null)}>Start designing</button></div>
    </Dialog>}
    {modal === 'rename' && <Dialog title="Design settings" subtitle="Name the design and say what it is for." close={() => setModal(null)}>
      <form onSubmit={event => { event.preventDefault(); const name = draftName.trim(); if (designs.some(entry => entry.id !== designId && entry.name.toLowerCase() === name.toLowerCase())) { notify(`A design called "${name}" already exists${space ? ` in ${space.name}` : ''}. Pick another name.`, true); return; } const resolved = draftUsedFor || usedForOf(withUsedFor(design, null), designId, loadFlows()).usedFor; const opened = withOpensIn(withUsedFor({ ...design, name }, draftUsedFor || null), resolved === 'step' ? draftOpensIn : 'page'); const { appPage: _page, ...noPage } = opened; const next: Design = resolved === 'page' && draftAppPage ? { ...noPage, appPage: draftAppPage } : noPage; if (next.name === design.name && next.usedFor === design.usedFor && next.opensIn === design.opensIn && next.appPage === design.appPage) { setModal(null); return; } if (commit(next)) { setModal(null); if (opensInOf(next) !== opensInOf(design)) setDevice(opensInOf(next) === 'modal' ? 'modal' : 'desktop'); } }}><div className="rename-body">
        <label className="field-label">Design name<input autoFocus required maxLength={120} value={draftName} onChange={event => setDraftName(event.target.value)} /></label>
        {(() => { const automatic = usedForOf(withUsedFor(design, null), designId, loadFlows()); return <><label className="field-label">Used for<select aria-describedby="used-for-help" value={draftUsedFor} onChange={event => setDraftUsedFor(event.target.value as UsedFor | '')}><option value="">Automatic ({usedForLabel(automatic.usedFor)})</option>{usedForValues.map(value => <option key={value} value={value}>{usedForLabel(value)}</option>)}</select></label><p id="used-for-help" className="field-help">{draftUsedFor ? 'Checks and publishing follow this choice.' : `Automatic: ${automatic.reason.charAt(0).toLowerCase()}${automatic.reason.slice(1)}.`} It decides which checks run and what Publish to Pega offers.</p>
          {(draftUsedFor || automatic.usedFor) === 'page' && !flatten(design.root).some(node => node.kind === 'appnav') && <><label className="field-label">Which page<select aria-describedby="app-page-help" value={draftAppPage} onChange={event => setDraftAppPage(event.target.value === 'home' ? 'home' : event.target.value === 'casePage' ? 'casePage' : '')}><option value="">Any page of the app</option><option value="home">Home page</option><option value="casePage">Case page</option></select></label><p id="app-page-help" className="field-help">Case type → App pages lists this design only for the page chosen here.</p></>}
          {(draftUsedFor || automatic.usedFor) === 'step' && <><label className="field-label">Opens in<select aria-describedby="opens-in-help" value={draftOpensIn} onChange={event => setDraftOpensIn(event.target.value === 'modal' ? 'modal' : 'page')}><option value="page">Page (a step of the case)</option><option value="modal">Modal (a case action)</option></select></label><p id="opens-in-help" className="field-help">{draftOpensIn === 'modal' ? `A case action such as Edit details, which Pega opens in a modal over the case. The canvas gets a Pega modal artboard (${PEGA_MODAL_WIDTH} px), Checks add the modal's limits and Set up in Pega asks for the case action instead of a step.` : 'A step of the case, shown in the work area.'}</p></>}</>; })()}
      </div><div className="modal-footer"><button className="button secondary" type="button" onClick={() => setModal(null)}>Cancel</button><button className="button primary" type="submit">Save</button></div></form>
    </Dialog>}
  </div>;
}

type ButtonVariant = typeof buttonVariants[number];
type BadgeVariant = typeof badgeVariantList[number];
