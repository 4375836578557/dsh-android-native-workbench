/**
 * Local HTTP bridge for the Android native-app workbench.
 *
 *   GET  /x-android-native-workbench/projects        project list + workspace facts
 *   GET  /x-android-native-workbench/project?id=     one project
 *   GET  /x-android-native-workbench/config          fixed shared workspace paths
 *   POST /x-android-native-workbench/create          { title?, packageName? }
 *   POST /x-android-native-workbench/rename          { id, title }
 *   POST /x-android-native-workbench/delete          { id }
 *   GET  /x-android-native-workbench/flow?id=         seven-step artifact scan
 *   POST /x-android-native-workbench/save            { id, patch }
 *   POST /x-android-native-workbench/reset           { id } -> clear generated outputs
 *   POST /x-android-native-workbench/apk             { id } -> signed APK download
 *   POST /x-android-native-workbench/export          { id } -> base64 project package (secondary)
 *
 * No route creates a DSH Workspace and no route talks to a model.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  bumpProjectVersion, createProject, deleteProject, exportDirFor, getProject, listProjects, listTrash,
  patchProject, projectDir, projectSharePackage, publicProject, purgeTrashedProject, restoreProject,
  safeFileName, requireWorkspace, workspacePath,
} from './store.js';
import { resetBuild, scanFlow, signedApkFile } from './flow.js';
import { diagnose } from './doctor.js';

const ROUTE = '/x-android-native-workbench';
const MAX_JSON = 4 * 1024 * 1024;

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': body.length,
    'cache-control': 'no-store',
  });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_JSON) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const value = raw === '' ? {} : JSON.parse(raw);
        resolve(value && typeof value === 'object' && !Array.isArray(value) ? value : {});
      } catch (error) {
        reject(new Error('JSON 格式不正确'));
      }
    });
    req.on('error', reject);
  });
}

function stamp() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + '-' + pad(now.getHours()) + pad(now.getMinutes());
}

async function handle(req, res) {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  const target = url.pathname.replace(/\/+$/, '') || '/';
  const pathname = target === ROUTE || target.startsWith(ROUTE + '/')
    ? target
    : ROUTE + (target.startsWith('/') ? target : '/' + target);

  try {
    /* Self-diagnosis must answer even when no Workspace is bound. */
    if (req.method === 'GET' && pathname === ROUTE + '/doctor') {
      sendJson(res, 200, diagnose());
      return;
    }

    if (req.method === 'GET' && pathname === ROUTE + '/config') {
      sendJson(res, 200, {
        ok: true,
        workspace: workspacePath(),
        projectsDir: join(requireWorkspace(), '.android-native-workbench', 'projects'),
      });
      return;
    }

    if (req.method === 'GET' && pathname === ROUTE + '/projects') {
      sendJson(res, 200, { ok: true, workspace: workspacePath(), projects: listProjects() });
      return;
    }

    if (req.method === 'GET' && pathname === ROUTE + '/trash') {
      sendJson(res, 200, { ok: true, items: listTrash() });
      return;
    }

    if (req.method === 'GET' && pathname === ROUTE + '/project') {
      const project = getProject(url.searchParams.get('id') || '');
      if (project === null) {
        sendJson(res, 404, { ok: false, error: '找不到这个应用项目' });
        return;
      }
      sendJson(res, 200, { ok: true, project: publicProject(project) });
      return;
    }

    if (req.method === 'GET' && pathname === ROUTE + '/preview-page') {
      const project = getProject(url.searchParams.get('id') || '');
      if (project === null) {
        sendJson(res, 404, { ok: false, error: '找不到这个应用项目' });
        return;
      }
      const file = join(projectDir(project.id), 'preview.html');
      if (!existsSync(file)) {
        sendJson(res, 404, { ok: false, error: '这个项目还没有 preview.html' });
        return;
      }
      const html = readFileSync(file);
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'content-length': html.length,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(html);
      return;
    }

    if (req.method === 'GET' && pathname === ROUTE + '/flow') {
      const project = getProject(url.searchParams.get('id') || '');
      if (project === null) {
        sendJson(res, 404, { ok: false, error: '找不到这个应用项目' });
        return;
      }
      const flow = scanFlow(project);
      if (flow.ready && project.stage !== 'ready') patchProject(project.id, { stage: 'ready' });
      sendJson(res, 200, { ok: true, ...flow });
      return;
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: '只接受 GET 或 POST' });
      return;
    }

    if (pathname === ROUTE + '/create') {
      const body = await readJson(req);
      const project = createProject({
        title: typeof body.title === 'string' ? body.title : '',
        packageName: typeof body.packageName === 'string' ? body.packageName : '',
        requirements: typeof body.requirements === 'string' ? body.requirements : '',
      });
      sendJson(res, 200, { ok: true, project: publicProject(project), projects: listProjects() });
      return;
    }

    if (pathname === ROUTE + '/rename') {
      const body = await readJson(req);
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (title === '') {
        sendJson(res, 400, { ok: false, error: '名称不能为空' });
        return;
      }
      const project = patchProject(body.id, { title });
      if (project === null) {
        sendJson(res, 404, { ok: false, error: '找不到这个应用项目' });
        return;
      }
      sendJson(res, 200, { ok: true, project: publicProject(project), projects: listProjects() });
      return;
    }

    if (pathname === ROUTE + '/restore') {
      const body = await readJson(req);
      const project = restoreProject(body.id);
      if (project === null) {
        sendJson(res, 404, { ok: false, error: '项目已恢复或不存在' });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        project: publicProject(project),
        projects: listProjects(),
        trash: listTrash(),
      });
      return;
    }

    if (pathname === ROUTE + '/purge') {
      const body = await readJson(req);
      const ok = purgeTrashedProject(body.id);
      sendJson(res, ok ? 200 : 404, {
        ok,
        projects: listProjects(),
        trash: listTrash(),
        error: ok ? undefined : '回收站里找不到这个项目',
      });
      return;
    }

    if (pathname === ROUTE + '/delete') {
      const body = await readJson(req);
      const ok = deleteProject(body.id);
      sendJson(res, ok ? 200 : 404, {
        ok,
        projects: ok ? listProjects() : undefined,
        trash: ok ? listTrash() : undefined,
        error: ok ? undefined : '找不到这个应用项目',
      });
      return;
    }

    if (pathname === ROUTE + '/bump-version') {
      const body = await readJson(req);
      const result = bumpProjectVersion(body.id);
      if (!result.ok) {
        sendJson(res, 400, { ok: false, error: result.error });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        bumped: result.bumped === true,
        versionCode: result.project.versionCode,
        versionName: result.project.versionName,
        project: publicProject(result.project),
        projects: listProjects(),
      });
      return;
    }

    if (pathname === ROUTE + '/save') {
      const body = await readJson(req);
      const project = patchProject(body.id, body.patch && typeof body.patch === 'object' ? body.patch : {});
      if (project === null) {
        sendJson(res, 404, { ok: false, error: '找不到这个应用项目' });
        return;
      }
      sendJson(res, 200, { ok: true, project: publicProject(project), projects: listProjects() });
      return;
    }

    if (pathname === ROUTE + '/reset') {
      const body = await readJson(req);
      const current = getProject(body.id);
      if (current === null) {
        sendJson(res, 404, { ok: false, error: '找不到这个应用项目' });
        return;
      }
      const reset = patchProject(current.id, { flowStartedAt: 0, stage: 'draft' });
      const project = reset === null ? current : reset;
      const flow = resetBuild(project);
      sendJson(res, 200, { ok: true, project: publicProject(project), projects: listProjects(), flow });
      return;
    }

    if (pathname === ROUTE + '/apk') {
      const body = await readJson(req);
      const project = getProject(body.id);
      if (project === null) {
        sendJson(res, 404, { ok: false, error: '找不到这个应用项目' });
        return;
      }
      const apk = signedApkFile(project);
      if (apk === null) {
        sendJson(res, 422, { ok: false, error: '还没有签名完成的 APK；请先完成步骤 7' });
        return;
      }
      /* Keep a visible APK copy in the shared workspace, not only in the
         hidden build folder; failures here must not block the download. */
      let savedPath = '';
      try {
        const dir = join(requireWorkspace(), 'apk-exports');
        mkdirSync(dir, { recursive: true });
        savedPath = join(dir, apk.fileName);
        copyFileSync(apk.path, savedPath);
      } catch (error) {
        savedPath = '';
      }
      const bytes = readFileSync(apk.path);
      sendJson(res, 200, {
        ok: true,
        fileName: apk.fileName,
        path: apk.path,
        savedPath,
        relative: apk.relative,
        bytes: bytes.length,
        base64: bytes.toString('base64'),
      });
      return;
    }

    if (pathname === ROUTE + '/export') {
      const body = await readJson(req);
      const project = getProject(body.id);
      if (project === null) {
        sendJson(res, 404, { ok: false, error: '找不到这个应用项目' });
        return;
      }
      const fallback = project.title + '-' + stamp() + '.android-workbench.json';
      let fileName = safeFileName(typeof body.name === 'string' ? body.name : '', fallback);
      if (!/\.json$/i.test(fileName)) fileName = fileName.replace(/\.[^.]*$/, '') + '.android-workbench.json';
      const payload = projectSharePackage(project);
      const text = JSON.stringify(payload, null, 2);
      const dir = exportDirFor(project.id);
      const targetPath = join(dir, fileName);
      writeFileSync(targetPath, text, 'utf8');
      const bytes = readFileSync(targetPath);
      sendJson(res, 200, {
        ok: true,
        fileName,
        path: targetPath,
        projectDir: projectDir(project.id),
        bytes: bytes.length,
        base64: bytes.toString('base64'),
      });
      return;
    }

    sendJson(res, 404, { ok: false, error: '未知操作' });
  } catch (error) {
    sendJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) });
  }
}

export function apply(ctx) {
  ctx.effect(
    () => ctx.webServer.register({ kind: 'prefix', path: ROUTE, handler: handle }),
    'android-native-workbench: bridge route',
  );
}
