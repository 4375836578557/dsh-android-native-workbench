/**
 * Host half of the Android native-app workbench.
 *
 * Owns project JSON files under the DSH Workspace and exposes the local bridge
 * used by the Client for project CRUD and export. Model sessions are not
 * created here; the Client connects them in the Workspace it shows.
 */
import { apply as applyRouter } from './host/router.js';
import { purgeExpiredTrash, resolveWorkspacePath, setWorkspacePath, workspacePath } from './host/store.js';

export const inject = ['webServer'];

export function apply(ctx) {
  /* Bind the machine's Workspace: env override, then the author's folder.
     Only when neither exists (a fresh machine) fall back to the Host working
     directory, read optionally so this plugin keeps its single webServer
     dependency. */
  if (workspacePath() === '') {
    try {
      setWorkspacePath(resolveWorkspacePath());
      if (workspacePath() === '') {
        const workingDirectory = typeof ctx.get === 'function' ? ctx.get('workingDirectory') : undefined;
        const fallback = workingDirectory && typeof workingDirectory.defaultDirectory === 'string'
          ? workingDirectory.defaultDirectory
          : '';
        if (fallback !== '') setWorkspacePath(fallback);
      }
    } catch (error) {
      /* the bridge reports an unbound Workspace with instructions instead */
    }
  }
  applyRouter(ctx);
  if (!globalThis.__awTrashPurgeTimer) {
    const timer = setInterval(() => purgeExpiredTrash(), 60 * 60 * 1000);
    if (typeof timer.unref === 'function') timer.unref();
    globalThis.__awTrashPurgeTimer = timer;
  }
}
