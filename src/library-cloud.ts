// Decisions on library components in a signed-in space go through the database (only the owner may make them, and
// the approved copy is frozen there): approve, ask for changes, and choose Publishers (supabase …_component_library.sql).
import { cloud, friendlyError } from './cloud';
import { activeSpace } from './scope';
import { syncNow, syncedRevision, unsynced } from './sync';

async function ready(id: string) {
  // The owner approves what the space has: send local changes first, then use that revision.
  if (unsynced(id)) await syncNow();
  const revision = syncedRevision(id);
  if (!revision) throw new Error('This component is not saved to the space yet. Wait for sync and try again.');
  return revision;
}

export async function approveInSpace(id: string, note = '') {
  const supabase = cloud();
  if (!supabase || !activeSpace()) throw new Error('Not signed in.');
  const revision = await ready(id);
  const { error } = await supabase.rpc('approve_component', { item: id, expected_revision: revision, note });
  if (error) throw new Error(friendlyError(error));
  await syncNow();
}

export async function rejectInSpace(id: string, note: string) {
  const supabase = cloud();
  if (!supabase || !activeSpace()) throw new Error('Not signed in.');
  await ready(id);
  const { error } = await supabase.rpc('reject_component', { item: id, note });
  if (error) throw new Error(friendlyError(error));
  await syncNow();
}

/** The owner makes a developer a Publisher (may publish designs with your own components to Pega), or not. */
export async function setPublisher(team: string, member: string, allowed: boolean) {
  const supabase = cloud();
  if (!supabase) throw new Error('Not signed in.');
  const { error } = await supabase.rpc('set_publisher', { team, member, allowed });
  if (error) throw new Error(friendlyError(error));
}
