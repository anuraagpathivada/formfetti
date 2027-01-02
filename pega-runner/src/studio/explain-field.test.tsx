import { explainField, factWord, valueText } from './explain-field';
import type { ExplainInput } from './explain-field';
import { sentWhens } from './rules';
import type { FieldRules } from './rules';

const values: Record<string, unknown> = { Decision: 'Rejected', Amount: 500 };
const get = (property: string) => values[property];
const base = (extra: Partial<ExplainInput> = {}): ExplainInput => ({ label: 'Reason', property: '.Reason', value: 'Too late', get, ...extra });
const whens = sentWhens({ IsManager: true, IsLate: false });

describe('explainField: nothing set', () => {
  test('shown, optional, editable, each saying there is no condition', () => {
    const out = explainField(base());
    expect(out.property).toBe('Reason');
    expect(out.value).toBe('Too late');
    expect(out.visible).toEqual({ value: true, why: [expect.stringMatching(/^Always shown/)] });
    expect(out.required).toEqual({ value: false, why: [expect.stringMatching(/^Optional/)] });
    expect(out.readOnly).toEqual({ value: false, why: [expect.stringMatching(/^Editable/)] });
  });
  test('label falls back to the property, then to "This field"', () => {
    expect(explainField(base({ label: '  ' })).label).toBe('Reason');
    expect(explainField(base({ label: '', property: '' })).label).toBe('This field');
  });
});

describe("explainField: Pega's view config", () => {
  test('booleans: visibility false hides; required/readOnly true; visibility true and false flags are the default', () => {
    const hidden = explainField(base({ config: { visibility: false } }));
    expect(hidden.visible.value).toBe(false);
    expect(hidden.visible.why[0]).toBe("Pega's view always hides it.");
    expect(explainField(base({ config: { visibility: 'false' } })).visible.value).toBe(false);
    expect(explainField(base({ config: { visibility: true } })).visible.why[0]).toMatch(/^Always shown/);
    const required = explainField(base({ config: { required: true } }));
    expect(required.required).toEqual({ value: true, why: ["Pega's view always makes it required."] });
    expect(explainField(base({ config: { required: 'true' } })).required.value).toBe(true);
    expect(explainField(base({ config: { required: false } })).required).toEqual({ value: false, why: [expect.stringMatching(/^Optional/)] });
    expect(explainField(base({ config: { readOnly: true } })).readOnly.value).toBe(true);
    const disabled = explainField(base({ config: { disabled: true } }));
    expect(disabled.readOnly.value).toBe(true);
    expect(disabled.readOnly.why[0]).toBe("Pega's view (Disabled) always makes it read-only.");
  });

  test('an expression the runner can read: described in plain words and evaluated from the case values', () => {
    const out = explainField(base({ config: { visibility: "@E .Decision == 'Rejected'", required: '@E .Amount > 1000' } }));
    expect(out.visible.value).toBe(true);
    expect(out.visible.why[0]).toBe("Pega's view shows it when: Decision is Rejected. That is true now, so it shows it.");
    expect(out.required.value).toBe(false);
    expect(out.required.why[0]).toBe("Pega's view makes it required when: Amount is more than 1000. That is false now, so it leaves it optional.");
  });

  test("Pega's own resolved answer wins over the runner's evaluation", () => {
    const out = explainField(base({ config: { visibility: "@E .Decision == 'Rejected'" }, pega: { visible: false } }));
    expect(out.visible.value).toBe(false);
    expect(out.visible.why[0]).toMatch(/That is false now, so it hides it\.$/);
  });

  test('an expression the runner cannot read: shown as written, value from Pega or unknown', () => {
    const written = '@E @String.startsWith(.Decision, "Re")';
    const unknown = explainField(base({ config: { readOnly: written } }));
    expect(unknown.readOnly.value).toBeUndefined();
    expect(unknown.readOnly.why[0]).toBe('Pega\'s view makes it read-only when: @String.startsWith(.Decision, "Re"). The runner cannot tell whether it holds now.');
    expect(factWord('readOnly', unknown.readOnly.value)).toBe('Read-only or not: not known here');
    expect(explainField(base({ config: { readOnly: written }, pega: { readOnly: true } })).readOnly.value).toBe(true);
  });

  test('a When rule Pega sent a result for: true and false', () => {
    const shown = explainField(base({ config: { visibility: '@W IsManager' }, when: whens }));
    expect(shown.visible).toEqual({ value: true, why: ["Pega's view uses the When rule IsManager. Pega sent its result for this case: true, so it shows it."] });
    const optional = explainField(base({ config: { required: '@W IsLate' }, when: whens }));
    expect(optional.required).toEqual({ value: false, why: ["Pega's view uses the When rule IsLate. Pega sent its result for this case: false, so it leaves it optional."] });
  });

  test('a When rule Pega did not send: Pega\'s field answer when there is one, else unknown', () => {
    const fromPega = explainField(base({ config: { readOnly: '@W IsAudited' }, when: whens, pega: { readOnly: true } }));
    expect(fromPega.readOnly.value).toBe(true);
    expect(fromPega.readOnly.why[0]).toBe("Pega's view uses the When rule IsAudited. Pega did not send its result with this step; Pega's field makes it read-only.");
    const unknown = explainField(base({ config: { required: '@W IsAudited' } }));
    expect(unknown.required.value).toBeUndefined();
    expect(unknown.required.why[0]).toMatch(/the runner cannot tell its result here\.$/);
  });

  test("Pega's field differs from the default with nothing written on the view: said, without a guessed cause", () => {
    const out = explainField(base({ pega: { required: true, visible: true } }));
    expect(out.required.value).toBe(true);
    expect(out.required.why[0]).toMatch(/^Pega makes it required, but not through a setting on this step's view/);
    expect(out.visible.why[0]).toMatch(/^Always shown/);
  });

  test('display mode: read-only for review', () => {
    const out = explainField(base({ displayOnly: true }));
    expect(out.readOnly.value).toBe(true);
    expect(out.readOnly.why).toEqual(['This step shows it for review only (display mode), so it cannot be changed here.']);
  });
});

describe("explainField: the design's own rules", () => {
  const rules: FieldRules = {
    visible: { match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Rejected' }] },
    readOnly: { match: 'any', when: [{ property: 'Amount', op: 'gt', value: '1000' }] },
  };
  test('conditions described and evaluated', () => {
    const out = explainField(base({ rules }));
    expect(out.visible).toEqual({ value: true, why: ['The design shows it when: Decision is Rejected. That is true now, so it shows it.'] });
    expect(out.readOnly).toEqual({ value: false, why: ['The design makes it read-only when: Amount is more than 1000. That is false now, so it leaves it editable.'] });
  });
  test("the design's Required tick", () => {
    expect(explainField(base({ designRequired: true })).required).toEqual({ value: true, why: ['The design marks it required.'] });
  });
  test('a When rule in the design: applied when sent, not applied (shown / optional) when not sent', () => {
    const sent = explainField(base({ rules: { pega: { visible: '@W IsLate' } }, when: whens }));
    expect(sent.visible.value).toBe(false);
    expect(sent.visible.why[0]).toBe('The design uses the When rule IsLate. Pega sent its result for this case: false, so it hides it.');
    // Review fix 5: not sent = not known here (no firm headline); what this runner does meanwhile is said.
    const unsent = explainField(base({ rules: { pega: { visible: '@W Other', required: '@W Other' } }, when: whens }));
    expect(unsent.visible.value).toBeUndefined();
    expect(unsent.required.value).toBeUndefined();
    expect(unsent.visible.why[0]).toBe('The design uses the When rule Other. Pega did not send its result with this step, so it is not known here; this runner shows it meanwhile (Pega may decide differently).');
    expect(unsent.required.why[0]).toMatch(/not known here; this runner leaves it optional meanwhile/);
  });
  test("a When rule takes the place of the design's condition for that aspect (as ruleState)", () => {
    const out = explainField(base({ rules: { ...rules, pega: { visible: '@W IsManager' } }, when: whens }));
    expect(out.visible.why).toHaveLength(1);
    expect(out.visible.why[0]).toMatch(/When rule IsManager/);
  });
});

describe("explainField: Pega's view and the design together", () => {
  test('hidden if either hides, with both reasons listed', () => {
    const out = explainField(base({ config: { visibility: '@W IsManager' }, when: whens, rules: { visible: { match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Approved' }] } } }));
    expect(out.visible.value).toBe(false);
    expect(out.visible.why).toHaveLength(2);
    expect(out.visible.why[0]).toMatch(/^Pega's view/);
    expect(out.visible.why[1]).toMatch(/^The design shows it when: Decision is Approved\. That is false now/);
  });
  test('required if either requires; read-only if either locks', () => {
    const out = explainField(base({ config: { required: '@W IsLate', readOnly: true }, when: whens, designRequired: true }));
    expect(out.required.value).toBe(true);
    expect(out.required.why).toHaveLength(2);
    expect(out.readOnly.value).toBe(true);
  });
  test('an unknown part decides nothing when another part settles it', () => {
    const settled = explainField(base({ config: { visibility: '@W Unsent' }, rules: { visible: { match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Approved' }] } } }));
    expect(settled.visible.value).toBe(false); // the design hides it whatever the When rule says
    const open = explainField(base({ config: { visibility: '@W Unsent' }, rules: { visible: { match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Rejected' }] } } }));
    expect(open.visible.value).toBeUndefined();
    const required = explainField(base({ config: { required: '@W Unsent' }, designRequired: true }));
    expect(required.required.value).toBe(true);
  });
});

test('valueText', () => {
  expect(valueText(undefined)).toBe('(empty)');
  expect(valueText('')).toBe('(empty)');
  expect(valueText([])).toBe('(empty)');
  expect(valueText(true)).toBe('Yes');
  expect(valueText(false)).toBe('No');
  expect(valueText(0)).toBe('0');
  expect(valueText(['a', 'b'])).toBe('a, b');
  expect(valueText({ a: 1 })).toBe('{"a":1}');
  expect(valueText('x'.repeat(200))).toHaveLength(120);
});

test('factWord', () => {
  expect(factWord('visible', true)).toBe('Shown');
  expect(factWord('visible', false)).toBe('Hidden');
  expect(factWord('required', true)).toBe('Required');
  expect(factWord('readOnly', false)).toBe('Editable');
  expect(factWord('visible', undefined)).toBe('Shown or hidden: not known here');
});

describe('review fixes', () => {
  test('2: Read-only and Disabled answered apart: an expression that is false is not called true because Disabled is on', () => {
    const out = explainField(base({ config: { readOnly: "@E .Decision == 'Closed'" }, pega: { readOnly: false, disabled: true } }));
    expect(out.readOnly.value).toBe(true);
    expect(out.readOnly.why[0]).toBe("Pega's view makes it read-only when: Decision is Closed. That is false now, so it leaves it editable.");
    expect(out.readOnly.why[1]).toMatch(/^Pega makes it read-only, but not through a setting on this step's view/);
  });
  test('2: one joint answer (design fields): true asserts no expression result; false settles both', () => {
    const joint = explainField(base({ config: { readOnly: "@E .Decision == 'Rejected'", disabled: true }, pega: { readOnlyOrDisabled: true } }));
    expect(joint.readOnly.value).toBe(true);
    expect(joint.readOnly.why[0]).toBe("Pega's view makes it read-only when: Decision is Rejected. The runner cannot tell whether it holds now.");
    expect(joint.readOnly.why.join(' ')).not.toMatch(/That is (true|false) now/);
    const lockedOnlyJointly = explainField(base({ config: { readOnly: "@E .Decision == 'Closed'" }, pega: { readOnlyOrDisabled: true } }));
    expect(lockedOnlyJointly.readOnly.value).toBe(true);
    expect(lockedOnlyJointly.readOnly.why[1]).toBe("Pega's field is read-only (its Read-only or Disabled setting; the runner cannot tell which).");
    const free = explainField(base({ config: { readOnly: "@E .Decision == 'Rejected'" }, pega: { readOnlyOrDisabled: false } }));
    expect(free.readOnly.value).toBe(false);
  });
  test("3: Pega's own answer wins over a sent When result, and the disagreement is said", () => {
    const out = explainField(base({ config: { visibility: '@W IsManager' }, when: whens, pega: { visible: false } }));
    expect(out.visible.value).toBe(false);
    expect(out.visible.why[0]).toBe("Pega's view uses the When rule IsManager. Pega sent its result for this case as true, yet Pega's field hides it; the field follows Pega's field.");
    expect(factWord('visible', out.visible.value)).toBe('Hidden');
  });
  test('4: written "always shown" but Pega hides it: hidden, not through a setting on this view', () => {
    const out = explainField(base({ config: { visibility: true }, pega: { visible: false } }));
    expect(out.visible.value).toBe(false);
    expect(out.visible.why[0]).toMatch(/^Pega hides it, but not through a setting on this step's view/);
    expect(explainField(base({ config: { required: false }, pega: { required: true } })).required.value).toBe(true);
  });
  test('nit: a setting that is neither an expression nor a When rule is named as one Pega resolves', () => {
    const out = explainField(base({ config: { required: '@P .NeedsReason' }, pega: { required: true } }));
    expect(out.required.value).toBe(true);
    expect(out.required.why[0]).toBe("Pega's view decides it with a setting Pega resolves (@P .NeedsReason). Pega's field makes it required.");
  });
});
