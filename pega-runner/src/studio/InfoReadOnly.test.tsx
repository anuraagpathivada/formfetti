import { infoInReadOnly } from './ConstellationPreview';

// Constellation 101 C5: Pega shows a field's More information (ⓘ) in a read-only view only when
// pyEnableAdditionalInfoIconForDetailsView is on (read live on 26.1.1: false by default).
test('ⓘ in a read-only view follows Pega\'s feature flag', () => {
  const pcore = (flag: unknown) => ({ getEnvironmentInfo: () => ({ getFeatureMap: () => ({ pyEnableAdditionalInfoIconForDetailsView: flag }) }) });
  expect(infoInReadOnly(pcore(true))).toBe(true);
  expect(infoInReadOnly(pcore(false))).toBe(false);
  expect(infoInReadOnly(pcore('true'))).toBe(false);
  expect(infoInReadOnly(undefined)).toBe(false);
  expect(infoInReadOnly({ getEnvironmentInfo: () => { throw new Error('x'); } })).toBe(false);
});
