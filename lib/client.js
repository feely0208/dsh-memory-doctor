/**
 * 深鲸记忆 —— 客户端半边（面板 UI）
 *
 * 对标宿主自带「记忆系统」的信息架构：顶部状态、分页签、分组卡片、来源与存储分区。
 * 我们的差异是「记忆管家」：用量体检、重复合并、备份恢复、记忆包迁移、诊断报告。
 *
 * 约束：不 require 任何 Harness 客户端包；只引用 --dsw-alias-* 主题令牌；数据全走本地 HTTP。
 */
window.__ModuleLoader__.load({
  id: 'dsh-memory-doctor',
  factory: (require) => {
    // ⚠️ 白屏事故防线 ①（2026-10-27）：整个客户层加载过程包在 try 里。
    //    宿主 web 启动时任何一个插件 entry 激活失败 → 整页 "Failed to load plugins"（白屏）。
    //    这里兜底：加载出错就降级成空插件（不注册任何槽位），界面照常。
    try {
    var module = { exports: {} };
    var exports = module.exports;
    const react = require('react');
    const h = react.createElement;

    const SLOT_ICON = 'sidebar.panellist';
    const SLOT_MAIN = 'main';
    const PANEL_ID = 'memory-doctor';
    const API = '/dsh-memory-doctor/api';
    const BADGE = API + '/badge';

    async function api(path, options) {
      const res = await fetch(`${API}${path}`, {
        headers: { 'content-type': 'application/json' },
        ...options,
        body: options && options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = { 错误: text }; }
      if (!res.ok) throw new Error((data && (data.错误 || data.error)) || `HTTP ${res.status}`);
      return data;
    }

    const 千分 = (n) => (n === undefined || n === null ? '0' : n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(1) + ' MB' : n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B');
    const 时分 = (iso) => {
      if (!iso) return '';
      const d = new Date(iso);
      const p = (x) => String(x).padStart(2, '0');
      return `${d.getMonth() + 1}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    };

    // ── 样式 ──────────────────────────────────────────────────────
    const CSS = `
.dmd-root{display:flex;flex-direction:column;height:100%;min-height:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:13.5px;line-height:1.6}
.dmd-head{display:flex;align-items:center;gap:11px;padding:16px 24px;border-bottom:.5px solid var(--dsw-alias-border-l1);flex:none;flex-wrap:wrap}
.dmd-logo{width:32px;height:32px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary);flex:none}
.dmd-title{font-weight:700;font-size:17px;letter-spacing:-.01em;line-height:1.3;display:flex;align-items:center;gap:8px}
.dmd-sub{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}
.dmd-spacer{flex:1}
.dmd-scroll{flex:1;min-height:0;overflow:auto;padding:18px 24px 28px;display:flex;flex-direction:column;gap:16px}

.dmd-chip{display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border-radius:999px;font-size:10.5px;line-height:1.7;border:.5px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-base);white-space:nowrap}
.dmd-chip-brand{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.dmd-chip-warn{border-color:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-state-warn-primary)}
.dmd-chip-err{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.dmd-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-success-primary);flex:none;display:inline-block}
.dmd-dot-off{background:var(--dsw-alias-state-idle-primary)}

.dmd-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:32px;padding:0 14px;border-radius:9px;font-weight:550;border:.5px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap;transition:background .12s ease,opacity .12s ease}
.dmd-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2))}
.dmd-btn:disabled{opacity:.45;cursor:not-allowed}
.dmd-btn.sm{height:27px;padding:0 10px;font-size:11.5px;border-radius:8px}
.dmd-btn-primary{background:var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary));border-color:transparent;color:var(--dsw-alias-label-primary-foreground);font-weight:650}
.dmd-btn-danger{color:var(--dsw-alias-state-error-primary)}
.dmd-link{display:inline-flex;align-items:center;gap:4px;border:0;background:none;color:var(--dsw-alias-brand-primary);font:inherit;font-size:12px;cursor:pointer;padding:0}

/* 顶部提示条 */
.dmd-banner{display:flex;gap:10px;align-items:flex-start;padding:11px 14px;border-radius:10px;border:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);font-size:12.5px;line-height:1.6}
.dmd-banner .ic{flex:none;margin-top:1px;color:var(--dsw-alias-state-warn-primary)}
.dmd-banner-t{flex:1;min-width:0}
.dmd-banner-a{display:flex;gap:8px;flex:none;flex-wrap:wrap}

/* 区块 */
.dmd-section{display:flex;flex-direction:column;gap:10px}
.dmd-sh{display:flex;align-items:baseline;gap:9px;flex-wrap:wrap;padding:2px 0}
.dmd-sh-t{font-weight:700;font-size:14px;letter-spacing:-.01em}
.dmd-sh-s{color:var(--dsw-alias-label-secondary);font-size:12px}

.dmd-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.dmd-grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
@media (max-width:980px){.dmd-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.dmd-grid3{grid-template-columns:1fr}}
.dmd-stat{border:.5px solid var(--dsw-alias-border-l1);border-radius:12px;padding:14px 16px;background:var(--dsw-alias-bg-base);display:flex;flex-direction:column;gap:6px;min-height:108px}
.dmd-stat-k{font-size:11.5px;color:var(--dsw-alias-label-secondary);display:flex;align-items:center;gap:6px}
.dmd-stat-v{font-size:21px;font-weight:700;letter-spacing:-.02em;line-height:1.15}
.dmd-stat-v small{font-size:11.5px;font-weight:400;color:var(--dsw-alias-label-secondary);margin-left:4px;letter-spacing:0}
.dmd-stat-d{font-size:11px;color:var(--dsw-alias-label-secondary);line-height:1.5}
.dmd-bar{height:5px;border-radius:99px;background:var(--dsw-alias-bg-layer-2);overflow:hidden;margin-top:2px}
.dmd-bar>i{display:block;height:100%;border-radius:99px;background:var(--dsw-alias-state-success-primary);transition:width .25s ease}
.dmd-bar>i.warn{background:var(--dsw-alias-state-warn-primary)}
.dmd-bar>i.err{background:var(--dsw-alias-state-error-primary)}

.dmd-card{border:.5px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-base);overflow:hidden}
.dmd-card-h{display:flex;align-items:center;gap:8px;padding:13px 16px;border-bottom:.5px solid var(--dsw-alias-border-l1);flex-wrap:wrap}
.dmd-card-t{font-weight:650;font-size:13px}
.dmd-sub-h{display:flex;align-items:baseline;gap:6px;font-size:12px;font-weight:600;margin-bottom:6px;color:var(--dsw-alias-label-secondary)}
.dmd-sub-h .dmd-muted{font-weight:400;font-size:11px}
.dmd-card-b{padding:14px 16px}
.dmd-muted{color:var(--dsw-alias-label-secondary);font-size:12px}
.dmd-issue{display:flex;gap:8px;align-items:flex-start;padding:9px 11px;border-radius:9px;background:var(--dsw-alias-bg-layer-2);font-size:12.5px;line-height:1.6;margin-top:8px}
.dmd-issue:first-child{margin-top:0}
.dmd-issue .ic{flex:none;margin-top:1px;color:var(--dsw-alias-state-warn-primary)}
.dmd-issue.ok .ic{color:var(--dsw-alias-state-success-primary)}
.dmd-kv{display:flex;gap:8px;align-items:baseline;justify-content:space-between}
.dmd-mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dmd-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.dmd-src{display:flex;gap:10px;align-items:center;padding:11px 13px;border:.5px solid var(--dsw-alias-border-l1);border-radius:10px;margin-top:8px;flex-wrap:wrap}
.dmd-src:first-child{margin-top:0}
.dmd-src .nm{font-weight:600;font-size:12.8px}
.dmd-src .desc{color:var(--dsw-alias-label-secondary);font-size:11.5px}

/* 趋势 */
.dmd-trend{display:flex;flex-direction:column;gap:8px}
.dmd-live{display:flex;flex-direction:column;gap:6px;margin-bottom:10px}
.dmd-live-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dmd-live-title{font-size:12px;font-weight:600}
.dmd-live-kpi{font-size:12px;display:inline-flex;gap:2px;align-items:baseline;font-variant-numeric:tabular-nums}
.dmd-kpi-brand{color:var(--dsw-alias-brand-primary)}
.dmd-kpi-warn{color:var(--dsw-alias-state-warn-primary)}
.dmd-live-svg{width:100%;height:150px;display:block}
.dmd-live-dot{animation:dmdPulse 1.6s ease-in-out infinite}
@keyframes dmdPulse{0%,100%{opacity:1}50%{opacity:.35}}
.dmd-spark{width:100%;height:76px;display:block}
.dmd-legend{display:flex;gap:16px;align-items:center;flex-wrap:wrap;font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.dmd-legend i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px}

/* 页签 */
.dmd-tabs{display:flex;gap:2px;border-bottom:.5px solid var(--dsw-alias-border-l1);flex:none;padding:0 2px;overflow:auto}
.dmd-tab{position:relative;height:36px;padding:0 14px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;cursor:pointer;border-radius:8px 8px 0 0;white-space:nowrap}
.dmd-tab:hover{color:var(--dsw-alias-label-primary)}
.dmd-tab[data-on="true"]{color:var(--dsw-alias-label-primary);font-weight:650}
.dmd-tab[data-on="true"]:after{content:'';position:absolute;left:10px;right:10px;bottom:-1px;height:2px;border-radius:2px;background:var(--dsw-alias-brand-primary)}

/* 工具条 */
.dmd-toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.dmd-search{flex:1;min-width:180px;display:flex;align-items:center;gap:7px;height:34px;padding:0 11px;border:.5px solid var(--dsw-alias-border-l2);border-radius:9px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary)}
.dmd-search input{flex:1;border:0;outline:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px}
.dmd-seg{display:inline-flex;padding:2px;border-radius:9px;background:var(--dsw-alias-bg-layer-2);gap:2px;flex-wrap:wrap}
.dmd-seg button{height:26px;padding:0 10px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;cursor:pointer}
.dmd-seg button[data-on="true"]{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.06)}

/* 条目 */
.dmd-group{margin-top:14px}
.dmd-group:first-child{margin-top:0}
.dmd-group-h{display:flex;align-items:center;gap:8px;padding:0 2px 8px;color:var(--dsw-alias-label-secondary);font-size:11.5px;flex-wrap:wrap}
.dmd-entry{display:flex;gap:10px;align-items:flex-start;padding:11px 13px;border:.5px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-base);margin-top:7px;cursor:pointer;transition:border-color .12s ease}
.dmd-entry:hover{border-color:var(--dsw-alias-border-l2)}
.dmd-entry[data-sel="true"]{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}
.dmd-entry input[type=checkbox]{margin:3px 0 0;flex:none;accent-color:var(--dsw-alias-brand-primary)}
.dmd-entry-main{flex:1;min-width:0}
.dmd-entry-top{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:4px}
.dmd-idx{font-size:10.5px;color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.dmd-txt{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12.8px;line-height:1.65}
.dmd-txt.clamp{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.dmd-detail{position:sticky;top:0;border:.5px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-base);overflow:hidden;max-height:calc(100vh - 220px);display:flex;flex-direction:column}
.dmd-detail-h{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:.5px solid var(--dsw-alias-border-l1);flex-wrap:wrap}
.dmd-detail-b{padding:14px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12.8px;line-height:1.7;flex:1;min-height:0}
.dmd-detail-f{display:flex;gap:8px;padding:11px 14px;border-top:.5px solid var(--dsw-alias-border-l1);flex-wrap:wrap}
.dmd-selbar{position:sticky;bottom:0;display:flex;gap:10px;align-items:center;padding:11px 24px;border-top:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);margin:16px -24px -28px;flex-wrap:wrap}
.dmd-empty{padding:36px 16px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:12.5px;display:flex;flex-direction:column;align-items:center;gap:8px}
.dmd-foot{display:flex;justify-content:flex-end;padding:4px 24px 12px}
.dmd-toast{position:fixed;right:24px;bottom:24px;z-index:30;max-width:min(420px,calc(100vw - 48px));padding:10px 14px;border-radius:10px;border:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);box-shadow:0 10px 30px rgba(0,0,0,.18);font-size:12.5px;line-height:1.55}
.dmd-toast[data-kind="err"]{border-color:var(--dsw-alias-state-error-primary)}
.dmd-toast[data-kind="ok"]{border-color:var(--dsw-alias-state-success-primary)}
.dmd-file-row{display:flex;gap:10px;align-items:center;padding:10px 12px;border:.5px solid var(--dsw-alias-border-l1);border-radius:10px;margin-top:8px;flex-wrap:wrap}
.dmd-file-row:first-child{margin-top:0}
.dmd-file-name{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;flex:1;min-width:180px;overflow-wrap:anywhere}
.dmd-input{height:32px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;min-width:200px;flex:1}
.dmd-switch{position:relative;width:40px;height:22px;border-radius:999px;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);cursor:pointer;flex:none}
.dmd-switch[data-on="true"]{background:var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary));border-color:transparent}
.dmd-switch>i{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:left .15s ease}
.dmd-switch[data-on="true"]>i{left:20px}

/* 会话回复上的「存入记忆」 */
.dmd-save-wrap{position:relative;display:inline-flex}
.dmd-save-btn{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:6px;border:0!important;padding:0!important;background:transparent!important;box-shadow:none!important;-webkit-appearance:none;appearance:none;color:var(--dsw-alias-label-secondary);cursor:pointer;opacity:.85}
.dmd-save-tip{position:absolute;bottom:30px;left:50%;transform:translateX(-50%);white-space:nowrap;padding:5px 9px;border-radius:7px;background:var(--dsw-alias-bg-base);border:.5px solid var(--dsw-alias-border-l1);box-shadow:0 6px 18px rgba(0,0,0,.2);font-size:11.5px;color:var(--dsw-alias-label-primary);display:none;z-index:90}
.dmd-save-wrap:hover .dmd-save-tip{display:block}
.dmd-save-btn:hover,.dmd-save-btn:focus,.dmd-save-btn:active{background:transparent!important;box-shadow:none!important;outline:none;color:var(--dsw-alias-brand-primary);opacity:1}
.dmd-save-pop{position:absolute;left:0;bottom:30px;z-index:60;width:min(360px,90vw);border:.5px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-base);box-shadow:0 12px 36px rgba(0,0,0,.2);padding:12px 14px;display:flex;flex-direction:column;gap:9px}
.dmd-save-h{display:flex;align-items:center;gap:7px;font-weight:650;font-size:12.5px}
.dmd-save-preview{max-height:180px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;line-height:1.65;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);border-radius:8px;padding:8px 10px}
.dmd-save-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.dmd-save-row select{height:28px;border:.5px solid var(--dsw-alias-border-l2);border-radius:7px;background:transparent;color:inherit;font:inherit;font-size:12px;padding:0 6px}
.dmd-save-msg{font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.dmd-save-msg.err{color:var(--dsw-alias-state-error-primary)}
.dmd-save-msg.ok{color:var(--dsw-alias-state-success-primary)}

.dmd-runtime{display:flex;gap:14px;align-items:flex-start}
.dmd-runtime-list{flex:1;min-width:0}
.dmd-runtime-side{width:360px;flex:none}
@media (max-width:1100px){.dmd-runtime{flex-direction:column}.dmd-runtime-side{width:100%}}
`;

    // ── 图标 ──────────────────────────────────────────────────────
    const Icon = (p) => h('svg', { width: p.size || 16, height: p.size || 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }, p.children);
    const IcoBrain = (p) => Icon({ ...p, children: [
      h('path', { key: 'l', d: 'M12 5.2a3 3 0 0 0-5.8-1A3 3 0 0 0 4.1 8a3 3 0 0 0 .4 5 3 3 0 0 0 2.8 3.9A3 3 0 0 0 12 19Z' }),
      h('path', { key: 'r', d: 'M12 5.2a3 3 0 0 1 5.8-1A3 3 0 0 1 19.9 8a3 3 0 0 1-.4 5 3 3 0 0 1-2.8 3.9A3 3 0 0 1 12 19Z' }),
      h('path', { key: 'm', d: 'M12 5v14' }),
      h('path', { key: 'f1', d: 'M8.2 9.2c.7.1 1.2.6 1.3 1.3' }),
      h('path', { key: 'f2', d: 'M15.8 9.2c-.7.1-1.2.6-1.3 1.3' }),
    ] });
    const IcoRefresh = () => Icon({ children: [h('path', { key: 'a', d: 'M20 11a8 8 0 1 0-2.3 5.7' }), h('path', { key: 'b', d: 'M20 5v6h-6' })] });
    const IcoExport = () => Icon({ children: [h('path', { key: 'a', d: 'M12 3v11' }), h('path', { key: 'b', d: 'm8 10 4 4 4-4' }), h('path', { key: 'c', d: 'M5 19h14' })] });
    const IcoAlert = () => Icon({ children: [h('path', { key: 'a', d: 'M12 4 3 20h18L12 4Z' }), h('path', { key: 'b', d: 'M12 9v5' }), h('circle', { key: 'c', cx: '12', cy: '17', r: '.6', fill: 'currentColor' })] });
    const IcoCheck = () => Icon({ children: [h('path', { key: 'a', d: 'm5 12 4 4L19 6' })] });
    const IcoSearch = () => Icon({ children: [h('circle', { key: 'a', cx: '11', cy: '11', r: '6' }), h('path', { key: 'b', d: 'm16 16 4 4' })] });
    const IcoArchive = () => Icon({ children: [h('path', { key: 'a', d: 'M4 8h16v11H4z' }), h('path', { key: 'b', d: 'M3 4h18v4H3z' }), h('path', { key: 'c', d: 'M10 12h4' })] });
    const IcoPackage = () => Icon({ children: [h('path', { key: 'a', d: 'M12 3 4 7v10l8 4 8-4V7l-8-4Z' }), h('path', { key: 'b', d: 'm4 7 8 4 8-4' }), h('path', { key: 'c', d: 'M12 11v10' })] });
    const IcoGear = () => Icon({ children: [h('circle', { key: 'a', cx: '12', cy: '12', r: '3' }), h('path', { key: 'b', d: 'M12 3v2M12 19v2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M3 12h2M19 12h2M5.6 18.4 7 17M17 7l1.4-1.4' })] });
    const IcoDb = () => Icon({ children: [h('ellipse', { key: 'a', cx: '12', cy: '5.5', rx: '7', ry: '2.5' }), h('path', { key: 'b', d: 'M5 5.5v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-6' }), h('path', { key: 'c', d: 'M5 11.5v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-6' })] });
    const IcoCopy = () => Icon({ children: [h('rect', { key: 'a', x: '9', y: '9', width: '11', height: '11', rx: '2' }), h('path', { key: 'b', d: 'M5 15V5a2 2 0 0 1 2-2h10' })] });
    const IcoDoc = () => Icon({ children: [h('path', { key: 'a', d: 'M6 3h8l4 4v14H6z' }), h('path', { key: 'b', d: 'M14 3v4h4' }), h('path', { key: 'c', d: 'M9 12h6M9 16h4' })] });
    const IcoChart = () => Icon({ children: [h('path', { key: 'a', d: 'M4 19V5' }), h('path', { key: 'b', d: 'M4 19h16' }), h('path', { key: 'c', d: 'm7 15 4-5 3 3 4-6' })] });

    // ── 小部件 ────────────────────────────────────────────────────
    const Chip = (p) => h('span', { className: 'dmd-chip' + (p.tone ? ' dmd-chip-' + p.tone : '') }, p.children);
    const Bar = ({ 百分比, size }) => {
      const tone = 百分比 >= 90 ? 'err' : 百分比 >= 75 ? 'warn' : '';
      return h('div', { className: 'dmd-bar', style: { height: size || 5 } }, h('i', { className: tone, style: { width: Math.min(100, 百分比) + '%' } }));
    };
    const Stat = ({ 标题, 值, 备注, 说明, 百分比 }) => h('div', { className: 'dmd-stat' }, [
      h('div', { key: 'k', className: 'dmd-stat-k' }, 标题),
      h('div', { key: 'v', className: 'dmd-stat-v' }, 值, 备注 ? h('small', null, 备注) : null),
      说明 ? h('div', { key: 'd', className: 'dmd-stat-d' }, 说明) : null,
      百分比 !== undefined ? h(Bar, { key: 'b', 百分比 }) : null,
    ]);
    const Section = ({ 标题, 说明, extra, children }) => h('div', { className: 'dmd-section' }, [
      h('div', { key: 'h', className: 'dmd-sh' }, [
        h('div', { key: 't', className: 'dmd-sh-t' }, 标题),
        说明 ? h('div', { key: 's', className: 'dmd-sh-s' }, 说明) : null,
        h('div', { key: 'x', className: 'dmd-spacer' }),
        extra || null,
      ]),
      ...children,
    ]);

    function 标记Tone(标记) {
      if (标记.includes('重复') || 标记.includes('可归档')) return 'warn';
      return '';
    }

    // 各记忆文件的上限（与运行时记忆协议一致）
    const 上限 = { 'MEMORY.md': 10240, 'USER.md': 4096 };
    const 百分比 = (字节数, 文件) => Math.min(100, Math.round(((字节数 || 0) / 上限[文件]) * 1000) / 10);

    const CHART = { W: 640, H: 172, l: 40, r: 12, t: 12, b: 22 };
    /** 历史快照里的字节字段是 `MEMORY字节` / `USER字节`（不是文件名本身）。
     *  2026-10-28 修：这里原来直接取 h[文件名] → undefined → 百分比恒 0，
     *  所以趋势图一直是一条 0% 的直线（截图里"0.0%"也是这么来的）。 */
    const 字节键 = (文件) => (文件 === 'USER.md' ? 'USER字节' : 'MEMORY字节');
    const 折线点 = (历史, 文件, 图表 = CHART) => {
      const n = 历史.length;
      const x = (i) => 图表.l + (n <= 1 ? 0 : (i / (n - 1)) * (图表.W - 图表.l - 图表.r));
      const y = (p) => 图表.t + (1 - p / 100) * (图表.H - 图表.t - 图表.b);
      return 历史.map((h, i) => [x(i), y(百分比(h[字节键(文件)], 文件))]);
    };
    const 点串 = (pts) => pts.map(([x, y]) => `${x},${y}`).join(' ');

    // ── 实时曲线：每 2 秒采样一次，滚动保留 3 分钟（像任务管理器的 CPU 曲线）──
    const LIVE = { W: 640, H: 132, l: 40, r: 12, t: 10, b: 20, 容量: 90, 间隔: 2000 };
    function 实时曲线() {
      const [样本, 设样本] = react.useState([]);
      const [暂停, 设暂停] = react.useState(false);
      const [错误, 设错误] = react.useState('');
      react.useEffect(() => {
        let 活 = true;
        const 拉 = async () => {
          try {
            const r = await fetch(`${API}/live`, { cache: 'no-store' });
            const j = await r.json();
            if (!活 || !j || j.ok !== true) return;
            const m = j.文件['MEMORY.md'], u = j.文件['USER.md'];
            const 点 = { t: Date.now(), mem: m.百分比, usr: u.百分比, memB: m.字节, usrB: u.字节 };
            设样本((cur) => [...cur, 点].slice(-LIVE.容量));
            设错误('');
          } catch (e) { 设错误(String((e && e.message) || e)); }
        };
        拉();
        if (暂停) return () => { 活 = false; };
        const 定时 = setInterval(拉, LIVE.间隔);
        return () => { 活 = false; clearInterval(定时); };
      }, [暂停]);
      const n = 样本.length;
      // 样本没满时铺满整幅（否则会挤在最右边像一根柱子）；满了以后按固定窗口从左往右滚
      const 满窗 = n >= LIVE.容量;
      const 跨度 = 满窗 ? LIVE.容量 - 1 : Math.max(1, n - 1);
      const x = (i) => LIVE.l + ((满窗 ? LIVE.容量 - 1 - (n - 1 - i) : i) / 跨度) * (LIVE.W - LIVE.l - LIVE.r);
      const y = (p) => LIVE.t + (1 - Math.max(0, Math.min(100, p)) / 100) * (LIVE.H - LIVE.t - LIVE.b);
      const mem点 = 样本.map((s, i) => [x(i), y(s.mem)]);
      const usr点 = 样本.map((s, i) => [x(i), y(s.usr)]);
      const 最后 = 样本[n - 1];
      const 峰 = 样本.reduce((m, s) => Math.max(m, s.mem, s.usr), 0);
      const 网格 = [0, 25, 50, 75, 85, 100];
      const 面积 = mem点.length
        ? ('M ' + mem点[0][0] + ' ' + (LIVE.H - LIVE.b) + ' ' + mem点.map(([px, py]) => 'L ' + px + ' ' + py).join(' ') + ' L ' + mem点[n - 1][0] + ' ' + (LIVE.H - LIVE.b) + ' Z')
        : '';
      return h('div', { className: 'dmd-live' }, [
        h('div', { key: 'h', className: 'dmd-live-head' }, [
          h('span', { key: 't', className: 'dmd-live-title' }, '实时用量'),
          h('span', { key: 's', className: 'dmd-muted' }, n ? ('每 2 秒采样 · 最近 ' + Math.round((n * LIVE.间隔) / 1000) + ' 秒') : '正在采样…'),
          h('div', { key: 'sp', className: 'dmd-spacer' }),
          最后 ? h('span', { key: 'k', className: 'dmd-live-kpi' }, [
            h('b', { key: 'm', className: 最后.mem >= 75 ? 'dmd-kpi-warn' : 'dmd-kpi-brand' }, 最后.mem.toFixed(1) + '%'),
            h('span', { key: 'ml', className: 'dmd-muted' }, ' MEMORY'),
            h('b', { key: 'u', className: 'dmd-kpi-warn' }, '  ' + 最后.usr.toFixed(1) + '%'),
            h('span', { key: 'ul', className: 'dmd-muted' }, ' USER'),
            h('span', { key: 'p', className: 'dmd-muted' }, ' · 峰值 ' + 峰.toFixed(1) + '%'),
            (() => {
              const 首 = 样本[0];
              const dm = 最后.memB - 首.memB, du = 最后.usrB - 首.usrB;
              if (!n || (dm === 0 && du === 0)) return h('span', { key: 'dl', className: 'dmd-muted' }, ' · 窗口内无变化');
              const 号 = (x) => (x > 0 ? '+' : '') + x + ' B';
              return h('span', { key: 'dl', className: 'dmd-live-kpi' }, [
                h('span', { key: 't', className: 'dmd-muted' }, ' · 变化 '),
                h('b', { key: 'm', className: dm > 0 ? 'dmd-kpi-warn' : 'dmd-kpi-brand' }, 'MEM ' + 号(dm)),
                h('b', { key: 'u', className: du > 0 ? 'dmd-kpi-warn' : 'dmd-kpi-brand' }, '  USER ' + 号(du)),
              ]);
            })(),
          ]) : null,
          h('button', { key: 'b', className: 'dmd-btn sm', onClick: () => 设暂停((p2) => !p2) }, 暂停 ? '继续' : '暂停'),
        ]),
        h('svg', { key: 'svg', className: 'dmd-live-svg', viewBox: '0 0 ' + LIVE.W + ' ' + LIVE.H, preserveAspectRatio: 'xMidYMid meet' }, [
          h('defs', { key: 'd' }, h('linearGradient', { id: 'dmdLiveFill', x1: 0, y1: 0, x2: 0, y2: 1 }, [
            h('stop', { key: 'a', offset: '0%', stopColor: '#2f80ed', stopOpacity: 0.28 }),
            h('stop', { key: 'b', offset: '100%', stopColor: '#2f80ed', stopOpacity: 0.02 }),
          ])),
          ...网格.map((p) => h('line', { key: 'g' + p, x1: LIVE.l, x2: LIVE.W - LIVE.r, y1: y(p), y2: y(p), stroke: 'var(--dsw-alias-border-l1)', strokeWidth: p === 85 ? 1 : 0.5, strokeDasharray: p === 85 ? '4 3' : undefined })),
          ...网格.map((p) => h('text', { key: 't' + p, x: LIVE.l - 6, y: y(p) + 3, textAnchor: 'end', fontSize: 9, fill: 'var(--dsw-alias-label-secondary)' }, p + '%')),
          h('text', { key: 'w', x: LIVE.W - LIVE.r, y: y(85) - 5, textAnchor: 'end', fontSize: 9, fill: 'var(--dsw-alias-state-warn-primary)' }, '85% 警戒线'),
          面积 ? h('path', { key: 'area', d: 面积, fill: 'url(#dmdLiveFill)', stroke: 'none' }) : null,
          面积 ? h('polyline', { key: 'mem', points: mem点.map(([a, b]) => a + ',' + b).join(' '), fill: 'none', stroke: '#2f80ed', strokeWidth: 2.2, strokeLinejoin: 'round', strokeLinecap: 'round' }) : null,
          usr点.length ? h('polyline', { key: 'usr', points: usr点.map(([a, b]) => a + ',' + b).join(' '), fill: 'none', stroke: '#e8a33d', strokeWidth: 1.8, strokeLinejoin: 'round', strokeDasharray: '5 3' }) : null,
          最后 ? h('circle', { key: 'dot', className: 'dmd-live-dot', cx: mem点[n - 1][0], cy: mem点[n - 1][1], r: 3.2, fill: '#2f80ed' }) : null,
          h('text', { key: 'x0', x: LIVE.l, y: LIVE.H - 4, fontSize: 9, fill: 'var(--dsw-alias-label-secondary)' }, n ? 时分(new Date(样本[0].t).toISOString()) : ''),
          h('text', { key: 'x1', x: LIVE.W - LIVE.r, y: LIVE.H - 4, textAnchor: 'end', fontSize: 9, fill: 'var(--dsw-alias-label-secondary)' }, 最后 ? 时分(new Date(最后.t).toISOString()) : '现在'),
        ]),
        错误 ? h('div', { key: 'e', className: 'dmd-muted' }, '采样失败：' + 错误) : null,
      ]);
    }

    /** 主趋势：两条线都换算成「各自上限的百分比」，可公平比较谁更接近上限 */
    function 趋势图({ 历史, 提示说 }) {
      const [悬停, 设悬停] = react.useState(null);
      if (!历史 || 历史.length < 2) return h('div', { className: 'dmd-muted', style: { padding: '10px 0' } }, '数据还不够：再体检几次就能画出趋势。');
      const n = 历史.length;
      const mem点 = 折线点(历史, 'MEMORY.md');
      const usr点 = 折线点(历史, 'USER.md');
      const x = (i) => CHART.l + (i / (n - 1)) * (CHART.W - CHART.l - CHART.r);
      const y = (p) => CHART.t + (1 - p / 100) * (CHART.H - CHART.t - CHART.b);
      const 网格 = [0, 25, 50, 75, 85, 100];
      const 取点 = (ev) => {
        const svg = ev.currentTarget;
        const r = svg.getBoundingClientRect();
        const px = ((ev.clientX - r.left) / r.width) * CHART.W;
        const i = Math.max(0, Math.min(n - 1, Math.round(((px - CHART.l) / (CHART.W - CHART.l - CHART.r)) * (n - 1))));
        设悬停(i);
      };
      const 当前 = 悬停 === null ? 历史[n - 1] : 历史[悬停];
      return h('div', { className: 'dmd-trend', style: { position: 'relative' } }, [
        h('svg', {
          key: 'svg', className: 'dmd-spark', viewBox: `0 0 ${CHART.W} ${CHART.H}`, preserveAspectRatio: 'xMidYMid meet',
          style: { height: 190 }, onMouseMove: 取点, onMouseLeave: () => 设悬停(null),
        }, [
          ...网格.map((p) => h('line', { key: 'g' + p, x1: CHART.l, x2: CHART.W - CHART.r, y1: y(p), y2: y(p), stroke: 'var(--dsw-alias-border-l1)', strokeWidth: p === 85 ? 1 : 0.5, strokeDasharray: p === 85 ? '4 3' : undefined })),
          ...网格.map((p) => h('text', { key: 't' + p, x: CHART.l - 6, y: y(p) + 3, textAnchor: 'end', fontSize: 9, fill: 'var(--dsw-alias-label-secondary)' }, p + '%')),
          h('text', { key: 'warn', x: CHART.W - CHART.r, y: y(85) - 5, textAnchor: 'end', fontSize: 9, fill: 'var(--dsw-alias-state-warn-primary)' }, '85% 警戒线'),
          h('polyline', { key: 'mem', points: 点串(mem点), fill: 'none', stroke: '#2f80ed', strokeWidth: 2.2, strokeLinejoin: 'round' }),
          h('polyline', { key: 'usr', points: 点串(usr点), fill: 'none', stroke: '#e8a33d', strokeWidth: 2, strokeLinejoin: 'round', strokeDasharray: '5 3' }),
          ...mem点.map(([cx, cy], i) => h('circle', { key: 'mc' + i, cx, cy, r: 悬停 === i ? 3.4 : 2, fill: '#2f80ed' })),
          ...usr点.map(([cx, cy], i) => h('circle', { key: 'uc' + i, cx, cy, r: 悬停 === i ? 3.4 : 2, fill: '#e8a33d' })),
          ...(悬停 === null ? [] : [h('line', { key: 'hv', x1: x(悬停), x2: x(悬停), y1: CHART.t, y2: CHART.H - CHART.b, stroke: 'var(--dsw-alias-label-secondary)', strokeWidth: 0.8, strokeDasharray: '2 3' })]),
          h('text', { key: 'x1', x: CHART.l, y: CHART.H - 5, fontSize: 9, fill: 'var(--dsw-alias-label-secondary)' }, 时分(历史[0].时间)),
          h('text', { key: 'x2', x: CHART.W - CHART.r, y: CHART.H - 5, textAnchor: 'end', fontSize: 9, fill: 'var(--dsw-alias-label-secondary)' }, 时分(历史[n - 1].时间)),
        ]),
        h('div', { key: 'tip', className: 'dmd-legend', style: { marginTop: 4 } }, [
          h('span', { key: 'a' }, h('i', { style: { background: '#2f80ed' } }), 'MEMORY.md'),
          h('span', { key: 'b' }, h('i', { style: { background: '#e8a33d' } }), 'USER.md'),
          h('span', { key: 'c' }, 悬停 === null ? '悬停看某一次体检' : 时分(当前.时间)),
          h('span', { key: 'mv', className: 'dmd-mono' }, (() => {
            const ms = 历史.map((h) => 百分比(h['MEMORY字节'], 'MEMORY.md'));
            const us = 历史.map((h) => 百分比(h['USER字节'], 'USER.md'));
            const mr = Math.max(...ms) - Math.min(...ms), ur = Math.max(...us) - Math.min(...us);
            return (mr < 0.5 && ur < 0.5) ? '近期基本持平（这段时间没有写入/删除）' : `MEMORY ${Math.min(...ms).toFixed(1)}~${Math.max(...ms).toFixed(1)}% · USER ${Math.min(...us).toFixed(1)}~${Math.max(...us).toFixed(1)}%`;
          })()),
        ]),
      ]);
    }

    /** 单文件状态行：当前占用 + 环比 + 区间。
     *  为什么不再画迷你折线：没有写入时它就是一条平线（用户原话「没什么动作，感觉没用」），
     *  而这里真正想知道的是「离上限还差多少、最近一次涨没涨」——条形 + 数字直接回答。 */
    function 文件状态行({ 历史, 文件 }) {
      if (!历史 || !历史.length) return h('div', { className: 'dmd-muted' }, '再体检一次');
      const 键 = 字节键(文件);
      const 最后 = 历史[历史.length - 1];
      const 最后字节 = 最后[键];
      const p = 百分比(最后字节, 文件);
      const tone = p >= 90 ? 'dmd-chip-err' : p >= 75 ? 'dmd-chip-warn' : 'dmd-chip-brand';
      const 全部 = 历史.map((h) => Number(h[键]) || 0);
      const 最小 = Math.min(...全部), 最大 = Math.max(...全部);
      const 上次 = 历史.length > 1 ? 历史[历史.length - 2][键] : null;
      const 差 = 上次 === null ? null : 最后字节 - 上次;
      const 号 = (x) => (x > 0 ? '+' : '') + x + ' B';
      return h('div', { style: { flex: 1, minWidth: 0 } }, [
        h('div', { key: 'h', className: 'dmd-row', style: { justifyContent: 'space-between', marginBottom: 6 } }, [
          h('span', { key: 'n', className: 'dmd-mono' }, 文件),
          h('span', { key: 'p', className: 'dmd-chip ' + tone }, p.toFixed(1) + '%'),
        ]),
        h('div', { key: 'bar', style: { position: 'relative', height: 8, borderRadius: 4, background: 'var(--dsw-alias-bg-layer-2)', overflow: 'hidden' } }, [
          h('div', { key: 'f', style: { width: p + '%', height: '100%', background: p >= 90 ? 'var(--dsw-alias-state-error-primary)' : p >= 75 ? 'var(--dsw-alias-state-warn-primary)' : '#2f80ed', opacity: 0.85 } }),
          h('div', { key: 'm', title: '85% 警戒线', style: { position: 'absolute', left: '85%', top: 0, bottom: 0, width: 1, background: 'var(--dsw-alias-state-warn-primary)', opacity: 0.6 } }),
        ]),
        h('div', { key: 'd', className: 'dmd-muted', style: { marginTop: 4, fontSize: 11 } },
          `${千分(最后字节)} / ${千分(上限[文件])}`
          + (差 === null ? '' : ' · 较上次 ' + (差 === 0 ? '无变化' : 号(差)))
          + ` · 区间 ${千分(最小)}~${千分(最大)}`),
      ]);
    }

    function 条目行({ e, 选中, onToggle, onOpen, 打开中, onIgnore }) {
      const key = e.文件 + '#' + e.序号;
      return h('div', { className: 'dmd-entry', 'data-sel': (选中 || 打开中) ? 'true' : 'false', onClick: () => onOpen(e) }, [
        h('input', { key: 'c', type: 'checkbox', checked: !!选中, onClick: (ev) => ev.stopPropagation(), onChange: (ev) => onToggle(key, ev.target.checked) }),
        h('div', { key: 'm', className: 'dmd-entry-main' }, [
          h('div', { key: 'top', className: 'dmd-entry-top' }, [
            h('span', { key: 'f', className: 'dmd-chip dmd-chip-brand' }, e.文件),
            h('span', { key: 'i', className: 'dmd-idx' }, '#' + e.序号),
            ...(e.标记 || []).map((m) => h(Chip, { key: 'm' + m, tone: 标记Tone(m) }, m)),
            e.已忽略 ? h(Chip, { key: 'ig' }, '已忽略') : null,
            h('span', { key: 'b', className: 'dmd-muted', style: { marginLeft: 'auto' } }, e.字节 + ' B'),
            (e.标记 || []).length && !e.已忽略 && onIgnore ? h('button', { key: 'igb', className: 'dmd-btn sm', onClick: (ev) => { ev.stopPropagation(); onIgnore(e); } }, '忽略') : null,
          ]),
          h('div', { key: 't', className: 'dmd-txt clamp' }, e.全文 || e.摘要),
        ]),
      ]);
    }

    function 面板() {
      const [数据, 设数据] = react.useState(null);
      const [工作项数据, 设工作项数据] = react.useState(null);
      const [新建开, 设新建开] = react.useState(false);
      const [新建标题, 设新建标题] = react.useState('');
      const [新建授权, 设新建授权] = react.useState('');
      const [新建范围, 设新建范围] = react.useState('');
      const [新建模式, 设新建模式] = react.useState('auto');
      const [结项目标, 设结项目标] = react.useState(null);
      const [结项教训, 设结项教训] = react.useState('');
      const [认领目标, 设认领目标] = react.useState(null);
      const [认领执行者, 设认领执行者] = react.useState('');
      const [归档数据, 设归档数据] = react.useState(null);
      const [审计数据, 设审计数据] = react.useState(null);
      const [审计预览, 设审计预览] = react.useState(null);
      const [撤销确认, 设撤销确认] = react.useState(null);
      const [文档数据, 设文档数据] = react.useState(null);
      const [文档详情, 设文档详情] = react.useState(null);
      const [配置, 设配置] = react.useState(null);
      const [载入, 设载入] = react.useState(true);
      const [忙碌, 设忙碌] = react.useState(false);
      const [错误, 设错误] = react.useState('');
      const [部分失败, 设部分失败] = react.useState([]);
      const [提示, 设提示] = react.useState(null);
      const [页, 设页] = react.useState('overview');
      const [筛选, 设筛选] = react.useState('all');
      const [搜索, 设搜索] = react.useState('');
      const [选中, 设选中] = react.useState({});
      const [详情, 设详情] = react.useState(null);
      const [导入路径, 设导入路径] = react.useState('');
      const [导入预览, 设导入预览] = react.useState(null);
      const [恢复确认, 设恢复确认] = react.useState(null);
      const [导出结果, 设导出结果] = react.useState('');
      const [报告路径, 设报告路径] = react.useState('');
      const [压缩报告, 设压缩报告] = react.useState(null);
      const [预案, 设预案] = react.useState(null);
      const [展开体积, 设展开体积] = react.useState({});

      const 说 = (文本, kind) => { 设提示({ 文本, kind: kind || 'ok' }); setTimeout(() => 设提示(null), 4200); };
      const 复制 = async (文本, 名) => {
        try { await navigator.clipboard.writeText(文本); 说((名 || '路径') + ' 已复制'); }
        catch { 说('复制失败，请手动选择文本', 'err'); }
      };

      async function 忽略条目条(e) {
        try {
          await api('/ignore', { method: 'POST', body: { 指纹: e.指纹 } });
          设详情(null);
          await 刷新(false);
          说('已忽略该条，不再提示（设置里可全部恢复）');
        } catch (err) { 说('忽略失败：' + (err && err.message ? err.message : err), 'err'); }
      }

      async function 刷新(静默) {
        if (!静默) 设载入(true);
        设错误('');
        try {
          // 每个分区单独取：某个接口失败只让那一块降级，不把整个面板打白。
          const 结果 = await Promise.allSettled([api('/audit'), api('/archive'), api('/config'), api('/docs'), api('/works'), api('/compress-report'), api('/ledger')]);
          const 取 = (i) => (结果[i].status === 'fulfilled' ? 结果[i].value : null);
          const 失败 = 结果.map((r, i) => (r.status === 'rejected' ? ['/audit', '/archive', '/config', '/docs', '/works', '/compress-report', '/ledger'][i] + '：' + (r.reason && r.reason.message || r.reason) : null)).filter(Boolean);
          if (!取(0)) { 设错误(失败[0] || '体检数据读取失败'); return; }
          设数据(取(0)); 设归档数据(取(1)); 设配置(取(2)); 设文档数据(取(3)); 设工作项数据(取(4)); 设压缩报告(取(5)); 设审计数据(取(6)); 设选中({});
          if (失败.length) 设部分失败(失败);
        } catch (e) { 设错误(String(e && e.message || e)); }
        finally { 设载入(false); }
      }
      react.useEffect(() => { 刷新(); }, []);

      async function 执行(fn, 成功文案) {
        设忙碌(true);
        try { const r = await fn(); await 刷新(true); 说(typeof 成功文案 === 'function' ? 成功文案(r) : 成功文案, 'ok'); return r; }
        catch (e) { 说('操作失败：' + String(e && e.message || e), 'err'); }
        finally { 设忙碌(false); }
      }

      function 勾选(key, on) { 设选中((prev) => { const n = { ...prev }; if (on) n[key] = true; else delete n[key]; return n; }); }
      function 全选(entries, on) {
        设选中((prev) => { const n = { ...prev }; for (const e of entries) { const k = e.文件 + '#' + e.序号; if (on) n[k] = true; else delete n[k]; } return n; });
      }

      const 体检 = 数据 && 数据.体检;
      const 诊断 = (数据 && 数据.诊断) || {};
      const 条目 = (体检 && 体检.条目) || [];
      const 选中的条目 = 条目.filter((e) => 选中[e.文件 + '#' + e.序号]);
      const 归档文件 = (归档数据 && 归档数据.文件) || [];
      const 文档文件 = (文档数据 && 文档数据.文件) || [];

      const 过滤 = 条目.filter((e) => {
        if (筛选 === 'MEMORY' && e.文件 !== 'MEMORY.md') return false;
        if (筛选 === 'USER' && e.文件 !== 'USER.md') return false;
        if (筛选 === 'archive' && !(e.标记 || []).some((m) => m.includes('可归档'))) return false;
        if (筛选 === 'dup' && !(e.标记 || []).some((m) => m.includes('重复'))) return false;
        if (搜索 && !(e.全文 || e.摘要 || '').toLowerCase().includes(搜索.toLowerCase())) return false;
        return true;
      });

      async function 归档选中() {
        const 组 = {};
        for (const e of 选中的条目) (组[e.文件] = 组[e.文件] || []).push(e.序号);
        const 结果 = [];
        for (const [文件, 序号们] of Object.entries(组)) {
          const r = await api('/slim', { method: 'POST', body: { 文件, 序号们, 确认: true } });
          if (!r.ok) throw new Error(r.错误 || '归档失败');
          结果.push(`${文件} 归档 ${r.归档条数} 条（省 ${r.省下字节} 字节）`);
        }
        return 结果.join('；');
      }

      if (载入 && !数据) {
        return h('div', { className: 'dmd-root' }, h('style', null, CSS), h('div', { className: 'dmd-scroll' }, h('div', { className: 'dmd-empty' }, '正在读取记忆…')));
      }
      if (错误) {
        return h('div', { className: 'dmd-root' }, h('style', null, CSS), h('div', { className: 'dmd-scroll' }, h('div', { className: 'dmd-card' }, h('div', { className: 'dmd-card-b' }, [
          h('div', { key: 'e', className: 'dmd-muted' }, '读取失败：' + 错误),
          h('div', { key: 'b', className: 'dmd-row', style: { marginTop: 10 } }, h('button', { className: 'dmd-btn', onClick: () => 刷新(false) }, '重试')),
        ]))));
      }

      const mem = 体检.文件['MEMORY.md'];
      const usr = 体检.文件['USER.md'];
      const 标记计数 = 体检.摘要.标记计数 || {};
      const 建议 = 体检.建议 || [];
      // 0.5.8 分级：只有 警告（真需要动作）才弹黄条；提示只做一行灰字
      const 警告 = 体检.警告 || [];
      const 建议项 = 体检.提示 || [];
      const 具体建议 = 体检.具体建议 || [];
      const 逐条建议 = (体检.分组 && 体检.分组.逐条) || 具体建议.filter((x) => x.类型 !== '膨胀');
      const 体积分组 = Object.entries((体检.分组 && 体检.分组.体积) || {});
      const 缺口 = 体检.缺口 || null;
      function 批量选中(条目们) {
        设选中((prev) => { const n = { ...prev }; for (const x of 条目们) n[x.文件 + '#' + x.序号] = true; return n; });
        设页('runtime');
        说(`已勾选 ${条目们.length} 条，确认后点「归档选中」`);
      }
      const 健康 = 警告.length === 0;
      const 其他记忆 = 诊断.其他记忆插件 || [];
      const 存储 = 诊断.存储 || { 运行时: {}, 归档: {}, 文档: {}, 记忆包: {} };
      const 注入 = !!(配置 && 配置.注入 !== undefined ? 配置.注入 : 诊断.注入);
      const 历史 = 诊断.历史 || [];
      const 记忆引擎版本 = (诊断.插件 && 诊断.插件.版本) || '—';

      const 头 = h('div', { className: 'dmd-head' }, [
        h('div', { key: 'l', className: 'dmd-logo' }, h(IcoBrain, { size: 19 })),
        h('div', { key: 't' }, [
          h('div', { key: 'a', className: 'dmd-title' }, ['深鲸记忆', h('span', { key: 'p', className: 'dmd-chip dmd-chip-brand' }, '记忆管家'), h('span', { key: 'v', className: 'dmd-chip' }, 'v' + 记忆引擎版本)]),
          h('div', { key: 'b', className: 'dmd-sub' }, '跨会话热记忆 · 用量体检 · 备份恢复 · 记忆包迁移'),
        ]),
        h('div', { key: 's', className: 'dmd-spacer' }),
        h('span', { key: 'st', className: 'dmd-chip' }, [h('span', { key: 'd', className: 'dmd-dot' }), 健康 ? ' 运行正常' : ' 待处理 ' + 警告.length + ' 条']),
        h('button', { key: 'r', className: 'dmd-btn', disabled: 载入 || 忙碌, onClick: () => 刷新(false) }, h(IcoRefresh), '重新体检'),
        h('button', { key: 'g', className: 'dmd-btn', onClick: () => 设页('settings') }, h(IcoGear), '设置'),
      ]);

      const 问题数 = 警告.length;
      // 2026-11-12：默认由我们注入；检测到别的记忆插件也在注入时，顶部明确告知并可一键切走
      const 冲突插件 = ((诊断 && 诊断.其他记忆插件) || []).filter((x) => x && x.启用);
      const 冲突条 = (注入 && 冲突插件.length) ? h('div', { key: 'conf', className: 'dmd-banner' }, [
        h('span', { key: 'i', className: 'ic' }, h(IcoAlert)),
        h('div', { key: 't', className: 'dmd-banner-t' },
          `检测到 ${冲突插件.map((x) => x.包).join('、')} 也在做每轮注入：两份记忆会重复占用上下文。当前由深鲸记忆接管。`),
        h('div', { key: 'a', className: 'dmd-banner-a' }, h('button', {
          key: 'x', className: 'dmd-btn sm',
          onClick: () => 执行(async () => {
            const r = await api('/config', { method: 'POST', body: { inject: false } });
            设配置(r);
            return r;
          }, () => '已切回对方（只关掉深鲸的注入，不动对方插件）'),
        }, '切回对方')),
      ]) : null;
      const 提示条 = 问题数 ? h('div', { key: 'b', className: 'dmd-banner' }, [
        h('span', { key: 'i', className: 'ic' }, h(IcoAlert)),
        h('div', { key: 't', className: 'dmd-banner-t' }, 警告[0]),
        h('div', { key: 'a', className: 'dmd-banner-a' }, h('button', { key: 'x', className: 'dmd-btn sm', onClick: () => { 设页('runtime'); 设筛选('archive'); } }, '去处理')),
      ]) : null;
      const 建议条 = 建议项.length ? h('div', { key: 'tip', className: 'dmd-muted', style: { display: 'flex', alignItems: 'center', gap: 8, padding: '0 2px', fontSize: 12, flexWrap: 'wrap' } }, [
        h('span', { key: 't' }, `体检建议 ${建议项.length} 条：${建议项.slice(0, 2).join('；')}${建议项.length > 2 ? ' …' : ''}`),
        h('button', { key: 'b', className: 'dmd-btn sm', onClick: () => { 设页('runtime'); 设筛选('archive'); } }, '去处理'),
      ]) : null;

      // 可执行建议：上面的状态句说「归档几条就够」，下面是分组卡片（体积类默认收成一张卡）
      const 动作页 = (逐条建议.length || 体积分组.length) ? h(Section, {
        key: 's0', 标题: '可以做的事', 说明: '先看上面那句结论；需要时点「选中」去「运行时记忆」确认归档（归档先备份，可恢复）',
        extra: h('button', { key: 'p', className: 'dmd-btn sm', disabled: 忙碌, onClick: () => 执行(async () => { const r = await api('/cleanup-plan', { method: 'POST' }); 设预案(r); return r; }, (r) => r.条目数 ? `已生成 ${r.条目数} 条待审预案：${r.路径}` : '没有需要清理的条目') }, '生成清理预案'),
      }, [
        h('div', { key: 'card', className: 'dmd-card' }, h('div', { key: 'b', className: 'dmd-card-b' }, [
          ...逐条建议.slice(0, 12).map((x, i) => h('div', { key: 'a' + i, className: 'dmd-issue', style: { alignItems: 'flex-start' } }, [
            h('span', { key: 'i', className: 'ic' }, h(IcoAlert)),
            h('div', { key: 't', style: { flex: 1, minWidth: 0 } }, [
              h('div', { key: 'm', style: { fontSize: 12 } }, x.文本),
              h('div', { key: 'w', className: 'dmd-muted', style: { marginTop: 2 } }, '为什么：' + (x.理由 || '见条目标记')),
            ]),
            x.动作 === '归档'
              ? h('button', { key: 'a', className: 'dmd-btn sm', onClick: () => { 勾选(x.文件 + '#' + x.序号, true); 设页('runtime'); 说(`已勾选 ${x.文件} #${x.序号}，确认后点「归档选中」`); } }, '选中这条')
              : h('button', { key: 'v', className: 'dmd-btn sm', onClick: () => { 设页('runtime'); 设详情(条目.find((e) => e.文件 === x.文件 && e.序号 === x.序号) || null); } }, '去核对'),
          ])),
          逐条建议.length > 12 ? h('div', { key: 'more', className: 'dmd-muted', style: { marginTop: 8 } }, `还有 ${逐条建议.length - 12} 条同类建议，可在「运行时记忆」里按标记处理`) : null,
          ...体积分组.map(([文件, g]) => {
            const 开 = !!展开体积[文件];
            const 推荐 = g.推荐 || [];
            return h('div', { key: 'vol' + 文件, style: { marginTop: 12, paddingTop: 12, borderTop: '1px dashed var(--dsw-alias-border-l1)' } }, [
              h('div', { key: 'h', className: 'dmd-row', style: { alignItems: 'baseline', justifyContent: 'space-between' } }, [
                h('div', { key: 't', style: { fontSize: 13 } }, g.达标
                  ? `${文件}：${g.条目.length} 条偏大 · 当前 ${g.当前百分比}% 已达标`
                  : `${文件}：${g.条目.length} 条偏大 · 归档前 ${g.K} 条即可达标（腾出 ${g.合计字节} 字节）`),
                h(Chip, { key: 'c', tone: g.达标 ? '' : 'brand' }, g.达标 ? '已达标' : `还差 ${g.K} 条`),
              ]),
              h('div', { key: 'd', className: 'dmd-muted', style: { marginTop: 2 } }, '仅按体积排序，不代表内容该删；需要时再多归档几条。'),
              h('div', { key: 'r', className: 'dmd-row', style: { marginTop: 8 } }, [
                h('button', { key: 'sel', className: 'dmd-btn dmd-btn-primary sm', disabled: 忙碌 || !推荐.length, onClick: () => 批量选中(推荐) }, 推荐.length ? `选中这 ${推荐.length} 条` : '已达标，无需选中'),
                h('button', { key: 'exp', className: 'dmd-btn sm', onClick: () => 设展开体积((prev) => ({ ...prev, [文件]: !prev[文件] })) }, 开 ? '收起' : '展开全部'),
              ]),
              开 ? h('div', { key: 'list', style: { marginTop: 10 } }, (g.条目 || []).map((x, i) => h('div', { key: 'e' + i, className: 'dmd-issue', style: { alignItems: 'flex-start' } }, [
                h('span', { key: 'i', className: 'ic' }, h(IcoAlert)),
                h('div', { key: 't', style: { flex: 1, minWidth: 0 } }, [
                  h('div', { key: 'm', style: { fontSize: 12 } }, `#${x.序号}（${x.摘要30 || x.摘要}）· ${x.可腾出字节} 字节`),
                  h('div', { key: 'w', className: 'dmd-muted', style: { marginTop: 2 } }, '为什么：' + x.理由),
                ]),
                h('button', { key: 'a', className: 'dmd-btn sm', onClick: () => { 勾选(x.文件 + '#' + x.序号, true); 说(`已勾选 ${x.文件} #${x.序号}`); } }, '选中这条'),
              ]))) : null,
            ]);
          }),
          预案 ? h('div', { key: 'plan', style: { marginTop: 12 } }, [
            h('div', { key: 'p', className: 'dmd-mono', style: { fontSize: 11 } }, '预案：' + (预案.路径 || '')),
            h('div', { key: 'h', className: 'dmd-muted' }, '这是待审文件，不会自动删除任何东西；按里面的序号到「运行时记忆」勾选归档即可。'),
          ]) : null,
        ])),
      ]) : null;

      const 状态行 = 缺口 ? h('div', { key: 'gap', style: { display: 'flex', gap: 8, alignItems: 'center', padding: '10px 12px', borderRadius: 8, background: 'var(--dsw-alias-bg-l2, rgba(127,127,127,.08))', fontSize: 13, lineHeight: 1.5 } }, [
        h('span', { key: 'd', className: 'dmd-dot' + (缺口.未达标 && 缺口.未达标.length ? '' : ' dmd-dot-off') }),
        h('div', { key: 't', style: { flex: 1 } }, 缺口.一句话),
      ]) : null;

      // ── 概览 ────────────────────────────────────────────────────
      const 概览页 = h('div', { key: 'ov', style: { display: 'flex', flexDirection: 'column', gap: 16 } }, [
        冲突条,
        提示条,
        状态行 || 建议条,
        动作页,
        h(Section, { key: 's1', 标题: '系统状态', 说明: '记忆引擎与各层存储的运行状态', extra: h(Chip, { key: 'c', tone: 健康 ? '' : 'warn' }, 健康 ? '状态正常' : '需要处理') }, [
          h('div', { key: 'cards', className: 'dmd-grid' }, [
            h(Stat, { key: 'a', 标题: h('span', { className: 'dmd-stat-k' }, [h('span', { key: 'd', className: 'dmd-dot' }), ' 记忆引擎']), 值: '运行正常', 说明: `dsh-memory-doctor ${记忆引擎版本} · ${注入 ? '已接管注入' : '未注入（只做体检）'}` }),
            h(Stat, { key: 'b', 标题: '运行时记忆', 值: 体检.摘要.总条目, 备注: '项', 说明: `${千分(mem.大小)} 已用 · MEMORY ${mem.条目数} / USER ${usr.条目数}`, 百分比: Math.max(mem.百分比, usr.百分比) }),
            h(Stat, { key: 'c', 标题: '归档与备份', 值: 存储.归档 ? 存储.归档.文件数 : 归档文件.length, 备注: '份', 说明: `${千分(存储.归档 ? 存储.归档.字节 : 0)} · 可随时恢复` }),
            h(Stat, { key: 'd', 标题: '记忆包', 值: 存储.记忆包 ? 存储.记忆包.数量 : 0, 备注: '份', 说明: 存储.记忆包 && 存储.记忆包.最近 ? '最近：' + 存储.记忆包.最近 : '换机 / 团队共享 / 留档' }),
          ]),
          h('div', { key: 'store', className: 'dmd-card' }, [
            h('div', { key: 'h', className: 'dmd-card-h' }, [
              h('span', { key: 'i' }, h(IcoDb)),
              h('div', { key: 't', className: 'dmd-card-t' }, '存储域'),
              h('div', { key: 's', className: 'dmd-spacer' }),
              h('span', { key: 'v', className: 'dmd-muted' }, `当前读写根：${千分((存储.运行时 ? 存储.运行时.字节 : 0) + (存储.归档 ? 存储.归档.字节 : 0))}`),
              h(Chip, { key: 'c' }, '全局'),
            ]),
            h('div', { key: 'b', className: 'dmd-card-b' }, [
              h('div', { key: 'root', className: 'dmd-row', style: { marginBottom: 12, justifyContent: 'space-between' } }, [
                h('span', { key: 'k', className: 'dmd-mono' }, 存储.根 || ''),
                h('button', { key: 'c', className: 'dmd-btn sm', onClick: () => 复制(存储.根 || '', '记忆根路径') }, h(IcoCopy, { size: 13 }), '复制'),
              ]),
              h('div', { key: 'g', className: 'dmd-grid3' }, [
                h('div', { key: 'rt', className: 'dmd-stat' }, [
                  h('div', { key: 'k', className: 'dmd-stat-k' }, [h('span', { key: 'd', className: 'dmd-dot' }), ' 运行时记忆']),
                  h('div', { key: 'v', className: 'dmd-stat-v' }, 体检.摘要.总条目, h('small', null, '项')),
                  h('div', { key: 'd', className: 'dmd-stat-d' }, `${千分(存储.运行时 ? 存储.运行时.字节 : 0)} · ${存储.运行时 ? 存储.运行时.文件数 : 0} 个文件`),
                  h('div', { key: 'p', className: 'dmd-mono' }, 存储.运行时 ? 存储.运行时.路径 : ''),
                ]),
                h('div', { key: 'ar', className: 'dmd-stat' }, [
                  h('div', { key: 'k', className: 'dmd-stat-k' }, [h('span', { key: 'd', className: 'dmd-dot' }), ' 归档与备份']),
                  h('div', { key: 'v', className: 'dmd-stat-v' }, 存储.归档 ? 存储.归档.文件数 : 0, h('small', null, '份')),
                  h('div', { key: 'd', className: 'dmd-stat-d' }, `${千分(存储.归档 ? 存储.归档.字节 : 0)} · 先备份可回滚`),
                  h('div', { key: 'p', className: 'dmd-mono' }, 存储.归档 ? 存储.归档.路径 : ''),
                ]),
                h('div', { key: 'dc', className: 'dmd-stat' }, [
                  h('div', { key: 'k', className: 'dmd-stat-k' }, [h('span', { key: 'd', className: 'dmd-dot' + (存储.文档 && 存储.文档.存在 ? '' : ' dmd-dot-off') }), ' 项目档案 / 文档']),
                  h('div', { key: 'v', className: 'dmd-stat-v' }, 存储.文档 ? 存储.文档.文件数 : 0, h('small', null, '个文件')),
                  h('div', { key: 'd', className: 'dmd-stat-d' }, 存储.文档 && 存储.文档.存在 ? `${千分(存储.文档.字节)} · 与记忆分开存放` : '未创建（不使用文档库时可忽略）'),
                  h('div', { key: 'p', className: 'dmd-mono' }, 存储.文档 ? 存储.文档.路径 : ''),
                ]),
                h('div', { key: 'l2', className: 'dmd-stat' }, [
                  h('div', { key: 'k', className: 'dmd-stat-k' }, [h('span', { key: 'd', className: 'dmd-dot' + ((体检.按需 && 体检.按需.条数) ? '' : ' dmd-dot-off') }), ' 按需记忆（不注入）']),
                  h('div', { key: 'v', className: 'dmd-stat-v' }, (体检.按需 && 体检.按需.条数) || 0, h('small', null, '条')),
                  h('div', { key: 'd', className: 'dmd-stat-d' }, 体检.按需 && 体检.按需.条数
                    ? `${千分(体检.按需.字节)} · 常驻层 ${体检.常驻.百分比}% / 目标线 ${千分(体检.常驻.预算)}`
                    : '还没有下沉的条目；长条可用 memory action=sink 挪到这里'),
                  h('div', { key: 'p2', className: 'dmd-mono' }, 体检.按需 ? 体检.按需.路径 : ''),
                  ...((体检.按需 && 体检.按需.最近 && 体检.按需.最近.length)
                    ? [h('div', { key: 'r', className: 'dmd-stat-d', style: { marginTop: 6 } }, '最近：' + 体检.按需.最近.map((x) => x.摘要.slice(0, 18)).join(' · '))]
                    : []),
                ]),
              ]),
            ]),
          ]),
        ]),
        h(Section, { key: 's2', 标题: '记忆来源', 说明: '谁在提供记忆、是否重复注入' }, [
          h('div', { key: 'card', className: 'dmd-card' }, h('div', { key: 'b', className: 'dmd-card-b' }, [
            h('div', { key: 'self', className: 'dmd-src' }, [
              h('span', { key: 'dot', className: 'dmd-dot' }),
              h('div', { key: 'm', style: { flex: 1, minWidth: 180 } }, [
                h('div', { key: 'n', className: 'nm' }, '深鲸记忆'),
                h('div', { key: 'd', className: 'desc' }, `热记忆注入 ${注入 ? '已开启' : '已关闭'} · 体检 / 归档 / 记忆包`),
              ]),
              h(Chip, { key: 'c', tone: 注入 ? 'brand' : '' }, 注入 ? '接管注入' : '只做体检'),
            ]),
            ...其他记忆记忆源(其他记忆).map((x, i) => h('div', { key: 'other' + i, className: 'dmd-src' }, [
              h('span', { key: 'dot', className: 'dmd-dot' + (x.启用 ? '' : ' dmd-dot-off') }),
              h('div', { key: 'm', style: { flex: 1, minWidth: 180 } }, [
                h('div', { key: 'n', className: 'nm' }, '其他记忆插件'),
                h('div', { key: 'd', className: 'desc' }, x.启用 ? '运行中 · 只读观察，不重复注入' : '已停用 · 不影响当前注入'),
              ]),
              h(Chip, { key: 'c' }, x.启用 ? '运行中' : '已停用'),
            ])),
            !其他记忆.length ? h('div', { key: 'none', className: 'dmd-muted', style: { marginTop: 10 } }, '没有检测到其他记忆插件；当前由深鲸记忆接管。') : null,
          ])),
        ]),
        h(Section, { key: 's3', 标题: '与上次体检对比', 说明: '新增 / 移除的记忆条目' }, [
          h('div', { key: 'card', className: 'dmd-card' }, h('div', { key: 'b', className: 'dmd-card-b' }, (数据.对比 && 数据.对比.可用)
            ? h('div', null, [
              h('div', { key: 'r', className: 'dmd-row', style: { marginBottom: 8 } }, [
                h(Chip, { key: 'a', tone: 'brand' }, '新增 ' + (数据.对比.新增 || []).length),
                h(Chip, { key: 'd', tone: (数据.对比.移除 || []).length ? 'warn' : '' }, '移除 ' + (数据.对比.移除 || []).length),
                h('span', { key: 't', className: 'dmd-muted' }, '对比基线：' + 时分(数据.对比.上次时间)),
              ]),
              ...(数据.对比.新增 || []).slice(0, 5).map((x, i) => h('div', { key: 'a' + i, className: 'dmd-issue' }, [h('span', { key: 'i', className: 'ic' }, h(IcoCheck)), h('span', { key: 't' }, '新增 · ' + x.文件 + '：' + x.摘要)])),
              ...(数据.对比.移除 || []).slice(0, 5).map((x, i) => h('div', { key: 'd' + i, className: 'dmd-issue' }, [h('span', { key: 'i', className: 'ic' }, h(IcoAlert)), h('span', { key: 't' }, '移除 · ' + x.文件 + '：' + x.摘要)])),
              !(数据.对比.新增 || []).length && !(数据.对比.移除 || []).length ? h('div', { key: 'n', className: 'dmd-muted' }, '与上次相比没有变化') : null,
            ])
            : h('div', { key: 'e', className: 'dmd-muted' }, '再体检一次就能和上一次对比（历史快照自动保存）。'))),
        ]),
        h(Section, { key: 's4', 标题: '用量与最近写入' , 说明: '实时采样、体检快照与最近记忆条目' }, [
          h('div', { key: 'two', className: 'dmd-grid', style: { gridTemplateColumns: 'minmax(0,1.1fr) minmax(0,1fr)' } }, [
            h('div', { key: 'trend', className: 'dmd-card' }, [
              h('div', { key: 'h', className: 'dmd-card-h' }, [h('span', { key: 'i' }, h(IcoChart)), h('div', { key: 't', className: 'dmd-card-t' }, '用量'), h('div', { key: 's', className: 'dmd-spacer' }), h(Chip, { key: 'c' }, `实时 / ${历史.length} 次体检`)]),
              h('div', { key: 'b', className: 'dmd-card-b' }, [
                h(实时曲线, { key: 'live' }),
                h('div', { key: '分隔', style: { margin: '14px 0 10px', borderTop: '1px dashed var(--dsw-alias-border-l1)' } }),
                h('div', { key: 'hist-h', className: 'dmd-sub-h' }, [
                  h('span', { key: 't' }, '历次体检快照 · 每次体检记一个点'),
                  h('span', { key: 's', className: 'dmd-muted' }, `（最近 ${历史.length} 次，悬停看某一次）`),
                ]),
                h(趋势图, { key: 'main', 历史 }),
                h('div', { key: 'mini', style: { display: 'flex', gap: 16, marginTop: 12, flexWrap: 'wrap' } }, [
                  h(文件状态行, { key: 'm', 历史, 文件: 'MEMORY.md' }),
                  h(文件状态行, { key: 'u', 历史, 文件: 'USER.md' }),
                ]),
              ]),
            ]),
            h('div', { key: 'recent', className: 'dmd-card' }, [
              h('div', { key: 'h', className: 'dmd-card-h' }, [
                h('div', { key: 't', className: 'dmd-card-t' }, '最近写入'),
                h('div', { key: 's', className: 'dmd-spacer' }),
                h('button', { key: 'b', className: 'dmd-btn sm', onClick: () => 设页('runtime') }, '全部条目'),
              ]),
              h('div', { key: 'b', className: 'dmd-card-b' }, 条目.slice(-4).reverse().map((e) => h('div', { key: e.文件 + e.序号, className: 'dmd-entry', onClick: () => { 设页('runtime'); 设详情(e); } }, [
                h('div', { key: 'm', className: 'dmd-entry-main' }, [
                  h('div', { key: 'top', className: 'dmd-entry-top' }, [h('span', { key: 'f', className: 'dmd-chip dmd-chip-brand' }, e.文件), h('span', { key: 'i', className: 'dmd-idx' }, '#' + e.序号)]),
                  h('div', { key: 't', className: 'dmd-txt clamp' }, e.全文 || e.摘要),
                ]),
              ]))),
            ]),
          ]),
        ]),
      ]);

      // ── 运行时记忆 ──────────────────────────────────────────────
      const 运行时页 = h('div', { key: 'rt' }, [
        h('div', { key: 'tb', className: 'dmd-toolbar', style: { marginBottom: 12 } }, [
          h('label', { key: 's', className: 'dmd-search' }, [h(IcoSearch, { key: 'i' }), h('input', { key: 'in', value: 搜索, placeholder: '按内容筛选…', onChange: (ev) => 设搜索(ev.target.value) })]),
          h('div', { key: 'seg', className: 'dmd-seg' }, [
            ['all', '全部 ' + 条目.length], ['MEMORY', '工作记忆 ' + mem.条目数], ['USER', '用户画像 ' + usr.条目数], ['archive', '可归档 ' + (标记计数['可归档(临时/进度类)'] || 0)], ['dup', '重复 ' + ((标记计数['重复'] || 0) + (标记计数['近重复'] || 0))],
          ].map(([k, t]) => h('button', { key: k, 'data-on': 筛选 === k ? 'true' : 'false', onClick: () => 设筛选(k) }, t))),
        ]),
        h('div', { key: 'body', className: 'dmd-runtime' }, [
          h('div', { key: 'list', className: 'dmd-runtime-list' }, [
            ...['MEMORY.md', 'USER.md'].map((文件) => {
              const 组 = 过滤.filter((e) => e.文件 === 文件);
              if (!组.length) return null;
              const 档 = 体检.文件[文件];
              return h('div', { key: 文件, className: 'dmd-card', style: { marginBottom: 14 } }, [
                h('div', { key: 'h', className: 'dmd-card-h' }, [
                  h('div', { key: 't', className: 'dmd-card-t' }, 文件 === 'MEMORY.md' ? '工作记忆' : '用户画像'),
                  h('span', { key: 'f', className: 'dmd-mono' }, 文件),
                  h('div', { key: 's', className: 'dmd-spacer' }),
                  h('span', { key: 'n', className: 'dmd-muted' }, `${组.length} 条 · ${千分(档.大小)}/${千分(档.上限)}`),
                  h('button', { key: 'a', className: 'dmd-btn sm', onClick: () => 全选(组, true) }, '全选'),
                  h('button', { key: 'c', className: 'dmd-btn sm', onClick: () => 全选(组, false) }, '清除'),
                ]),
                h('div', { key: 'bar', style: { padding: '10px 16px 0' } }, h(Bar, { 百分比: 档.百分比 })),
                h('div', { key: 'b', className: 'dmd-card-b' }, 组.map((e) => h(条目行, { key: e.文件 + e.序号, e, 选中: !!选中[e.文件 + '#' + e.序号], onToggle: 勾选, onOpen: (x) => 设详情(x), onIgnore: 忽略条目条, 打开中: 详情 && 详情.文件 === e.文件 && 详情.序号 === e.序号 }))),
              ]);
            }),
            !过滤.length ? h('div', { key: 'empty', className: 'dmd-empty' }, [h(IcoArchive, { key: 'i', size: 22 }), h('div', { key: 't' }, 搜索 ? '没有匹配的条目' : '这个筛选下没有条目')]) : null,
          ]),
          详情 ? h('div', { key: 'side', className: 'dmd-runtime-side' }, h('div', { className: 'dmd-detail' }, [
            h('div', { key: 'h', className: 'dmd-detail-h' }, [
              h('span', { key: 'f', className: 'dmd-chip dmd-chip-brand' }, 详情.文件),
              h('span', { key: 'i', className: 'dmd-idx' }, '#' + 详情.序号),
              ...(详情.标记 || []).map((m) => h(Chip, { key: m, tone: 标记Tone(m) }, m)),
              h('div', { key: 's', className: 'dmd-spacer' }),
              h('button', { key: 'x', className: 'dmd-btn sm', onClick: () => 设详情(null) }, '关闭'),
            ]),
            h('div', { key: 'b', className: 'dmd-detail-b' }, 详情.全文 || 详情.摘要),
            h('div', { key: 'f', className: 'dmd-detail-f' }, [
              h('span', { key: 'c', className: 'dmd-muted' }, 详情.字节 + ' 字节'),
              h('div', { key: 's', className: 'dmd-spacer' }),
              h('button', { key: 'cp', className: 'dmd-btn sm', onClick: () => 复制(详情.全文 || 详情.摘要, '条目') }, h(IcoCopy, { size: 13 }), '复制'),
              h('button', { key: 'ar', className: 'dmd-btn sm dmd-btn-danger', disabled: 忙碌, onClick: () => 执行(async () => {
                const r = await api('/slim', { method: 'POST', body: { 文件: 详情.文件, 序号们: [详情.序号], 确认: true } });
                if (!r.ok) throw new Error(r.错误 || '归档失败');
                设详情(null); return r;
              }, (r) => `已归档 1 条（省 ${r.省下字节} 字节）`) }, '归档这条'),
            ]),
          ])) : null,
        ]),
        h('div', { key: 'bar', className: 'dmd-selbar' }, [
          h('div', { key: 'n', className: 'dmd-muted' }, 选中的条目.length ? `已选 ${选中的条目.length} 条` : '勾选后可批量归档（先备份，可恢复）'),
          h('div', { key: 's', className: 'dmd-spacer' }),
          h('button', { key: 'c', className: 'dmd-btn sm', disabled: !选中的条目.length, onClick: () => 设选中({}) }, '清除选择'),
          h('button', { key: 'a', className: 'dmd-btn dmd-btn-primary sm', disabled: 忙碌 || !选中的条目.length, onClick: () => 执行(归档选中, (s) => '已归档：' + s) }, '归档选中'),
        ]),
      ]);

      // ── 文档（只读，来自记忆库 documents/）──────────────────────
      const 文档详情内容 = 文档详情 && (文档详情.内容 || '');
      const 文档页 = h('div', { key: 'docs', style: { display: 'flex', flexDirection: 'column', gap: 14 } }, [
        h('div', { key: 'list', className: 'dmd-card' }, [
          h('div', { key: 'h', className: 'dmd-card-h' }, [
            h('span', null, h(IcoDoc)),
            h('div', { key: 't', className: 'dmd-card-t' }, '项目文档'),
            h('div', { key: 's', className: 'dmd-spacer' }),
            h(Chip, { key: 'c' }, '只读 · 来自记忆库'),
            h(Chip, { key: 'n' }, 文档文件.length + ' 篇'),
          ]),
          h('div', { key: 'b', className: 'dmd-card-b' }, 文档文件.length
            ? 文档文件.map((f) => h('div', { key: f.路径, className: 'dmd-file-row', style: { cursor: 'pointer', borderColor: 文档详情 && 文档详情.路径 === f.路径 ? 'var(--dsw-alias-brand-primary)' : undefined }, onClick: () => 执行(async () => { const r = await api('/doc?path=' + encodeURIComponent(f.路径)); if (!r.ok) throw new Error(r.错误 || '读取失败'); 设文档详情(r); return r; }, '已读取 ' + f.路径) }, [
              h('div', { key: 'n', className: 'dmd-file-name' }, f.路径),
              h('div', { key: 'm', className: 'dmd-muted' }, 千分(f.字节) + ' · ' + 时分(f.修改时间)),
            ]))
            : h('div', { key: 'e', className: 'dmd-empty' }, [h(IcoDoc, { key: 'i', size: 22 }), h('div', { key: 't' }, (文档数据 && 文档数据.存在) ? '文档目录是空的' : '没有文档目录（装过或用过项目文档库后才会出现）'), h('div', { key: 'p', className: 'dmd-mono' }, (文档数据 && 文档数据.根) || '')])),
        ]),
        文档详情 ? h('div', { key: 'doc', className: 'dmd-card' }, [
          h('div', { key: 'h', className: 'dmd-card-h' }, [
            h('div', { key: 't', className: 'dmd-card-t' }, 文档详情.路径),
            h('div', { key: 's', className: 'dmd-spacer' }),
            h(Chip, { key: 'c' }, 千分(文档详情.字节)),
            h('button', { key: 'x', className: 'dmd-btn sm', onClick: () => 设文档详情(null) }, '关闭'),
          ]),
          h('div', { key: 'b', className: 'dmd-card-b' }, h('div', { className: 'dmd-txt' }, 文档详情内容)),
        ]) : null,
      ]);

      // ── 记忆包 ──────────────────────────────────────────────────
      const 记忆包页 = h('div', { key: 'pk', style: { display: 'flex', flexDirection: 'column', gap: 14 } }, [
        h('div', { key: 'c1', className: 'dmd-grid', style: { gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)' } }, [
          h('div', { key: 'ex', className: 'dmd-card' }, [
            h('div', { key: 'h', className: 'dmd-card-h' }, [h('span', null, h(IcoPackage)), h('div', { key: 't', className: 'dmd-card-t' }, '导出记忆包'), h('div', { key: 's', className: 'dmd-spacer' }), h(Chip, { key: 'c' }, '换机 / 共享 / 留档')]),
            h('div', { key: 'b', className: 'dmd-card-b' }, [
              h('div', { key: 'd', className: 'dmd-muted' }, '把 MEMORY.md、USER.md、memories.json、archived（压缩谱系与原文）、配置与文档打成一个文件夹，并生成带每文件 sha256 的 MANIFEST.json。'),
              h('div', { key: 'r', className: 'dmd-row', style: { marginTop: 12 } }, h('button', { key: 'b', className: 'dmd-btn dmd-btn-primary', disabled: 忙碌, onClick: () => 执行(async () => { const r = await api('/pack', { method: 'POST' }); 设导出结果(r.目录 || ''); return r; }, (r) => `已导出 ${r.统计.文件数} 个文件（${r.统计.总字节} 字节）`) }, h(IcoExport), '导出记忆包')),
              导出结果 ? h('div', { key: 'p', className: 'dmd-mono', style: { marginTop: 10 } }, 导出结果) : null,
            ]),
          ]),
          h('div', { key: 'im', className: 'dmd-card' }, [
            h('div', { key: 'h', className: 'dmd-card-h' }, [h('div', { key: 't', className: 'dmd-card-t' }, '导入记忆包')]),
            h('div', { key: 'b', className: 'dmd-card-b' }, [
              h('div', { key: 'd', className: 'dmd-muted' }, '先校验并预览会导入什么；校验通过、你确认后才写入，写入前自动备份现有记忆。'),
              h('div', { key: 'r', className: 'dmd-row', style: { marginTop: 12 } }, [
                h('input', { key: 'i', className: 'dmd-input', placeholder: '/Users/你/.mnemon/记忆包-…（粘贴绝对路径）', value: 导入路径, onChange: (ev) => { 设导入路径(ev.target.value); 设导入预览(null); } }),
                h('button', { key: 'v', className: 'dmd-btn', disabled: 忙碌 || !导入路径, onClick: () => 执行(async () => { const r = await api('/import', { method: 'POST', body: { 目录: 导入路径, 确认: false } }); 设导入预览(r); return r; }, () => '已校验，先看下面的预览') }, '校验并预览'),
              ]),
              导入预览 ? h('div', { key: 'pv', style: { marginTop: 10, fontSize: 12 } }, [
                h('div', { key: 's', className: 'dmd-muted' }, 导入预览.校验 && 导入预览.校验.可导入 ? `校验通过：${(导入预览.校验.校验 || []).filter((x) => x.ok).length} 个文件一致` : '校验未通过：不会写入，请核对文件'),
                ...((导入预览.校验 && 导入预览.校验.不一致) || []).slice(0, 6).map((x) => h('div', { key: 'bad' + x.路径, className: 'dmd-muted' }, `✗ ${x.路径}：${x.说明}`)),
                ...((导入预览.校验 && 导入预览.校验.缺失) || []).slice(0, 6).map((x) => h('div', { key: 'miss' + x, className: 'dmd-muted' }, `✗ 缺文件：${x}`)),
                ...((导入预览.校验 && 导入预览.校验.未列出) || []).slice(0, 8).map((x) => h('div', { key: 'extra' + x, className: 'dmd-muted' }, `· 未列入清单、会跳过：${x}`)),
                (导入预览.校验 && 导入预览.校验.未列出 && 导入预览.校验.未列出.length > 8) ? h('div', { key: 'more', className: 'dmd-muted' }, `…另有 ${导入预览.校验.未列出.length - 8} 个未列入清单的文件（全部跳过）`) : null,
                ...Object.entries((导入预览.预览 && 导入预览.预览.合并) || {}).map(([k, v]) => h('div', { key: 'm' + k, className: 'dmd-muted' }, `${k}：新增 ${v.新增} 条，重复跳过 ${v.跳过重复} 条`)),
                ...Object.entries((导入预览.预览 && 导入预览.预览.文件类) || {}).map(([k, v]) => h('div', { key: 'f' + k, className: 'dmd-muted' }, `${k}/：新增 ${v.新增}，相同跳过 ${v.相同跳过}，同名不同内容 ${v.同名不同内容}（不覆盖，另存）`)),
                h('div', { key: 'r2', className: 'dmd-row', style: { marginTop: 10 } }, h('button', { key: 'ap', className: 'dmd-btn dmd-btn-primary sm', disabled: 忙碌 || !(导入预览.校验 && 导入预览.校验.可导入), onClick: () => 执行(async () => { const r = await api('/import', { method: 'POST', body: { 目录: 导入路径, 确认: true } }); 设导入路径(''); 设导入预览(null); return r; }, (r) => '导入完成：' + Object.entries(r.合并 || {}).map(([k, v]) => `${k} +${v.新增}`).join('，')) }, '确认导入（会先备份）')),
              ]) : null,
            ]),
          ]),
        ]),
        h('div', { key: 'c2', className: 'dmd-card' }, [
          h('div', { key: 'h', className: 'dmd-card-h' }, [h('div', { key: 't', className: 'dmd-card-t' }, '已有记忆包'), h('div', { key: 's', className: 'dmd-spacer' }), h(Chip, { key: 'c' }, (存储.记忆包 ? 存储.记忆包.数量 : 0) + ' 份')]),
          h('div', { key: 'b', className: 'dmd-card-b' }, (存储.记忆包 && 存储.记忆包.数量)
            ? h('div', null, [
              h('div', { key: 'p', className: 'dmd-mono' }, '最近：' + (存储.记忆包.最近 || '')),
              h('div', { key: 'r', className: 'dmd-row', style: { marginTop: 10 } }, h('button', { key: 'c', className: 'dmd-btn sm', onClick: () => 复制(存储.记忆包.最近 || '', '记忆包路径') }, h(IcoCopy, { size: 13 }), '复制最近路径')),
            ])
            : h('div', { key: 'e', className: 'dmd-empty' }, [h(IcoPackage, { key: 'i', size: 22 }), h('div', { key: 't' }, '还没有导出过记忆包')])),
        ]),
      ]);

      // ── 归档 ────────────────────────────────────────────────────
      const 归档内容 = 归档文件.length ? 归档文件.map((f) => h('div', { key: f.名, className: 'dmd-file-row' }, [
        h(Chip, { key: 't', tone: f.类型 === '备份' ? '' : 'brand' }, f.类型),
        h('div', { key: 'n', className: 'dmd-file-name' }, f.名),
        h('div', { key: 'm', className: 'dmd-muted' }, 千分(f.字节) + ' · ' + 时分(f.修改时间)),
        f.类型 === '备份'
          ? (恢复确认 === f.名
            ? h('div', { key: 'c', className: 'dmd-row' }, [
              h('button', { key: 'y', className: 'dmd-btn sm dmd-btn-danger', disabled: 忙碌, onClick: () => 执行(async () => { const r = await api('/restore', { method: 'POST', body: { 归档文件名: f.名, 文件: f.名.startsWith('USER.md') ? 'USER.md' : 'MEMORY.md', 确认: true } }); 设恢复确认(null); return r; }, (r) => '已恢复：' + r.文件) }, '确认恢复'),
              h('button', { key: 'n', className: 'dmd-btn sm', onClick: () => 设恢复确认(null) }, '取消'),
            ])
            : h('button', { key: 'r', className: 'dmd-btn sm', onClick: () => 设恢复确认(f.名) }, '恢复'))
          : null,
      ])) : h('div', { key: 'e', className: 'dmd-empty' }, [h(IcoArchive, { key: 'i', size: 22 }), h('div', { key: 't' }, '还没有归档。在「运行时记忆」里勾选条目归档后会出现在这里。')]);
      const 核对 = 压缩报告 && 压缩报告.ok ? 压缩报告.报告 : null;
      const 核对卡 = h('div', { key: 'cr', className: 'dmd-card', style: { marginBottom: 14 } }, [
        h('div', { key: 'h', className: 'dmd-card-h' }, [
          h('div', { key: 't', className: 'dmd-card-t' }, '压缩核对'),
          h('div', { key: 's', className: 'dmd-spacer' }),
          h(Chip, { key: 'c', tone: 核对 && 核对.不可逆项 === 0 ? 'brand' : '' }, 核对 ? (核对.不可逆项 === 0 ? '没有不可逆丢失' : '有不可逆项') : '还没有压缩记录'),
        ]),
        h('div', { key: 'b', className: 'dmd-card-b' }, 核对 ? [
          h('div', { key: 'd', className: 'dmd-muted' }, `最近一次 · ${核对.文件} · ${核对.时间}`),
          h('div', { key: 's', style: { marginTop: 8, fontSize: 12 } }, `前后：${核对.前.条目数} 条 / ${千分(核对.前.字节)}（${核对.前.百分比}%）→ ${核对.后.条目数} 条 / ${千分(核对.后.字节)}（${核对.后.百分比}%）`),
          h('div', { key: 'l', className: 'dmd-muted', style: { marginTop: 4 } }, `折叠 ${核对.层计数.折叠} 处 · 落盘 ${核对.层计数.落盘} 条 · 归档 ${核对.层计数.归档} 条 · 首句化 ${核对.层计数.首句化} 条 · 摘要 ${核对.层计数.摘要} 条`),
          h('div', { key: 'c', style: { marginTop: 8, fontSize: 12 } }, 核对.结论),
          h('div', { key: 't', className: 'dmd-muted', style: { marginTop: 12 } }, '抽样对照：左边是原文，右边是处理后。逐条看，判断有没有你想留下的东西被压掉。'),
          ...(核对.抽样 || []).map((s, i) => h('div', { key: 's' + i, style: { marginTop: 10, padding: 10, border: '1px solid var(--dsw-alias-border-secondary, rgba(0,0,0,.08))', borderRadius: 8 } }, [
            h('div', { key: 'k', className: 'dmd-muted' }, `${i + 1}. ${s.层}${s.条目 ? ' · 条目 #' + s.条目 : ''} · ${s.可恢复 ? '可恢复' : '不可恢复'}${s.理由 ? ' · ' + s.理由 : ''}`),
            h('div', { key: 'a', className: 'dmd-mono', style: { fontSize: 11, marginTop: 4, whiteSpace: 'pre-wrap' } }, '原文：' + s.原文),
            h('div', { key: 'b', className: 'dmd-mono', style: { fontSize: 11, marginTop: 4, whiteSpace: 'pre-wrap' } }, '处理后：' + s.折叠后),
          ])),
          h('div', { key: 'p', className: 'dmd-row', style: { marginTop: 12 } }, [
            h('span', { key: 'p', className: 'dmd-mono', style: { fontSize: 11, flex: 1 } }, 压缩报告.md || ''),
            h('button', { key: 'c', className: 'dmd-btn sm', onClick: () => 复制(压缩报告.md || '', '报告路径') }, h(IcoCopy, { size: 13 }), '复制报告路径'),
          ]),
        ] : h('div', { key: 'e', className: 'dmd-empty' }, [h(IcoChart, { key: 'i', size: 22 }), h('div', { key: 't' }, '记忆到 80% 自动压缩后，这里会给出前后对比和 5 组抽样对照'), h('div', { key: 'p', className: 'dmd-muted' }, '记忆没满时不会压缩，也就没有可核对的内容。')])),
      ]);
      const 归档页 = h('div', { key: 'ar' }, [核对卡, h('div', { key: 'c', className: 'dmd-card' }, [
        h('div', { key: 'h', className: 'dmd-card-h' }, [h('div', { key: 't', className: 'dmd-card-t' }, '归档与备份'), h('div', { key: 's', className: 'dmd-spacer' }), h(Chip, { key: 'c' }, 归档文件.length + ' 份')]),
        h('div', { key: 'b', className: 'dmd-card-b' }, 归档内容),
      ])]);

      // ── 审计（0.6.7）：哈希链账本 + 压缩拦截/预览/撤销 ───────────
      const 审计 = 审计数据 || {};
      const 账概要 = 审计.概要 || { 条数: 0, 链: { ok: true, 断点: 0 }, 动作计数: {}, 说明: '还没有账本记录' };
      const 压缩模式 = 审计.模式 === 'manual' ? 'manual' : 'auto';
      const 记录们 = 审计.记录 || [];

      async function 预览压缩() {
        设忙碌(true);
        try {
          const r = await api('/compact-preview', { method: 'POST', body: { 文件: 'MEMORY.md' } });
          设审计预览(r);
          说(r.触发 ? `预览：${千分(r.之前字节)} → ${千分(r.之后字节)} 字节（${r.动作.length} 个动作），还没有写任何东西` : (r.说明 || '未到压缩线，不需要压缩'));
        } catch (e) { 说('预览失败：' + String(e && e.message || e), 'err'); }
        finally { 设忙碌(false); }
      }
      async function 请求撤销() {
        try {
          const r = await api('/compact-undo', { method: 'POST', body: { 确认: false } });
          if (r && r.需要确认) { 设撤销确认(r); 说('要撤销 ' + r.存档 + ' 吗？确认后再点一次「确认撤销」', 'warn'); return; }
          if (!r || !r.ok) throw new Error((r && r.错误) || '没有可撤销的压缩');
          说('没有可撤销的压缩了');
        } catch (e) { 说('撤销失败：' + String(e && e.message || e), 'err'); }
      }
      async function 执行撤销() {
        await 执行(async () => {
          const r = await api('/compact-undo', { method: 'POST', body: { 确认: true } });
          if (!r || !r.ok) throw new Error((r && r.错误) || '撤销失败');
          设撤销确认(null);
          设审计预览(null);
          return r;
        }, (r) => r.说明 || '已撤销上一次压缩');
      }
      async function 切换压缩模式() {
        const 目标 = 压缩模式 === 'manual' ? 'auto' : 'manual';
        await 执行(async () => {
          const r = await api('/compact-mode', { method: 'POST', body: { 模式: 目标 } });
          if (!r || !r.ok) throw new Error((r && r.错误) || '切换失败');
          return r;
        }, (r) => r.说明 || ('已切到 ' + 目标));
      }

      const 审计页 = h('div', { key: 'ad', style: { display: 'flex', flexDirection: 'column', gap: 14 } }, [
        h('div', { key: 'chain', className: 'dmd-card' }, [
          h('div', { key: 'h', className: 'dmd-card-h' }, [
            h('div', { key: 't', className: 'dmd-card-t' }, '审计账本'),
            h('div', { key: 's', className: 'dmd-spacer' }),
            h(Chip, { key: 'c', tone: 账概要.链 && 账概要.链.ok ? 'brand' : 'warn' }, 账概要.链 && 账概要.链.ok ? '哈希链完整' : '链已断'),
          ]),
          h('div', { key: 'b', className: 'dmd-card-b' }, [
            h('div', { key: 'd', style: { fontSize: 13, lineHeight: 1.6 } }, 账概要.说明 || ''),
            h('div', { key: 'm', className: 'dmd-muted', style: { marginTop: 6, fontSize: 12 } },
              '每次写 / 改 / 归档 / 压缩 / 回滚都记一条：条目指纹 + 前后 SHA256 + 字节 + 会话。改一行就会断链，所以「可审计」不是一句口号。'),
            h('div', { key: 'acts', className: 'dmd-row', style: { marginTop: 10, gap: 6, flexWrap: 'wrap' } },
              Object.entries(账概要.动作计数 || {}).map(([k, v]) => h(Chip, { key: k }, k + ' ' + v))),
            !(账概要.链 && 账概要.链.ok) ? h('div', { key: 'warn', className: 'dmd-banner', style: { marginTop: 10 } }, h('div', { key: 'a', className: 'dmd-banner-t' }, '账本断点：' + (账概要.链.原因 || '') + '（可能是手工改过 archived/审计.jsonl）')) : null,
          ]),
        ]),
        h('div', { key: 'ctl', className: 'dmd-card' }, [
          h('div', { key: 'h', className: 'dmd-card-h' }, [
            h('div', { key: 't', className: 'dmd-card-t' }, '压缩：可拦截 / 可预览 / 可撤销'),
            h('div', { key: 's', className: 'dmd-spacer' }),
            h(Chip, { key: 'c', tone: 压缩模式 === 'manual' ? 'warn' : 'brand' }, 压缩模式 === 'manual' ? '手动（到 80% 拦截）' : '自动（到 80% 自己压）'),
          ]),
          h('div', { key: 'b', className: 'dmd-card-b' }, [
            h('div', { key: 'd', className: 'dmd-muted' },
              压缩模式 === 'manual'
                ? '已开启拦截：记忆到 80% 只提醒，不会偷偷压。先「预览」看清要动哪几条，再决定压不压。'
                : '默认：记忆到 80% 写入前自动跑四层（每层都存档可回滚）。想自己掌控时机就切成手动。'),
            h('div', { key: 'r', className: 'dmd-row', style: { marginTop: 12, gap: 8, flexWrap: 'wrap' } }, [
              h('button', { key: 'p', className: 'dmd-btn sm', disabled: 忙碌, onClick: 预览压缩 }, h(IcoChart, { size: 13 }), '预览压缩'),
              h('button', { key: 'u', className: 'dmd-btn sm', disabled: 忙碌 || !(审计.可撤销), onClick: 请求撤销 }, '撤销上次压缩'),
              h('button', { key: 'm', className: 'dmd-btn sm', disabled: 忙碌, onClick: 切换压缩模式 }, 压缩模式 === 'manual' ? '恢复自动压缩' : '切成手动（拦截）'),
            ]),
            审计.可撤销 ? h('div', { key: 'last', className: 'dmd-muted', style: { marginTop: 8, fontSize: 12 } }, '可撤销的最近一次压缩：' + 审计.可撤销.名) : h('div', { key: 'none', className: 'dmd-muted', style: { marginTop: 8, fontSize: 12 } }, '当前没有可撤销的压缩存档'),
            撤销确认 ? h('div', { key: 'cf', style: { marginTop: 10, padding: 10, borderRadius: 8, background: 'var(--dsw-alias-bg-l2, rgba(127,127,127,.08))' } }, [
              h('div', { key: 't', style: { fontSize: 12 } }, '确认要把 ' + 撤销确认.存档 + ' 压缩前的内容整份放回去？当前内容会先另存 .恢复压缩前.bak。'),
              h('div', { key: 'b', className: 'dmd-row', style: { marginTop: 8, gap: 8 } }, [
                h('button', { key: 'y', className: 'dmd-btn sm', disabled: 忙碌, onClick: 执行撤销 }, '确认撤销'),
                h('button', { key: 'n', className: 'dmd-btn sm', onClick: () => 设撤销确认(null) }, '取消'),
              ]),
            ]) : null,
            审计预览 ? h('div', { key: 'pv', style: { marginTop: 12 } }, [
              h('div', { key: 't', style: { fontSize: 12, fontWeight: 600 } }, 审计预览.触发 ? `预计 ${审计预览.之前字节} → ${审计预览.之后字节} 字节（${审计预览.百分比}%），共 ${审计预览.动作.length} 个动作（未写入）` : (审计预览.说明 || '未到压缩线')),
              ...(审计预览.动作 || []).slice(0, 12).map((a, i) => h('div', { key: 'a' + i, className: 'dmd-muted', style: { fontSize: 12, marginTop: 4 } }, `- ${a.类型} · 条目 #${a.序号 == null ? '-' : a.序号}${a.摘要 ? ' · ' + a.摘要 : ''}`)),
              h('div', { key: 'f', className: 'dmd-muted', style: { marginTop: 8, fontSize: 11 } }, '预览不建存档、不写文件、不记账。确认要压：在对话里让 Agent 跑 memory action=compact。'),
            ]) : null,
          ]),
        ]),
        h('div', { key: 'list', className: 'dmd-card' }, [
          h('div', { key: 'h', className: 'dmd-card-h' }, [h('div', { key: 't', className: 'dmd-card-t' }, '最近记录'), h('div', { key: 's', className: 'dmd-spacer' }), h(Chip, { key: 'c' }, 记录们.length + ' 条')]),
          h('div', { key: 'b', className: 'dmd-card-b' }, 记录们.length ? 记录们.slice(0, 30).map((r, i) => h('div', { key: 'r' + i, className: 'dmd-issue', style: { alignItems: 'flex-start' } }, [
            h('span', { key: 'k', className: 'dmd-chip dmd-chip-brand', style: { flex: 'none' } }, r.动作),
            h('div', { key: 'm', style: { flex: 1, minWidth: 0 } }, [
              h('div', { key: 't', style: { fontSize: 12 } }, (r.条目摘要 || '（' + (r.目标 || '') + ' 整份）') ),
              h('div', { key: 'd', className: 'dmd-muted', style: { fontSize: 11, marginTop: 2 } },
                (r.时间 || '').slice(0, 19).replace('T', ' ') + ' · ' + (r.目标 || '-') + (r.会话 ? ' · ' + r.会话 : '') + (r.前字节 || r.后字节 ? ` · ${r.前字节 || 0} → ${r.后字节 || 0} B` : '')),
              r.备注 ? h('div', { key: 'n', className: 'dmd-muted', style: { fontSize: 11, marginTop: 2 } }, r.备注) : null,
            ]),
          ])) : h('div', { key: 'e', className: 'dmd-empty' }, [h(IcoChart, { key: 'i', size: 22 }), h('div', { key: 't' }, '还没有账本记录'), h('div', { key: 'p', className: 'dmd-muted' }, '第一次写记忆或压缩后，这里会出现可核对的记录。')])),
        ]),
      ]);

      // ── 设置 ────────────────────────────────────────────────────
      const 设置页 = h('div', { key: 'st', style: { display: 'flex', flexDirection: 'column', gap: 14 } }, [
        h('div', { key: 'inject', className: 'dmd-card' }, [
          h('div', { key: 'h', className: 'dmd-card-h' }, [h('div', { key: 't', className: 'dmd-card-t' }, '热记忆注入'), h('div', { key: 's', className: 'dmd-spacer' }), h(Chip, { key: 'c', tone: 注入 ? 'brand' : '' }, 注入 ? '已开启' : '已关闭')]),
          h('div', { key: 'b', className: 'dmd-card-b' }, [
            h('div', { key: 'd', className: 'dmd-muted' }, '开启后每轮对话都会带上 MEMORY.md 与 USER.md。检测到其他记忆插件时仍由深鲸接管（默认），想用对方可在概览页点「切回对方」。'),
            h('div', { key: 'r', className: 'dmd-row', style: { marginTop: 12, justifyContent: 'space-between' } }, [
              h('span', { key: 't' }, '每轮注入热记忆'),
              h('div', { key: 's', className: 'dmd-row' }, [
                h('div', { key: 'sw', className: 'dmd-switch', 'data-on': 注入 ? 'true' : 'false', onClick: () => 执行(async () => { const r = await api('/config', { method: 'POST', body: { inject: !注入 } }); 设配置(r); return r; }, (r) => '注入已' + (r.注入 ? '开启' : '关闭')) }, h('i')),
              ]),
            ]),
          ]),
        ]),
        h('div', { key: 'paths', className: 'dmd-card' }, [
          h('div', { key: 'h', className: 'dmd-card-h' }, [h('div', { key: 't', className: 'dmd-card-t' }, '存储路径')]),
          h('div', { key: 'b', className: 'dmd-card-b' }, [
            [['记忆根', 存储.根], ['运行时记忆', 存储.运行时 && 存储.运行时.路径], ['归档与备份', 存储.归档 && 存储.归档.路径], ['文档目录', 存储.文档 && 存储.文档.路径]].map(([k, p]) => h('div', { key: k, className: 'dmd-row', style: { justifyContent: 'space-between', marginTop: 8 } }, [
              h('span', { key: 'k', className: 'dmd-muted', style: { width: 92, flex: 'none' } }, k),
              h('span', { key: 'p', className: 'dmd-mono', style: { flex: 1 } }, p || '（不存在）'),
              h('button', { key: 'c', className: 'dmd-btn sm', disabled: !p, onClick: () => 复制(p || '', k) }, h(IcoCopy, { size: 13 })),
            ])),
          ]),
        ]),
        h('div', { key: 'ignored', className: 'dmd-card' }, [
          h('div', { key: 'h', className: 'dmd-card-h' }, [h('div', { key: 't', className: 'dmd-card-t' }, '已忽略的体检项'), h('div', { key: 's', className: 'dmd-spacer' }), h(Chip, { key: 'c' }, String(体检.摘要.已忽略 || 0) + ' 条')]),
          h('div', { key: 'b', className: 'dmd-card-b' }, [
            h('div', { key: 'd', className: 'dmd-muted' }, '在「运行时记忆」里点过「忽略」的条目，不再出现在体检建议里（误报可以这样一次性消掉）。恢复后重新参与体检。'),
            体检.摘要.已忽略 ? h('div', { key: 'r', className: 'dmd-row', style: { marginTop: 12 } }, h('button', { key: 'rs', className: 'dmd-btn', disabled: 忙碌, onClick: () => 执行(async () => { const g = await api('/ignored'); let n = 0; for (const k of (g.忽略 || [])) { await api('/ignore', { method: 'POST', body: { 指纹: k, 恢复: true } }); n++; } return { 恢复: n }; }, (r) => '已恢复 ' + r.恢复 + ' 条') }, '全部恢复')) : null,
          ]),
        ]),
        h('div', { key: 'tools', className: 'dmd-card' }, [
          h('div', { key: 'h', className: 'dmd-card-h' }, [h('div', { key: 't', className: 'dmd-card-t' }, '诊断与版本')]),
          h('div', { key: 'b', className: 'dmd-card-b' }, [
            h('div', { key: 'v', className: 'dmd-row', style: { justifyContent: 'space-between' } }, [
              h('span', null, '当前版本'),
              h('span', { className: 'dmd-mono' }, `dsh-memory-doctor ${记忆引擎版本}`),
            ]),
            h('div', { key: 'r', className: 'dmd-row', style: { marginTop: 12 } }, [
              h('button', { key: 'rep', className: 'dmd-btn', disabled: 忙碌, onClick: () => 执行(async () => { const r = await api('/report', { method: 'POST' }); 设报告路径(r.路径 || ''); return r; }, (r) => '诊断报告已生成：' + r.路径) }, '导出诊断报告'),
              h('a', { key: 'npm', className: 'dmd-btn', href: 'https://www.npmjs.com/package/dsh-memory-doctor', target: '_blank', rel: 'noopener' }, '查看 npm'),
              h('a', { key: 'gh', className: 'dmd-btn', href: 'https://github.com/feely0208/dsh-memory-doctor', target: '_blank', rel: 'noopener' }, 'GitHub'),
            ]),
            报告路径 ? h('div', { key: 'p', className: 'dmd-mono', style: { marginTop: 10 } }, 报告路径) : null,
          ]),
        ]),
        h('div', { key: 'about', className: 'dmd-card' }, [
          h('div', { key: 'h', className: 'dmd-card-h' }, h('div', { key: 't', className: 'dmd-card-t' }, '与其他记忆插件共存')),
          h('div', { key: 'b', className: 'dmd-card-b' }, h('div', { key: 't', className: 'dmd-muted' }, '检测到其他记忆插件时，双方读写的是同一份明文记忆（MEMORY.md / USER.md），不会各写一份。默认由深鲸负责每轮注入；如果你更想用对方，点概览页的「切回对方」即可，只关掉深鲸的注入、不改动对方插件。')),
        ]),
      ]);

      // ── 工作项（2026-11-01）：工单管现在、记忆管以后 ─────────────────────
      const 工作项统 = (工作项数据 && 工作项数据.统计) || {};
      const 工作项们 = ((工作项数据 && 工作项数据.项) || []).slice().sort((a, b) => {
        const 结 = (x) => (['done', 'stopped', 'failed'].includes(x.stage) ? 1 : 0);
        return 结(a) - 结(b) || String(b.updatedAt).localeCompare(String(a.updatedAt));
      });
      async function 工作项操作(路径, 体, 成功文案) {
        设忙碌(true);
        try {
          await api('/work/' + 路径, { method: 'POST', body: 体 });
          const w = await api('/works');
          设工作项数据(w);
          说(成功文案, 'ok');
        } catch (e) { 说('操作失败：' + String(e && e.message || e), 'err'); }
        finally { 设忙碌(false); }
      }
      // ⚠️ 2026-11-01 真机：Electron 不支持 window.prompt（不弹框、直接返回 null），
      //    所以新建/结项都改成面板内联表单，不依赖浏览器原生对话框。
      function 提交新建() {
        const 标题 = 新建标题.trim();
        if (!标题) { 说('标题不能为空', 'err'); return; }
        工作项操作('create', { title: 标题, mode: 新建模式, mandate: 新建授权.trim(), scope: 新建范围.trim() }, '已新建工作项')
          .then(() => { 设新建开(false); 设新建标题(''); 设新建授权(''); 设新建范围(''); 设新建模式('auto'); });
      }
      function 提交结项() {
        if (!结项目标) return;
        工作项操作('close', { id: 结项目标.id, result: 'done', lesson: 结项教训.trim() }, '已结项')
          .then(() => { 设结项目标(null); 设结项教训(''); });
      }
      function 提交认领() {
        if (!认领目标) return;
        const 人 = 认领执行者.trim();
        if (!人) { 说('执行者不能为空', 'err'); return; }
        工作项操作('claim', { id: 认领目标.id, owner: 人 }, '已认领')
          .then(() => { 设认领目标(null); 设认领执行者(''); });
      }
      // ⚠️ 2026-11-01 真机：客户端是独立 bundle，不能直接引用宿主侧（works.js）的导出 ——
      //    `阶段中文` 之前在这里是未定义引用，一点「新建」就 render 报错降级。
      //    现在优先用接口返回的中文表（/api/works 里带 阶段中文），再兜一层本地默认值。
      const 阶段中文 = Object.assign({
        open: '待开工', working: '进行中', 'awaiting-person': '等人工决定',
        'awaiting-review': '等评审', done: '已完成', stopped: '已停止', failed: '已失败',
      }, (工作项数据 && 工作项数据.阶段中文) || {});
      const 阶段色 = (st) => (st === 'failed' ? 'err' : st === 'awaiting-person' || st === 'awaiting-review' ? 'warn' : '');
      const 工作项页 = h('div', { key: 'wk', style: { display: 'flex', flexDirection: 'column', gap: 16 } }, [
        h(Section, {
          key: 's1', 标题: '工作项', 说明: '记录正在做的事：谁发起、凭什么做、做到哪、卡在等谁；结项教训自动进记忆',
          extra: h('button', { key: 'new', className: 'dmd-btn sm', onClick: () => 设新建开(true), disabled: 忙碌 || 新建开 }, '新建工作项'),
        }, [
          新建开 ? h('div', { key: 'newform', className: 'dmd-card' }, [
            h('div', { key: 'h', className: 'dmd-card-h' }, h('div', { key: 't', className: 'dmd-card-t' }, '新建工作项')),
            h('div', { key: 'b', className: 'dmd-card-b', style: { display: 'flex', flexDirection: 'column', gap: 8 } }, [
              h('input', { key: 't', className: 'dmd-input', placeholder: '标题（例：发布 1.0.64 / 复查市场收录）', value: 新建标题, onChange: (ev) => 设新建标题(ev.target.value) }),
              h('input', { key: 'm', className: 'dmd-input', placeholder: '授权依据（谁让做的 / 哪条日程；可留空）', value: 新建授权, onChange: (ev) => 设新建授权(ev.target.value) }),
              h('input', { key: 's', className: 'dmd-input', placeholder: '允许范围（越界就停；可留空）', value: 新建范围, onChange: (ev) => 设新建范围(ev.target.value) }),
              h('div', { key: 'r', className: 'dmd-row', style: { gap: 8 } }, [
                h('label', { key: 'l', className: 'dmd-muted', style: { fontSize: 12 } }, '模式'),
                h('select', { key: 'sel', value: 新建模式, onChange: (ev) => 设新建模式(ev.target.value), style: { height: 30, border: '.5px solid var(--dsw-alias-border-l2)', borderRadius: 8, background: 'transparent', color: 'inherit', font: 'inherit', fontSize: 12, padding: '0 6px' } }, [
                  h('option', { key: 'a', value: 'auto' }, '执行（可动手）'),
                  h('option', { key: 'o', value: 'observe' }, '观察（只记录）'),
                ]),
                h('div', { key: 'sp', className: 'dmd-spacer' }),
                h('button', { key: 'ok', className: 'dmd-btn sm', disabled: 忙碌, onClick: 提交新建 }, '保存'),
                h('button', { key: 'no', className: 'dmd-btn sm', onClick: () => 设新建开(false) }, '取消'),
              ]),
            ]),
          ]) : null,
          结项目标 ? h('div', { key: 'closeform', className: 'dmd-card' }, [
            h('div', { key: 'h', className: 'dmd-card-h' }, [
              h('div', { key: 't', className: 'dmd-card-t' }, '结项：' + 结项目标.title),
              h('div', { key: 's', className: 'dmd-spacer' }),
              h('span', { key: 'v', className: 'dmd-muted' }, '教训会自动写进 MEMORY.md'),
            ]),
            h('div', { key: 'b', className: 'dmd-card-b', style: { display: 'flex', flexDirection: 'column', gap: 8 } }, [
              h('textarea', { key: 'ta', className: 'dmd-input', style: { minHeight: 72, padding: 8, resize: 'vertical' }, placeholder: '结项结论/教训（可留空；写了就写入 MEMORY.md）', value: 结项教训, onChange: (ev) => 设结项教训(ev.target.value) }),
              h('div', { key: 'r', className: 'dmd-row', style: { gap: 8, justifyContent: 'flex-end' } }, [
                h('button', { key: 'no', className: 'dmd-btn sm', onClick: () => { 设结项目标(null); 设结项教训(''); } }, '取消'),
                h('button', { key: 'ok', className: 'dmd-btn sm', disabled: 忙碌, onClick: 提交结项 }, '确认结项'),
              ]),
            ]),
          ]) : null,
          认领目标 ? h('div', { key: 'claimform', className: 'dmd-card' }, [
            h('div', { key: 'h', className: 'dmd-card-h' }, [
              h('div', { key: 't', className: 'dmd-card-t' }, '认领：' + 认领目标.title),
              h('div', { key: 's', className: 'dmd-spacer' }),
              h('span', { key: 'v', className: 'dmd-muted' }, '标明谁在执行'),
            ]),
            h('div', { key: 'b', className: 'dmd-card-b', style: { display: 'flex', flexDirection: 'column', gap: 8 } }, [
              h('input', { key: 'o', className: 'dmd-input', placeholder: '执行者：会话名 / agent 名 / 人名（如：自动化会话 1f1c9104）', value: 认领执行者, onChange: (ev) => 设认领执行者(ev.target.value) }),
              h('div', { key: 'r', className: 'dmd-row', style: { gap: 8, justifyContent: 'flex-end' } }, [
                h('button', { key: 'no', className: 'dmd-btn sm', onClick: () => { 设认领目标(null); 设认领执行者(''); } }, '取消'),
                h('button', { key: 'ok', className: 'dmd-btn sm', disabled: 忙碌, onClick: 提交认领 }, '确认认领'),
              ]),
            ]),
          ]) : null,
          h('div', { key: 'cards', className: 'dmd-grid' }, [
            h(Stat, { key: 'a', 标题: '进行中', 值: 工作项统.进行中 || 0, 备注: '项', 说明: '待开工 + 进行中' }),
            h(Stat, { key: 'b', 标题: '待人工决定', 值: 工作项统.待人工 || 0, 备注: '项', 说明: '需要人回复才能继续' }),
            h(Stat, { key: 'c', 标题: '观察（只记录）', 值: 工作项统.观察中 || 0, 备注: '项', 说明: '确认后才允许执行' }),
            h(Stat, { key: 'e', 标题: '等评审', 值: 工作项统.待评审 || 0, 备注: '项', 说明: '结果已出、等人确认' }),
            h(Stat, { key: 'd', 标题: '近七天结项', 值: 工作项统.近七天成 || 0, 备注: '项', 说明: 工作项统.更新于 ? '更新于 ' + String(工作项统.更新于).replace('T', ' ').slice(0, 19) : '还没有记录' }),
          ]),
          h('div', { key: 'list', className: 'dmd-card' }, [
            h('div', { key: 'h', className: 'dmd-card-h' }, [
              h('div', { key: 't', className: 'dmd-card-t' }, '全部工作项' + (工作项统.未认领 ? `（${工作项统.未认领} 项未认领）` : '')),
              h('div', { key: 's', className: 'dmd-spacer' }),
              h('span', { key: 'p', className: 'dmd-muted dmd-mono', style: { fontSize: 11 } }, (工作项数据 && 工作项数据.路径) || ''),
            ]),
            h('div', { key: 'b', className: 'dmd-card-b' }, 工作项们.length ? 工作项们.map((it) => h('div', {
              key: it.id,
              className: 'dmd-row',
              style: { alignItems: 'flex-start', gap: 10, padding: '10px 0', borderTop: '1px solid var(--dsw-alias-border-l1)' },
            }, [
              h('div', { key: 'i', style: { display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 0 } }, [
                h('div', { key: 't', className: 'dmd-row', style: { gap: 8 } }, [
                  h(Chip, { key: 'st', tone: 阶段色(it.stage) }, 阶段中文[it.stage] || it.stage),
                  it.mode === 'observe' ? h(Chip, { key: 'md', tone: 'warn' }, '观察') : null,
                  h('span', { key: 'ti', className: 'dmd-txt', style: { fontWeight: 600 } }, it.title),
                ]),
                h('div', { key: 'ow', className: 'dmd-muted', style: { fontSize: 12 } },
                  it.owner ? '执行者：' + it.owner : '执行者：未认领'),
                it.history && it.history.length ? h('div', { key: 'hi', className: 'dmd-muted', style: { fontSize: 11 } },
                  '最近：' + String((it.history[it.history.length - 1] || {}).at || '').replace('T', ' ').slice(0, 16) + ' ' + String((it.history[it.history.length - 1] || {}).note || '')) : null,
                it.mandate ? h('div', { key: 'ma', className: 'dmd-muted', style: { fontSize: 12 } }, '授权：' + it.mandate) : null,
                it.scope ? h('div', { key: 'sc', className: 'dmd-muted', style: { fontSize: 12 } }, '范围：' + it.scope) : null,
                it.plannedAction ? h('div', { key: 'pa', className: 'dmd-muted', style: { fontSize: 12 } }, '本会做：' + it.plannedAction) : null,
                (it.links && it.links.length) ? h('div', { key: 'lk', className: 'dmd-mono', style: { fontSize: 11, wordBreak: 'break-all' } }, it.links.join(' · ')) : null,
                h('div', { key: 'm', className: 'dmd-muted', style: { fontSize: 11 } }, `${it.id} · 更新 ${String(it.updatedAt || '').replace('T', ' ').slice(0, 16)}`),
              ]),
              h('div', { key: 'ops', style: { display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: 260 } }, [
                it.mode === 'observe' && !['done', 'stopped'].includes(it.stage)
                  ? h('button', { key: 'cf', className: 'dmd-btn sm', disabled: 忙碌, onClick: () => 工作项操作('confirm', { id: it.id }, '已确认执行') }, '确认执行')
                  : null,
                !it.owner && !['done', 'stopped', 'failed'].includes(it.stage) ? h('button', { key: 'cl2', className: 'dmd-btn sm', disabled: 忙碌, onClick: () => { 设认领目标(it); 设认领执行者(''); } }, '认领') : null,
                it.stage === 'open' ? h('button', { key: 'go', className: 'dmd-btn sm', disabled: 忙碌, onClick: () => 工作项操作('move', { id: it.id, stage: 'working' }, '已开始') }, '开始') : null,
                it.stage === 'working' ? h('button', { key: 'rv', className: 'dmd-btn sm', disabled: 忙碌, onClick: () => 工作项操作('move', { id: it.id, stage: 'awaiting-review' }, '已转为待评审') }, '待评审') : null,
                it.stage === 'awaiting-person' ? h('button', { key: 'ct', className: 'dmd-btn sm', disabled: 忙碌, onClick: () => 工作项操作('move', { id: it.id, stage: 'working' }, '已继续') }, '继续') : null,
                it.stage === 'failed' ? h('button', { key: 'rt', className: 'dmd-btn sm', disabled: 忙碌, onClick: () => 工作项操作('move', { id: it.id, stage: 'working' }, '已重试') }, '重试') : null,
                !['done', 'stopped'].includes(it.stage) ? h('button', { key: 'cl', className: 'dmd-btn sm', disabled: 忙碌, onClick: () => { 设结项目标(it); 设结项教训(''); } }, '结项') : null,
                !['done', 'stopped'].includes(it.stage) ? h('button', { key: 'sp', className: 'dmd-btn sm', disabled: 忙碌, onClick: () => 工作项操作('close', { id: it.id, result: 'stopped', note: '人工停止' }, '已停止') }, '停止') : null,
              ]),
            ])) : h('div', { key: 'empty', className: 'dmd-muted' }, '还没有记录。点右上角「新建工作项」开始。')),
          ]),
        ]),
      ]);

      const 页签 = h('div', { key: 'tabs', className: 'dmd-tabs' }, [
        ['overview', '概览'], ['works', '工作项'], ['runtime', '运行时记忆'], ['docs', '文档'], ['packs', '记忆包'], ['archive', '归档'], ['audit', '审计'], ['settings', '设置'],
      ].map(([k, t]) => h('button', { key: k, className: 'dmd-tab', 'data-on': 页 === k ? 'true' : 'false', onClick: () => 设页(k) }, t)));

      const 降级提示 = (部分失败 || []).length
        ? h('div', { key: 'degraded', className: 'dmd-muted', style: { padding: '6px 12px', borderBottom: '.5px solid var(--dsw-alias-border-l1)' } },
            '部分功能暂不可用（' + 部分失败.length + ' 处）：' + 部分失败.join('；') + ' —— 其它页签仍可用')
        : null;

      return h('div', { className: 'dmd-root' }, [
        头,
        页签,
        降级提示,
        h('div', { key: 'body', className: 'dmd-scroll' }, [页 === 'overview' ? 概览页 : 页 === 'works' ? 工作项页 : 页 === 'runtime' ? 运行时页 : 页 === 'docs' ? 文档页 : 页 === 'packs' ? 记忆包页 : 页 === 'archive' ? 归档页 : 页 === 'audit' ? 审计页 : 设置页]),
        h('div', { key: 'foot', className: 'dmd-foot' }, h('a', { href: 'https://deepwhale.org.cn', target: '_blank', rel: 'noopener' }, h('img', { src: BADGE, alt: 'powered by dwh', style: { height: 20, width: 121, display: 'block' } }))),
        提示 ? h('div', { key: 'toast', className: 'dmd-toast', 'data-kind': 提示.kind }, 提示.文本) : null,
      ]);
    }

    function 其他记忆记忆源(list) { return list || []; }

    /** 会话回复旁的大脑按钮：把这条回复存进 MEMORY.md / USER.md */
    function SaveReplyAction({ messageId, sessionId }) {
      const [开, 设开] = react.useState(false);
      const [锚点, 设锚点] = react.useState(null);
      const [文本, 设文本] = react.useState(null);
      const [错, 设错] = react.useState('');
      const [目标, 设目标] = react.useState('MEMORY.md');
      const [忙, 设忙] = react.useState(false);
      const [结果, 设结果] = react.useState(null);
      const 取 = react.useCallback(async () => {
        if (!messageId) return;
        设错(''); 设结果(null);
        try {
          const q = new URLSearchParams({ sessionId: sessionId || '', messageId });
          const r = await api('/message?' + q.toString());
          设文本(r.文本 || '');
        } catch (e) { 设错(String(e && e.message || e)); 设文本(''); }
      }, [messageId, sessionId]);
      react.useEffect(() => { if (开) 取(); }, [开, 取]);
      react.useEffect(() => {
        if (!开) return;
        const onDoc = (ev) => { if (!ev.target.closest || !ev.target.closest('.dmd-save-wrap')) 设开(false); };
        document.addEventListener('mousedown', onDoc);
        return () => document.removeEventListener('mousedown', onDoc);
      }, [开]);
      async function 保存() {
        设忙(true); 设错(''); 设结果(null);
        try {
          const r = await api('/save-message', { method: 'POST', body: { sessionId, messageId, target: 目标 === 'USER.md' ? 'user' : 'memory', text: 文本 } });
          设结果(r.说明 || '已存入记忆');
        } catch (e) { 设错(String(e && e.message || e)); }
        finally { 设忙(false); }
      }
      if (!messageId) return null;
      return h('span', { className: 'dmd-save-wrap' }, [
        h('style', { key: 'css' }, CSS),
        h('button', {
          key: 'b', type: 'button', className: 'dmd-save-btn', 'aria-label': '将这条回复存入记忆',
          onClick: (ev) => {
            const r = ev.currentTarget.getBoundingClientRect();
            设锚点({ left: Math.max(8, Math.min(r.left, (window.innerWidth || 800) - 372)), top: r.top });
            设开(!开);
          },
        }, [h(IcoBrain, { key: 'i', size: 15 }), h('span', { key: 'tip', className: 'dmd-save-tip' }, '将这条回复存入记忆')]),
        开 ? h('div', { key: 'p', className: 'dmd-save-pop', style: {
          position: 'fixed',
          left: 锚点 ? 锚点.left : 8,
          top: 锚点 ? Math.max(8, 锚点.top - 320) : 'auto',
          bottom: 'auto',
          width: 'min(360px, calc(100vw - 24px))',
          background: 'var(--dsw-alias-bg-base)', border: '.5px solid var(--dsw-alias-border-l1)',
          borderRadius: 12, boxShadow: '0 12px 36px rgba(0,0,0,.28)', padding: '12px 14px',
          zIndex: 80,
        } }, [
          h('div', { key: 'h', className: 'dmd-save-h' }, [h(IcoBrain, { key: 'i', size: 14 }), '将这条回复存入记忆']),
          h('div', { key: 'pv', className: 'dmd-save-preview', style: { maxHeight: 160, overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 12, lineHeight: 1.65, color: 'var(--dsw-alias-label-secondary)', background: 'var(--dsw-alias-bg-layer-2)', borderRadius: 8, padding: '8px 10px' } }, 文本 === null ? '读取中…' : (文本 || '（这条回复没有可保存的纯文本）')),
          h('div', { key: 'r', className: 'dmd-save-row' }, [
            h('select', { key: 's', value: 目标, onChange: (ev) => 设目标(ev.target.value) }, [h('option', { key: 'm', value: 'MEMORY.md' }, '存入工作记忆 MEMORY.md'), h('option', { key: 'u', value: 'USER.md' }, '存入用户画像 USER.md')]),
            h('button', { key: 'x', type: 'button', className: 'dmd-btn sm', onClick: () => 设开(false) }, '取消'),
            h('button', { key: 'y', type: 'button', className: 'dmd-btn sm dmd-btn-primary', disabled: 忙 || 文本 === null || !文本, onClick: 保存 }, 忙 ? '保存中…' : '保存'),
          ]),
          h('div', { key: 'm', className: 'dmd-save-msg' + (结果 ? ' ok' : 错 ? ' err' : '') }, 结果 || 错 || '保存前会自动去重、备份；超过上限会提示先归档'),
        ]) : null,
      ]);
    }

    /* ⚠️ 白屏事故防线 ②（2026-10-27）：真正的 React 错误边界。
       旧写法 `function 安全面板(){ try { return h(面板) } catch }` 是无效的 ——
       h() 只创建元素，组件渲染发生在之后，try 根本包不住渲染期异常。
       错误边界能让「这一块」降级成一句提示，而不是整棵树崩到宿主白屏。 */
    class 错误边界 extends react.Component {
      constructor(props) {
        super(props);
        this.state = { 错: null };
        this.handleError = this.handleError.bind(this);
      }
      static getDerivedStateFromError(e) { return { 错: e }; }
      handleError(e) {
        try { console.warn('[深鲸记忆] 渲染出错，已降级显示：', e && e.message ? e.message : e); } catch { /* ignore */ }
      }
      componentDidCatch(e) { this.handleError(e); }
      render() {
        if (this.state && this.state.错) {
          return h('div', { style: { padding: 16, color: 'inherit', fontSize: 13, lineHeight: 1.7 } },
            '深鲸记忆组件出错（已降级，不影响其他界面）：' + String(this.state.错 && this.state.错.message || this.state.错));
        }
        return this.props ? this.props.children : null;
      }
    }
    function 包边界(Inner) {
      return function 带边界(props) { return h(错误边界, null, h(Inner, props)); };
    }
    const 安全面板 = 包边界(面板);
    const 安全按钮 = 包边界(SaveReplyAction);
    function 图标({ size = 18 } = {}) {
      return h('span', { style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: size, height: size } }, h(IcoBrain, { size }));
    }

    const inject = ['slots'];

    /**
     * 单个插槽注册失败**绝不能拖垮整个界面**（2026-10-27）。
     *
     * 教训：随包插件里任何一个 register 抛错，都可能让所在区域（甚至整页）渲染不出来 ——
     * 用户看到的是"辉光背景 + 空白"。所以这里每个注册都独立 try/catch：
     * 失败的那一块自己消失，其余界面照常。
     */
    function 试注册(名, fn) {
      try {
        fn();
      } catch (e) {
        try {
          console.warn('[深鲸记忆] 插槽注册失败（已跳过，不影响界面）：' + 名, e && e.message ? e.message : e);
        } catch { /* 连日志都打不了就算了 */ }
      }
    }

    function apply(ctx) {
      // ⚠️ 白屏事故防线 ③（2026-10-27）：apply 绝不允许抛错；连槽位服务缺失都只降级不报错。
      try {
      if (!ctx || !ctx.slots || typeof ctx.slots.inject !== 'function') {
        try { console.warn('[深鲸记忆] 宿主没有 slots 服务，已跳过面板注册（界面不受影响）'); } catch { /* ignore */ }
        return;
      }
      // 样式全局注入一次：存入记忆按钮在聊天区，不依赖面板是否打开
      试注册('全局样式', () => {
        if (typeof document !== 'undefined' && !document.getElementById('dsh-memory-doctor-style')) {
          const el = document.createElement('style');
          el.id = 'dsh-memory-doctor-style';
          el.textContent = CSS;
          document.head.appendChild(el);
        }
      });
      试注册('主面板', () => ctx.slots.inject(SLOT_MAIN, function* () { try { yield ctx.slots.register({ name: SLOT_MAIN, key: PANEL_ID }, 安全面板); } catch (e) { try { console.warn('[深鲸记忆] 主面板注册失败（已跳过）：', e && e.message ? e.message : e); } catch { /* ignore */ } } }));
      试注册('侧栏图标', () => ctx.slots.inject(SLOT_ICON, function* () { try { yield ctx.slots.register({ name: SLOT_ICON, id: PANEL_ID, order: 22, label: '深鲸记忆' }, 图标); } catch (e) { try { console.warn('[深鲸记忆] 侧栏图标注册失败（已跳过）：', e && e.message ? e.message : e); } catch { /* ignore */ } } }));
      // 每条助手回复旁的大脑按钮：一键存入记忆（与 mnemon 的「存入记忆」同位置）
      试注册('回复存入按钮', () => ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
        name: 'conversation.chat.assistant-actions',
        id: 'dsh-memory-doctor/save',
        order: 95,
        inject: (sessionId) => ({ sessionId: typeof sessionId === 'string' ? sessionId : '' }),
      }, 安全按钮)));
      } catch (e) {
        try { console.warn('[深鲸记忆] apply 出错，已整体跳过（不影响界面）：', e && e.message ? e.message : e); } catch { /* ignore */ }
      }
    }

    exports.inject = inject;
    exports.apply = apply;
    return module.exports;
    } catch (e) {
      // 降级：返回一个什么都不做的合法插件对象，而不是让 factory 抛出去
      try { console.warn('[深鲸记忆] 客户层加载失败，已降级为空插件（不影响界面）：', e && e.message ? e.message : e); } catch { /* ignore */ }
      return { inject: [], apply() { /* 降级空实现 */ } };
    }
  },
});
