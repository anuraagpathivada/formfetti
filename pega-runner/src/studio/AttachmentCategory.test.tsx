import { uploadCategoryOf } from './StudioCaseLive';

// Constellation 101 C3 (t/13410): new files go into a category the operator may create in; Add only when there is one.
// Pega's answer shape seen live on 26.1.1 (RC-14002): { attachment_categories: [{ ID, name, canCreate, … }] }.
test('attachments upload into "File" when allowed, else the first creatable category; none: no Add', () => {
  const answer = (...items: { ID: string; canCreate: boolean }[]) => ({ attachment_categories: items.map(item => ({ ...item, name: item.ID, canView: true })) });
  expect(uploadCategoryOf(answer({ ID: 'File', canCreate: true }))).toBe('File');
  expect(uploadCategoryOf(answer({ ID: 'Invoices', canCreate: true }, { ID: 'File', canCreate: true }))).toBe('File');
  expect(uploadCategoryOf(answer({ ID: 'File', canCreate: false }, { ID: 'Invoices', canCreate: true }))).toBe('Invoices');
  expect(uploadCategoryOf(answer({ ID: 'File', canCreate: false }))).toBeNull();
  expect(uploadCategoryOf({})).toBe('');
  expect(uploadCategoryOf(undefined)).toBe('');
});
