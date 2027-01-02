import { test } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); } };
const { projectKey, projectName, rememberConnection, listConnections, forgetConnection, moveDesign, designProjects, groupProjects, MY_DESIGNS, CONNECTIONS_KEY } = await import('./projects.ts');
const { defaultPegaConfig } = await import('./pega.ts');

const config = (server: string, appAlias: string, extra = {}) => ({ ...defaultPegaConfig(), server, appAlias, ...extra });

test('a project is one application on one server', () => {
  assert.equal(projectKey(config('https://Pega.Example.com/prweb/', 'Recipes')), 'https://pega.example.com|recipes');
  assert.notEqual(projectKey(config('https://pega.example.com', 'recipes')), projectKey(config('https://pega.example.com', 'claims')));
  assert.notEqual(projectKey(config('https://dev.example.com', 'recipes')), projectKey(config('https://test.example.com', 'recipes')));
  assert.equal(projectKey(config('', 'recipes')), '');
  assert.equal(projectName(config('https://pega.example.com', 'diy-recipe-tracker')), 'Diy Recipe Tracker');
  assert.equal(projectName(config('https://pega.example.com', '')), 'pega.example.com');
});

test('saved connections never keep passwords or tokens, and keep the secret only when remembered', () => {
  store.clear();
  rememberConnection(config('https://a.example.com', 'one', { password: 'p', accessToken: 't', clientSecret: 's' }), 1);
  rememberConnection(config('https://b.example.com', 'two', { clientSecret: 's2', rememberSecret: true }), 2);
  const raw = store.get(CONNECTIONS_KEY)!;
  assert.ok(!raw.includes('"password":') && !raw.includes('"accessToken":') && !raw.includes('"p"') && !raw.includes('"t"'));
  const [two, one] = listConnections();
  assert.equal(two.config.clientSecret, 's2');
  assert.equal(one.config.clientSecret, '');
  rememberConnection(config('https://a.example.com', 'one'), 3);
  assert.deepEqual(listConnections().map(entry => entry.name), ['One', 'Two']);
  forgetConnection(two.key);
  assert.deepEqual(listConnections().map(entry => entry.name), ['One']);
});

test('designs group by project tag; untagged ones are My designs, moving works both ways', () => {
  store.clear();
  rememberConnection(config('https://a.example.com', 'one'), 1);
  const key = projectKey(config('https://a.example.com', 'one'));
  const designs = [{ id: 'd1', name: 'A', updatedAt: 10, components: 1 }, { id: 'd2', name: 'B', updatedAt: 20, components: 1 }, { id: 'd3', name: 'C', updatedAt: 5, components: 1 }];
  moveDesign('d1', key); moveDesign('d3', 'https://c.example.com|other');
  const projects = groupProjects(designs, designProjects(), listConnections());
  assert.deepEqual(projects.map(project => [project.name, project.designs.map(design => design.id)]), [['One', ['d1']], ['Other', ['d3']], ['My designs', ['d2']]]);
  moveDesign('d1', MY_DESIGNS);
  assert.equal(designProjects().d1, undefined);
});
