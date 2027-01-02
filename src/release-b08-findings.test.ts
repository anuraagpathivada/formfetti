// B08 round 3 (offline, 2026-12-17): two product findings confirmed from the code by the review
//
// Finding 1 — PW-PUBLISH-020 / PW-PUBLISH-035: the confirm tick was dropped when the release check renamed the key.
//   The release check on step 3 (PublishTemplate.tsx:122-140) renames options.name to <name>V<n>, so runConfirmKey must
//   ignore the studio's release suffix: a tick given for the same risks still counts, a genuinely new risk asks again.
//
// Finding 2 — the mode-switch note vanished after the release bump and its text was untrue for a new release.
//   The record sits under the earlier key (…V1) after the bump; PublishTemplate reads it there so the note stays (on
//   step 2 and step 3), and modeSwitchNote says a new release (…V2) leaves the earlier component and its views alone.
//   A true same-key overwrite keeps the old warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOOK_SWITCHED_NOTE, lookSwitchNote, modeSwitchNote, publishPlan, publishSheet, runConfirmKey } from './publish-kinds.ts';
import type { PublishPlan, PublishRecord } from './publish-kinds.ts';
import { releasedName } from './case-redesign.ts';

const cleanPlan: PublishPlan = { conflicts: [], changes: null, needsConfirm: false, firstCompare: false };
const riskyPlan: PublishPlan = {
  conflicts: [{ kind: 'other-design', message: 'Studio_Forms_X was last published from the design "Old"; publishing replaces it in Pega' }],
  changes: null, needsConfirm: true, firstCompare: false,
};
const record = (extra: Partial<PublishRecord> = {}): PublishRecord => ({
  designId: 'b08-design', kind: 'form', designName: 'Rel1218Pw020', whole: true, selection: [], bindings: [], at: 1, ...extra,
});
const target = (key: string, designId = 'b08-design') => ({ key, designId, kind: 'form' as const, selection: ['root'], whole: true, bindings: [], designNames: {} });

test('B08 finding 1: a release rename keeps the Used-for confirm tick (PW-020/035)', () => {
  // The same run before and after the step-3 release bump: only the component key changes (Studio_Forms_X → …XV2).
  const key = 'Studio_Forms_Rel1218Pw020';
  const releasedKey = `${key}V2`;
  const records = { [key]: record() };
  const before = publishSheet({ key, records, plan: cleanPlan, extra: 'used-for:field' }).token;
  const after = publishSheet({ key: releasedKey, records, releaseFrom: key, releasedTo: releasedKey, plan: cleanPlan, extra: 'used-for:field' }).token;
  assert.equal(after, before, 'the confirm tick for a Used-for mismatch must survive the release bump');
  assert.notEqual(after, '', 'the mismatch still needs its tick on step 3');
});

test('B08 finding 1: a new risk after the bump still needs a new tick', () => {
  const key = 'Studio_Forms_Rel1218Pw020';
  const releasedKey = `${key}V2`;
  const records = { [key]: record() };
  const ticked = publishSheet({ key, records, plan: cleanPlan, extra: 'used-for:field' }).token;
  const withRisk = { ...records, [releasedKey]: record({ designId: 'other-design' }) };
  const newRisk = publishSheet({ key: releasedKey, records: withRisk, releaseFrom: key, releasedTo: releasedKey, plan: riskyPlan, extra: 'used-for:field' }).token;
  assert.notEqual(newRisk, ticked, 'a new conflict must not reuse the tick given before the bump');
  const beforeWithoutExtra = publishSheet({ key, records, plan: cleanPlan }).token;
  const afterWithRiskOnly = publishSheet({ key: releasedKey, records: withRisk, releaseFrom: key, releasedTo: releasedKey, plan: riskyPlan }).token;
  assert.equal(beforeWithoutExtra, '');
  assert.notEqual(afterWithRiskOnly, '', 'a conflict after the bump still asks for its tick');
});

test('B08 r5 finding 1: the confirm token uses raw keys, so separate components never share one', () => {
  const risky = (key: string) => ({ key, plan: riskyPlan, target: 'form' as const });
  const form = runConfirmKey([risky('Studio_Forms_Form')]);
  const sibling = runConfirmKey([risky('Studio_Forms_FormV2')]);
  assert.notEqual(sibling, form, 'a V2 sibling published from another design must not reuse the token');
  assert.match(form, /Studio_Forms_Form\|other-design/);
  assert.match(sibling, /Studio_Forms_FormV2\|other-design/);
  const v4 = runConfirmKey([risky('Studio_Forms_IPV4')]);
  const v6 = runConfirmKey([risky('Studio_Forms_IPV6')]);
  assert.notEqual(v4, v6, 'IPV4 and IPV6 are different components');
  assert.match(v4, /Studio_Forms_IPV4/);
  assert.match(v6, /Studio_Forms_IPV6/);
});

test('B08 r5 sheet: which record, which wording and which token around the release bump', () => {
  const key = 'Studio_Forms_StudioRel1218Sheet';
  const releasedKey = 'Studio_Forms_StudioRel1218SheetV2';
  const earlier = record({ designId: 'other-design' });
  const records = { [key]: earlier };
  const plan = publishPlan(earlier, target(key));
  const before = publishSheet({ key, records, plan, mode: 'pega', look: 'theme', extra: 'used-for:field' });
  assert.equal(before.record, earlier);
  assert.equal(before.priorRecord, earlier);
  assert.deepEqual(before.release, { key, replaces: key });
  assert.match(before.modeNote, /views that use it lose those field settings/);
  assert.equal(before.lookNote, LOOK_SWITCHED_NOTE);
  assert.equal(before.tokenKey, key);
  assert.equal(before.token, `Studio_Forms_StudioRel1218Sheet|other-design;used-for:field;run:form:Studio_Forms_StudioRel1218Sheet`);
  assert.equal(before.releaseNote, '');

  // After the studio's bump: the new key has no record yet; notes read the earlier one. The earlier record's conflict
  // no longer applies to the new release, so it is dropped from the token; the Used-for tick keeps its earlier key.
  const after = publishSheet({
    key: releasedKey, records, releaseFrom: key, releasedTo: releasedKey,
    plan: publishPlan(undefined, target(releasedKey)), mode: 'pega', look: 'theme', extra: 'used-for:field', releaseNote: 'bumped',
  });
  assert.equal(after.record, undefined);
  assert.equal(after.priorRecord, earlier);
  assert.equal(after.pendingRelease, true);
  assert.deepEqual(after.release, { key: releasedKey, replaces: key });
  assert.match(after.modeNote, /This publishes a new release \(Studio_Forms_StudioRel1218SheetV2\)/);
  assert.match(after.modeNote, /Views that use Studio_Forms_StudioRel1218Sheet keep using Studio_Forms_StudioRel1218Sheet/);
  assert.doesNotMatch(after.modeNote, /lose those field settings/);
  assert.match(after.lookNote, /The earlier release \(Studio_Forms_StudioRel1218Sheet\) was published with the design's own colours\. This new release \(Studio_Forms_StudioRel1218SheetV2\) follows the app's Pega theme/);
  assert.doesNotMatch(after.lookNote, /^This component was published/);
  assert.equal(after.tokenKey, key);
  assert.equal(after.token, 'used-for:field;run:form:Studio_Forms_StudioRel1218Sheet');
  assert.doesNotMatch(after.token, /other-design/, 'the earlier release conflict does not apply to the new release');
  assert.notEqual(after.token, before.token, 'the earlier conflict is dropped from the token after the bump');
  assert.equal(after.tokenPlan.conflicts.length, 0);
  assert.equal(after.releaseNote, 'bumped');

  // After publishing …V2 its own record exists: the new-release wording is gone and the token is the new key's own.
  const published = record({ fieldsMode: 'pega', look: 'theme' });
  const withPublished = { ...records, [releasedKey]: published };
  const afterPublish = publishSheet({
    key: releasedKey, records: withPublished, releaseFrom: key, releasedTo: releasedKey,
    plan: publishPlan(published, target(releasedKey)), mode: 'pega', look: 'theme', extra: 'used-for:field', releaseNote: 'bumped',
  });
  assert.equal(afterPublish.record, published);
  assert.equal(afterPublish.priorRecord, published);
  assert.deepEqual(afterPublish.release, { key: releasedKey, replaces: releasedKey });
  assert.equal(afterPublish.modeNote, '');
  assert.equal(afterPublish.lookNote, '');
  assert.equal(afterPublish.tokenKey, releasedKey);
  assert.equal(afterPublish.token, `used-for:field;run:form:${releasedKey}`);
  assert.equal(afterPublish.releaseNote, '');
});

test('B08 r5 item 5: after the bump a manual rename ignores the earlier release; typing the bumped key back restores it', () => {
  const key = 'Studio_Forms_StudioRel1218Rename';
  const releasedKey = 'Studio_Forms_StudioRel1218RenameV2';
  const earlier = record({ designId: 'other-design' });
  const records = { [key]: earlier };
  const sameKeyPlan = publishPlan(earlier, target(key));
  const bumped = publishSheet({
    key: releasedKey, records, releaseFrom: key, releasedTo: releasedKey,
    plan: publishPlan(undefined, target(releasedKey)), mode: 'pega', look: 'theme', extra: 'used-for:field', releaseNote: 'bumped',
  });
  assert.equal(bumped.tokenKey, key);
  assert.equal(bumped.token, `used-for:field;run:form:${key}`);
  const renamedKey = 'Studio_Forms_StudioRel1218Other';
  const renamed = publishSheet({
    key: renamedKey, records, releaseFrom: key, releasedTo: releasedKey,
    plan: publishPlan(undefined, target(renamedKey)), mode: 'pega', look: 'theme', extra: 'used-for:field', releaseNote: 'bumped',
  });
  assert.equal(renamed.priorRecord, undefined);
  assert.equal(renamed.modeNote, '');
  assert.equal(renamed.lookNote, '');
  assert.equal(renamed.releaseNote, '');
  assert.equal(renamed.tokenKey, renamedKey);
  assert.equal(renamed.token, `used-for:field;run:form:${renamedKey}`);

  // Typing the bumped key back shows the bumped release's notes and token again.
  const back = publishSheet({
    key: releasedKey, records, releaseFrom: key, releasedTo: releasedKey,
    plan: publishPlan(undefined, target(releasedKey)), mode: 'pega', look: 'theme', extra: 'used-for:field', releaseNote: 'bumped',
  });
  assert.equal(back.token, bumped.token);
  assert.match(back.modeNote, /This publishes a new release/);
  assert.equal(back.releaseNote, 'bumped');

  // Renaming back to the pre-bump key gives the real same-key overwrite warning, with no release note.
  const backToEarlier = publishSheet({
    key, records, releaseFrom: key, releasedTo: releasedKey,
    plan: sameKeyPlan, mode: 'pega', look: 'theme', extra: 'used-for:field', releaseNote: 'bumped',
  });
  assert.equal(backToEarlier.priorRecord, earlier);
  assert.match(backToEarlier.modeNote, /views that use it lose those field settings/);
  assert.equal(backToEarlier.releaseNote, '');
  assert.match(backToEarlier.token, /other-design/, 'the same-key overwrite conflict still applies when the earlier key is chosen');
  assert.notEqual(backToEarlier.token, bumped.token);
});

test('B08 r5 item 7: the look-switch note names the earlier release and the new one', () => {
  const earlier = record();
  const release = { key: 'Studio_Forms_XV2', replaces: 'Studio_Forms_X' };
  const switched = lookSwitchNote(earlier, 'theme', release);
  assert.match(switched, /The earlier release \(Studio_Forms_X\) was published with the design's own colours\. This new release \(Studio_Forms_XV2\) follows the app's Pega theme/);
  assert.doesNotMatch(switched, /^This component was published/);
  const explicit = lookSwitchNote(record({ keepOwnColours: true }), 'theme', release);
  assert.match(explicit, /The earlier release \(Studio_Forms_X\) was published with the design's own colours\. This new release \(Studio_Forms_XV2\) will take/);
  const toDesign = lookSwitchNote(record({ look: 'theme' }), 'design', release);
  assert.match(toDesign, /The earlier release \(Studio_Forms_X\) was published following the app's theme\. This new release \(Studio_Forms_XV2\) will carry the design's own colours/);
  // Same-key publishes keep the old wording.
  assert.equal(lookSwitchNote(earlier, 'theme', { key: 'Studio_Forms_X', replaces: 'Studio_Forms_X' }), LOOK_SWITCHED_NOTE);
  assert.equal(lookSwitchNote(earlier, 'theme'), LOOK_SWITCHED_NOTE);
});

test('B08 r6: a conflict is dropped after the bump while the Used-for mismatch still asks for its tick', () => {
  const key = 'Studio_Forms_DupSheet';
  const releasedKey = 'Studio_Forms_DupSheetV2';
  const earlier = record({ designId: 'other-design' });
  const records = { [key]: earlier };
  const sameKeyPlan = publishPlan(earlier, target(key));
  const before = publishSheet({ key, records, plan: sameKeyPlan, extra: 'used-for:field' });
  const after = publishSheet({
    key: releasedKey, records, releaseFrom: key, releasedTo: releasedKey,
    plan: publishPlan(undefined, target(releasedKey)), extra: 'used-for:field',
  });
  assert.match(before.token, /other-design/);
  assert.match(before.token, /used-for:field/);
  assert.doesNotMatch(after.token, /other-design/, 'a new release replaces nothing, so the earlier conflict asks for no tick');
  assert.equal(after.token, `used-for:field;run:form:${key}`, 'the Used for mismatch keeps its tick keyed to the earlier release');
  assert.notEqual(after.token, before.token);
});

test('B08 r5 sheet: a V2 sibling, a V-numbered name and a long name never share the earlier token', () => {
  const records = {
    Studio_Forms_Form: record({ designId: 'design-a' }),
    Studio_Forms_FormV2: record({ designId: 'design-b' }),
    Studio_Forms_IPV4: record({ designId: 'design-c' }),
    Studio_Forms_IPV6: record({ designId: 'design-d' }),
  };
  const sheetOf = (key: string) => publishSheet({ key, records, plan: publishPlan(records[key as keyof typeof records], target(key, 'my-design')) });
  const form = sheetOf('Studio_Forms_Form');
  const sibling = sheetOf('Studio_Forms_FormV2');
  assert.equal(sibling.priorRecord, records.Studio_Forms_FormV2);
  assert.deepEqual(sibling.release, { key: 'Studio_Forms_FormV2', replaces: 'Studio_Forms_FormV2' });
  assert.match(form.token, /Studio_Forms_Form\|other-design/);
  assert.match(sibling.token, /Studio_Forms_FormV2\|other-design/);
  assert.notEqual(sibling.token, form.token);
  const v4 = sheetOf('Studio_Forms_IPV4');
  const v6 = sheetOf('Studio_Forms_IPV6');
  assert.notEqual(v4.token, v6.token, 'IPV4 and IPV6 are different components');
  assert.match(v4.token, /Studio_Forms_IPV4/);
  assert.match(v6.token, /Studio_Forms_IPV6/);
  // A 60-character name is cut by releasedName to fit V2: the explicit keys still map the token back.
  const name = 'A'.repeat(60);
  const from = `Studio_Forms_${name}`;
  const to = `Studio_Forms_${releasedName(name, 2)}`;
  assert.ok(to.endsWith('V2'));
  assert.notEqual(to.slice(0, -2), from, 'the cut name is not the earlier key without V2');
  const earlier = record({ designId: 'other-design' });
  const longRecords = { [from]: earlier };
  const sameKeyPlan = publishPlan(earlier, target(from));
  const before = publishSheet({ key: from, records: longRecords, plan: sameKeyPlan, extra: 'used-for:field' });
  const after = publishSheet({ key: to, records: longRecords, releaseFrom: from, releasedTo: to, plan: publishPlan(undefined, target(to)), extra: 'used-for:field' });
  assert.match(before.token, /other-design/);
  assert.equal(after.token, `used-for:field;run:form:${from}`, 'the Used for tick survives even when releasedName truncates the name');
  assert.doesNotMatch(after.token, /other-design/);
});

test('B08 finding 2a: the mode-switch note is still shown after the release rename', () => {
  // The record lives under the earlier key (…Pw019); after the bump the dialog publishes …Pw019V2.
  const earlier = record();
  const before = modeSwitchNote(earlier, 'pega', { key: 'Studio_Forms_Rel1218Pw019', replaces: 'Studio_Forms_Rel1218Pw019' });
  assert.ok(before, 'sanity: the note shows before the bump');
  const after = modeSwitchNote(earlier, 'pega', { key: 'Studio_Forms_Rel1218Pw019V2', replaces: 'Studio_Forms_Rel1218Pw019' });
  assert.notEqual(after, '', 'the mode-switch note must not vanish when the release bump renames the key');
  assert.match(after, /Studio_Forms_Rel1218Pw019V2/, 'the note names the new release');
  assert.match(after, /Studio_Forms_Rel1218Pw019\b/, 'and the earlier release that keeps being used');
  assert.doesNotMatch(after, /views that use it lose those field settings/);
});

test('B08 r5 item 6: without release info the overwrite warning stays; a new release does not claim views lose their settings', () => {
  // The release argument is required: no caller can lose the same-key warning by leaving it out.
  assert.match(modeSwitchNote(record(), 'pega', undefined), /views that use it lose those field settings/);
  const note = modeSwitchNote(record(), 'pega', { key: 'Studio_Forms_Rel1218Pw019V2', replaces: 'Studio_Forms_Rel1218Pw019' });
  assert.ok(note, 'the note is shown');
  assert.doesNotMatch(note, /views that use it lose those field settings/,
    'on a …V2 release the earlier template stays in Pega, so views using it do not lose their field settings');
});

test('B08 finding 2c: a same-key overwrite still shows the old warning', () => {
  const note = modeSwitchNote(record(), 'pega', { key: 'Studio_Forms_Rel1218Pw019', replaces: 'Studio_Forms_Rel1218Pw019' });
  assert.match(note, /views that use it lose those field settings/);
  const fromPega = modeSwitchNote(record({ fieldsMode: 'pega' }), 'editable', { key: 'Studio_Forms_Rel1218Pw019', replaces: 'Studio_Forms_Rel1218Pw019' });
  assert.match(fromPega, /leaves the fields placed in its regions as overrides/);
});
