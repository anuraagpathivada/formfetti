import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SignInNeeded, signInUrlOf, waitForSignIn } from './setup-helper-client.ts';
import type { AuthoringCall } from './pega-setup.ts';

test('online runs wait for Pega’s sign-in, show its page, and continue once signed in (Set up and Explain alike)', async () => {
  let attempts = 0;
  const call: AuthoringCall = async () => { attempts += 1; if (attempts < 3) throw new SignInNeeded('https://pega.example/prweb/PRAuth'); return 'AppName: X'; };
  const shown: string[] = [];
  assert.equal(await waitForSignIn(call, url => shown.push(url), { every: 1 }), true);
  assert.deepEqual(shown, ['https://pega.example/prweb/PRAuth', 'https://pega.example/prweb/PRAuth', '']);
  const never: AuthoringCall = async () => { throw new SignInNeeded('https://pega.example/x'); };
  assert.equal(await waitForSignIn(never, () => {}, { tries: 2, every: 1 }), false);
  await assert.rejects(waitForSignIn(async () => { throw new Error('Java missing'); }, () => {}), /Java missing/, 'other failures are not a sign-in');
});

test('the sign-in link is only taken from the connected Pega server', () => {
  assert.equal(signInUrlOf('auth-required authorize-url: https://pega.example/prweb/PRAuth?x=1', 'https://pega.example/prweb'), 'https://pega.example/prweb/PRAuth?x=1');
  assert.equal(signInUrlOf('authorize-url: https://evil.example/login', 'https://pega.example/prweb'), '');
});
