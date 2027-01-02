import test from 'node:test';
import assert from 'node:assert/strict';
import { libraryGuardProblem, mergeLibraryLists, parseLibraryList, pegaLibraryLabel } from './library-guard.ts';
import type { PegaLibrary } from './library-guard.ts';

const entry = (definition: unknown, label = 'Formfetti_Forms 1.0.0') => ({ pyLabel: label, pyRuleSet: 'FormFetti', pyRuleSetVersion: '01-01-01', pxComponentDefinition: definition });
const lib = (extra: Partial<PegaLibrary> = {}): PegaLibrary => ({ label: 'Formfetti_Forms 1.0.0', ruleset: 'FormFetti', rulesetVersion: '01-01-01', components: ['Formfetti_Forms_A'], readable: true, ...extra });
const target = { libraryName: 'Formfetti_Forms', version: '1.0.0', ruleset: 'FormFetti', rulesetVersion: '01-01-01', keys: ['Formfetti_Forms_A', 'Formfetti_Forms_B'] };

test('parse: an unclear answer is never "no libraries" or "empty library"', () => {
  assert.deepEqual(parseLibraryList({}), { libraries: [] }, 'Pega 26.1.1 answers {} when there are no libraries');
  assert.ok('error' in parseLibraryList({ pxResultCount: 3 }));
  assert.ok('error' in parseLibraryList([]));
  assert.ok('error' in parseLibraryList({ message: 'x' }));
  assert.ok('error' in parseLibraryList(null));
  assert.deepEqual(parseLibraryList({ pxResults: [] }), { libraries: [] });
  for (const definition of ['not json', '', '[]', '{}', JSON.stringify([{ label: 'no name' }]), JSON.stringify([{ name: '' }]), undefined]) {
    const parsed = parseLibraryList({ pxResults: [entry(definition)] });
    assert.ok('libraries' in parsed && parsed.libraries[0].readable === false, String(definition));
  }
  const good = parseLibraryList({ pxResults: [entry(JSON.stringify([{ name: 'Formfetti_Forms_A' }]))] });
  assert.ok('libraries' in good && good.libraries[0].readable && good.libraries[0].components[0] === 'Formfetti_Forms_A');
});

test('label: only "<Org_Lib> <major.minor.patch>" is read', () => {
  assert.deepEqual(pegaLibraryLabel(lib()), { name: 'Formfetti_Forms', version: '1.0.0' });
  assert.equal(pegaLibraryLabel(lib({ label: 'Formfetti_Forms' })), null);
  assert.equal(pegaLibraryLabel(lib({ label: 'Formfetti Forms 1.0.0' })), null);
});

test('guard: passes only when every listed component of the library is sent, in this ruleset version and version', () => {
  assert.equal(libraryGuardProblem([], target), '');
  assert.equal(libraryGuardProblem([lib()], target), '');
  assert.equal(libraryGuardProblem([lib({ components: ['A'] })], target), '', 'short name');
  assert.match(libraryGuardProblem([lib({ components: ['Formfetti_Forms_Old'] })], target), /would remove/);
  assert.match(libraryGuardProblem([lib({ components: ['formfetti_forms_a'] })], target), /would remove/, 'exact case');
  assert.match(libraryGuardProblem([lib({ readable: false, components: [] })], target), /without the components/);
  assert.match(libraryGuardProblem([lib({ rulesetVersion: '01-01-02' })], target), /split across rulesets/);
  assert.match(libraryGuardProblem([lib({ label: 'Formfetti_Forms 2.0.0' })], target), /one library version per ruleset version/);
  assert.match(libraryGuardProblem([lib(), lib({ components: ['Formfetti_Forms_B'] })], target), /more than once/);
  // Label-independent: a label the studio cannot read in the target ruleset version refuses; so does a library under
  // another label that holds a component of this library.
  assert.match(libraryGuardProblem([lib({ label: 'Something else' })], target), /cannot read/);
  assert.match(libraryGuardProblem([lib({ label: 'Other_Lib 1.0.0', ruleset: 'Elsewhere', components: ['Formfetti_Forms_Z'] })], target), /would remove/);
  assert.match(libraryGuardProblem([lib({ label: 'Other_Lib 1.0.0', ruleset: 'Elsewhere', components: ['Formfetti_Forms_A'] })], target), /already in/);
  // An entry whose place cannot be read refuses.
  assert.match(libraryGuardProblem([lib({ ruleset: '', label: '?', components: ['A'] })], target), /without a readable ruleset/);
  assert.match(libraryGuardProblem([lib({ rulesetVersion: '' })], target), /without a readable ruleset/);
  // Unrelated libraries elsewhere do not stop it.
  assert.equal(libraryGuardProblem([lib({ label: 'Other_Lib 1.0.0', ruleset: 'Elsewhere', components: ['Other_Lib_X'] })], target), '');
});

test('merge keeps both lists without repeats', () => {
  assert.equal(mergeLibraryLists([lib()], [lib(), lib({ label: 'Other_Lib 1.0.0' })]).length, 2);
});
