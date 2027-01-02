// Last line of defence: a render error shows a recovery screen instead of a blank page. Designs are already saved
// in this browser on every change, so reloading is safe; the export button saves a copy of the open design first.
import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { scopedKey } from './scope';

/** A file of an older studio version is gone (a new version was released while this page was open). */
export const isStaleVersion = (error: unknown) => /dynamically imported module|Importing a module script failed|error loading dynamically imported|Unable to preload CSS/i.test(error instanceof Error ? error.message : String(error));

/** Reloads into the current version, at most once a minute (so a real outage cannot cause a reload loop). */
export function reloadForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem('constellation-studio.version-reload') ?? 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem('constellation-studio.version-reload', String(Date.now()));
  } catch { return false; }
  window.location.reload();
  return true;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    if (isStaleVersion(error) && reloadForNewVersion()) return;
    console.error('Formfetti crashed', error, info.componentStack);
  }
  exportCurrent = () => {
    try {
      const id = localStorage.getItem(scopedKey('current'));
      const json = id && localStorage.getItem(scopedKey(`design.${id}`));
      if (!json) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      link.download = 'design-backup.json';
      link.click();
    } catch { /* nothing to export */ }
  };
  render() {
    if (!this.state.error) return this.props.children;
    if (isStaleVersion(this.state.error)) return <div role="alert" style={{ maxWidth: 560, margin: '12vh auto', padding: 24, fontFamily: 'system-ui, sans-serif', lineHeight: 1.5 }}>
      <h1 style={{ fontSize: 22, margin: '0 0 8px' }}>A new version of the studio is available</h1>
      <p>The studio was updated while this page was open. Reload to continue; your work is saved.</p>
      <p><button onClick={() => window.location.reload()} style={{ padding: '8px 14px' }}>Reload the studio</button></p>
    </div>;
    return <div role="alert" style={{ maxWidth: 560, margin: '12vh auto', padding: 24, fontFamily: 'system-ui, sans-serif', lineHeight: 1.5 }}>
      <h1 style={{ fontSize: 22, margin: '0 0 8px' }}>Something went wrong in the studio</h1>
      <p>Your designs are saved in this browser. Download a backup of the open design, then reload. If the same design keeps failing, open another one from My designs.</p>
      <pre style={{ whiteSpace: 'pre-wrap', background: '#f4f4f5', padding: 12, borderRadius: 8, fontSize: 12 }}>{this.state.error.message}</pre>
      <p style={{ display: 'flex', gap: 8 }}>
        <button onClick={this.exportCurrent} style={{ padding: '8px 14px' }}>Download design backup</button>
        <button onClick={() => window.location.reload()} style={{ padding: '8px 14px' }}>Reload the studio</button>
      </p>
    </div>;
  }
}
