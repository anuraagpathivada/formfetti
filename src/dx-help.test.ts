import test from 'node:test';
import assert from 'node:assert/strict';
import { dxEndpoints, pathParams } from './dx-api.ts';
import { endpointHelp, helpFor, paramHelp } from './dx-help.ts';

const filled = (value: unknown) => typeof value === 'string' && value.trim().length > 0;

test('every DX endpoint has plain and technical help', () => {
  for (const endpoint of dxEndpoints) {
    const help = endpointHelp[endpoint.id];
    assert.ok(help, `no help for ${endpoint.id}`);
    for (const key of ['plain', 'when', 'returns', 'technical'] as const) assert.ok(filled(help[key]), `${endpoint.id}.${key} is empty`);
    assert.ok(filled(help.docs), `${endpoint.id} has no docs link`);
  }
  assert.deepEqual(Object.keys(endpointHelp).filter(id => !dxEndpoints.some(endpoint => endpoint.id === id)), [], 'help for unknown endpoints');
});

test('every path and query parameter of every endpoint is explained', () => {
  for (const endpoint of dxEndpoints) {
    for (const name of [...pathParams(endpoint.path), ...(endpoint.query ?? [])]) {
      const help = helpFor(endpoint.id, name);
      assert.ok(help, `no help for ${name} on ${endpoint.id}`);
      for (const key of ['plain', 'why', 'give', 'technical'] as const) assert.ok(filled(help[key]), `${endpoint.id} ${name}.${key} is empty`);
    }
  }
});

test('endpoint overrides only name parameters the endpoint has', () => {
  for (const endpoint of dxEndpoints) {
    const names = [...pathParams(endpoint.path), ...(endpoint.query ?? [])];
    for (const name of Object.keys(endpointHelp[endpoint.id]?.params ?? {})) assert.ok(names.includes(name), `${endpoint.id} overrides unknown parameter ${name}`);
  }
});

test('choices are unique and explained', () => {
  const lists = [
    ...Object.entries(paramHelp).map(([name, help]) => [name, help.choices] as const),
    ...dxEndpoints.flatMap(endpoint => Object.keys(endpointHelp[endpoint.id]?.params ?? {}).map(name => [`${endpoint.id} ${name}`, helpFor(endpoint.id, name)?.choices] as const)),
  ];
  for (const [name, choices] of lists) {
    if (!choices) continue;
    const values = choices.map(choice => choice.value);
    assert.equal(new Set(values).size, values.length, `${name} repeats a choice`);
    for (const choice of choices) assert.ok(filled(choice.plain), `${name} choice ${choice.value} is unexplained`);
  }
});

test('assignment views never offer viewType none where Pega refuses it', () => {
  assert.ok(!helpFor('assignments.get', 'viewType')?.choices?.some(choice => choice.value === 'none'));
  assert.ok(helpFor('assignments.action.perform', 'viewType')?.choices?.some(choice => choice.value === 'none'));
});

test('help text carries no check notes or dates', () => {
  const text = JSON.stringify({ paramHelp, endpointHelp });
  assert.doesNotMatch(text, /Verified on/i);
  assert.doesNotMatch(text, /\b20\d\d-\d\d/);
});
