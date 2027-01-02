// Server-side (dev server) storage for the Anthropic API key. Never imported by browser code.
// macOS: the login Keychain (via /usr/bin/security, the key is passed on stdin, never on the command line).
// Windows: encrypted with DPAPI for the current Windows user (PowerShell ConvertFrom-SecureString, value passed in the
// child's environment), stored in %APPDATA%.
// Other systems: a file only the current user can read (mode 0600) in ~/.config.
// An ANTHROPIC_API_KEY environment variable (or .env.local) is used when nothing is stored, and is read-only.
import { spawn } from 'node:child_process';
import { promises as fsp } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** 'browser': the online studio, where each person's key stays in their own browser (src/ai-key-browser.ts). */
export type SecretBackend = 'browser' | 'keychain' | 'dpapi' | 'file';
export type KeySource = SecretBackend | 'env' | 'none';
export interface RunResult { code: number; stdout: string; stderr: string }
/** `env` adds variables for the child; a variable set to undefined is removed. */
export type Runner = (command: string, args: string[], input?: string, env?: Record<string, string | undefined>) => Promise<RunResult>;
export interface FileSystem {
  readFile(file: string): Promise<string>;
  writeFile(file: string, data: string): Promise<void>;
  remove(file: string): Promise<void>;
}

const SERVICE = 'constellation-studio';
const ACCOUNT = 'anthropic-api-key';
/** Anthropic API keys: "sk-ant-" then letters, digits, "-" and "_". The strict pattern also makes the key safe to quote below. */
export const API_KEY = /^sk-ant-[A-Za-z0-9_-]{20,300}$/;
export const keyHint = (key: string) => `sk-ant-…${key.slice(-4)}`;

const childEnv = (extra: Record<string, string | undefined>) => {
  const merged: Record<string, string | undefined> = { ...process.env, ...extra };
  for (const [name, value] of Object.entries(merged)) if (value === undefined) delete merged[name];
  return merged as NodeJS.ProcessEnv;
};
export const runCommand: Runner = (command, args, input, env) => new Promise(resolve => {
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, ...(env ? { env: childEnv(env) } : {}) });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  child.stderr.on('data', chunk => { stderr += chunk; });
  child.on('error', error => resolve({ code: -1, stdout, stderr: error.message }));
  child.on('close', code => resolve({ code: code ?? -1, stdout, stderr }));
  child.stdin.end(input ?? '');
});

const nodeFs: FileSystem = {
  readFile: file => fsp.readFile(file, 'utf8'),
  async writeFile(file, data) {
    await fsp.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    await fsp.writeFile(file, data, { mode: 0o600 });
    await fsp.chmod(file, 0o600).catch(() => undefined);
  },
  remove: file => fsp.rm(file, { force: true }),
};
const missing = (error: unknown) => (error as { code?: string })?.code === 'ENOENT';

export interface SecretStore {
  backend: SecretBackend;
  /** Where the key is kept, for the settings screen. */
  location: string;
  get(): Promise<string | null>;
  set(key: string): Promise<void>;
  remove(): Promise<void>;
}

export function createSecretStore(options: { platform?: NodeJS.Platform; run?: Runner; fs?: FileSystem; home?: string; appData?: string } = {}): SecretStore {
  const platform = options.platform ?? process.platform;
  const run = options.run ?? runCommand;
  const fs = options.fs ?? nodeFs;
  const home = options.home ?? os.homedir();
  const check = (key: string) => { if (!API_KEY.test(key)) throw new Error('That does not look like an Anthropic API key (it starts with sk-ant-).'); };

  if (platform === 'darwin') return {
    backend: 'keychain',
    location: 'macOS Keychain (login), item "constellation-studio"',
    async get() {
      const result = await run('/usr/bin/security', ['find-generic-password', '-s', SERVICE, '-a', ACCOUNT, '-w']);
      if (result.code === 44) return null; // item not found
      if (result.code !== 0) throw new Error(`Could not read the Keychain (${result.code}).`);
      const key = result.stdout.trim();
      return API_KEY.test(key) ? key : null;
    },
    async set(key) {
      check(key);
      // `security -i` reads the command from stdin, so the key never appears in the process list.
      const result = await run('/usr/bin/security', ['-i'], `add-generic-password -U -s "${SERVICE}" -a "${ACCOUNT}" -l "Formfetti - Anthropic API key" -w "${key}"\n`);
      if (result.code !== 0 || /error|returned -?\d/i.test(result.stderr)) throw new Error('Could not save the key in the Keychain.');
      // Read it back: only report "saved" when the Keychain really holds this key.
      if (await this.get() !== key) throw new Error('Could not save the key in the Keychain (it could not be read back).');
    },
    async remove() {
      const result = await run('/usr/bin/security', ['delete-generic-password', '-s', SERVICE, '-a', ACCOUNT]);
      if (result.code !== 0 && result.code !== 44) throw new Error('Could not remove the key from the Keychain.');
    },
  };

  if (platform === 'win32') {
    const file = path.win32.join(options.appData ?? process.env.APPDATA ?? path.win32.join(home, 'AppData', 'Roaming'), 'constellation-studio', 'anthropic-api-key.dpapi');
    // Full path: a bare "powershell.exe" could be resolved from the current folder first on Windows.
    const exe = path.win32.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    // The value goes in an environment variable of this one child process: never on the command line, and unlike
    // $input (stdin) it reads reliably on every Windows host (stdin came back empty on GitHub's Windows runners).
    // PSModulePath is dropped: started from PowerShell 7 (or GitHub's runner), it points Windows PowerShell 5.1 at
    // PowerShell 7's modules and ConvertTo-SecureString "could not be loaded".
    const powershell = (script: string, value: string) => run(exe, ['-NoProfile', '-NonInteractive', '-Command', script], '', { STUDIO_SECRET_VALUE: value, PSModulePath: undefined });
    return {
      backend: 'dpapi',
      location: `${file} (encrypted for your Windows account)`,
      async get() {
        let encrypted: string;
        try { encrypted = (await fs.readFile(file)).trim(); } catch (error) { if (missing(error)) return null; throw error; }
        if (!encrypted) return null;
        // Only cmdlets, $input and PSCredential: these also work in Constrained Language Mode (AppLocker/WDAC laptops).
        const result = await powershell("$s = $env:STUDIO_SECRET_VALUE.Trim() | ConvertTo-SecureString; (New-Object System.Management.Automation.PSCredential('studio', $s)).GetNetworkCredential().Password", encrypted);
        const key = result.stdout.trim();
        if (result.code !== 0 || !API_KEY.test(key)) throw new Error('Could not decrypt the stored key. Save it again in AI settings.');
        return key;
      },
      async set(key) {
        check(key);
        const result = await powershell('$env:STUDIO_SECRET_VALUE.Trim() | ConvertTo-SecureString -AsPlainText -Force | ConvertFrom-SecureString', key);
        const encrypted = result.stdout.trim();
        if (result.code !== 0 || !/^[0-9a-f]+$/i.test(encrypted)) throw new Error('Could not encrypt the key with Windows DPAPI (PowerShell may be restricted on this PC). Set ANTHROPIC_API_KEY in .env.local instead.');
        await fs.writeFile(file, encrypted);
      },
      remove: () => fs.remove(file),
    };
  }

  const file = path.posix.join(process.env.XDG_CONFIG_HOME || path.posix.join(home, '.config'), 'constellation-studio', 'anthropic-api-key');
  return {
    backend: 'file',
    location: `${file} (readable only by you)`,
    async get() {
      try { const key = (await fs.readFile(file)).trim(); return API_KEY.test(key) ? key : null; }
      catch (error) { if (missing(error)) return null; throw error; }
    },
    async set(key) { check(key); await fs.writeFile(file, key); },
    remove: () => fs.remove(file),
  };
}
