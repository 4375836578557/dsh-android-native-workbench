/**
 * Project store for the Android native-app workbench.
 *
 * One folder per app project under the shared workspace:
 *   D:\新建文件夹\.android-native-workbench\projects\<id>\
 *     project.json   editable project state
 *     exports\       exported project packages
 *
 * No DSH Workspace is registered or renamed here. Sessions created by the
 * workbench belong to the existing D:\新建文件夹 Workspace, and project files
 * simply live inside that same folder.
 */
import {
  existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { removeTree } from './fs-utils.js';

export const SCHEMA = 1;
export const MAX_TITLE = 80;
export const MAX_TEXT = 6000;
export const TRASH_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

/*
 * The workbench keeps one project folder per app inside the DSH Workspace it
 * runs in. The binding is resolved at start-up, in order: the
 * DSH_ANDROID_NATIVE_WORKSPACE override, the author's D:\新建文件夹 Workspace
 * when that folder exists on this machine, and otherwise the Host's working
 * directory, which index.js supplies. No absolute path is baked in.
 */
const LEGACY_WORKSPACE = 'D:\\新建文件夹';
let workspaceRoot = '';

function existingDirectory(value) {
  if (typeof value !== 'string' || value.trim() === '') return '';
  const target = value.trim().replace(/[\\/]+$/, '');
  try {
    return statSync(target).isDirectory() ? target : '';
  } catch (error) {
    return '';
  }
}

/** The machine's default binding, without the Host working-directory fallback. */
export function resolveWorkspacePath() {
  return existingDirectory(process.env.DSH_ANDROID_NATIVE_WORKSPACE) || existingDirectory(LEGACY_WORKSPACE);
}

/** Bind the workbench to an absolute, existing directory; '' clears it. */
export function setWorkspacePath(value) {
  workspaceRoot = existingDirectory(value);
  return workspaceRoot;
}

export function workspacePath() {
  return workspaceRoot;
}

export function requireWorkspace() {
  if (workspaceRoot === '') {
    throw new Error('工作台还没有绑定工作区：请在 DSH 里打开一个工作区后再使用工作台');
  }
  return workspaceRoot;
}

setWorkspacePath(resolveWorkspacePath());

const APP_TYPES = ['应用', '工具', '内容', '社交', '效率', '游戏', '其他'];
const STAGES = ['draft', 'defined', 'building', 'review', 'ready'];
const CARD_KINDS = ['brief', 'start', 'note', 'export'];

export function rootDir() {
  const base = process.env.DSH_ANDROID_NATIVE_WORKBENCH_ROOT;
  if (typeof base === 'string' && base !== '') return base;
  return join(requireWorkspace(), '.android-native-workbench');
}

export function projectsDir() {
  return join(rootDir(), 'projects');
}

export function projectDir(id) {
  return join(projectsDir(), id);
}

export function exportsDir(id) {
  return join(projectDir(id), 'exports');
}

export function trashDir() {
  return join(rootDir(), 'trash');
}

function trashMetaPath(id) {
  return join(trashDir(), id, '.trash-meta.json');
}

function readTrashMeta(id) {
  try {
    const value = JSON.parse(readFileSync(trashMetaPath(id), 'utf8'));
    return value && typeof value === 'object' ? value : null;
  } catch (error) {
    return null;
  }
}

export function isId(value) {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9-]{5,44}$/.test(value);
}

export function newId() {
  return 'app-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
}

function text(value, max) {
  return typeof value === 'string' ? value.replace(/\u0000/g, '').slice(0, max) : '';
}

function oneLine(value, max) {
  return text(value, max).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

export function validPackageName(value) {
  if (typeof value !== 'string' || value.length > 120) return false;
  const parts = value.split('.');
  if (parts.length < 2) return false;
  return parts.every((part) => /^[a-z][a-z0-9_]{0,38}$/.test(part));
}

export function cleanPackage(value, fallback) {
  const candidate = oneLine(value, 120).toLowerCase();
  return validPackageName(candidate) ? candidate : fallback;
}

function cleanScreens(input, fallback = []) {
  const list = Array.isArray(input) ? input.slice(0, 8) : [];
  const rows = list.map((item, index) => ({
    id: oneLine(item && item.id, 30).replace(/[^a-z0-9-]/gi, '') || 'screen-' + (index + 1),
    title: oneLine(item && item.title, 40) || '页面 ' + (index + 1),
    kind: ['home', 'list', 'detail', 'profile', 'settings', 'custom'].includes(item && item.kind)
      ? item.kind
      : 'custom',
  })).filter((item) => item.id !== '');
  return rows.length > 0 ? rows : fallback;
}

function cleanCards(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(-200).map((card) => ({
    id: oneLine(card && card.id, 44) || 'card-' + Math.random().toString(36).slice(2, 8),
    at: Number.isFinite(card && card.at) ? Math.floor(card.at) : Date.now(),
    kind: CARD_KINDS.includes(card && card.kind) ? card.kind : 'note',
    text: text(card && card.text, 3000),
    state: card && card.state === 'failed' ? 'failed' : 'sent',
  }));
}

export function defaultScreens() {
  return [
    { id: 'home', title: '首页', kind: 'home' },
    { id: 'explore', title: '发现', kind: 'list' },
    { id: 'profile', title: '我的', kind: 'profile' },
  ];
}

export function blankProject(id, title, packageName) {
  const now = Date.now();
  return {
    schema: SCHEMA,
    id,
    title: oneLine(title, MAX_TITLE) || '未命名安卓应用',
    packageName: cleanPackage(packageName, 'com.dsh.app' + id.replace(/[^a-z0-9]/g, '').slice(-5)),
    versionName: '1.0.0',
    versionCode: 1,
    versionBumpedFor: 0,
    appType: '应用',
    brief: '',
    audience: '',
    style: '淡蓝亮色',
    screens: defaultScreens(),
    minSdk: 21,
    requirements: '',
    flowStartedAt: 0,
    stage: 'draft',
    cards: [],
    sessionId: '',
    createdAt: now,
    updatedAt: now,
  };
}

export function publicProject(project) {
  return {
    id: project.id,
    title: project.title,
    packageName: project.packageName,
    versionName: project.versionName,
    versionCode: project.versionCode,
    appType: project.appType,
    brief: project.brief,
    audience: project.audience,
    style: project.style,
    screens: project.screens,
    minSdk: project.minSdk,
    requirements: project.requirements || '',
    flowStartedAt: project.flowStartedAt,
    stage: project.stage,
    cards: project.cards,
    sessionId: project.sessionId,
    dir: projectDir(project.id),
    workspace: workspacePath(),
    dataRoot: rootDir(),
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

function readProjectFile(id) {
  try {
    const raw = readFileSync(join(projectDir(id), 'project.json'), 'utf8');
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object') return null;
    return normalize(value, id);
  } catch (error) {
    return null;
  }
}

export function normalize(value, id) {
  const fallbackPackage = 'com.dsh.app' + id.replace(/[^a-z0-9]/g, '').slice(-5);
  return {
    schema: SCHEMA,
    id,
    title: oneLine(value.title, MAX_TITLE) || '未命名安卓应用',
    packageName: cleanPackage(value.packageName, fallbackPackage),
    versionName: /^[0-9]+(?:\.[0-9]+){1,3}$/.test(text(value.versionName, 20))
      ? text(value.versionName, 20)
      : '1.0.0',
    versionCode: Number.isInteger(Number(value.versionCode)) && Number(value.versionCode) >= 1
      ? Number(value.versionCode)
      : 1,
    versionBumpedFor: Number.isFinite(value.versionBumpedFor) && Number(value.versionBumpedFor) > 0
      ? Math.floor(Number(value.versionBumpedFor))
      : 0,
    appType: APP_TYPES.includes(value.appType) ? value.appType : '应用',
    brief: text(value.brief, MAX_TEXT),
    audience: text(value.audience, 400),
    style: oneLine(value.style, 80) || '淡蓝亮色',
    screens: cleanScreens(value.screens, defaultScreens()),
    minSdk: Number.isInteger(Number(value.minSdk)) && Number(value.minSdk) >= 1 && Number(value.minSdk) <= 99
      ? Number(value.minSdk)
      : 21,
    requirements: text(value.requirements, 1200),
    flowStartedAt: Number.isFinite(value.flowStartedAt) && Number(value.flowStartedAt) > 0
      ? Math.floor(Number(value.flowStartedAt))
      : 0,
    stage: STAGES.includes(value.stage) ? value.stage : 'draft',
    cards: cleanCards(value.cards),
    sessionId: oneLine(value.sessionId, 120),
    createdAt: Number.isFinite(value.createdAt) ? value.createdAt : Date.now(),
    updatedAt: Number.isFinite(value.updatedAt) ? value.updatedAt : Date.now(),
  };
}

export function writeProject(project) {
  const dir = projectDir(project.id);
  mkdirSync(dir, { recursive: true });
  const target = join(dir, 'project.json');
  const temp = target + '.' + Math.random().toString(36).slice(2, 8) + '.tmp';
  writeFileSync(temp, JSON.stringify(project, null, 2), 'utf8');
  renameSync(temp, target);
  return project;
}

export function listProjects() {
  purgeExpiredTrash();
  const base = projectsDir();
  if (!existsSync(base)) return [];
  const rows = [];
  for (const name of readdirSync(base)) {
    if (!isId(name)) continue;
    const project = readProjectFile(name);
    if (project === null) continue;
    rows.push({
      id: project.id,
      title: project.title,
      packageName: project.packageName,
      versionName: project.versionName,
      versionCode: project.versionCode,
      appType: project.appType,
      minSdk: project.minSdk,
      flowStartedAt: project.flowStartedAt,
      stage: project.stage,
      screenCount: project.screens.length,
      sessionId: project.sessionId,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
    });
  }
  rows.sort((a, b) => b.updatedAt - a.updatedAt);
  return rows;
}

export function getProject(id) {
  return isId(id) ? readProjectFile(id) : null;
}

export function createProject(input) {
  const id = newId();
  const project = blankProject(
    id,
    typeof input === 'string' ? input : input && input.title,
    typeof input === 'object' && input ? input.packageName : '',
  );
  if (input && typeof input === 'object' && typeof input.requirements === 'string') {
    project.requirements = text(input.requirements, 1200);
  }
  writeProject(project);
  return project;
}

export function patchProject(id, patch) {
  const current = getProject(id);
  if (current === null) return null;
  const next = { ...current };
  if (patch && typeof patch.title === 'string') {
    const title = oneLine(patch.title, MAX_TITLE);
    if (title !== '') next.title = title;
  }
  if (patch && typeof patch.packageName === 'string') {
    if (validPackageName(patch.packageName)) next.packageName = patch.packageName;
  }
  if (patch && typeof patch.versionName === 'string' && /^[0-9]+(?:\.[0-9]+){1,3}$/.test(patch.versionName)) {
    next.versionName = patch.versionName;
  }
  if (patch && patch.versionCode !== undefined) {
    const code = Number(patch.versionCode);
    if (Number.isInteger(code) && code >= 1) next.versionCode = code;
  }
  if (patch && patch.versionBumpedFor !== undefined) {
    const marker = Number(patch.versionBumpedFor);
    next.versionBumpedFor = Number.isFinite(marker) && marker > 0 ? Math.floor(marker) : 0;
  }
  if (patch && APP_TYPES.includes(patch.appType)) next.appType = patch.appType;
  if (patch && typeof patch.brief === 'string') next.brief = text(patch.brief, MAX_TEXT);
  if (patch && typeof patch.audience === 'string') next.audience = text(patch.audience, 400);
  if (patch && typeof patch.style === 'string') next.style = oneLine(patch.style, 80) || '淡蓝亮色';
  if (patch && patch.screens !== undefined) next.screens = cleanScreens(patch.screens, current.screens);
  if (patch && patch.minSdk !== undefined) {
    const minSdk = Number(patch.minSdk);
    if (Number.isInteger(minSdk) && minSdk >= 1 && minSdk <= 99) next.minSdk = minSdk;
  }
  if (patch && typeof patch.requirements === 'string') next.requirements = text(patch.requirements, 1200);
  if (patch && patch.flowStartedAt !== undefined) {
    const startedAt = Number(patch.flowStartedAt);
    next.flowStartedAt = Number.isFinite(startedAt) && startedAt > 0 ? Math.floor(startedAt) : 0;
  }
  if (patch && STAGES.includes(patch.stage)) next.stage = patch.stage;
  if (patch && patch.cards !== undefined) next.cards = cleanCards(patch.cards);
  if (patch && typeof patch.sessionId === 'string') next.sessionId = oneLine(patch.sessionId, 120);
  next.updatedAt = Date.now();
  writeProject(next);
  return next;
}

function nextVersionName(value) {
  const parts = String(value || '1.0.0').split('.').map((part) => Number.parseInt(part, 10));
  const numbers = parts.filter((part) => Number.isInteger(part) && part >= 0);
  if (numbers.length < 2) return '1.0.1';
  while (numbers.length < 3) numbers.push(0);
  numbers[numbers.length - 1] += 1;
  return numbers.join('.');
}

function replaceManifestVersion(xml, versionCode, versionName) {
  const setAttribute = (source, name, value) => {
    const pattern = new RegExp('android:' + name + '\\s*=\\s*(?:"[^"]*"|\'[^\']*\')');
    if (pattern.test(source)) return source.replace(pattern, 'android:' + name + '="' + value + '"');
    return source.replace(/<manifest\b([^>]*)>/, (whole, attrs) => (
      '<manifest' + attrs + ' android:' + name + '="' + value + '">'
    ));
  };
  let next = setAttribute(xml, 'versionCode', versionCode);
  next = setAttribute(next, 'versionName', versionName);
  return next;
}

/**
 * Advance the app version once per build round, before aapt compiles the
 * manifest. versionBumpedFor makes the operation idempotent for one round.
 */
export function bumpProjectVersion(id) {
  const project = getProject(id);
  if (project === null) return { ok: false, error: '找不到这个应用项目' };
  if (!project.flowStartedAt) return { ok: false, error: '这个项目还没有开始构建' };
  if (project.versionBumpedFor === project.flowStartedAt) {
    return { ok: true, bumped: false, project };
  }
  const manifest = join(projectDir(id), 'AndroidManifest.xml');
  if (!existsSync(manifest)) return { ok: false, error: 'AndroidManifest.xml 还不存在' };
  let xml;
  try {
    xml = readFileSync(manifest, 'utf8');
  } catch (error) {
    return { ok: false, error: '读取 AndroidManifest.xml 失败' };
  }
  const manifestCode = Number((xml.match(/android:versionCode\s*=\s*"(\d+)"/) || [])[1] || 0);
  const nextCode = Math.max(Number(project.versionCode) || 1, manifestCode || 0) + 1;
  const nextName = nextVersionName(project.versionName);
  try {
    writeFileSync(manifest, replaceManifestVersion(xml, nextCode, nextName), 'utf8');
  } catch (error) {
    return { ok: false, error: '写入 AndroidManifest.xml 版本号失败' };
  }
  const updated = patchProject(id, {
    versionCode: nextCode,
    versionName: nextName,
    versionBumpedFor: project.flowStartedAt,
  });
  if (updated === null) return { ok: false, error: '保存版本号失败' };
  return { ok: true, bumped: true, project: updated, versionCode: nextCode, versionName: nextName };
}

export function purgeExpiredTrash(now = Date.now()) {
  const base = trashDir();
  if (!existsSync(base)) return;
  for (const id of readdirSync(base)) {
    if (!isId(id)) continue;
    const meta = readTrashMeta(id);
    let deletedAt = meta && Number.isFinite(meta.deletedAt) ? meta.deletedAt : 0;
    if (deletedAt <= 0) {
      try { deletedAt = statSync(join(base, id)).mtimeMs; } catch (error) { deletedAt = now; }
    }
    if (now - deletedAt >= TRASH_RETENTION_MS) removeTree(join(base, id));
  }
}

export function listTrash() {
  purgeExpiredTrash();
  const base = trashDir();
  if (!existsSync(base)) return [];
  const now = Date.now();
  const rows = [];
  for (const id of readdirSync(base)) {
    if (!isId(id)) continue;
    const meta = readTrashMeta(id);
    let project = null;
    try {
      project = JSON.parse(readFileSync(join(base, id, 'project.json'), 'utf8'));
    } catch (error) {
      project = null;
    }
    const deletedAt = meta && Number.isFinite(meta.deletedAt)
      ? meta.deletedAt
      : (() => {
        try { return statSync(join(base, id)).mtimeMs; } catch (error) { return now; }
      })();
    const expiresAt = deletedAt + TRASH_RETENTION_MS;
    rows.push({
      id,
      title: (meta && meta.title) || (project && project.title) || '未命名应用',
      packageName: (meta && meta.packageName) || (project && project.packageName) || '',
      deletedAt,
      expiresAt,
      daysLeft: Math.max(0, Math.ceil((expiresAt - now) / 86400000)),
    });
  }
  rows.sort((left, right) => right.deletedAt - left.deletedAt);
  return rows;
}

export function restoreProject(id) {
  if (!isId(id)) return null;
  const source = join(trashDir(), id);
  if (!existsSync(source)) return null;
  const target = projectDir(id);
  if (existsSync(target)) return null;
  try {
    renameSync(source, target);
    try { unlinkSync(join(target, '.trash-meta.json')); } catch (error) { /* ignore */ }
    return getProject(id);
  } catch (error) {
    return null;
  }
}

export function purgeTrashedProject(id) {
  if (!isId(id)) return false;
  const target = join(trashDir(), id);
  if (!existsSync(target)) return false;
  removeTree(target);
  return !existsSync(target);
}

export function deleteProject(id) {
  if (!isId(id)) return false;
  const dir = projectDir(id);
  if (!existsSync(dir)) return false;
  const project = readProjectFile(id);
  mkdirSync(trashDir(), { recursive: true });
  const target = join(trashDir(), id);
  if (existsSync(target)) removeTree(target);
  try {
    renameSync(dir, target);
    writeFileSync(trashMetaPath(id), JSON.stringify({
      id,
      title: project ? project.title : '未命名应用',
      packageName: project ? project.packageName : '',
      deletedAt: Date.now(),
    }, null, 2), 'utf8');
    return true;
  } catch (error) {
    return false;
  }
}

export function safeFileName(raw, fallback) {
  const base = String(raw || '').split(/[\\/]/).pop() || '';
  const cleaned = base
    .replace(/[\u0000-\u001f<>:"|?*]/g, '')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 90);
  return cleaned === '' ? fallback : cleaned;
}

export function exportDirFor(id) {
  const dir = exportsDir(id);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Human-readable project brief included in exports and used by the Client. */
export function projectMarkdown(project) {
  const lines = [
    '# ' + project.title,
    '',
    '- 包名：' + project.packageName,
    '- 版本：' + project.versionName,
    '- 类型：' + project.appType,
    '- 风格：' + project.style,
    '- 状态：' + project.stage,
    '- 工作区：' + workspacePath(),
    '- 项目目录：' + projectDir(project.id),
    '',
    '## 一句话定位',
    project.brief || '（未填写）',
    '',
    '## 目标用户',
    project.audience || '（未填写）',
    '',
    '## 页面',
    ...project.screens.map((screen, index) => (index + 1) + '. ' + screen.title + '（' + screen.kind + '）'),
    '',
    '## 说明',
    '由安卓原生应用工作台导出。工作台只管理项目资料和界面预览，不包含真实 Android 运行环境。',
    '',
  ];
  return lines.join('\n');
}

export function projectSharePackage(project) {
  return {
    format: 'dsh.android-native-workbench',
    schema: SCHEMA,
    exportedAt: new Date().toISOString(),
    workspace: workspacePath(),
    project: {
      ...project,
      dir: projectDir(project.id),
    },
    markdown: projectMarkdown(project),
  };
}
