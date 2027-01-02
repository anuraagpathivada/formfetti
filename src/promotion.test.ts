import { test } from 'node:test';
import assert from 'node:assert/strict';
import { librariesOf, promotionSteps, promotionText, rulesToMove, SUPPORT_ANSWER } from './promotion.ts';
import type { PublishRecord } from './publish-kinds.ts';

const record = (over: Partial<PublishRecord> = {}): PublishRecord => ({ designId: 'd', kind: 'form', designName: 'D', whole: true, selection: [], bindings: [], at: 1, ruleset: 'CustomConstellation', rulesetVersion: '01-01-01', ...over });

test('promotion checklist (community research R3): sourced steps only, the rules to move by ruleset, library ticks only with a library', () => {
  const records = {
    Studio_Forms_B: record(),
    Studio_Forms_A: record(),
    Studio_Fields_Lib: record({ kind: 'field', ruleset: 'FormFetti', rulesetVersion: '01-01-01', library: { name: 'Formfetti_Fields', version: '1.0.0' } }),
    Studio_Old: record({ ruleset: undefined, rulesetVersion: undefined }),
  };
  // A library's components move with the library (its rule, components and files), not as standalone rules.
  assert.deepEqual(rulesToMove(records), [
    { ruleset: 'CustomConstellation 01-01-01', keys: ['Studio_Forms_A', 'Studio_Forms_B'] },
    { ruleset: 'Ruleset not recorded', keys: ['Studio_Old'] },
  ]);
  assert.deepEqual(librariesOf(records), ['Formfetti_Fields 1.0.0 (ruleset FormFetti 01-01-01)']);
  const steps = promotionSteps(records);
  assert.ok(steps.every(step => step.source), 'every step names its source');
  assert.equal(steps.filter(step => step.source.includes(SUPPORT_ANSWER)).length, 3);
  assert.match(steps[0].text, /one App Static Service for every environment/);
  assert.match(steps[1].text, /changes this environment only\. Export the rules listed below \(standalone components and libraries\)/);
  assert.ok(steps.some(step => /Component Library rule \(Formfetti_Fields 1\.0\.0 \(ruleset FormFetti 01-01-01\)\)/.test(step.text)));
  assert.ok(steps.some(step => /move the Rule-UI-ComponentLibrary rule \(Formfetti_Fields 1\.0\.0 \(ruleset FormFetti 01-01-01\)\), its Rule-UI-Component rules and the Rule-File-Text rules/.test(step.text)));
  // Without a library the tick step is left out.
  assert.ok(!promotionSteps({ A: record() }).some(step => /Component Library/.test(step.text)));
  const text = promotionText(records);
  assert.match(text, /^Moving custom components to another Pega environment\n\n1\. Use one App Static Service/);
  assert.match(text, /   Source: Pega Support on https:\/\/forums\.pega\.com\/t\/8287/);
  assert.match(text, /Standalone components to move \(Rule-UI-Component\):\n- CustomConstellation 01-01-01: Studio_Forms_A, Studio_Forms_B\n- Ruleset not recorded: Studio_Old\n\nComponent libraries to move \(Rule-UI-ComponentLibrary, with their components and files\):\n- Formfetti_Fields 1\.0\.0/);
  assert.doesNotMatch(promotionText({ A: record() }), /Component libraries/);
  // Only libraries: no empty standalone list, the library's ruleset named (round 2).
  const onlyLib = promotionText({ L: records.Studio_Fields_Lib });
  assert.doesNotMatch(onlyLib, /Standalone components/);
  assert.match(onlyLib, /Export the libraries listed below/);
  assert.match(onlyLib, /- Formfetti_Fields 1\.0\.0 \(ruleset FormFetti 01-01-01\)/);
  // One library across rulesets is listed once; no records, no steps (round 3).
  const lib = (over: object) => record({ kind: 'field', ruleset: undefined, rulesetVersion: undefined, library: { name: 'Formfetti_Forms', version: '1.0.0' }, ...over });
  assert.deepEqual(librariesOf({ a: lib({}), b: lib({ ruleset: 'FormFetti', rulesetVersion: '01-01-01' }), c: lib({ ruleset: 'Other', rulesetVersion: '01-01-02' }) }), ['Formfetti_Forms 1.0.0 (ruleset FormFetti 01-01-01, Other 01-01-02)']);
  assert.deepEqual(librariesOf({ a: lib({}) }), ['Formfetti_Forms 1.0.0 (ruleset not recorded)']);
  assert.deepEqual(promotionSteps({}), []);
  assert.match(text, /names no steps for components in product rules or Deployment Manager/);
});
