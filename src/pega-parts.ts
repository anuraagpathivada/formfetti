// Pega's own components (Cosmos, the Constellation engine) are licensed "solely for use with Pegasystems Software". On the
// online studio, where anyone can have an account, what draws with them waits until the person has connected a Pega
// server once. The studio on your own computer has no such step. This is a reminder in the page; the lock is on the servers:
// publishing, the runner's files (server/runner-gate.ts) and its relay are refused without a registered Pega server.
import { listConnections } from './projects.ts';

export const NEEDS_PEGA = 'This uses Pega\'s own components, which are licensed for use with Pega software only. Connect to your Pega server once, then try again.';
export const needsPega = (hosted: boolean, connections = listConnections().length): boolean => hosted && connections === 0;
