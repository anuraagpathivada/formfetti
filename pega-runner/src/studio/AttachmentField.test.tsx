import { attachmentFieldOf, fillAttachmentField } from './StudioChat';

// Constellation 101 C3b (t/12235): a conversation's file answer fills Pega's attachment field of the step. Shapes from
// the live probe on 26.1.1 (RC-23019 Pega's own field, RC-23021 these calls).
test('C3b: a file answer fills Pega\'s attachment field of the step with documented calls (upload answer as the value)', async () => {
  const meta = { type: 'View', children: [{ type: 'Region', children: [{ type: 'TextInput', config: { value: '@P .RecipeTitle' } }, { type: 'Attachment', config: { value: '@ATTACHMENT .Doc', allowMultiple: 'false' } }, { type: 'Attachment', config: { value: '@ATTACHMENT .Photos', allowMultiple: true } }] }] };
  const calls: unknown[][] = [];
  const view = { getRawMetadata: () => meta, getContextName: () => 'app/primary_1/workarea_3', getPageReference: () => 'caseInfo.content', viewName: 'Step', getValue: (path: string) => path === '.Photos' ? [{}] : undefined };
  expect(attachmentFieldOf(view, 'Doc')).toEqual({ multiple: false });
  expect(attachmentFieldOf(view, 'Photos')).toEqual({ multiple: true });
  expect(attachmentFieldOf(view, 'RecipeTitle')).toBe(null);
  expect(attachmentFieldOf({ getRawMetadata: () => { throw new Error('x'); } }, 'Doc')).toBe(null);
  let n = 0;
  const pcore = {
    getAttachmentUtils: () => ({ uploadAttachment: async (file: File, _p: unknown, _e: unknown, context: string) => { calls.push(['upload', file.name, context]); return { type: 'File', category: 'File', ID: `id-${++n}`, filename: file.name }; } }),
    createPConnect: (options: any) => { calls.push(['create', options.meta.config.value, options.options.context, options.options.referenceList, options.options.viewName]); return { getPConnect: () => ({ getConfigProps: () => calls.push(['register']), populateAdditionalProps: () => calls.push(['populate']), setReferenceList: (list: string) => calls.push(['list', list]), getListActions: () => ({ replacePage: (property: string, payload: unknown) => calls.push(['replace', property, payload]), insert: (payload: unknown, index: number) => calls.push(['insert', payload, index]) }) }) }; },
  };
  const file = (name: string) => new File(['x'], name);
  expect(await fillAttachmentField(view, 'RecipeTitle', [file('a.png')], pcore)).toBe(false);
  expect(calls.length).toBe(0);
  expect(await fillAttachmentField(view, 'Doc', [file('a.png'), file('b.png')], pcore)).toBe(true);
  expect(calls).toEqual([['upload', 'a.png', 'app/primary_1/workarea_3'], ['create', '@ATTACHMENT .Doc', 'app/primary_1/workarea_3', '.Doc', 'Step'], ['register'], ['populate'], ['list', '.Doc'], ['replace', '.Doc', { type: 'File', category: 'File', ID: 'id-1', filename: 'a.png' }]]);
  calls.length = 0;
  expect(await fillAttachmentField(view, 'Photos', [file('c.png'), file('d.png')], pcore)).toBe(true);
  expect(calls.filter(call => call[0] === 'insert').map(call => [(call[1] as any).ID, call[2]])).toEqual([['id-2', 1], ['id-3', 2]]);
});
