import test from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, createNode, exportFormTemplate, templateDefaults } from './studio.ts';
import type { StudioNode } from './studio.ts';
import { resolveTheme } from './themes.ts';
import { embeddedForms } from './embedded-forms.ts';

const field = (property: string): StudioNode => ({ ...createNode('input'), id: property, text: property, property });
const card = (name: string, columns: number, fields: string[]): StudioNode => ({ ...createNode('card'), id: name, children: [
  { ...createNode('heading'), id: `h-${name}`, text: name }, { ...createNode('row'), id: `r-${name}`, columns, children: fields.map(field) }] });
const design = () => { const out = createDesign('blank'); out.root.children = [
  card('When and where', 2, ['IncidentDetails.Date', 'IncidentDetails.Location']), card('Police', 1, ['IncidentDetails.PoliceNumber']),
  card('Driver', 2, ['DriverDetails.Name']), card('Mixed', 1, ['PolicyNumber', 'VehicleDetails.Make'])]; return out; };

test("a page's form takes the design's columns and one title; spread over sections it takes the page's name", () => {
  const { looks, titles } = embeddedForms(design().root);
  assert.deepEqual(looks, { IncidentDetails: { at: 'IncidentDetails.Date', columns: 2, headed: true }, DriverDetails: { at: 'DriverDetails.Name', columns: 2, headed: true }, VehicleDetails: { at: 'VehicleDetails.Make', columns: 1, headed: false } });
  assert.deepEqual(titles, { 'h-When and where': { page: 'IncidentDetails', title: 'Incident details' } });
});
test('the published form draws it that way, and keeps the heading as designed when Pega shows the fields one by one', () => {
  const index = exportFormTemplate(design(), resolveTheme(design().theme), { ...templateDefaults(design()), mode: 'pega' })['index.tsx'];
  assert.match(index, /const FORM_LOOKS[^=]*= \{"IncidentDetails":\{"at":"IncidentDetails.Date","columns":2,"headed":true\}/);
  assert.match(index, /formNames\.has\("IncidentDetails"\) \? t\(formNames\.get\("IncidentDetails"\) \|\| "Incident details"\) : t\("When and where"\)/);
  assert.match(index, /const t = \(text: string\)/);
  assert.match(index, /\{t\("Driver"\)\}/);
});
test('a part with a frame of its own never gives the form its place', () => {
  const root = design().root;
  root.children[0].children[1].children = [{ ...createNode('multiselect'), id: 'sig', property: 'IncidentDetails.Injuries' }];
  assert.deepEqual(embeddedForms(root).looks.IncidentDetails, { at: 'IncidentDetails.PoliceNumber', columns: 1, headed: true });
  assert.equal(embeddedForms(root).titles['h-When and where'], undefined);
  // Nothing but such parts: the first one, as before.
  root.children.splice(1, 1);
  assert.equal(embeddedForms(root).looks.IncidentDetails.at, 'IncidentDetails.Injuries');
});
