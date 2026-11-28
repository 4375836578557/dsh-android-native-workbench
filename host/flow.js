/**
 * Filesystem-derived progress for the seven-step native Android build flow.
 *
 * The Client polls this snapshot. Steps are only marked done when their real
 * artifacts exist; no model-authored status file can fake a checkbox.
 */
import fs from 'node:fs';
import path from 'node:path';
import { projectDir, safeFileName } from './store.js';
import { removeTree } from './fs-utils.js';
import { readZip } from './zip.js';

const MAX_SCAN_FILES = 1200;

function existsFile(target) {
  try { return fs.statSync(target).isFile(); } catch (error) { return false; }
}

function existsDir(target) {
  try { return fs.statSync(target).isDirectory(); } catch (error) { return false; }
}

function relative(root, target) {
  return path.relative(root, target).replace(/\\/g, '/');
}

function walk(root, predicate, limit = MAX_SCAN_FILES) {
  const rows = [];
  if (!existsDir(root)) return rows;
  const visit = (directory, depth) => {
    if (rows.length >= limit || depth > 24) return;
    let entries;
    try {
      entries = fs.readdirSync(directory, { withFileTypes: true });
    } catch (error) {
      return;
    }
    for (const entry of entries) {
      if (rows.length >= limit) return;
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.gradle') continue;
      const full = path.join(directory, entry.name);
      let stat;
      try { stat = fs.lstatSync(full); } catch (error) { continue; }
      if (stat.isSymbolicLink()) continue;
      if (stat.isDirectory()) visit(full, depth + 1);
      else if (stat.isFile() && predicate(entry.name, full, stat)) rows.push({ full, stat });
    }
  };
  visit(root, 0);
  return rows;
}

function fileList(root, list) {
  return list.map((row) => relative(root, row.full)).sort();
}

function newest(root, list) {
  if (list.length === 0) return null;
  const rows = list.slice().sort((left, right) => right.stat.mtimeMs - left.stat.mtimeMs);
  return rows[0];
}

function dexLooksValid(target) {
  try {
    const fd = fs.openSync(target, 'r');
    const head = Buffer.alloc(4);
    fs.readSync(fd, head, 0, 4, 0);
    fs.closeSync(fd);
    return head.toString('latin1') === 'dex\n';
  } catch (error) {
    return false;
  }
}

const previewCache = new Map();

function previewText(value, max = 400) {
  return typeof value === 'string' ? value.replace(/\u0000/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function previewImage(value, projectRoot) {
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  if (raw === '') return '';
  if (/^data:image\/(?:png|jpe?g|gif|webp|svg\+xml);base64,/i.test(raw)) {
    return raw.length <= 1200 * 1024 ? raw : '';
  }
  if (/^https?:\/\//i.test(raw)) return raw.slice(0, 2000);
  const suffix = path.extname(raw).toLowerCase();
  const mime = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
  }[suffix];
  if (!mime) return '';
  const root = path.resolve(projectRoot);
  const target = path.resolve(root, raw.replace(/^[\\/]+/, ''));
  if (target !== root && !target.startsWith(root + path.sep)) return '';
  try {
    const stat = fs.statSync(target);
    if (!stat.isFile() || stat.size > 512 * 1024) return '';
    return 'data:' + mime + ';base64,' + fs.readFileSync(target).toString('base64');
  } catch (error) {
    return '';
  }
}

function manifestIcon(projectRoot) {
  const manifest = path.join(projectRoot, 'AndroidManifest.xml');
  let resource = '';
  try {
    const text = fs.readFileSync(manifest, 'utf8');
    const match = text.match(/<application\b[\s\S]*?android:icon="([^"]+)"/i);
    resource = match ? match[1] : '';
  } catch (error) {
    resource = '';
  }
  const folder = resource.startsWith('@mipmap/')
    ? 'mipmap'
    : resource.startsWith('@drawable/')
      ? 'drawable'
      : '';
  const name = /^@(?:drawable|mipmap)\/([A-Za-z0-9_]+)$/.exec(resource)?.[1] || '';
  const candidates = [];
  const dirs = folder === 'mipmap' ? ['mipmap', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi', 'drawable']
    : ['drawable', 'drawable-hdpi', 'drawable-xhdpi', 'drawable-xxhdpi', 'drawable-xxxhdpi', 'mipmap'];
  const names = name ? [name] : ['ic_launcher', 'app_icon'];
  for (const dir of dirs) {
    for (const base of names) {
      for (const ext of ['.png', '.webp', '.jpg', '.jpeg']) {
        candidates.push(path.join(projectRoot, 'res', dir, base + ext));
      }
    }
  }
  for (const candidate of candidates) {
    if (existsFile(candidate)) {
      const data = previewImage(candidate, projectRoot);
      if (data) return data;
    }
  }
  return '';
}

function previewItems(items, projectRoot) {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 20).map((item) => {
    if (typeof item === 'string') return { title: previewText(item, 160) };
    if (!item || typeof item !== 'object') return null;
    return {
      title: previewText(item.title, 160),
      subtitle: previewText(item.subtitle, 240),
      meta: previewText(item.meta, 120),
      value: previewText(item.value, 80),
      icon: previewText(item.icon, 8),
      image: previewImage(item.image, projectRoot),
      target: previewText(item.target, 40),
      body: previewText(item.body, 500),
    };
  }).filter((item) => item && (item.title || item.value || item.subtitle || item.image));
}

function normalizePreview(raw, projectRoot) {
  if (!raw || typeof raw !== 'object') return null;
  const screens = Array.isArray(raw.screens) ? raw.screens.slice(0, 8).map((screen, index) => {
    if (!screen || typeof screen !== 'object') return null;
    const hero = screen.hero && typeof screen.hero === 'object' ? screen.hero : null;
    const header = screen.header && typeof screen.header === 'object' ? screen.header : {};
    const sections = Array.isArray(screen.sections) ? screen.sections.slice(0, 8).map((section) => {
      if (!section || typeof section !== 'object') return null;
      const type = ['chips', 'list', 'grid', 'cards', 'paragraph'].includes(section.type) ? section.type : 'list';
      return {
        type,
        title: previewText(section.title, 120),
        subtitle: previewText(section.subtitle, 180),
        items: previewItems(section.items, projectRoot),
      };
    }).filter(Boolean) : [];
    return {
      id: previewText(screen.id, 40) || 'screen-' + (index + 1),
      label: previewText(screen.label, 20) || '页面 ' + (index + 1),
      icon: previewText(screen.icon, 8),
      header: {
        title: previewText(header.title, 120),
        subtitle: previewText(header.subtitle, 240),
        action: previewText(header.action, 20),
        actionTarget: previewText(header.actionTarget, 40),
      },
      hero: hero ? {
        eyebrow: previewText(hero.eyebrow, 120),
        value: previewText(hero.value, 60),
        caption: previewText(hero.caption, 240),
        description: previewText(hero.description, 500),
        icon: previewText(hero.icon, 8),
        image: previewImage(hero.image, projectRoot),
      } : null,
      sections,
      footer: previewText(screen.footer, 240),
    };
  }).filter(Boolean) : [];
  if (screens.length === 0) return null;
  const permissions = Array.isArray(raw.permissions)
    ? raw.permissions.map((item) => previewText(item, 80)).filter(Boolean).slice(0, 16)
    : [];
  return {
    version: 1,
    app: {
      name: previewText(raw.app && raw.app.name, 80),
      accent: /^#[0-9a-f]{3,8}$/i.test(previewText(raw.app && raw.app.accent, 20))
        ? previewText(raw.app && raw.app.accent, 20)
        : '',
      image: previewImage(raw.app && raw.app.image, projectRoot),
    },
    network: raw.network === true,
    permissions,
    screenshot: previewImage(raw.screenshot, projectRoot),
    screens,
  };
}

/** Read preview.json written by the model; the VM never invents app content. */
function readPreview(project) {
  const target = path.join(projectDir(project.id), 'preview.json');
  let stat;
  try {
    stat = fs.statSync(target);
  } catch (error) {
    return { preview: null, error: '' };
  }
  if (!stat.isFile() || stat.size > 512 * 1024) {
    return { preview: null, error: 'preview.json 超过 512 KiB 或不是文件' };
  }
  const cacheKey = target + '|' + stat.size + '|' + stat.mtimeMs;
  if (previewCache.has(cacheKey)) return previewCache.get(cacheKey);
  try {
    const raw = JSON.parse(fs.readFileSync(target, 'utf8'));
    const root = projectDir(project.id);
    const preview = normalizePreview(raw, root);
    if (preview && preview.app && !preview.app.image) preview.app.image = manifestIcon(root);
    const result = preview === null
      ? { preview: null, error: 'preview.json 没有有效的 screens' }
      : { preview, error: '' };
    previewCache.set(cacheKey, result);
    if (previewCache.size > 40) previewCache.delete(previewCache.keys().next().value);
    return result;
  } catch (error) {
    const result = { preview: null, error: 'preview.json 解析失败：' + (error instanceof Error ? error.message : String(error)) };
    previewCache.set(cacheKey, result);
    return result;
  }
}

const nativeApkCache = new Map();

/** Confirm the signed APK really carries Android native pieces, not just assets. */
function inspectNativeApk(target) {
  let stat;
  try {
    stat = fs.statSync(target);
  } catch (error) {
    return { ok: false, hasDex: false, hasManifest: false, hasArsc: false, hasRes: false };
  }
  const cacheKey = target + '|' + stat.size + '|' + stat.mtimeMs;
  if (nativeApkCache.has(cacheKey)) return nativeApkCache.get(cacheKey);
  try {
    const entries = readZip(fs.readFileSync(target));
    const names = new Set(entries.map((entry) => entry.name));
    const dex = entries.find((entry) => entry.name === 'classes.dex');
    const hasDex = Boolean(dex && dex.data.length >= 8 && dex.data.subarray(0, 4).toString('latin1') === 'dex\n');
    const hasManifest = names.has('AndroidManifest.xml');
    const hasArsc = names.has('resources.arsc');
    const hasRes = entries.some((entry) => entry.name.startsWith('res/'));
    const result = {
      ok: hasDex && hasManifest && hasArsc && hasRes,
      entries: entries.length,
      hasDex,
      hasManifest,
      hasArsc,
      hasRes,
    };
    nativeApkCache.set(cacheKey, result);
    if (nativeApkCache.size > 40) nativeApkCache.delete(nativeApkCache.keys().next().value);
    return result;
  } catch (error) {
    const result = {
      ok: false,
      entries: 0,
      hasDex: false,
      hasManifest: false,
      hasArsc: false,
      hasRes: false,
      error: error instanceof Error ? error.message : String(error),
    };
    nativeApkCache.set(cacheKey, result);
    return result;
  }
}

export function scanFlow(project) {
  const root = projectDir(project.id);
  const srcDir = path.join(root, 'src');
  const resDir = path.join(root, 'res');
  const genDir = path.join(root, 'gen');
  const binDir = path.join(root, 'bin');
  const distDir = path.join(root, 'dist');
  const manifest = path.join(root, 'AndroidManifest.xml');
  const buildXml = path.join(root, 'build.xml');

  const srcExists = existsDir(srcDir);
  const resExists = existsDir(resDir);
  const manifestExists = existsFile(manifest);
  const buildXmlExists = existsFile(buildXml);

  const rJava = walk(genDir, (name, full) => /(^|[\\/])R\.java$/i.test(full) || name === 'R.java');
  const javaFiles = walk(srcDir, (name) => name.toLowerCase().endsWith('.java'));
  const aidlFiles = walk(srcDir, (name) => name.toLowerCase().endsWith('.aidl'));
  const generatedJava = walk(genDir, (name, full) => name.toLowerCase().endsWith('.java') && name !== 'R.java');
  const classFiles = walk(path.join(binDir, 'classes'), (name) => name.toLowerCase().endsWith('.class'));
  const compiledRes = walk(path.join(binDir, 'res'), () => true);
  const resourceAp = path.join(binDir, 'resources.ap_');
  const resourcesArsc = path.join(binDir, 'resources.arsc');
  const compiledManifest = path.join(binDir, 'AndroidManifest.xml');
  const dex = path.join(binDir, 'classes.dex');
  const keystoreFiles = [
    ...walk(path.join(root, 'keystore'), (name) => /\.(jks|keystore|p12)$/i.test(name), 20),
    ...walk(root, (name, full) => /\.(jks|keystore|p12)$/i.test(name) && !full.includes(path.join(root, 'keystore') + path.sep), 20),
  ];
  const apkFiles = [
    ...walk(binDir, (name) => name.toLowerCase().endsWith('.apk'), 60),
    ...walk(distDir, (name) => name.toLowerCase().endsWith('.apk'), 60),
  ];
  const unsigned = apkFiles.filter((row) => /unsigned/i.test(row.full));
  /* jarsigner produces the signed intermediate; zipalign then produces the
     final aligned file. The old "aligned before signed" order leaves BAD
     alignment after the signature entries move data. */
  const signedIntermediate = apkFiles.filter((row) => /signed/i.test(row.full) && !/aligned/i.test(row.full));
  const alignedFinal = apkFiles.filter((row) => /aligned/i.test(row.full));
  const unsignedPick = newest(root, unsigned);
  const alignedPick = newest(root, alignedFinal);
  const signedPick = newest(root, signedIntermediate);
  const keystorePick = newest(root, keystoreFiles);
  const dexValid = existsFile(dex) && dexLooksValid(dex);

  const skeletonItems = [
    { key: 'src', label: 'src/ Java 代码', ok: srcExists },
    { key: 'res', label: 'res/ 布局 / 图片 / 字符串', ok: resExists },
    { key: 'manifest', label: 'AndroidManifest.xml', ok: manifestExists },
    { key: 'buildxml', label: 'build.xml（Ant 脚本）', ok: buildXmlExists },
  ];
  const skeletonDone = skeletonItems.every((item) => item.ok);
  const aaptDone = rJava.length > 0
    && existsFile(resourcesArsc)
    && existsFile(compiledManifest)
    && existsFile(resourceAp)
    && compiledRes.length > 0;
  const javaDone = javaFiles.length > 0;
  const aidlSkipped = aidlFiles.length === 0;
  const aidlDone = aidlSkipped || generatedJava.length > 0;
  const dexDone = classFiles.length > 0 && dexValid;
  const nativeApk = alignedPick ? inspectNativeApk(alignedPick.full) : { ok: false };
  const apkDone = Boolean(unsignedPick && alignedPick && signedPick && keystorePick && nativeApk.ok);

  const steps = [
    {
      key: 'step1',
      label: '应用信息',
      done: project.flowStartedAt > 0,
      skipped: false,
      details: {
        title: project.title,
        packageName: project.packageName,
        minSdk: project.minSdk,
        flowStartedAt: project.flowStartedAt,
      },
    },
    {
      key: 'step2',
      label: '项目骨架',
      done: skeletonDone,
      skipped: false,
      details: { items: skeletonItems, resFiles: walk(resDir, () => true, 200).length },
    },
    {
      key: 'step3',
      label: 'aapt 资源编译',
      done: aaptDone,
      skipped: false,
      details: {
        rJava: fileList(root, rJava),
        resourcesAp: existsFile(resourceAp) ? relative(root, resourceAp) : '',
        resourcesArsc: existsFile(resourcesArsc) ? relative(root, resourcesArsc) : '',
        binaryManifest: existsFile(compiledManifest) ? relative(root, compiledManifest) : '',
        compiledResCount: compiledRes.length,
      },
    },
    {
      key: 'step4',
      label: 'Java 编辑器编写代码',
      done: javaDone,
      skipped: false,
      details: { files: fileList(root, javaFiles), count: javaFiles.length },
    },
    {
      key: 'step5',
      label: 'aidl 接口',
      done: aidlDone,
      skipped: aidlSkipped,
      details: {
        files: fileList(root, aidlFiles),
        generated: fileList(root, generatedJava),
        skipped: aidlSkipped,
      },
    },
    {
      key: 'step6',
      label: 'javac + dx',
      done: dexDone,
      skipped: false,
      details: {
        classFiles: fileList(root, classFiles),
        classCount: classFiles.length,
        classesDex: dexValid ? relative(root, dex) : '',
        dexBytes: existsFile(dex) ? fs.statSync(dex).size : 0,
      },
    },
    {
      key: 'step7',
      label: '打包、签名、对齐',
      done: apkDone,
      skipped: false,
      details: {
        unsigned: unsignedPick ? relative(root, unsignedPick.full) : '',
        aligned: alignedPick ? relative(root, alignedPick.full) : '',
        signed: signedPick ? relative(root, signedPick.full) : '',
        keystore: keystorePick ? relative(root, keystorePick.full) : '',
        finalApk: alignedPick ? relative(root, alignedPick.full) : '',
        unsignedBytes: unsignedPick ? unsignedPick.stat.size : 0,
        signedBytes: alignedPick ? alignedPick.stat.size : 0,
        nativeVerified: nativeApk.ok === true,
        nativeCheck: nativeApk,
      },
    },
  ];
  const current = steps.find((step) => !step.done && !step.skipped);
  const preview = readPreview(project);
  return {
    ok: true,
    projectDir: root,
    title: project.title,
    packageName: project.packageName,
    minSdk: project.minSdk,
    flowStartedAt: project.flowStartedAt,
    steps,
    currentStep: current ? current.key : 'done',
    ready: steps.every((step) => step.done || step.skipped),
    preview: preview.preview,
    previewError: preview.error,
    previewPage: existsFile(path.join(root, 'preview.html')),
    artifacts: {
      finalApk: alignedPick ? relative(root, alignedPick.full) : '',
      unsigned: unsignedPick ? relative(root, unsignedPick.full) : '',
      aligned: alignedPick ? relative(root, alignedPick.full) : '',
      signed: signedPick ? relative(root, signedPick.full) : '',
      keystore: keystorePick ? relative(root, keystorePick.full) : '',
      dex: dexValid ? relative(root, dex) : '',
      resourcesArsc: existsFile(resourcesArsc) ? relative(root, resourcesArsc) : '',
    },
  };
}

export function resetBuild(project) {
  const root = projectDir(project.id);
  for (const name of ['bin', 'gen', 'dist']) {
    removeTree(path.join(root, name));
  }
  return scanFlow(project);
}

export function signedApkFile(project) {
  const flow = scanFlow(project);
  const step7 = flow.steps.find((step) => step.key === 'step7');
  if (!step7 || !step7.done) return null;
  const relativeApk = flow.artifacts.finalApk;
  if (relativeApk === '') return null;
  const root = projectDir(project.id);
  const target = path.resolve(root, relativeApk);
  if (!target.startsWith(path.resolve(root) + path.sep)) return null;
  if (!existsFile(target)) return null;
  return {
    path: target,
    relative: relativeApk,
    bytes: fs.statSync(target).size,
    fileName: safeFileName(project.title + '-' + project.versionName + '.apk', 'android-app.apk'),
  };
}
