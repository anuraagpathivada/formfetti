/**
 * Comparing a Pega rule with an earlier read of it, and what a put-back may send: shared by the studio's guarded
 * Redesign runs (src/redesign-guard.ts, the redesign plan 3a) and the release harness
 * (a live-run harness kept with the private records), where each rule here was proven live (dates in the comments).
 */
/** Save stamps Pega rewrites on every save: never restored, never compared. */
export const SAVE_STAMPS = new Set(['pzChecksum', 'pxUpdateOperator', 'pxUpdateDateTime', 'pxSaveDateTime', 'pzIndexCount', 'pyValueChanged']);
/** Keys the read-back compare ignores: save stamps and identity (never editable, or Pega's own bookkeeping). */
export const COMPARE_EXCLUDED = new Set(['pzInsKey', 'pxObjClass', 'pzChecksum', 'pzIndexCount', 'pyValueChanged']);
export const SAVE_STAMP_PREFIXES = [/^pxUpdate/, /^pxSave/, /^pxCreate/];
/** The comparable fields of a read-back: the FULL rule minus only save stamps and identity fields. */
export function restoreFields(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([key]) => {
    if (COMPARE_EXCLUDED.has(key) || SAVE_STAMPS.has(key)) return false;
    if (SAVE_STAMP_PREFIXES.some(pattern => pattern.test(key))) return false;
    return true;
  }));
}
/** Kept for callers that just want to know what the compare ignores. */
export const ignoredFields = (key: string) => restoreFields({ [key]: '' })[key] === '';

/**
 * The known editable top-level keys a restore may send, derived from the product's own writes:
 *  - view: pxViewMetadata, pyContent* (pyContent), pxContextMetadata, pxDependencies, pyTemplateName, pyJsonConfig
 *    (src/pega-authoring.ts:242-244 templateViewUpdate; 399-419 viewConditionUpdate; 587 duplicateFieldsUpdate;
 *    1170 hiddenFieldsUpdate; 1490-1502 fieldDisplayUpdate; 1598-1608 sectionGroupsUpdate), pyInstructions,
 *    pyInstructionsOption, pyInstructionsType (src/pega-setup.ts:369-378 bannerViewUpdate);
 *  - flow action: pxFARefreshSettingsOfView (src/pega-setup.ts:1785; src/behaviour.ts:83 refreshSettingsUpdate),
 *    pyValidateActivity (src/pega-setup.ts:1583, 1631), pyAdditionalSubmitFieldsDataTransform (src/pega-setup.ts:1977),
 *    pyLocalActionActivity (src/pega-setup.ts:2039);
 *  - flow: pyModelProcess (src/pega-setup.ts:1896; src/pega-authoring.ts:1766 screenFlowUpdate);
 *  - validate rule / When references the product writes: pyLabel, pyDescription, pyValidationValues
 *    (src/pega-setup.ts:1605-1610; src/pega-authoring.ts:137-155 validateRule), and pyCondition* (When conditions;
 *    src/pega-authoring.ts:121-135 expressionCondition, 1372-1403 whenRuleContent).
 * pyColumnCount is listed for a view's column setting even though Set up reads it only (src/pega-authoring.ts:1689).
 */
export const EDITABLE_KEYS = new Set<string>([
  'pxViewMetadata', 'pyContent', 'pxContextMetadata', 'pxDependencies', 'pyTemplateName', 'pyColumnCount', 'pyJsonConfig',
  'pyInstructions', 'pyInstructionsOption', 'pyInstructionsType',
  'pxFARefreshSettingsOfView', 'pyAdditionalSubmitFieldsDataTransform', 'pyValidateActivity', 'pyLocalActionActivity',
  'pyModelProcess', 'pyLabel', 'pyDescription', 'pyValidationValues',
]);
/** Is `key` a known editable top-level key the product may write (pyContent* covers content list keys)? */
export function isEditableKey(_ruleType: string, key: string): boolean {
  return EDITABLE_KEYS.has(key) || key.startsWith('pyContent') || key.startsWith('pyCondition');
}
/** Stable JSON text (object keys sorted) for comparing a set of entries regardless of key order. */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value as Record<string, unknown>).sort().map(key => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
/** The Java compile fields Pega regenerates when it saves (compiles) a rule again (live 2026-12-17, validate rule
 *  StudioChecksEnterRecipeDetails: pyJavaClassName and pyJavaGenerateTime changed; the snapshot also carries
 *  pyJavaFUAVersion, pyJavaGenerateAPIVersion, pyJavaGenerateVersion and pyJavaStream). */
const JAVA_COMPILE_FIELDS = ['pyJavaClassName', 'pyJavaFUAVersion', 'pyJavaGenerateAPIVersion', 'pyJavaGenerateTime', 'pyJavaGenerateVersion', 'pyJavaStream'] as const;
const JAVA_CLASS_STAMP = /^(.+)_(Stream|Action)_\d{8}T\d{6}_\d{3}_GMT$/;
const JAVA_TIME_STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const JAVA_VERSION_STAMP = /^(\d{2})-(\d{2})(?:-(\d{2}))?$/;
/** An entry of pxNamedPageReferences with pzIndexes.NamedPageReference removed (the reference itself, not its order). */
function namedPageReferenceWithoutOrder(entry: unknown): { key: string; index: string } | undefined {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return undefined;
  const copy: Record<string, unknown> = { ...(entry as Record<string, unknown>) };
  let index: unknown;
  if (copy.pzIndexes && typeof copy.pzIndexes === 'object' && !Array.isArray(copy.pzIndexes)) {
    const indexes = { ...(copy.pzIndexes as Record<string, unknown>) };
    index = indexes.NamedPageReference;
    delete indexes.NamedPageReference;
    if (Object.keys(indexes).length) copy.pzIndexes = indexes;
    else delete copy.pzIndexes;
  }
  if (typeof index !== 'string' || !/^\d+$/.test(index)) return undefined;
  return { key: stableJson(copy), index };
}
/** True when both arrays hold the same named page references in the same or another pzIndexes order (consecutive numbers
 *  in each, from any start: a validate rule just created holds 15, 16 and its next save makes them 0, 1, live 26.1.2,
 *  2026-12-29); false when any reference or other field differs, or a number is missing or used twice. */
function sameNamedPageReferencesReordered(before: unknown, after: unknown): boolean {
  if (!Array.isArray(before) || !Array.isArray(after) || before.length === 0 || before.length !== after.length) return false;
  const parse = (list: unknown[]) => {
    const parsed = list.map(namedPageReferenceWithoutOrder);
    if (parsed.some(item => !item)) return undefined;
    const entries = parsed as { key: string; index: string }[];
    const indexes = entries.map(item => Number(item.index)).sort((a, b) => a - b);
    if (indexes.some((value, at) => value !== indexes[0] + at)) return undefined;
    return entries.map(item => item.key).sort();
  };
  const a = parse(before), b = parse(after);
  return !!a && !!b && JSON.stringify(a) === JSON.stringify(b);
}

/**
 * What Pega regenerates on every save of a rule, accepted in a restore compare only in its exact live form:
 * - pyJavaClassName `<same stem>_<Stream|Action>_<yyyymmdd>T<hhmmss>_<ms>_GMT`: the stem AND the kind (Stream/Action)
 *   are equal, the save stamp changes on every save (seen live 2026-12-15 on the rehearsal fixture flow action,
 *   live rehearsal 2026-12-15: create 20261215T203925_921 → after the restore 20261215T205053_189).
 *   Same for a validate rule's compiled class, `<same stem>_Action_<stamp>_GMT` (live 2026-12-17,
 *   live run 2026-12-17). Any other stem, kind or form still counts.
 * - the other Java compile fields (live 2026-12-17 validate rule: pyJavaGenerateTime changed; pyJavaFUAVersion,
 *   pyJavaGenerateAPIVersion, pyJavaGenerateVersion, pyJavaStream were in the snapshot; review 2026-12-17: only
 *   pyJavaGenerateTime's move was seen live): pyJavaGenerateTime is accepted in ISO timestamp shape; a known Java
 *   version field (pyJavaFUAVersion, pyJavaGenerateAPIVersion, pyJavaGenerateVersion) only in the SAME version shape
 *   (`dd-dd` stays `dd-dd`, `dd-dd-dd` stays `dd-dd-dd`, no trailing text); pyJavaStream is NOT accepted to change
 *   (it stayed '' on both sides live). Any other key (`pyJava*` outside the allow-list included) or value still counts.
 * - pxNamedPageReferences pzIndexes order (live 2026-12-17: pzIndexes.NamedPageReference 1/0 → 0/1): accepted only
 *   when the set of references is the same, every entry keeps its other fields and the indexes are a permutation of
 *   0..n-1. A changed, added or missing reference still counts.
 * - pySections[i].pyPromptClass: absent in the snapshot, filled by Pega with the rule's own class (pyClassName) on the
 *   first update. Any other value, or a value present in the snapshot, still counts.
 */
export function acceptPegaSaveRegeneration(expected: Record<string, unknown>, current: Record<string, unknown>, accepted: string[] = [], ruleType = ''): string[] {
  const was = JAVA_CLASS_STAMP.exec(String(expected.pyJavaClassName ?? ''));
  const now = JAVA_CLASS_STAMP.exec(String(current.pyJavaClassName ?? ''));
  if (was && now && was[1] === now[1] && was[2] === now[2] && expected.pyJavaClassName !== current.pyJavaClassName) {
    expected.pyJavaClassName = current.pyJavaClassName;
    accepted.push('pyJavaClassName save stamp');
  }
  for (const key of JAVA_COMPILE_FIELDS) {
    if (key === 'pyJavaClassName' || !(key in expected) || !(key in current)) continue;
    const before = expected[key], after = current[key];
    if (stableJson(before) === stableJson(after)) continue;
    const stringPair = typeof before === 'string' && typeof after === 'string';
    const beforeVersion = stringPair ? JAVA_VERSION_STAMP.exec(before as string) : null;
    const afterVersion = stringPair ? JAVA_VERSION_STAMP.exec(after as string) : null;
    const sameVersionShape = !!beforeVersion && !!afterVersion && Boolean(beforeVersion[3]) === Boolean(afterVersion[3]);
    const ok = key === 'pyJavaGenerateTime' ? stringPair && JAVA_TIME_STAMP.test(before as string) && JAVA_TIME_STAMP.test(after as string)
      : key === 'pyJavaStream' ? false
      : sameVersionShape;
    if (ok) {
      expected[key] = after;
      accepted.push(`${key} regenerated on save`);
    }
  }
  const refsBefore = expected.pxNamedPageReferences, refsAfter = current.pxNamedPageReferences;
  if (stableJson(refsBefore) !== stableJson(refsAfter) && sameNamedPageReferencesReordered(refsBefore, refsAfter)) {
    expected.pxNamedPageReferences = refsAfter;
    accepted.push('pxNamedPageReferences pzIndexes order regenerated (same references)');
  }
  const ownClass = String(current.pyClassName ?? expected.pyClassName ?? '');
  const before = expected.pySections, after = current.pySections;
  if (ownClass && Array.isArray(before) && Array.isArray(after) && before.length === after.length) {
    expected.pySections = before.map((section, index) => {
      const later = after[index] as Record<string, unknown> | undefined;
      if (!section || typeof section !== 'object' || !later || typeof later !== 'object') return section;
      const earlier = section as Record<string, unknown>;
      const filled = String(earlier.pyPromptClass ?? '') === '' && later.pyPromptClass === ownClass;
      if (filled) accepted.push(`pySections[${index}].pyPromptClass filled with ${ownClass}`);
      return filled ? { ...earlier, pyPromptClass: ownClass } : section;
    });
  }
  // Live 2026-12-19 (whole case type run, view UpdateCookingDetails with a custom field): every save restamps each guardrail
  // warning's pxWarningCreatedTime. Accepted ONLY when the lists have the same length, each warning is identical apart from
  // that key, and both values are ISO times; any other difference in a warning still counts.
  const warnBefore = expected.pxWarnings, warnAfter = current.pxWarnings;
  const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
  if (Array.isArray(warnBefore) && Array.isArray(warnAfter) && warnBefore.length === warnAfter.length && stableJson(warnBefore) !== stableJson(warnAfter)) {
    const without = (entry: unknown) => { const { pxWarningCreatedTime: _t, ...rest } = (entry ?? {}) as Record<string, unknown>; return stableJson(rest); };
    const restamped = warnBefore.every((entry, index) => {
      const a = (entry ?? {}) as Record<string, unknown>, b = (warnAfter[index] ?? {}) as Record<string, unknown>;
      return without(a) === without(b) && (a.pxWarningCreatedTime === b.pxWarningCreatedTime || (ISO_TIME.test(String(a.pxWarningCreatedTime ?? '')) && ISO_TIME.test(String(b.pxWarningCreatedTime ?? ''))));
    });
    if (restamped) { expected.pxWarnings = warnAfter; accepted.push('pxWarnings pxWarningCreatedTime restamped on save (warnings otherwise identical)'); }
  }
  // First save of a flow action through Pega's authoring tool (live 2026-12-15 stage 2 on UpdateRecipeDraft,
  // live run 2026-12-15): Set up wrote only four editable keys, yet Pega changed these itself.
  // Each is accepted ONLY in its exact live form, and only on a flow action; any other value, key or direction counts.
  // What Pega's first save of a rule made by its own authoring tool fills in (live 26.1.2, 2026-12-29: a flow action and
  // a screen flow; every rule App Studio made in that application holds these already). Only in exactly this form.
  const rows = (value: unknown) => Array.isArray(value) && value.every(item => !!item && typeof item === 'object') ? value as Record<string, unknown>[] : null;
  if (ruleType === 'Rule-Obj-Flow') {
    if (expected.pzReindex === 'false' && current.pzReindex === undefined) { delete expected.pzReindex; accepted.push('pzReindex "false" dropped on save'); }
    if (expected.pyRegenStartingFlows === '2' && current.pyRegenStartingFlows === '3') { expected.pyRegenStartingFlows = '3'; accepted.push('pyRegenStartingFlows 2 is 3 after the first save'); }
    const unindexed = (list: Record<string, unknown>[] | null) => list && stableJson(list.map(({ pzIndexOwnerKey: _owner, pzIndexes: _indexes, ...rest }) => rest));
    const was = unindexed(rows(expected.pyPrivilegeList)), now = unindexed(rows(current.pyPrivilegeList));
    if (was && was === now && stableJson(expected.pyPrivilegeList) !== stableJson(current.pyPrivilegeList)) { expected.pyPrivilegeList = current.pyPrivilegeList; accepted.push('pyPrivilegeList index entries written on save (same privileges)'); }
  }
  if (ruleType !== 'Rule-Obj-FlowAction') return accepted;
  const whensBefore = rows(expected.pyActionWhensList), whensAfter = rows(current.pyActionWhensList);
  if (whensBefore && whensAfter && whensBefore.length === whensAfter.length && stableJson(whensBefore) !== stableJson(whensAfter)
    && stableJson(whensBefore.map(row => 'pyWhenName' in row ? row : { ...row, pyWhenName: '' })) === stableJson(whensAfter)) {
    expected.pyActionWhensList = whensAfter;
    accepted.push('pyActionWhensList empty pyWhenName filled on save');
  }
  const customFields = expected.pyCustomFields;
  if (customFields && typeof customFields === 'object' && current.pyCustomFields === undefined) {
    const entries = Array.isArray(customFields) ? customFields : Object.values(customFields as Record<string, unknown>);
    const placeholder = entries.length > 0 && entries.every(entry => !!entry && typeof entry === 'object'
      && Object.entries(entry as Record<string, unknown>).every(([key, value]) => key === 'pxObjClass' || key === 'pxSubscript' || value === ''));
    if (placeholder) { delete expected.pyCustomFields; accepted.push('pyCustomFields empty placeholder dropped on save'); }
  }
  if (expected.pzHasModeLiteral === 'false' && current.pzHasModeLiteral === undefined) {
    delete expected.pzHasModeLiteral;
    accepted.push('pzHasModeLiteral "false" dropped on save');
  }
  const EPOCH = '1970-01-01T00:00:00.000Z';
  const EPOCH_KEYS = ['pxInstanceLockedCreateDateTime', 'pxInstanceLockedDateTime', 'pxOriginalCreateDateTime', 'pyCircumstanceDate', 'pyRuleStarts', 'pyRuleEnds'];
  const sectionsBefore = expected.pySections, sectionsAfter = current.pySections;
  if (Array.isArray(sectionsBefore) && Array.isArray(sectionsAfter) && sectionsBefore.length === sectionsAfter.length) {
    expected.pySections = sectionsBefore.map((section, i) => {
      const later = sectionsAfter[i] as Record<string, unknown> | undefined;
      const earlier = section as Record<string, unknown> | undefined;
      if (!earlier || typeof earlier !== 'object' || !later || typeof later !== 'object') return section;
      const bodyBefore = earlier.pySectionBody, bodyAfter = later.pySectionBody;
      if (!Array.isArray(bodyBefore) || !Array.isArray(bodyAfter) || bodyBefore.length !== bodyAfter.length) return section;
      let changed = false;
      const body = bodyBefore.map((item, j) => {
        const was = (item as Record<string, unknown> | undefined)?.pyIncludedRuleXML as Record<string, unknown> | undefined;
        const now = (bodyAfter[j] as Record<string, unknown> | undefined)?.pyIncludedRuleXML as Record<string, unknown> | undefined;
        if (!was || typeof was !== 'object' || !now || typeof now !== 'object') return item;
        const dropped = EPOCH_KEYS.filter(key => was[key] === EPOCH && !(key in now));
        if (!dropped.length) return item;
        changed = true;
        accepted.push(`pySections[${i}].pySectionBody[${j}].pyIncludedRuleXML null dates dropped on save: ${dropped.join(', ')}`);
        const copy = { ...was };
        for (const key of dropped) delete copy[key];
        return { ...(item as Record<string, unknown>), pyIncludedRuleXML: copy };
      });
      return changed ? { ...earlier, pySectionBody: body } : section;
    });
  }
  const TEMPLATE: Record<string, string> = {
    pyDesignTemplateIcon: 'webwb/pzDesignTemplate1Column.svg', pyDesignTemplateInsName: '@BASECLASS!PZDESIGNTEMPLATE1COLUMN',
    pyDesignTemplateLabel: '1 Column', pyDesignTemplateName: 'pzDesignTemplate1Column',
  };
  const templateKeys = Object.keys(TEMPLATE);
  if (templateKeys.every(key => expected[key] === undefined) && templateKeys.every(key => current[key] === TEMPLATE[key])) {
    for (const key of templateKeys) expected[key] = TEMPLATE[key];
    accepted.push('pyDesignTemplate* default "1 Column" filled on save');
  }
  return accepted;
}

