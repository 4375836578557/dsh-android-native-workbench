window.__ModuleLoader__.load({
  id: '@local/android-native-workbench',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'android-native-workbench';
    const API = '/x-android-native-workbench';
    const VERSION = '2.1.0';
    const ACTIVE_KEY = 'dsh.android-native-workbench.active.v1';
    const RAIL_KEY = 'dsh.android-native-workbench.rail.v1';
    const WORKSPACE_FALLBACK = 'D:\\新建文件夹';

    const DICT = {
      en: { entry: 'Android native app workbench' },
      zh: { entry: '安卓原生应用工作台' },
    };

    const APP_TYPES = ['应用', '工具', '内容', '社交', '效率', '游戏', '其他'];
    const STAGE_LABEL = {
      draft: '草稿',
      defined: '已定义',
      building: '构建中',
      review: '待检查',
      ready: '已完成',
    };

    /* Shared open state: only the sidebar footer entry opens the workbench. */
    const launcher = (() => {
      let open = false;
      const listeners = new Set();
      const publish = () => {
        for (const listener of listeners) listener();
      };
      return {
        get() { return open; },
        set(next) {
          const value = next === true;
          if (open === value) return;
          open = value;
          publish();
        },
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      };
    })();

    function useLauncher() {
      return React.useSyncExternalStore(launcher.subscribe, launcher.get, launcher.get);
    }

    /* ------------------------------------------------------------------ */
    /* Helpers                                                             */
    /* ------------------------------------------------------------------ */

    async function api(path, body) {
      const options = body === undefined
        ? { method: 'GET', headers: { accept: 'application/json' } }
        : {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify(body),
        };
      let response;
      try {
        response = await fetch(API + path, options);
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
      const type = response.headers.get('content-type') || '';
      if (!type.includes('application/json')) return { ok: false, error: 'HTTP ' + response.status };
      try {
        const data = await response.json();
        return data && typeof data === 'object' ? data : { ok: false, error: '响应格式不正确' };
      } catch (error) {
        return { ok: false, error: '响应格式不正确' };
      }
    }

    function downloadBase64(fileName, base64, mime) {
      try {
        const binary = window.atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
        const blob = new Blob([bytes], { type: mime || 'application/json' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = fileName;
        anchor.rel = 'noopener';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        return true;
      } catch (error) {
        return false;
      }
    }

    function readActive() {
      try {
        return window.localStorage.getItem(ACTIVE_KEY) || '';
      } catch (error) {
        return '';
      }
    }

    function writeActive(id) {
      try {
        if (id === '') window.localStorage.removeItem(ACTIVE_KEY);
        else window.localStorage.setItem(ACTIVE_KEY, id);
      } catch (error) {
        /* private windows still work for the current page */
      }
    }

    function readRailCollapsed() {
      try {
        return window.localStorage.getItem(RAIL_KEY) === '1';
      } catch (error) {
        return false;
      }
    }

    function writeRailCollapsed(value) {
      try {
        window.localStorage.setItem(RAIL_KEY, value ? '1' : '0');
      } catch (error) {
        /* the toggle still works for this page */
      }
    }

    function ago(ms) {
      if (!Number.isFinite(ms)) return '';
      const diff = Math.max(0, Date.now() - ms);
      if (diff < 60000) return '刚刚';
      if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
      if (diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前';
      return Math.floor(diff / 86400000) + ' 天前';
    }

    function normalizePath(value) {
      return String(value || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
    }

    function formFrom(project) {
      return {
        title: project && typeof project.title === 'string' ? project.title : '',
        packageName: project && typeof project.packageName === 'string' ? project.packageName : '',
        versionName: project && typeof project.versionName === 'string' ? project.versionName : '1.0.0',
        appType: project && APP_TYPES.includes(project.appType) ? project.appType : '应用',
        brief: project && typeof project.brief === 'string' ? project.brief : '',
        audience: project && typeof project.audience === 'string' ? project.audience : '',
        style: project && typeof project.style === 'string' ? project.style : '淡蓝亮色',
        minSdk: project && Number.isInteger(Number(project.minSdk)) ? String(project.minSdk) : '21',
        requirements: project && typeof project.requirements === 'string' ? project.requirements : '',
      };
    }

    function packageLooksValid(value) {
      const parts = String(value || '').split('.');
      return parts.length >= 2 && parts.every((part) => /^[a-z][a-z0-9_]{0,38}$/.test(part));
    }

    function sessionStatusOf(map, sessionId) {
      if (!map || typeof map.get !== 'function' || !sessionId) return undefined;
      return map.get(sessionId);
    }

    function approvalMessage(ctx, interaction) {
      const display = interaction.displayReason;
      if (display && typeof display === 'object') {
        try {
          if (typeof ctx.locale.resolveText === 'function') {
            const resolved = ctx.locale.resolveText(display);
            if (typeof resolved === 'string' && resolved !== '') return resolved;
          }
        } catch (error) {
          /* fall back below */
        }
        return display.zh || display.en || '';
      }
      if (typeof interaction.reason === 'string' && interaction.reason !== '') return interaction.reason;
      return interaction.toolName || '这个操作需要你确认后才能继续。';
    }

    /* ------------------------------------------------------------------ */
    /* Icons                                                               */
    /* ------------------------------------------------------------------ */

    const ICONS = {
      android: ['M4 8.4h12v7.2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z', 'M7 8.4V6.2a3 3 0 0 1 6 0v2.2', 'M8.2 4.2 7 3', 'M11.8 4.2 13 3'],
      phone: ['M6.2 3.4h7.6v13.2H6.2z', 'M8.6 5.2h2.8', 'M9 15h2'],
      grid: ['M3.4 3.4h5.2v5.2H3.4z', 'M11.4 3.4h5.2v5.2h-5.2z', 'M3.4 11.4h5.2v5.2H3.4z', 'M11.4 11.4h5.2v5.2h-5.2z'],
      plus: ['M10 4.4v11.2M4.4 10h11.2'],
      close: ['M5.4 5.4l9.2 9.2M14.6 5.4l-9.2 9.2'],
      download: ['M10 4.2v9.6M6.4 10.2 10 13.8l3.6-3.6', 'M4.4 15.8h11.2'],
      copy: ['M7.4 6.6h7.2v9H7.4z', 'M12.6 6.6V4.8H5.4v9h2', 'M9.4 9.4h3.2M9.4 11.6h3.2'],
      exit: ['M11.6 5.4h3.2v9.2h-3.2', 'M11.4 10H4.6', 'M7.4 7.2 4.6 10l2.8 2.8'],
      pencil: ['M12.6 4.4l3 3-8 8H4.6v-3z', 'M11 6l3 3'],
      trash: ['M4.6 6.2h10.8', 'M8.2 6.2V4.8h3.6v1.4', 'M6.4 6.2l.6 9h6l.6-9', 'M8.8 8.8v4.4M11.2 8.8v4.4'],
      panel: ['M3.4 4.6h13.2v10.8H3.4z', 'M8 4.6v10.8', 'M10.4 8.1l2 1.9-2 1.9'],
      power: ['M10 3.4v6.2', 'M6.6 5.8a5.4 5.4 0 1 0 6.8 0'],
      home: ['M3.6 9.4 10 3.8l6.4 5.6', 'M5.2 8.8v7.2h9.6V8.8'],
      back: ['M11.8 4.6 6.4 10l5.4 5.4'],
      rotate: ['M15.6 8.2a5.8 5.8 0 1 0-.4 4.1', 'M15.8 4.2v4.2h-4.2'],
      lock: ['M5.6 9.4h8.8v5.8H5.6z', 'M7.4 9.4V7.6a2.6 2.6 0 0 1 5.2 0v1.8', 'M10 12v1.2'],
      check: ['M4.8 10.4l3.2 3.2 7.2-7.2'],
      alert: ['M10 3.6l6.8 12H3.2z', 'M10 8.2v3.2M10 13.4v.1'],
      refresh: ['M15.6 8.2a5.8 5.8 0 1 0-.4 4.1', 'M15.8 4.2v4.2h-4.2'],
      spark: ['M10 3.2l1.4 4.2L15.6 9l-4.2 1.6L10 14.8l-1.4-4.2L4.4 9l4.2-1.6z', 'M15.6 14.4l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z'],
      list: ['M4.4 5.4h11.2M4.4 10h11.2M4.4 14.6h7.2'],
      user: ['M10 10.2a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M4.4 16.4c.5-2.6 2.7-4.2 5.6-4.2s5.1 1.6 5.6 4.2'],
      folder: ['M3.4 5.2h5l1.4 1.8h6.8v8.2H3.4z'],
      wifi: ['M3.4 8.2a10 10 0 0 1 13.2 0', 'M5.8 10.8a6.4 6.4 0 0 1 8.4 0', 'M8.2 13.2a2.8 2.8 0 0 1 3.6 0', 'M10 15.4v.1'],
      battery: ['M3.4 7.2h11.2v5.6H3.4z', 'M16.2 9v2'],
      chevron: ['M7.8 5.2l4.6 4.8-4.6 4.8'],
      code: ['M7.4 5.8 3.6 10l3.8 4.2', 'M12.6 5.8 16.4 10l-3.8 4.2', 'M11.4 4.6l-2.8 10.8'],
      sun: ['M10 6.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2z',
        'M10 2.4v1.8M10 15.8v1.8M2.4 10h1.8M15.8 10h1.8',
        'M4.6 4.6l1.3 1.3M14.1 14.1l1.3 1.3M15.4 4.6l-1.3 1.3M5.9 14.1l-1.3 1.3'],
      partly: ['M8.2 7.4a3.1 3.1 0 1 0 0 6.2', 'M8.2 3.8v1.5M3.8 7.4h1.5M5.2 4.4l1.1 1.1',
        'M5.8 15.8h8.4a2.6 2.6 0 0 0 .3-5.2 3.4 3.4 0 0 0-6.4-1.1 2.7 2.7 0 0 0-2.3 6.3z'],
      cloud: ['M5.8 15.8h8.4a2.6 2.6 0 0 0 .3-5.2 3.4 3.4 0 0 0-6.4-1.1 2.7 2.7 0 0 0-2.3 6.3z'],
      rain: ['M5.8 13.6h8.4a2.6 2.6 0 0 0 .3-5.2 3.4 3.4 0 0 0-6.4-1.1 2.7 2.7 0 0 0-2.3 6.3z',
        'M7.4 16.2l-.8 1.8M10.4 16.2l-.8 1.8M13.4 16.2l-.8 1.8'],
      snow: ['M10 3.4v13.2M4.3 6.7l11.4 6.6M15.7 6.7 4.3 13.3',
        'M8.2 4.6 10 6l1.8-1.4M8.2 15.4 10 14l1.8 1.4'],
      search: ['M8.8 14.2a5.4 5.4 0 1 0 0-10.8 5.4 5.4 0 0 0 0 10.8z', 'M12.8 12.8l4.1 4.1'],
      pin: ['M10 17.2s4.6-4.3 4.6-8.1a4.6 4.6 0 0 0-9.2 0c0 3.8 4.6 8.1 4.6 8.1z',
        'M10 9.4a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4z'],
      city: ['M3.6 16.4V8.4h4.2v8M7.8 16.4V5.2h4.6v11.2M12.4 16.4V9.2h4v7.2',
        'M5.1 10.4h1M5.1 12.6h1M9.4 7.4h1.2M9.4 9.7h1.2M9.4 12h1.2M14 11.2h.9M14 13.4h.9'],
    };
    const PREVIEW_ICON_MAP = {
      '☀': 'sun', '☼': 'sun', '🌞': 'sun', '⛅': 'partly', '🌤': 'partly',
      '☁': 'cloud', '☂': 'rain', '🌧': 'rain', '❄': 'snow', '🌨': 'snow', '🔍': 'search', '🔎': 'search',
      '🏙': 'city', '🏛': 'city', '📍': 'pin', '☺': 'user', '◎': 'list',
      '☰': 'list', '⌂': 'home',
    };

    function PreviewGlyph(props) {
      const value = typeof props.value === 'string' ? props.value.trim() : '';
      const iconName = PREVIEW_ICON_MAP[value] || PREVIEW_ICON_MAP[value.replace(/\uFE0F/g, '')];
      if (iconName) return h(Icon, { name: iconName, size: props.size || 14, strokeWidth: props.strokeWidth });
      if (value === '') return null;
      return h('span', { className: 'aw-preview-glyph' }, value);
    }

    function PreviewImage(props) {
      if (!props.src) return null;
      return h('img', {
        className: props.className || '',
        src: props.src,
        alt: props.alt || '',
        loading: 'lazy',
        draggable: false,
        onError: (event) => {
          event.currentTarget.style.visibility = 'hidden';
        },
      });
    }

    function Icon(props) {
      const paths = ICONS[props.name] || [];
      const size = props.size || 15;
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 20 20',
        fill: 'none',
        'aria-hidden': true,
        style: props.style,
      }, paths.map((d, index) => h('path', {
        key: index,
        d,
        stroke: 'currentColor',
        strokeWidth: props.strokeWidth || 1.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      })));
    }

    function RobotMark(props) {
      const size = props.size || 18;
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': true,
      },
        h('path', {
          d: 'M6.4 9.2h11.2v7.2a2 2 0 0 1-2 2H8.4a2 2 0 0 1-2-2z',
          fill: 'currentColor',
          opacity: 0.95,
        }),
        h('path', { d: 'M8.6 9.2V6.8a3.4 3.4 0 0 1 6.8 0v2.4', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' }),
        h('path', { d: 'M9.4 5 8.2 3.8M14.6 5l1.2-1.2', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
        h('circle', { cx: 9.3, cy: 12.7, r: 0.9, fill: '#ffffff' }),
        h('circle', { cx: 14.7, cy: 12.7, r: 0.9, fill: '#ffffff' }),
      );
    }

    /* ------------------------------------------------------------------ */
    /* Styles                                                              */
    /* ------------------------------------------------------------------ */

    const CSS = `
.aw-overlay{
  --aw-canvas:#f2f7ff;--aw-surface:#ffffff;--aw-soft:#f8fbff;--aw-line:#e2ebf8;--aw-line2:#d2e2f7;
  --aw-ink:#0f1b31;--aw-ink2:#536586;--aw-ink3:#8798b6;
  --aw-blue:#2f6bff;--aw-deep:#1d4ed8;--aw-softblue:#eaf2ff;--aw-blueline:#cdddff;
  position:fixed;left:0;right:0;bottom:0;top:var(--dsh-frame-chrome-top,0px);z-index:880;
  display:flex;align-items:stretch;justify-content:stretch;overflow:hidden;pointer-events:auto;
  background:var(--aw-canvas);color:var(--aw-ink);color-scheme:light;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",ui-sans-serif,sans-serif;
  animation:aw-fade .15s ease;
}
html[data-windows-titlebar] .aw-overlay{top:var(--dsh-windows-titlebar-height,48px)}
html[data-platform="darwin"] .aw-overlay{top:var(--dsh-frame-top-clearance,48px)}
html[data-fullscreen] .aw-overlay{top:0}
.aw-overlay,.aw-overlay *,.aw-overlay *:before,.aw-overlay *:after{box-sizing:border-box}
.aw-overlay button,.aw-overlay input,.aw-overlay textarea,.aw-overlay select{font:inherit}
.aw-shell{position:relative;display:flex;flex-direction:column;width:100%;height:100%;min-height:0;overflow:hidden;
  background:linear-gradient(180deg,#fbfdff 0%,#f2f7ff 100%)}
.aw-shell:before{content:"";position:absolute;inset:0;z-index:0;pointer-events:none;
  background:radial-gradient(60% 40% at 52% -12%,rgba(47,107,255,.10),transparent 70%)}

.aw-head{position:relative;z-index:3;flex:none;display:flex;align-items:center;gap:14px;height:58px;padding:0 14px 0 18px;
  border-bottom:1px solid var(--aw-line);background:rgba(255,255,255,.88);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}
.aw-brand{display:flex;align-items:center;gap:11px;min-width:0}
.aw-mark{width:36px;height:36px;flex:none;border-radius:11px;display:grid;place-items:center;color:#fff;
  background:linear-gradient(150deg,#70a2ff,#2f6bff 58%,#1d4ed8);
  box-shadow:0 12px 22px -14px rgba(47,107,255,.95),inset 0 1px 0 rgba(255,255,255,.35)}
.aw-brand h2{margin:0;font-size:14.5px;line-height:1.2;font-weight:680;letter-spacing:.2px;color:var(--aw-ink);
  display:flex;align-items:center;gap:7px;white-space:nowrap}
.aw-brand h2 i{font-style:normal;font-size:8.5px;font-weight:600;color:#92a5c8;border:1px solid var(--aw-line);
  border-radius:999px;padding:1px 5px;letter-spacing:.3px}
.aw-brand p{margin:3px 0 0;font-size:10.5px;line-height:1.2;color:var(--aw-ink3);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;max-width:430px}
.aw-head-meta{display:flex;align-items:center;gap:7px;margin-left:auto;min-width:0}
.aw-pill{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 9px;border-radius:8px;white-space:nowrap;
  border:1px solid var(--aw-blueline);background:var(--aw-softblue);color:var(--aw-deep);font-size:10px;font-weight:650}
.aw-pill.is-idle{background:#f7faff;border-color:var(--aw-line);color:#7083a4}
.aw-dot{width:6px;height:6px;flex:none;border-radius:50%;background:#bfcde3}
.aw-dot.is-on{background:var(--aw-blue);box-shadow:0 0 0 3px rgba(47,107,255,.14);animation:aw-pulse 1.4s ease infinite}
.aw-stage-tag{display:inline-flex;align-items:center;height:26px;padding:0 9px;border-radius:8px;border:1px solid var(--aw-line);
  color:#64769a;background:#fbfdff;font-size:10px;font-weight:600;white-space:nowrap}
.aw-head-right{display:flex;align-items:center;gap:5px;flex:none}
.aw-iconbtn{flex:none;width:32px;height:32px;display:grid;place-items:center;border-radius:9px;border:1px solid transparent;
  background:transparent;color:#8090ac;cursor:pointer;padding:0;transition:background .15s,color .15s,border-color .15s}
.aw-iconbtn:hover:not(:disabled){background:#eaf2ff;color:var(--aw-deep);border-color:#d8e6fb}
.aw-iconbtn:disabled{opacity:.4;cursor:not-allowed}
.aw-iconbtn:focus-visible,.aw-btn:focus-visible,.aw-side:focus-visible,.aw-thumb:focus-visible,.aw-item:focus-visible,
.aw-card button:focus-visible,.aw-card input:focus-visible,.aw-card textarea:focus-visible,.aw-card select:focus-visible{
  outline:2px solid var(--aw-blue);outline-offset:2px}

.aw-body{position:relative;z-index:1;flex:1;min-height:0;min-width:0;display:grid;
  grid-template-columns:248px minmax(0,1fr) 344px;overflow:hidden}

/* left rail */
.aw-rail{position:relative;z-index:2;display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--aw-line);background:#fbfcff}
.aw-rail-head{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:15px 13px 10px;
  border-bottom:1px solid #eff4fc}
.aw-rail-head-actions{flex:none;display:flex;align-items:center;gap:5px}
.aw-rail-title{display:flex;align-items:baseline;gap:7px;font-size:10.5px;font-weight:750;letter-spacing:.9px;
  color:var(--aw-ink3);text-transform:uppercase}
.aw-count{min-width:19px;height:19px;padding:0 6px;border-radius:999px;display:grid;place-items:center;
  background:var(--aw-softblue);color:var(--aw-blue);font-size:10px;font-weight:700}
.aw-rail-toggle{flex:none;width:25px;height:25px;display:grid;place-items:center;padding:0;border:1px solid #dbe8f4;
  border-radius:7px;background:#f5faff;color:#5a7a96;cursor:pointer;transition:background .15s,color .15s,border-color .15s}
.aw-rail-toggle:hover:not(:disabled){background:#eaf3ff;color:#1d3358;border-color:#c4dcf3}
.aw-rail-toggle:disabled{opacity:.5;cursor:not-allowed}
.aw-list{flex:1;min-height:0;overflow:auto;padding:6px 8px 8px;display:flex;flex-direction:column;gap:3px}
.aw-item{position:relative;display:flex;align-items:center;gap:6px;padding:6px;border-radius:11px;border:1px solid transparent;
  cursor:pointer;transition:background .14s,border-color .14s}
.aw-item:hover{background:#f1f6ff}
.aw-item.is-active{background:#edf4ff;border-color:#d3e2fc;box-shadow:inset 2px 0 0 var(--aw-blue)}
.aw-item-main{flex:1;min-width:0;display:flex;align-items:center;gap:8px;padding:2px;border:0;background:transparent;
  color:inherit;text-align:left;cursor:pointer}
.aw-avatar{width:31px;height:31px;flex:none;border-radius:10px;display:grid;place-items:center;font-size:12px;font-weight:750;
  color:var(--aw-blue);background:linear-gradient(160deg,#eef5ff,#dfeaff);border:1px solid #d5e4fb}
.aw-item.is-active .aw-avatar{color:#fff;background:linear-gradient(150deg,#5f97ff,#2f6bff);border-color:transparent;
  box-shadow:0 8px 16px -11px rgba(47,107,255,.9)}
.aw-item-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.aw-item-name{font-size:12px;font-weight:650;color:#1c2947;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.aw-item-meta{font-size:9.5px;color:var(--aw-ink3);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.aw-item-spin{display:inline-flex;align-items:center;justify-content:center;width:9px;height:9px;margin-right:3px;
  color:var(--aw-blue);vertical-align:-1px;animation:aw-spin .9s linear infinite}
.aw-item-tools{flex:none;display:flex;align-items:center;gap:2px;opacity:0;transition:opacity .14s}
.aw-item:hover .aw-item-tools,.aw-item.is-active .aw-item-tools,.aw-item-tools:focus-within{opacity:1}
.aw-mini-btn{width:22px;height:22px;display:grid;place-items:center;border:1px solid transparent;border-radius:7px;
  background:transparent;color:#93a2bd;cursor:pointer;font:inherit;padding:0}
.aw-mini-btn:hover{background:#e9f1ff;color:var(--aw-blue)}
.aw-mini-btn.is-danger:hover{background:#fdecec;color:#dc2626}
.aw-mini-btn.is-confirm{width:auto;padding:0 5px;font-size:9px;font-weight:700;color:#b91c1c;background:#fdecec;border-color:#f7c9c9}
.aw-rename{width:100%;font:inherit;font-size:11.5px;padding:5px 7px;border-radius:7px;border:1px solid var(--aw-blue);
  background:#fff;color:var(--aw-ink);outline:none;box-shadow:0 0 0 3px rgba(47,107,255,.13)}
.aw-rail-foot{position:relative}
.aw-rail-trash{position:relative;width:28px;height:28px;flex:none;display:grid;place-items:center;padding:0;border:1px solid transparent;
  border-radius:7px;background:transparent;color:#93a2bd;cursor:pointer;transition:background .14s,color .14s,border-color .14s}
.aw-rail-trash:hover{background:#eaf3ff;color:var(--aw-blue);border-color:#d6e6fb}

.aw-trash-pop{position:absolute;left:8px;bottom:48px;z-index:30;width:262px;max-height:min(380px,calc(100% - 76px));
  display:flex;flex-direction:column;border:1px solid #dbe8f8;border-radius:12px;background:#fff;
  box-shadow:0 20px 48px -28px rgba(20,50,100,.55);overflow:hidden}
.aw-trash-pop-head{flex:none;display:flex;align-items:center;gap:7px;padding:9px 10px;border-bottom:1px solid #eff4fc}
.aw-trash-pop-head b{font-size:10.5px;font-weight:750;color:#28476d}
.aw-trash-pop-head span{font-size:8.5px;color:#93a7c4}
.aw-trash-pop-head .aw-mini-btn{margin-left:auto}
.aw-trash-list{flex:1;min-height:0;overflow:auto;padding:6px}
.aw-trash-item{display:flex;align-items:center;gap:7px;padding:6px;border-radius:8px}
.aw-trash-item:hover{background:#f5f9ff}
.aw-trash-avatar{width:25px;height:25px;flex:none;display:grid;place-items:center;border-radius:8px;font-size:10px;font-weight:750;
  color:#4f79b4;background:#edf4ff;border:1px solid #d9e8fc}
.aw-trash-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.aw-trash-text b{font-size:9.5px;font-weight:650;color:#2e4d71;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.aw-trash-text span{font-size:7.5px;color:#93a7c4}
.aw-trash-restore{flex:none;width:24px;height:22px;display:grid;place-items:center;padding:0;border-radius:6px;
  border:1px solid #d6e6fb;background:#f5faff;color:var(--aw-blue);cursor:pointer}
.aw-trash-restore:hover:not(:disabled){background:#eaf2ff;border-color:#b9d3f7}
.aw-trash-restore:disabled{opacity:.55;cursor:not-allowed}
.aw-trash-delete{flex:none;width:24px;height:22px;display:grid;place-items:center;padding:0;border-radius:6px;
  border:1px solid #efd4d4;background:#fffafa;color:#b45353;cursor:pointer}
.aw-trash-delete:hover:not(:disabled){background:#fdf0f0;border-color:#e9baba}
.aw-trash-delete.is-confirm{background:#fdecec;border-color:#e9baba;color:#b91c1c}
.aw-trash-delete:disabled{opacity:.55;cursor:not-allowed}
.aw-trash-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:22px 12px;
  color:#9aadc7;font-size:9px}
.aw-trash-note{flex:none;margin:0;padding:6px 10px;border-top:1px solid #f1f5fc;font-size:7.5px;color:#9db0c8}
.aw-rail-empty{padding:24px 14px;text-align:center;color:var(--aw-ink3)}
.aw-rail-empty b{display:block;margin:9px 0 4px;font-size:12px;color:#33456b;font-weight:650}
.aw-rail-empty span{font-size:10px;line-height:1.65}
.aw-rail-foot{flex:none;display:flex;align-items:center;gap:6px;padding:8px 13px;border-top:1px solid #f0f4fb;
  font-size:9.5px;color:#93a3bd;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* collapsed rail */
.aw-body.is-rail-collapsed{grid-template-columns:62px minmax(0,1fr) 344px}
.aw-body.is-rail-collapsed .aw-rail-head{justify-content:center;padding:12px 6px 8px}
.aw-body.is-rail-collapsed .aw-rail-title,
.aw-body.is-rail-collapsed .aw-rail-foot span,
.aw-body.is-rail-collapsed .aw-item-text,
.aw-body.is-rail-collapsed .aw-item-tools{display:none}
.aw-body.is-rail-collapsed .aw-list{padding:6px 6px 8px;gap:4px}
.aw-body.is-rail-collapsed .aw-item{justify-content:center;padding:6px 0}
.aw-body.is-rail-collapsed .aw-item-main{justify-content:center;gap:0;padding:0}
.aw-body.is-rail-collapsed .aw-avatar{width:33px;height:33px;font-size:13px}
.aw-body.is-rail-collapsed .aw-rail-head-actions{gap:3px}
.aw-body.is-rail-collapsed .aw-rail-toggle{width:23px;height:23px}
.aw-body.is-rail-collapsed .aw-rail-empty{padding:16px 4px}
.aw-body.is-rail-collapsed .aw-rail-empty b,
.aw-body.is-rail-collapsed .aw-rail-empty span{display:none}

/* middle: virtual device */
.aw-vm{display:flex;flex-direction:column;min-width:0;min-height:0;background:
  radial-gradient(70% 55% at 50% 10%,rgba(92,146,255,.12),transparent 70%),linear-gradient(180deg,#f7faff,#eef5ff)}
.aw-vm-head{flex:none;display:flex;align-items:center;gap:12px;padding:12px 18px;border-bottom:1px solid rgba(214,228,247,.8);
  background:rgba(255,255,255,.55)}
.aw-vm-title{display:flex;flex-direction:column;gap:2px;min-width:0}
.aw-kicker{font-size:8.5px;font-weight:800;letter-spacing:1.6px;color:#94a8ca;text-transform:uppercase}
.aw-vm-title h3{margin:0;display:flex;align-items:center;gap:7px;font-size:13px;font-weight:680;color:#1c2c4b;white-space:nowrap}
.aw-vm-head-right{margin-left:auto;display:flex;align-items:center;gap:8px;min-width:0}
.aw-live{display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 8px;border-radius:7px;border:1px solid #d6e6fb;
  background:#f6faff;color:#62779b;font-size:9.5px;font-weight:600;white-space:nowrap}
.aw-live .aw-dot{background:#69a0ff;box-shadow:0 0 0 3px rgba(47,107,255,.11);animation:aw-pulse 1.4s ease infinite}
.aw-vm-stage{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;gap:24px;padding:16px 20px 6px}
.aw-device-area{position:relative;height:100%;min-height:0;display:flex;align-items:center;justify-content:center}
.aw-phone{position:relative;width:min(344px,36vh);aspect-ratio:9 / 19;flex:none;border-radius:44px;padding:10px;
  background:linear-gradient(160deg,#18253d,#0b1424 55%,#111c31);
  box-shadow:0 42px 70px -44px rgba(22,47,91,.75),0 12px 26px -20px rgba(22,47,91,.45),
  inset 0 0 0 1px rgba(255,255,255,.12),inset 0 0 0 3px rgba(76,103,145,.18);
  transition:width .25s ease, transform .25s ease}
.aw-phone.is-landscape{width:min(500px,52vh);aspect-ratio:19 / 9;border-radius:30px;padding:8px}
.aw-phone.is-sleep .aw-phone-screen{filter:saturate(.75) brightness(.86)}
.aw-phone.is-page,.aw-phone.is-shot{width:min(330px,34vh);aspect-ratio:9 / 20}
.aw-phone.is-page .aw-notch,.aw-phone.is-shot .aw-notch{display:none}
.aw-phone-page,.aw-phone-shot{display:block;width:100%;height:100%;border:0;background:#f7fbff}
.aw-phone-shot{object-fit:cover}
.aw-phone-screen{position:relative;width:100%;height:100%;overflow:hidden;border-radius:35px;background:#f7fbff;
  display:flex;flex-direction:column;isolation:isolate}
.aw-phone.is-landscape .aw-phone-screen{border-radius:24px}
.aw-notch{position:absolute;z-index:20;top:8px;left:50%;transform:translateX(-50%);width:78px;height:19px;border-radius:999px;
  background:#0b1424;box-shadow:inset 0 0 0 1px rgba(255,255,255,.04)}
.aw-phone.is-landscape .aw-notch{width:58px;height:14px;top:5px}
.aw-statusbar{flex:none;height:30px;padding:4px 17px 0;display:flex;align-items:center;justify-content:space-between;
  font-size:9px;font-weight:700;color:#243b60;position:relative;z-index:15;letter-spacing:.2px}
.aw-status-icons{display:flex;align-items:center;gap:4px;color:#34537e}
.aw-battery{width:17px;height:8px;border:1px solid currentColor;border-radius:2px;position:relative;opacity:.8}
.aw-battery:before{content:"";position:absolute;inset:1.5px;right:5px;background:currentColor;border-radius:1px}
.aw-battery:after{content:"";position:absolute;right:-3px;top:2px;width:2px;height:3px;background:currentColor;border-radius:0 1px 1px 0}
.aw-device-content{position:relative;flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column}

/* lock screen */
.aw-lock{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;cursor:pointer;
  color:#fff;background:
    radial-gradient(80% 50% at 50% 0%,rgba(147,190,255,.55),transparent 62%),
    linear-gradient(160deg,#4d8bff 0%,#2f6bff 45%,#163c99 100%);position:relative;overflow:hidden}
.aw-lock:before{content:"";position:absolute;width:240px;height:240px;border-radius:50%;top:120px;left:-40px;
  background:radial-gradient(circle,rgba(255,255,255,.18),transparent 68%)}
.aw-lock:after{content:"";position:absolute;width:190px;height:190px;border-radius:50%;bottom:-60px;right:-30px;
  background:radial-gradient(circle,rgba(132,194,255,.26),transparent 70%)}
.aw-lock-icon{width:31px;height:31px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.16);
  border:1px solid rgba(255,255,255,.24);margin-bottom:6px;position:relative;z-index:1}
.aw-lock-time{font-size:44px;font-weight:300;letter-spacing:-1.5px;line-height:1;position:relative;z-index:1}
.aw-lock-date{font-size:10.5px;font-weight:550;opacity:.85;position:relative;z-index:1}
.aw-lock-hint{margin-top:70px;font-size:9px;opacity:.72;letter-spacing:.4px;position:relative;z-index:1}
.aw-lock-swipe{width:64px;height:3px;border-radius:3px;background:rgba(255,255,255,.55);position:relative;z-index:1}

/* home screen */
.aw-home{flex:1;min-height:0;display:flex;flex-direction:column;padding:0 17px 8px;
  background:
    radial-gradient(100% 55% at 80% 0%,rgba(144,188,255,.7),transparent 70%),
    radial-gradient(80% 45% at 0% 45%,rgba(203,227,255,.85),transparent 70%),
    linear-gradient(180deg,#eef6ff 0%,#e2efff 55%,#f7fbff 100%);
  color:#183153;overflow:hidden}
.aw-home-top{padding:8px 3px 12px;display:flex;flex-direction:column;gap:2px}
.aw-home-time{font-size:34px;line-height:1.06;font-weight:300;letter-spacing:-1px;color:#17345d}
.aw-home-date{font-size:9.5px;color:#587399;font-weight:600}
.aw-widget{display:flex;align-items:center;gap:10px;padding:10px 11px;border-radius:15px;border:1px solid rgba(255,255,255,.8);
  background:rgba(255,255,255,.63);box-shadow:0 10px 20px -18px rgba(22,54,105,.45);margin-bottom:16px}
.aw-widget-icon{width:30px;height:30px;flex:none;border-radius:9px;display:grid;place-items:center;color:#2f6bff;
  background:linear-gradient(150deg,#f4f9ff,#dceaff);border:1px solid #d3e3fb}
.aw-widget-text{min-width:0;display:flex;flex-direction:column;gap:1px}
.aw-widget-text b{font-size:9.5px;font-weight:700;color:#24436c}
.aw-widget-text span{font-size:8.5px;color:#6e87aa;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aw-app-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px 9px;align-content:start}
.aw-app-launch{display:flex;flex-direction:column;align-items:center;gap:5px;border:0;background:transparent;padding:0;
  color:#24436c;font-size:8.5px;font-weight:600;cursor:pointer;min-width:0}
.aw-app-icon{width:39px;height:39px;border-radius:11px;display:grid;place-items:center;color:#fff;
  background:linear-gradient(150deg,#71a4ff,#2f6bff 58%,#1d4ed8);
  box-shadow:0 9px 16px -11px rgba(47,107,255,.9),inset 0 1px 0 rgba(255,255,255,.35)}
.aw-app-launch span:last-child{max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.aw-dummy-app{display:flex;flex-direction:column;align-items:center;gap:5px;color:#526e93;font-size:8.5px;font-weight:550}
.aw-dummy-icon{width:39px;height:39px;border-radius:11px;display:grid;place-items:center;color:#5a7fae;
  background:rgba(255,255,255,.72);border:1px solid rgba(255,255,255,.9);box-shadow:0 8px 14px -13px rgba(29,68,128,.5)}
.aw-dock{margin-top:auto;display:flex;align-items:center;justify-content:center;gap:11px;padding:8px 4px;border-radius:17px;
  background:rgba(255,255,255,.48);border:1px solid rgba(255,255,255,.75)}
.aw-dock span{width:25px;height:25px;border-radius:8px;background:#fff;border:1px solid #dce8f8;display:grid;place-items:center;color:#6d8db9}
.aw-home-hint{padding:8px 0 1px;text-align:center;font-size:7.5px;color:#7c96b8;letter-spacing:.2px}

/* app screen */
.aw-app{flex:1;min-height:0;display:flex;flex-direction:column;background:#f6faff;color:#1a2c49}
.aw-appbar{flex:none;display:flex;align-items:center;gap:8px;padding:7px 13px 6px;background:rgba(255,255,255,.72);
  border-bottom:1px solid #e6eefb}
.aw-appbar button{width:24px;height:24px;border:1px solid #e0eaf8;border-radius:8px;background:#fff;color:#54729c;
  display:grid;place-items:center;padding:0;cursor:pointer}
.aw-appbar-icon{width:28px;height:28px;flex:none;border-radius:9px;display:grid;place-items:center;color:#fff;
  background:linear-gradient(150deg,#6da2ff,#2f6bff 60%,#1d4ed8);box-shadow:0 7px 13px -10px rgba(47,107,255,.8)}
.aw-appbar-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.aw-appbar-text b{font-size:10px;font-weight:700;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.aw-appbar-text span{font-size:7px;color:#8aa0be;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.aw-appbar-chip{width:22px;height:22px;flex:none;border-radius:50%;display:grid;place-items:center;color:#4f79b4;background:#eaf2ff;
  border:1px solid #d9e8fc}
.aw-app-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:14px 14px 16px;display:flex;flex-direction:column;gap:11px;
  overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#bfd2e9 transparent}
.aw-app-scroll > *{flex:none}
.aw-preview-scroll > *{flex:none}
.aw-app-scroll::-webkit-scrollbar{width:5px}
.aw-app-scroll::-webkit-scrollbar-track{background:transparent}
.aw-app-scroll::-webkit-scrollbar-thumb{background:#c5d7ec;border-radius:999px}
.aw-greeting{display:flex;flex-direction:column;gap:3px;padding:1px 1px 0}
.aw-greeting small{font-size:8px;color:#89a1c2;font-weight:650;letter-spacing:.3px}
.aw-greeting h4{margin:0;font-size:16px;line-height:1.28;font-weight:700;letter-spacing:-.2px;color:#16345c;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.aw-hero{position:relative;overflow:hidden;border-radius:16px;padding:13px 13px 12px;color:#fff;
  background:linear-gradient(140deg,#5f97ff,#2f6bff 62%,#1d4ed8);box-shadow:0 17px 28px -22px rgba(47,107,255,.9)}
.aw-hero:before{content:"";position:absolute;width:130px;height:130px;border-radius:50%;right:-40px;top:-52px;
  background:radial-gradient(circle,rgba(255,255,255,.26),transparent 70%)}
.aw-hero-top{display:flex;align-items:center;gap:6px;margin-bottom:9px;position:relative;z-index:1}
.aw-hero-chip{font-size:7px;font-weight:700;letter-spacing:.35px;text-transform:uppercase;border:1px solid rgba(255,255,255,.33);
  border-radius:999px;padding:2px 6px;background:rgba(255,255,255,.13)}
.aw-hero-icon{margin-left:auto;opacity:.8}
.aw-hero h5{margin:0 0 4px;font-size:12px;font-weight:700;line-height:1.35;position:relative;z-index:1}
.aw-hero p{margin:0;font-size:8.5px;line-height:1.55;opacity:.84;position:relative;z-index:1;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.aw-hero-foot{display:flex;align-items:center;gap:4px;margin-top:10px;font-size:7.5px;font-weight:650;opacity:.9;position:relative;z-index:1}
.aw-sec-head{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:1px 2px 0}
.aw-sec-head b{font-size:9.5px;font-weight:700;color:#294565}
.aw-sec-head span{font-size:7.5px;color:#89a1c2}
.aw-quick{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}
.aw-quick button{border:1px solid #e3edfb;border-radius:12px;background:#fff;padding:8px 3px;display:flex;flex-direction:column;
  align-items:center;gap:5px;color:#3d5b80;font-size:7.5px;font-weight:600;cursor:pointer;min-width:0;
  box-shadow:0 7px 15px -16px rgba(25,60,110,.5)}
.aw-quick button span:last-child{max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.aw-quick-icon{width:25px;height:25px;border-radius:8px;display:grid;place-items:center;color:#2f6bff;background:#edf4ff;
  border:1px solid #dbe9fe}
.aw-list-card{display:flex;flex-direction:column;border:1px solid #e4edfa;border-radius:14px;background:#fff;overflow:hidden}
.aw-list-row{display:flex;align-items:center;gap:8px;padding:9px 10px;border-bottom:1px solid #f0f5fc}
.aw-list-row:last-child{border-bottom:0}
.aw-list-avatar{width:24px;height:24px;flex:none;border-radius:8px;display:grid;place-items:center;color:#4b7bc2;background:#eef5ff}
.aw-list-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.aw-list-text b{font-size:8.5px;font-weight:650;color:#305073;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.aw-list-text span{font-size:7px;color:#93a8c4}
.aw-list-badge{font-size:7px;font-weight:650;color:#2f6bff;background:#eef5ff;border:1px solid #dbe9fe;border-radius:5px;padding:1px 4px}
.aw-tabbar{flex:none;display:flex;align-items:center;justify-content:space-around;height:46px;padding:0 9px 5px;
  background:rgba(255,255,255,.92);border-top:1px solid #e8f0fb}
.aw-tab{display:flex;flex-direction:column;align-items:center;gap:2px;border:0;background:transparent;color:#9db0ca;
  font-size:7px;font-weight:600;cursor:pointer;min-width:42px;padding:4px 2px 0}
.aw-tab.is-on{color:var(--aw-blue)}
.aw-tab.is-on .aw-tab-icon{background:#eaf2ff;border-color:#d6e6ff}
.aw-tab-icon{width:24px;height:23px;border-radius:7px;border:1px solid transparent;display:grid;place-items:center;overflow:visible}
.aw-page-hero{display:flex;flex-direction:column;gap:4px;padding:4px 2px 2px}
.aw-page-hero b{font-size:16px;font-weight:700;color:#17345c}
.aw-page-hero span{font-size:8px;color:#8ba1c0;line-height:1.5}
.aw-page-block{display:flex;flex-direction:column;gap:6px;border:1px solid #e4edfa;border-radius:14px;background:#fff;padding:11px}
.aw-page-block b{font-size:9px;color:#2d4b70;font-weight:700}
.aw-page-block p{margin:0;font-size:8px;line-height:1.6;color:#8399b8}
.aw-page-bar{height:7px;border-radius:5px;background:#eef4fd;overflow:hidden}
.aw-page-bar i{display:block;height:100%;border-radius:5px;background:linear-gradient(90deg,#7faaff,#2f6bff)}
.aw-page-chip-row{display:flex;flex-wrap:wrap;gap:4px}
.aw-page-chip{font-size:7px;color:#5a77a0;border:1px solid #e0ebf9;border-radius:999px;padding:2px 6px;background:#fafcff}

/* preview.json-driven native app preview */
.aw-preview-app{--aw-preview-accent:#2f6bff;background:linear-gradient(180deg,#f6faff,#edf5ff)}
.aw-preview-scroll{gap:10px;padding:11px 14px 16px}
.aw-preview-caps{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
.aw-preview-cap{display:inline-flex;align-items:center;gap:3px;height:17px;padding:0 5px;border-radius:999px;
  border:1px solid #d8e7fb;background:#f5faff;color:#5f7da5;font-size:7.5px;font-weight:650;white-space:nowrap}
.aw-preview-cap svg{color:#4f8ee8}
.aw-preview-head{display:flex;align-items:flex-start;gap:8px}
.aw-preview-head-text{flex:1;min-width:0}
.aw-preview-head h4{margin:0;font-size:20px;line-height:1.2;font-weight:750;letter-spacing:-.3px;color:#16345c;
  overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.aw-preview-head p{margin:4px 0 0;font-size:8.5px;line-height:1.45;color:#8399b8;overflow:hidden;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.aw-preview-action{flex:none;height:24px;padding:0 8px;display:inline-flex;align-items:center;border-radius:8px;
  border:1px solid #d4e4fb;background:#fff;color:var(--aw-preview-accent);font-size:8px;font-weight:700}
button.aw-preview-action{cursor:pointer;font-family:inherit}
.aw-preview-row.is-link,.aw-preview-card.is-link,.aw-preview-grid-card.is-link{cursor:pointer}
.aw-preview-row.is-link:hover{background:#f5f9ff}
.aw-preview-card.is-link:hover,.aw-preview-grid-card.is-link:hover{border-color:#bcd4f5;background:#f7fbff}
.aw-preview-hero{position:relative;overflow:hidden;border-radius:16px;padding:13px;color:#fff;
  background:linear-gradient(145deg,var(--aw-preview-accent),#1747b8);
  box-shadow:0 17px 28px -22px rgba(47,107,255,.9)}
.aw-preview-hero:before{content:"";position:absolute;width:150px;height:150px;border-radius:50%;right:-45px;top:-70px;
  background:radial-gradient(circle,rgba(255,255,255,.22),transparent 68%)}
.aw-preview-hero-top{display:flex;align-items:center;justify-content:space-between;gap:8px;position:relative;z-index:1}
.aw-preview-hero-top span:first-child{font-size:8.5px;font-weight:650;opacity:.9}
.aw-preview-hero-icon{font-size:25px;line-height:1.35;opacity:.9;display:inline-flex;align-items:center;justify-content:center;
  min-width:28px;min-height:28px;overflow:visible}
.aw-preview-glyph{display:inline-flex;align-items:center;justify-content:center;line-height:1.35;min-width:1em;min-height:1em;
  overflow:visible;font-family:"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji","Segoe UI Symbol",sans-serif}
.aw-preview-glyph svg{display:block;overflow:visible}
.aw-preview-app-image{width:24px;height:24px;border-radius:7px;object-fit:cover;display:block;background:#fff}
.aw-preview-hero-image{display:block;width:100%;height:92px;object-fit:contain;border-radius:10px;margin-top:9px;
  position:relative;z-index:1;background:rgba(255,255,255,.12)}
.aw-preview-row-image{width:23px;height:23px;border-radius:7px;object-fit:contain;flex:none;display:block;background:#eef5ff}
.aw-preview-card-image{display:block;width:100%;height:72px;object-fit:contain;border-radius:8px;margin-bottom:3px;background:#eef5ff}
.aw-preview-grid-image{display:block;width:100%;height:64px;object-fit:contain;border-radius:8px;margin-bottom:3px;background:#eef5ff}
.aw-app-icon-image{width:100%;height:100%;border-radius:inherit;object-fit:cover;display:block}
.aw-preview-value{margin-top:4px;font-size:40px;line-height:1.05;font-weight:300;letter-spacing:-1.5px;
  position:relative;z-index:1}
.aw-preview-caption{margin-top:5px;font-size:8.5px;line-height:1.5;opacity:.84;position:relative;z-index:1}
.aw-preview-hero p{margin:7px 0 0;font-size:8px;line-height:1.55;opacity:.78;position:relative;z-index:1;
  display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.aw-preview-section{display:flex;flex-direction:column;gap:6px}
.aw-preview-section-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;padding:0 1px}
.aw-preview-section-head b{font-size:9.5px;font-weight:700;color:#294565}
.aw-preview-section-head span{font-size:7.5px;color:#8ba1c0}
.aw-preview-chips{display:flex;gap:5px;overflow-x:auto;padding:1px 0 3px}
.aw-preview-chips::-webkit-scrollbar{height:0}
.aw-preview-chip{flex:none;min-width:44px;padding:7px 6px;border-radius:10px;border:1px solid #e2edfb;background:#fff;
  color:#44648a;font-size:7.5px;font-weight:600;text-align:center;white-space:nowrap;box-shadow:0 5px 12px -14px rgba(30,70,130,.55)}
.aw-preview-list{display:flex;flex-direction:column;border:1px solid #e3edfa;border-radius:12px;background:#fff;overflow:hidden}
.aw-preview-row{display:flex;align-items:center;gap:7px;min-height:34px;padding:7px 9px;border-bottom:1px solid #eff5fc}
.aw-preview-row:last-child{border-bottom:0}
.aw-preview-row-icon{width:23px;height:23px;flex:none;display:grid;place-items:center;border-radius:7px;color:#3d79c5;
  background:#edf5ff;font-size:12px;line-height:1.35;overflow:visible;
  font-family:"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji","Segoe UI Symbol",sans-serif}
.aw-preview-row-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.aw-preview-row-text b{font-size:8.5px;font-weight:650;color:#2f4e72;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.aw-preview-row-text span{font-size:7px;color:#90a3bd;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.aw-preview-row-meta{flex:none;max-width:90px;font-size:8px;font-weight:650;color:#5f7ca1;text-align:right;
  overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.aw-preview-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.aw-preview-grid-card{display:flex;flex-direction:column;gap:3px;padding:9px 10px;border:1px solid #e3edfb;border-radius:11px;
  background:#fff;box-shadow:0 6px 14px -16px rgba(30,70,130,.45)}
.aw-preview-grid-card span{font-size:7.5px;color:#8ba1c0}
.aw-preview-grid-card b{font-size:12px;font-weight:700;color:#2f5f98;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.aw-preview-cards{display:flex;flex-direction:column;gap:6px}
.aw-preview-card{padding:9px 10px;border:1px solid #e3edfb;border-radius:11px;background:#fff;
  display:flex;flex-direction:column;gap:3px;box-shadow:0 6px 14px -16px rgba(30,70,130,.45)}
.aw-preview-card b{font-size:9px;font-weight:700;color:#2e4d71}
.aw-preview-card span{font-size:7.5px;color:#8da2bd}
.aw-preview-card p{margin:1px 0 0;font-size:8px;line-height:1.55;color:#7d93b0;display:-webkit-box;
  -webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.aw-preview-paragraph{margin:0;font-size:8px;line-height:1.6;color:#7d93b0}
.aw-preview-footer{margin:2px 0 0;text-align:center;font-size:7px;line-height:1.5;color:#9fb1c8}
.aw-preview-mark{flex:none;font-size:6.5px;font-weight:800;letter-spacing:.7px;color:#75a0d6;border:1px solid #d9e8fb;
  border-radius:999px;padding:2px 5px;background:#f6faff}
.aw-preview-tab-glyph{font-size:14px;line-height:1.35;color:inherit;overflow:visible;
  font-family:"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji","Segoe UI Symbol",sans-serif}
.aw-preview-pending{background:#f7faff}
.aw-preview-pending-body{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;
  padding:24px 20px;text-align:center;color:#8ca0ba}
.aw-preview-pending-icon{width:42px;height:42px;display:grid;place-items:center;border-radius:14px;color:#4f86d6;
  background:#eef5ff;border:1px solid #d9e8fb}
.aw-preview-pending-body b{font-size:12px;font-weight:700;color:#3c5578}
.aw-preview-pending-body p{margin:0;font-size:9px;line-height:1.65;max-width:230px}

/* controls */
.aw-controls{flex:none;width:108px;display:flex;flex-direction:column;gap:9px;align-self:center}
.aw-controls-title{font-size:8.5px;font-weight:750;letter-spacing:1.2px;color:#94a8ca;text-transform:uppercase;padding-left:2px}
.aw-control-row{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.aw-control{display:flex;align-items:center;justify-content:center;border:1px solid #dbe8f8;border-radius:9px;background:#fff;
  color:#4a6386;padding:8px 6px;cursor:pointer;box-shadow:0 7px 16px -18px rgba(26,60,110,.55);
  transition:background .14s,border-color .14s,color .14s;min-width:0}
.aw-control:hover{background:#f2f7ff;border-color:#bcd4f5;color:#1d3358}
.aw-control.is-on{background:#edf4ff;border-color:#b9d1f5;color:var(--aw-deep)}
.aw-control svg{flex:none}
.aw-vm-foot{flex:none;padding:4px 18px 10px;text-align:center;font-size:9px;color:#93a5c0}
.aw-vm-empty{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:24px;text-align:center;color:#8399b8}
.aw-vm-empty b{font-size:13px;color:#334d72;font-weight:650}

/* right cards */
.aw-cards{display:flex;flex-direction:column;min-height:0;border-left:1px solid var(--aw-line);background:#fff}
.aw-cards-top{flex:none;display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--aw-line);
  background:linear-gradient(180deg,#fbfdff,#f5f9ff)}
.aw-exit{flex:1;min-width:0;display:flex;align-items:center;gap:7px;height:32px;padding:0 10px;border-radius:9px;
  border:1px solid var(--aw-blueline);background:#fff;color:var(--aw-deep);font-size:11px;font-weight:650;
  cursor:pointer;transition:background .14s,border-color .14s}
.aw-exit:hover:not(:disabled){background:#eef5ff;border-color:#a9c6f5}
.aw-exit:disabled{opacity:.55;cursor:not-allowed;color:#7c8aa5;border-color:var(--aw-line2)}
.aw-exit span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.aw-exit em{font-style:normal;margin-left:auto;font-size:9px;color:#9db0cc;font-weight:500;white-space:nowrap}
.aw-cards-scroll{flex:1;min-height:0;overflow:auto;padding:11px 12px 16px;display:flex;flex-direction:column;gap:9px}
.aw-card{border:1px solid var(--aw-line);border-radius:12px;background:#fff;overflow:hidden;
  box-shadow:0 6px 16px -16px rgba(16,38,80,.32)}
.aw-card-head{display:flex;align-items:center;gap:8px;padding:10px 12px 0}
.aw-step{width:24px;height:22px;flex:none;border-radius:7px;display:grid;place-items:center;font-size:8px;font-weight:750;
  letter-spacing:-.2px;color:var(--aw-blue);background:var(--aw-softblue);border:1px solid var(--aw-blueline)}
.aw-card-title{flex:1;min-width:0;font-size:12px;font-weight:680;color:#22314e;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.aw-card-chip{flex:none;font-size:8.5px;font-weight:650;color:#7c8aa5;border:1px solid var(--aw-line);border-radius:5px;
  padding:1px 5px;background:#fafcff;white-space:nowrap}
.aw-card-body{padding:8px 12px 12px;display:flex;flex-direction:column;gap:7px}
.aw-label{font-size:9.5px;font-weight:650;letter-spacing:.2px;color:#72839f}
.aw-input,.aw-textarea,.aw-select{width:100%;border-radius:8px;border:1px solid #dfe8f6;background:#fbfdff;color:var(--aw-ink);
  font-size:11px;line-height:1.6;padding:7px 9px;outline:none;transition:border-color .15s,box-shadow .15s,background .15s}
.aw-input::placeholder,.aw-textarea::placeholder{color:#a7b4ca}
.aw-input:focus,.aw-textarea:focus,.aw-select:focus{border-color:var(--aw-blue);background:#fff;box-shadow:0 0 0 3px rgba(47,107,255,.12)}
.aw-textarea{resize:vertical;min-height:54px}
.aw-textarea.is-tall{min-height:72px}
.aw-select{appearance:none;background-image:linear-gradient(45deg,transparent 50%,#8da1bd 50%),linear-gradient(135deg,#8da1bd 50%,transparent 50%);
  background-position:calc(100% - 12px) 50%,calc(100% - 8px) 50%;background-size:4px 4px,4px 4px;background-repeat:no-repeat;padding-right:24px}
.aw-select option{background:#fff;color:#1b2b45}
.aw-field-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.aw-field-grid .aw-input{min-width:0}
.aw-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.aw-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:29px;padding:0 10px;border-radius:8px;
  border:1px solid var(--aw-line2);background:#fff;color:#465a7c;font-size:10.5px;font-weight:650;cursor:pointer;
  white-space:nowrap;transition:background .14s,border-color .14s,color .14s}
.aw-btn:hover:not(:disabled){background:#f5f9ff;border-color:#b9d0f3;color:#1d3358}
.aw-btn:disabled{opacity:.5;cursor:not-allowed}
.aw-btn.is-primary{border-color:transparent;color:#fff;background:linear-gradient(135deg,#4a86ff,#2f6bff 58%,#1d4ed8);
  box-shadow:0 10px 20px -15px rgba(47,107,255,.9)}
.aw-btn.is-primary:hover:not(:disabled){filter:brightness(1.05);color:#fff}
.aw-btn.is-ghost{border-color:transparent;background:transparent;color:#5a6c8f}
.aw-btn.is-ghost:hover:not(:disabled){background:#eaf2ff;color:var(--aw-deep)}
.aw-btn.is-wide{width:100%}
.aw-note{font-size:9.5px;line-height:1.65;color:#8a9ab4;margin:0}
.aw-note.is-error{color:#d33b3b}
.aw-note.is-ok{color:#1d4ed8}
.aw-meta{display:flex;flex-wrap:wrap;gap:5px 10px;font-size:9.5px;color:#93a3bd}
.aw-meta b{color:#40546f;font-weight:650}
.aw-path{display:flex;align-items:center;gap:6px;border:1px solid #e4edfa;border-radius:8px;background:#f9fcff;padding:6px 7px}
.aw-path code{flex:1;min-width:0;font-family:Consolas,"SFMono-Regular",monospace;font-size:8px;color:#5f7697;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aw-path button{flex:none}
.aw-session-box{border:1px solid #e2ecfa;border-radius:9px;background:#f9fcff;padding:8px 9px;display:flex;
  flex-direction:column;gap:4px}
.aw-session-line{display:flex;align-items:center;gap:6px;font-size:9px;color:#8798b6}
.aw-session-line b{color:#40546f;font-weight:650;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aw-session-line em{margin-left:auto;font-style:normal;color:#6f86a9;font-weight:600;white-space:nowrap}
.aw-session-box code{font-family:Consolas,"SFMono-Regular",monospace;font-size:7.5px;color:#7290b6;overflow:hidden;
  text-overflow:ellipsis;white-space:nowrap}
.aw-sent{border:1px solid #e4edfa;border-radius:9px;background:#fbfdff;padding:8px 9px;display:flex;flex-direction:column;gap:4px}
.aw-sent-head{display:flex;align-items:center;gap:6px;font-size:8.5px;color:#8c9db7}
.aw-sent-head b{font-size:8.5px;font-weight:700;color:var(--aw-deep);border:1px solid var(--aw-blueline);
  background:var(--aw-softblue);border-radius:4px;padding:1px 4px}
.aw-sent-head time{margin-left:auto;font-variant-numeric:tabular-nums;white-space:nowrap}
.aw-sent p{margin:0;font-size:10px;line-height:1.6;color:#425879;white-space:pre-wrap;overflow-wrap:anywhere;
  max-height:108px;overflow:auto}
.aw-cards-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;padding:34px 18px;
  text-align:center;color:#8b9cb6}
.aw-cards-empty b{font-size:12.5px;color:#334d72;font-weight:650}
.aw-cards-empty span{font-size:10px;line-height:1.7;max-width:240px}

/* seven-step build flow */
.aw-flow-progress{flex:none;display:flex;flex-direction:column;gap:6px;padding:7px 9px;border:1px solid #e1ecfb;
  border-radius:10px;background:linear-gradient(180deg,#fbfdff,#f4f9ff)}
.aw-flow-progress-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.aw-flow-progress-head span{font-size:7.5px;font-weight:700;color:#91a5c2;letter-spacing:.2px}
.aw-flow-progress-head b{font-size:8.5px;font-weight:700;color:#46668f;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.aw-flow-progress-dots{display:flex;gap:3px;width:100%}
.aw-flow-progress-dot{flex:1;height:3px;border-radius:999px;background:#dfeafa}
.aw-flow-progress-dot.is-done{background:#89b6fb}
.aw-flow-progress-dot.is-current{background:#2f6bff;box-shadow:0 0 0 1px rgba(47,107,255,.16)}
.aw-flow-card{border-color:#e0eafa;transition:border-color .18s,box-shadow .18s,background .18s}
.aw-flow-card.is-active,.aw-flow-card.is-form{border-color:#bdd6fb;background:linear-gradient(180deg,#fbfdff,#f5faff);
  box-shadow:0 10px 26px -22px rgba(47,107,255,.7),inset 2px 0 0 var(--aw-blue)}
.aw-flow-card.is-done{border-color:#d8e5f8;background:linear-gradient(180deg,#ffffff,#f8fbff)}
.aw-flow-card.is-skipped{border-color:#e3eef7;background:#fbfdff}
.aw-flow-card.is-update{border-color:#cfe0fb;background:linear-gradient(180deg,#ffffff,#f7fbff);
  box-shadow:0 10px 26px -24px rgba(47,107,255,.55),inset 2px 0 0 #2f6bff}
.aw-flow-state{flex:none;width:22px;height:22px;display:grid;place-items:center;border-radius:50%}
.aw-flow-check{color:#2f6bff;background:#edf4ff;border:1px solid #d6e6ff}
.aw-flow-pending{background:#f7faff;border:1px solid #dfe9f7}
.aw-flow-pending:after{content:"";width:6px;height:6px;border-radius:50%;background:#b8c9e0}
.aw-spinner{width:14px;height:14px;border-radius:50%;border:2px solid #dce9fb;border-top-color:var(--aw-blue);
  animation:aw-spin .8s linear infinite;display:inline-block;flex:none}
.aw-flow-state .aw-spinner{width:13px;height:13px;border-width:2px}
.aw-step{font-variant-numeric:tabular-nums}
.aw-skeleton{display:flex;flex-direction:column;gap:4px}
.aw-skeleton-row{display:flex;align-items:center;gap:6px;border:1px solid #eaf1fb;border-radius:7px;
  background:#fbfdff;padding:5px 7px;font-size:9px;color:#5c7190}
.aw-skeleton-row.is-ok{background:#f7fbff;border-color:#dce8f8;color:#3f5f8c}
.aw-skeleton-icon{width:14px;height:14px;flex:none;display:grid;place-items:center;border-radius:50%;
  border:1px solid #d8e5f5;background:#fff;color:#8fa3bd;font-size:8px;font-weight:750}
.aw-skeleton-row.is-ok .aw-skeleton-icon{color:#fff;background:#2f6bff;border-color:#2f6bff}
.aw-flow-list{display:flex;flex-direction:column;gap:3px;font-size:9px;color:#5d7392}
.aw-flow-list span{display:flex;align-items:center;gap:5px;min-width:0}
.aw-flow-list code{flex:1;min-width:0;font-family:Consolas,"SFMono-Regular",monospace;font-size:8px;color:#667f9e;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:#f7fbff;border:1px solid #e9f1fb;border-radius:4px;padding:2px 4px}
.aw-flow-list b{flex:none;color:#2f6bff;font-weight:650}
.aw-flow-path{display:flex;align-items:center;gap:5px;border:1px solid #e4edfa;border-radius:7px;background:#f9fcff;padding:5px 6px}
.aw-flow-path code{flex:1;min-width:0;font-family:Consolas,"SFMono-Regular",monospace;font-size:8px;color:#5f7697;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aw-flow-summary{display:grid;grid-template-columns:78px minmax(0,1fr);gap:4px 7px;font-size:9.5px;color:#8798b6}
.aw-flow-summary b{color:#40546f;font-weight:600;overflow-wrap:anywhere}
.aw-flow-wait{display:flex;align-items:center;gap:6px;font-size:9px;color:#879bb7;line-height:1.5}
.aw-field-error{font-size:9px;line-height:1.45;color:#d33b3b}
.aw-input.is-error{border-color:#e7a3a3;background:#fffafa}
.aw-input.is-error:focus{border-color:#d33b3b;box-shadow:0 0 0 3px rgba(211,59,59,.12)}
.aw-flow-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.aw-flow-note{font-size:9px;line-height:1.55;color:#93a5c0;margin:0}
.aw-flow-note b{color:#40546f;font-weight:650}

/* approval: bottom-left of the workbench, × / ✓ */
.aw-approval{
  --aw-canvas:#f2f7ff;--aw-surface:#ffffff;--aw-soft:#f8fbff;--aw-line:#e2ebf8;--aw-line2:#d2e2f7;
  --aw-ink:#0f1b31;--aw-ink2:#536586;--aw-ink3:#8798b6;
  --aw-blue:#2f6bff;--aw-deep:#1d4ed8;--aw-softblue:#eaf2ff;--aw-blueline:#cdddff;
  position:fixed;left:18px;bottom:16px;z-index:1200;width:min(368px,calc(100vw - 36px));pointer-events:auto;
  display:flex;flex-direction:column;gap:7px;padding:10px 11px;border-radius:12px;color-scheme:light;
  border:1px solid var(--aw-blueline);background:linear-gradient(180deg,#ffffff,#f6faff);
  box-shadow:0 22px 48px -30px rgba(15,27,49,.55);animation:aw-in .16s ease;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",ui-sans-serif,sans-serif}
.aw-approval,.aw-approval *,.aw-approval *:before,.aw-approval *:after{box-sizing:border-box}
.aw-approval-head{display:flex;align-items:center;gap:6px;min-width:0}
.aw-approval-mark{width:20px;height:20px;flex:none;display:grid;place-items:center;border-radius:7px;color:var(--aw-blue);
  background:#fff;border:1px solid #d7e4fb}
.aw-approval-title{font-size:10.5px;font-weight:700;color:var(--aw-deep)}
.aw-approval-tool{margin-left:auto;max-width:145px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:8.5px;
  color:#8b9db8;font-family:Consolas,"SFMono-Regular",monospace}
.aw-approval-text{margin:0;max-height:44px;overflow:auto;font-size:9.5px;line-height:14px;color:#586b8a;overflow-wrap:anywhere}
.aw-approval-actions{display:flex;justify-content:flex-end;gap:6px}
.aw-approval-btn{height:27px;min-width:36px;border-radius:8px;border:1px solid #cddcf6;background:#fff;color:#3f4f72;
  font-size:12px;font-weight:700;cursor:pointer;display:grid;place-items:center;transition:background .14s,border-color .14s}
.aw-approval-btn:hover:not(:disabled){background:#f5f9ff;border-color:#a9c6f5}
.aw-approval-btn.is-reject{color:#b45353;border-color:#f1d2d2;background:#fffafa}
.aw-approval-btn.is-reject:hover:not(:disabled){background:#fdf1f1;border-color:#e9baba}
.aw-approval-btn.is-allow{border-color:transparent;color:#fff;background:linear-gradient(135deg,#4a86ff,#2f6bff)}
.aw-approval-btn:disabled{opacity:.55;cursor:not-allowed}

.aw-toast{position:fixed;left:50%;bottom:24px;z-index:1210;pointer-events:none;transform:translateX(-50%);display:flex;align-items:center;gap:7px;
  max-width:min(560px,calc(100vw - 40px));padding:8px 13px;border-radius:9px;font-size:10.5px;color:#eaf1ff;
  background:#101c33;border:1px solid rgba(255,255,255,.08);box-shadow:0 18px 40px -24px rgba(0,0,0,.55)}
.aw-toast.is-error{background:#2a1418;border-color:rgba(248,113,113,.4);color:#fee2e2}
.aw-crash{position:fixed;right:22px;bottom:78px;z-index:1300;pointer-events:auto;display:flex;align-items:center;gap:8px;
  max-width:min(440px,calc(100vw - 44px));padding:9px 12px;border-radius:9px;border:1px solid #f7c9c9;background:#fff5f5;
  color:#b91c1c;font:11.5px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
.aw-crash button{flex:none;height:24px;padding:0 9px;border-radius:6px;border:1px solid #f0b4b4;background:#fff;
  color:#b91c1c;font:inherit;font-size:10.5px;font-weight:650;cursor:pointer}

/* sidebar footer entry */
.aw-side{display:flex;align-items:center;gap:9px;width:100%;min-height:32px;padding:6px 9px;border:0;border-radius:8px;
  background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;text-align:left;cursor:pointer;
  transition:background-color .15s ease,color .15s ease}
.aw-side:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary)}
.aw-side:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary,#2f6bff));outline-offset:-2px}
.aw-side svg{flex:none;color:#2f6bff}
.aw-side-label{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
[data-sidebar-collapsed=true] .aw-side-label{display:none}
[class*="footerActions"]:has(.aw-side){flex-direction:column;align-items:stretch;gap:2px}

@keyframes aw-fade{from{opacity:0}to{opacity:1}}
@keyframes aw-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
@keyframes aw-pulse{0%,100%{opacity:1}50%{opacity:.55}}
@keyframes aw-spin{to{transform:rotate(360deg)}}
.aw-list::-webkit-scrollbar,.aw-cards-scroll::-webkit-scrollbar{width:7px}
.aw-list::-webkit-scrollbar-thumb,.aw-cards-scroll::-webkit-scrollbar-thumb{background:#d3dfef;border-radius:999px;
  border:2px solid transparent;background-clip:padding-box}

@media (max-width:1320px){
  .aw-body{grid-template-columns:228px minmax(0,1fr) 322px}
  .aw-body.is-rail-collapsed{grid-template-columns:62px minmax(0,1fr) 322px}
  .aw-vm-stage{gap:16px;padding:14px 14px 4px}
  .aw-controls{width:100px}
  .aw-phone{width:min(320px,34vh)}
}
@media (max-width:1120px){
  .aw-body{grid-template-columns:212px minmax(0,1fr) 300px}
  .aw-body.is-rail-collapsed{grid-template-columns:62px minmax(0,1fr) 300px}
  .aw-controls{display:none}
  .aw-vm-stage{gap:0;padding:14px 10px 4px}
  .aw-phone{width:min(336px,34vh)}
  .aw-brand p{max-width:260px}
}
@media (max-width:940px){
  .aw-body{grid-template-columns:1fr;overflow:auto;display:block}
  .aw-rail{display:none}
  .aw-vm{min-height:620px}
  .aw-cards{border-left:0;border-top:1px solid var(--aw-line)}
  .aw-head{height:auto;padding:9px 12px;flex-wrap:wrap;gap:8px}
  .aw-head-meta{margin-left:0}
  .aw-brand p{display:none}
  .aw-phone{width:min(326px,34vh)}
}
@media (prefers-reduced-motion:reduce){
  .aw-overlay,.aw-approval,.aw-dot.is-on,.aw-live .aw-dot,.aw-phone,.aw-spinner{animation:none;transition:none}
}
`;

    /* ------------------------------------------------------------------ */
    /* Sidebar entry                                                       */
    /* ------------------------------------------------------------------ */

    function SidebarEntry(props) {
      return h('button', {
        type: 'button',
        className: 'aw-side',
        title: '安卓原生应用工作台',
        'aria-label': '安卓原生应用工作台',
        onClick: () => launcher.set(true),
      },
        h(RobotMark, { size: 16 }),
        props.wide === false ? null : h('span', { className: 'aw-side-label' }, '安卓原生应用工作台'),
      );
    }

    /* ------------------------------------------------------------------ */
    /* Virtual device                                                      */
    /* ------------------------------------------------------------------ */

    const TAB_ICONS = ['home', 'list', 'user'];

    function LockScreen(props) {
      return h('div', {
        className: 'aw-lock',
        role: 'button',
        tabIndex: 0,
        'aria-label': '唤醒虚拟机',
        onClick: () => {
          props.setSleeping(false);
          props.setView('home');
        },
        onKeyDown: (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            props.setSleeping(false);
            props.setView('home');
          }
        },
      },
        h('span', { className: 'aw-lock-icon' }, h(Icon, { name: 'lock', size: 14 })),
        h('span', { className: 'aw-lock-time' }, '9:41'),
        h('span', { className: 'aw-lock-date' }, '11月27日 星期四'),
        h('span', { className: 'aw-lock-hint' }, '点击唤醒 · 虚拟机'),
        h('span', { className: 'aw-lock-swipe' }),
      );
    }

    function HomeScreen(props) {
      const project = props.project;
      const appImage = props.preview && props.preview.app ? props.preview.app.image : '';
      return h('div', { className: 'aw-home' },
        h('div', { className: 'aw-home-top' },
          h('span', { className: 'aw-home-time' }, '9:41'),
          h('span', { className: 'aw-home-date' }, '11月27日 星期四 · 晴 18°'),
        ),
        h('div', { className: 'aw-widget' },
          h('span', { className: 'aw-widget-icon' }, h(Icon, { name: 'spark', size: 14 })),
          h('span', { className: 'aw-widget-text' },
            h('b', null, project ? project.title : '安卓原生应用工作台'),
            h('span', null, project ? (project.appType + ' · ' + project.versionName + ' · 预览中') : '从左侧新建一个应用项目'),
          ),
        ),
        h('div', { className: 'aw-app-grid' },
          h('button', {
            type: 'button',
            className: 'aw-app-launch',
            onClick: () => props.setView('app'),
            title: '运行应用预览',
          },
            h('span', { className: 'aw-app-icon' }, appImage
              ? h(PreviewImage, { className: 'aw-app-icon-image', src: appImage, alt: project ? project.title : '应用' })
              : h(RobotMark, { size: 21 })),
            h('span', null, project ? project.title : '我的应用'),
          ),
          ['内容', '相册', '设置'].map((label, index) => h('span', { key: label, className: 'aw-dummy-app' },
            h('span', { className: 'aw-dummy-icon' }, h(Icon, { name: ['list', 'grid', 'power'][index], size: 16 })),
            h('span', null, label),
          )),
        ),
        h('div', { className: 'aw-dock' },
          h('span', null, h(Icon, { name: 'phone', size: 12 })),
          h('span', null, h(Icon, { name: 'list', size: 12 })),
          h('span', null, h(Icon, { name: 'folder', size: 12 })),
          h('span', null, h(Icon, { name: 'user', size: 12 })),
        ),
        h('span', { className: 'aw-home-hint' }, '点击应用图标进入预览'),
      );
    }

    function AppHomeTab(props) {
      const project = props.project;
      const screens = Array.isArray(project.screens) ? project.screens : [];
      const brief = project.brief || '在右侧卡片里补充应用定位，这里会同步显示。';
      return h(React.Fragment, null,
        h('div', { className: 'aw-greeting' },
          h('small', null, '你好，欢迎回来'),
          h('h4', null, project.title),
        ),
        h('div', { className: 'aw-hero' },
          h('div', { className: 'aw-hero-top' },
            h('span', { className: 'aw-hero-chip' }, project.appType + ' · ' + project.versionName),
            h('span', { className: 'aw-hero-icon' }, h(Icon, { name: 'spark', size: 14 })),
          ),
          h('h5', null, '把想法变成一个清晰的应用'),
          h('p', null, brief),
          h('div', { className: 'aw-hero-foot' }, h(Icon, { name: 'chevron', size: 11 }), '查看项目概览'),
        ),
        h('div', { className: 'aw-sec-head' },
          h('b', null, '快捷入口'),
          h('span', null, screens.length + ' 个页面'),
        ),
        h('div', { className: 'aw-quick' }, screens.slice(0, 4).map((screen, index) => h('button', {
          key: screen.id || index,
          type: 'button',
          onClick: () => props.setTab(index),
        },
          h('span', { className: 'aw-quick-icon' }, h(Icon, { name: TAB_ICONS[index] || 'grid', size: 12 })),
          h('span', null, screen.title || ('页面 ' + (index + 1))),
        ))),
        h('div', { className: 'aw-sec-head' },
          h('b', null, '项目概览'),
          h('span', null, '本地预览'),
        ),
        h('div', { className: 'aw-list-card' },
          h('div', { className: 'aw-list-row' },
            h('span', { className: 'aw-list-avatar' }, h(Icon, { name: 'code', size: 11 })),
            h('span', { className: 'aw-list-text' }, h('b', null, project.packageName), h('span', null, '应用包名')),
            h('span', { className: 'aw-list-badge' }, project.appType),
          ),
          h('div', { className: 'aw-list-row' },
            h('span', { className: 'aw-list-avatar' }, h(Icon, { name: 'spark', size: 11 })),
            h('span', { className: 'aw-list-text' },
              h('b', null, project.brief ? '定位已填写' : '等待补充应用定位'),
              h('span', null, project.audience ? ('面向 ' + project.audience) : '在右侧卡片完善项目资料'))),
          h('div', { className: 'aw-list-row' },
            h('span', { className: 'aw-list-avatar' }, h(Icon, { name: 'folder', size: 11 })),
            h('span', { className: 'aw-list-text' }, h('b', null, '工作区文件'), h('span', null, project.dir || WORKSPACE_FALLBACK)),
          ),
        ),
      );
    }

    function AppPageTab(props) {
      const project = props.project;
      const screen = props.screen || { title: '页面' };
      return h(React.Fragment, null,
        h('div', { className: 'aw-page-hero' },
          h('b', null, screen.title || '页面'),
          h('span', null, '来自「' + project.title + '」的页面预览 · 在右侧卡片继续定义内容'),
        ),
        h('div', { className: 'aw-page-block' },
          h('b', null, '页面目标'),
          h('p', null, project.brief || '还没有填写应用定位。补充一句话说明，让模型知道这个应用要解决什么问题。'),
        ),
        h('div', { className: 'aw-page-block' },
          h('b', null, '信息结构'),
          h('div', { className: 'aw-page-bar' }, h('i', { style: { width: '76%' } })),
          h('div', { className: 'aw-page-chip-row' },
            h('span', { className: 'aw-page-chip' }, '头部'),
            h('span', { className: 'aw-page-chip' }, '主要内容'),
            h('span', { className: 'aw-page-chip' }, '操作区'),
            h('span', { className: 'aw-page-chip' }, '底部导航'),
          ),
        ),
        h('div', { className: 'aw-page-block' },
          h('b', null, '下一步'),
          h('p', null, '启动右侧会话后，模型会围绕这个项目继续提问和推进。具体卡片步骤在下一轮补齐。'),
        ),
      );
    }

    function PhoneApp(props) {
      const project = props.project;
      const screens = Array.isArray(project.screens) && project.screens.length > 0
        ? project.screens
        : [{ id: 'home', title: '首页', kind: 'home' }];
      const tab = Math.min(props.tab, screens.length - 1);
      const active = screens[tab] || screens[0];
      return h('div', { className: 'aw-app' },
        h('div', { className: 'aw-appbar' },
          h('button', {
            type: 'button',
            title: '回到桌面',
            'aria-label': '回到桌面',
            onClick: () => props.setView('home'),
          }, h(Icon, { name: 'back', size: 12 })),
          h('span', { className: 'aw-appbar-icon' }, h(RobotMark, { size: 15 })),
          h('span', { className: 'aw-appbar-text' },
            h('b', null, project.title),
          ),
          h('span', { className: 'aw-appbar-chip' }, h(Icon, { name: 'spark', size: 11 })),
        ),
        h('div', { className: 'aw-app-scroll' },
          tab === 0
            ? h(AppHomeTab, { project, setTab: props.setTab })
            : h(AppPageTab, { project, screen: active }),
        ),
        h('div', { className: 'aw-tabbar' }, screens.slice(0, 4).map((screen, index) => h('button', {
          key: screen.id || index,
          type: 'button',
          className: 'aw-tab' + (index === tab ? ' is-on' : ''),
          onClick: () => props.setTab(index),
        },
          h('span', { className: 'aw-tab-icon' }, h(Icon, { name: TAB_ICONS[index] || 'grid', size: 13 })),
          h('span', null, screen.title || ('页面 ' + (index + 1))),
        ))),
      );
    }

    const PERMISSION_LABELS = {
      INTERNET: '联网',
      ACCESS_NETWORK_STATE: '网络状态',
      ACCESS_WIFI_STATE: 'Wi-Fi',
      ACCESS_FINE_LOCATION: '定位',
      ACCESS_COARSE_LOCATION: '大致定位',
      CAMERA: '相机',
      RECORD_AUDIO: '麦克风',
      READ_CONTACTS: '通讯录',
      WRITE_CONTACTS: '通讯录',
      READ_EXTERNAL_STORAGE: '存储',
      WRITE_EXTERNAL_STORAGE: '存储',
      POST_NOTIFICATIONS: '通知',
      READ_PHONE_STATE: '电话状态',
      CALL_PHONE: '拨号',
      SEND_SMS: '短信',
      READ_CALENDAR: '日历',
      BODY_SENSORS: '传感器',
      BLUETOOTH: '蓝牙',
      BLUETOOTH_CONNECT: '蓝牙',
      VIBRATE: '振动',
    };

    function permissionLabel(name) {
      const raw = String(name || '').replace(/^android\.permission\./i, '').toUpperCase();
      return PERMISSION_LABELS[raw] || raw.replace(/_/g, ' ').slice(0, 18);
    }

    function PreviewPending(props) {
      return h('div', { className: 'aw-app aw-preview-pending' },
        h('div', { className: 'aw-appbar' },
          h('button', {
            type: 'button',
            title: '回到桌面',
            'aria-label': '回到桌面',
            onClick: () => props.setView('home'),
          }, h(Icon, { name: 'back', size: 12 })),
          h('span', { className: 'aw-appbar-icon' }, h(RobotMark, { size: 15 })),
          h('span', { className: 'aw-appbar-text' },
            h('b', null, props.project ? props.project.title : '应用'),
          ),
        ),
        h('div', { className: 'aw-preview-pending-body' },
          h('span', { className: 'aw-preview-pending-icon' }, h(Icon, { name: 'phone', size: 22 })),
          h('b', null, '应用界面还未生成'),
          h('p', null, props.error || '模型还在生成这个应用的界面；生成完成后会自动显示在这里。'),
        ),
      );
    }

    function PreviewSection(props) {
      const section = props.section;
      const items = Array.isArray(section.items) ? section.items : [];
      if (items.length === 0) return null;
      const navigate = (target) => {
        if (typeof props.onNavigate === 'function' && target) props.onNavigate(target);
      };
      const head = (section.title || section.subtitle)
        ? h('div', { className: 'aw-preview-section-head' },
          h('b', null, section.title || ''),
          section.subtitle ? h('span', null, section.subtitle) : null)
        : null;
      if (section.type === 'chips') {
        return h('section', { className: 'aw-preview-section' }, head,
          h('div', { className: 'aw-preview-chips' }, items.map((item, index) => h('span', {
            key: index,
            className: 'aw-preview-chip',
          }, item.title || item.value || ''))));
      }
      if (section.type === 'grid') {
        return h('section', { className: 'aw-preview-section' }, head,
          h('div', { className: 'aw-preview-grid' }, items.map((item, index) => h('div', {
            key: index,
            className: 'aw-preview-grid-card' + (item.target ? ' is-link' : ''),
            onClick: item.target ? () => navigate(item.target) : undefined,
          },
            h(PreviewImage, { className: 'aw-preview-grid-image', src: item.image, alt: item.title }),
            h('span', null, item.title || ''),
            h('b', null, item.value || item.meta || item.subtitle || ''),
          ))));
      }
      if (section.type === 'cards') {
        return h('section', { className: 'aw-preview-section' }, head,
          h('div', { className: 'aw-preview-cards' }, items.map((item, index) => h('article', {
            key: index,
            className: 'aw-preview-card' + (item.target ? ' is-link' : ''),
            onClick: item.target ? () => navigate(item.target) : undefined,
          },
            h(PreviewImage, { className: 'aw-preview-card-image', src: item.image, alt: item.title }),
            h('b', null, item.title || ''),
            item.subtitle ? h('span', null, item.subtitle) : null,
            item.body ? h('p', null, item.body) : null,
          ))));
      }
      if (section.type === 'paragraph') {
        return h('section', { className: 'aw-preview-section' }, head,
          h('p', { className: 'aw-preview-paragraph' }, items.map((item) => item.title || '').join(' ')));
      }
      return h('section', { className: 'aw-preview-section' }, head,
        h('div', { className: 'aw-preview-list' }, items.map((item, index) => h('div', {
          key: index,
          className: 'aw-preview-row' + (item.target ? ' is-link' : ''),
          onClick: item.target ? () => navigate(item.target) : undefined,
        },
          item.image
            ? h(PreviewImage, { className: 'aw-preview-row-image', src: item.image, alt: item.title })
            : h('span', { className: 'aw-preview-row-icon' }, item.icon
              ? h(PreviewGlyph, { value: item.icon, size: 12 })
              : '·'),
          h('span', { className: 'aw-preview-row-text' },
            h('b', null, item.title || ''),
            item.subtitle ? h('span', null, item.subtitle) : null),
          h('span', { className: 'aw-preview-row-meta' }, item.meta || item.value || ''),
        ))));
    }

    function PreviewApp(props) {
      const preview = props.preview;
      const project = props.project;
      const screens = preview.screens;
      const tab = Math.min(props.tab, screens.length - 1);
      const screen = screens[tab] || screens[0];
      const accent = preview.app && preview.app.accent ? preview.app.accent : '';
      const appName = (preview.app && preview.app.name) || project.title;
      const navigate = (target) => {
        const index = screens.findIndex((item) => item.id === target);
        if (index >= 0) props.setTab(index);
      };
      const actionTargetIndex = screen.header.actionTarget
        ? screens.findIndex((item) => item.id === screen.header.actionTarget)
        : -1;
      const capabilities = [];
      if (preview.network) capabilities.push('联网');
      for (const permission of preview.permissions) {
        const label = permissionLabel(permission);
        if (label && !capabilities.includes(label)) capabilities.push(label);
      }
      return h('div', {
        className: 'aw-app aw-preview-app',
        style: accent ? { '--aw-preview-accent': accent } : undefined,
      },
        h('div', { className: 'aw-appbar' },
          h('button', {
            type: 'button',
            title: '回到桌面',
            'aria-label': '回到桌面',
            onClick: () => props.setView('home'),
          }, h(Icon, { name: 'back', size: 12 })),
          h('span', { className: 'aw-appbar-icon' },
            preview.app && preview.app.image
              ? h(PreviewImage, { className: 'aw-preview-app-image', src: preview.app.image, alt: appName })
              : h(RobotMark, { size: 15 })),
          h('span', { className: 'aw-appbar-text' },
            h('b', null, appName),
          ),
          h('span', { className: 'aw-preview-mark' }, 'PREVIEW'),
        ),
        h('div', { className: 'aw-app-scroll aw-preview-scroll' },
          capabilities.length > 0
            ? h('div', { className: 'aw-preview-caps' }, capabilities.map((label) => h('span', {
              key: label,
              className: 'aw-preview-cap',
            }, h(Icon, { name: 'lock', size: 9 }), label)))
            : null,
          h('div', { className: 'aw-preview-head' },
            h('div', { className: 'aw-preview-head-text' },
              h('h4', null, screen.header.title || screen.label),
              screen.header.subtitle ? h('p', null, screen.header.subtitle) : null,
            ),
            screen.header.action
              ? (actionTargetIndex >= 0
                ? h('button', {
                  type: 'button',
                  className: 'aw-preview-action',
                  onClick: () => props.setTab(actionTargetIndex),
                }, screen.header.action)
                : h('span', { className: 'aw-preview-action' }, screen.header.action))
              : null,
          ),
          screen.hero ? h('div', { className: 'aw-preview-hero' },
            h('div', { className: 'aw-preview-hero-top' },
              h('span', null, screen.hero.eyebrow || ''),
              h('span', { className: 'aw-preview-hero-icon' },
                h(PreviewGlyph, { value: screen.hero.icon, size: 25, strokeWidth: 1.35 })),
            ),
            h('div', { className: 'aw-preview-value' }, screen.hero.value || ''),
            screen.hero.caption ? h('div', { className: 'aw-preview-caption' }, screen.hero.caption) : null,
            screen.hero.description ? h('p', null, screen.hero.description) : null,
            h(PreviewImage, { className: 'aw-preview-hero-image', src: screen.hero.image, alt: screen.hero.eyebrow }),
          ) : null,
          screen.sections.map((section, index) => h(PreviewSection, {
            key: index,
            section,
            onNavigate: navigate,
          })),
          screen.footer ? h('p', { className: 'aw-preview-footer' }, screen.footer) : null,
        ),
        h('div', { className: 'aw-tabbar' }, screens.map((item, index) => h('button', {
          key: item.id || index,
          type: 'button',
          className: 'aw-tab' + (index === tab ? ' is-on' : ''),
          onClick: () => props.setTab(index),
        },
          h('span', { className: 'aw-tab-icon' }, item.icon
            ? h(PreviewGlyph, { value: item.icon, size: 14, strokeWidth: 1.4 })
            : h(Icon, { name: TAB_ICONS[index] || 'grid', size: 13 })),
          h('span', null, item.label),
        ))),
      );
    }

    function Device(props) {
      const { project, preview, previewPage, previewError, screenshotMode, sleeping, view, setView, setSleeping, landscape, tab, setTab } = props;
      const shot = preview && typeof preview.screenshot === 'string' ? preview.screenshot : '';
      const shotView = shot !== '' && screenshotMode === true && !sleeping && view === 'app';
      const page = previewPage && project
        ? API + '/preview-page?id=' + encodeURIComponent(project.id)
        : '';
      const pageView = page !== '' && screenshotMode !== true && !sleeping && view === 'app';
      return h('div', {
        className: 'aw-phone' + (landscape ? ' is-landscape' : '') + (sleeping ? ' is-sleep' : '')
          + (shotView ? ' is-shot' : '') + (pageView ? ' is-page' : ''),
      },
        h('div', { className: 'aw-notch', 'aria-hidden': true }),
        h('div', { className: 'aw-phone-screen' },
          pageView
            ? h('iframe', {
              className: 'aw-phone-page',
              src: page,
              title: project ? project.title + ' 交互预览' : '交互预览',
              sandbox: 'allow-scripts allow-forms',
            })
            : shotView
              ? h('img', {
                className: 'aw-phone-shot',
                src: shot,
                alt: project ? project.title + ' 手机界面' : '手机界面',
                draggable: false,
              })
              : h(React.Fragment, null,
              h('div', { className: 'aw-statusbar' },
                h('span', null, '9:41'),
                h('span', { className: 'aw-status-icons' },
                  h(Icon, { name: 'wifi', size: 11 }),
                  h('span', { className: 'aw-battery', 'aria-hidden': true }),
                ),
              ),
              h('div', { className: 'aw-device-content' },
                sleeping
                  ? h(LockScreen, { setSleeping, setView })
                  : view === 'home'
                    ? h(HomeScreen, { project, preview, setView })
                    : project
                      ? preview
                        ? h(PreviewApp, { preview, project, tab, setTab, setView })
                        : h(PreviewPending, { project, setView, error: previewError })
                      : h('div', { className: 'aw-vm-empty' },
                        h(Icon, { name: 'android', size: 28 }),
                        h('b', null, '还没有应用项目'),
                        h('span', null, '在左侧新建一个应用项目，这里会出现可运行的界面预览。'),
                      ),
              ),
            ),
        ),
      );
    }

    /* ------------------------------------------------------------------ */
    /* Workbench                                                           */
    /* ------------------------------------------------------------------ */

    function Workbench(props) {
      const { ctx } = props;
      const open = useLauncher();
      const [projects, setProjects] = React.useState([]);
      const [activeId, setActiveId] = React.useState('');
      const [project, setProject] = React.useState(null);
      const [form, setForm] = React.useState(formFrom(null));
      const [dirty, setDirty] = React.useState(false);
      const [workspacePath, setWorkspacePath] = React.useState(WORKSPACE_FALLBACK);
      const [loading, setLoading] = React.useState(true);
      const [loadError, setLoadError] = React.useState('');
      const [busy, setBusy] = React.useState('');
      const [toast, setToast] = React.useState(null);
      const [flow, setFlow] = React.useState(null);
      const [flowError, setFlowError] = React.useState('');
      const [briefErrors, setBriefErrors] = React.useState({});
      const [railCollapsed, setRailCollapsed] = React.useState(readRailCollapsed);
      const [renamingId, setRenamingId] = React.useState('');
      const [renameText, setRenameText] = React.useState('');
      const [confirmDeleteId, setConfirmDeleteId] = React.useState('');
      const [sessionStatuses, setSessionStatuses] = React.useState(null);
      const [approvalBusy, setApprovalBusy] = React.useState(false);
      const [sleeping, setSleeping] = React.useState(false);
      const [view, setView] = React.useState('app');
      const [landscape, setLandscape] = React.useState(false);
      const [tab, setTab] = React.useState(0);
      const [showScreenshot, setShowScreenshot] = React.useState(false);
      const [updateRequirements, setUpdateRequirements] = React.useState('');
      const [trash, setTrash] = React.useState([]);
      const [trashOpen, setTrashOpen] = React.useState(false);
      const [trashBusyId, setTrashBusyId] = React.useState('');
      const [trashConfirmId, setTrashConfirmId] = React.useState('');

      const activeIdRef = React.useRef('');
      const projectRef = React.useRef(null);
      const toastTimer = React.useRef(0);
      const confirmTimer = React.useRef(0);
      const busyRef = React.useRef('');
      const lastRenameRef = React.useRef({ id: '', title: '' });
      const cancelRenameRef = React.useRef(false);
      const titleRef = React.useRef(null);
      const packageRef = React.useRef(null);
      const minSdkRef = React.useRef(null);
      const requirementsRef = React.useRef(null);
      const sentPromptsRef = React.useRef(new Set());
      const autoFailRef = React.useRef({ key: '', until: 0 });
      const trashConfirmTimer = React.useRef(0);

      activeIdRef.current = activeId;
      projectRef.current = project;
      const projectIdForFlow = project && typeof project.id === 'string' ? project.id : '';

      const flash = React.useCallback((message, kind) => {
        setToast({ message, kind: kind || 'info' });
        window.clearTimeout(toastTimer.current);
        toastTimer.current = window.setTimeout(() => setToast(null), 3800);
      }, []);

      const refreshTrash = React.useCallback(async () => {
        const result = await api('/trash');
        if (result.ok) setTrash(Array.isArray(result.items) ? result.items : []);
      }, []);

      React.useEffect(() => () => {
        window.clearTimeout(toastTimer.current);
        window.clearTimeout(confirmTimer.current);
        window.clearTimeout(trashConfirmTimer.current);
      }, []);

      const applyProject = React.useCallback((next) => {
        if (!next) return;
        setProject(next);
        setForm(formFrom(next));
        setDirty(false);
        setFlow(null);
        setFlowError('');
        setBriefErrors({});
        setTab(0);
        setView('app');
        setSleeping(false);
        setShowScreenshot(false);
        setUpdateRequirements('');
      }, []);

      const loadProjects = React.useCallback(async (keepId) => {
        setLoading(true);
        setLoadError('');
        const result = await api('/projects');
        if (!result.ok) {
          setLoading(false);
          setLoadError(result.error || '无法连接工作台服务');
          flash('读取项目列表失败：' + (result.error || ''), 'error');
          return;
        }
        if (typeof result.workspace === 'string' && result.workspace !== '') setWorkspacePath(result.workspace);
        const list = Array.isArray(result.projects) ? result.projects : [];
        setProjects(list);
        setLoading(false);
        const wanted = keepId || activeIdRef.current || readActive();
        const pick = list.find((row) => row.id === wanted) || list[0] || null;
        if (pick === null) {
          setActiveId('');
          setProject(null);
          setForm(formFrom(null));
          setDirty(false);
          writeActive('');
          return;
        }
        if (pick.id !== activeIdRef.current) {
          setActiveId(pick.id);
          writeActive(pick.id);
          const full = await api('/project?id=' + encodeURIComponent(pick.id));
          if (full.ok) applyProject(full.project);
          else flash('打开项目失败：' + (full.error || ''), 'error');
        }
      }, [applyProject, flash]);

      React.useEffect(() => {
        if (!open) return;
        loadProjects();
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [open]);

      const refreshFlow = React.useCallback(async (id) => {
        const target = id || activeIdRef.current;
        if (!target) {
          setFlow(null);
          return null;
        }
        const result = await api('/flow?id=' + encodeURIComponent(target));
        if (result.ok) {
          setFlow(result);
          setFlowError('');
          return result;
        }
        setFlowError(result.error || '无法读取构建进度');
        return null;
      }, []);

      React.useEffect(() => {
        /*
         * Do not poll before the selected project is actually loaded. The old
         * effect could fetch /flow for the new id and then have applyProject
         * clear the result, leaving a finished build with no check marks.
         */
        if (!open || activeId === '' || projectIdForFlow !== activeId) {
          if (projectIdForFlow === '') setFlow(null);
          return undefined;
        }
        let alive = true;
        const tick = async () => {
          const result = await api('/flow?id=' + encodeURIComponent(activeId));
          if (!alive) return;
          if (result.ok) {
            setFlow(result);
            setFlowError('');
            if (result.ready) {
              setProjects((rows) => rows.map((row) => (
                row.id === activeId && row.stage !== 'ready' ? { ...row, stage: 'ready' } : row
              )));
            }
          } else {
            setFlowError(result.error || '无法读取构建进度');
          }
        };
        tick();
        const timer = window.setInterval(tick, 2000);
        return () => {
          alive = false;
          window.clearInterval(timer);
        };
      }, [open, activeId, projectIdForFlow]);

      React.useEffect(() => {
        if (!open) return;
        refreshTrash();
      }, [open, refreshTrash]);

      const selectProject = React.useCallback(async (row) => {
        if (!row || busyRef.current !== '') return;
        setRenamingId('');
        setConfirmDeleteId('');
        setActiveId(row.id);
        writeActive(row.id);
        const full = await api('/project?id=' + encodeURIComponent(row.id));
        if (!full.ok) {
          flash('打开失败：' + (full.error || ''), 'error');
          return;
        }
        applyProject(full.project);
      }, [applyProject, flash]);

      const createProject = React.useCallback(async () => {
        if (busyRef.current !== '') return;
        busyRef.current = 'create';
        setBusy('create');
        try {
          const count = projects.length + 1;
          const result = await api('/create', {
            title: '安卓应用 ' + String(count).padStart(2, '0'),
            packageName: 'com.dsh.androidapp' + String(Date.now()).slice(-5),
          });
          if (!result.ok || !result.project) {
            flash('新建失败：' + (result.error || ''), 'error');
            return;
          }
          setProjects(Array.isArray(result.projects) ? result.projects : []);
          setActiveId(result.project.id);
          writeActive(result.project.id);
          applyProject(result.project);
          flash('已新建应用项目');
        } finally {
          busyRef.current = '';
          setBusy('');
        }
      }, [applyProject, flash, projects.length]);

      const commitRename = React.useCallback(async () => {
        const id = renamingId;
        const title = renameText.trim();
        setRenamingId('');
        if (id === '' || title === '') return;
        if (lastRenameRef.current.id === id && lastRenameRef.current.title === title) return;
        lastRenameRef.current = { id, title };
        const result = await api('/rename', { id, title });
        if (!result.ok) {
          flash('重命名失败：' + (result.error || ''), 'error');
          return;
        }
        if (result.projects) setProjects(result.projects);
        if (result.project && id === activeIdRef.current) {
          setProject((previous) => (previous === null ? previous : { ...previous, title: result.project.title }));
          setForm((previous) => ({ ...previous, title: result.project.title }));
        }
      }, [flash, renameText, renamingId]);

      const removeProject = React.useCallback(async (row) => {
        if (!row) return;
        if (confirmDeleteId !== row.id) {
          setConfirmDeleteId(row.id);
          window.clearTimeout(confirmTimer.current);
          confirmTimer.current = window.setTimeout(() => setConfirmDeleteId(''), 4000);
          return;
        }
        setConfirmDeleteId('');
        const result = await api('/delete', { id: row.id });
        if (!result.ok) {
          flash('删除失败：' + (result.error || ''), 'error');
          return;
        }
        const list = Array.isArray(result.projects) ? result.projects : [];
        setProjects(list);
        if (Array.isArray(result.trash)) setTrash(result.trash);
        if (row.id !== activeIdRef.current) {
          flash('已移入回收站「' + row.title + '」');
          return;
        }
        const next = list[0] || null;
        if (next === null) {
          setActiveId('');
          setProject(null);
          setForm(formFrom(null));
          setDirty(false);
          writeActive('');
        } else {
          setActiveId(next.id);
          writeActive(next.id);
          const full = await api('/project?id=' + encodeURIComponent(next.id));
          if (full.ok) applyProject(full.project);
        }
        flash('已移入回收站「' + row.title + '」');
      }, [applyProject, confirmDeleteId, flash]);

      const restoreTrashed = React.useCallback(async (id) => {
        if (busyRef.current !== '' || trashBusyId !== '') return;
        busyRef.current = 'restore';
        setBusy('restore');
        setTrashBusyId(id);
        try {
          const result = await api('/restore', { id });
          if (!result.ok || !result.project) {
            flash('恢复失败：' + (result.error || ''), 'error');
            return;
          }
          setProjects(Array.isArray(result.projects) ? result.projects : []);
          if (Array.isArray(result.trash)) setTrash(result.trash);
          setActiveId(result.project.id);
          writeActive(result.project.id);
          applyProject(result.project);
          setTrashOpen(false);
          setTrashConfirmId('');
          window.clearTimeout(trashConfirmTimer.current);
          flash('已恢复「' + result.project.title + '」');
        } finally {
          busyRef.current = '';
          setBusy('');
          setTrashBusyId('');
        }
      }, [applyProject, flash, trashBusyId]);

      const purgeTrashed = React.useCallback(async (id) => {
        if (busyRef.current !== '' || trashBusyId !== '') return;
        if (trashConfirmId !== id) {
          setTrashConfirmId(id);
          window.clearTimeout(trashConfirmTimer.current);
          trashConfirmTimer.current = window.setTimeout(() => setTrashConfirmId(''), 4000);
          return;
        }
        setTrashConfirmId('');
        window.clearTimeout(trashConfirmTimer.current);
        busyRef.current = 'purge';
        setBusy('purge');
        setTrashBusyId(id);
        try {
          const result = await api('/purge', { id });
          if (!result.ok) {
            flash('彻底删除失败：' + (result.error || ''), 'error');
            return;
          }
          if (Array.isArray(result.projects)) setProjects(result.projects);
          setTrash(Array.isArray(result.trash) ? result.trash : []);
          flash('已彻底删除');
        } finally {
          busyRef.current = '';
          setBusy('');
          setTrashBusyId('');
        }
      }, [flash, trashBusyId, trashConfirmId]);

      const toggleTrash = React.useCallback(async () => {
        const next = !trashOpen;
        setTrashOpen(next);
        setTrashConfirmId('');
        window.clearTimeout(trashConfirmTimer.current);
        if (next) await refreshTrash();
      }, [refreshTrash, trashOpen]);

      const updateForm = React.useCallback((field, value) => {
        setForm((previous) => ({ ...previous, [field]: value }));
        setDirty(true);
        setBriefErrors((previous) => (previous[field] ? { ...previous, [field]: '' } : previous));
      }, []);

      const saveInfo = React.useCallback(async () => {
        const current = projectRef.current;
        if (current === null) return null;
        const title = form.title.trim();
        const minSdk = Number(form.minSdk);
        const errors = {};
        if (title === '') errors.title = '请先填写应用名称';
        if (!packageLooksValid(form.packageName)) errors.packageName = '包名格式不正确，例如 com.example.myapp';
        if (!Number.isInteger(minSdk) || minSdk < 1 || minSdk > 99) errors.minSdk = '最低 API 必须是 1-99 的整数';
        if (Object.keys(errors).length > 0) {
          setBriefErrors(errors);
          flash(Object.values(errors)[0], 'error');
          return null;
        }
        busyRef.current = 'save';
        setBusy('save');
        try {
          const result = await api('/save', {
            id: current.id,
            patch: {
              title,
              packageName: form.packageName.toLowerCase(),
              minSdk,
              requirements: form.requirements,
              versionName: form.versionName,
              appType: form.appType,
              brief: form.brief,
              audience: form.audience,
              style: form.style,
            },
          });
          if (!result.ok || !result.project) {
            flash('保存失败：' + (result.error || ''), 'error');
            return null;
          }
          setProject(result.project);
          setForm(formFrom(result.project));
          setBriefErrors({});
          setDirty(false);
          if (result.projects) setProjects(result.projects);
          flash('项目资料已保存');
          return result.project;
        } finally {
          busyRef.current = '';
          setBusy('');
        }
      }, [flash, form]);

      /*
       * Strict workspace rule: only find the pre-existing D:\新建文件夹
       * Workspace. This function never registers, creates, or renames a
       * Workspace; a missing one is reported to the user instead.
       */
      const resolveWorkspaceId = React.useCallback(async () => {
        const workspaces = ctx.get && typeof ctx.get === 'function' ? ctx.get('workspaces') : undefined;
        if (!workspaces || !workspaces.list || typeof workspaces.list.getSnapshot !== 'function') {
          throw new Error('工作区服务不可用');
        }
        const wanted = normalizePath(workspacePath);
        for (let attempt = 0; attempt < 8; attempt += 1) {
          let snap = null;
          try {
            snap = workspaces.list.getSnapshot();
          } catch (error) {
            snap = null;
          }
          const items = snap && Array.isArray(snap.items) ? snap.items : [];
          const found = items.find((row) => row && normalizePath(row.path) === wanted);
          if (found && typeof found.workspaceId === 'string' && found.workspaceId !== '') return found.workspaceId;
          if (snap && snap.phase === 'ready') break;
          await new Promise((resolve) => window.setTimeout(resolve, 200));
        }
        throw new Error('没有找到可用的工作区。请先在 DSH 侧边栏打开一个工作区，再回到工作台。');
      }, [ctx, workspacePath]);

      const ensureSession = React.useCallback(async (target) => {
        if (target && typeof target.sessionId === 'string' && target.sessionId !== '') return target.sessionId;
        if (!ctx.uiWorkspace || typeof ctx.uiWorkspace.connectWorkspace !== 'function') {
          throw new Error('当前窗口不能连接会话');
        }
        const workspaceId = await resolveWorkspaceId();
        const sessionId = await ctx.uiWorkspace.connectWorkspace(workspaceId, {});
        if (typeof sessionId !== 'string' || sessionId === '') throw new Error('会话创建失败');
        /* Keep the Client usable even if persisting the id fails; report the
           persistence failure instead of silently hiding the new session. */
        setProject((previous) => (previous && previous.id === target.id ? { ...previous, sessionId } : previous));
        const saved = await api('/save', { id: target.id, patch: { sessionId } });
        if (saved.ok && saved.project) {
          setProject(saved.project);
          if (saved.projects) setProjects(saved.projects);
        } else {
          flash('会话已建立，但会话编号没有写入项目文件；退出前请重试启动。', 'error');
        }
        return sessionId;
      }, [ctx, flash, resolveWorkspaceId]);

      const promptSession = React.useCallback(async (sessionId, text) => {
        if (!ctx.sessions || typeof ctx.sessions.retain !== 'function') throw new Error('会话服务不可用');
        const reference = ctx.sessions.retain(sessionId, { source: 'controllerOperation' });
        try {
          const binding = await reference.ready;
          const result = await binding.session.prompt([{ type: 'text', text }], 'queue');
          if (!result || result.ok !== true) {
            throw new Error(result && result.error && result.error.message ? result.error.message : '消息发送失败');
          }
        } finally {
          try {
            reference.release();
          } catch (error) {
            /* the main view keeps its own reference */
          }
        }
      }, [ctx]);

      const projectLines = React.useCallback((target) => [
        '应用名：' + target.title,
        '包名：' + target.packageName,
        '最低 API：' + String(target.minSdk || 21),
        '用户要求 / 想法：' + (target.requirements && target.requirements.trim() !== ''
          ? target.requirements.trim()
          : '未填写，按应用名做一个简洁、完整、可运行的原生应用。'),
        '项目目录：' + target.dir,
      ], []);

      const nativeRules = React.useCallback((target) => [
        '【安卓原生应用工作台 · 原生安卓构建任务】',
        ...projectLines(target),
        '工作区：' + workspacePath,
        '',
        '重要：这是安卓原生应用，不是 WebView / 网页应用。禁止用 index.html、CSS、JS 或 WebView 壳作为应用主体；必须使用 Java 源码、res/ 资源和 AndroidManifest.xml，并通过 Android 工具链实际构建出可安装 APK。',
        '本轮只执行下面列出的一个步骤；完成这个步骤就停止，不要提前执行后续步骤，也不要在一条消息里把七步全部做完。',
        '请在项目目录内实际创建、编译和打包，不要只返回代码或说明。工作台右侧卡片会根据真实文件检查进度。',
        '',
        '已安装工具：android_java_editor、android_aapt、android_aidl、android_javac、android_dx、android_apkbuilder、android_zipalign、android_keytool、android_jarsigner。',
        '所有 android_* 工具都传 projectDir 为上面的项目目录；所有文件都写在该目录内。',
        '',
      ], [projectLines, workspacePath]);

      const nativePrompt = React.useCallback((target) => [
        ...nativeRules(target),
        '步骤 2｜项目骨架（本轮只做这一步）：创建 src/、res/（至少 res/values/strings.xml 和 res/layout/activity_main.xml 模板）、AndroidManifest.xml，以及 build.xml（Ant 脚本，即使当前不走 Ant 也要保留）。AndroidManifest.xml 的 uses-sdk minSdkVersion 使用上面的最低 API。本步只建骨架和模板资源，不写完整 Java 主体，不运行 aapt/javac/dx/apkbuilder，不写 preview.json。',
        '完成步骤 2 后停止并等待下一步指令；不要继续步骤 3-7。',
      ].join('\n'), [nativeRules]);

      const updatePrompt = React.useCallback((target) => [
        '【安卓原生应用工作台 · 下一轮更新】',
        ...projectLines(target),
        '工作区：' + workspacePath,
        '',
        '现有应用已经完成并打过 APK。现在按上面的新要求更新这个现有原生应用。',
        '本轮只修改源码、资源和界面描述：src/、res/、AndroidManifest.xml（如权限变化）、preview.json。不要新建项目，不要改包名和最低 API，不要删除现有可用功能，除非新要求明确要求。',
        '只使用 android_java_editor 的 write/scaffold 编辑；本轮不要运行 check、aapt、javac、dx、apkbuilder 或签名。更新完成后停止，后续会自动重新跑资源编译、编译 Dex、打包、签名和对齐。',
        '需要联网或系统权限时，继续使用 scaffold 的 needsInternet / permissions 参数，并同步更新 preview.json 的 network / permissions 字段。',
        '如果 preview.json 里有 screenshot 字段（旧手机截图），删除它，改成更新后的结构化界面，避免虚拟机继续显示旧截图。',
        '同步更新 preview.html 交互预览，让它和更新后的真实界面一致；虚拟机优先加载 preview.html。',
        '有图片或应用图标时，在 preview.json 的 app.image、hero.image 或 items[].image 填项目内图片路径（如 res/drawable/icon.png）或 data:image/...；有图标时填 items[].icon。不要用文字假装图片，也不要引用项目外的图片。',
        '这是安卓原生应用，不是 WebView；不要用网页壳替换现有实现。',
        '完成更新后停止，不要提前执行构建和打包步骤。',
      ].join('\n'), [projectLines, workspacePath]);

      const stepContinuePrompt = React.useCallback((stepKey, target, snapshot) => {
        const step = snapshot && Array.isArray(snapshot.steps)
          ? snapshot.steps.find((row) => row.key === stepKey)
          : null;
        const details = step && step.details ? step.details : {};
        const common = [
          ...nativeRules(target),
          '【本轮只做步骤 ' + String(stepKey).replace('step', '') + '】',
        ];
        if (stepKey === 'step2') {
          const items = Array.isArray(details.items) ? details.items : [];
          const missing = items.filter((item) => !item.ok).map((item) => item.label);
          return common.concat([
            '当前目标：创建项目骨架 src/、res/、AndroidManifest.xml、build.xml。',
            '缺少：' + (missing.length ? missing.join('、') : '（按文件检查重新创建）'),
            '不要执行后续步骤，先完成骨架。',
          ]).join('\n');
        }
        if (stepKey === 'step3') {
          return common.concat([
            '当前目标：调用 android_aapt 处理 res/ 和 AndroidManifest.xml，生成 gen/R.java、资源二进制、resources.arsc 和编译后的 manifest。',
            '检查：' + JSON.stringify(details),
          ]).join('\n');
        }
        if (stepKey === 'step4') {
          return common.concat([
            '当前目标：用 android_java_editor 在 src/ 编写 Java 代码（至少 MainActivity），使用 res 中的布局/字符串；完成后 action=check。',
            '当前 Java 文件：' + (Array.isArray(details.files) ? details.files.join('、') : '（无）'),
            '需要联网就用 scaffold needsInternet=true；需要系统权限就用 scaffold permissions=[...] 和 updateManifest=true，并处理拒绝授权。',
            '同时写 preview.json 描述真实界面，工作台虚拟机只显示 preview.json 的内容。',
            'preview.json 格式：{"app":{"name":"应用名","accent":"#2f6bff","image":"res/drawable/icon.png"},"network":false,"permissions":["android.permission.INTERNET"],"screens":[{"id":"home","label":"首页","icon":"☀","header":{"title":"标题","subtitle":"副标题","action":"刷新","actionTarget":"cities"},"hero":{"eyebrow":"标签","value":"18°","caption":"说明行","description":"描述","icon":"⛅","image":"res/drawable/hero.png"},"sections":[{"type":"chips|list|grid|cards","title":"分区标题","subtitle":"分区说明","items":[{"title":"条目","subtitle":"副标题","meta":"右侧值","value":"数值","body":"正文","icon":"☀","image":"res/drawable/thumb.png","target":"home"}]}],"footer":"页脚"}]}。screens 对应真实页面，数据对应实际应用，不要写通用占位；有图标填 icon，有图片填 image，不要省略。',
            '同时写 preview.html：一个 360x800 的自包含可交互页面，尽量复刻真实应用界面，支持切换城市、刷新、返回等点击操作；虚拟机优先加载 preview.html，preview.json 作为兜底。',
          ]).join('\n');
        }
        if (stepKey === 'step5') {
          return common.concat([
            '当前目标：如果项目有 .aidl，放进 src/ 并调用 android_aidl 生成 Java 接口；如果没有 AIDL，本步可以跳过。',
            '当前 AIDL：' + (Array.isArray(details.files) ? details.files.join('、') : '（无）'),
          ]).join('\n');
        }
        if (stepKey === 'step6') {
          return common.concat([
            '当前目标：调用 android_javac 编译 src/ 和 gen/，再调用 android_dx 生成 bin/classes.dex。',
            '产物：' + JSON.stringify(details),
          ]).join('\n');
        }
        if (stepKey === 'step7') {
          return common.concat([
            '当前目标：android_apkbuilder 生成 bin/app-unsigned.apk；没有 keystore 时用 android_keytool 生成 keystore/androiddebugkey.jks（alias=androiddebugkey，密码均 android123）；android_jarsigner 签名为 bin/app-signed.apk；android_zipalign 再把已签名 APK 对齐为 bin/app-signed-aligned.apk。先签名，后对齐。',
            '当前产物：' + JSON.stringify(details),
          ]).join('\n');
        }
        return common.concat(['请只完成当前步骤；完成即停止，不要提前执行后续步骤。']).join('\n');
      }, [nativeRules]);

      const startNativeBuild = React.useCallback(async () => {
        if (busyRef.current !== '' || projectRef.current === null) return;
        const saved = await saveInfo();
        if (saved === null) return;
        busyRef.current = 'start';
        setBusy('start');
        try {
          const reset = await api('/reset', { id: saved.id });
          if (!reset.ok) {
            flash('重置构建目录失败：' + (reset.error || ''), 'error');
            return;
          }
          const target = reset.project || { ...saved, flowStartedAt: 0 };
          setProject(target);
          setFlow(reset.flow || null);
          for (const key of sentPromptsRef.current) {
            if (key.startsWith(target.id + ':')) sentPromptsRef.current.delete(key);
          }
          autoFailRef.current = { key: '', until: 0 };
          const sessionId = await ensureSession(target);
          const prompt = nativePrompt({ ...target, sessionId });
          await promptSession(sessionId, prompt);
          sentPromptsRef.current.add(target.id + ':step2');
          const startedAt = Date.now();
          const updated = await api('/save', {
            id: target.id,
            patch: { sessionId, flowStartedAt: startedAt, stage: 'building' },
          });
          if (updated.ok && updated.project) {
            setProject(updated.project);
            setForm(formFrom(updated.project));
            if (updated.projects) setProjects(updated.projects);
          } else {
            setProject((previous) => (previous === null ? previous : { ...previous, sessionId, flowStartedAt: startedAt }));
            flash('已发送模型，但构建开始时间没有写入项目文件', 'error');
          }
          setBriefErrors({});
          await refreshFlow(target.id);
          flash('已发送给模型：正在生成安卓原生项目');
        } catch (error) {
          flash('启动失败：' + (error instanceof Error ? error.message : String(error)), 'error');
        } finally {
          busyRef.current = '';
          setBusy('');
        }
      }, [ensureSession, flash, nativePrompt, promptSession, refreshFlow, saveInfo]);

      const continueStep = React.useCallback(async (stepKey, automatic = false) => {
        const target = projectRef.current;
        if (target === null || !target.sessionId || busyRef.current !== '') return false;
        const status = sessionStatusOf(sessionStatuses, target.sessionId);
        if (status && status.running) {
          if (!automatic) flash('模型正在处理，请稍候');
          return false;
        }
        busyRef.current = 'continue';
        setBusy('continue');
        try {
          if (stepKey === 'step3') {
            const bumped = await api('/bump-version', { id: target.id });
            if (bumped.ok && bumped.project) {
              setProject((previous) => (previous && previous.id === target.id
                ? {
                  ...previous,
                  versionName: bumped.project.versionName,
                  versionCode: bumped.project.versionCode,
                }
                : previous));
              if (bumped.projects) setProjects(bumped.projects);
            } else {
              flash('版本号更新失败：' + (bumped.error || ''), 'error');
            }
          }
          await promptSession(target.sessionId, stepContinuePrompt(stepKey, target, flow));
          sentPromptsRef.current.add(target.id + ':' + stepKey);
          flash((automatic ? '已自动继续步骤 ' : '已通知模型继续步骤 ') + String(stepKey).replace('step', ''));
          await refreshFlow(target.id);
          return true;
        } catch (error) {
          flash('继续失败：' + (error instanceof Error ? error.message : String(error)), 'error');
          return false;
        } finally {
          busyRef.current = '';
          setBusy('');
        }
      }, [flash, flow, promptSession, refreshFlow, sessionStatuses, stepContinuePrompt]);

      const submitUpdate = React.useCallback(async () => {
        const target = projectRef.current;
        if (target === null || !target.sessionId) {
          flash('这个应用还没有启动会话，无法更新', 'error');
          return;
        }
        const text = updateRequirements.trim();
        if (text === '') {
          flash('请先填写这一轮的更新要求', 'error');
          return;
        }
        if (busyRef.current !== '') return;
        busyRef.current = 'update';
        setBusy('update');
        try {
          const saved = await api('/save', { id: target.id, patch: { requirements: text } });
          if (!saved.ok) {
            flash('保存更新要求失败：' + (saved.error || ''), 'error');
            return;
          }
          const prompt = updatePrompt({ ...target, requirements: text });
          await promptSession(target.sessionId, prompt);
          /* Keep the previous APK accessible before the build folder resets. */
          try { await api('/apk', { id: target.id }); } catch (error) { /* no previous APK */ }
          const reset = await api('/reset', { id: target.id });
          if (!reset.ok) {
            flash('重置构建目录失败：' + (reset.error || ''), 'error');
            return;
          }
          const startedAt = Date.now();
          let started = await api('/save', {
            id: target.id,
            patch: { requirements: text, flowStartedAt: startedAt, stage: 'building' },
          });
          if (!started.ok) {
            started = await api('/save', {
              id: target.id,
              patch: { requirements: text, flowStartedAt: startedAt, stage: 'building' },
            });
          }
          if (!started.ok || !started.project) {
            flash('更新已发送，但新一轮构建状态没有写入项目文件', 'error');
            return;
          }
          setProject(started.project);
          setForm(formFrom(started.project));
          if (started.projects) setProjects(started.projects);
          for (const key of sentPromptsRef.current) {
            if (key.startsWith(target.id + ':')) sentPromptsRef.current.delete(key);
          }
          autoFailRef.current = { key: '', until: 0 };
          setUpdateRequirements('');
          await refreshFlow(target.id);
          flash('已开始下一轮更新，正在重新编译打包');
        } catch (error) {
          flash('更新失败：' + (error instanceof Error ? error.message : String(error)), 'error');
        } finally {
          busyRef.current = '';
          setBusy('');
        }
      }, [flash, promptSession, refreshFlow, updatePrompt, updateRequirements]);

      const exportApk = React.useCallback(async () => {
        const target = projectRef.current;
        if (target === null || busyRef.current !== '') return;
        busyRef.current = 'apk';
        setBusy('apk');
        try {
          const result = await api('/apk', { id: target.id });
          if (!result.ok) {
            flash('导出 APK 失败：' + (result.error || ''), 'error');
            return;
          }
          if (!downloadBase64(result.fileName, result.base64, 'application/vnd.android.package-archive')) {
            flash('APK 下载失败', 'error');
            return;
          }
          flash('已导出 ' + result.fileName
            + (result.savedPath ? '（也已保存到 ' + result.savedPath + '）' : ''));
        } finally {
          busyRef.current = '';
          setBusy('');
        }
      }, [flash]);

      const copyText = React.useCallback(async (value, label) => {
        try {
          await navigator.clipboard.writeText(value);
          flash(label + '已复制');
        } catch (error) {
          flash('复制失败，请手动复制', 'error');
        }
      }, [flash]);

      const exitToSession = React.useCallback(() => {
        const current = projectRef.current;
        if (current === null || !current.sessionId) return;
        launcher.set(false);
        try {
          ctx.uiWorkspace.openSession(current.sessionId);
        } catch (error) {
          flash('无法打开会话：' + (error instanceof Error ? error.message : String(error)), 'error');
        }
      }, [ctx, flash]);

      const closePanel = React.useCallback(() => {
        launcher.set(false);
      }, []);

      const toggleRail = React.useCallback(() => {
        setRailCollapsed((value) => {
          const next = !value;
          writeRailCollapsed(next);
          return next;
        });
      }, []);

      React.useEffect(() => {
        if (!open) return undefined;
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            if (renamingId !== '') {
              setRenamingId('');
              return;
            }
            closePanel();
          }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
      }, [open, renamingId, closePanel]);

      const activeSessionId = project && typeof project.sessionId === 'string' ? project.sessionId : '';
      const activeStatus = sessionStatusOf(sessionStatuses, activeSessionId);
      const running = Boolean(activeStatus && activeStatus.running);
      /*
       * Approvals belong to any project in this workbench, not only the project
       * currently selected. Show the first pending one, preferring the active
       * project, so a background project cannot wait silently.
       */
      let pendingApproval = null;
      let approvalOwner = null;
      const seenSessions = new Set();
      const considerApproval = (sessionId, title) => {
        if (!sessionId || seenSessions.has(sessionId)) return;
        seenSessions.add(sessionId);
        const status = sessionStatusOf(sessionStatuses, sessionId);
        const interaction = status && status.pendingInteraction;
        if (!interaction || interaction.kind !== 'approval' || interaction.answerable === false) return;
        pendingApproval = interaction;
        approvalOwner = { sessionId, title: title || '应用项目' };
      };
      considerApproval(activeSessionId, project && project.title);
      for (const row of projects) {
        if (pendingApproval !== null) break;
        considerApproval(row && row.sessionId, row && row.title);
      }
      const approvalText = pendingApproval ? approvalMessage(ctx, pendingApproval) : '';

      /*
       * Steps 2-7 have no input fields. Once the previous step is detected as
       * done and the model is idle, send only the current step instruction
       * automatically. Step 1 is driven by the form and never auto-sends.
       */
      React.useEffect(() => {
        if (!open || project === null || !project.sessionId) return undefined;
        if (!flow || flow.ready || !flow.currentStep) return undefined;
        const stepKey = flow.currentStep;
        if (!/^step[2-7]$/.test(stepKey)) return undefined;
        if (busyRef.current !== '' || pendingApproval) return undefined;
        const key = project.id + ':' + stepKey;
        if (sentPromptsRef.current.has(key)) return undefined;
        const status = sessionStatusOf(sessionStatuses, project.sessionId);
        if (status && status.running) return undefined;
        if (autoFailRef.current.key === key && Date.now() < autoFailRef.current.until) return undefined;
        let alive = true;
        (async () => {
          const ok = await continueStep(stepKey, true);
          if (alive && !ok) autoFailRef.current = { key, until: Date.now() + 15000 };
        })();
        return () => {
          alive = false;
        };
      }, [open, project, flow, busy, sessionStatuses, pendingApproval, continueStep]);

      const answerApproval = async (outcome) => {
        if (!pendingApproval || pendingApproval.answerable === false || approvalBusy) return;
        setApprovalBusy(true);
        try {
          await pendingApproval.answer(outcome);
        } catch (error) {
          flash('审批提交失败：' + (error instanceof Error ? error.message : String(error)), 'error');
        } finally {
          setApprovalBusy(false);
        }
      };

      if (!open) return null;

      const active = project;
      const flowSteps = flow && Array.isArray(flow.steps) ? flow.steps : [];
      const stepByKey = new Map(flowSteps.map((step) => [step.key, step]));
      const flowReady = Boolean(flow && flow.ready);
      const statusText = active === null
        ? '等待新建项目'
        : flowReady
          ? '构建完成'
          : running
            ? '模型正在处理'
            : activeSessionId
              ? '等待模型'
              : '还没有会话';
      const stageText = active
        ? (flowReady ? '' : active.flowStartedAt > 0 ? '原生构建' : '草稿')
        : '草稿';

      const stepData = (key) => stepByKey.get(key) || { key, done: false, skipped: false, details: {} };
      /*
       * Gate progress sequentially. A later step can have stale artifacts from
       * an older build, and an unnecessary AIDL step is "skipped"; neither may
       * show a check before the preceding card is done.
       */
      const orderedKeys = ['step1', 'step2', 'step3', 'step4', 'step5', 'step6', 'step7'];
      const sequentialState = {};
      let blocked = active === null;
      for (const key of orderedKeys) {
        const data = stepData(key);
        let state;
        if (blocked) {
          state = 'pending';
        } else if (key === 'step1') {
          state = active && active.flowStartedAt > 0 ? 'done' : 'form';
        } else if (data.done && data.skipped) {
          state = 'skipped';
        } else if (data.done) {
          state = 'done';
        } else {
          state = 'active';
        }
        sequentialState[key] = state;
        if (state !== 'done' && state !== 'skipped') blocked = true;
      }
      const stepState = (key) => sequentialState[key] || 'pending';
      const stepLabelText = (state) => {
        if (state === 'done') return '已完成';
        if (state === 'skipped') return '无需';
        if (state === 'form') return '待填写';
        if (state === 'active') return running ? '进行中' : '待继续';
        return '待开始';
      };
      const stateIcon = (state) => {
        if (state === 'done' || state === 'skipped') {
          return h('span', { className: 'aw-flow-state aw-flow-check' }, h(Icon, { name: 'check', size: 12, strokeWidth: 2 }));
        }
        if (state === 'active') {
          return h('span', { className: 'aw-flow-state' }, h('span', { className: 'aw-spinner' }));
        }
        return h('span', { className: 'aw-flow-state aw-flow-pending' });
      };
      const fieldLabel = (text) => h('label', { className: 'aw-label' }, text, h('span', { style: { color: '#cf4d4d' } }, ' *'));
      const continueButton = (key) => {
        const state = stepState(key);
        if (state !== 'active' || !activeSessionId || running) return null;
        return h('div', { className: 'aw-flow-actions' },
          h('button', {
            type: 'button',
            className: 'aw-btn',
            disabled: busy !== '',
            onClick: () => continueStep(key),
          }, h(Icon, { name: 'spark', size: 12 }), busy === 'continue' ? '通知中…' : '让模型继续本步'));
      };
      const stepCard = (key, number, title, body) => {
        const state = stepState(key);
        return h('section', { className: 'aw-card aw-flow-card is-' + state },
          h('div', { className: 'aw-card-head' },
            h('span', { className: 'aw-step' }, number),
            h('span', { className: 'aw-card-title' }, title),
            h('span', { className: 'aw-card-chip' }, stepLabelText(state)),
            stateIcon(state),
          ),
          h('div', { className: 'aw-card-body' }, body),
        );
      };

      const head = h('header', { className: 'aw-head' },
        typeof props.useSessionStatus === 'function'
          ? h(SessionStatusWatcher, { useSessionStatus: props.useSessionStatus, onStatuses: setSessionStatuses })
          : null,
        h('div', { className: 'aw-brand' },
          h('span', { className: 'aw-mark' }, h(RobotMark, { size: 18 })),
          h('div', { style: { minWidth: 0 } },
            h('h2', null, '安卓原生应用工作台', h('i', null, 'v' + VERSION)),
          ),
        ),
        h('div', { className: 'aw-head-meta' },
          h('span', { className: 'aw-pill' + (running ? '' : ' is-idle') },
            h('span', { className: 'aw-dot' + (running ? ' is-on' : '') }),
            statusText,
          ),
          stageText ? h('span', { className: 'aw-stage-tag' }, stageText) : null,
        ),
        h('div', { className: 'aw-head-right' },
          h('button', {
            type: 'button',
            className: 'aw-iconbtn',
            title: flowReady ? '导出 APK' : 'APK 尚未完成',
            'aria-label': flowReady ? '导出 APK' : 'APK 尚未完成',
            disabled: active === null || busy !== '' || !flowReady,
            onClick: exportApk,
          }, h(Icon, { name: 'download', size: 15 })),
          h('button', {
            type: 'button',
            className: 'aw-iconbtn',
            title: '关闭工作台',
            'aria-label': '关闭工作台',
            onClick: closePanel,
          }, h(Icon, { name: 'close', size: 15 })),
        ),
      );

      const isProjectRunning = (sessionId) => {
        const status = sessionStatusOf(sessionStatuses, sessionId);
        return Boolean(status && status.running);
      };

      const rail = h('aside', { className: 'aw-rail' },
        h('div', { className: 'aw-rail-head' },
          h('span', { className: 'aw-rail-title' }, '项目管理', h('span', { className: 'aw-count' }, String(projects.length))),
          h('div', { className: 'aw-rail-head-actions' },
            h('button', {
              type: 'button',
              className: 'aw-rail-toggle',
              title: '新建应用',
              'aria-label': '新建应用',
              disabled: busy !== '',
              onClick: createProject,
            }, h(Icon, { name: 'plus', size: 13 })),
            h('button', {
              type: 'button',
              className: 'aw-rail-toggle',
              title: railCollapsed ? '展开项目栏' : '收起项目栏',
              'aria-label': railCollapsed ? '展开项目栏' : '收起项目栏',
              'aria-expanded': railCollapsed ? 'false' : 'true',
              onClick: toggleRail,
            }, h(Icon, { name: 'panel', size: 14, style: railCollapsed ? { transform: 'rotate(180deg)' } : undefined })),
          ),
        ),
        h('div', { className: 'aw-list' },
          loading
            ? h('div', { className: 'aw-rail-empty' }, h(Icon, { name: 'refresh', size: 20 }), h('b', null, '读取中…'))
            : loadError !== ''
              ? h('div', { className: 'aw-rail-empty' },
                h(Icon, { name: 'alert', size: 22 }),
                h('b', null, '读取项目失败'),
                h('span', null, loadError),
                h('button', {
                  type: 'button',
                  className: 'aw-btn',
                  style: { marginTop: 8 },
                  onClick: () => loadProjects(),
                }, '重试'))
              : projects.length === 0
                ? h('div', { className: 'aw-rail-empty' },
                  h(Icon, { name: 'android', size: 24 }),
                  h('b', null, '还没有应用项目'),
                  h('span', null, '新建一个项目，项目资料会保存在当前 DSH 工作区。'))
                : projects.map((row) => h('div', {
                  key: row.id,
                  className: 'aw-item' + (row.id === activeId ? ' is-active' : ''),
                },
                  renamingId === row.id
                    ? h('input', {
                      className: 'aw-rename',
                      value: renameText,
                      autoFocus: true,
                      'aria-label': '项目名称',
                      onChange: (event) => setRenameText(event.target.value),
                      onKeyDown: (event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          cancelRenameRef.current = false;
                          commitRename();
                        } else if (event.key === 'Escape') {
                          cancelRenameRef.current = true;
                          setRenamingId('');
                          setRenameText('');
                        }
                      },
                      onBlur: () => {
                        if (cancelRenameRef.current) {
                          cancelRenameRef.current = false;
                          return;
                        }
                        commitRename();
                      },
                    })
                    : h('button', {
                      type: 'button',
                      className: 'aw-item-main',
                      title: row.title,
                      onClick: () => selectProject(row),
                    },
                      h('span', { className: 'aw-avatar' }, (row.title || '?').trim().slice(0, 1).toUpperCase()),
                      h('span', { className: 'aw-item-text' },
                        h('span', { className: 'aw-item-name' }, row.title),
                        h('span', { className: 'aw-item-meta' },
                          isProjectRunning(row.sessionId) && row.stage !== 'ready' && !(row.id === activeId && flowReady)
                            ? h('span', { className: 'aw-item-spin', title: '正在构建' }, h(Icon, { name: 'refresh', size: 9 }))
                            : null,
                          (row.id === activeId && flowReady ? '构建完成' : (STAGE_LABEL[row.stage] || '草稿'))
                            + ' · ' + ago(row.updatedAt)),
                      ),
                    ),
                  h('span', { className: 'aw-item-tools' },
                    h('button', {
                      type: 'button',
                      className: 'aw-mini-btn',
                      title: '重命名',
                      'aria-label': '重命名',
                      onClick: (event) => {
                        event.stopPropagation();
                        lastRenameRef.current = { id: '', title: '' };
                        cancelRenameRef.current = false;
                        setRenamingId(row.id);
                        setRenameText(row.title);
                      },
                    }, h(Icon, { name: 'pencil', size: 12 })),
                    h('button', {
                      type: 'button',
                      className: 'aw-mini-btn is-danger' + (confirmDeleteId === row.id ? ' is-confirm' : ''),
                      title: '删除',
                      'aria-label': '删除',
                      onClick: (event) => {
                        event.stopPropagation();
                        removeProject(row);
                      },
                    }, confirmDeleteId === row.id ? '确认' : h(Icon, { name: 'trash', size: 12 })),
                  ),
                )),
        ),
        h('div', { className: 'aw-rail-foot' },
          h('button', {
            type: 'button',
            className: 'aw-rail-trash',
            title: '回收站',
            'aria-label': '回收站',
            'aria-expanded': trashOpen ? 'true' : 'false',
            onClick: toggleTrash,
          }, h(Icon, { name: 'trash', size: 15 })),
          h('span', null, '工作区 · ' + workspacePath),
        ),
        trashOpen ? h('div', { className: 'aw-trash-pop', role: 'dialog', 'aria-label': '回收站' },
          h('div', { className: 'aw-trash-pop-head' },
            h('b', null, '回收站'),
            h('span', null, trash.length > 0 ? trash.length + ' 项' : '空'),
            h('button', {
              type: 'button',
              className: 'aw-mini-btn',
              title: '关闭回收站',
              'aria-label': '关闭回收站',
              onClick: () => setTrashOpen(false),
            }, h(Icon, { name: 'close', size: 11 })),
          ),
          trash.length === 0
            ? h('div', { className: 'aw-trash-empty' },
              h(Icon, { name: 'trash', size: 18 }),
              h('span', null, '回收站为空'),
            )
            : h('div', { className: 'aw-trash-list' }, trash.map((item) => h('div', {
              key: item.id,
              className: 'aw-trash-item',
            },
              h('span', { className: 'aw-trash-avatar' }, (item.title || '?').trim().slice(0, 1).toUpperCase()),
              h('span', { className: 'aw-trash-text' },
                h('b', null, item.title),
                h('span', null, '剩余 ' + item.daysLeft + ' 天'),
              ),
              h('button', {
                type: 'button',
                className: 'aw-trash-restore',
                title: '恢复',
                'aria-label': '恢复',
                disabled: trashBusyId !== '',
                onClick: () => restoreTrashed(item.id),
              }, h(Icon, { name: 'refresh', size: 11 })),
              h('button', {
                type: 'button',
                className: 'aw-trash-delete' + (trashConfirmId === item.id ? ' is-confirm' : ''),
                title: trashConfirmId === item.id ? '确认彻底删除' : '彻底删除',
                'aria-label': trashConfirmId === item.id ? '确认彻底删除' : '彻底删除',
                disabled: trashBusyId !== '',
                onClick: () => purgeTrashed(item.id),
              }, h(Icon, { name: trashConfirmId === item.id ? 'check' : 'trash', size: 11 })),
            ))),
          h('p', { className: 'aw-trash-note' }, '删除后保留 7 天，到期自动清除'),
        ) : null,
      );

      const controls = h('div', { className: 'aw-controls' },
        h('span', { className: 'aw-controls-title' }, '设备控制'),
        h('div', { className: 'aw-control-row' },
          h('button', {
            type: 'button',
            className: 'aw-control' + (sleeping ? ' is-on' : ''),
            title: sleeping ? 'Wake' : 'Sleep',
            'aria-label': sleeping ? 'Wake' : 'Sleep',
            onClick: () => setSleeping((value) => !value),
          }, h(Icon, { name: 'power', size: 13 })),
          h('button', {
            type: 'button',
            className: 'aw-control' + (view === 'home' ? ' is-on' : ''),
            title: 'Home',
            'aria-label': 'Home',
            onClick: () => {
              setSleeping(false);
              setView('home');
            },
          }, h(Icon, { name: 'home', size: 13 })),
        ),
        h('div', { className: 'aw-control-row' },
          h('button', {
            type: 'button',
            className: 'aw-control',
            title: 'Back',
            'aria-label': 'Back',
            onClick: () => {
              setSleeping(false);
              setView('home');
            },
          }, h(Icon, { name: 'back', size: 13 })),
          h('button', {
            type: 'button',
            className: 'aw-control' + (landscape ? ' is-on' : ''),
            title: landscape ? 'Portrait' : 'Landscape',
            'aria-label': landscape ? 'Portrait' : 'Landscape',
            onClick: () => setLandscape((value) => !value),
          }, h(Icon, { name: 'rotate', size: 13 })),
        ),
      );

      const stage = h('main', { className: 'aw-vm' },
        h('div', { className: 'aw-vm-head' },
          h('div', { className: 'aw-vm-title' },
            h('span', { className: 'aw-kicker' }, 'VIRTUAL DEVICE'),
            h('h3', null, '安卓虚拟机'),
          ),
          h('div', { className: 'aw-vm-head-right' },
            h('span', { className: 'aw-live' }, h('span', { className: 'aw-dot' }), active ? '预览中' : '待启动'),
            flow && flow.preview && flow.preview.screenshot
              ? h('button', {
                type: 'button',
                className: 'aw-iconbtn',
                title: showScreenshot ? '交互预览' : '真实截图',
                'aria-label': showScreenshot ? '交互预览' : '真实截图',
                onClick: () => {
                  setSleeping(false);
                  setView('app');
                  setShowScreenshot((value) => !value);
                },
              }, h(Icon, { name: showScreenshot ? 'grid' : 'phone', size: 14 }))
              : null,
            h('button', {
              type: 'button',
              className: 'aw-iconbtn',
              title: '重新载入预览',
              'aria-label': '重新载入预览',
              onClick: () => {
                setSleeping(false);
                setView('app');
                setTab(0);
              },
            }, h(Icon, { name: 'refresh', size: 14 })),
          ),
        ),
        h('div', { className: 'aw-vm-stage' },
          h('div', { className: 'aw-device-area' },
            h(Device, {
              project: active,
              preview: flow && flow.preview ? flow.preview : null,
              previewPage: Boolean(flow && flow.previewPage),
              previewError: flow && flow.previewError ? flow.previewError : '',
              screenshotMode: showScreenshot,
              sleeping,
              view,
              setView,
              setSleeping,
              landscape,
              tab,
              setTab,
            }),
          ),
          active ? controls : null,
        ),
        h('div', { className: 'aw-vm-foot' },
          active ? '界面预览' : '先新建项目，再用设备控制体验虚拟机预览'),
      );

      const emptyStep = active === null
        ? h('section', { className: 'aw-card aw-flow-card is-form' },
          h('div', { className: 'aw-card-head' },
            h('span', { className: 'aw-step' }, '01'),
            h('span', { className: 'aw-card-title' }, '应用信息'),
            h('span', { className: 'aw-card-chip' }, '未选择'),
            h('span', { className: 'aw-flow-state aw-flow-pending' }),
          ),
          h('div', { className: 'aw-card-body' },
            h('p', { className: 'aw-note' }, '左侧还没有项目。新建一个安卓原生应用项目后，这里会开始七步构建流程。'),
            h('button', {
              type: 'button',
              className: 'aw-btn is-primary is-wide',
              disabled: busy !== '',
              onClick: createProject,
            }, h(Icon, { name: 'plus', size: 13 }), '新建应用项目'),
          ))
        : null;

      const step1Done = Boolean(active && active.flowStartedAt > 0);
      const stepOne = active === null ? null : stepCard('step1', '01', '应用信息', step1Done
        ? h(React.Fragment, null,
          h('div', { className: 'aw-flow-summary' },
            h('span', null, '应用名'), h('b', null, active.title),
            h('span', null, '包名'), h('b', null, active.packageName),
            h('span', null, '最低 API'), h('b', null, String(active.minSdk || 21)),
          ),
          active.requirements
            ? h('p', { className: 'aw-flow-note' }, '用户要求：' + active.requirements)
            : h('p', { className: 'aw-flow-note' }, '用户要求：未填写，按应用名做一个简洁完整的原生应用。'),
          h('div', { className: 'aw-flow-path' },
            h('code', { title: active.dir }, active.dir),
            h('button', {
              type: 'button',
              className: 'aw-mini-btn',
              title: '复制项目目录',
              'aria-label': '复制项目目录',
              onClick: () => copyText(active.dir, '项目目录'),
            }, h(Icon, { name: 'copy', size: 12 })),
          ),
          h('p', { className: 'aw-flow-note' }, '已发送给模型。右侧后续卡片会按真实文件依次打钩。'))
        : h(React.Fragment, null,
          fieldLabel('应用名'),
          h('input', {
            ref: titleRef,
            id: 'aw-title',
            className: 'aw-input' + (briefErrors.title ? ' is-error' : ''),
            value: form.title,
            maxLength: 80,
            disabled: busy === 'start',
            onChange: (event) => updateForm('title', event.target.value),
            onKeyDown: (event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                if (packageRef.current) packageRef.current.focus();
              }
            },
          }),
          briefErrors.title ? h('span', { className: 'aw-field-error' }, briefErrors.title) : null,
          h('div', { className: 'aw-field-grid' },
            h('div', null,
              fieldLabel('包名'),
              h('input', {
                ref: packageRef,
                id: 'aw-package',
                className: 'aw-input' + (briefErrors.packageName ? ' is-error' : ''),
                value: form.packageName,
                spellCheck: false,
                disabled: busy === 'start',
                onChange: (event) => updateForm('packageName', event.target.value),
                onKeyDown: (event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    if (minSdkRef.current) minSdkRef.current.focus();
                  }
                },
              }),
              briefErrors.packageName ? h('span', { className: 'aw-field-error' }, briefErrors.packageName) : null,
            ),
            h('div', null,
              fieldLabel('最低 API'),
              h('input', {
                ref: minSdkRef,
                id: 'aw-api',
                className: 'aw-input' + (briefErrors.minSdk ? ' is-error' : ''),
                type: 'number',
                min: 1,
                max: 99,
                step: 1,
                value: form.minSdk,
                disabled: busy === 'start',
                onChange: (event) => updateForm('minSdk', event.target.value),
                onKeyDown: (event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    if (requirementsRef.current) requirementsRef.current.focus();
                  }
                },
              }),
              briefErrors.minSdk ? h('span', { className: 'aw-field-error' }, briefErrors.minSdk) : null,
            ),
          ),
          h('label', { className: 'aw-label' }, '你的想法 / 要求（选填）'),
          h('textarea', {
            ref: requirementsRef,
            id: 'aw-requirements',
            className: 'aw-input aw-textarea',
            rows: 3,
            maxLength: 1200,
            value: form.requirements,
            disabled: busy === 'start',
            onChange: (event) => updateForm('requirements', event.target.value),
            onKeyDown: (event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                startNativeBuild();
              }
            },
          }),
          h('div', { className: 'aw-flow-actions' },
            h('button', {
              type: 'button',
              className: 'aw-btn is-primary',
              disabled: busy !== '',
              onClick: startNativeBuild,
            }, h(Icon, { name: 'spark', size: 12 }), busy === 'start' ? '发送中…' : '发送给模型'),
            activeSessionId
              ? h('button', {
                type: 'button',
                className: 'aw-btn is-ghost',
                onClick: exitToSession,
              }, h(Icon, { name: 'exit', size: 12 }), '去会话')
              : null,
          ),
        ));

      const skeletonItems = (() => {
        const items = stepData('step2').details && Array.isArray(stepData('step2').details.items)
          ? stepData('step2').details.items
          : [
            { key: 'src', label: 'src/ Java 代码', ok: false },
            { key: 'res', label: 'res/ 布局 / 图片 / 字符串', ok: false },
            { key: 'manifest', label: 'AndroidManifest.xml', ok: false },
            { key: 'buildxml', label: 'build.xml（Ant 脚本）', ok: false },
          ];
        return h('div', { className: 'aw-skeleton' }, items.map((item) => h('div', {
          key: item.key,
          className: 'aw-skeleton-row' + (item.ok ? ' is-ok' : ''),
        },
          h('span', { className: 'aw-skeleton-icon' }, item.ok ? '✓' : ''),
          h('span', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' } }, item.label),
        )));
      })();

      const stepTwo = active === null ? null : stepCard('step2', '02', '项目骨架', h(React.Fragment, null,
        h('p', { className: 'aw-flow-note' }, '模型生成模板代码、src/、res/、AndroidManifest.xml 和 build.xml。'),
        skeletonItems,
        stepState('step2') === 'done'
          ? h('p', { className: 'aw-flow-note' }, '骨架文件已就绪。')
          : h('div', { className: 'aw-flow-wait' }, stepState('step2') === 'active' && running ? h('span', { className: 'aw-spinner' }) : null,
            stepState('step2') === 'active' ? (running ? '模型正在生成骨架…' : '等待模型继续生成骨架。') : '等待上一步完成。'),
        continueButton('step2'),
      ));

      const d3 = stepData('step3').details || {};
      const stepThree = active === null ? null : stepCard('step3', '03', 'aapt 资源编译', h(React.Fragment, null,
        h('p', { className: 'aw-flow-note' }, 'aapt 读取 res/ 与 AndroidManifest.xml：生成二进制资源、resources.arsc 和 gen/ 下的 R.java。'),
        h('div', { className: 'aw-flow-list' },
          h('span', null, h('b', null, (Array.isArray(d3.rJava) && d3.rJava.length > 0) ? '✓' : '·'),
            h('code', null, Array.isArray(d3.rJava) && d3.rJava.length > 0 ? d3.rJava[0] : 'gen/**/R.java')),
          h('span', null, h('b', null, d3.resourcesArsc ? '✓' : '·'),
            h('code', null, d3.resourcesArsc || 'bin/resources.arsc')),
          h('span', null, h('b', null, d3.binaryManifest ? '✓' : '·'),
            h('code', null, d3.binaryManifest || 'bin/AndroidManifest.xml')),
          h('span', null, h('b', null, d3.compiledResCount > 0 ? '✓' : '·'),
            h('code', null, '编译资源 ' + String(d3.compiledResCount || 0) + ' 个')),
        ),
        stepState('step3') === 'done'
          ? h('p', { className: 'aw-flow-note' }, '资源编译完成。')
          : h('div', { className: 'aw-flow-wait' }, stepState('step3') === 'active' && running ? h('span', { className: 'aw-spinner' }) : null,
            stepState('step3') === 'active' ? (running ? 'aapt 正在处理资源…' : '等待模型继续运行 aapt。') : '等待步骤 2 完成。'),
        continueButton('step3'),
      ));

      const d4 = stepData('step4').details || {};
      const stepFour = active === null ? null : stepCard('step4', '04', 'Java 编辑器编写代码', h(React.Fragment, null,
        h('p', { className: 'aw-flow-note' }, '模型通过 Java 编辑器编写 src/ 下的 .java；每轮结束会运行一次检查。'),
        Array.isArray(d4.files) && d4.files.length > 0
          ? h('div', { className: 'aw-flow-list' }, d4.files.slice(0, 8).map((file) => h('span', { key: file },
            h('b', null, '✓'), h('code', { title: file }, file))))
          : h('p', { className: 'aw-flow-note' }, '还没有 Java 源文件。'),
        stepState('step4') === 'done'
          ? h('p', { className: 'aw-flow-note' }, 'Java 源码已写入。')
          : h('div', { className: 'aw-flow-wait' }, stepState('step4') === 'active' && running ? h('span', { className: 'aw-spinner' }) : null,
            stepState('step4') === 'active' ? (running ? '模型正在编写 Java…' : '等待模型继续编写 Java。') : '等待步骤 3 完成。'),
        continueButton('step4'),
      ));

      const d5 = stepData('step5').details || {};
      const aidlSkipped = stepState('step5') === 'skipped';
      const stepFive = active === null ? null : stepCard('step5', '05', 'aidl 接口', h(React.Fragment, null,
        h('p', { className: 'aw-flow-note' }, '需要 .aidl 时放进 src/，由 aidl 生成 Java 接口；不需要时本步自动跳过。'),
        aidlSkipped
          ? h('p', { className: 'aw-flow-note' }, '本项目不需要 AIDL，已跳过。')
          : h(React.Fragment, null,
            Array.isArray(d5.files) && d5.files.length > 0
              ? h('div', { className: 'aw-flow-list' }, d5.files.slice(0, 6).map((file) => h('span', { key: file },
                h('b', null, 'AIDL'), h('code', { title: file }, file))))
              : h('p', { className: 'aw-flow-note' }, '还没有 .aidl 文件。'),
            Array.isArray(d5.generated) && d5.generated.length > 0
              ? h('div', { className: 'aw-flow-list' }, d5.generated.slice(0, 6).map((file) => h('span', { key: file },
                h('b', null, '✓'), h('code', { title: file }, file))))
              : null,
          ),
        !aidlSkipped && stepState('step5') !== 'done'
          ? h('div', { className: 'aw-flow-wait' }, stepState('step5') === 'active' && running ? h('span', { className: 'aw-spinner' }) : null,
            stepState('step5') === 'active' ? (running ? 'aidl 正在生成接口…' : '等待模型继续处理 AIDL。') : '等待步骤 4 完成。')
          : null,
        continueButton('step5'),
      ));

      const d6 = stepData('step6').details || {};
      const stepSix = active === null ? null : stepCard('step6', '06', 'javac 编译 + dx 转 Dex', h(React.Fragment, null,
        h('p', { className: 'aw-flow-note' }, 'javac 编译 R.java、Java 源码和 AIDL 接口；dx 再生成 Dalvik 可执行的 classes.dex。'),
        h('div', { className: 'aw-flow-list' },
          h('span', null, h('b', null, d6.classCount > 0 ? '✓' : '·'),
            h('code', null, String(d6.classCount || 0) + ' 个 .class')),
          h('span', null, h('b', null, d6.classesDex ? '✓' : '·'),
            h('code', { title: d6.classesDex || '' }, d6.classesDex || 'bin/classes.dex')),
        ),
        stepState('step6') === 'done'
          ? h('p', { className: 'aw-flow-note' }, 'javac 与 dx 已完成，classes.dex 已生成。')
          : h('div', { className: 'aw-flow-wait' }, stepState('step6') === 'active' && running ? h('span', { className: 'aw-spinner' }) : null,
            stepState('step6') === 'active' ? (running ? '正在编译并转换 Dex…' : '等待模型继续编译。') : '等待步骤 5 完成。'),
        continueButton('step6'),
      ));

      const d7 = stepData('step7').details || {};
      const finalApk = d7.signed || '';
      const stepSeven = active === null ? null : stepCard('step7', '07', 'apkbuilder 打包 + 签名 + 对齐', h(React.Fragment, null,
        h('p', { className: 'aw-flow-note' }, 'apkbuilder 合成未签名 APK；keytool 生成 keystore；jarsigner 签名；最后 zipalign 对齐已签名 APK。'),
        h('div', { className: 'aw-flow-summary' },
          h('span', null, '未签名'), h('b', null, d7.unsigned || '—'),
          h('span', null, '已签名'), h('b', null, d7.signed || '—'),
          h('span', null, '已对齐'), h('b', { style: { color: finalApk ? '#1d4ed8' : '' } }, d7.aligned || '—'),
          h('span', null, 'keystore'), h('b', null, d7.keystore || '—'),
        ),
        h('p', { className: 'aw-flow-note' }, d7.nativeVerified
          ? '原生 APK 校验通过：classes.dex、resources.arsc、AndroidManifest.xml 和 res/ 都在安装包内。'
          : '等待原生 APK 校验：需要 classes.dex、resources.arsc、AndroidManifest.xml 和 res/。'),
        stepState('step7') === 'done'
          ? h('p', { className: 'aw-flow-note' }, 'APK 已打包、签名、对齐并通过原生校验，可以直接导出安装。')
          : h('div', { className: 'aw-flow-wait' }, stepState('step7') === 'active' && running ? h('span', { className: 'aw-spinner' }) : null,
            stepState('step7') === 'active' ? (running ? '正在打包、对齐和签名…' : '等待模型继续完成 APK。') : '等待步骤 6 完成。'),
        continueButton('step7'),
        h('div', { className: 'aw-flow-actions' },
          h('button', {
            type: 'button',
            className: 'aw-btn is-primary',
            disabled: !finalApk || stepState('step7') !== 'done' || busy !== '',
            onClick: exportApk,
          }, h(Icon, { name: 'download', size: 12 }), busy === 'apk' ? '导出中…' : '导出 APK'),
          finalApk
            ? h('button', {
              type: 'button',
              className: 'aw-btn is-ghost',
              onClick: () => copyText(active.dir + '\\' + finalApk.replace(/\//g, '\\'), 'APK 路径'),
            }, h(Icon, { name: 'copy', size: 12 }), '复制路径')
            : null,
        ),
        h('p', { className: 'aw-flow-note' }, 'jarsigner 为 v1 JAR 签名，仅用于本地调试安装。'),
      ));

      const updateCard = active === null ? null : h('section', { className: 'aw-card aw-flow-card is-update' },
        h('div', { className: 'aw-card-head' },
          h('span', { className: 'aw-step' }, '↻'),
          h('span', { className: 'aw-card-title' }, '下一轮更新'),
          h('span', { className: 'aw-card-chip' }, 'APK 已完成'),
          h('span', { className: 'aw-flow-state aw-flow-check' }, h(Icon, { name: 'check', size: 11 })),
        ),
        h('div', { className: 'aw-card-body' },
          h('textarea', {
            className: 'aw-input aw-textarea',
            rows: 3,
            maxLength: 1200,
            value: updateRequirements,
            'aria-label': '更新要求',
            disabled: busy === 'update',
            onChange: (event) => setUpdateRequirements(event.target.value),
            onKeyDown: (event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                submitUpdate();
              }
            },
          }),
          h('div', { className: 'aw-flow-actions' },
            h('button', {
              type: 'button',
              className: 'aw-btn is-primary is-wide',
              disabled: busy !== '' || updateRequirements.trim() === '',
              onClick: submitUpdate,
            }, h(Icon, { name: 'refresh', size: 12 }), busy === 'update' ? '开始更新…' : '发送更新要求'),
          ),
        ));

      const stepOrder = ['step1', 'step2', 'step3', 'step4', 'step5', 'step6', 'step7'];
      const stepLabelByKey = {
        step1: '应用信息',
        step2: '项目骨架',
        step3: 'aapt 资源编译',
        step4: 'Java 编辑器编写代码',
        step5: 'aidl 接口',
        step6: 'javac + dx',
        step7: '打包、签名、对齐',
      };
      const stepCards = {
        step1: stepOne,
        step2: stepTwo,
        step3: stepThree,
        step4: stepFour,
        step5: stepFive,
        step6: stepSix,
        step7: stepSeven,
      };
      const flowStepRows = flow && Array.isArray(flow.steps) ? flow.steps : [];
      const doneStepKeys = new Set(flowStepRows.filter((step) => step.done || step.skipped).map((step) => step.key));
      if (step1Done) doneStepKeys.add('step1');
      const currentStepKey = active === null
        ? ''
        : flowReady
          ? 'update'
          : flow && flow.currentStep && flow.currentStep !== 'done'
            ? flow.currentStep
            : 'step1';
      const currentStepIndex = Math.max(0, stepOrder.indexOf(currentStepKey));
      const currentCard = active === null
        ? null
        : flowReady
          ? updateCard
          : (stepCards[currentStepKey] || stepOne);
      const progress = active === null || flowReady ? null : h('div', { className: 'aw-flow-progress' },
        h('div', { className: 'aw-flow-progress-head' },
          h('span', null, '步骤 ' + (currentStepIndex + 1) + ' / 7'),
          h('b', null, stepLabelByKey[currentStepKey] || '应用信息'),
        ),
        h('div', { className: 'aw-flow-progress-dots' }, stepOrder.map((key, index) => h('span', {
          key,
          className: 'aw-flow-progress-dot'
            + (doneStepKeys.has(key) && index <= currentStepIndex ? ' is-done' : '')
            + (key === currentStepKey ? ' is-current' : ''),
          title: stepLabelByKey[key],
          'aria-label': (index + 1) + ' ' + stepLabelByKey[key],
        }))),
      );

      const rightCards = h('aside', { className: 'aw-cards' },
        h('div', { className: 'aw-cards-top' },
          h('button', {
            type: 'button',
            className: 'aw-exit',
            disabled: !activeSessionId,
            title: activeSessionId ? '关闭工作台并打开这个项目的会话' : '先启动会话，才能去会话看模型',
            onClick: exitToSession,
          },
            h(Icon, { name: 'exit', size: 13 }),
            h('span', null, activeSessionId ? '退出工作台，去会话看模型' : '还没有会话'),
            activeSessionId ? h('em', null, running ? '处理中' : '打开') : null,
          ),
          running ? h('span', { className: 'aw-dot is-on' }) : null,
        ),
        h('div', {
          className: 'aw-cards-scroll',
          key: active === null ? 'empty' : currentStepKey,
        },
          flowError ? h('p', { className: 'aw-flow-note', style: { color: '#c05252' } }, '进度读取失败：' + flowError) : null,
          emptyStep,
          progress,
          currentCard,
        ),
      );

      const approval = pendingApproval ? h('div', {
        className: 'aw-approval',
        role: 'alert',
        'aria-live': 'polite',
      },
        h('div', { className: 'aw-approval-head' },
          h('span', { className: 'aw-approval-mark' }, h(Icon, { name: 'lock', size: 11 })),
          h('b', { className: 'aw-approval-title' }, '模型需要权限'),
          h('span', {
            className: 'aw-approval-tool',
            title: (approvalOwner ? approvalOwner.title + ' · ' : '') + (pendingApproval.toolName || '工具调用'),
          }, (approvalOwner ? approvalOwner.title + ' · ' : '') + (pendingApproval.toolName || '工具调用')),
        ),
        h('p', { className: 'aw-approval-text', title: approvalText }, approvalText || '这个操作需要你确认后才能继续。'),
        h('div', { className: 'aw-approval-actions' },
          h('button', {
            type: 'button',
            className: 'aw-approval-btn is-reject',
            disabled: approvalBusy,
            title: '拒绝',
            'aria-label': '拒绝',
            onClick: () => answerApproval('rejected'),
          }, '×'),
          h('button', {
            type: 'button',
            className: 'aw-approval-btn is-allow',
            disabled: approvalBusy,
            title: '允许一次',
            'aria-label': '允许一次',
            onClick: () => answerApproval('allowed-once'),
          }, '✓'),
        ),
      ) : null;

      return h(React.Fragment, null,
        h('div', { className: 'aw-overlay' },
          h('div', { className: 'aw-shell' },
            head,
            h('div', { className: 'aw-body' + (railCollapsed ? ' is-rail-collapsed' : '') }, rail, stage, rightCards),
          ),
        ),
        approval,
        toast ? h('div', { className: 'aw-toast' + (toast.kind === 'error' ? ' is-error' : '') },
          h(Icon, { name: toast.kind === 'error' ? 'alert' : 'check', size: 13 }),
          toast.message) : null,
      );
    }

    function SessionStatusWatcher(props) {
      const statuses = props.useSessionStatus((value) => value);
      React.useEffect(() => {
        props.onStatuses(statuses);
      }, [statuses, props.onStatuses]);
      return null;
    }

    function Root(props) {
      const open = useLauncher();
      if (!open) return null;
      return h(Workbench, props);
    }

    class Guard extends React.Component {
      constructor(props) {
        super(props);
        this.state = { error: null };
      }

      static getDerivedStateFromError(error) {
        return { error };
      }

      componentDidCatch(error, info) {
        try {
          console.error('[android-native-workbench]', error, info);
        } catch (ignored) {
          /* diagnostics only */
        }
      }

      render() {
        if (this.state.error !== null) {
          return h('div', { className: 'aw-crash', role: 'alert' },
            h('span', null, '安卓原生应用工作台加载失败：' + String(this.state.error && this.state.error.message || this.state.error)),
            h('button', {
              type: 'button',
              onClick: () => launcher.set(false),
            }, '关闭'));
        }
        return this.props.children;
      }
    }

    /* ------------------------------------------------------------------ */
    /* Plugin                                                              */
    /* ------------------------------------------------------------------ */

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, DICT), 'android-native-workbench: locale');
      ctx.effect(() => {
        const style = document.createElement('style');
        style.setAttribute('data-plugin', '@local/android-native-workbench');
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => style.remove();
      }, 'android-native-workbench: styles');
      ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
        name: 'sidebar.footer.action',
        id: 'android-native-workbench-side',
        order: 57,
        label: () => ctx.locale.bind(NS)('entry'),
      }, (props) => h(SidebarEntry, props)));
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: 'android-native-workbench',
        order: 61,
        label: () => ctx.locale.bind(NS)('entry'),
      }, (props) => h(Guard, null, h(Root, { ...props, ctx }))));
    }

    return { inject: ['slots', 'locale', 'sessions', 'uiWorkspace', 'layout'], apply };
  },
});
