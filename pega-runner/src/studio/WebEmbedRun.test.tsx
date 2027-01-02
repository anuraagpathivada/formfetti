import { act, fireEvent, render, screen } from '@testing-library/react';
import WebEmbedRun from '../samples/StudioRunner/WebEmbedRun';
import { parseWebEmbedConfig } from './web-embed';

const raw = { scriptUrl: 'https://static.pega.com/pega-embed.js', clientId: '55781676112059009508', themeID: 'pzBootes' };
const runner = { server: 'https://pega.example/prweb', appAlias: 'claims-app' };

test('not configured: the runner lists the missing settings instead of a blank page, and loads nothing', () => {
  const onPhase = jest.fn();
  render(<WebEmbedRun config={parseWebEmbedConfig({})} raw={{}} runner={{}} caseType='' onPhase={onPhase} />);
  expect(screen.getByRole('heading', { name: 'Set up the Pega look' })).toBeTruthy();
  for (const setting of ['webEmbedConfig.scriptUrl', 'webEmbedConfig.clientId', 'Pega server']) expect(screen.getByText(setting)).toBeTruthy();
  expect(document.querySelector('script[src*="pega-embed"]')).toBeNull();
  expect(onPhase).toHaveBeenLastCalledWith('setup');
});

test('configured: Create case loads pega-embed.js, then adds one <pega-embed> with Pega\'s attributes and calls load()', async () => {
  const load = jest.fn();
  const onPhase = jest.fn();
  render(<WebEmbedRun config={parseWebEmbedConfig(raw)} raw={raw} runner={runner} caseType='MyOrg-Claims-Work-Claim' onPhase={onPhase} />);
  expect(screen.getByText(/Your studio design is not applied in this look/)).toBeTruthy();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Create case' })); });
  const script = document.querySelector<HTMLScriptElement>('script[src="https://static.pega.com/pega-embed.js"]');
  expect(script).not.toBeNull();
  expect(onPhase).toHaveBeenLastCalledWith('signin');
  // Pega's script defines the element (stand-in here; the real one comes from the Constellation service).
  await act(async () => {
    customElements.define('pega-embed', class extends HTMLElement { load() { load(this); } });
    await customElements.whenDefined('pega-embed');
  });
  const embeds = document.querySelectorAll('pega-embed');
  expect(embeds).toHaveLength(1);
  const embed = embeds[0];
  expect(Object.fromEntries(Array.from(embed.attributes).map(attribute => [attribute.name, attribute.value]))).toEqual({
    id: 'studioEmbed',
    action: 'createCase',
    casetypeid: 'MyOrg-Claims-Work-Claim',
    appalias: 'claims-app',
    pegaserverurl: 'https://pega.example/prweb',
    clientid: '55781676112059009508',
    redirecturi: `${window.location.origin}/auth.html`,
    resumeonreload: 'false',
    deferload: 'true',
    themeid: 'pzBootes',
  });
  expect(load).toHaveBeenCalledTimes(1);

  // Pega's events drive the steps; a failed sign-in says why in plain words.
  await act(async () => { embed.dispatchEvent(new Event('embedready')); });
  expect(onPhase).toHaveBeenLastCalledWith('running');
  await act(async () => { embed.dispatchEvent(new Event('embedprocessingend')); });
  expect(onPhase).toHaveBeenLastCalledWith('done');
  const failed = Object.assign(new Event('embedauthfail'), { details: 'popup_blocked' });
  await act(async () => { embed.dispatchEvent(failed); });
  expect(screen.getByRole('alert').textContent).toMatch(/popup_blocked.*Allow pop-ups/);
});

test('review 2026-12-21: a case asked for before the reload waits for a click (a sign-in window needs one)', async () => {
  sessionStorage.setItem('constellation-studio.embed-pending', JSON.stringify({ action: 'createCase', caseTypeID: 'MyOrg-Next-Work-Case' }));
  const before = document.querySelectorAll('pega-embed').length;
  render(<WebEmbedRun config={parseWebEmbedConfig(raw)} raw={raw} runner={runner} caseType='' onPhase={jest.fn()} />);
  await act(async () => { await Promise.resolve(); });
  expect(screen.getByRole('status').textContent).toMatch(/click the button/);
  expect(document.querySelectorAll('pega-embed')).toHaveLength(before);
  expect(sessionStorage.getItem('constellation-studio.embed-pending')).toBeNull();
});
