/**
 * Self-diagnosis for the workbench bridge.
 *
 * Answers the questions a new installation runs into: is the Host half alive,
 * which Workspace is it bound to, does that folder exist and accept writes, and
 * is the project store readable. Read-only apart from one probe file.
 */
import { existsSync, mkdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { workspacePath } from './store.js';

function directoryState(target) {
  try {
    const stat = statSync(target);
    return { exists: true, directory: stat.isDirectory() };
  } catch (error) {
    return { exists: false, directory: false };
  }
}

/** Probe whether a folder accepts a small file; leaves nothing behind. */
function writable(target) {
  if (target === '' || !existsSync(target)) return false;
  const probe = join(target, '.aw-write-probe-' + process.pid);
  try {
    writeFileSync(probe, 'ok', 'utf8');
    unlinkSync(probe);
    return true;
  } catch (error) {
    try { unlinkSync(probe); } catch (cleanupError) { /* nothing to clean */ }
    return false;
  }
}

export function diagnose() {
  const workspace = workspacePath();
  const dataDir = workspace === '' ? '' : join(workspace, '.android-native-workbench');
  const projects = dataDir === '' ? '' : join(dataDir, 'projects');
  const workspaceState = directoryState(workspace);
  const canWrite = writable(workspace);
  const checks = [];

  checks.push({
    name: 'host-plugin',
    ok: true,
    detail: '工作台宿主插件已加载（能响应这个诊断请求）',
  });
  checks.push({
    name: 'workspace-bound',
    ok: workspace !== '',
    detail: workspace === ''
      ? '没有绑定工作区：设置环境变量 DSH_ANDROID_NATIVE_WORKSPACE 指向目标目录后重启 DSH，或在 DSH 里打开一个工作区'
      : '工作区：' + workspace,
  });
  checks.push({
    name: 'workspace-exists',
    ok: workspaceState.exists && workspaceState.directory,
    detail: workspaceState.exists
      ? (workspaceState.directory ? '工作区目录存在' : '路径存在但不是目录')
      : '工作区目录不存在：检查是否在另一台机器/另一个盘符，或设置 DSH_ANDROID_NATIVE_WORKSPACE',
  });
  checks.push({
    name: 'workspace-writable',
    ok: canWrite,
    detail: canWrite ? '工作区可写' : '工作区不可写：检查权限、只读盘或杀毒拦截',
  });
  /* The data folders are created lazily by the first project; an empty
     workspace is healthy, an unwritable one is not. */
  checks.push({
    name: 'data-dir',
    ok: canWrite,
    detail: existsSync(dataDir)
      ? '数据目录：' + dataDir
      : (canWrite ? '还没有数据目录：首次新建项目时自动创建' : '工作区不可用，无法创建数据目录'),
  });
  checks.push({
    name: 'projects-dir',
    ok: canWrite,
    detail: existsSync(projects)
      ? '项目目录：' + projects
      : (canWrite ? '还没有项目目录：首次新建项目时自动创建' : '工作区不可用，无法创建项目目录'),
  });
  checks.push({
    name: 'platform',
    ok: process.platform === 'win32',
    detail: process.platform === 'win32'
      ? 'Windows x64'
      : '当前平台 ' + process.platform + '：构建步骤需要 Windows 版 aapt/aidl/javac，界面可以打开但无法出包',
  });

  const failed = checks.filter((check) => check.ok !== true);
  return {
    ok: failed.length === 0,
    version: '2.1.0',
    workspace,
    dataDir,
    projectsDir: projects,
    checks,
    summary: failed.length === 0
      ? '工作台诊断通过：工作区已绑定、可写，数据目录正常。'
      : '工作台诊断发现 ' + failed.length + ' 个问题：' + failed.map((check) => check.name).join('、'),
    hint: failed.length === 0
      ? '构建步骤由「安卓 Java 工具链」插件提供；出包失败时让模型调用 android_toolchain_status 自检。'
      : '完整排查步骤见插件详情页的 docs/TROUBLESHOOTING.md。',
  };
}

/** Ensure the data folder exists; safe to call on every request. */
export function ensureDataDir() {
  const workspace = workspacePath();
  if (workspace === '') return false;
  try {
    mkdirSync(join(workspace, '.android-native-workbench', 'projects'), { recursive: true });
    return true;
  } catch (error) {
    return false;
  }
}
