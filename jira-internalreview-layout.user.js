// ==UserScript==
// @name         Jira Uhub - Layout pra Internal Review
// @namespace    https://jira.uhub.biz/
// @version      6.81.6
// @description  Layout otimizado e responsivo para issues Internal Review (barra de resumo editavel, painel flutuante de metadados, anexos em largura total e coluna de comentarios), com atualizacao automatica, notificacoes e indicador de status.
// @author       Efra
// @match        https://jira.uhub.biz/browse/*
// @icon         https://jira.uhub.biz/favicon.ico
// @updateURL    https://raw.githubusercontent.com/efrainmarinho12/jira-internalreview-layout/main/jira-internalreview-layout.user.js
// @downloadURL  https://raw.githubusercontent.com/efrainmarinho12/jira-internalreview-layout/main/jira-internalreview-layout.user.js
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_notification
// @grant        GM_setClipboard
// @grant        GM_openInTab
// @grant        unsafeWindow
// @grant        GM_getResourceText
// @require      https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js
// @resource     pdfWorker https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js
// @run-at       document-start
// ==/UserScript==
// Compatibilidade: se o gerenciador de scripts nao oferecer GM_getValue/GM_setValue/GM_addStyle (ex.: Greasemonkey 4), usa o armazenamento do proprio navegador. Onde essas funcoes existem (Tampermonkey, Violentmonkey), nada muda.
try { console.info('[Jira Uhub] script iniciado v' + ((typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '?') + ' em ' + location.href); } catch (e) {}
try {
  const gmKey = (k) => `uhub-gm:${k}`;
  if (typeof GM_getValue !== 'function') {
    window.GM_getValue = (k, def) => {
      try {
        const raw = window.localStorage.getItem(gmKey(k));
        return raw === null ? def : JSON.parse(raw);
      } catch (e) { return def; }
    };
  }
  if (typeof GM_setValue !== 'function') {
    window.GM_setValue = (k, v) => {
      try { window.localStorage.setItem(gmKey(k), JSON.stringify(v)); } catch (e) { /* cheio ou bloqueado */ }
    };
  }
  if (typeof GM_deleteValue !== 'function') {
    window.GM_deleteValue = (k) => {
      try { window.localStorage.removeItem(gmKey(k)); } catch (e) { /* ok */ }
    };
  }
  if (typeof GM_listValues !== 'function') {
    window.GM_listValues = () => {
      const out = [];
      try {
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const k = window.localStorage.key(i);
          if (k && k.indexOf('uhub-gm:') === 0) out.push(k.slice(8));
        }
      } catch (e) { /* ok */ }
      return out;
    };
  }
  if (typeof GM_addStyle !== 'function') {
    window.GM_addStyle = (css) => {
      const st = document.createElement('style');
      st.textContent = css;
      (document.head || document.documentElement).appendChild(st);
      return st;
    };
  }
} catch (e) { console.warn('[Jira layout] compatibilidade GM_*:', e); }
// Copiar titulo (#summary-val) e chave (#key-val / .issue-link) em 1 clique
const ICON_COPY = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8.5" rx="1.5" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v6.5A1.5 1.5 0 0 0 4 11h1" stroke="currentColor" stroke-width="1.4"/></svg>';
const ICON_CHECK = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const gid = (i) => document.getElementById(i), q1 = (q) => document.querySelector(q), qa = (q) => document.querySelectorAll(q), mk = (t) => document.createElement(t);





(function () {
  'use strict';
  const ID = 'uhub-copy-key';
  function log(err) {
    try {
      let list = JSON.parse(GM_getValue('uhub-diag', '[]')) || [];
      list.push({ t: new Date().toISOString(), where: 'copy-key', error: String(err && (err.stack || err.message) || err).slice(0, 500), url: location.href });
      GM_setValue('uhub-diag', JSON.stringify(list.slice(-60)));
    } catch {}
  }
  function keyLink() {
    return gid('key-val')
      || q1('.aui-nav-breadcrumbs a.issue-link[data-issue-key], .aui-nav-breadcrumbs a[data-issue-key]');
  }
  async function copy(text) {
    try { if (typeof GM_setClipboard === 'function') { GM_setClipboard(text, 'text'); return true; } } catch {}
    try { await navigator.clipboard.writeText(text); return true; } catch {}
    try {
      const ta = mk('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }
  function ensure() {
    try {
      if (!document.documentElement.classList.contains('uhub-wide')) return; // só em Internal Review
      const key = keyLink();
      if (!key) return;
      if (key.nextElementSibling && key.nextElementSibling.id === ID) return;
      const old = gid(ID);
      if (old) old.remove();
      const oldLink = gid(ID + '-link');
      if (oldLink) oldLink.remove();

      const btnStyle = 'appearance:none;border:0;background:transparent;cursor:pointer;padding:0;margin:0 0 0 4px;width:20px;height:20px;border-radius:4px;color:#6b778c;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle';

      const b = mk('button');
      b.type = 'button';
      b.id = ID;
      b.className = 'uhub-copy-btn';
      b.title = 'Copiar chave da issue';
      b.setAttribute('aria-label', 'Copiar chave da issue');
      b.style.cssText = btnStyle;
      b.innerHTML = ICON_COPY;
      b.addEventListener('mouseenter', () => { b.style.background = 'rgba(9,30,66,.08)'; });
      b.addEventListener('mouseleave', () => { b.style.background = 'transparent'; });
      b.addEventListener('click', async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const k = keyLink();
        const text = k ? (k.getAttribute('data-issue-key') || k.textContent || '').trim() : '';
        if (!text) return;
        if (await copy(text)) {
          b.innerHTML = ICON_CHECK;
          b.style.color = '#00875a';
          b.title = 'Copiado!';
          setTimeout(() => { b.innerHTML = ICON_COPY; b.style.color = '#6b778c'; b.title = 'Copiar chave da issue'; }, 1400);
        }
      });

      const bLink = mk('button');
      bLink.type = 'button';
      bLink.id = ID + '-link';
      bLink.className = 'uhub-copy-btn';
      bLink.title = 'Copiar link da issue';
      bLink.setAttribute('aria-label', 'Copiar link da issue');
      bLink.style.cssText = btnStyle;
      bLink.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>';
      bLink.addEventListener('mouseenter', () => { bLink.style.background = 'rgba(9,30,66,.08)'; });
      bLink.addEventListener('mouseleave', () => { bLink.style.background = 'transparent'; });
      bLink.addEventListener('click', async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const k = keyLink();
        const key = k ? (k.getAttribute('data-issue-key') || k.textContent || '').trim() : '';
        if (!key) return;
        const url = `${location.origin}/browse/${key}`;
        if (await copy(url)) {
          bLink.innerHTML = ICON_CHECK;
          bLink.style.color = '#00875a';
          bLink.title = 'Copiado!';
          setTimeout(() => { bLink.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>'; bLink.style.color = '#6b778c'; bLink.title = 'Copiar link da issue'; }, 1400);
        }
      });

      key.after(bLink);
      key.after(b);
    } catch (e) { log(e); }
  }
  try {
    let scheduled = false;
    const mo = new MutationObserver(() => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => { scheduled = false; ensure(); });
    });
    mo.observe(document, { childList: true, subtree: true });
    ensure();
    document.addEventListener('DOMContentLoaded', ensure);
    window.addEventListener('load', ensure);
    window.__uhubEnsureKeyCopy = ensure;
  } catch (e) { log(e); }
})();
// Horarios em 24h em todas as paginas de issue: "3:11 PM" -> "15:11". Bloco independente (funciona mesmo se o
// resto do script falhar). Converte so o que o Jira gera (datas, dicas de horario/title); o texto escrito pelas
// pessoas (comentarios, descricao) nao e alterado.
const UHUB_AMPM_RE = /\b(\d{1,2}):(\d{2})(?::(\d{2}))?\s?([AaPp])\.?\s?[Mm]\.?(?![A-Za-z])/g;
// loose: para texto "colado" (textContent junta "AM" com a palavra seguinte)
const UHUB_AMPM_LOOSE_RE = /\b(\d{1,2}):(\d{2})(?::(\d{2}))?\s?([AaPp])\.?\s?[Mm]\.?/g;
function uhubTo24h(str, loose) {
  if (!str || str.indexOf(':') < 0 || !/[AaPp]\.?\s?[Mm]/.test(str)) return str;
  return str.replace(loose ? UHUB_AMPM_LOOSE_RE : UHUB_AMPM_RE, (m, h, mi, se, ap) => {
    let hh = Number(h) % 12;
    if (ap === 'P' || ap === 'p') hh += 12;
    return `${String(hh).padStart(2, '0')}:${mi}${se ? `:${se}` : ''}`;
  });
}
(function () {
  'use strict';
  const SKIP = 'textarea, input, select, script, style, noscript, [contenteditable=""], [contenteditable="true"], '
    + '.action-body, #description-val, .user-content-block, .wiki-edit, #addcomment .mod-content, pre, code';
  const hasAmPm = (t) => !!t && t.indexOf(':') >= 0 && /\d[\s.]?[AaPp]\.?\s?[Mm]/.test(t);
  function fixText(node) {
    const v = node.nodeValue;
    if (!hasAmPm(v)) return;
    const p = node.parentElement;
    if (!p || p.closest(SKIP)) return;
    const n = uhubTo24h(v);
    if (n !== v) node.nodeValue = n;
  }
  const TITLE_ATTRS = ['title', 'original-title', 'data-original-title', 'aria-label'];
  function fixTitle(el) {
    if (!el.getAttribute) return;
    for (const a of TITLE_ATTRS) {
      const t = el.getAttribute(a);
      if (!hasAmPm(t) || el.closest(SKIP)) continue;
      const n = uhubTo24h(t);
      if (n !== t) el.setAttribute(a, n);
    }
  }
  function fixTree(root) {
    if (!root) return;
    if (root.nodeType === 3) { fixText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.nodeType === 1) {
      if (!hasAmPm(root.textContent) && !(root.querySelector && root.querySelector('[title*="M"],[original-title*="M"],[data-original-title*="M"],[aria-label*="M"]')) && !TITLE_ATTRS.some((a) => hasAmPm(root.getAttribute(a)))) return;
      fixTitle(root);
    }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) fixText(n);
    if (root.querySelectorAll) root.querySelectorAll('[title],[original-title],[data-original-title],[aria-label]').forEach(fixTitle);
  }
  try {
    const mo = new MutationObserver((muts) => {
      if (!document.documentElement.classList.contains('uhub-wide')) return; // só em Internal Review
      for (const m of muts) {
        if (m.type === 'characterData') fixText(m.target);
        else if (m.type === 'attributes') fixTitle(m.target);
        else m.addedNodes.forEach(fixTree);
      }
    });
    const start = () => {
      mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: TITLE_ATTRS });
      if (document.documentElement.classList.contains('uhub-wide')) fixTree(document.documentElement);
    };
    if (document.documentElement) start();
    else document.addEventListener('readystatechange', start, { once: true });
    window.__uhubFix24h = () => fixTree(document.documentElement);
  } catch {}
})();
(function () {
  'use strict';
  // Config
  const TARGET_TYPE = 'internal review';
  const NAV_COLLAPSED_WIDTH = 56;
  // Larguras padrao (usadas na primeira vez, antes do usuario personalizar). Depois da primeira mudanca, os
  // valores salvos via GM_setValue tem prioridade.
  const DEFAULTS = {
    sidebarWidth: 640,
    attSize: 200,
    dockMinWidth: 1880,
  };
  // Limites de seguranca: o usuario pode personalizar livremente entre esses valores, mas nao pode configurar
  // uma coluna a ponto de quebrar a legibilidade por completo.
  const LIMITS = {
    sidebarWidth: { min: 320, max: 1200 },
    attSize: { min: 120, max: 600 },
    dockMinWidth: { min: 1000, max: 3000 },
  };
  function clampToLimits(value, key) {
    const { min, max } = LIMITS[key];
    return Math.max(min, Math.min(max, value));
  }
  function loadSetting(key) {
    const stored = GM_getValue(key, null);
    const value = (stored === null || Number.isNaN(Number(stored))) ? DEFAULTS[key] : Number(stored);
    return clampToLimits(value, key);
  }
  function saveSetting(key, value) {
    const clamped = clampToLimits(value, key);
    GM_setValue(key, clamped);
    return clamped;
  }
  let settings = {
    sidebarWidth: loadSetting('sidebarWidth'),
    attSize: loadSetting('attSize'),
    dockMinWidth: loadSetting('dockMinWidth'),
  };
  let state = {
    applied: false,
    issueKey: null,
    refreshing: false,
    userDisabled: false,
    early: false,
  };
  let bootObserver = null;
  // Estilos
  function injectStyles() {
    GM_addStyle(` :root { --uhub-sidebar-w: ${DEFAULTS.sidebarWidth}px; --uhub-att-w: ${DEFAULTS.attSize}px; --uhub-nav-w: ${NAV_COLLAPSED_WIDTH}px; --uhub-col-gap: 24px; --uhub-header-h: 0px; --uhub-topbar-h: 56px; --uhub-addcomment-h: 60px; --uhub-sidebar-content-top: 0px; --uhub-border: #dfe1e6; --uhub-bg: #ffffff; --uhub-bg-subtle: #f7f8f9; --uhub-accent: #0052cc; --uhub-accent-hover: #0747a6; --uhub-text-muted: #6b778c; --uhub-shadow: 0 4px 16px rgba(9, 30, 66, 0.12) }
/* Evita flash de layout antigo antes do script aplicar */
html.uhub-boot-head header#stalker { visibility: hidden !important }
html.uhub-boot-pending .issue-body-content { visibility: hidden !important }
/* Nav lateral esquerda do Jira: recolhida por padrao O Jira reserva espaco pro nav via padding-left no page-panel, ligado a --aui-sidebar-width. Sobrescrevemos os dois lados dessa equacao juntos: a largura visual da nav E o espaco que o conteudo reserva pra ela. */
html.uhub-wide.uhub-nav-collapsed .aui-page-panel, html.uhub-wide.uhub-nav-collapsed footer#footer { padding-left: var(--uhub-nav-w) !important }
html.uhub-wide.uhub-nav-collapsed .aui-sidebar .aui-sidebar-wrapper { width: var(--uhub-nav-w) !important }
html.uhub-wide.uhub-nav-collapsed .aui-sidebar .aui-nav-item-label, html.uhub-wide.uhub-nav-collapsed .aui-sidebar .aui-page-header-main, html.uhub-wide.uhub-nav-collapsed .aui-sidebar .aui-sidebar-group-label, html.uhub-wide.uhub-nav-collapsed .aui-sidebar .aui-sidebar-footer .aui-nav-item-label { display: none !important }
html.uhub-wide.uhub-nav-collapsed .aui-sidebar .aui-nav > li > .aui-nav-item { justify-content: center; padding: 7px !important }
html.uhub-wide.uhub-nav-collapsed .aui-sidebar .aui-nav > li > .aui-nav-item > .aui-icon { margin-right: 0 !important; float: none !important }
/* Botao para o usuario reexpandir a nav quando quiser (ela nao tem controle nativo aqui) */
#uhub-nav-toggle { position: fixed; left: 4px; z-index: max(var(--uhub-z-floor, -100000), calc(var(--uhub-z, 500) + 200)); background: #fff; border: 1px solid var(--uhub-border); border-radius: 50%; width: 22px; height: 22px; display: flex; align-items: center; justify-content: center; cursor: pointer; color: var(--uhub-text-muted); font-size: 11px; box-shadow: 0 1px 4px rgba(9,30,66,.15) }
#uhub-nav-toggle:hover { color: var(--uhub-accent) }
/* Layout wide geral da pagina */
html.uhub-wide .issue-container, html.uhub-wide .aui-page-panel, html.uhub-wide .aui-page-panel-inner { max-width: none !important }
/* o painel nativo soma o padding da nav a 100% de largura e passa ~32px da tela (scroll horizontal fantasma); o layout ja cabe na viewport */
html.uhub-wide .aui-page-panel { overflow-x: clip !important }
/* Jira fixa body{min-width:990px}: abaixo disso a pagina inteira rolava de lado. No layout otimizado tudo se ajusta a largura da janela. O cabecalho do Jira e responsivo (itens extras vao para "Mais"); o clip so garante que nada dele empurre a pagina. */
html.uhub-wide body { min-width: 0 !important }
html.uhub-wide #header .aui-header { overflow-x: clip }
/* Topbar: o bloco da direita (busca, icones, avatar) entra no fluxo e o da esquerda encolhe sem nunca passar por
   baixo dele (o Jira manda o excedente para "Mais"). Em janelas estreitas a busca vira so a lupa e abre ao focar. */
html:is(.uhub-att, .uhub-layout-off) #header .aui-header-inner { flex: 1 1 auto; min-width: 0 }
html:is(.uhub-att, .uhub-layout-off) #header .aui-header-primary { flex: 1 1 auto; min-width: 0; overflow: hidden }
html:is(.uhub-att, .uhub-layout-off) #header .aui-header-primary.uhub-hdr-clip { -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent); mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent) }
html:is(.uhub-att, .uhub-layout-off) #header .aui-header-secondary { position: static !important; flex: 0 0 auto; margin-left: auto; padding-left: 12px }
/* o Jira reserva 180px invisiveis atras da busca (margin -180 / padding 180) que cobriam os botoes vizinhos */
html:is(.uhub-att, .uhub-layout-off) #header .aui-header-secondary > .aui-nav:not(#uhub-settings-header-nav) { margin-left: 0 !important; padding-left: 0 !important }
@media (max-width: 1100px) { html:is(.uhub-att, .uhub-layout-off) #header #quickSearchInput { width: 32px !important; min-width: 0 !important; padding-right: 0 !important; color: transparent; cursor: pointer; transition: width 0.15s ease } html:is(.uhub-att, .uhub-layout-off) #header #quickSearchInput::placeholder { color: transparent } html:is(.uhub-att, .uhub-layout-off) #header #quicksearch:focus-within #quickSearchInput { width: 200px !important; color: inherit; cursor: text } html:is(.uhub-att, .uhub-layout-off) #header #quicksearch:focus-within #quickSearchInput::placeholder { color: inherit } }
#header .aui-header-primary > .aui-nav > li.uhub-hdr-off { display: none !important }
html.uhub-hdr-1 #header .aui-header-secondary .aui-nav > li > a.aui-button-round, html.uhub-hdr-1 #header .aui-header-secondary .aui-nav > li > .aui-button-round { margin-left: 1px !important; margin-right: 1px !important }
html.uhub-hdr-2 #header .aui-header-logo { margin-right: 8px !important }
html.uhub-hdr-2 #header .aui-header-logo a { padding-left: 4px !important; padding-right: 4px !important }
html.uhub-hdr-2 #header .aui-header-logo img { width: 22px !important; height: var(--uhub-logo-h, 30px) !important; max-width: none; object-fit: cover; object-position: left center }
html.uhub-hdr-3 #header #create_link { display: inline-flex !important; align-items: center; justify-content: center; box-sizing: border-box; height: var(--uhub-create-h, 30px) !important; padding-top: 0 !important; padding-bottom: 0 !important; font-size: 0 !important; padding-left: 9px !important; padding-right: 9px !important; margin-left: 4px !important }
html.uhub-hdr-3 #header #create_link::before { content: "+"; font-size: 18px; font-weight: 600; line-height: 1 }
html.uhub-hdr-4 #header .aui-header-before { display: none !important }
html.uhub-wide .aui-page-panel-inner { padding-left: 16px !important; padding-right: 16px !important }
/* O cabecalho da issue (titulo, breadcrumb, aui-toolbar2-primary com os botoes de acao) fica acima das 3 colunas, ocupando a largura inteira disponivel (menos a sidebar de comentarios, que e permanente). A toolbar de botoes em si NAO e alterada por nenhuma regra aqui alem do respiro lateral. */
html.uhub-wide header#stalker { margin-right: calc(var(--uhub-sidebar-w) + var(--uhub-col-gap) * 2 + var(--uhub-stalker-fix, 0px)) !important; box-sizing: border-box }
/* Painel flutuante (telas menores): o conteudo usa a largura toda e fica por baixo do painel; o cabecalho (titulo + toolbar com Email/Exportar) continua reservando o espaco do painel para nunca ficar escondido. */
html.uhub-wide.uhub-narrow .issue-body-content { margin-right: calc(var(--uhub-col-gap) + var(--uhub-body-fix, 0px)) !important }
html.uhub-wide.uhub-float #uhub-sidebar { box-shadow: 0 12px 40px rgba(9, 30, 66, 0.35), 0 0 0 1px rgba(9, 30, 66, 0.08); border-left: 0 }
html.uhub-wide.uhub-comments-collapsed header#stalker { margin-right: calc(var(--uhub-col-gap) + var(--uhub-stalker-fix, 0px)) !important }
/* .issue-body-content reserva, do lado direito, a largura da sidebar de comentarios MAIS um respiro (--uhub-col-gap). Isso tambem cobre a folga anti-arredondamento de subpixel entre este calculo e o da largura real da sidebar fixa. */
html.uhub-wide .issue-body-content { box-sizing: border-box; padding-right: 0 !important; margin-right: calc(var(--uhub-sidebar-w) + var(--uhub-col-gap) * 2 + var(--uhub-body-fix, 0px)) !important }
html.uhub-wide.uhub-comments-collapsed .issue-body-content { margin-right: calc(var(--uhub-col-gap) + var(--uhub-body-fix, 0px)) !important; padding-bottom: calc(var(--uhub-sidebar-header-h, 46px) + 16px) !important }
html.uhub-wide .aui-group.issue-body { display: grid !important; grid-template-columns: minmax(0, 1fr); gap: var(--uhub-col-gap); align-items: start; width: 100% !important }
/* Coluna de metadados e Detalhes ocultos na pagina principal; abrem flutuando pelo botao i na barra de resumo */
html.uhub-wide .issue-main-column > #details-module, html.uhub-wide #tempo-issue-view-panel { display: none !important }
html.uhub-wide:not(.uhub-meta-open) #viewissuesidebar { display: none !important }
html.uhub-wide.uhub-meta-open #viewissuesidebar { display: flex !important; flex-direction: column !important; position: fixed !important; top: var(--uhub-mp-top, 140px) !important; right: var(--uhub-mp-right, 24px) !important; left: auto !important; width: min(450px, calc(100vw - 16px)) !important; min-width: 0 !important; max-width: calc(100vw - 16px) !important; max-height: calc(100vh - var(--uhub-mp-top, 140px) - 12px) !important; overflow-y: auto !important; overflow-x: hidden !important; background: var(--uhub-bg) !important; border: 1px solid var(--uhub-border) !important; border-radius: 6px !important; box-shadow: 0 8px 24px rgba(9, 30, 66, 0.25) !important; padding: 0 !important; margin: 0 !important; box-sizing: border-box !important; z-index: max(var(--uhub-z-floor, -100000), calc(var(--uhub-z, 500) + 150)) !important; container: uhubside / inline-size }
html.uhub-wide.uhub-meta-open #viewissuesidebar::before { content: "Detalhes da issue"; position: sticky; top: 0; z-index: 4; flex: 0 0 auto; display: flex; align-items: center; padding: 12px 18px; border-bottom: 1px solid var(--uhub-border); background: var(--uhub-bg-subtle); font-size: 13px; font-weight: 700; color: #172b4d }
html.uhub-wide.uhub-meta-open #viewissuesidebar > .module { padding: 14px 18px !important; margin: 0 !important; border: 0 !important }
html.uhub-wide.uhub-meta-open #viewissuesidebar > .module + .module { border-top: 1px solid #ebecf0 !important }
html.uhub-wide.uhub-meta-open #viewissuesidebar .mod-header { padding: 0 0 6px 0 !important; margin: 0 0 10px 0 !important; border-bottom: 1px solid #ebecf0 !important; background: transparent !important; cursor: default !important }
html.uhub-wide.uhub-meta-open #viewissuesidebar .mod-header h3.toggle-header { display: block !important; margin: 0 !important; padding: 0 !important; background: transparent !important }
html.uhub-wide.uhub-meta-open #viewissuesidebar .mod-header .toggle-title { position: static !important; width: auto !important; height: auto !important; background: transparent !important; border: 0 !important; padding: 0 !important; margin: 0 !important; cursor: default !important; pointer-events: none !important; text-align: left !important; display: inline-flex !important; align-items: center !important }
html.uhub-wide.uhub-meta-open #viewissuesidebar .mod-header .toggle-title svg,
html.uhub-wide.uhub-meta-open #viewissuesidebar .mod-header .aui-icon { display: none !important }
html.uhub-wide.uhub-meta-open #viewissuesidebar .mod-header .aui-toggle-header-button-label { position: static !important; left: auto !important; top: auto !important; font-size: 11px !important; font-weight: 700 !important; text-transform: uppercase !important; letter-spacing: 0.05em !important; color: var(--uhub-text-muted) !important; line-height: 1.3 !important }
html.uhub-wide.uhub-meta-open #viewissuesidebar .mod-content { display: block !important; padding: 0 !important; margin: 0 !important; opacity: 1 !important }
html.uhub-wide.uhub-meta-open #viewissuesidebar :is(dl.item-details, ul#issuedetails, #customfieldmodule ul.property-list) { display: grid !important; grid-template-columns: 136px minmax(0, 1fr) !important; gap: 8px 12px !important; align-items: baseline !important; list-style: none !important; padding: 0 !important; margin: 0 !important }
html.uhub-wide.uhub-meta-open #viewissuesidebar :is(ul#issuedetails, #customfieldmodule ul.property-list) > li.item,
html.uhub-wide.uhub-meta-open #viewissuesidebar :is(ul#issuedetails, #customfieldmodule ul.property-list) > li.item > .wrap { display: contents !important }
html.uhub-wide.uhub-meta-open #viewissuesidebar :is(dl.item-details > dt, ul#issuedetails .name, #customfieldmodule .name) { grid-column: 1 !important; color: var(--uhub-text-muted) !important; font-size: 12px !important; font-weight: 500 !important; line-height: 1.45 !important; padding: 0 !important; margin: 0 !important; width: auto !important; float: none !important; white-space: normal !important; text-align: left !important }
html.uhub-wide.uhub-meta-open #viewissuesidebar :is(dl.item-details > dd, ul#issuedetails .value, #customfieldmodule .value) { grid-column: 2 !important; font-size: 13px !important; color: #172b4d !important; line-height: 1.45 !important; padding: 0 !important; margin: 0 !important; min-width: 0 !important; display: flex !important; flex-wrap: wrap !important; align-items: center !important; gap: 4px 8px !important; overflow-wrap: anywhere !important }
html.uhub-wide.uhub-meta-open #viewissuesidebar :is(#devstatus-container, .ghx-separated, .tempo) { display: flex !important; flex-direction: column !important; gap: 6px !important; list-style: none !important; padding: 0 !important; margin: 0 !important }
html.uhub-wide.uhub-meta-open #viewissuesidebar #customfieldmodule { margin-top: 10px !important; padding-top: 10px !important; border-top: 1px dashed #ebecf0 !important }
#uhub-meta-close { position: fixed; top: calc(var(--uhub-mp-top, 140px) + 8px); right: calc(var(--uhub-mp-right, 24px) + 12px); z-index: max(var(--uhub-z-floor, -100000), calc(var(--uhub-z, 500) + 155)); width: 26px; height: 26px; background: transparent; border: 0; border-radius: 4px; display: inline-flex; align-items: center; justify-content: center; color: var(--uhub-text-muted); cursor: pointer }
#uhub-meta-close:hover { background: rgba(9, 30, 66, 0.08); color: #172b4d }
html.uhub-wide:not(.uhub-meta-open) #uhub-meta-close { display: none !important }
html.uhub-wide.uhub-meta-open #viewissuesidebar #details-module:not(:has(#issuedetails > li.item:not(.uhub-moved), #customfieldmodule)) { display: none !important }
html.uhub-wide.uhub-meta-open #viewissuesidebar aui-inline-dialog[open] { left: auto !important; right: 16px !important; max-width: calc(100% - 32px) !important }
html.uhub-wide .uhub-moved, html.uhub-wide .uhub-dup { display: none !important }
html.uhub-wide .issue-main-column { grid-column: 1; width: auto !important; min-width: 0 !important; max-width: none !important }
/* Evita que avatar + nome quebrem de forma estranha na coluna de metadados */
html.uhub-wide #viewissuesidebar .user-hover { display: inline-flex; align-items: center; gap: 4px; vertical-align: middle; white-space: nowrap }
html.uhub-wide #viewissuesidebar dd { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 6px }
html.uhub-wide dl:is(.people-list, .dates-list) { grid-template-columns: 140px minmax(0, 1fr) }
@container uhubside (max-width: 359px) { html.uhub-wide dl:is(.people-list, .dates-list) { grid-template-columns: fit-content(120px) minmax(0, 1fr); column-gap: 10px } }
@container uhubside (max-width: 219px) { html.uhub-wide dl:is(.people-list, .dates-list) { grid-template-columns: minmax(0, 1fr) } }
/* Detalhes do Item: layout compacto (flex-wrap em vez do two-cols nativo) */
html.uhub-wide #issuedetails { display: flex !important; flex-wrap: wrap !important; gap: 6px 24px !important; container-type: inline-size }
html.uhub-wide #issuedetails > li.item { float: none !important; width: auto !important; clear: none !important; flex: 0 0 auto; margin: 0 !important; max-width: 100% }
/* Campos com texto tipicamente longo ocupam a linha inteira, o resto fica lado a lado */
html.uhub-wide #issuedetails > li.item:has(#componentfield-val), html.uhub-wide #issuedetails > li.item:has(#security-val), html.uhub-wide #issuedetails > li.item:has(#labels-val) { flex: 1 1 100% }
html.uhub-wide #issuedetails .wrap { padding: 0 !important; display: flex !important; gap: 6px !important; align-items: baseline; flex-wrap: wrap }
html.uhub-wide #issuedetails .name { float: none !important; margin-left: 0 !important; width: auto !important; white-space: nowrap }
html.uhub-wide #issuedetails .value { display: inline !important; padding-left: 0 !important }
/* O valor da Prioridade (#priority-val) ocupa no minimo 200px nativamente no flex-wrap, mantendo o drop-down confortavel. */
html.uhub-wide #issuedetails #priority-val { display: inline-block !important; min-width: min(200px, calc(100cqw - 100px)); box-sizing: border-box; vertical-align: middle }
/* Edicao inline (Prioridade, Componentes, Rotulos...): enquanto o campo esta em modo de edicao, o item mantem EXATAMENTE a largura que tinha antes do clique (congelada via JS), o campo ocupa esse espaco e a linha nao quebra. Assim o seletor abre no mesmo lugar, sem descer nem empurrar os campos seguintes. */
html.uhub-wide #issuedetails li.uhub-edit-frozen { flex: 0 0 auto !important }
html.uhub-wide #issuedetails li.uhub-edit-frozen > .wrap { align-items: flex-start !important }
html.uhub-wide #issuedetails li.uhub-edit-frozen .editable-field.uhub-edit-frozen-value { flex: 0 0 auto !important; width: var(--uhub-frozen-w) !important; min-width: 0 !important; max-width: var(--uhub-frozen-w) !important; min-height: var(--uhub-frozen-h) !important }
/* Customfield module (abas "Field Tab" / "Demais campos", ex.: Account): mesma logica de compactacao do Details, para nao desperdicar altura vertical em cima de um unico campo por aba. */
html.uhub-wide #customfield-tabs .tabs-menu { margin: 0 0 4px !important }
html.uhub-wide #customfield-tabs .tabs-menu li { margin: 0 !important }
html.uhub-wide #customfield-tabs .tabs-menu a { padding: 2px 8px !important; font-size: 12px !important }
html.uhub-wide #customfield-panel-1, html.uhub-wide #customfield-panel-2 { padding: 0 !important }
html.uhub-wide #customfield-panel-1 .property-list, html.uhub-wide #customfield-panel-2 .property-list { margin: 0 !important }
html.uhub-wide #customfield-panel-1 .property-list .wrap, html.uhub-wide #customfield-panel-2 .property-list .wrap { padding: 0 !important; display: flex !important; gap: 6px !important; align-items: baseline; flex-wrap: wrap }
html.uhub-wide #customfield-panel-1 .property-list .name, html.uhub-wide #customfield-panel-2 .property-list .name { float: none !important; margin-left: 0 !important; width: auto !important; white-space: nowrap }
/* Engrenagem de Ajustes na topbar do Jira Fica num <ul class="aui-nav"> proprio, imediatamente a esquerda de #quicksearch-menu, para herdar exatamente o visual nativo dos itens redondos da topbar (mesmo padrao de #uhub-ai-header-item e #system-help-menu). */
#uhub-settings-header-nav { margin: 0 4px 0 0 !important; padding: 0 !important; list-style: none }
#uhub-settings-header-nav > li { margin: 0 }
#uhub-ai-header-item { display: none !important }
#uhub-settings-btn.aui-button-round, #uhub-review-btn.aui-button-round, #uhub-layout-toggle.aui-button-round { display: inline-flex !important; align-items: center; justify-content: center }
#uhub-review-btn.uhub-active, #uhub-settings-btn.uhub-active, #uhub-layout-toggle.uhub-active { background-color: var(--aui-appheader-item-active-bg-color, rgba(255,255,255,.2)) !important }
html.uhub-layout-off #uhub-settings-header-nav > li:not(#uhub-layout-toggle-item) { display: none !important }
/* Fallback (topbar nao encontrada): engrenagem no header da coluna */
html.uhub-comments-collapsed #uhub-sidebar-header #uhub-settings-btn { display: none }
/* Painel de Ajustes: dropdown ancorado abaixo da engrenagem */
#uhub-settings-panel { position: fixed; top: var(--uhub-sp-top, 56px); right: var(--uhub-sp-right, 8px); width: 320px; max-width: calc(100vw - 16px); max-height: calc(100vh - var(--uhub-sp-top, 56px) - 12px); background: var(--uhub-bg); border: 1px solid var(--uhub-border); border-radius: 4px; box-shadow: 0 8px 24px rgba(9,30,66,.25); z-index: max(var(--uhub-z-floor, -100000), calc(var(--uhub-z, 500) + 150)); display: none; flex-direction: column; overflow: hidden; font-family: inherit }
#uhub-settings-panel.uhub-open { display: flex }
#uhub-settings-panel .sp-header { flex: 0 0 auto; padding: 12px 16px; border-bottom: 1px solid var(--uhub-border); background: var(--uhub-bg-subtle); display: flex; align-items: center; gap: 8px }
#uhub-settings-panel .sp-header strong { font-size: 13px; flex: 1 }
#uhub-settings-panel .sp-header button { appearance: none; border: none; background: transparent; cursor: pointer; border-radius: 4px; width: 24px; height: 24px; color: var(--uhub-text-muted) }
#uhub-settings-panel .sp-header button:hover { background: rgba(9, 30, 66, 0.08) }
#uhub-settings-panel .sp-body { flex: 1 1 auto; overflow-y: auto; padding: 16px }
#uhub-settings-panel .sp-field { margin-bottom: 20px }
#uhub-settings-panel .sp-field label { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; color: #172b4d; margin-bottom: 6px }
#uhub-settings-panel .sp-field label > span:first-child { flex: 1 1 auto; min-width: 0 }
#uhub-settings-panel .sp-field .sp-val { color: var(--uhub-accent); font-weight: 700; flex: 0 0 auto; font-variant-numeric: tabular-nums }
#uhub-settings-panel .sp-field input[type="range"] { width: 100%; accent-color: var(--uhub-accent) }
#uhub-settings-panel .sp-field .sp-hint { font-size: 11px; color: var(--uhub-text-muted); margin-top: 4px; line-height: 1.4 }
#uhub-settings-panel .sp-warning { display: none; background: #fff0ed; border: 1px solid #ffbdad; color: #bf2600; font-size: 11px; padding: 8px 10px; border-radius: 4px; margin-bottom: 16px; line-height: 1.4 }
#uhub-settings-panel .sp-warning.uhub-show { display: block }
#uhub-settings-panel .sp-reset { width: 100%; padding: 8px; border: 1px solid var(--uhub-border); background: var(--uhub-bg-subtle); border-radius: 4px; font-size: 12px; color: var(--uhub-text-muted); cursor: pointer }
#uhub-settings-panel .sp-reset:hover:not(:disabled) { background: #eef0f2; color: #172b4d }
#uhub-settings-panel .sp-reset:disabled { opacity: 0.45; cursor: default }
#uhub-settings-panel .sp-item-reset { appearance: none; border: 0; background: transparent; width: 20px; height: 20px; padding: 0; margin: -2px 0 -2px 2px; border-radius: 3px; display: inline-flex; align-items: center; justify-content: center; color: var(--uhub-text-muted); cursor: pointer; flex: 0 0 auto; transition: background 0.1s ease, color 0.1s ease }
#uhub-settings-panel .sp-item-reset:hover:not(:disabled) { background: rgba(9, 30, 66, 0.08); color: #172b4d }
#uhub-settings-panel .sp-item-reset:disabled { opacity: 0.28; cursor: default }
#uhub-settings-panel .sp-item-reset:focus-visible { outline: 2px solid #4c9aff; outline-offset: 1px }
#uhub-settings-panel .sp-beta-tag { display: inline-block; vertical-align: middle; margin-left: 4px; font-size: 11px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; padding: 2px 6px; border-radius: 3px; background: #deebff; color: #044099 }
/* Sidebar de comentarios: pertence a mesma hierarquia vertical das colunas de conteudo e metadados — comeca abaixo da topbar do Jira (#header) e do cabecalho da issue (header#stalker), nunca ao lado deles. --uhub-header-h e calculada em JS (measureHeaderHeight) e recalculada sempre que a altura do cabecalho muda (titulo que quebra em 2 linhas, redimensionamento da janela, etc). */
#uhub-sidebar { position: fixed; top: var(--uhub-header-h, 0px); right: var(--uhub-col-gap); width: var(--uhub-sidebar-w); box-sizing: border-box; height: calc(100vh - var(--uhub-header-h, 0px)); background: var(--uhub-bg); border-left: 1px solid var(--uhub-border); box-shadow: var(--uhub-shadow); z-index: max(var(--uhub-z-floor, -100000), var(--uhub-z, 500)); display: flex; flex-direction: column; overflow: hidden; border-radius: 4px; font-family: inherit }
/* Animacao so no instante de minimizar/restaurar (nada mais e animado: ajustes de posicao sao sempre imediatos) */
html.uhub-anim #uhub-sidebar { transition: top 0.2s ease, height 0.2s ease }
/* Minimizado para baixo: mantem a largura, desce ate o rodape da tela e deixa visivel so o header (titulo + botao de restaurar). */
html.uhub-comments-collapsed #uhub-sidebar { top: calc(100vh - var(--uhub-sidebar-header-h, 46px)); height: var(--uhub-sidebar-header-h, 46px); border-radius: 4px 4px 0 0 }
html.uhub-comments-collapsed #uhub-sidebar-header { cursor: pointer; border-bottom: none }
#uhub-sidebar-header { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--uhub-border); background: #044099; min-height: 20px }
#uhub-sidebar-title { font-size: 13px; font-weight: 600; color: #ffffff; flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
/* Fallback (topbar nao encontrada): botoes no header da coluna */
html.uhub-comments-collapsed #uhub-sidebar-header #uhub-refresh-btn { display: none }
#uhub-refresh-btn.aui-button-round { display: inline-flex !important; align-items: center; justify-content: center }
#uhub-sidebar-header button { appearance: none; border: none; background: transparent; cursor: pointer; border-radius: 4px; width: 26px; height: 26px; display: inline-flex; align-items: center; justify-content: center; color: #ffffff; flex: 0 0 auto; transition: background 0.1s ease, color 0.1s ease }
#uhub-sidebar-header button:hover { background: rgba(255, 255, 255, 0.16); color: #ffffff }
#uhub-refresh-btn.uhub-spinning svg { animation: uhub-spin 0.7s linear infinite }
@keyframes uhub-spin { from { transform: rotate(0deg) }
to { transform: rotate(360deg) }
 }
/* Corpo da sidebar: lista de comentarios rola por baixo do #addcomment fixo no topo. padding-top reserva espaco para nao ficar escondida atras dele (--uhub-addcomment-h, calculada em JS). */
#uhub-sidebar-scroll { flex: 1 1 auto; overflow-y: auto; overflow-x: hidden; padding: calc(4px + var(--uhub-addcomment-h, 60px)) 14px 12px; position: relative }
html.uhub-comments-collapsed #uhub-sidebar-scroll { display: none }
#uhub-sidebar-resizer { position: fixed; top: var(--uhub-header-h, 0px); bottom: 0; right: calc(var(--uhub-col-gap) + var(--uhub-edge-off, 0px) + var(--uhub-sidebar-w) - 4px); width: 8px; cursor: ew-resize; touch-action: none; z-index: max(var(--uhub-z-floor, -100000), calc(var(--uhub-z, 500) + 3)) }
#uhub-sidebar-resizer:hover, #uhub-sidebar-resizer.uhub-dragging { background: rgba(0, 82, 204, 0.25) }
html:not(.uhub-wide) #uhub-sidebar-resizer, html.uhub-comments-collapsed #uhub-sidebar-resizer, html.uhub-float #uhub-sidebar-resizer, html.uhub-narrow #uhub-sidebar-resizer, html.uhub-cstack #uhub-sidebar-resizer, html.uhub-beta-open #uhub-sidebar-resizer { display: none !important }
html.uhub-resizing, html.uhub-resizing * { user-select: none !important; cursor: ew-resize !important }
/* Acima de 3840px: o conteudo abaixo da barra azul fica numa "janela" de 3840px centralizada; so o fundo estica */
html.uhub-wide #uhub-sidebar { right: calc(var(--uhub-col-gap) + var(--uhub-edge-off, 0px)) }
html.uhub-wide #addcomment.uhub-pinned-footer { right: calc(var(--uhub-col-gap) + var(--uhub-edge-off, 0px)) !important }
html.uhub-wide:not(.uhub-beta-open):not(.uhub-comments-collapsed) #uhub-refresh-toast { right: calc(var(--uhub-col-gap) + var(--uhub-edge-off, 0px) + var(--uhub-sidebar-w) / 2) }
html.uhub-wide.uhub-capped .aui-page-panel { margin-left: var(--uhub-edge-off, 0px) !important; margin-right: var(--uhub-edge-off, 0px) !important }
/* #addcomment "pinado" no lugar original do DOM Continua filho de .issue-main-column (onde o Jira o criou), mas com position:fixed passa a ser DESENHADO logo abaixo do header "Comentários" da sidebar (topo da coluna) — os comentarios mais recentes ja aparecem no topo da lista (ver "Mais recentes primeiro"), entao o campo de novo comentario faz mais sentido ali perto, em vez de no rodape, longe dos comentarios mais antigos. --uhub-sidebar-content-top = --uhub-header-h (onde a sidebar comeca) + altura do header interno da sidebar (titulo "Comentarios" e botoes), medida dinamicamente (ver watchSidebarHeaderHeight). Isso preserva 100% do JS/listeners nativos do Jira (TinyMCE incluso), que nunca percebem o elemento "saindo" do container original. */
#addcomment.uhub-pinned-footer { position: fixed !important; left: auto !important; right: var(--uhub-col-gap) !important; bottom: auto !important; top: var(--uhub-sidebar-content-top, 0px) !important; width: var(--uhub-sidebar-w) !important; max-width: var(--uhub-sidebar-w) !important; background: var(--uhub-bg) !important; border-bottom: 1px solid var(--uhub-border) !important; border-left: 1px solid var(--uhub-border) !important; box-shadow: none !important; padding: 10px 14px !important; margin: 0 !important; z-index: max(var(--uhub-z-floor, -100000), calc(var(--uhub-z, 500) + 1)) !important; box-sizing: border-box !important; max-height: 60vh; overflow-y: auto }
html.uhub-comments-collapsed #addcomment.uhub-pinned-footer { display: none !important }
/* O Jira tambem aplica position:sticky nativo; como ja fixamos o elemento inteiro, neutralizamos o sticky interno para nao conflitar. */
#addcomment.uhub-pinned-footer.sticky { position: fixed !important }
#uhub-sidebar-scroll.uhub-loading { opacity: 0.5; pointer-events: none }
/* Ancorado relativo ao #addcomment fixo no topo (nao ao topo do scroll, que agora comeca com padding reservado pra ele) */
#uhub-refresh-toast { position: fixed; top: calc(var(--uhub-sidebar-content-top, 0px) + var(--uhub-addcomment-h, 60px) + 6px); right: calc(var(--uhub-col-gap) + var(--uhub-sidebar-w) / 2); transform: translateX(50%); background: #172b4d; color: #fff; font-size: 12px; padding: 4px 12px; border-radius: 12px; opacity: 0; pointer-events: none; transition: opacity 0.2s ease; z-index: max(var(--uhub-z-floor, -100000), calc(var(--uhub-z, 500) + 2)); white-space: nowrap; box-shadow: 0 2px 8px rgba(9, 30, 66, 0.22) }
html.uhub-comments-collapsed:not(.uhub-beta-open) #uhub-refresh-toast { top: auto; bottom: 58px; left: 50%; right: auto; transform: translateX(-50%) }
html.uhub-beta-open #uhub-refresh-toast { top: 68px; left: 50%; right: auto; transform: translateX(-50%); z-index: 2147483150; padding: 7px 16px; font-size: 13px; font-weight: 600; border: 1px solid rgba(255, 255, 255, 0.16); box-shadow: 0 6px 20px rgba(0, 0, 0, 0.38) }
#uhub-refresh-toast.uhub-show { opacity: 0.96 }
/* Com a coluna fixa ao lado, o toast fica centralizado no espaço vazio entre a topbar e o topo da coluna (à direita do título da issue). Só CSS: as medidas já existem, então não há salto. Gaveta, empilhado, flutuante, minimizado e visualizador mantêm a posição anterior. */
html.uhub-wide:not(.uhub-float):not(.uhub-narrow):not(.uhub-cstack):not(.uhub-comments-collapsed):not(.uhub-beta-open) #uhub-refresh-toast { top: calc((var(--uhub-topbar-h, 56px) + var(--uhub-header-h, 0px)) / 2); transform: translate(50%, -50%); max-width: calc(var(--uhub-sidebar-w) - 24px); overflow: hidden; text-overflow: ellipsis }
/* Conteudo movido do Jira dentro da sidebar: remove chrome duplicado */
#uhub-sidebar-scroll #activitymodule_heading { display: none !important }
#uhub-sidebar-scroll #activitymodule { border: none !important; box-shadow: none !important; margin: 0 !important; max-width: none !important }
#uhub-sidebar-scroll #issue-tabs { position: sticky; top: 0; background: var(--uhub-bg); z-index: 2; padding-top: 2px; margin-bottom: 4px }
#uhub-sidebar-scroll .twixi-wrap, #uhub-sidebar-scroll .action-body, #uhub-sidebar-scroll .issue-tab-pane, #uhub-sidebar-scroll .activity-navigator { max-width: none !important }
/* Com camadas empatadas em 0 (sobreposicao em camada baixa), a coluna viria por cima do campo de comentario. Abrimos uma "janela" na coluna exatamente sobre o campo, para ele continuar visivel sob o fundo escurecido do visualizador. */
html.uhub-overlay-compress #uhub-sidebar { background: transparent !important }
html.uhub-overlay-compress #uhub-sidebar-scroll { background: var(--uhub-bg); clip-path: inset(var(--uhub-addcomment-h, 60px) 0 0 0) }
/* Painel de ajustes: secao de atualizacao */
#uhub-settings-panel .sp-section { margin-top: 24px; padding-top: 16px; border-top: 1px solid var(--uhub-border) }
#uhub-settings-panel .sp-section-title { font-size: 12px; font-weight: 700; color: #172b4d; margin-bottom: 12px }
#uhub-settings-panel .sp-check { display: flex; align-items: flex-start; gap: 8px; font-size: 12px; color: #172b4d; margin-bottom: 12px; cursor: pointer; line-height: 1.4 }
#uhub-settings-panel .sp-check input { margin: 1px 0 0; accent-color: var(--uhub-accent); flex: 0 0 auto }
#uhub-settings-panel .sp-check > span { flex: 1 1 auto; min-width: 0 }
#uhub-settings-panel .sp-check input:disabled + span, #uhub-settings-panel input[type="range"]:disabled { opacity: 0.45 }
#uhub-settings-panel .sp-status { margin-top: 10px; font-size: 11px; color: var(--uhub-text-muted); line-height: 1.4 }
/* Ajustes: mesmo visual do painel "Detalhes da issue" (cabecalho, secoes com titulo em caixa alta, campos e dicas) */
#uhub-settings-panel { width: 360px }
#uhub-settings-panel .sp-header { padding: 12px 18px }
#uhub-settings-panel .sp-header strong { font-size: 13px; font-weight: 700; color: #172b4d }
#uhub-settings-panel .sp-body { padding: 0 }
#uhub-settings-panel .sp-warning { margin: 12px 18px 0 }
#uhub-settings-panel .sp-section { margin: 0; padding: 14px 18px; border-top: 1px solid #ebecf0 }
#uhub-settings-panel .sp-warning + .sp-section { border-top: 0 }
#uhub-settings-panel .sp-section-title { display: flex; align-items: center; gap: 6px; margin: 0 0 12px; font-size: 11px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--uhub-text-muted) }
#uhub-settings-panel .sp-section-title .sp-beta-tag { margin-left: 0 }
#uhub-settings-panel .sp-field { margin-bottom: 14px }
#uhub-settings-panel .sp-check { margin-bottom: 10px }
#uhub-settings-panel .sp-section > :last-child { margin-bottom: 0 }
#uhub-settings-panel .sp-footer { background: var(--uhub-bg-subtle) }
#uhub-settings-panel .sp-footer .sp-reset { background: var(--uhub-bg) }
/* Ajustes: so 2 tamanhos de texto (14 e 11), botoes com no minimo 30px, painel de 400px */
#uhub-settings-panel { width: 400px; border-radius: 6px }
#uhub-settings-panel :where(*) { font-size: 11px !important }
#uhub-settings-panel .sp-header { padding: 12px 20px; gap: 8px }
#uhub-settings-panel .sp-header strong { font-size: 14px !important; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em }
#uhub-settings-panel .sp-header strong span { font-size: 11px !important; letter-spacing: 0; text-transform: none; margin-left: 6px }
#uhub-settings-panel .sp-header button { width: 30px; height: 30px; margin-right: -6px; display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto }
#uhub-settings-panel .sp-section { padding: 16px 20px }
#uhub-settings-panel .sp-section-title { margin: 0 0 12px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #172b4d }
#uhub-settings-panel .sp-field { margin-bottom: 16px }
#uhub-settings-panel .sp-field label, #uhub-settings-panel .sp-field label > span, #uhub-settings-panel .sp-check, #uhub-settings-panel .sp-check > span, #uhub-settings-panel .sp-field .sp-val { font-size: 14px !important }
#uhub-settings-panel .sp-field label { font-weight: 500; min-height: 20px; margin-bottom: 8px; gap: 8px }
#uhub-settings-panel .sp-field .sp-val { font-weight: 700 }
#uhub-settings-panel .sp-check { gap: 10px; margin-bottom: 12px; line-height: 1.4 }
#uhub-settings-panel .sp-check input { width: 16px; height: 16px; margin: 2px 0 0 }
#uhub-settings-panel .sp-field input[type="range"] { height: 20px; margin: 0 }
#uhub-settings-panel .sp-field .sp-hint, #uhub-settings-panel .sp-section > .sp-hint { margin-top: 6px; line-height: 1.45 }
#uhub-settings-panel .sp-warning { margin: 12px 20px 0; padding: 8px 12px; line-height: 1.45 }
#uhub-settings-panel .sp-reset { min-height: 30px; box-sizing: border-box; padding: 0 12px; display: inline-flex; align-items: center; justify-content: center; font-weight: 400; text-transform: none; letter-spacing: normal; color: #172b4d }
#uhub-settings-panel .sp-seg button { min-height: 30px; box-sizing: border-box; font-weight: 400; text-transform: none; letter-spacing: normal }
#uhub-settings-panel button:not(.sp-item-reset) { font-weight: 400 !important; text-transform: none !important; letter-spacing: normal !important }
#uhub-settings-panel .sp-item-reset { width: 30px; height: 30px; margin: -6px -8px -6px 0; border-radius: 4px }
/* Destaque de comentario recem-chegado */
@keyframes uhub-new-comment-flash { 0% { background-color: #fff4c2; box-shadow: inset 3px 0 0 #044099 }
70% { background-color: #fff9e0; box-shadow: inset 3px 0 0 #044099 }
100% { background-color: transparent; box-shadow: inset 3px 0 0 transparent }
 }
.uhub-new-comment { animation: uhub-new-comment-flash 6s ease-out 1; border-radius: 4px }
/* Botoes de copiar (titulo e chave da issue) */
.uhub-copy-btn { appearance: none; border: 0; background: transparent; cursor: pointer; padding: 0; margin: 0 0 0 6px; width: 26px; height: 26px; border-radius: 4px; color: var(--uhub-text-muted); display: inline-flex; align-items: center; justify-content: center; vertical-align: middle; flex: 0 0 auto }
.uhub-copy-btn:hover { background: rgba(9, 30, 66, 0.08); color: #172b4d }
.uhub-copy-btn.uhub-copied { color: #00875a }
#uhub-copy-key { width: 20px; height: 20px; margin-left: 4px }
/* Copiar chave/link: so com o mouse sobre a trilha; copiar titulo: so com o mouse sobre o titulo (ou o proprio botao). O espaco fica reservado (nada pula) e o teclado continua alcancando (focus-within). Sem mouse (touch), ficam sempre visiveis */
:is(#uhub-copy-key, #uhub-copy-key-link, #uhub-copy-summary) { transition: opacity 0.12s ease }
@media (hover: hover) {
  html.uhub-wide header#stalker .aui-nav-breadcrumbs:not(:hover):not(:has(:is(#uhub-copy-key, #uhub-copy-key-link):focus-visible)) :is(#uhub-copy-key, #uhub-copy-key-link) { opacity: 0; pointer-events: none }
  /* Copiar titulo: a zona de hover e a linha inteira do titulo (titulo + vao + botao), fora da trilha. Sem pointer-events: none, que apagava o botao no vao antes do mouse chegar; o sumico espera 0,25 s */
  html.uhub-wide header#stalker .aui-page-header-main:is(:not(:hover), :has(> :is(nav, ol):hover)):not(:has(> #uhub-copy-summary:focus-visible)) > #uhub-copy-summary { opacity: 0; transition-delay: 0.25s }
  @media (prefers-reduced-motion: reduce) { #uhub-copy-summary { transition-duration: 0s !important } }
}
/* Dica de ouro do Jira (pressione m para comentar): removida */
.hint-container.overflow-ellipsis { display: none !important }
/* Copiar link do comentario: ao lado do "Responder" (ou da data) */
.action-details .uhub-cmt-copy { width: 20px; height: 20px; margin: 0 0 0 4px; vertical-align: middle; position: relative; top: -0.1em }
.action-details .uhub-cmt-copy svg { width: 14px; height: 14px }
/* Imagens embutidas em comentarios: ao passar o mouse, crescem um pouco e ganham sombra suave (clique abre no Visualizador Beta) */
html.uhub-att .action-body .image-wrap img:not(.rendericon) { position: relative; cursor: pointer; border-radius: 3px; transition: transform 0.15s ease, box-shadow 0.15s ease }
html.uhub-att .action-body .image-wrap img:not(.rendericon):hover { transform: scale(1.06); z-index: 5; box-shadow: 0 6px 18px rgba(9, 30, 66, 0.35), 0 1px 4px rgba(9, 30, 66, 0.2) }
/* Folga lateral no corpo do comentario: o texto continua no mesmo lugar, mas a imagem ampliada e a sombra ganham espaco e nao sao cortadas pela borda invisivel do comentario */
#uhub-sidebar-scroll .action-body { padding-left: 20px !important; padding-right: 20px !important; margin-left: -20px !important; margin-right: -20px !important; overflow: visible !important }
/* Titulo + botao de copiar na mesma linha, centralizados verticalmente (flex no container do titulo; a trilha de navegacao ocupa a linha de cima) */
html.uhub-wide header#stalker .aui-page-header-main { display: flex !important; flex-wrap: wrap; align-items: center }
html.uhub-wide header#stalker .aui-page-header-main > nav, html.uhub-wide header#stalker .aui-page-header-main > ol { flex: 1 0 100% }
/* Titulo: a MESMA caixa lendo e editando. Ocupa a linha toda nos dois estados (copiar fica na borda direita); h2 e campo de edicao com fonte, altura de linha, espacamento e borda identicos (borda transparente na leitura); o recuo de -7px alinha o texto a borda da faixa e a trilha. Ao abrir a edicao, a altura de antes fica reservada (--uhub-sum-h, guardada em sumFreeze): nada abaixo sobe nem desce */
html.uhub-wide header#stalker #summary-val { --uhub-sum-fs: 24px; --uhub-sum-lh: 28px; position: relative; box-sizing: border-box; margin: 0 0 0 -7px !important; padding: 0 !important; border: 0 !important; background: transparent !important }
/* Largura inicial = linha inteira menos o copiar (26px + 2px): nao cabe ao lado da trilha, entao sempre desce para a linha de baixo e ocupa ela toda, lendo ou editando. (Com largura inicial 0 ele "cabia" no fim da linha da trilha e ficava esmagado) */
html.uhub-wide header#stalker .aui-page-header-main > #summary-val, html.uhub-wide header#stalker .aui-page-header-main > #summary-val.active { flex: 1 1 calc(100% - 28px) !important; min-width: 0; max-width: none !important }
html.uhub-wide header#stalker #summary-val > :is(h1, h2), html.uhub-wide header#stalker #summary-val input#summary { display: block; width: 100% !important; max-width: none !important; box-sizing: border-box !important; margin: 0 !important; padding: 2px 6px !important; border-width: 1px !important; border-style: solid !important; border-color: transparent; border-radius: 3px; font-family: inherit !important; font-size: var(--uhub-sum-fs) !important; line-height: var(--uhub-sum-lh) !important; font-weight: 500 !important; letter-spacing: normal !important; color: #172b4d }
html.uhub-wide header#stalker #summary-val input#summary { height: calc(var(--uhub-sum-lh) + 6px) !important; border-color: var(--uhub-border); background: #ffffff; box-shadow: none; outline: none }
html.uhub-wide header#stalker #summary-val input#summary:focus { border-color: #4c9aff }
html.uhub-wide header#stalker #summary-val.inactive:hover > :is(h1, h2) { background: rgba(9, 30, 66, 0.06) }
html.uhub-wide header#stalker #summary-val :is(form.aui, .inline-edit-fields, .field-group) { margin: 0 !important; padding: 0 !important; width: 100% !important; max-width: none !important; min-height: 0 !important }
html.uhub-wide header#stalker #summary-val.active { min-height: var(--uhub-sum-h, auto); z-index: 20 }
/* Lapis de edicao: invisivel e fora do layout (clicar no texto ja edita). Continua focavel pelo teclado (Tab + Enter); o contorno aparece no proprio titulo */
html.uhub-wide header#stalker #summary-val.inactive > .overlay-icon { position: absolute !important; width: 1px !important; height: 1px !important; margin: -1px !important; padding: 0 !important; overflow: hidden !important; clip-path: inset(50%) !important; white-space: nowrap; border: 0 !important; opacity: 0 }
html.uhub-wide header#stalker #summary-val.inactive > :is(h1, h2) { cursor: text }
html.uhub-wide header#stalker #summary-val.inactive:has(> .overlay-icon:focus-visible) > :is(h1, h2) { box-shadow: 0 0 0 2px #4c9aff }
/* Indicador de "salvando": por cima do campo, na borda direita, sem empurrar o texto */
html.uhub-wide header#stalker #summary-val .overlay-icon.throbber { position: absolute !important; top: 50%; right: 8px; margin: -8px 0 0 !important; float: none !important }
html.uhub-wide header#stalker #summary-val .save-options { z-index: 21 }
/* Salvar/Cancelar do titulo: presos logo abaixo do campo de texto, e nao do bloco inteiro (que guarda a altura de antes da edicao em --uhub-sum-h) */
html.uhub-wide header#stalker #summary-val.active form.aui { position: relative !important }
html.uhub-wide header#stalker #summary-val.active form.aui .save-options { top: 100% !important; bottom: auto !important }
/* Titulo: quebra so entre palavras, com linhas equilibradas (sem palavra solitaria na ultima linha); nome muito longo sem espaco quebra em vez de vazar */
html.uhub-wide header#stalker #summary-val { text-wrap: pretty; overflow-wrap: break-word }
/* Botoes Fixar e reacoes de cada comentario: o Jira os monta por ultimo; o espaco ja fica reservado para nada pular */
html.uhub-wide .action-links.action-comment-actions { min-height: 24px }
html.uhub-wide .action-links.action-comment-actions > jira-comment-pins { display: inline-block; vertical-align: middle; min-width: 36px; min-height: 20px }
html.uhub-wide .action-links.action-comment-actions > jira-comment-reactions { display: inline-block; vertical-align: middle; min-width: 24px; min-height: 24px }
#summary-val + #uhub-copy-summary { margin-left: 2px }
/* "Responder" em cada comentario */
.uhub-reply-btn { appearance: none; border: 0; background: #044099; color: #ffffff; padding: 0 9px; margin: 0 0 0 8px; border-radius: 10px; cursor: pointer; font: inherit; font-size: inherit; font-weight: 400; line-height: 1.5; display: inline-flex; align-items: center; gap: 4px; vertical-align: -0.15em; white-space: nowrap }
.uhub-reply-btn:hover { background: #0052cc }
.uhub-reply-btn svg { flex: 0 0 auto }
.uhub-reply-btn.uhub-reply-done { background: #00875a }
/* Responder e copiar link: so aparecem com o mouse sobre o comentario (sempre visiveis em telas sem mouse) */
@media (hover: hover) { #uhub-sidebar-scroll .activity-comment:not(:hover):not(:focus-within) :is(.uhub-reply-btn, .uhub-cmt-copy) { opacity: 0; pointer-events: none } }
#uhub-sidebar-scroll .activity-comment :is(.uhub-reply-btn, .uhub-cmt-copy) { transition: opacity 0.12s ease }
/* Editor "velado" durante conversoes internas (evita piscar) */
#addcomment.uhub-editor-veil .wiki-edit-content, #addcomment.uhub-editor-veil .rte-container, #addcomment.uhub-editor-veil textarea#comment { opacity: 0 !important }
/* Campo de comentario abrindo em segundo plano: altura final ja reservada (medida da ultima vez) e conteudo velado ate o editor ficar pronto */
#addcomment.uhub-pinned-footer { min-height: min(var(--uhub-ac-ready-h, 0px), 60vh) !important; scrollbar-gutter: stable }
#addcomment.uhub-ac-pre > :not(#uhub-ac-stub):not(#uhub-ac-shell) { visibility: hidden !important; opacity: 0 !important; pointer-events: none !important }
/* Ate o editor ficar pronto (uhub-ac-live) so aparece a moldura #uhub-ac-stub, no tamanho final do campo: sem botao "Comentar" nem espaco em branco. A moldura ja aceita texto, que entra no editor quando ele fica pronto */
#addcomment.uhub-pinned-footer:not(.uhub-ac-live) { min-height: min(var(--uhub-ac-ready-h, 160px), 60vh) !important }
/* transparencia total: o editor do Jira nao consegue reexibir partes internas (visibility deixava vazar a barra de ferramentas) */
#addcomment.uhub-pinned-footer:not(.uhub-ac-live) > :not(#uhub-ac-stub):not(#uhub-ac-shell) { visibility: hidden !important; opacity: 0 !important; pointer-events: none !important }
#addcomment.uhub-pinned-footer > #uhub-ac-stub { position: absolute; top: 10px; right: 14px; bottom: 10px; left: 14px; width: auto; height: auto; box-sizing: border-box; margin: 0; padding: 8px 10px; resize: none; border: 1px solid var(--uhub-border); border-radius: 3px; background: #ffffff; font: inherit; font-size: 14px; line-height: 1.43; color: #172b4d; visibility: visible !important; z-index: 2 }
#addcomment.uhub-pinned-footer > #uhub-ac-stub:focus { outline: none; border-color: #4c9aff; box-shadow: 0 0 0 1px #4c9aff }
#addcomment.uhub-pinned-footer > #uhub-ac-stub::placeholder { color: var(--uhub-text-muted) }
#addcomment.uhub-ac-live > #uhub-ac-stub { display: none !important }
/* Texto-guia do Jira ("Adicione um comentario...") por cima da area de escrita vazia, campo fechado ou aberto */
#addcomment > #uhub-ac-ph { position: absolute; box-sizing: border-box; margin: 0; padding: 0; color: var(--uhub-text-muted); font-family: inherit; pointer-events: none; user-select: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; z-index: 3 }
#addcomment > #uhub-ac-ph[hidden], #addcomment.uhub-editor-veil > #uhub-ac-ph { display: none !important }

/* Esqueleto do editor feito so com elementos do script (nenhuma classe do Jira), nas medidas guardadas do editor real */
#addcomment > #uhub-ac-shell { position: absolute; inset: 0; pointer-events: none; z-index: 1 }
#uhub-ac-shell .uhub-sk { position: absolute; box-sizing: border-box; border-radius: 3px; margin: 0 }
#uhub-ac-shell .uhub-sk-bar, #uhub-ac-shell .uhub-sk-tabs { background: #f4f5f7 }
#uhub-ac-shell .uhub-sk-tool { background: #e4e6ea; transform: scale(0.55) }
#uhub-ac-shell .uhub-sk-area { background: #ffffff; border: 1px solid var(--uhub-border) }
#uhub-ac-shell .uhub-sk-btn { display: flex; align-items: center; justify-content: center; font: inherit; font-size: 14px; color: #42526e }
#uhub-ac-shell .uhub-sk-primary { background: #0052cc; color: #ffffff }
#uhub-ac-shell .uhub-sk-foto { border-radius: 50%; object-fit: cover; background: #dfe1e6 }
/* troca suave: o esqueleto esmaece enquanto o editor real surge no mesmo lugar */
#addcomment.uhub-ac-live > #uhub-ac-shell { animation: uhub-ac-out 0.16s ease-out forwards }
@keyframes uhub-ac-out { to { opacity: 0; visibility: hidden } }
#addcomment.uhub-ac-live > :not(#uhub-ac-shell):not(#uhub-ac-stub) { animation: uhub-ac-in 0.16s ease-out }
@keyframes uhub-ac-in { from { opacity: 0 } }
/* Rotulo "Comentario" do campo de novo comentario: removido junto com o espaco */
#addcomment form#issue-comment-add .field-group.aui-field-wikiedit > label { display: none !important }
/* Barras do editor so com o campo aberto (clique). Ficam montadas e prontas, so ocultas: aparecem na hora */
#addcomment.uhub-ac-live:not(.uhub-ac-open) :is(.wiki-edit-toolbar, .save-options.wiki-button-bar, .editor-toggle-tabs) { display: none !important }
/* aberto: empurra a lista para baixo (o espaco reservado acompanha a altura real do campo); sombra leve separa o campo da lista */
#addcomment.uhub-pinned-footer.uhub-ac-open { box-shadow: 0 10px 18px -10px rgba(9, 30, 66, 0.35) !important }
/* Barra de status do editor (rodape do TinyMCE): removida em todos os editores */
html.uhub-wide .tox .tox-statusbar { display: none !important }
/* Campo fechado: altura FIXA (nada montado por baixo consegue mudar o tamanho na tela) e area de escrita de 40 px, ja durante a montagem escondida */
/* overflow: clip corta sem permitir rolagem: o foco que o Jira da ao editor oculto rolava o campo 42 px por dentro e a foto ficava fora do lugar */
/* depois de enviar, o Jira fecha o formulario antes do script tirar a marca de aberto: ja vale a altura do campo fechado (antes passava por 76 px num quadro) */
#addcomment.uhub-pinned-footer:not(.uhub-ac-open), #addcomment.uhub-pinned-footer.uhub-ac-live.uhub-ac-open:not(.active) { height: var(--uhub-ac-closed-h, 68px) !important; min-height: 0 !important; overflow: clip !important }
/* campo aberto: a lista desce junto mesmo rolada (sem isso o navegador compensava a rolagem e o campo cobria os comentarios) */
html:has(#addcomment.uhub-pinned-footer.uhub-ac-open) #uhub-sidebar-scroll { overflow-anchor: none }
/* Clique durante o carregamento: o campo ja abre no tamanho medido do editor aberto, com o esqueleto das barras; o editor real assume o lugar sem mudar a altura */
#addcomment.uhub-pinned-footer.uhub-ac-open:not(.uhub-ac-live) { height: var(--uhub-ac-open-h, auto) !important; min-height: 0 !important; overflow: clip !important }
#addcomment.uhub-pinned-footer > #uhub-ac-stub { min-height: 0 !important; max-height: none !important }
#addcomment.uhub-pinned-footer:not(.uhub-ac-open) :is(.tox.tox-tinymce, rich-editor) { height: 40px !important; min-height: 0 !important; max-height: 40px !important }
#addcomment.uhub-pinned-footer:not(.uhub-ac-open) .tox .tox-edit-area__iframe { height: 40px !important }
#addcomment.uhub-pinned-footer:not(.uhub-ac-open) textarea#comment { height: 40px !important; min-height: 0 !important; max-height: 40px !important }
#addcomment.uhub-pinned-footer:not(.uhub-ac-open) :is(.wiki-edit-content, .rte-container) { height: auto !important; min-height: 0 !important }
/* caixa do carregamento sem medidas guardadas: mesma posicao e tamanho do editor fechado */
#addcomment.uhub-pinned-footer > #uhub-ac-stub:not(.uhub-ac-stub-shell) { top: 18px; bottom: auto; left: 65px; right: 31px; height: 40px }
#addcomment.uhub-pinned-footer:not(.uhub-ac-live) { cursor: text }
#addcomment.uhub-pinned-footer > #uhub-ac-stub.uhub-ac-stub-shell { border: 0 !important; background: transparent !important; box-shadow: none !important; border-radius: 0 }

/* Janela de editar comentario: invisivel do clique em Editar ate o editor ficar pronto e parado (o fundo escuro do Jira aparece na hora). Transparencia total em vez de visibility, que o Jira conseguia reexibir. Seguranca no JS: aparece sozinha em ate 7 s */
html.uhub-wide.uhub-ec-opening section#edit-comment { opacity: 0 !important; pointer-events: none !important }
/* Janela de editar comentario do tamanho do conteudo: centralizada, cresce ate a altura da tela (menos 40 px) e so o miolo rola dali em diante; titulo e botoes sempre visiveis. Vale ja enquanto esta velada, entao nasce no tamanho final */
html.uhub-wide section#edit-comment.aui-dialog2 { position: fixed !important; inset: 0 !important; margin: auto !important; max-width: calc(100vw - 32px) !important; height: fit-content !important; min-height: 0 !important; max-height: calc(100vh - 40px) !important; display: flex !important; flex-direction: column !important; box-sizing: border-box !important }
html.uhub-wide section#edit-comment.aui-dialog2 > :is(.aui-dialog2-header, .aui-dialog2-footer) { flex: 0 0 auto !important }
html.uhub-wide section#edit-comment.aui-dialog2 > .aui-dialog2-content { flex: 0 1 auto !important; height: auto !important; min-height: 0 !important; max-height: none !important; overflow-y: auto !important; overscroll-behavior: contain }
/* O Jira fixa 470 px no formulario (o conteudo soma ~333): volta ao tamanho do conteudo; a mascara de arrastar anexo acompanha a caixa em vez de esticar a rolagem */
html.uhub-wide section#edit-comment :is(.jira-dialog-content, form.aui, .form-body) { height: auto !important; min-height: 0 !important; max-height: none !important; overflow: visible !important }
html.uhub-wide section#edit-comment .attach-files-drop-zone__dragover-mask { top: 0 !important; bottom: 0 !important; height: auto !important }
/* Editar comentario no lugar: o formulario do Jira entra no proprio comentario; o texto original some so enquanto edita */
html.uhub-wide .activity-comment.uhub-ie-on > .twixi-wrap.verbose > .action-body { display: none !important }
html.uhub-wide .uhub-ie { position: relative; box-sizing: border-box; min-width: 0; max-width: 100%; margin: 4px 0 8px }
/* ate o editor ficar pronto: altura prevista reservada, editor invisivel por baixo e esqueleto nas medidas aprendidas do editor real */
html.uhub-wide .uhub-ie:not(.uhub-ie-ready) { overflow: clip }
html.uhub-wide .uhub-ie:not(.uhub-ie-ready) > form { opacity: 0 !important; pointer-events: none !important }
html.uhub-wide .uhub-ie > .uhub-ie-sk { position: absolute; inset: 0; z-index: 1; pointer-events: none }
html.uhub-wide .uhub-ie.uhub-ie-ready > .uhub-ie-sk { display: none !important }
.uhub-ie-sk > i { position: absolute; left: 0; right: 0; box-sizing: border-box; border-radius: 3px; background: #f4f5f7 }
.uhub-ie-sk > .sk-bar { top: 0; height: max(0px, calc(var(--uhub-ie-tb, 40px) - 6px)) }
.uhub-ie-sk > .sk-area { top: var(--uhub-ie-tb, 42px); height: var(--uhub-ie-edh, 239px); border: 1px solid var(--uhub-border); background: #ffffff }
.uhub-ie-sk > .sk-opts { top: calc(var(--uhub-ie-tb, 42px) + var(--uhub-ie-edh, 239px) + 6px); height: 30px }
.uhub-ie-sk > .sk-btn { top: auto; bottom: 0; left: auto; height: 30px }
.uhub-ie-sk > .sk-save { right: 86px; width: 72px; background: #dfe1e6 }
.uhub-ie-sk > .sk-cancel { right: 0; width: 78px }
@media (prefers-reduced-motion: no-preference) { html.uhub-wide .uhub-ie.uhub-ie-ready > form { animation: uhub-ie-in 0.12s ease-out } }
@keyframes uhub-ie-in { from { opacity: 0 } }
/* moldura laranja de "solte o arquivo" do Jira: na janela ela fica oculta; dentro do comentario ficava sempre visivel */
html.uhub-wide .uhub-ie .attach-files-drop-zone__dragover-mask { display: none !important }
/* Ao montar a edicao no lugar, o Jira marca a lista de comentarios como area de soltar anexos (borda tracejada + 7 px de recuo, que encolhiam a coluna): neutralizado ja no primeiro quadro */
html.uhub-wide #activitymodule > .mod-content.issue-drop-zone { border: 0 !important; padding: 0 !important; border-radius: 0 !important }
/* Altura da area de escrita definida pelo script (--uhub-ie-edh): o ajuste automatico do Jira nao muda mais o tamanho depois de aparecer */
html.uhub-wide .uhub-ie .tox.tox-tinymce { height: var(--uhub-ie-edh, 239px) !important; min-height: 0 !important; max-height: none !important }
html.uhub-wide .uhub-ie:has(.editor-toggle-tabs li.aui-nav-selected[data-mode="source"]) textarea[name="comment"] { height: var(--uhub-ie-edh, 239px) !important; min-height: 0 !important; max-height: none !important; resize: none !important; box-sizing: border-box !important; overflow-y: auto !important }
/* Alca de altura na borda de baixo do editor: arrastar, setas do teclado; duplo clique volta ao automatico */
html.uhub-wide .uhub-ie > .uhub-ie-grip { position: absolute; left: 0; right: 0; top: calc(var(--uhub-ie-tb, 42px) + var(--uhub-ie-edh, 239px) - 5px); height: 10px; cursor: ns-resize; touch-action: none; z-index: 3; outline: none }
.uhub-ie-grip::after { content: ""; position: absolute; left: 50%; top: 3px; width: 36px; height: 4px; margin-left: -18px; border-radius: 2px; background: #c1c7d0; opacity: 0; transition: opacity 0.12s ease }
.uhub-ie:hover > .uhub-ie-grip::after, .uhub-ie-grip:focus-visible::after, .uhub-ie-grip.uhub-dragging::after { opacity: 1 }
.uhub-ie-grip:hover::after, .uhub-ie-grip.uhub-dragging::after { background: #0052cc }
.uhub-ie-grip:focus-visible::after { background: #4c9aff; box-shadow: 0 0 0 2px #4c9aff }
@media (hover: none) { .uhub-ie-grip::after { opacity: 1 } }
@media (prefers-reduced-motion: reduce) { .uhub-ie-grip::after { transition: none } }
html.uhub-ie-resizing, html.uhub-ie-resizing * { cursor: ns-resize !important; user-select: none !important }
html.uhub-ie-resizing .uhub-ie iframe { pointer-events: none !important }
/* Confirmacao dentro do comentario (descartar / conflito): cobre a barra de botoes por cima, sem deslocar nada */
html.uhub-wide .uhub-ie > .uhub-ie-ask { position: absolute; left: 0; right: 0; bottom: 0; min-height: 32px; z-index: 4; display: flex; align-items: center; justify-content: flex-end; gap: 8px; box-sizing: border-box; padding: 1px 0; background: var(--uhub-bg, #ffffff) }
.uhub-ie-ask > .uhub-ie-ask-msg { flex: 1 1 auto; min-width: 0; font-size: 14px; font-weight: 600; line-height: 20px; color: #172b4d; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden }
.uhub-ie-ask > .aui-button { flex: 0 0 auto; margin: 0 !important; min-height: 30px }
/* so o editor, a visibilidade e os botoes: titulo, autor, data, anexar e dica de atalho ficam de fora */
html.uhub-wide .uhub-ie :is(.dialog-title, .form-body > h2, .jira-attachment-field, .form-body > fieldset > legend, .form-body > fieldset > .field-group:not(.aui-field-wikiedit), .aui-field-wikiedit > label, #comment-edit-hint) { display: none !important }
html.uhub-wide .uhub-ie :is(form.aui, .form-body, .form-body > fieldset, .field-group.aui-field-wikiedit) { margin: 0 !important; padding: 0 !important; border: 0 !important; min-width: 0; width: auto !important; max-width: none !important; height: auto !important; min-height: 0 !important; overflow: visible !important }
html.uhub-wide .uhub-ie :is(.jira-wikifield, .wiki-edit, .wiki-edit-content) { width: 100% !important; max-width: 100% !important; box-sizing: border-box }
html.uhub-wide .uhub-ie :is(.tox.tox-tinymce, textarea[name="comment"]) { max-width: 100% !important; box-sizing: border-box }
html.uhub-wide .uhub-ie .buttons-container.form-footer { display: flex; justify-content: flex-end; margin: 8px 0 0 !important; padding: 0 !important; border: 0 !important; background: transparent !important }
html.uhub-wide .uhub-ie .buttons-container .buttons { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; margin: 0 !important; padding: 0 !important; float: none !important }
html.uhub-wide .uhub-ie .buttons-container .buttons > .aui-button { margin: 0 !important; min-height: 30px }
html.uhub-wide .uhub-ie.uhub-ie-saving > form { opacity: 0.6; pointer-events: none }
html.uhub-wide .activity-comment a.uhub-ie-active { font-weight: 600 }

/* Anexos: largura total (abaixo do conteudo E dos metadados) */
html.uhub-wide .aui-group.issue-body::before, html.uhub-wide .aui-group.issue-body::after { display: none !important; content: none !important }
html.uhub-wide .aui-group.issue-body > #attachmentmodule { grid-column: 1 / -1; min-width: 0; margin-top: 0 }
/* Grade de anexos responsiva com tamanho ajustavel (--uhub-att-w) */
html.uhub-att #attachmentmodule #attachment_thumbnails { display: flex !important; flex-wrap: wrap; gap: 14px; float: none !important; width: 100% !important }
html.uhub-att #attachmentmodule #attachment_thumbnails::after { display: none !important }
/* Envio: barras de progresso e anexos recem-enviados do lote ficam em primeiro (so visual). Ao fim do lote, o script os coloca na ordem do menu do Jira */
html.uhub-att #attachmentmodule #attachment_thumbnails > :is(.attachments-upload-progress-bar, li.uhub-att-justup) { order: -1 }
/* Contador da selecao com largura reservada: "2 selecionados" -> "1 selecionado" nao empurra mais o cabecalho */
#attachmentmodule_heading .uhub-att-selcount { display: inline-block; min-width: 8.6em }
/* Fim do envio: o anexo que acabou de chegar fica em primeiro ate o script coloca-lo na ordem configurada (sem 1 quadro no lugar escolhido pelo Jira) */
html.uhub-att #attachmentmodule #attachment_thumbnails[data-uhub-up] > li.attachment-content:not([data-uhub-att]) { order: -1 }
/* Area de soltar: o Jira monta o texto "Solte os arquivos..." depois (e duas vezes) e a area ia a 34 px empurrando os anexos. Altura final reservada desde o HTML, com ou sem as classes do Jira */
html.uhub-att #attachmentmodule > .mod-content > [duitype$="AttachmentsDropZone"] { min-height: 34px; box-sizing: border-box }
/* Area de anexos antes do Jira montar o arrastar arquivos (~5 s): borda, espaco interno, area de soltar (34 px) e respiro da lista ja nas medidas que o Jira aplica depois. So CSS e so enquanto a classe do Jira nao chega; com ela, vale o visual do proprio Jira (inclusive ao arrastar) */
html.uhub-att #attachmentmodule > .mod-content:not(.issue-drop-zone) { border: 1px dashed rgb(117, 129, 149); padding: 7px 7px 7px 20px }
html.uhub-att #attachmentmodule > .mod-content:not(.issue-drop-zone) > #attachment_thumbnails { margin-top: 5px }
html.uhub-att #attachmentmodule > .mod-content:not(:has(> [duitype$="AttachmentsDropZone"]))::before { content: ''; display: block; height: 34px }
/* Recuo de 10 px da area de anexos: o Jira so poe a classe issue-drop-zone (que traz o recuo) ao montar o arrastar arquivos, ~5 s depois; anexos andavam para o lado e um quebrava de linha. Vale desde o inicio, com ou sem a classe */
html.uhub-att #attachmentmodule > .mod-content { margin-left: 10px !important }
/* Anexo subindo: mesmo tamanho dos outros cards (largura, altura da miniatura e area do nome), barra de progresso dentro do card; o anexo pronto entra no mesmo lugar */
html.uhub-att #attachmentmodule #attachment_thumbnails > .attachments-upload-progress-bar { float: none !important; flex: 0 0 auto; width: var(--uhub-att-w) !important; max-width: 100%; height: auto !important; min-height: 0 !important; margin: 0 !important; position: relative; box-sizing: border-box }
html.uhub-att-prop.uhub-att #attachmentmodule #attachment_thumbnails > .attachments-upload-progress-bar:not(:has(.upload-progress-bar__thumbnail_image)) { width: calc(var(--uhub-att-w) * 0.725 + 2px) !important }
html.uhub-att #attachmentmodule #attachment_thumbnails > .attachments-upload-progress-bar > .upload-progress-bar__thumbnail { position: relative; display: flex; align-items: center; justify-content: center; width: 100% !important; height: calc(var(--uhub-att-w) * 0.725) !important; margin: 0 !important; box-sizing: border-box; overflow: hidden }
html.uhub-att #attachmentmodule #attachment_thumbnails > .attachments-upload-progress-bar > .upload-progress-bar__thumbnail > img { width: 100% !important; height: 100% !important; max-width: none !important; max-height: none !important; object-fit: contain }
html.uhub-att #attachmentmodule #attachment_thumbnails > .attachments-upload-progress-bar .upload-progress-bar__progress-bar { position: absolute !important; left: 8px; right: 8px; bottom: 8px; top: auto !important; width: auto !important; margin: 0 !important; z-index: 1 }
html.uhub-att #attachmentmodule #attachment_thumbnails > .attachments-upload-progress-bar > dl { width: auto !important; margin: 5px 8px !important; height: auto !important; min-height: 42px; overflow: hidden }
/* Nome, tamanho e Cancelar do anexo subindo: o Jira posiciona cada linha para o card estreito original e os textos se sobrepunham. Mesma montagem dos anexos prontos: nome em cima (ate 3 linhas), tamanho e Cancelar embaixo */
html.uhub-att #attachmentmodule #attachment_thumbnails > .attachments-upload-progress-bar > dl { position: static !important; display: flex !important; flex-wrap: wrap; justify-content: space-between; align-items: baseline; column-gap: 8px; row-gap: 0 }
html.uhub-att #attachmentmodule #attachment_thumbnails > .attachments-upload-progress-bar > dl > :is(dt, dd) { position: static !important; float: none !important; inset: auto !important; margin: 0 !important; padding: 0 !important; width: auto !important; max-width: 100% !important; height: auto !important; min-height: 0 !important; line-height: 1.43 !important; text-indent: 0 !important; letter-spacing: normal !important; transform: none !important; box-sizing: border-box }
html.uhub-att #attachmentmodule #attachment_thumbnails > .attachments-upload-progress-bar > dl > dt { flex: 1 0 100% !important; order: 0; min-width: 0 }
html.uhub-att #attachmentmodule #attachment_thumbnails > .attachments-upload-progress-bar > dl > dt .upload-progress-bar__file-name { position: static !important; display: -webkit-box !important; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; width: auto !important; max-width: 100% !important; max-height: 3lh; overflow: hidden; white-space: normal !important; overflow-wrap: anywhere; word-break: break-word; text-overflow: ellipsis }
html.uhub-att #attachmentmodule #attachment_thumbnails > .attachments-upload-progress-bar > dl > dd { white-space: nowrap; text-align: left !important }
html.uhub-att #attachmentmodule #attachment_thumbnails > .attachments-upload-progress-bar > dl > dd.upload-progress-bar__file-size { order: 1 }
html.uhub-att #attachmentmodule #attachment_thumbnails > .attachments-upload-progress-bar > dl > dd.upload-progress-bar__upload-control { order: 2; margin-left: auto !important; cursor: pointer }
html.uhub-att #attachmentmodule #attachment_thumbnails > .attachments-upload-progress-bar > dl > dd.upload-progress-bar__error-message { order: 3; flex: 1 0 100%; white-space: normal }
html.uhub-att #attachmentmodule #attachment_thumbnails > .attachments-upload-progress-bar > dl > dd.upload-progress-bar__error-message:empty, html.uhub-att #attachmentmodule #attachment_thumbnails > .attachments-upload-progress-bar > dl > dd.attachment-date { display: none !important }
/* Cabecalho de Anexos: quando o Jira redesenha o modulo (fim do envio), os controles do script voltam um quadro depois e a linha crescia de 21 para 24 px, empurrando os anexos 3 px. Altura final ja reservada */
html.uhub-att #attachmentmodule_heading > ul.ops { min-height: 24px; box-sizing: border-box }
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content { float: none !important; flex: 0 0 auto; width: var(--uhub-att-w) !important; max-width: 100%; height: auto !important; margin: 0 !important; position: relative; box-sizing: border-box }
html.uhub-att-prop.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content[data-uhub-aspect] { width: clamp(max(140px, calc(var(--uhub-att-w) * 0.4)), calc(var(--uhub-att-w) * 0.725 * var(--uhub-aspect) + 2px), var(--uhub-att-w)) !important }
html.uhub-att-prop.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content:not([data-attachment-type="image"]) { width: calc(var(--uhub-att-w) * 0.725 + 2px) !important }
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content .attachment-thumb { width: 100% !important; height: calc(var(--uhub-att-w) * 0.725) !important; box-sizing: border-box; overflow: hidden }
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content .attachment-thumb a { display: flex; align-items: center; justify-content: center; width: 100%; height: 100% }
/* Imagem sempre na caixa inteira (contain): a miniatura do Jira (200 px) e a original entram no mesmo tamanho, entao a troca nao faz a imagem crescer */
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content .attachment-thumb img { max-width: 100% !important; max-height: 100% !important; width: auto; height: auto; object-fit: contain }
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content .attachment-thumb img.attachment-thumb-img { width: 100% !important; height: 100% !important; max-width: none !important; max-height: none !important; object-fit: contain }
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content dl { width: auto !important; margin: 5px 8px !important; height: auto !important; min-height: 42px; overflow: hidden }
/* O titulo ocupa no maximo a largura do anexo — assim o botao nativo de excluir (lixeira, no canto direito, ao passar o mouse) fica sempre visivel */
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content dl dt { float: none !important; width: 100% !important; max-width: 100% !important; box-sizing: border-box; position: static !important }
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content dl { position: static !important; display: flex !important; flex-wrap: wrap; justify-content: space-between; align-items: baseline; column-gap: 8px; row-gap: 0 }
/* titulo em cima (ate 3 linhas); data e tamanho na linha de baixo, quebrando juntos de forma previsivel quando o anexo e estreito */
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content dl > dt { flex: 1 0 100% !important; order: 0 }
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content dl > dd { float: none !important; margin: 0 !important; padding: 0 !important; width: auto !important; white-space: nowrap; text-align: left !important }
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content dl > dd.attachment-date { order: 1 }
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content dl > dd.attachment-size { order: 2 }
/* Titulo do anexo: ate 2 linhas (quebra em qualquer ponto do nome) */
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content dl .attachment-title { display: -webkit-box !important; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; width: auto !important; max-width: 100% !important; white-space: normal !important; height: auto !important; max-height: 3lh; overflow: hidden; overflow-wrap: anywhere; word-break: break-word; text-overflow: ellipsis; padding-right: 0 !important }
/* Controle de tamanho no cabecalho de Anexos */
#attachmentmodule_heading .uhub-att-li { display: inline-flex; align-items: center; gap: 6px; margin-right: 2px; height: 24px; font-size: 12px; color: var(--uhub-text-muted); transform: translateY(var(--uhub-att-dy, -3px)) }
#attachmentmodule_heading .uhub-att-reset svg, #attachmentmodule_heading .uhub-att-delall svg { width: 16px; height: 16px }
/* Sua foto ao lado do novo comentario */
#addcomment > .uhub-me-avatar { position: absolute; width: 32px; height: 32px; border-radius: 50%; object-fit: cover; box-shadow: 0 0 0 1px rgba(9, 30, 66, 0.13); background: #dfe1e6; pointer-events: auto; z-index: 1 }
#addcomment > .uhub-me-avatar[hidden] { display: none }
#attachmentmodule_heading .uhub-att-li input[type="range"] { width: 120px; accent-color: var(--uhub-accent); margin: 0 }
#attachmentmodule_heading .uhub-att-sign { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; flex: 0 0 auto; color: var(--ds-icon, #42526e) }
#uhub-att-tip { position: fixed; z-index: 2147483000; max-width: 280px; box-sizing: border-box; padding: 8px 10px; border-radius: 4px; background: #172b4d; color: #ffffff; font-size: 12px; line-height: 1.4; box-shadow: 0 4px 12px rgba(9, 30, 66, 0.3); pointer-events: none }
#uhub-att-tip[hidden] { display: none !important }
#attachmentmodule_heading .uhub-att-li .uhub-att-val { min-width: 66px; font-variant-numeric: tabular-nums }
#attachmentmodule_heading .uhub-att-reset { appearance: none; border: 0; background: transparent; width: 26px; height: 24px; padding: 0; border-radius: 3px; display: inline-flex; align-items: center; justify-content: center; color: var(--ds-icon, #42526e); cursor: pointer }
#attachmentmodule_heading .uhub-att-reset:hover { background: rgba(9, 30, 66, 0.08); color: #172b4d }
#attachmentmodule_heading .uhub-att-reset:disabled { opacity: 0.35; cursor: default; background: transparent }
#attachmentmodule_heading .uhub-att-delall { appearance: none; border: 0; background: transparent; width: 26px; height: 24px; padding: 0; margin-left: -2px; border-radius: 3px; display: inline-flex; align-items: center; justify-content: center; color: var(--ds-icon, #42526e); cursor: pointer }
#attachmentmodule_heading .uhub-att-delall:hover { background: #ffebe6; color: #bf2600 }
#attachmentmodule_heading .uhub-att-delall[hidden] { display: none }
/* Lixeira e Citar: sempre visiveis, sobre a miniatura (canto superior direito), com o mesmo estilo — nao ocupam espaco do titulo */
html.uhub-att #attachmentmodule #attachment_thumbnails .blender, html.uhub-att #attachmentmodule #attachment_thumbnails .blender-delete { display: none !important }
/* faixa branca do Jira cortava o titulo */
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-delete { position: absolute !important; top: 6px !important; right: 6px !important; left: auto !important; bottom: auto !important; margin: 0 !important; padding: 0 !important; width: auto !important; height: auto !important; background: none !important; z-index: 3 }
html.uhub-att #attachment_thumbnails { isolation: isolate }
html.uhub-wide:not(.uhub-narrow) header#stalker:has(.aui-dropdown2[aria-hidden="false"], .aui-dropdown2[open], .aui-dropdown2-trigger[aria-expanded="true"]), html.uhub-wide.uhub-narrow.uhub-comments-collapsed header#stalker:has(.aui-dropdown2[aria-hidden="false"], .aui-dropdown2[open], .aui-dropdown2-trigger[aria-expanded="true"]) { z-index: calc(var(--uhub-z, 500) + 150) !important }
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-delete a, html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-att-cite { clip: auto !important; position: static !important; box-sizing: border-box; width: 24px !important; height: 24px !important; margin: 0 !important; padding: 0 !important; overflow: visible !important; display: inline-flex !important; align-items: center; justify-content: center; border: 0; border-radius: 4px; background: rgba(255, 255, 255, 0.92) !important; box-shadow: 0 1px 3px rgba(9, 30, 66, 0.25); color: #42526e !important; cursor: pointer; opacity: 1 !important; visibility: visible !important }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-att-cite { position: absolute !important; top: 6px; right: 34px; z-index: 3 }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-att-rename { position: absolute; top: 6px; right: 62px; z-index: 3; box-sizing: border-box; width: 24px; height: 24px; margin: 0; padding: 0; display: inline-flex; align-items: center; justify-content: center; border: 0; border-radius: 4px; background: rgba(255, 255, 255, 0.92); box-shadow: 0 1px 3px rgba(9, 30, 66, 0.25); color: #42526e; cursor: pointer; transition: opacity 0.12s ease }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-att-rename:hover { background: #fff0b3; color: #7a4a00 }
html.uhub-att:not(.uhub-att-selecting) #attachmentmodule #attachment_thumbnails li.attachment-content:not(:hover):not(:focus-within) .uhub-att-rename { opacity: 0 !important; pointer-events: none !important }
html:not(.uhub-att) .uhub-att-rename { display: none !important }
#uhub-confirm-backdrop { z-index: 2147483000 !important }
#uhub-beta-viewer .bv-act-rn:not(:disabled):hover { background: #fff0b3 !important; color: #7a4a00 !important }
#uhub-beta-viewer .bv-act-dl:not(:disabled):hover { background: #e3fcef !important; color: #006644 !important }
#uhub-beta-viewer .bv-act-del:not(:disabled):hover { background: #ffebe6 !important; color: #bf2600 !important }
#uhub-beta-viewer .bv-act-rn:disabled, #uhub-beta-viewer .bv-act-del:disabled { opacity: 0.45; cursor: not-allowed }
#uhub-beta-viewer .bv-icon-btn.bv-ico { width: 28px; padding: 0 }
#uhub-beta-viewer .bv-act-cite:not(:disabled):hover { background: #deebff !important; border-color: #b3d4ff !important; color: #044099 !important }
#uhub-beta-viewer .bv-act-rn:not(:disabled):hover { border-color: #ffe380 !important }
#uhub-beta-viewer .bv-act-dl:not(:disabled):hover { border-color: #abf5d1 !important }
#uhub-beta-viewer .bv-act-del:not(:disabled):hover { border-color: #ffbdad !important }
#uhub-beta-viewer .bv-act-open:hover { background: #eae6ff !important; border-color: #c0b6f2 !important; color: #403294 !important }
#uhub-beta-viewer .bv-act-focus:hover { background: #e6fcff !important; border-color: #79e2f2 !important; color: #008da6 !important }
#uhub-beta-viewer.bv-focus .bv-top, #uhub-beta-viewer.bv-focus .bv-subbar, #uhub-beta-viewer.bv-focus .bv-strip { display: none !important }
#uhub-beta-viewer .bv-rn { position: absolute; z-index: 2; display: flex; align-items: center; box-sizing: border-box; min-width: 0; border-radius: 3px; background: #ffffff; box-shadow: inset 0 0 0 2px #4c9aff }
#uhub-beta-viewer .bv-rn-input { flex: 1 1 auto; min-width: 0; box-sizing: border-box; height: 100%; margin: 0; padding: 0 6px; font: inherit; line-height: normal; border: 0; border-radius: 3px; background: transparent; color: #172b4d; box-shadow: none; outline: 0 }
#uhub-beta-viewer .bv-rn-ext { flex: 0 0 auto; padding-right: 6px; font: inherit; line-height: normal; color: #42526e }
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-delete a .aui-icon { display: none !important }
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-delete a::before { content: ""; display: block; width: 16px; height: 16px; background-color: currentColor; -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2.5 4h11M6 4V2.8c0-.4.3-.8.8-.8h2.4c.5 0 .8.4.8.8V4M4 4l.6 8.7c.1.7.6 1.3 1.4 1.3h4c.8 0 1.3-.6 1.4-1.3L12 4M6.7 6.8v4.4M9.3 6.8v4.4'/%3E%3C/svg%3E") center / contain no-repeat; mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2.5 4h11M6 4V2.8c0-.4.3-.8.8-.8h2.4c.5 0 .8.4.8.8V4M4 4l.6 8.7c.1.7.6 1.3 1.4 1.3h4c.8 0 1.3-.6 1.4-1.3L12 4M6.7 6.8v4.4M9.3 6.8v4.4'/%3E%3C/svg%3E") center / contain no-repeat }
html.uhub-att #attachmentmodule #attachment_thumbnails li.uhub-att-busy { opacity: 0.55; pointer-events: none }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-att-rn { display: flex; align-items: center; width: 100%; box-sizing: border-box }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-att-rn-input { flex: 1 1 auto; min-width: 0; box-sizing: border-box; height: 24px; margin: 0; padding: 0 6px; font: inherit; font-size: 12px; border: 2px solid #4c9aff; border-radius: 3px; background: #ffffff; color: #172b4d; outline: 0 }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-att-rn-ext { flex: 0 0 auto; padding-left: 2px; font-size: 12px; color: var(--uhub-text-muted) }
/* Anexo que o Jira nao deixa excluir: lixeira desativada no mesmo lugar */
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-att-nodel-trash { position: absolute; top: 6px; right: 6px; z-index: 3; box-sizing: border-box; width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center; border-radius: 4px; background: rgba(255, 255, 255, 0.92); box-shadow: 0 1px 3px rgba(9, 30, 66, 0.25); color: #a5adba; cursor: not-allowed }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-att-nodel-trash .aui-icon { color: inherit !important; margin: 0 !important }
html:not(.uhub-att) .uhub-att-nodel-trash { display: none !important }
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-delete a .aui-icon, html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-att-cite .aui-icon { color: inherit !important; margin: 0 !important }
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-delete a:hover { background: #ffebe6 !important; color: #bf2600 !important }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-att-cite:hover { background: #deebff !important; color: #044099 !important }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-att-cite.uhub-done { background: #e3fcef !important; color: #00875a !important }
/* Botao de olho (visualizador 1:1 Beta) no canto inferior direito da miniatura, identico aos botoes nativos */
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-att-inspect { position: absolute; right: 6px; bottom: 6px; z-index: 3; box-sizing: border-box; width: 24px; height: 24px; margin: 0; padding: 0; display: inline-flex; align-items: center; justify-content: center; border: 0; border-radius: 4px; background: rgba(255, 255, 255, 0.92); box-shadow: 0 1px 3px rgba(9, 30, 66, 0.25); color: #42526e; cursor: pointer }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-att-inspect:hover { background: #deebff; color: #044099 }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-att-inspect:focus-visible { outline: 2px solid #4c9aff; outline-offset: 1px }
html:not(.uhub-att) .uhub-att-inspect { display: none !important }
/* Previa de zip: mini miniaturas das imagens de dentro (1 a 4, com +N) no lugar do icone de arquivo */
html.uhub-att #attachmentmodule #attachment_thumbnails li.uhub-zp-on .attachment-thumb a > .attachment-thumbnail-icon { position: absolute !important; left: 6px !important; bottom: 6px !important; top: auto !important; right: auto !important; z-index: 3; box-sizing: border-box !important; width: 24px !important; height: 24px !important; max-width: none !important; max-height: none !important; margin: 0 !important; padding: 3px !important; object-fit: contain; display: block !important; border-radius: 4px; background: rgba(255, 255, 255, 0.92) !important; box-shadow: 0 1px 3px rgba(9, 30, 66, 0.25); pointer-events: none }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-zp { box-sizing: border-box; width: 100%; height: 100%; padding: 0; display: grid; gap: 2px; background: #ffffff }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-zp-1 { grid-template: 1fr / 1fr }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-zp-2 { grid-template: 1fr / 1fr 1fr }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-zp-3, html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-zp-4 { grid-template: 1fr 1fr / 1fr 1fr }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-zp-3 .uhub-zp-cell:first-child { grid-row: 1 / 3 }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-zp-cell { position: relative; min-width: 0; min-height: 0; overflow: hidden; border-radius: 3px; background: #ffffff; box-shadow: 0 0 0 1px rgba(9, 30, 66, 0.13) }
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content .attachment-thumb .uhub-zp-cell img { position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important; max-width: none !important; max-height: none !important; object-fit: cover !important; display: block !important }
html.uhub-att #attachmentmodule #attachment_thumbnails .attachment-content .attachment-thumb .uhub-zp-1 .uhub-zp-cell img { object-fit: contain !important }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-zp-more { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(9, 30, 66, 0.62); color: #ffffff; font-size: 13px; font-weight: 600 }
/* Previa de PDF: 1a pagina como thumb, com o icone original do Jira no canto (igual aos zips) */
html.uhub-att #attachmentmodule #attachment_thumbnails li.uhub-pdf-on .attachment-thumb a > .attachment-thumbnail-icon { position: absolute !important; left: 6px !important; bottom: 6px !important; top: auto !important; right: auto !important; z-index: 3; box-sizing: border-box !important; width: 24px !important; height: 24px !important; max-width: none !important; max-height: none !important; margin: 0 !important; padding: 3px !important; object-fit: contain; display: block !important; border-radius: 4px; background: rgba(255, 255, 255, 0.92) !important; box-shadow: 0 1px 3px rgba(9, 30, 66, 0.25); pointer-events: none }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-pdfp { box-sizing: border-box; width: 100%; height: 100%; overflow: hidden; background: #ffffff }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-pdfp canvas { display: block; width: 100%; height: 100%; object-fit: cover; object-position: top center }
/* Previa de video: 1o quadro como thumb, icone original no canto e botao de play no centro */
html.uhub-att #attachmentmodule #attachment_thumbnails li.uhub-vid-on .attachment-thumb a > .attachment-thumbnail-icon { position: absolute !important; left: 6px !important; bottom: 6px !important; top: auto !important; right: auto !important; z-index: 3; box-sizing: border-box !important; width: 24px !important; height: 24px !important; max-width: none !important; max-height: none !important; margin: 0 !important; padding: 3px !important; object-fit: contain; display: block !important; border-radius: 4px; background: rgba(255, 255, 255, 0.92) !important; box-shadow: 0 1px 3px rgba(9, 30, 66, 0.25); pointer-events: none }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-vidp { position: relative; box-sizing: border-box; width: 100%; height: 100%; overflow: hidden; background: #172b4d }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-vidp video { display: block; width: 100%; height: 100%; object-fit: cover; pointer-events: none }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-vidp.uhub-vidp-play::after { display: none }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-vidp-bar { position: absolute; left: 0; bottom: 0; height: 3px; width: 0; background: #de350b; pointer-events: none; z-index: 2 }
html.uhub-att #attachmentmodule #attachment_thumbnails li.uhub-vid-on.attachment-content .attachment-thumb a > span.attachment-thumbnail-icon { display: flex !important; align-items: center; justify-content: center; text-indent: 0 !important; line-height: 1 !important; overflow: hidden !important; font-size: 16px !important }
html.uhub-att #attachmentmodule #attachment_thumbnails li.uhub-vid-on.attachment-content .attachment-thumb a > span.attachment-thumbnail-icon::before { position: static !important; margin: 0 !important; width: auto !important; height: auto !important; font-size: 16px !important; line-height: 1 !important; transform: none !important }
html.uhub-att #attachmentmodule #attachment_thumbnails .uhub-vidp::after { content: ""; position: absolute; left: 50%; top: 50%; width: 36px; height: 36px; margin: -18px 0 0 -18px; border-radius: 50%; background: rgba(9, 30, 66, 0.62) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath fill='%23fff' d='M6 4.5v7l5.5-3.5z'/%3E%3C/svg%3E") center / 22px no-repeat; pointer-events: none }
/* Sem icone de tipo de arquivo no canto das miniaturas (zip, PDF, video) e sem selo "novo" */
html.uhub-att #attachmentmodule #attachment_thumbnails li.uhub-zp-on .attachment-thumb a > .attachment-thumbnail-icon, html.uhub-att #attachmentmodule #attachment_thumbnails li.uhub-pdf-on .attachment-thumb a > .attachment-thumbnail-icon, html.uhub-att #attachmentmodule #attachment_thumbnails li.uhub-vid-on .attachment-thumb a > .attachment-thumbnail-icon, html.uhub-att #attachmentmodule #attachment_thumbnails li.uhub-vid-on.attachment-content .attachment-thumb a > span.attachment-thumbnail-icon { display: none !important }
#attachment_thumbnails .uhub-att-new { display: none !important }
/* Visualizador Unificado BETA: alinhado ao sistema visual AUI do Jira */
#uhub-beta-viewer { position: fixed; inset: 0; z-index: 2147483100; background: rgba(0, 0, 0, 0.86); color: #172b4d; display: flex; flex-direction: column; font-family: inherit; font-size: 13px; transition: background 0.16s ease }
#uhub-beta-viewer.bv-light-bg { background: rgba(255, 255, 255, 0.88) }
#uhub-beta-viewer[hidden] { display: none !important }
#uhub-beta-viewer .bv-top { flex: 0 0 auto; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 16px; padding: 8px 16px; background: var(--uhub-bg); border-bottom: 1px solid var(--uhub-border); min-height: 44px; box-sizing: border-box; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08) }
#uhub-beta-viewer .bv-brand { display: inline-flex; align-items: center; gap: 8px; min-width: 0 }
#uhub-beta-viewer .bv-center-controls { display: inline-flex; align-items: center; justify-content: center; gap: 12px }
#uhub-beta-viewer .bv-beta-tag { flex: 0 0 auto; font-size: 11px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; padding: 2px 6px; border-radius: 3px; background: #deebff; color: #044099 }
#uhub-beta-viewer .bv-side-nav { position: fixed; top: 50%; transform: translateY(-50%); z-index: 20; width: 42px; height: 42px; border-radius: 50%; border: 1px solid var(--uhub-border); background: rgba(255, 255, 255, 0.94); color: #172b4d; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25); padding: 0; transition: background 0.12s ease, transform 0.12s ease, color 0.12s ease }
#uhub-beta-viewer .bv-side-nav:hover:not(:disabled) { background: #deebff; border-color: #4c9aff; color: #0052cc; transform: translateY(-50%) scale(1.06) }
#uhub-beta-viewer .bv-side-nav:disabled { opacity: 0.35; cursor: default }
#uhub-beta-viewer .bv-side-nav, #uhub-beta-viewer .bv-side-nav:hover:not(:disabled), #uhub-beta-viewer .bv-side-nav:active:not(:disabled), #uhub-beta-viewer .bv-side-nav:focus-visible { background: none !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; outline: none !important; padding: 0 !important; width: 64px !important; height: 140px !important; color: #ffffff !important; transform: translateY(-50%) !important; transition: none !important }
#uhub-beta-viewer.bv-light-bg .bv-side-nav, #uhub-beta-viewer.bv-light-bg .bv-side-nav:hover:not(:disabled), #uhub-beta-viewer.bv-light-bg .bv-side-nav:active:not(:disabled), #uhub-beta-viewer.bv-light-bg .bv-side-nav:focus-visible { color: #172b4d !important }
#uhub-beta-viewer .bv-side-nav svg { width: 40px !important; height: 40px !important; filter: none !important }
#uhub-beta-viewer .bv-side-nav:focus-visible { outline: 2px solid #4c9aff; outline-offset: 2px }
#uhub-beta-viewer .bv-icon-btn { appearance: none; border: 1px solid var(--uhub-border); background: var(--uhub-bg-subtle); color: #42526e; height: 26px; min-width: 26px; padding: 0 10px; border-radius: 4px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; text-decoration: none; white-space: nowrap }
#uhub-beta-viewer .bv-icon-btn:hover:not(:disabled) { background: #deebff; border-color: #b3d4ff; color: #044099 }
#uhub-beta-viewer .bv-icon-btn:disabled { opacity: 0.4; cursor: default }
#uhub-beta-viewer .bv-icon-btn:focus-visible { outline: 2px solid #4c9aff; outline-offset: 1px }
#uhub-beta-viewer .bv-icon-btn.bv-done { background: #e3fcef; border-color: #abf5d1; color: #006644 }
#uhub-beta-viewer .bv-icon-btn.bv-close:hover { background: #ffebe6; border-color: #ffbdad; color: #bf2600 }
#uhub-beta-viewer .bv-title-wrap { min-width: 0; display: flex; flex-direction: column; gap: 1px }
#uhub-beta-viewer .bv-title { font-weight: 600; font-size: 13px; color: #172b4d; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; user-select: text; -webkit-user-select: text; cursor: text }
#uhub-beta-viewer .bv-meta { font-size: 11px; color: var(--uhub-text-muted); white-space: nowrap; font-variant-numeric: tabular-nums }
#uhub-beta-viewer .bv-meta-row { display: flex; align-items: center; gap: 5px; min-width: 0 }
#uhub-beta-viewer .bv-info-btn { appearance: none; border: 0; background: transparent; color: #6b778c; width: 18px; height: 18px; padding: 0; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex: 0 0 auto }
#uhub-beta-viewer .bv-info-btn:hover, #uhub-beta-viewer .bv-info-btn[aria-expanded="true"] { background: #deebff; color: #0052cc }
#uhub-beta-viewer .bv-info-btn:focus-visible { outline: 2px solid #4c9aff; outline-offset: 1px }
#uhub-beta-viewer .bv-info-pop { position: fixed; z-index: 40; width: 340px; max-width: calc(100vw - 24px); max-height: 70vh; overflow: auto; box-sizing: border-box; padding: 10px 12px; background: var(--uhub-bg); color: #172b4d; border: 1px solid var(--uhub-border); border-radius: 4px; box-shadow: 0 8px 24px rgba(9, 30, 66, 0.3); font-size: 12px }
#uhub-beta-viewer .bv-info-pop dl { display: grid; grid-template-columns: 104px minmax(0, 1fr); gap: 5px 10px; margin: 0 }
#uhub-beta-viewer .bv-info-pop dt { color: var(--uhub-text-muted); font-weight: 600 }
#uhub-beta-viewer .bv-info-pop dd { margin: 0; overflow-wrap: anywhere }
#uhub-beta-viewer .bv-seg { display: inline-flex; border: 1px solid var(--uhub-border); border-radius: 4px; overflow: hidden; background: var(--uhub-bg); flex: 0 0 auto }
#uhub-beta-viewer .bv-seg button { appearance: none; border: 0; background: transparent; color: #172b4d; height: 26px; padding: 0 12px; font: inherit; font-size: 12.5px; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 5px }
#uhub-beta-viewer .bv-seg button + button { border-left: 1px solid var(--uhub-border) }
#uhub-beta-viewer .bv-seg button:hover:not(:disabled):not([aria-pressed="true"]) { background: var(--uhub-bg-subtle) }
#uhub-beta-viewer .bv-seg button[aria-pressed="true"] { background: var(--uhub-accent); color: #ffffff; font-weight: 600 }
#uhub-beta-viewer .bv-seg button[aria-pressed="true"]:hover { background: var(--uhub-accent-hover); color: #ffffff }
#uhub-beta-viewer .bv-seg button:disabled { opacity: 0.4; cursor: not-allowed }
#uhub-beta-viewer .bv-zoom { display: inline-flex; align-items: center; gap: 6px; flex: 0 0 auto }
#uhub-beta-viewer .bv-zoom-val { min-width: 120px; text-align: center; color: #172b4d; font-variant-numeric: tabular-nums }
#uhub-beta-viewer .bv-zoom .bv-icon-btn:not(.bv-zoom-val) { width: 28px; padding: 0 }
#uhub-beta-viewer .bv-seg button { font-weight: 600 }
#uhub-beta-viewer .bv-w-sync { min-width: 164px }
#uhub-beta-viewer .bv-w-flip { min-width: 252px }
#uhub-beta-viewer .bv-actions { display: inline-flex; align-items: center; justify-content: flex-end; gap: 8px; flex: 1 1 auto; min-width: 0 }
#uhub-beta-viewer .bv-subbar { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 12px 20px; padding: 6px 16px; background: var(--uhub-bg-subtle); border-bottom: 1px solid var(--uhub-border); font-size: 12.5px; color: #172b4d }
#uhub-beta-viewer .bv-subbar[hidden] { display: none !important }
#uhub-beta-viewer .bv-pickers { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px }
#uhub-beta-viewer .bv-picker-lbl { color: var(--uhub-text-muted); font-size: 12px; font-weight: 600 }
#uhub-beta-viewer select.bv-select { background: var(--uhub-bg); color: #172b4d; border: 1px solid var(--uhub-border); border-radius: 3px; height: 24px; padding: 0 6px; font: inherit; font-size: 12px; max-width: 280px }
#uhub-beta-viewer .bv-subhint { color: var(--uhub-text-muted); font-size: 11px }
#uhub-beta-viewer .bv-stage { flex: 1 1 auto; overflow: auto; position: relative; padding: 20px 72px; box-sizing: border-box; background: transparent }
/* Modo 1: Leitor vertical 1:1 (unico) */
#uhub-beta-viewer .bv-single-wrap { margin: 0 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 100% }
#uhub-beta-viewer:not(.bv-light-bg) .bv-single-wrap img { display: block; max-width: none; height: auto; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.55); background: repeating-conic-gradient(#262626 0% 25%, #1a1a1a 0% 50%) 50% / 16px 16px }
#uhub-beta-viewer.bv-light-bg .bv-single-wrap img { display: block; max-width: none; height: auto; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.16); background: repeating-conic-gradient(#f0f0f0 0% 25%, #ffffff 0% 50%) 50% / 16px 16px }
/* Modo 2: Cortina deslizante */
#uhub-beta-viewer:not(.bv-light-bg) .bv-curtain-wrap { margin: 0 auto; position: relative; user-select: none; touch-action: none; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.55); background: repeating-conic-gradient(#262626 0% 25%, #1a1a1a 0% 50%) 50% / 16px 16px }
#uhub-beta-viewer.bv-light-bg .bv-curtain-wrap { margin: 0 auto; position: relative; user-select: none; touch-action: none; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.16); background: repeating-conic-gradient(#f0f0f0 0% 25%, #ffffff 0% 50%) 50% / 16px 16px }
#uhub-beta-viewer .bv-curtain-wrap img.bv-img-a { display: block; width: 100%; height: auto; pointer-events: none }
#uhub-beta-viewer .bv-curtain-wrap img.bv-img-b { position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: contain; object-position: top left; clip-path: inset(0 0 0 var(--bv-split, 50%)); pointer-events: none }
#uhub-beta-viewer .bv-curtain-badges { position: sticky; top: 10px; z-index: 5; display: flex; justify-content: space-between; padding: 0 12px; pointer-events: none; height: 0 }
#uhub-beta-viewer .bv-pill { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 8px 0 12px; border-radius: 6px; font-size: 13px; font-weight: 600; background: var(--uhub-bg); color: #172b4d; border: 1px solid var(--uhub-border); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16); pointer-events: auto; max-width: 44% }
#uhub-beta-viewer .bv-pill > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
#uhub-beta-viewer .bv-pill.bv-pill-b { background: #42526e; color: #ffffff; border-color: #344563 }
#uhub-beta-viewer .bv-pill-rm { appearance: none; border: 0; background: transparent; color: inherit; width: 22px; height: 22px; padding: 0; margin-left: 2px; border-radius: 4px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; opacity: 0.78; flex: 0 0 auto }
#uhub-beta-viewer .bv-pill-rm:hover { opacity: 1; background: rgba(9, 30, 66, 0.14) }
#uhub-beta-viewer .bv-pill.bv-pill-b .bv-pill-rm:hover { background: rgba(255, 255, 255, 0.22) }
#uhub-beta-viewer .bv-curtain-line { position: absolute; top: 0; bottom: 0; left: var(--bv-split, 50%); width: 2px; background: var(--uhub-accent); box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.75); pointer-events: none; z-index: 6 }
#uhub-beta-viewer .bv-curtain-knob { position: sticky; top: 46vh; transform: translate(-50%, -50%); width: 34px; height: 34px; border-radius: 50%; background: var(--uhub-accent); color: #ffffff; border: 2px solid #ffffff; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35); display: flex; align-items: center; justify-content: center; cursor: ew-resize; pointer-events: auto }
#uhub-beta-viewer .bv-curtain-knob:hover, #uhub-beta-viewer .bv-curtain-knob:focus-visible { background: var(--uhub-accent-hover); outline: 2px solid #4c9aff; outline-offset: 2px }
/* Modo 3: Lado a lado sincronizado */
#uhub-beta-viewer .bv-sbs-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; height: 100%; min-height: 0 }
#uhub-beta-viewer .bv-sbs-pane { display: flex; flex-direction: column; min-width: 0; min-height: 0; background: transparent; border: 1px solid var(--uhub-border); border-radius: 4px; overflow: hidden }
#uhub-beta-viewer .bv-sbs-head { flex: 0 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 10px; background: var(--uhub-bg-subtle); border-bottom: 1px solid var(--uhub-border); font-size: 12px }
#uhub-beta-viewer .bv-sbs-head strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #172b4d; min-width: 0; flex: 1 1 auto }
#uhub-beta-viewer .bv-sbs-head-r { display: inline-flex; align-items: center; gap: 6px; flex: 0 0 auto }
#uhub-beta-viewer .bv-sbs-rm { appearance: none; border: 1px solid var(--uhub-border); background: var(--uhub-bg); color: #42526e; width: 20px; height: 20px; padding: 0; border-radius: 3px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer }
#uhub-beta-viewer .bv-sbs-rm:hover { background: #ffebe6; border-color: #ffbdad; color: #bf2600 }
#uhub-beta-viewer .bv-sbs-scroll { flex: 1 1 auto; overflow: auto; padding: 14px; text-align: center; background: rgba(0, 0, 0, 0.35) }
#uhub-beta-viewer.bv-light-bg .bv-sbs-scroll { background: rgba(255, 255, 255, 0.45) }
#uhub-beta-viewer .bv-sbs-scroll { overscroll-behavior: contain; scroll-behavior: auto !important }
#uhub-beta-viewer .bv-sbs-scroll img { will-change: transform; transform: translateZ(0) }
#uhub-beta-viewer:not(.bv-light-bg) .bv-sbs-scroll img { display: inline-block; max-width: none; height: auto; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.55); background: repeating-conic-gradient(#262626 0% 25%, #1a1a1a 0% 50%) 50% / 16px 16px }
#uhub-beta-viewer.bv-light-bg .bv-sbs-scroll img { display: inline-block; max-width: none; height: auto; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.16); background: repeating-conic-gradient(#f0f0f0 0% 25%, #ffffff 0% 50%) 50% / 16px 16px }
/* Lado a lado minimalista: sem molduras nem cantos arredondados, divisoria fina, cabecalho discreto, fundo limpo */
#uhub-beta-viewer .bv-sbs-grid { gap: 0 }
#uhub-beta-viewer .bv-sbs-pane { border: 0; border-radius: 0 }
#uhub-beta-viewer .bv-sbs-pane + .bv-sbs-pane { border-left: 1px solid var(--uhub-border) }
#uhub-beta-viewer .bv-sbs-head { min-height: 32px; padding: 0 8px 0 12px; background: var(--uhub-bg-subtle); border-bottom: 1px solid var(--uhub-border) }
#uhub-beta-viewer .bv-sbs-head strong { font-size: 12.5px; font-weight: 600 }
#uhub-beta-viewer .bv-sbs-rm { width: 22px; height: 22px; border: 0; border-radius: 4px; background: transparent; color: var(--uhub-text-muted) }
#uhub-beta-viewer .bv-sbs-rm:hover { background: #ffebe6; color: #bf2600 }
#uhub-beta-viewer .bv-sbs-scroll, #uhub-beta-viewer.bv-light-bg .bv-sbs-scroll { background: transparent }
#uhub-beta-viewer:not(.bv-light-bg) .bv-sbs-scroll img { box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.12) }
#uhub-beta-viewer.bv-light-bg .bv-sbs-scroll img { box-shadow: 0 0 0 1px rgba(9, 30, 66, 0.13) }
/* Lado a lado: cabecalho vira etiqueta flutuante (igual as da cortina), sem ocupar espaco; a imagem usa o painel todo */
#uhub-beta-viewer .bv-sbs-pane { position: relative }
#uhub-beta-viewer .bv-sbs-head { position: absolute; top: 10px; left: 12px; z-index: 5; box-sizing: border-box; height: 32px; min-height: 0; max-width: calc(100% - 40px); padding: 0 8px 0 12px; gap: 6px; justify-content: flex-start; border: 1px solid var(--uhub-border); border-radius: 6px; background: var(--uhub-bg); color: #172b4d; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16); font-size: 13px; font-weight: 600 }
#uhub-beta-viewer .bv-sbs-pane + .bv-sbs-pane .bv-sbs-head { background: #42526e; border-color: #344563; color: #ffffff }
#uhub-beta-viewer .bv-sbs-head strong { flex: 0 1 auto; font-size: 13px; color: inherit }
#uhub-beta-viewer .bv-sbs-head .bv-meta { color: inherit; opacity: 0.75 }
#uhub-beta-viewer .bv-sbs-head .bv-sbs-rm { color: inherit; opacity: 0.78; margin-left: 2px }
#uhub-beta-viewer .bv-sbs-head .bv-sbs-rm:hover { opacity: 1; background: rgba(9, 30, 66, 0.14); color: inherit }
#uhub-beta-viewer .bv-sbs-pane + .bv-sbs-pane .bv-sbs-head .bv-sbs-rm:hover { background: rgba(255, 255, 255, 0.22) }
/* PDF no visualizador: paginas de cima para baixo + navegador de paginas */
#uhub-beta-viewer .bv-single-wrap.bv-wrap-c { margin: 0; width: max-content; min-width: 100% }
#uhub-beta-viewer .bv-pdf-pages { display: flex; flex-direction: column; align-items: center; gap: 14px; user-select: none; -webkit-user-select: none }
#uhub-beta-viewer .bv-pdf-page { position: relative; flex: 0 0 auto; background: #ffffff; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.45) }
#uhub-beta-viewer .bv-stage img { -webkit-user-drag: none; user-select: none }
#uhub-beta-viewer .bv-stage.bv-pannable { cursor: grab }
#uhub-beta-viewer .bv-stage.bv-panning, #uhub-beta-viewer .bv-stage.bv-panning * { cursor: grabbing !important; user-select: none }
#uhub-beta-viewer.bv-light-bg .bv-pdf-page { box-shadow: 0 8px 28px rgba(0, 0, 0, 0.16), 0 0 0 1px rgba(9, 30, 66, 0.12) }
#uhub-beta-viewer .bv-pdf-page > span { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: #a5adba; font-size: 28px; font-weight: 600 }
#uhub-beta-viewer .bv-pdf-done > span { display: none }
#uhub-beta-viewer .bv-pdf-page canvas { position: absolute; inset: 0; display: block; width: 100%; height: 100% }
#uhub-beta-viewer .bv-pdf-msg { padding: 40px 0; font-size: 13px; color: #ffffff }
#uhub-beta-viewer.bv-light-bg .bv-pdf-msg { color: #172b4d }
#uhub-beta-viewer .bv-pdf-nav { position: fixed; left: var(--bv-nav-x, 50%); top: var(--bv-nav-y, calc(100vh - 150px)); transform: translateX(-50%); z-index: 35; pointer-events: none }
#uhub-beta-viewer .bv-pdf-navbox { display: inline-flex; align-items: center; gap: 4px; height: 36px; padding: 0 6px; border-radius: 18px; background: var(--uhub-bg); color: #172b4d; border: 1px solid var(--uhub-border); box-shadow: 0 4px 8px -2px rgba(9, 30, 66, 0.25), 0 0 1px rgba(9, 30, 66, 0.31); pointer-events: auto; font-size: 12.5px; font-variant-numeric: tabular-nums; white-space: nowrap }
#uhub-beta-viewer .bv-pdf-navbox > button { width: 28px; height: 28px }
#uhub-beta-viewer .bv-pdf-navbox .bv-pdf-cur { width: 40px; height: 26px; border: 2px solid var(--uhub-border); border-radius: 3px; background: var(--uhub-bg-subtle); color: #172b4d; outline: none }
#uhub-beta-viewer .bv-pdf-navbox .bv-pdf-cur:hover { background: var(--uhub-bg) }
#uhub-beta-viewer .bv-pdf-navbox .bv-pdf-cur:focus { border-color: #4c9aff; background: var(--uhub-bg) }
#uhub-beta-viewer .bv-pdf-navbox button { appearance: none; border: 0; background: transparent; color: #42526e; width: 26px; height: 26px; padding: 0; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; cursor: pointer }
#uhub-beta-viewer .bv-pdf-navbox button:hover:not(:disabled) { background: #deebff; color: #044099 }
#uhub-beta-viewer .bv-pdf-navbox button:disabled { opacity: 0.35; cursor: default }
#uhub-beta-viewer .bv-pdf-cur { width: 38px; height: 24px; box-sizing: border-box; padding: 0; text-align: center; border: 1px solid var(--uhub-border); border-radius: 4px; background: var(--uhub-bg-subtle); color: #172b4d; font: inherit }
/* Modo 4: Alternar (Blink test) */
#uhub-beta-viewer .bv-flip-wrap { margin: 0 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 100% }
#uhub-beta-viewer:not(.bv-light-bg) .bv-flip-stage { position: relative; cursor: pointer; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.55); background: repeating-conic-gradient(#262626 0% 25%, #1a1a1a 0% 50%) 50% / 16px 16px }
#uhub-beta-viewer.bv-light-bg .bv-flip-stage { position: relative; cursor: pointer; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.16); background: repeating-conic-gradient(#f0f0f0 0% 25%, #ffffff 0% 50%) 50% / 16px 16px }
#uhub-beta-viewer .bv-flip-stage img { display: block; max-width: none; height: auto }
#uhub-beta-viewer .bv-flip-stage img[hidden] { display: none !important }
#uhub-beta-viewer .bv-flip-banner { position: sticky; top: 10px; z-index: 5; margin-bottom: -34px; pointer-events: none; align-self: stretch; box-sizing: border-box; min-width: max-content; display: flex; justify-content: flex-start; padding: 0 12px }
#uhub-beta-viewer .bv-flip-banner .bv-pill { max-width: none; flex: 0 0 auto }
#uhub-beta-viewer .bv-flip-banner .bv-pill > span { overflow: visible; text-overflow: clip }
/* Faixa inferior de thumbnails no visualizador Beta */
#uhub-beta-viewer .bv-strip { flex: 0 0 auto; display: flex; align-items: center; justify-content: center; gap: 14px; padding: 8px 16px; background: var(--uhub-bg); border-top: 1px solid var(--uhub-border); box-sizing: border-box; min-height: 76px; box-shadow: 0 -1px 4px rgba(0, 0, 0, 0.08) }
#uhub-beta-viewer .bv-strip[hidden] { display: none !important }
#uhub-beta-viewer .bv-strip-info { flex: 0 0 auto; display: flex; flex-direction: column; gap: 2px; width: 170px; max-width: 170px }
#uhub-beta-viewer .bv-strip-info strong { font-size: 11.5px; font-weight: 600; color: #172b4d }
#uhub-beta-viewer .bv-strip-info span { font-size: 11px; color: var(--uhub-text-muted); line-height: 1.3 }
#uhub-beta-viewer .bv-strip-list { flex: 0 1 auto; max-width: calc(100% - 190px); display: flex; align-items: stretch; gap: 8px; overflow-x: auto; padding: 2px 0; min-width: 0 }
#uhub-beta-viewer .bv-strip-item { flex: 0 0 auto; width: 76px; position: relative; display: flex; flex-direction: column; border: 1px solid var(--uhub-border); border-radius: 4px; background: var(--uhub-bg-subtle); overflow: hidden; cursor: pointer; transition: border-color 0.12s ease, box-shadow 0.12s ease }
#uhub-beta-viewer .bv-strip-item:hover { border-color: #b3d4ff; background: #f4f5f7 }
#uhub-beta-viewer .bv-strip-item.bv-strip-active { border-color: var(--uhub-accent); box-shadow: 0 0 0 1px var(--uhub-accent); background: #deebff }
#uhub-beta-viewer .bv-strip-thumb { width: 100%; height: 42px; display: flex; align-items: center; justify-content: center; background: #ffffff; overflow: hidden }
#uhub-beta-viewer .bv-strip-thumb img { max-width: 100%; max-height: 100%; width: auto; height: auto; object-fit: contain; display: block }
#uhub-beta-viewer .bv-strip-chk { position: absolute; top: 3px; left: 3px; z-index: 2; width: 18px; height: 18px; border-radius: 3px; background: rgba(255, 255, 255, 0.92); box-shadow: 0 1px 2px rgba(9, 30, 66, 0.25); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; margin: 0 }
#uhub-beta-viewer .bv-strip-chk input { width: 13px; height: 13px; margin: 0; accent-color: var(--uhub-accent); cursor: pointer }
#uhub-beta-viewer .bv-strip-chk input:disabled { cursor: not-allowed }
#uhub-beta-viewer .bv-strip-slot { position: absolute; top: 3px; right: 3px; z-index: 2; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 3px; background: var(--uhub-accent); color: #ffffff; font-size: 10px; font-weight: 700; line-height: 16px; text-align: center; pointer-events: none }
#uhub-beta-viewer .bv-strip-name { font-size: 10.5px; color: #42526e; padding: 3px 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: center; border-top: 1px solid rgba(9, 30, 66, 0.06) }
#uhub-beta-viewer .bv-strip-zip { border-style: dashed }
#uhub-beta-viewer .bv-strip-zip[aria-expanded="true"] { border-color: var(--uhub-accent) }
#uhub-beta-viewer .bv-strip-zip:focus-visible { outline: 2px solid #4c9aff; outline-offset: 1px }
#uhub-beta-viewer .bv-strip-zip .bv-strip-thumb { position: relative }
#uhub-beta-viewer .bv-strip-zipbadge { position: absolute; right: 3px; bottom: 3px; height: 16px; padding: 0 5px; border-radius: 3px; background: #42526e; color: #ffffff; font-size: 10px; font-weight: 700; line-height: 16px; pointer-events: none }
/* Zips na faixa: cada zip ganha uma cor, e as imagens de dentro levam a mesma cor no topo */
#uhub-beta-viewer .bv-strip-zip { border-style: solid; border-color: var(--bv-zc, var(--uhub-accent)); border-top-width: 3px; margin-left: 12px }
#uhub-beta-viewer .bv-strip-zipbadge { background: var(--bv-zc, #42526e) }
#uhub-beta-viewer .bv-strip-child { border-top: 3px solid var(--bv-zc, var(--uhub-accent)) }
#uhub-beta-viewer .bv-strip-child-last { margin-right: 12px }
/* Zip aberto = secao recolhivel: cabecalho colorido a esquerda e as imagens de dentro numa caixa so */
#uhub-beta-viewer .bv-strip-sec { flex: 0 0 auto; display: flex; align-items: stretch; gap: 8px; padding: 4px 8px 4px 4px; margin: 0 4px; border: 1px solid var(--bv-zc, var(--uhub-accent)); border-radius: 6px; background: color-mix(in srgb, var(--bv-zc, #0052cc) 8%, #ffffff) }
#uhub-beta-viewer .bv-strip-sechead { appearance: none; flex: 0 0 auto; width: 96px; display: flex; flex-direction: column; justify-content: center; gap: 3px; text-align: left; padding: 4px 8px; border: 0; border-radius: 4px; background: var(--bv-zc, var(--uhub-accent)); color: #ffffff; cursor: pointer; font: inherit; font-size: 11px; line-height: 1.25 }
#uhub-beta-viewer .bv-strip-sechead:hover { filter: brightness(1.1) }
#uhub-beta-viewer .bv-strip-sechead:focus-visible { outline: 2px solid #4c9aff; outline-offset: 1px }
#uhub-beta-viewer .bv-strip-sechead-top { display: inline-flex; align-items: center; gap: 4px; font-size: 10px; font-weight: 700; letter-spacing: 0.06em }
#uhub-beta-viewer .bv-strip-sechead-name { font-weight: 600; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow-wrap: anywhere }
#uhub-beta-viewer .bv-strip-sechead-count { font-size: 10px; opacity: 0.9 }
#uhub-beta-viewer .bv-meta strong { font-weight: 700 }
#uhub-beta-viewer .bv-strip-sec .bv-strip-child { border-top-width: 1px; margin: 0 }
#uhub-beta-viewer .bv-strip-sec .bv-strip-child-last { margin-right: 0 }
/* Altura FIXA da barra de thumbs: nao muda ao abrir/recolher zips; os cartoes se esticam para preencher */
#uhub-beta-viewer .bv-strip { height: 96px; min-height: 96px; max-height: 96px }
#uhub-beta-viewer .bv-strip-list { height: 80px; max-height: 80px; overflow-y: hidden; align-items: stretch }
#uhub-beta-viewer .bv-strip-list > .bv-strip-item, #uhub-beta-viewer .bv-strip-list > .bv-strip-sec { align-self: stretch; box-sizing: border-box; min-height: 0 }
#uhub-beta-viewer .bv-strip-item .bv-strip-thumb { flex: 1 1 42px; height: auto; min-height: 0 }
#uhub-beta-viewer .bv-strip-sec .bv-strip-item { align-self: stretch; min-height: 0 }
#uhub-beta-viewer .bv-strip-sechead { min-height: 0; overflow: hidden }
/* Barras do visualizador beta: so fontes 14 e 11, botoes com no minimo 30px, botoes so de icone quadrados, padding 16 */
#uhub-beta-viewer .bv-top, #uhub-beta-viewer .bv-subbar, #uhub-beta-viewer .bv-strip { padding: 16px; font-size: 14px }
#uhub-beta-viewer .bv-top { min-height: 0 }
#uhub-beta-viewer .bv-strip { height: 113px; min-height: 113px; max-height: 113px }
#uhub-beta-viewer .bv-title { font-size: 14px; line-height: 30px; height: 30px }
#uhub-beta-viewer .bv-rn { margin-left: -6px; font-weight: 600 }
#uhub-beta-viewer .bv-top .bv-icon-btn, #uhub-beta-viewer .bv-subbar .bv-icon-btn { box-sizing: border-box; height: 30px; min-width: 30px; font-size: 14px }
#uhub-beta-viewer .bv-top .bv-icon-btn.bv-ico, #uhub-beta-viewer .bv-top .bv-zoom .bv-icon-btn:not(.bv-zoom-val) { width: 30px; padding: 0; transition: width 0.18s ease, margin-right 0.18s ease }
#uhub-beta-viewer .bv-top .bv-seg, #uhub-beta-viewer .bv-subbar .bv-seg { border: 0; outline: 1px solid var(--uhub-border); outline-offset: -1px }
#uhub-beta-viewer .bv-top .bv-seg button, #uhub-beta-viewer .bv-subbar .bv-seg button { height: 30px; font-size: 14px }
#uhub-beta-viewer .bv-subbar select.bv-select { height: 30px; font-size: 14px }
#uhub-beta-viewer .bv-subbar .bv-picker-lbl { font-size: 11px }
#uhub-beta-viewer .bv-strip :is(.bv-strip-info strong, .bv-strip-name, .bv-strip-slot, .bv-strip-zipbadge, .bv-strip-sechead, .bv-strip-sechead-top, .bv-strip-sechead-count) { font-size: 11px }
#uhub-beta-viewer .bv-strip .bv-strip-sechead { min-height: 30px }
#uhub-beta-viewer .bv-ico-lbl { flex: 0 0 auto; white-space: nowrap; font-weight: 600; opacity: 1; transition: opacity 0.18s ease 0.05s }
#uhub-beta-viewer .bv-top .bv-actions .bv-icon-btn.bv-ico { transition: width 0.24s cubic-bezier(0.22, 1, 0.36, 1) }
#uhub-beta-viewer .bv-seg button.bv-mode-dm { overflow: hidden; transition: width 0.24s cubic-bezier(0.22, 1, 0.36, 1), padding 0.24s cubic-bezier(0.22, 1, 0.36, 1), border-left-width 0.24s ease, opacity 0.2s ease }
#uhub-beta-viewer .bv-seg button.bv-mode-dm.bv-dm-blink { animation: bv-dm-blink 1s ease-in-out 1 }
@keyframes bv-dm-blink { 0%, 100% { background-color: transparent } 25%, 75% { background-color: #deebff } 50% { background-color: transparent } }
#uhub-beta-viewer .bv-meta-row { max-width: 100% }
#uhub-beta-viewer .bv-meta { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; user-select: text; -webkit-user-select: text; cursor: text }
#uhub-beta-viewer .bv-sbs-head strong { user-select: text; -webkit-user-select: text; cursor: text }
/* Versoes agrupadas */
html.uhub-att #attachment_thumbnails > li.uhub-attg { list-style: none; display: flex; flex-direction: column; gap: 6px; flex: 0 1 auto; min-width: 0; max-width: 100%; margin: 0; padding: 0; isolation: isolate }
#attachment_thumbnails .uhub-attg-row { display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-start; min-width: 0 }
#attachment_thumbnails .uhub-attg-row[hidden] { display: none !important }
#attachment_thumbnails .uhub-attg-label { font: 600 11px/1.2 var(--uhub-font, inherit); text-transform: uppercase; letter-spacing: 0.06em; color: var(--uhub-text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
#attachment_thumbnails .uhub-attg-label.uhub-attg-cur { color: #044099 }
/* A: pilha */
#attachment_thumbnails .uhub-att-stackfx { background: #fff; outline: 1px solid #dfe1e6; border-radius: 3px }
#attachment_thumbnails .uhub-att-stackfx::before, #attachment_thumbnails .uhub-att-stackfx::after { content: "" !important; display: block !important; position: absolute; inset: 0; width: auto !important; height: auto !important; border: 1px solid #dfe1e6; border-radius: 3px; background: #fff; z-index: -1; pointer-events: none }
#attachment_thumbnails .uhub-att-stackfx::before { transform: translate(4px, 4px) }
#attachment_thumbnails .uhub-att-stackfx::after { transform: translate(8px, 8px); opacity: 0.7 }
#attachment_thumbnails .uhub-attg-current { margin-bottom: 6px }
#attachment_thumbnails .uhub-attg-chip { align-self: flex-start; appearance: none; border: 1px solid #dfe1e6; background: #fff; color: #044099; font: 600 12px/1 inherit; font-size: 12px; padding: 5px 9px; border-radius: 12px; cursor: pointer; margin-top: 4px }
#attachment_thumbnails .uhub-attg-chip:hover { background: #deebff }
#attachment_thumbnails .uhub-attg-chip:focus-visible { outline: 2px solid #4c9aff; outline-offset: 1px }
#attachment_thumbnails .uhub-attg-older { padding: 8px; border: 1px dashed #c1c7d0; border-radius: 6px }
#attachment_thumbnails .uhub-att-older { opacity: 0.7; transition: opacity 0.12s }
#attachment_thumbnails .uhub-att-older:hover { opacity: 1 }
/* B: moldura */
#attachment_thumbnails .uhub-attg-frame { border: 1px solid #c1c7d0 !important; border-radius: 8px; padding: 8px 10px 12px !important; gap: 8px !important }
#attachment_thumbnails .uhub-attg-head { display: flex; align-items: baseline; gap: 8px; font-size: 12.5px; min-width: 0 }
#attachment_thumbnails .uhub-attg-head strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0 }
#attachment_thumbnails .uhub-attg-head span { color: var(--uhub-text-muted); white-space: nowrap }
#attachment_thumbnails .uhub-attg-vers { display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-start; min-width: 0 }
#attachment_thumbnails .uhub-attg-ver { display: flex; flex-direction: column; gap: 6px; min-width: 0 }
#attachment_thumbnails .uhub-attg-ver + .uhub-attg-ver { padding-left: 14px; border-left: 1px solid #dfe1e6 }
/* Tag de versao e selo "novo" sobre a miniatura */
html.uhub-att #attachment_thumbnails .attachment-thumb { position: relative }
#attachment_thumbnails .uhub-att-vtag { position: absolute; left: 6px; bottom: 6px; font: 600 10.5px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; letter-spacing: 0.02em; padding: 3px 5px; border-radius: 3px; background: rgba(23, 43, 77, 0.78); color: #fff; pointer-events: none; z-index: 2; white-space: nowrap }
#attachment_thumbnails .uhub-att-new { position: absolute; left: 34px; top: 10px; display: inline-flex; align-items: center; gap: 4px; font: 600 9.5px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; letter-spacing: 0.05em; text-transform: uppercase; padding: 3px 6px 3px 5px; border-radius: 9px; background: rgba(255, 255, 255, 0.92); color: #006644; box-shadow: 0 1px 3px rgba(9, 30, 66, 0.25); pointer-events: none; z-index: 2 }
#attachment_thumbnails .uhub-att-new::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: #00875a }
/* Previa de anexo ao passar o mouse */
#uhub-att-pv { position: fixed; z-index: 2147483000; width: 260px; background: #fff; border: 1px solid #dfe1e6; border-radius: 6px; box-shadow: 0 8px 24px rgba(9, 30, 66, 0.28); padding: 6px; pointer-events: none; font: 12px/1.3 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #5e6c84 }
#uhub-att-pv.pv-clickable { pointer-events: auto }
#uhub-att-pv.pv-clickable .pv-img { cursor: pointer }
#uhub-att-pv.pv-clickable .pv-img:hover { box-shadow: inset 0 0 0 2px var(--uhub-accent) }
#uhub-att-pv[hidden] { display: none !important }
#uhub-att-pv .pv-img { display: flex; align-items: center; justify-content: center; min-height: 60px; max-height: 220px; background: #f4f5f7; border-radius: 3px; overflow: hidden }
#uhub-att-pv .pv-img img { display: block; max-width: 100%; max-height: 220px; object-fit: contain }
#uhub-att-pv.pv-noimg .pv-img { display: none }
#uhub-att-pv .pv-meta { display: flex; justify-content: space-between; gap: 8px; padding: 5px 2px 0 }
#uhub-att-pv .pv-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; color: #172b4d }
#uhub-att-pv .pv-size { white-space: nowrap; font-variant-numeric: tabular-nums }
/* Prazo no campo Datas */
.uhub-due { display: inline-flex !important; align-items: center; flex: 0 0 auto !important; align-self: center !important; width: max-content !important; max-width: 100%; box-sizing: border-box; margin-left: 0; font: 600 11px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 3px 7px; border-radius: 10px; white-space: nowrap; vertical-align: 1px }
/* data e etiqueta na mesma linha; a etiqueta so ocupa a largura do texto */
html.uhub-wide dd.uhub-due-dd { flex-direction: row !important; flex-wrap: wrap !important; align-items: center !important; justify-content: flex-start !important; column-gap: 8px; row-gap: 4px }
html.uhub-wide dd.uhub-due-dd > #due-date { width: auto !important; flex: 0 1 auto !important }
.uhub-due-ok { background: #e3fcef; color: #006644 }
.uhub-due-soon { background: #fff7d6; color: #7f5f01 }
.uhub-due-late { background: #ffebe6; color: #bf2600 }
#due-date.active + .uhub-due { display: none }
/* Ajustes: botoes segmentados */
#uhub-settings-panel .sp-seg { display: flex; border: 1px solid var(--uhub-border); border-radius: 4px; overflow: hidden }
#uhub-settings-panel .sp-seg button { flex: 1 1 0; appearance: none; border: 0; background: #fff; color: #172b4d; font: inherit; font-size: 12px; padding: 5px 6px; cursor: pointer }
#uhub-settings-panel .sp-seg button + button { border-left: 1px solid var(--uhub-border) }
#uhub-settings-panel .sp-seg button[aria-pressed="true"] { background: var(--uhub-accent); color: #fff }
#uhub-settings-panel .sp-seg button:disabled { opacity: 0.45; cursor: default }
#uhub-settings-panel .sp-seg button:focus-visible { outline: 2px solid #4c9aff; outline-offset: -2px }
/* Conferencia antes de enviar */
#uhub-sendcheck { margin: 8px 0; padding: 10px 12px; border-radius: 4px; background: #fffae6; border: 1px solid #ffe380; color: #172b4d; font-size: 13px; line-height: 1.4 }
#uhub-sendcheck .sc-head { font-weight: 600; margin-bottom: 6px; color: #974f0c }
#uhub-sendcheck .sc-list { display: flex; flex-direction: column; gap: 8px }
#uhub-sendcheck .sc-item { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px }
#uhub-sendcheck .sc-msg { flex: 1 1 220px; min-width: 0; overflow-wrap: anywhere }
#uhub-sendcheck .sc-acts { display: flex; flex-wrap: wrap; gap: 6px }
#uhub-sendcheck .sc-foot { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; padding-top: 8px; border-top: 1px solid rgba(9, 30, 66, 0.1) }
#uhub-sendcheck .sc-btn { appearance: none; border: 0; height: 26px; padding: 0 10px; border-radius: 3px; font: inherit; font-size: 12px; cursor: pointer; background: rgba(9, 30, 66, 0.08); color: #172b4d; white-space: nowrap }
#uhub-sendcheck .sc-btn:hover { background: rgba(9, 30, 66, 0.14) }
#uhub-sendcheck .sc-btn.sc-fix, #uhub-sendcheck .sc-btn.sc-primary { background: #044099; color: #fff }
#uhub-sendcheck .sc-btn.sc-fix:hover, #uhub-sendcheck .sc-btn.sc-primary:hover { background: #0052cc }
#uhub-sendcheck .sc-btn:disabled { opacity: 0.5; cursor: default }
#uhub-sendcheck .sc-btn:focus-visible { outline: 2px solid #4c9aff; outline-offset: 1px }
#uhub-sendcheck .sc-back { background: transparent }
/* Modo revisao: so anexos (maiores) + comentarios */
#uhub-review-chip { appearance: none; border: 0; display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 8px 0 10px; margin-left: 10px; border-radius: 11px; background: #deebff; color: #044099; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; vertical-align: middle }
#uhub-review-chip { transform: translateY(var(--uhub-chip-dy, 0px)); white-space: nowrap }
#uhub-review-chip:hover { background: #cce0ff }
/* Faixa do modo revisao: Prioridade · Responsavel · Solicitante · Ficar pronto */
#uhub-review-meta { display: none }
html.uhub-wide #uhub-review-meta:not([hidden]) { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; grid-column: 1 / -1; min-width: 0; margin: 0 0 16px; padding: 9px 48px 9px 14px; position: relative; background: var(--uhub-bg-subtle); border: 1px solid var(--uhub-border); border-radius: 6px; box-sizing: border-box; font-size: 14px; line-height: 20px; color: #172b4d; container: uhubrm / inline-size }
html.uhub-wide.uhub-cstack #uhub-review-meta { order: -1 }
#uhub-review-meta .rm-item { display: inline-flex; align-items: center; gap: 6px; min-width: 0; max-width: 100%; white-space: nowrap }
#uhub-review-meta .rm-label { flex: 0 0 auto; font-size: 12px; color: var(--uhub-text-muted) }
@container uhubrm (max-width: 1180px) {
  #uhub-review-meta .rm-item { flex-direction: column; align-items: flex-start; gap: 8px }
  #uhub-review-meta .rm-label { font-size: 11px; font-weight: 600; line-height: 1 }
}
#uhub-review-meta .rm-val { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 4px; min-width: 0 }
#uhub-review-meta .rm-val > * { flex-shrink: 0; max-width: 100% }
#uhub-review-meta .rm-item[hidden] { display: none }
#uhub-review-meta .rm-val > .editable-field:not(.active) { display: inline-flex; align-items: center; gap: 6px; min-width: 0; white-space: nowrap }
/* Edicao inline na faixa: cada campo tem um "espaco" reservado ja no estado fechado (largura minima abaixo) e, ao abrir, o item mantem EXATAMENTE a medida do valor fechado (--rm-w/--rm-h, medidas por ResizeObserver). O campo aberto preenche esse espaco; os botoes salvar/cancelar ficam no lugar nativo do Jira (abaixo, a direita). Nada se move e nada some. */
#uhub-review-meta .rm-val { position: relative; min-height: 24px }
#uhub-review-meta .rm-priority .rm-val { min-width: 200px }
#uhub-review-meta .rm-assignee .rm-val, #uhub-review-meta .rm-reporter .rm-val { min-width: 200px }
#uhub-review-meta .rm-val:has(> .active) { flex-wrap: nowrap; width: var(--rm-w, auto); min-height: var(--rm-h, 0); z-index: 50 }
#uhub-review-meta .rm-val > .active { flex: 1 1 100%; width: 100%; min-width: 0; margin: 0 !important; padding: 0 !important; background: transparent !important; border: 0 !important }
#uhub-review-meta .active form.aui { margin: 0 !important } /* o Jira alarga o formulario (-5px/-30px): na faixa ele fica exatamente no espaco do campo */
#uhub-review-meta .rm-due #due-date { min-width: 100px }
#uhub-review-meta .rm-item { flex: 0 0 auto }
#uhub-review-meta .rm-due .rm-val { flex-wrap: nowrap }
#uhub-review-meta .rm-due .rm-val > .active { flex: 0 0 100px; width: 100px; min-width: 0 }
#uhub-review-meta .rm-due .active .text { width: 100% !important; min-width: 0; box-sizing: border-box }
#uhub-review-meta .rm-val img { flex: 0 0 auto; vertical-align: middle }
#uhub-review-meta .user-hover { display: inline-flex; align-items: center; gap: 6px; min-width: 0 }
#uhub-review-meta .aui-avatar { flex: 0 0 auto }
/* Altura travada: cada valor da faixa mede sempre 24px (conteudo centralizado). Avatar/icone carregando, campo trocado pela atualizacao automatica ou selo de prazo nao mudam mais a altura das linhas (antes a faixa variava 1-2px uns 7s depois de abrir) */
#uhub-review-meta .rm-val:not(:has(> .active)) { height: 24px; min-height: 24px; flex-wrap: nowrap; align-items: center; overflow: visible }
#uhub-review-meta .rm-val:not(:has(> .active)) > * { max-height: 24px }
#uhub-review-meta .aui-avatar, #uhub-review-meta .aui-avatar .aui-avatar-inner { width: 24px !important; height: 24px !important; line-height: 0 }
#uhub-review-meta .aui-avatar img { width: 100% !important; height: 100% !important }
#uhub-review-meta .rm-priority .rm-val img { width: 16px !important; height: 16px !important }
#uhub-review-meta .rm-label { line-height: 16px }
/* Descricao: o Jira prepara a edicao segundos depois de abrir e aplica margem e espacamento no bloco (ele andava 5px). Zerados desde o inicio; o destaque do hover e desenhado por fora (box-shadow), sem empurrar nada */
html.uhub-wide #descriptionmodule #description-val { margin: 0 !important; padding: 0 !important; border-radius: 3px }
html.uhub-wide #descriptionmodule #description-val.inactive:hover { background-color: rgba(9, 30, 66, 0.06) !important; box-shadow: 0 0 0 5px rgba(9, 30, 66, 0.06) }
/* Topbar: avatar e imagens ja reservam 24x24 (comecavam 17x28 e cresciam quando carregavam) */
#header .aui-header-secondary .aui-nav > li > a :is(img, .aui-avatar, .aui-avatar-inner) { width: 24px !important; height: 24px !important; min-width: 24px }
/* Barra lateral recolhida: o Jira insere o rodape (botao de expandir) segundos depois; quem expande e o #uhub-nav-toggle */
html.uhub-wide.uhub-nav-collapsed .aui-sidebar .aui-sidebar-footer { display: none !important }
/* Ajustes > Estado das notificacoes: o bloco de acoes vazio aparecia por um instante e empurrava as secoes */
#uhub-notify-status-box .np-actions:not(:has(*)) { display: none !important }
/* Coluna de comentarios: espaco acima do #activitymodule medido quando a toolbar fica pronta e mantido (o Jira o alterava ~7s depois e a coluna descia 11px) */
html.uhub-wide:not(.uhub-cstack) #uhub-sidebar-scroll[data-uhub-pin] { padding-top: calc(var(--uhub-scr-pt0, 4px) + var(--uhub-addcomment-h, 60px)) !important }
/* campo aberto de fato: a lista desce a altura dele. A troca acontece no mesmo quadro da classe (ao enviar, o Jira tira .active e a lista sobe junto com o campo, sem esperar medida) */
html.uhub-wide:not(.uhub-cstack):has(#addcomment.uhub-pinned-footer.uhub-ac-open:is(.active, :not(.uhub-ac-live))) #uhub-sidebar-scroll { padding-top: calc(4px + var(--uhub-ac-live-h, var(--uhub-addcomment-h, 60px))) !important }
html.uhub-wide:not(.uhub-cstack):has(#addcomment.uhub-pinned-footer.uhub-ac-open:is(.active, :not(.uhub-ac-live))) #uhub-sidebar-scroll[data-uhub-pin] { padding-top: calc(var(--uhub-scr-pt0, 4px) + var(--uhub-ac-live-h, var(--uhub-addcomment-h, 60px))) !important }
html.uhub-wide:not(.uhub-cstack) #uhub-sidebar-scroll[data-uhub-pin] > #activitymodule { margin-top: var(--uhub-act-mt) !important }
/* O Jira prepara a edicao inline segundos depois de abrir: poe a classe inactive (com espacamento e margens proprios) e o lapis, e o nome andava para o lado. Aqui o campo tem o mesmo tamanho antes e depois: espacamento proprio zerado, espaco do lapis reservado desde o primeiro quadro, lapis por cima so no hover */
#uhub-review-meta .rm-val > .editable-field:not(.active) { position: relative; box-sizing: border-box; margin: 0 !important; padding: 0 20px 0 0 !important; border: 0 !important; min-height: 24px; background-clip: padding-box }
#uhub-review-meta .rm-val > .editable-field:not(.active) > .overlay-icon { position: absolute !important; top: 50%; right: 0; left: auto !important; margin: -8px 0 0 !important; float: none !important; transition: opacity 0.12s ease }
#uhub-review-meta .rm-val > .editable-field:not(.active):not(:hover):not(:focus-within) > .overlay-icon { opacity: 0 }
#uhub-review-meta .rm-val > .editable-field:not(.active):hover { background-color: rgba(9, 30, 66, 0.06); border-radius: 3px }
/* Avatar sempre 24px, carregado ou nao (o nome nao pula quando a imagem chega) */
#uhub-review-meta .user-hover > img, #uhub-review-meta .user-hover .aui-avatar { flex: 0 0 24px !important; width: 24px !important; height: 24px !important }
#uhub-meta-info-btn { appearance: none; border: 1px solid transparent; background: transparent; color: var(--uhub-text-muted); width: 26px; height: 26px; padding: 0; margin: -13px 0 0; position: absolute; top: 50%; right: 14px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex: 0 0 auto; transition: background 0.1s ease, color 0.1s ease }
#uhub-meta-info-btn:hover { background: rgba(9, 30, 66, 0.08); color: #172b4d }
#uhub-meta-info-btn.uhub-active { background: #deebff; color: #044099; border-color: rgba(4, 64, 153, 0.25) }
#uhub-meta-info-btn:focus-visible { outline: 2px solid #4c9aff; outline-offset: 1px }
#uhub-meta-info-btn[hidden] { display: none !important }
#uhub-review-meta.uhub-rm-two .rm-item { flex: 1 1 calc(50% - 6px); flex-direction: column; align-items: flex-start; gap: 8px }
#uhub-review-meta.uhub-rm-two .rm-item .rm-label { font-size: 11px; font-weight: 600; line-height: 1 }
#uhub-review-meta.uhub-rm-two .rm-item .rm-val { min-width: 0 }
#uhub-review-meta.uhub-rm-two .rm-priority { order: 1 }
#uhub-review-meta.uhub-rm-two .rm-reporter { order: 2 }
#uhub-review-meta.uhub-rm-two .rm-due { order: 3 }
html.uhub-wide #opsbar-comment-issue_container { display: none !important }
#uhub-review-chip:focus-visible { outline: 2px solid #4c9aff; outline-offset: 1px }
html:not(.uhub-review) #uhub-review-chip { display: none !important }
html.uhub-wide.uhub-review .issue-main-column > *:not(#addcomment):not(:has(#addcomment)), html.uhub-wide.uhub-review:not(.uhub-meta-open) #viewissuesidebar { display: none !important }
html.uhub-wide.uhub-review .aui-group.issue-body { grid-template-columns: minmax(0, 1fr) !important; row-gap: 0 !important }
html.uhub-wide.uhub-review .issue-main-column { min-height: 0 !important; padding-top: 0 !important; padding-bottom: 0 !important }
html.uhub-wide.uhub-review .aui-group.issue-body > #attachmentmodule { grid-column: 1 / -1 !important; margin-top: 0 !important; padding-top: 0 !important; border-top: 0 !important }

/* Telas estreitas: gaveta O conteudo (titulo, toolbar, anexos) usa a largura toda; o painel, quando aberto, cobre a pagina como uma gaveta. */
html.uhub-wide.uhub-narrow header#stalker { margin-right: calc(var(--uhub-col-gap) + var(--uhub-stalker-fix, 0px)) !important }
html.uhub-wide.uhub-narrow .aui-group.issue-body > #attachmentmodule { margin-right: 0 !important }
/* Telas estreitas (gaveta ou empilhar): a toolbar da direita (Email/Exportar) quebra linha em vez de vazar pela esquerda. */
html.uhub-wide.uhub-narrow header#stalker.issue-header, html.uhub-wide.uhub-cstack header#stalker.issue-header { padding-right: 0 !important }
html.uhub-wide header#stalker .aui-toolbar2-inner { display: flex !important; flex-wrap: wrap; align-items: center; gap: var(--uhub-tb-gap, 8px) }
/* Lembrete de status: halo azul suave pulsando (~10 s); estatico se o sistema pede menos movimento */
#opsbar-opsbar-transitions.uhub-status-nudge > .aui-button { animation: uhub-nudge 1.6s ease-in-out 6 }
@keyframes uhub-nudge { 0%, 100% { box-shadow: 0 0 0 0 rgba(0, 82, 204, 0) } 50% { box-shadow: 0 0 0 4px rgba(0, 82, 204, 0.24) } }
@media (prefers-reduced-motion: reduce) { #opsbar-opsbar-transitions.uhub-status-nudge > .aui-button { animation: none; box-shadow: 0 0 0 3px rgba(0, 82, 204, 0.24) } }
/* Prioritize em vermelho (classe uhub-st-prio posta por syncStatusColor): botao de status e etiqueta no menu de transicoes. Classe dobrada para vencer as regras de categoria */
html.uhub-wide header#stalker #opsbar-transitions_more.uhub-st-prio.uhub-st-prio { --uhub-st-bg: #DE350B; background-color: #DE350B !important; border-color: transparent !important; color: #ffffff !important }
html.uhub-wide header#stalker #opsbar-transitions_more.uhub-st-prio.uhub-st-prio > .dropdown-text { color: inherit !important }
html.uhub-wide header#stalker #opsbar-transitions_more.uhub-st-prio.uhub-st-prio:is(:hover, :active, .active, .aui-dropdown2-active, [aria-expanded="true"]) { background-image: linear-gradient(rgba(0, 0, 0, 0.14), rgba(0, 0, 0, 0.14)) !important }
html.uhub-wide #opsbar-transitions_more_drop .jira-issue-status-lozenge.uhub-st-prio { background-color: #DE350B !important; border-color: #DE350B !important; color: #ffffff !important }
/* Botao de status com a cor do status atual (como as etiquetas do menu), em repouso e aberto. A cor vem da categoria que o Jira poe na classe do botao (nao depende do idioma) */
html.uhub-wide header#stalker #opsbar-transitions_more[class*="status-category_"] { --uhub-st-bg: #44516A; background-color: var(--uhub-st-bg) !important; border-color: transparent !important; color: #ffffff !important }
html.uhub-wide header#stalker #opsbar-transitions_more:is([class*="status-category_indeterminate"], [class*="status-category_inprogress"]) { --uhub-st-bg: #1069EC }
html.uhub-wide header#stalker #opsbar-transitions_more:is([class*="status-category_done"], [class*="status-category_success"]) { --uhub-st-bg: #298948 }
html.uhub-wide header#stalker #opsbar-transitions_more[class*="status-category_"] > .dropdown-text { color: inherit !important }
/* Passar o mouse e menu aberto: mesma cor, um tom mais escuro (sobreposicao, para valer com qualquer cor) */
html.uhub-wide header#stalker #opsbar-transitions_more[class*="status-category_"]:is(:hover, :active, .active, .aui-dropdown2-active, [aria-expanded="true"]) { background-image: linear-gradient(rgba(0, 0, 0, 0.14), rgba(0, 0, 0, 0.14)) !important }
/* Botao de status com a cor do status atual (como as etiquetas do menu), em repouso e aberto. A cor vem da categoria que o Jira poe na classe do botao (nao depende do idioma) */
html.uhub-wide header#stalker #opsbar-transitions_more[class*="status-category_"] { --uhub-st-bg: #44516A; background-color: var(--uhub-st-bg) !important; border-color: transparent !important; color: #ffffff !important }
html.uhub-wide header#stalker #opsbar-transitions_more:is([class*="status-category_indeterminate"], [class*="status-category_inprogress"]) { --uhub-st-bg: #1069EC }
html.uhub-wide header#stalker #opsbar-transitions_more:is([class*="status-category_done"], [class*="status-category_success"]) { --uhub-st-bg: #298948 }
html.uhub-wide header#stalker #opsbar-transitions_more[class*="status-category_"] > .dropdown-text { color: inherit !important }
/* Passar o mouse e menu aberto: mesma cor, um tom mais escuro (sobreposicao, para valer com qualquer cor) */
html.uhub-wide header#stalker #opsbar-transitions_more[class*="status-category_"]:is(:hover, :active, .active, .aui-dropdown2-active, [aria-expanded="true"]) { background-image: linear-gradient(rgba(0, 0, 0, 0.14), rgba(0, 0, 0, 0.14)) !important }
html.uhub-wide header#stalker .aui-toolbar2-inner::before, html.uhub-wide header#stalker .aui-toolbar2-inner::after { display: none !important }
html.uhub-wide header#stalker .aui-toolbar2-primary, html.uhub-wide header#stalker .aui-toolbar2-secondary { display: contents !important }
html.uhub-wide header#stalker .aui-toolbar2-primary > li, html.uhub-wide header#stalker .aui-toolbar2-secondary > * { float: none !important; margin: 0 !important }
html.uhub-wide header#stalker .aui-toolbar2-primary > li:not(:has(*)) { display: none !important }
/* Toolbar da issue (command-bar): li e grupos .aui-buttons viram display:contents, entao cada botao e item direto da linha e o espaco entre TODOS e so o gap de 2px (sem margens do AUI). Os botoes nativos ficam com o visual original do Jira (o Editar e a referencia). Ordem: esquerda = Status, Atribuir, Editar, Admin, outros, Mais; o ::after empurra para a direita Compartilhar, Acompanhar, Lembrar e Silenciar. */
html.uhub-wide { --uhub-tb-gap: 4px }
html.uhub-wide header#stalker .ops-menus.aui-toolbar2 { width: 100%; box-sizing: border-box; padding-left: 0 !important; padding-right: 0 !important }
html.uhub-wide header#stalker .ops-menus.aui-toolbar2 .aui-toolbar2-inner { width: 100%; box-sizing: border-box; margin: 0 !important; padding: 0 !important }
html.uhub-wide header#stalker .ops-menus.aui-toolbar2 .aui-toolbar2-inner { display: flex !important; flex-wrap: wrap; align-items: center !important; justify-content: flex-start !important; gap: var(--uhub-tb-gap) !important }
html.uhub-wide header#stalker .ops-menus.aui-toolbar2 :is(.aui-toolbar2-primary, .aui-toolbar2-secondary) > :not([hidden]):not(#opsbar-comment-issue_container), html.uhub-wide header#stalker .ops-menus.aui-toolbar2 .aui-buttons:not([hidden]):not(#opsbar-comment-issue_container) { display: contents !important }
html.uhub-wide header#stalker .ops-menus.aui-toolbar2 .aui-button { margin: 0 !important; border-radius: 3px !important; vertical-align: middle; order: 6 }
html.uhub-wide header#stalker #opsbar-transitions_more { order: 1; margin-left: 0 !important }
html.uhub-wide header#stalker .ops-menus.aui-toolbar2 .aui-toolbar2-inner::before { content: none !important; display: none !important }
html.uhub-wide header#stalker #assign-issue { order: 2 }
html.uhub-wide header#stalker #edit-issue { order: 3 }
html.uhub-wide header#stalker #opsbar-opsbar-admin .aui-button { order: 4 }
html.uhub-wide header#stalker #opsbar-operations_more { order: 7 }
html.uhub-wide header#stalker .ops-menus.aui-toolbar2 .aui-toolbar2-inner::after { content: none !important; display: none !important }
html.uhub-wide header#stalker #uhub-watch-btn { margin-left: auto !important }
html.uhub-wide header#stalker #uhub-tools-btn { order: 8 }
html.uhub-wide header#stalker .ops-menus.aui-toolbar2 .aui-toolbar2-secondary .aui-button { order: 9 }
html.uhub-wide header#stalker #uhub-watch-btn { order: 30 }
html.uhub-wide header#stalker #uhub-remind-btn { order: 31 }
html.uhub-wide header#stalker #uhub-mute-btn { order: 32 }
#uhub-tools_container[hidden] { display: none !important }
/* Toolbar em 2 linhas (uhub-tb-split, decidido em alignCommandBar): se os botoes nao cabem juntos, Acompanhar/Lembrar/Silenciar descem inteiros para a linha de baixo, alinhados a esquerda; o ::after vira a quebra de linha entre os grupos */
html.uhub-wide.uhub-tb-split header#stalker .ops-menus.aui-toolbar2 .aui-toolbar2-inner::after { content: "" !important; display: block !important; flex: 0 0 100% !important; order: 29 !important; width: 0; height: 0; margin: 0; padding: 0 }
html.uhub-wide.uhub-tb-split header#stalker #uhub-watch-btn { margin-left: 0 !important }
/* Rotulos dos botoes nunca quebram */
html.uhub-wide header#stalker .ops-menus.aui-toolbar2 .aui-button { white-space: nowrap }
/* Editar so com o texto, como o Atribuir */
html.uhub-wide header#stalker #edit-issue > :is(.icon, .aui-icon) { display: none !important }
/* Seta do Lembrar: copia exata da seta nativa do "Mais" (remindArrowSync). Mais e Status ficam 100% nativos */
/* Acompanhar/Lembrar: os dois textos ocupam a mesma celula e so o atual aparece; o botao ja nasce com a largura do texto mais longo e nao cresce quando o estado chega (a toolbar nao vira 2 linhas depois e nada abaixo desce) */
html.uhub-wide header#stalker .ops-menus .tb-label { display: inline-grid !important; justify-items: start }
html.uhub-wide header#stalker .ops-menus .tb-label > span { display: block !important; grid-area: 1 / 1 }
html.uhub-wide header#stalker .ops-menus .tb-label > span:not(.tb-show) { visibility: hidden }
/* Lembrar: o estado e lido na hora (armazenamento local), ja nasce certo; sem reserva para "Lembrete", o botao tem so a largura do texto visivel e o espaco ate a seta fica igual ao do "Mais". A reserva continua no Acompanhar, cujo estado chega do Jira depois */
html.uhub-wide header#stalker #uhub-remind-btn .tb-label { display: inline !important }
html.uhub-wide header#stalker #uhub-remind-btn .tb-label > span:not(.tb-show) { display: none !important }
html.uhub-wide header#stalker #uhub-remind-btn .tb-label > span.tb-show { display: inline !important }
/* Em 2 linhas, a quebra entre os grupos e uma linha propria de altura 0 (conta 2 espacos): metade do espaco em cada, total de 4px entre as linhas */
html.uhub-wide.uhub-tb-split header#stalker .ops-menus.aui-toolbar2 .aui-toolbar2-inner { row-gap: calc(var(--uhub-tb-gap) / 2) !important }
/* Estabilidade no carregamento: (1) Email/Compartilhar/Exportar nunca aparecem na toolbar (vao para o menu Compartilhar); (2) altura da linha reservada antes dos botoes do script entrarem; (3) a toolbar fica invisivel, com o espaco reservado, ate se alinhar a faixa; sem script, aparece sozinha em 2,5s */
html.uhub-wide header#stalker .ops-menus [id="opsbar-jira.issue.tools"] { display: none !important }
html.uhub-wide header#stalker .ops-menus.aui-toolbar2 .aui-toolbar2-inner { min-height: 30px }
html.uhub-wide:not(.uhub-cb-ready) header#stalker :is(.ops-menus.aui-toolbar2, .aui-page-header) { visibility: hidden; animation: uhub-cb-show 0s linear 2.5s forwards }
@keyframes uhub-cb-show { to { visibility: visible } }
/* Menu Compartilhar: botoes nativos de opsbar-jira.issue.tools como itens de lista */
#uhub-tools-pop { position: fixed; top: 0; left: 0; min-width: 200px; max-width: calc(100vw - 16px); padding: 4px; box-sizing: border-box; background: var(--uhub-bg, #fff); border: 1px solid var(--uhub-border); border-radius: 4px; box-shadow: 0 8px 24px rgba(9, 30, 66, 0.25); z-index: max(var(--uhub-z-floor, -100000), calc(var(--uhub-z, 500) + 150)); display: none }
#uhub-tools-pop.uhub-open { display: block }
/* Dentro da command-bar, na mesma camada dos menus do Jira e logo abaixo deles (3000): submenus como Exportar abrem na frente */
.command-bar > #uhub-tools-pop { z-index: 2999 }
/* Popup nativo "Compartilhar este item": sempre na frente do menu Compartilhar (posicao calculada em placeSharePop); a seta do Jira e escondida porque aponta para a posicao antiga */
html.uhub-wide #inline-dialog-share-entity-popup-viewissue { z-index: max(3001, calc(var(--uhub-z, 500) + 160)) !important }
html.uhub-wide #inline-dialog-share-entity-popup-viewissue :is(.aui-inline-dialog-arrow, .arrow) { display: none !important }
#uhub-tools-pop .uhub-tools-group, #uhub-tools-pop .uhub-tools-group :is(ul, div, .aui-buttons) { display: flex !important; flex-direction: column; align-items: stretch; gap: 2px; margin: 0 !important; padding: 0 !important; list-style: none; float: none !important; border: 0 }
#uhub-tools-pop .uhub-tools-group li { display: block !important; float: none !important; margin: 0 !important; padding: 0 !important }
#uhub-tools-pop .aui-button { display: flex !important; align-items: center; justify-content: flex-start; gap: 8px; width: 100%; box-sizing: border-box; height: 32px; margin: 0 !important; padding: 0 10px !important; border: 0 !important; border-radius: 3px; background: transparent !important; box-shadow: none !important; color: #172B4D !important; font-size: 14px; font-weight: 400; line-height: 20px; text-align: left; white-space: nowrap }
#uhub-tools-pop .aui-button:hover, #uhub-tools-pop .aui-button:focus-visible { background: rgba(9, 30, 66, 0.08) !important }
html.uhub-wide header#stalker .aui-page-header-main { min-width: 0; flex: 1 1 auto }
/* Paginador ("1 de 20 ‹ ›"): o Jira preenche segundos depois. Fica no canto do cabecalho, por cima, e o titulo ja reserva o espaco desde o primeiro quadro: o titulo nao re-quebra e nada abaixo desce. */
/* O AUI monta o miolo do cabecalho como tabela (display: table), que encolhe ate o tamanho do conteudo: mesmo com o cabecalho na largura da faixa, o titulo ficava espremido e quebrava sem necessidade. Em linha flexivel com 100%: avatar no tamanho dele e o titulo ocupa o resto, ate a borda direita da faixa */
html.uhub-wide header#stalker .aui-page-header-inner { position: relative; display: flex !important; align-items: center; width: 100% !important; box-sizing: border-box; table-layout: auto }
html.uhub-wide header#stalker .aui-page-header-image { display: block !important; flex: 0 0 auto }
/* O AUI poe 20px de espacamento interno em cada lado do cabecalho: a caixa tinha a largura da faixa, mas o conteudo ficava 40px mais estreito. Sem esse espacamento, avatar e titulo vao de borda a borda da faixa, como os botoes da toolbar */
html.uhub-wide header#stalker .aui-page-header { padding-left: 0 !important; padding-right: 0 !important }
html.uhub-wide header#stalker .aui-page-header-inner { margin-left: 0 !important; margin-right: 0 !important }
/* Icone do projeto pequeno (20px) na linha da trilha, a esquerda; o titulo ganha a linha de baixo inteira. O bloco do titulo vira display: contents: trilha, titulo e copiar passam a ser itens diretos da linha flexivel do cabecalho */
html.uhub-wide header#stalker .aui-page-header-main { display: contents !important }
html.uhub-wide header#stalker .aui-page-header-inner { flex-wrap: wrap; align-items: center; column-gap: 0; row-gap: 0 }
html.uhub-wide header#stalker .aui-page-header-image { width: 20px !important; height: 20px; margin: 0 8px 0 0 !important; padding: 0 !important; line-height: 0 }
html.uhub-wide header#stalker .aui-page-header-image :is(.aui-avatar, .aui-avatar-inner, img) { width: 20px !important; height: 20px !important; border-radius: 3px }
/* A trilha ocupa o resto da primeira linha (100% menos icone + espaco): o titulo sempre comeca na linha de baixo */
html.uhub-wide header#stalker .aui-page-header-main > nav { flex: 1 0 calc(100% - 28px) !important; min-width: 0 }
html.uhub-wide header#stalker .aui-page-header-actions { display: block !important; position: absolute !important; top: 0; right: 0; width: auto !important; max-width: 140px; margin: 0 !important; padding: 0 !important; white-space: nowrap }
html.uhub-wide header#stalker .aui-page-header-actions:not(:has(#issue-header-pager *)) { visibility: hidden; pointer-events: none }
/* O espaco do paginador fica reservado so na linha da trilha (curta), e nao no titulo: o titulo usa a largura toda e so quebra quando realmente nao cabe. A altura minima da trilha acomoda o paginador desde o primeiro quadro (nada desce quando ele aparece) */
html.uhub-wide header#stalker:has(#issue-header-pager) .aui-page-header-main > :is(nav, ol) { padding-right: 148px !important; box-sizing: border-box; min-height: 30px }
html.uhub-wide header#stalker:not(:has(#issue-header-pager)) .aui-page-header-actions { display: none !important }
@media (max-width: 600px) { html.uhub-wide header#stalker #summary-val { --uhub-sum-fs: 20px; --uhub-sum-lh: 25px } }
@media (max-width: 480px) { html.uhub-wide header#stalker .aui-page-header-image { display: none !important } html.uhub-wide header#stalker .aui-page-header-main > nav { flex-basis: 100% !important } }
/* Telas estreitas: empilhar Uma coluna so: conteudo, metadados, anexos e, por ultimo, os comentarios (titulo, campo de comentario e lista) como secao normal. */
html.uhub-wide.uhub-cstack header#stalker, html.uhub-wide.uhub-cstack .issue-body-content { margin-right: calc(var(--uhub-col-gap) + var(--uhub-body-fix, 0px)) !important }
html.uhub-wide.uhub-cstack header#stalker { margin-right: calc(var(--uhub-col-gap) + var(--uhub-stalker-fix, 0px)) !important }
html.uhub-wide.uhub-cstack .issue-body-content { padding-bottom: 24px !important }
html.uhub-wide.uhub-cstack .aui-group.issue-body { grid-template-columns: minmax(0, 1fr) !important; row-gap: 0 !important }
html.uhub-wide.uhub-cstack .issue-main-column, html.uhub-wide.uhub-cstack #uhub-sidebar { display: contents !important }
html.uhub-wide.uhub-cstack .issue-main-column > * { grid-column: 1 / -1; min-width: 0 }
html.uhub-wide.uhub-cstack .aui-group.issue-body > #attachmentmodule { grid-column: 1 / -1 !important; order: 2; margin-right: 0 !important }
html.uhub-wide.uhub-cstack #uhub-sidebar-header { order: 3; grid-column: 1 / -1; min-width: 0; margin-top: 24px; border-radius: 4px 4px 0 0; cursor: default }
html.uhub-wide.uhub-cstack #uhub-collapse-btn { display: none !important }
html.uhub-wide.uhub-cstack #addcomment.uhub-pinned-footer { order: 4; grid-column: 1 / -1; position: relative !important; top: auto !important; right: auto !important; width: auto !important; max-width: none !important; max-height: none; overflow: visible; min-width: 0; display: block !important; border: 1px solid var(--uhub-border) !important; border-top: 0 !important; border-bottom: 0 !important; box-shadow: none !important }
html.uhub-wide.uhub-cstack #uhub-sidebar-scroll { order: 5; grid-column: 1 / -1; min-width: 0; display: block !important; overflow: visible !important; padding: 4px 14px 12px !important; background: var(--uhub-bg); border: 1px solid var(--uhub-border); border-radius: 0 0 4px 4px }
/* Abas da atividade: todas numa linha so sempre que cabem; se a ordenacao nao couber ao lado, ela desce
   (a direita) em vez de espremer as abas em duas linhas. As abas so quebram quando nem sozinhas cabem. */
#uhub-sidebar-scroll .tabwrap { flex-wrap: wrap; row-gap: 2px }
#uhub-sidebar-scroll .tabwrap > .tabs-menu { flex: 0 1 auto; max-width: 100%; flex-wrap: wrap; padding-right: 0 !important }
#uhub-sidebar-scroll .tabwrap > .sortwrap { margin-left: auto }
/* Ordem dos comentarios: so o icone, na mesma linha das abas e alinhado a direita */
#uhub-sidebar-scroll .tabwrap { display: flex !important; flex-wrap: nowrap; align-items: center }
#uhub-sidebar-scroll .tabwrap > .tabs-menu { flex: 1 1 auto; min-width: 0 }
#uhub-sidebar-scroll .tabwrap > .sortwrap { flex: 0 0 auto; margin: 0 0 0 4px; padding: 0 }
#uhub-sidebar-scroll .sortwrap .activity-tab-sort-label { display: none !important }
#uhub-sidebar-scroll .sortwrap #sort-button { margin: 0; padding: 0 6px; min-width: 0 }
/* painel mais estreito: espacamento compacto entre as abas (cabem numa linha antes de precisar quebrar) */
#uhub-sidebar-scroll { container-type: inline-size }
@container (max-width: 580px) { #uhub-sidebar-scroll #issue-tabs > li > a { padding-left: 6px !important; padding-right: 6px !important } }
@container (max-width: 500px) { #uhub-sidebar-scroll #issue-tabs > li > a { padding-left: 4px !important; padding-right: 4px !important } }
@container (max-width: 440px) { #uhub-sidebar-scroll #issue-tabs > li > a { font-size: 13px !important; padding-left: 3px !important; padding-right: 3px !important } }
/* Selecao de anexos: visivel no hover ou quando ja ha ao menos 1 anexo selecionado */
html.uhub-att #attachment_thumbnails .uhub-att-sel { position: absolute; top: 5px; left: 5px; z-index: 3; box-sizing: border-box; width: 24px; height: 24px; margin: 0; display: inline-flex; align-items: center; justify-content: center; border-radius: 4px; background: rgba(255, 255, 255, 0.92); box-shadow: 0 1px 3px rgba(9, 30, 66, 0.25); cursor: pointer; transition: opacity 0.12s ease, background 0.12s ease }
html.uhub-att:not(.uhub-att-selecting) #attachment_thumbnails li.attachment-content:not(:hover):not(:focus-within) .uhub-att-sel { opacity: 0; pointer-events: none }
/* Citar, excluir e visualizar (cantos do anexo): so aparecem no hover do proprio anexo; com algum anexo selecionado, ficam visiveis em todos */
html.uhub-att #attachmentmodule #attachment_thumbnails :is(.attachment-delete, .uhub-att-cite, .uhub-att-inspect, .uhub-att-nodel-trash) { transition: opacity 0.12s ease }
html.uhub-att:not(.uhub-att-selecting) #attachmentmodule #attachment_thumbnails li.attachment-content:not(:hover):not(:focus-within) :is(.attachment-delete, .uhub-att-cite, .uhub-att-inspect, .uhub-att-nodel-trash) { opacity: 0 !important; pointer-events: none !important }
html.uhub-att #attachment_thumbnails .uhub-att-sel:hover { background: #deebff }
html.uhub-att #attachment_thumbnails .uhub-att-sel input, #attachmentmodule_heading .uhub-att-selall input { width: 14px; height: 14px; margin: 0; accent-color: #044099; cursor: pointer }
html.uhub-att #attachment_thumbnails .uhub-att-sel:focus-within { outline: 2px solid #4c9aff; outline-offset: 1px }
/* anexo selecionado: moldura na cor de destaque */
html.uhub-att #attachment_thumbnails li.uhub-att-selected .attachment-thumb { box-shadow: 0 0 0 2px #044099 !important; border-color: #044099 !important }
html.uhub-att #attachment_thumbnails li.uhub-att-selected .uhub-att-sel { background: #deebff }
html:not(.uhub-att) .uhub-att-sel, html:not(.uhub-att) .uhub-att-selbar { display: none !important }
/* Barra de acoes da selecao (cabecalho de Anexos): cores distintas e coesas no repouso, atenuadas no hover */
#attachmentmodule_heading .uhub-att-selbar { display: inline-flex; align-items: center; gap: 4px; height: 24px; margin-right: 10px; padding-right: 10px; border-right: 1px solid var(--uhub-border); font-size: 12px; color: #172b4d; transform: translateY(var(--uhub-att-dy, -3px)) }
#attachmentmodule_heading .uhub-att-selbar[hidden] { display: none !important }
#attachmentmodule_heading .uhub-att-selall { width: 26px; height: 24px; display: inline-flex; align-items: center; justify-content: center; border-radius: 3px; cursor: pointer; margin: 0 }
#attachmentmodule_heading .uhub-att-selall:hover { background: rgba(9, 30, 66, 0.08) }
#attachmentmodule_heading .uhub-att-selcount { font-weight: 600; margin-right: 4px; white-space: nowrap; font-variant-numeric: tabular-nums }
#attachmentmodule_heading .uhub-att-selbtn { appearance: none; border: 0; height: 24px; padding: 0 8px 0 6px; border-radius: 3px; display: inline-flex; align-items: center; gap: 4px; font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; white-space: nowrap; transition: background 0.12s ease, color 0.12s ease }
#attachmentmodule_heading .uhub-att-selbtn svg { width: 16px; height: 16px }
#attachmentmodule_heading .uhub-att-selbtn .aui-icon { color: inherit; margin: 0 }
#attachmentmodule_heading .uhub-att-selcmp:not(:disabled) { background: #eae6ff; color: #403294 }
#attachmentmodule_heading .uhub-att-selcmp:hover:not(:disabled) { background: #f3f0ff; color: #5243aa }
#attachmentmodule_heading .uhub-att-selcite:not(:disabled) { background: #deebff; color: #0052cc }
#attachmentmodule_heading .uhub-att-selcite:hover:not(:disabled) { background: #e9f2ff; color: #0065ff }
#attachmentmodule_heading .uhub-att-seldel:not(:disabled) { background: #ffebe6; color: #bf2600 }
#attachmentmodule_heading .uhub-att-seldel:hover:not(:disabled) { background: #fff5f3; color: #de350b }
#attachmentmodule_heading .uhub-att-selbtn:disabled { opacity: 0.45; cursor: not-allowed; background: rgba(9, 30, 66, 0.04); color: #42526e }
#attachmentmodule_heading .uhub-att-selbtn:focus-visible, #attachmentmodule_heading .uhub-att-selclear:focus-visible { outline: 2px solid #4c9aff; outline-offset: 1px }
#attachmentmodule_heading .uhub-att-selclear { appearance: none; border: 0; background: transparent; width: 26px; height: 24px; padding: 0; border-radius: 3px; display: inline-flex; align-items: center; justify-content: center; color: var(--ds-icon, #42526e); cursor: pointer }
#attachmentmodule_heading .uhub-att-selclear:hover { background: rgba(9, 30, 66, 0.08); color: #172b4d }
#uhub-confirm .uc-list { margin: 4px 0 8px; padding: 6px 10px 6px 26px; max-height: 140px; overflow: auto; background: #f4f5f7; border-radius: 4px; font-size: 12px; line-height: 1.6; overflow-wrap: anywhere }
#uhub-confirm .uc-list .uc-more { list-style: none; margin-left: -16px; color: var(--uhub-text-muted) }
/* Janela de confirmacao (excluir todos os anexos) */
#uhub-confirm-backdrop { position: fixed; inset: 0; background: rgba(9, 30, 66, 0.54); z-index: 2147483000; display: flex; align-items: center; justify-content: center }
#uhub-confirm { background: #fff; border-radius: 6px; box-shadow: 0 8px 32px rgba(9, 30, 66, 0.35); width: 420px; max-width: calc(100vw - 32px); padding: 20px 24px; font-size: 14px; color: #172b4d; line-height: 1.45 }
#uhub-confirm h2 { margin: 0 0 8px; font-size: 18px; font-weight: 600; color: #bf2600 }
#uhub-confirm .uc-msg { margin: 0 0 6px }
#uhub-confirm .uc-sub { margin: 0; color: var(--uhub-text-muted); font-size: 12px }
#uhub-confirm .uc-progress { margin-top: 10px; font-size: 13px; min-height: 18px }
#uhub-confirm .uc-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px }
#uhub-confirm .uc-actions button { appearance: none; border: 1px solid transparent; border-radius: 4px; padding: 7px 14px; font: inherit; font-size: 14px; cursor: pointer }
#uhub-confirm .uc-cancel { background: #f4f5f7; color: #172b4d }
#uhub-confirm .uc-cancel:hover { background: #ebecf0 }
#uhub-confirm .uc-ok { background: #de350b; color: #fff; font-weight: 600 }
#uhub-confirm .uc-ok:hover { background: #bf2600 }
#uhub-confirm button:disabled { opacity: 0.5; cursor: default }
/* Descricao: texto sempre em 14px (leitura e edicao) */
html.uhub-wide #description-val .user-content-block, html.uhub-wide #description-val .user-content-block *:not(.aui-icon), html.uhub-wide #description-val textarea { font-size: 14px !important }

/* Selo "Aguardando voce" no cabecalho da coluna */
#uhub-waiting { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; font-weight: 600; line-height: 18px; padding: 0 8px; border-radius: 9px; background: rgba(255, 255, 255, 0.2); color: #ffffff }
#uhub-waiting[data-level="warn"] { background: #ffab00; color: #172b4d }
#uhub-waiting[data-level="late"] { background: #de350b; color: #ffffff }
/* Comentario ainda nao lido: faixa vermelha a esquerda ate ser visto */
#uhub-sidebar-scroll .uhub-unread { box-shadow: inset 3px 0 0 #de350b; border-radius: 4px }
/* Botoes da toolbar (acompanhar e lembrete): icone + texto no estilo do botao Editar. O texto reserva a largura do maior rotulo (os dois rotulos ficam empilhados e so um aparece), entao o botao nunca muda de tamanho. Desligado: fundo #F3F4F5. Ligado: acompanhar verde #35B47E, lembrete dourado #C98600, texto e icone brancos. O de acompanhar nasce invisivel (reserva o espaco) ate saber o estado. */
#uhub-notify-status_container { display: inline-flex; align-items: center; gap: 2px !important; margin: 0 !important }
/* O AUI poe 10px entre .aui-button vizinhos; aqui o espaco e so o gap de 2px */
#uhub-notify-status_container > .aui-button, #uhub-tools_container > .aui-button { margin: 0 !important }
/* Acompanhar, Lembrar, Silenciar e Compartilhar: mesmo .aui-button e mesma marcacao do Editar (icone 16px + espaco + .trigger-label), entao herdam do Jira altura, texto, fundo e distancia icone-texto. Aqui so as cores de estado. */
#uhub-watch-btn.aui-button, #uhub-remind-btn.aui-button, #uhub-mute-btn.aui-button, #uhub-tools-btn.aui-button { text-decoration: none; transition: background-color 0.15s ease, color 0.15s ease }
.uhub-tb-ic { text-indent: 0 !important; overflow: visible !important; color: inherit }
.uhub-tb-ic::before { content: none !important }
.uhub-tb-ic svg { display: block; width: 16px; height: 16px }
#uhub-watch-btn .tb-label, #uhub-remind-btn .tb-label { display: inline-grid; white-space: nowrap }
#uhub-watch-btn .tb-label > span, #uhub-remind-btn .tb-label > span { grid-area: 1 / 1; text-align: left }
#uhub-watch-btn .tb-label > span:not(.tb-show), #uhub-remind-btn .tb-label > span:not(.tb-show) { visibility: hidden }
#uhub-watch-btn[data-on=""] { visibility: hidden }
#uhub-mute-btn[data-on="1"] { background: #DE350B; color: #FFFFFF }
#uhub-mute-btn[data-on="1"]:hover { background: #BF2600; color: #FFFFFF }
#uhub-watch-btn[data-on="1"] { background: #35B47E; color: #FFFFFF }
#uhub-watch-btn[data-on="1"]:hover { background: #2C9A6B; color: #FFFFFF }
#uhub-remind-btn[data-on="1"] { background: #C98600; color: #FFFFFF }
#uhub-remind-btn[data-on="1"]:hover { background: #A66E00; color: #FFFFFF }
#uhub-watch-btn:focus-visible, #uhub-remind-btn:focus-visible, #uhub-mute-btn:focus-visible, #uhub-tools-btn:focus-visible { outline: 2px solid #4c9aff; outline-offset: 1px }
#uhub-notify-pop .np-field-label { margin: 12px 0 6px; color: var(--uhub-text-muted); font-weight: 600 }
#uhub-notify-pop .np-snooze-row + .np-snooze-row { margin-top: 8px }
#uhub-notify-pop .np-snooze-row.np-custom { flex-wrap: nowrap }
#uhub-notify-pop .np-snooze-row.np-custom input { flex: 1 1 auto; min-width: 0; height: 30px; box-sizing: border-box; padding: 0 8px; border: 1px solid var(--uhub-border); border-radius: 4px; background: #ffffff; color: #172b4d; font: inherit }
#uhub-notify-pop .np-snooze-row.np-custom button { flex: 0 0 auto; height: 30px; background: var(--uhub-accent); color: #ffffff; font-weight: 600 }
#uhub-notify-pop .np-snooze-row.np-custom button:hover { background: var(--uhub-accent-hover); color: #ffffff }
/* Calendario do Lembrar: janela flutuante sobre o menu, como o calendario do "Ficar pronto". Visual vem do CSS do calendario do Jira. */
#uhub-snooze-cal { position: fixed; top: 0; left: 0; z-index: max(var(--uhub-z-floor, -100000), calc(var(--uhub-z, 500) + 160)); border-radius: 3px; box-shadow: 0 4px 8px -2px rgba(9, 30, 66, 0.25), 0 0 1px rgba(9, 30, 66, 0.31) }
#uhub-snooze-cal .calendar.uhub-cal { position: static !important; display: block !important; inset: auto !important; width: 240px; max-width: calc(100vw - 16px); margin: 0; box-sizing: border-box; z-index: auto !important }
#uhub-snooze-cal .uhub-cal .title { cursor: default }
#uhub-snooze-cal .uhub-cal td.day.uhub-past { opacity: 0.4; cursor: not-allowed }
#uhub-snooze-cal .uhub-cal td.day.uhub-past:hover { background: transparent }
#uhub-snooze-cal .uhub-cal .uhub-cal-time { display: flex; align-items: center; justify-content: center; gap: 4px; margin: 6px 0 0; font-size: 12px; line-height: 24px }
#uhub-snooze-cal .uhub-cal .uhub-cal-time label { margin-right: 4px; color: #6B778C; font-weight: 600 }
#uhub-snooze-cal .uhub-cal .uhub-cal-time select { height: 24px; box-sizing: border-box; padding: 0 4px; border: 1px solid #DFE1E6; border-radius: 3px; background: #ffffff; color: #172b4d; font: inherit; font-variant-numeric: tabular-nums; cursor: pointer }
#uhub-snooze-cal .uhub-cal .uhub-cal-time select:focus-visible, #uhub-snooze-cal .uhub-cal td.day:focus-visible { outline: 2px solid #4c9aff; outline-offset: 1px }
#uhub-snooze-cal .uhub-cal .actions-row .confirm:disabled { opacity: 0.5; cursor: not-allowed }
/* Reserva: so entra se o CSS do calendario do Jira nao estiver carregado na pagina */
#uhub-snooze-cal .uhub-cal.uhub-cal-fallback { background: #ffffff; border-radius: 3px; padding: 8px; color: #172b4d }
#uhub-snooze-cal .uhub-cal-fallback .title { margin: 0 0 6px; font-size: 14px; font-weight: 600; text-align: center }
#uhub-snooze-cal .uhub-cal-fallback .nav-row { display: flex; justify-content: space-between; gap: 2px; margin-bottom: 6px }
#uhub-snooze-cal .uhub-cal-fallback :is(.nav-row, .actions-row) button { appearance: none; border: 0; background: #f4f5f7; color: #172b4d; border-radius: 3px; height: 24px; padding: 0 8px; font: inherit; cursor: pointer }
#uhub-snooze-cal .uhub-cal-fallback table { width: 100%; border-collapse: collapse }
#uhub-snooze-cal .uhub-cal-fallback :is(th, td) { height: 24px; text-align: center; font-weight: 400 }
#uhub-snooze-cal .uhub-cal-fallback .wn, #uhub-snooze-cal .uhub-cal-fallback .weekend { color: #6b778c }
#uhub-snooze-cal .uhub-cal-fallback td.day { cursor: pointer; border-radius: 3px }
#uhub-snooze-cal .uhub-cal-fallback td.day:hover { background: #ebecf0 }
#uhub-snooze-cal .uhub-cal-fallback td.today { font-weight: 700; color: #0052cc }
#uhub-snooze-cal .uhub-cal-fallback td.selected { background: #0052cc; color: #ffffff }
#uhub-snooze-cal .uhub-cal-fallback .ttip { margin-top: 6px; text-align: center; color: #6b778c }
#uhub-snooze-cal .uhub-cal-fallback .actions-row { display: flex; justify-content: flex-end; gap: 6px; margin-top: 8px }
#uhub-snooze-cal .uhub-cal-fallback .actions-row .confirm { background: #0052cc; color: #ffffff }
#uhub-notify-pop { position: fixed; top: var(--uhub-np-top, 120px); left: var(--uhub-np-left, 16px); width: 260px; max-width: calc(100vw - 16px); box-sizing: border-box; padding: 4px 0; background: #FFFFFF; border: 0; border-radius: 3px; box-shadow: 0 4px 8px -2px rgba(9, 30, 66, 0.25), 0 0 1px rgba(9, 30, 66, 0.31); z-index: max(var(--uhub-z-floor, -100000), calc(var(--uhub-z, 500) + 150)); display: none; font-size: 14px; color: #172B4D; line-height: 20px }
/* Menu Lembrar no padrao dos menus do Jira (dropdown2): titulo de secao, itens, divisoria */
#uhub-notify-pop .np2-heading { padding: 8px 12px 4px; font-size: 12px; font-weight: 600; line-height: 16px; color: #6B778C; text-transform: uppercase }
#uhub-notify-pop .np2-item { appearance: none; display: flex; align-items: center; gap: 8px; width: 100%; min-height: 30px; box-sizing: border-box; margin: 0; padding: 5px 12px; border: 0; border-radius: 0; background: transparent; color: #172B4D; font: inherit; font-size: 14px; line-height: 20px; text-align: left; cursor: pointer }
#uhub-notify-pop .np2-item:hover, #uhub-notify-pop .np2-item[aria-expanded="true"] { background: #EBECF0 }
#uhub-notify-pop .np2-item:focus-visible { outline: none; background: #EBECF0; box-shadow: inset 0 0 0 2px #4C9AFF }
#uhub-notify-pop .np2-label { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
#uhub-notify-pop .np2-when { flex: 0 0 auto; display: inline-flex; align-items: center; color: #6B778C; font-size: 12px; font-variant-numeric: tabular-nums }
#uhub-notify-pop .np2-when svg { display: block }
#uhub-notify-pop .np2-sep { height: 0; margin: 4px 0; border-top: 1px solid #EBECF0 }
#uhub-notify-pop .np2-current { display: flex; align-items: center; gap: 8px; margin: 2px 8px 4px; padding: 6px 8px; border-radius: 3px; background: #FFFAE6 }
#uhub-notify-pop .np2-current-ic { display: inline-flex; color: #C98600 }
#uhub-notify-pop .np2-current-ic svg { display: block }
#uhub-notify-pop .np2-current-txt { flex: 1 1 auto; min-width: 0; font-weight: 600; font-variant-numeric: tabular-nums }
#uhub-notify-pop .np2-link { appearance: none; flex: 0 0 auto; margin: 0; padding: 0; border: 0; background: none; color: #0052CC; font: inherit; font-size: 14px; cursor: pointer }
#uhub-notify-pop .np2-link:hover { color: #0065FF; text-decoration: underline }
#uhub-notify-pop .np2-link:focus-visible { outline: 2px solid #4C9AFF; outline-offset: 1px; border-radius: 2px }
#uhub-notify-pop.uhub-open { display: block }
#uhub-notify-pop .np-head { padding: 10px 14px; font-weight: 700; font-size: 13px; border-bottom: 1px solid var(--uhub-border); background: var(--uhub-bg-subtle); border-radius: 4px 4px 0 0 }
#uhub-notify-pop .np-body { padding: 12px 14px }
#uhub-notify-status-box .np-row { display: flex; gap: 8px; align-items: baseline; margin-bottom: 6px }
#uhub-notify-status-box .np-row b { flex: 0 0 96px; font-weight: 600; color: var(--uhub-text-muted) }
#uhub-notify-status-box .np-summary { display: flex; gap: 8px; align-items: center; font-weight: 600; margin-bottom: 10px }
#uhub-notify-status-box .np-summary i { width: 10px; height: 10px; border-radius: 50%; flex: 0 0 auto; background: #97a0af }
#uhub-notify-status-box[data-state="ok"] .np-summary i { background: #36b37e }
#uhub-notify-status-box[data-state="untested"] .np-summary i { background: #ffab00 }
#uhub-notify-status-box[data-state="error"] .np-summary i { background: #de350b }
#uhub-notify-status-box .np-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px }
#uhub-notify-pop .np-snooze-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center }
#uhub-notify-pop .np-snooze-row button { appearance: none; border: 0; background: rgba(9, 30, 66, 0.06); color: #172b4d; border-radius: 3px; height: 26px; padding: 0 10px; font: inherit; font-size: 12px; cursor: pointer; font-variant-numeric: tabular-nums }
#uhub-notify-pop .np-snooze-row button:hover { background: #deebff; color: #044099 }
#uhub-notify-pop .np-snooze-on { font-size: 12px; color: #044099; font-weight: 600; margin-right: 4px }
#uhub-notify-status-box .np-actions button { appearance: none; border: 1px solid var(--uhub-border); background: var(--uhub-bg-subtle); border-radius: 4px; min-height: 30px; padding: 0 12px; color: #172b4d; cursor: pointer }
#uhub-notify-status-box .np-actions button.np-primary { background: var(--uhub-accent); border-color: var(--uhub-accent); color: #fff }
#uhub-notify-status-box .np-actions button:hover { filter: brightness(0.96) }
#uhub-notify-status-box .np-ask { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--uhub-border) }
#uhub-notify-status-box .np-tips { margin: 8px 0 0; padding-left: 16px; color: #42526e }
#uhub-notify-status-box .np-tips li { margin-bottom: 4px }
/* Telas pequenas: aperta paddings; a estrategia de 3 colunas continua, nunca vira overlay, mas fica justa (o botao de recolher comentarios ajuda) */
@media (max-width: 720px) { html.uhub-wide .aui-page-panel-inner { padding-left: 8px !important; padding-right: 8px !important } }
`);
  }
  // Helpers de leitura do DOM do Jira
  function getIssueType() {
    const el = q1('#type-val');
    return el ? el.textContent.trim().toLowerCase() : '';
  }
  function isInternalReview() {
    try {
      const t = getIssueType();
      if (t.includes(TARGET_TYPE)) return true;
      const n = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return ['revisao interna', 'revision interna', 'revision interne'].some((x) => n.includes(x));
    } catch (e) {
      try { diag({ kind: 'is-internal-review', err: String((e && e.message) || e) }); } catch {}
      return false;
    }
  }
  function getIssueKey() {
    const meta = q1('meta[name="ajs-issue-key"]');
    if (meta) return meta.content;
    const el = q1('#key-val');
    return el ? el.textContent.trim() : null;
  }
  // Icones inline
  const ICON_REFRESH = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M13.65 2.35A7.958 7.958 0 0 0 8 0C3.58 0 0 3.58 0 8s3.58 8 8 8a7.98 7.98 0 0 0 7.75-6h-2.08A5.98 5.98 0 0 1 8 14a6 6 0 1 1 4.24-10.24L9 7h7V0l-2.35 2.35Z" fill="currentColor"/></svg>';
  const ICON_COLLAPSE = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 6l5 5 5-5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_EXPAND = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 10l5-5 5 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_NAV_EXPAND = '<svg width="10" height="10" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M6 3l5 5-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_NAV_COLLAPSE = '<svg width="10" height="10" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M10 3l-5 5 5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_SETTINGS = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 10.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" stroke="currentColor" stroke-width="1.3"/><path d="M13 8.5v-1l-1.4-.3a4.4 4.4 0 0 0-.5-1.2l.8-1.2-.7-.7-1.2.8a4.4 4.4 0 0 0-1.2-.5L8.5 3h-1l-.3 1.4a4.4 4.4 0 0 0-1.2.5l-1.2-.8-.7.7.8 1.2a4.4 4.4 0 0 0-.5 1.2L3 7.5v1l1.4.3c.1.4.3.8.5 1.2l-.8 1.2.7.7 1.2-.8c.4.2.8.4 1.2.5l.3 1.4h1l.3-1.4c.4-.1.8-.3 1.2-.5l1.2.8.7-.7-.8-1.2c.2-.4.4-.8.5-1.2L13 8.5Z" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>';
  const ICON_CLOSE = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 3l10 10M13 3 3 13" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  function buildSidebar() {
    if (gid('uhub-sidebar')) return;
    const activityModule = gid('activitymodule');
    if (!activityModule) return;
    const sidebar = mk('div');
    sidebar.id = 'uhub-sidebar';
    const header = mk('div');
    header.id = 'uhub-sidebar-header';
    const title = mk('span');
    title.id = 'uhub-sidebar-title';
    title.textContent = 'Comentários';
    header.appendChild(title);
    const collapseBtn = mk('button');
    collapseBtn.id = 'uhub-collapse-btn';
    collapseBtn.title = 'Minimizar painel de comentários';
    collapseBtn.innerHTML = ICON_COLLAPSE;
    const setCollapsed = (collapsed) => {
      const root = document.documentElement;
      narrow.autoCollapsed = false;
      narrow.autoExpanded = false;
      root.classList.add('uhub-anim');
      clearTimeout(setCollapsed._t);
      setCollapsed._t = setTimeout(() => root.classList.remove('uhub-anim'), 260);
      try {
        const w0 = parseFloat(root.style.getPropertyValue('--uhub-att-w'));
        if (w0 > 0) { perRowInfo.hold = w0; perRowInfo.holdWin = window.innerWidth; }
      } catch (e) { perRowLog(e); }
      root.classList.toggle('uhub-comments-collapsed', collapsed);
      applyResponsive();
      syncCollapseBtn();
      updateSettingsWarning();
      measureEdgeFix();
    };
    collapseBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      setCollapsed(!document.documentElement.classList.contains('uhub-comments-collapsed'));
    });
    header.addEventListener('click', (ev) => {
      if (!document.documentElement.classList.contains('uhub-comments-collapsed')) return;
      if (ev.target.closest('button') && ev.target.closest('button') !== collapseBtn) return;
      setCollapsed(false);
    });
    header.appendChild(collapseBtn);
    const scrollArea = mk('div');
    scrollArea.id = 'uhub-sidebar-scroll';
    ensureToastEl();
    scrollArea.appendChild(activityModule);
    pinAddCommentInPlace();
    sidebar.appendChild(header);
    sidebar.appendChild(scrollArea);
    document.body.appendChild(sidebar);
    state.sidebarEl = sidebar;
    syncCollapseBtn();
  }
  function ensureToastEl() {
    let toast = gid('uhub-refresh-toast');
    if (!toast) {
      toast = mk('div');
      toast.id = 'uhub-refresh-toast';
      toast.textContent = 'Atualizado';
    }
    if (document.body && toast.parentElement !== document.body) {
      document.body.appendChild(toast);
    }
    return toast;
  }
  // Aplica position:fixed no #addcomment SEM tira-lo do DOM original, fazendo-o aparecer visualmente como o
  // rodape da sidebar de comentarios.
  function pinAddCommentInPlace() {
    const addCommentModule = gid('addcomment');
    if (!addCommentModule) return;
    addCommentModule.classList.add('uhub-pinned-footer');
  }
  function showToast(msg, duration = 1600) {
    const toast = ensureToastEl();
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('uhub-show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toast.classList.remove('uhub-show'), duration);
  }
  // Aplicacao das larguras configuraveis + painel de ajustes
  const MAIN_MIN_SAFE_WIDTH = 480;
  // Layout responsivo - Tela >= dockMinWidth (padrao 1880px): 3 colunas lado a lado, sem sobreposicao. A coluna
  // de comentarios ocupa ~30% da tela (no maximo a largura configurada) e os metadados ~36% do conteudo (no
  // maximo a largura configurada, no minimo 300px). - Tela menor: os comentarios viram um painel flutuante de
  // altura total por cima da pagina (minimizavel para a barra do rodape), e a pagina passa a usar a largura
  // toda. - Se o conteudo principal ficar com menos de 480px, os metadados descem para baixo da Descricao, na
  // largura total.
  const LAYOUT = { gap: 24, edge: 24, chatMin: 360, mainMinDock: 600, floatTopOffset: 46 };
  const MAX_CONTENT_W = 3840;
  const DOCK_MIN_W = 1920;
  function computeLayout() {
    const root = document.documentElement;
    const W = root.clientWidth || window.innerWidth;
    // acima de 3840px o conteudo fica centralizado numa "janela" de 3840px; so o fundo estica
    const Wc = Math.min(W, MAX_CONTENT_W);
    const off = Math.max(0, Math.floor((W - Wc) / 2));
    const navW = root.classList.contains('uhub-nav-collapsed') ? NAV_COLLAPSED_WIDTH : 280;
    const avail = Wc - navW - 32;
    const collapsed = root.classList.contains('uhub-comments-collapsed');
    const fullW = collapsed || root.classList.contains('uhub-narrow') || root.classList.contains('uhub-cstack');
    // comentarios: padrao e maximo = 45% da pagina; o conteudo (esquerda) usa o resto
    // (borda esquerda 16px + respiro entre colunas 24px + borda direita 24px = 64px)
    const cap = Math.round(Wc * CHAT_MAX_RATIO);
    const mode = W >= DOCK_MIN_W ? 'dock' : 'float';
    let chatW = Math.max(240, Math.min(cap, Wc - LAYOUT.gap * 2));
    const defW = chatW;
    let content = fullW ? avail - LAYOUT.edge : Math.max(240, Wc - navW - 64 - chatW);
    try {
      const u = chatUserW();
      if (u && mode === 'dock') {
        chatW = Math.round(Math.max(Math.min(Wc / 3, 640), Math.min(cap, Wc - LAYOUT.gap * 2, u)));
        if (!fullW) content = Math.max(240, Wc - navW - 64 - chatW);
      }
    } catch (e) { try { diag({ kind: 'chat-resize', msg: String((e && e.message) || e) }); } catch {} }
    return { W, Wc, off, mode, chatW, defW, content, main: content };
  }
  // Telas estreitas (< NARROW_W): o painel de comentarios vira uma gaveta que abre minimizada (o titulo e o
  // conteudo usam a largura toda) ou, se escolhido em Ajustes, uma secao normal abaixo dos anexos (Empilhar).
  // Ao voltar a uma tela larga, o painel volta ao estado de antes.
  const NARROW_W = 1000;
  const CHAT_MAX_RATIO = 0.45;
  const narrow = { mode: '', autoCollapsed: false, autoExpanded: false };
  function narrowPref() {
    try { return prefs.narrowLayout === 'stack' ? 'stack' : 'drawer'; } catch (e) { return 'drawer'; }
  }
  function cstackOn() {
    return document.documentElement.classList.contains('uhub-cstack');
  }
  function syncCollapseBtn() {
    const btn = gid('uhub-collapse-btn');
    if (!btn) return;
    const collapsed = document.documentElement.classList.contains('uhub-comments-collapsed');
    const html = collapsed ? ICON_EXPAND : ICON_COLLAPSE;
    if (btn.innerHTML !== html) btn.innerHTML = html;
    const t = collapsed ? 'Restaurar painel de comentários' : 'Minimizar painel de comentários';
    if (btn.title !== t) btn.title = t;
  }
  // O painel mora no <body>; empilhado, ele entra na grade da issue (depois dos anexos). Se o Jira recriar a
  // grade, volta para o lugar certo.
  function placeSidebar() {
    const sb = gid('uhub-sidebar') || (state.sidebarEl && !state.sidebarEl.isConnected ? state.sidebarEl : null);
    if (!sb || !state.applied) return;
    const want = cstackOn() ? q1('.aui-group.issue-body') : document.body;
    if (want && sb.parentElement !== want) want.appendChild(sb);
  }
  function applyNarrow(W) {
    const root = document.documentElement;
    const want = W < NARROW_W ? narrowPref() : 'wide';
    if (want === narrow.mode) return;
    const prev = narrow.mode;
    narrow.mode = want;
    const isCollapsed = () => root.classList.contains('uhub-comments-collapsed');
    if (prev === 'drawer' && narrow.autoCollapsed && isCollapsed()) root.classList.remove('uhub-comments-collapsed');
    if (prev === 'stack' && narrow.autoExpanded) root.classList.add('uhub-comments-collapsed');
    narrow.autoCollapsed = false;
    narrow.autoExpanded = false;
    root.classList.toggle('uhub-narrow', want === 'drawer');
    root.classList.toggle('uhub-cstack', want === 'stack');
    if (want === 'drawer' && !isCollapsed()) { root.classList.add('uhub-comments-collapsed'); narrow.autoCollapsed = true; }
    if (want === 'stack' && isCollapsed()) { root.classList.remove('uhub-comments-collapsed'); narrow.autoExpanded = true; }
    syncCollapseBtn();
    placeSidebar();
    if (prev && typeof measureHeaderHeight === 'function' && state.applied) setTimeout(() => { try { measureHeaderHeight(); measureEdgeFix(); placeMyAvatar(); } catch {} }, 0);
  }
  // Alça na borda esquerda dos comentários: arrastar muda a largura, clique duplo volta ao padrão
  function chatUserW() {
    if (chatUserW.v === undefined) { try { chatUserW.v = Number(GM_getValue('uhub-chat-w', 0)) || 0; } catch (e) { chatUserW.v = 0; } }
    return chatUserW.v;
  }
  function chatResizeLog(e) { try { diag({ kind: 'chat-resize', msg: String((e && e.message) || e) }); } catch {} }
  function chatBounds() {
    const root = document.documentElement;
    const W = root.clientWidth || window.innerWidth;
    const Wc = Math.min(W, MAX_CONTENT_W);
    return { min: Math.round(Math.min(Wc / 3, 640)), max: Math.round(Math.min(Wc * CHAT_MAX_RATIO, Wc - LAYOUT.gap * 2)) };
  }
  function syncChatField() {
    try {
      const f = q1('#uhub-settings-panel .sp-field[data-chatw]');
      if (!f) return;
      const inp = f.querySelector('input[type="range"]');
      const val = f.querySelector('.sp-val');
      const hint = f.querySelector('.sp-hint');
      if (!inp || !val || !hint) return;
      const root = document.documentElement;
      const L = computeLayout();
      const b = chatBounds();
      inp.min = b.min;
      inp.max = b.max;
      inp.value = L.chatW;
      val.textContent = `${L.chatW}px`;
      inp.disabled = L.mode !== 'dock' || root.classList.contains('uhub-narrow') || root.classList.contains('uhub-cstack');
      const txt = inp.disabled
        ? 'Disponível em telas a partir de 1920px.'
        : 'Também dá para arrastar a borda esquerda dos comentários; clique duplo restaura o padrão.';
      if (hint.textContent !== txt) hint.textContent = txt;
      syncAllResetButtons();
    } catch (e) { chatResizeLog(e); }
  }
  function buildChatWidthField() {
    const field = mk('div');
    field.className = 'sp-field';
    field.dataset.chatw = '1';
    const lb = mk('label');
    const t = mk('span');
    t.textContent = 'Largura dos comentários';
    const val = mk('span');
    val.className = 'sp-val';
    lb.appendChild(t);
    lb.appendChild(val);
    lb.appendChild(makeParamResetButton('chatWidth', '45% da tela'));
    const inp = mk('input');
    inp.type = 'range';
    inp.step = 1;
    inp.addEventListener('input', () => {
      try { chatUserW.v = Math.round(Number(inp.value)) || 0; applyResponsive(); } catch (e) { chatResizeLog(e); }
    });
    inp.addEventListener('change', () => {
      try { GM_setValue('uhub-chat-w', chatUserW.v || 0); measureEdgeFix(); } catch (e) { chatResizeLog(e); }
    });
    const hint = mk('div');
    hint.className = 'sp-hint';
    field.appendChild(lb);
    field.appendChild(inp);
    field.appendChild(hint);
    return field;
  }
  function ensureSidebarResizer() {
    try {
      if (gid('uhub-sidebar-resizer')) return;
      if (!gid('uhub-sidebar')) {
        ensureSidebarResizer.tries = (ensureSidebarResizer.tries || 0) + 1;
        if (ensureSidebarResizer.tries < 20) setTimeout(() => { try { ensureSidebarResizer(); } catch (e) { chatResizeLog(e); } }, 500);
        return;
      }
      const h = mk('div');
      h.id = 'uhub-sidebar-resizer';
      h.title = 'Arraste para mudar a largura • clique duplo para voltar ao padrão';
      let drag = null;
      h.addEventListener('pointerdown', (ev) => {
        try {
          if (ev.button !== 0) return;
          ev.preventDefault();
          drag = { moved: false };
          h.setPointerCapture(ev.pointerId);
          h.classList.add('uhub-dragging');
          document.documentElement.classList.add('uhub-resizing');
        } catch (e) { chatResizeLog(e); }
      });
      h.addEventListener('pointermove', (ev) => {
        try {
          if (!drag) return;
          const root = document.documentElement;
          const W = root.clientWidth || window.innerWidth;
          const Wc = Math.min(W, MAX_CONTENT_W);
          const off = Math.max(0, Math.floor((W - Wc) / 2));
          const right = W - off - LAYOUT.gap;
          const w = Math.round(Math.max(Math.min(Wc / 3, 640), Math.min(Wc * CHAT_MAX_RATIO, right - ev.clientX)));
          if (w === chatUserW.v) return;
          drag.moved = true;
          chatUserW.v = w;
          applyResponsive();
        } catch (e) { chatResizeLog(e); }
      });
      const end = (ev) => {
        try {
          if (!drag) return;
          const moved = drag.moved;
          drag = null;
          h.classList.remove('uhub-dragging');
          document.documentElement.classList.remove('uhub-resizing');
          try { h.releasePointerCapture(ev.pointerId); } catch {}
          if (moved) {
            GM_setValue('uhub-chat-w', chatUserW.v);
            try { measureEdgeFix(); } catch {}
          }
        } catch (e) { chatResizeLog(e); }
      };
      h.addEventListener('pointerup', end);
      h.addEventListener('pointercancel', end);
      h.addEventListener('dblclick', () => {
        try {
          chatUserW.v = 0;
          GM_setValue('uhub-chat-w', 0);
          applyResponsive();
          try { measureEdgeFix(); } catch {}
        } catch (e) { chatResizeLog(e); }
      });
      document.body.appendChild(h);
    } catch (e) { chatResizeLog(e); }
  }
  let lastLayout = null;
  function applyResponsive() {
    const root = document.documentElement;
    applyNarrow(root.clientWidth || window.innerWidth);
    const L = computeLayout();
    lastLayout = L;
    const set = (k, v) => { if (root.style.getPropertyValue(k) !== v) root.style.setProperty(k, v); };
    set('--uhub-sidebar-w', `${L.chatW}px`);
    set('--uhub-edge-off', `${L.off}px`);
    root.classList.toggle('uhub-capped', L.off > 0);
    const wasFloat = root.classList.contains('uhub-float');
    root.classList.toggle('uhub-float', L.mode === 'float');
    if (wasFloat !== (L.mode === 'float') && typeof measureHeaderHeight === 'function' && state.applied) measureHeaderHeight();
    try { ensureSidebarResizer(); } catch (e) { chatResizeLog(e); }
    syncChatField();
    return L;
  }
  function applyColumnWidths() {
    const root = document.documentElement;
    applyResponsive();
    applyAttWidth();
    syncAttachmentControls();
    updateSettingsWarning();
    measureEdgeFix();
  }
  function updateSettingsWarning() {
    const warning = gid('uhub-settings-warning');
    if (!warning) return;
    const L = computeLayout();
    const mainW = L.main;
    if (mainW < MAIN_MIN_SAFE_WIDTH) {
      warning.textContent = `⚠ Nesta largura de tela o conteúdo principal fica com ~${Math.max(0, Math.round(mainW))}px — abaixo do confortável (${MAIN_MIN_SAFE_WIDTH}px).`;
      warning.classList.add('uhub-show');
    } else {
      warning.classList.remove('uhub-show');
    }
  }
  const ICON_RESET_PARAM = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 8a5.5 5.5 0 1 0 1.7-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M2.2 1.8v3.6h3.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function isParamDefault(key) {
    if (key === 'chatWidth') return !chatUserW();
    if (key === 'sidebarWidth' || key === 'dockMinWidth') return true; // não são mais configuráveis
    if (key in DEFAULTS) return settings[key] === DEFAULTS[key];
    if (key in AUTO_DEFAULTS) return prefs[key] === AUTO_DEFAULTS[key];
    return true;
  }
  function areAllParamsDefault() {
    return Object.keys(DEFAULTS).every(isParamDefault) && Object.keys(AUTO_DEFAULTS).every(isParamDefault) && isParamDefault('chatWidth');
  }
  function resetParam(key) {
    if (key === 'chatWidth') {
      try { chatUserW.v = 0; GM_setValue('uhub-chat-w', 0); applyResponsive(); measureEdgeFix(); } catch (e) { chatResizeLog(e); }
      return;
    }
    if (key === 'dockMinWidth' || key === 'sidebarWidth') {
      settings[key] = saveSetting(key, DEFAULTS[key]);
      applyColumnWidths();
      refreshSliderUI();
      return;
    }
    if (key === 'attSize') {
      setAttSize(DEFAULTS.attSize);
      return;
    }
    if (!(key in AUTO_DEFAULTS)) return;
    savePref(key, AUTO_DEFAULTS[key]);
    if (key === 'narrowLayout') {
      applyColumnWidths();
      positionNavToggle();
    } else if (key === 'attProportional') {
      syncAttachmentControls();
    } else if (key === 'betaViewer') {
      if (!prefs.betaViewer) closeBetaViewer();
      qa('#attachment_thumbnails li.attachment-content').forEach(addAttachmentCiteButton);
      syncAttSelection();
    } else if (key === 'autoRefresh') {
      if (prefs.autoRefresh) {
        auto.stopped = false;
        auto.failures = 0;
        scheduleAutoRefresh(0.2);
      } else {
        stopAutoRefreshTimer();
        setStatus('Atualização automática desligada');
      }
    } else if (key === 'autoRefreshSec') {
      if (prefs.autoRefresh && !auto.stopped) {
        refreshAutoStatusText();
        if (!isTabVisible()) scheduleAutoRefresh(nextDelaySec());
      }
    }
  }
  function resetAllParams() {
    try { chatUserW.v = 0; GM_setValue('uhub-chat-w', 0); } catch (e) { chatResizeLog(e); }
    Object.keys(DEFAULTS).forEach((k) => { settings[k] = saveSetting(k, DEFAULTS[k]); });
    Object.keys(AUTO_DEFAULTS).forEach((k) => { savePref(k, AUTO_DEFAULTS[k]); });
    applyColumnWidths();
    refreshSliderUI();
    refreshAllTileResolutions();
    positionNavToggle();
    if (prefs.autoRefresh) {
      auto.stopped = false;
      auto.failures = 0;
      scheduleAutoRefresh(0.2);
    } else {
      stopAutoRefreshTimer();
      setStatus('Atualização automática desligada');
    }
  }
  function makeParamResetButton(key, defaultLabel) {
    const b = mk('button');
    b.type = 'button';
    b.className = 'sp-item-reset';
    b.dataset.resetKey = key;
    const tip = defaultLabel ? `Restaurar padrão (${defaultLabel})` : 'Restaurar padrão';
    b.title = tip;
    b.setAttribute('aria-label', tip);
    b.innerHTML = ICON_RESET_PARAM;
    b.disabled = isParamDefault(key);
    b.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      resetParam(key);
    });
    return b;
  }
  function syncAllResetButtons() {
    const panel = gid('uhub-settings-panel');
    if (!panel) return;
    panel.querySelectorAll('.sp-item-reset[data-reset-key]').forEach((b) => {
      b.disabled = isParamDefault(b.dataset.resetKey);
    });
    const allBtn = gid('uhub-reset-all');
    if (allBtn) allBtn.disabled = areAllParamsDefault();
  }
  function buildSettingsPanel() {
    if (gid('uhub-settings-panel')) return;
    const panel = mk('div');
    panel.id = 'uhub-settings-panel';
    const header = mk('div');
    header.className = 'sp-header';
    const ver = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) ? ` <span style="font-weight:400;color:#6b778c;font-size:11px">v${GM_info.script.version}</span>` : '';
    header.innerHTML = `<strong>Ajustes${ver}</strong>`;
    const closeBtn = mk('button');
    closeBtn.innerHTML = ICON_CLOSE;
    closeBtn.title = 'Fechar';
    closeBtn.addEventListener('click', () => toggleSettingsPanel(false));
    header.appendChild(closeBtn);
    const body = mk('div');
    body.className = 'sp-body';
    const warning = mk('div');
    warning.id = 'uhub-settings-warning';
    warning.className = 'sp-warning';
    body.appendChild(warning);
    const layoutSec = mk('div');
    layoutSec.className = 'sp-section';
    layoutSec.innerHTML = '<div class="sp-section-title">Comentários</div>';
    body.appendChild(layoutSec);
    layoutSec.appendChild(buildChatWidthField());
    layoutSec.appendChild(buildChoiceField({
      key: 'narrowLayout',
      label: `Comentários em telas estreitas (< ${NARROW_W}px)`,
      defaultLabel: 'Gaveta',
      options: [['drawer', 'Gaveta'], ['stack', 'Empilhar']],
      hint: () => ({
        drawer: 'O painel abre minimizado no rodapé e, ao abrir, cobre a página. O conteúdo usa a largura toda.',
        stack: 'Os comentários viram uma seção normal abaixo dos anexos, sem nada sobreposto.',
      })[narrowPref()],
      onChange: () => { applyColumnWidths(); positionNavToggle(); },
    }));
    const sc = buildCheckboxRow('sendCheck', 'Conferir o comentário antes de enviar');
    sc.input.addEventListener('change', () => savePref('sendCheck', sc.input.checked));
    layoutSec.appendChild(sc.row);
    const scHint = mk('div');
    scHint.className = 'sp-hint';
    scHint.textContent = 'Avisa antes de enviar se há anexo mencionado mas não citado, @ sem marcar ninguém ou comentário novo que você ainda não leu.';
    layoutSec.appendChild(scHint);
    const resetBtn = mk('button');
    resetBtn.id = 'uhub-reset-all';
    resetBtn.type = 'button';
    resetBtn.className = 'sp-reset';
    resetBtn.textContent = 'Restaurar tudo';
    resetBtn.disabled = areAllParamsDefault();
    resetBtn.addEventListener('click', resetAllParams);


    body.appendChild(buildAutoRefreshSection());
    body.appendChild(buildDiagnosticsSection());
    const footer = mk('div');
    footer.className = 'sp-section sp-footer';
    footer.appendChild(resetBtn);
    body.appendChild(footer);
    panel.appendChild(header);
    panel.appendChild(body);
    document.body.appendChild(panel);
    renderNotifyStatus();
  }
  function buildBetaSection() {
    const wrap = mk('div');
    wrap.className = 'sp-section';
    wrap.innerHTML = '<div class="sp-section-title">Visualizador 1:1 e comparador <span class="sp-beta-tag">Beta</span></div>';
    const bv = buildCheckboxRow('betaViewer', 'Ativar leitor vertical 1:1 e comparador de imagens nos anexos');
    bv.input.addEventListener('change', () => {
      savePref('betaViewer', bv.input.checked);
      if (!prefs.betaViewer) closeBetaViewer();
      qa('#attachment_thumbnails li.attachment-content').forEach(addAttachmentCiteButton);
      syncAttSelection();
    });
    wrap.appendChild(bv.row);
    const hint = mk('div');
    hint.className = 'sp-hint';
    hint.textContent = 'Adiciona o ícone de olho nas imagens para leitura 1:1 (com Light vs Dark quando houver _dm) e a opção "Comparar" ao selecionar 2 ou mais imagens.';
    wrap.appendChild(hint);
    return wrap;
  }
  function buildDiagnosticsReport() {
    let entries = [];
    try { entries = JSON.parse(GM_getValue('uhub-diag', '[]')) || []; } catch (e) { entries = []; }
    return JSON.stringify({
      script: (typeof GM_info !== 'undefined' && GM_info.script) ? GM_info.script.version : '',
      when: new Date().toISOString(),
      ua: navigator.userAgent,
      state: capturePageDiagnosticState(),
      history: entries,
    }, null, 2);
  }
  function buildDiagnosticsSection() {
    const wrap = mk('div');
    wrap.className = 'sp-section';
    wrap.innerHTML = '<div class="sp-section-title">Diagnóstico</div>';
    const row = mk('div');
    row.style.cssText = 'display:flex;gap:6px';
    const b = mk('button');
    b.type = 'button';
    b.className = 'sp-reset';
    b.style.flex = '1 1 0';
    b.textContent = 'Copiar diagnóstico';
    b.addEventListener('click', async () => {
      const ok = await copyText(buildDiagnosticsReport());
      showToast(ok ? 'Diagnóstico copiado — cole na conversa' : 'Não foi possível copiar', 3000);
    });
    const dl = mk('button');
    dl.type = 'button';
    dl.className = 'sp-reset';
    dl.style.flex = '0 0 auto';
    dl.style.width = 'auto';
    dl.style.padding = '8px 10px';
    dl.textContent = 'Baixar .txt';
    dl.title = 'Baixar arquivo .txt com o relatório completo de diagnóstico';
    dl.addEventListener('click', () => {
      try {
        const report = buildDiagnosticsReport();
        const blob = new Blob([report], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = mk('a');
        const key = (state.issueKey || getIssueKey() || 'jira').replace(/[^A-Za-z0-9_-]/g, '');
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        a.href = url;
        a.download = `diagnostico-${key}-${stamp}.txt`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        showToast('Arquivo .txt baixado', 2500);
      } catch (e) {
        showToast('Não foi possível baixar o arquivo', 3000);
      }
    });
    row.appendChild(b);
    row.appendChild(dl);
    const hint = mk('div');
    hint.className = 'sp-hint';
    hint.textContent = 'Coleta a estrutura da tela, estado do editor, seleção de anexos e eventos recentes para auditoria.';
    wrap.appendChild(row);
    wrap.appendChild(hint);
    return wrap;
  }
  function buildSliderField({ key, label, defaultLabel, hint, onChange }) {
    const field = mk('div');
    field.className = 'sp-field';
    field.dataset.key = key;
    const labelEl = mk('label');
    const labelText = mk('span');
    labelText.textContent = label;
    const valEl = mk('span');
    valEl.className = 'sp-val';
    valEl.textContent = `${settings[key]}px`;
    labelEl.appendChild(labelText);
    labelEl.appendChild(valEl);
    labelEl.appendChild(makeParamResetButton(key, defaultLabel || `${DEFAULTS[key]}px`));
    const input = mk('input');
    input.type = 'range';
    input.min = LIMITS[key].min;
    input.max = LIMITS[key].max;
    input.step = 10;
    input.value = settings[key];
    input.addEventListener('input', () => {
      const value = Number(input.value);
      settings[key] = saveSetting(key, value);
      valEl.textContent = `${settings[key]}px`;
      applyColumnWidths();
      syncAllResetButtons();
      if (onChange) onChange();
    });
    const hintEl = mk('div');
    hintEl.className = 'sp-hint';
    hintEl.textContent = hint;
    field.appendChild(labelEl);
    field.appendChild(input);
    field.appendChild(hintEl);
    return field;
  }
  function refreshSliderUI() {
    const panel = gid('uhub-settings-panel');
    if (!panel) return;
    for (const key of Object.keys(settings)) {
      const field = panel.querySelector(`.sp-field[data-key="${key}"]`);
      if (!field) continue;
      field.querySelector('input[type="range"]').value = settings[key];
      field.querySelector('.sp-val').textContent = `${settings[key]}px`;
    }
    updateSettingsWarning();
    syncAllResetButtons();
  }
  function positionSettingsPanel() {
    const btn = gid('uhub-settings-btn');
    const root = document.documentElement;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const top = Math.max(8, Math.round(r.bottom + 6));
    const right = Math.max(8, Math.round(window.innerWidth - r.right));
    root.style.setProperty('--uhub-sp-top', `${top}px`);
    root.style.setProperty('--uhub-sp-right', `${right}px`);
  }
  function toggleSettingsPanel(force) {
    const panel = gid('uhub-settings-panel');
    if (!panel) return;
    const shouldOpen = force !== undefined ? force : !panel.classList.contains('uhub-open');
    if (shouldOpen) {
      toggleNotifyPopover(false);
      toggleMetaPopover(false);
      positionSettingsPanel();
    }
    panel.classList.toggle('uhub-open', shouldOpen);
    const btn = gid('uhub-settings-btn');
    if (btn) {
      btn.classList.toggle('uhub-active', shouldOpen);
      btn.setAttribute('aria-expanded', String(shouldOpen));
    }
    if (shouldOpen) { updateSettingsWarning(); syncChatField(); renderNotifyStatus(); }
  }
  // ---------- Engrenagem de Ajustes na topbar do Jira ----------
  const ICON_SETTINGS_HEADER = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"></path></svg>';
  function onSettingsBtnClick(ev) {
    ev.preventDefault();
    ev.stopPropagation();
    toggleSettingsPanel();
  }
  const ICON_REVIEW_HEADER = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3"></path><rect x="8" y="8" width="8" height="8" rx="1.5"></rect></svg>';
  const ICON_REFRESH_HEADER = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"></path><path d="M21 3v6h-6"></path></svg>';
  const ICON_LAYOUT_TOGGLE_ON = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="6"></rect><circle cx="16" cy="12" r="2.5" fill="currentColor"></circle></svg>';
  const ICON_LAYOUT_TOGGLE_OFF = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="6"></rect><circle cx="8" cy="12" r="2.5"></circle></svg>';
  function onRefreshBtnClick(ev) {
    ev.preventDefault();
    ev.stopPropagation();
    refreshComments();
  }
  // ---------- Aviso "Versão X atualizada" na topbar ---------- O número vem do @version do cabeçalho do script (GM_info), então mudar a versão lá já muda a mensagem. Aparece 1 vez por navegador, só quando a versão é maior que a última já mostrada. Fica 15s (contados só com a aba visível) e some com fade out.
  function showUpdatePill() {
    const upLog = (e) => { try { diag({ kind: 'update-pill', err: String((e && e.message) || e) }); } catch {} };
    try {
      const cur = String((typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '').trim();
      if (!cur) return;
      const nums = (v) => String(v || '').split('.').map((n) => parseInt(n, 10) || 0);
      const isNewer = (a, b) => {
        const x = nums(a);
        const y = nums(b);
        for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
          const d = (x[i] || 0) - (y[i] || 0);
          if (d !== 0) return d > 0;
        }
        return false;
      };
      const seen = () => String(GM_getValue('uhub-ver-seen', '') || '');
      if (gid('uhub-update-pill') || !isNewer(cur, seen())) return;
      const go = () => {
        try {
          if (gid('uhub-update-pill') || !isNewer(cur, seen())) return;
          const sec = q1('#header .aui-header-secondary');
          if (!sec || !sec.parentElement) return;
          GM_setValue('uhub-ver-seen', cur);
          const pill = mk('span');
          pill.id = 'uhub-update-pill';
          pill.setAttribute('role', 'status');
          pill.textContent = `Versão ${cur} atualizada ✓`;
          pill.style.cssText = 'flex:0 1 auto;min-width:0;align-self:center;box-sizing:border-box;margin:0 4px 0 8px;padding:0 12px;height:24px;line-height:24px;border-radius:999px;background:#7886BA;color:#ffffff;font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;opacity:0';
          sec.parentElement.insertBefore(pill, sec);
          try { refitHeader(true); } catch (e) { upLog(e); }
          const fin = pill.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'ease-out', fill: 'forwards' });
          let breath = null;
          fin.onfinish = () => {
            try {
              pill.style.opacity = '1';
              fin.cancel();
              breath = pill.animate([{ opacity: 1 }, { opacity: 0.5 }, { opacity: 1 }], { duration: 3200, iterations: 1, easing: 'ease-in-out' });
            } catch (e) { upLog(e); }
          };
          setTimeout(() => {
            try {
              const now = Number(getComputedStyle(pill).opacity);
              const from = Number.isFinite(now) ? now : 1;
              if (breath) breath.cancel();
              fin.cancel();
              pill.style.opacity = String(from);
              const out = pill.animate([{ opacity: from }, { opacity: 0 }], { duration: 900, easing: 'ease-in', fill: 'forwards' });
              out.onfinish = () => { try { pill.remove(); refitHeader(true); } catch (e) { upLog(e); } };
            } catch (e) {
              upLog(e);
              try { pill.remove(); } catch {}
            }
          }, 15000);
        } catch (e) {
          upLog(e);
          const p = gid('uhub-update-pill');
          if (p) p.remove();
        }
      };
      if (document.visibilityState === 'visible') go();
      else if (!showUpdatePill.waiting) {
        showUpdatePill.waiting = true;
        const onVis = () => {
          if (document.visibilityState !== 'visible') return;
          document.removeEventListener('visibilitychange', onVis);
          showUpdatePill.waiting = false;
          go();
        };
        document.addEventListener('visibilitychange', onVis);
      }
    } catch (e) { upLog(e); }
  }
  function makeHeaderLink(id, liId, label, title, icon, onClick) {
    const li = mk('li');
    li.id = liId;
    const a = mk('a');
    a.id = id;
    a.className = 'aui-nav-link aui-button-round';
    a.href = '#';
    a.setAttribute('role', 'button');
    a.setAttribute('aria-label', label);
    a.title = title;
    a.innerHTML = icon;
    a.addEventListener('click', onClick);
    li.appendChild(a);
    return li;
  }
  // Icones do script na topbar do Jira, imediatamente a esquerda da busca (revisao, atualizar, ajustes, interruptor do layout | Pesquisa)
  function buildHeaderSettingsButton() {
    const quick = gid('quicksearch-menu');
    const secondary = quick && quick.parentElement;
    const nav = gid('uhub-settings-header-nav');
    if (nav && nav.querySelector('#uhub-refresh-btn') && nav.querySelector('#uhub-settings-btn') && nav.querySelector('#uhub-review-btn') && nav.querySelector('#uhub-layout-toggle')) {
      syncReviewButton();
      syncLayoutToggle();
      return;
    }
    const inTopbar = (id) => { const e = gid(id); return !!(e && e.closest('#uhub-settings-header-nav')); };
    if (!secondary && gid('uhub-settings-btn') && gid('uhub-refresh-btn')) return;
    if (secondary) {
      ['uhub-refresh-btn', 'uhub-settings-btn', 'uhub-layout-toggle'].forEach((id) => {
        const e = gid(id);
        if (e && !inTopbar(id)) e.remove();
      });
      if (nav) nav.remove();
      const ul = mk('ul');
      ul.className = 'aui-nav';
      ul.id = 'uhub-settings-header-nav';
      const refreshLi = makeHeaderLink('uhub-refresh-btn', 'uhub-refresh-header-item',
        'Atualizar tudo sem recarregar a página', 'Atualizar tudo (sem recarregar a página)',
        ICON_REFRESH_HEADER, onRefreshBtnClick);
      const gearLi = makeHeaderLink('uhub-settings-btn', 'uhub-settings-header-item',
        'Ajustes do Layout Enhanced', 'Ajustes do layout (larguras, atualização e notificações)',
        ICON_SETTINGS_HEADER, onSettingsBtnClick);
      gearLi.firstChild.setAttribute('aria-expanded', 'false');
      const reviewLi = makeHeaderLink('uhub-review-btn', 'uhub-review-header-item',
        'Modo revisão', 'Modo revisão: só os anexos (grandes) e os comentários. Clique de novo ou Esc para voltar.',
        ICON_REVIEW_HEADER, onReviewBtnClick);
      const toggleLi = makeHeaderLink('uhub-layout-toggle', 'uhub-layout-toggle-item',
        'Alternar layout otimizado', 'Layout Enhanced ativado (clique para voltar ao padrão do Jira)',
        ICON_LAYOUT_TOGGLE_ON, onLayoutToggleClick);
      try { ul.appendChild(ncBuildBell()); } catch (e) { ncLog(e); }
      ul.appendChild(reviewLi);
      ul.appendChild(refreshLi);
      ul.appendChild(gearLi);
      ul.appendChild(toggleLi);
      secondary.insertBefore(ul, quick);
      showUpdatePill();
      syncReviewButton();
      syncLayoutToggle();
      refitHeader(true);
      if (auto.status) setStatus(auto.status);
      return;
    }
    const header = gid('uhub-sidebar-header');
    const collapse = gid('uhub-collapse-btn');
    if (!header) return;
    if (!gid('uhub-refresh-btn')) {
      const r = mk('button');
      r.id = 'uhub-refresh-btn';
      r.title = 'Atualizar tudo (sem recarregar a página)';
      r.innerHTML = ICON_REFRESH;
      r.addEventListener('click', onRefreshBtnClick);
      header.insertBefore(r, collapse || null);
    }
    if (!gid('uhub-settings-btn')) {
      const g = mk('button');
      g.id = 'uhub-settings-btn';
      g.title = 'Ajustes do layout';
      g.innerHTML = ICON_SETTINGS;
      g.addEventListener('click', onSettingsBtnClick);
      header.insertBefore(g, gid('uhub-refresh-btn'));
    }
  }
  // Fecha paineis flutuantes ao clicar fora ou com Esc
  function onDocPointerDownForPanels(ev) {
    const t = ev.target;
    const panel = gid('uhub-settings-panel');
    if (panel && panel.classList.contains('uhub-open')
        && !panel.contains(t) && !(t.closest && t.closest('#uhub-settings-btn'))) {
      toggleSettingsPanel(false);
    }
    const pop = gid('uhub-notify-pop');
    if (pop && pop.classList.contains('uhub-open')
        && !pop.contains(t) && !(t.closest && t.closest('#uhub-remind-btn, #uhub-snooze-cal'))) {
      toggleNotifyPopover(false);
    }
    const tp = gid('uhub-tools-pop');
    if (tp && tp.classList.contains('uhub-open') && !tp.contains(t)
        && !(t.closest && t.closest('#uhub-tools-btn, .aui-dropdown2, .aui-inline-dialog, aui-inline-dialog, .jira-dialog, .aui-dialog2, .aui-blanket'))) {
      toggleToolsPop(false);
    }
    const sb = gid('viewissuesidebar');
    if (metaPopoverOpen() && sb && !sb.contains(t) && !(t.closest && t.closest('#uhub-meta-info-btn'))) {
      if (!(t.closest && t.closest('.aui-dropdown2, .aui-dialog2, .jira-dialog, .aui-inline-dialog, aui-inline-dialog'))) {
        toggleMetaPopover(false);
      }
    }
  }
  function onDocKeyDownForPanels(ev) {
    if (ev.key !== 'Escape') return;
    if (snoozeCalOpen()) { closeSnoozeCal(true); return; }
    toggleSettingsPanel(false);
    toggleNotifyPopover(false);
    toggleMetaPopover(false);
    toggleToolsPop(false);
  }
  // Refresh de comentarios (manual e automatico) + notificacoes Estrategia: 1. Deteccao leve e periodica via
  // API REST do Jira (/rest/api/2/issue/{key}/comment, JSON pequeno). Se a REST nao estiver disponivel, cai
  // para o HTML do painel de comentarios. 2. So quando algo mudou (comentario novo, editado ou apagado) o
  // painel visivel e recarregado — preservando a posicao de leitura, os comentarios recolhidos e sem mexer no
  // campo de novo comentario. 3. Comentarios novos de outras pessoas geram notificacao do navegador (sem
  // duplicar entre abas da mesma issue) e ficam destacados na lista.
  const COMMENT_TAB_KEY = 'com.atlassian.jira.plugin.system.issuetabpanels:comment-tabpanel';
  const ALL_TAB_KEY = 'com.atlassian.jira.plugin.system.issuetabpanels:all-tabpanel';
  const REFRESH_TARGET_SELECTORS = [
    '#activitymodule',
    '#comment-tabpanel-tabpanel',
    '#issue_actions_container',
    '.issuePanelWrapper',
  ];
  const ACTIVE_TAB_SEC = 1;
  const AUTO_DEFAULTS = { autoRefresh: true, autoRefreshSec: 15, notifyEnabled: true, notifyWhenFocused: true, notifyAutoSec: 30, reminderEnabled: true, reminderMin: 30, attProportional: true, attGroup: 'stack', attSens: 'normal', dueReminder: true, dueHour: 8, sendCheck: true, narrowLayout: 'drawer', betaViewer: true, sharedPolling: true };
  const AUTO_CHOICES = { attGroup: ['off', 'stack', 'frame'], attSens: ['estrito', 'normal', 'amplo'], narrowLayout: ['drawer', 'stack'] };
  const AUTO_LIMITS = { autoRefreshSec: { min: 15, max: 300 }, reminderMin: { min: 5, max: 120 }, notifyAutoSec: { min: 5, max: 120 }, dueHour: { min: 0, max: 23 } };
  const MAX_BACKOFF_SEC = 300;
  function isTabVisible() {
    return document.visibilityState === 'visible';
  }
  function currentIntervalSec() {
    return isTabVisible() ? ACTIVE_TAB_SEC : prefs.autoRefreshSec;
  }
  function autoStatusSummary() {
    if (!prefs.autoRefresh) return 'Atualização automática desligada';
    return (isTabVisible()
      ? `Atualização automática a cada 1s (aba ativa · ${prefs.autoRefreshSec}s em 2º plano)`
      : `Atualização automática a cada ${prefs.autoRefreshSec}s (2º plano)`) + hubLabel();
  }
  function refreshAutoStatusText() {
    if (!prefs.autoRefresh) { setStatus('Atualização automática desligada'); return; }
    if (auto.stopped || auto.failures) return;
    const suffix = auto.lastCheckAt ? ` · última verificação ${new Date(auto.lastCheckAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : '';
    setStatus(`${autoStatusSummary()}${suffix}`);
  }
  function loadPref(key) {
    const v = GM_getValue(key, null);
    if (v === null || v === undefined) return AUTO_DEFAULTS[key];
    if (AUTO_CHOICES[key]) return AUTO_CHOICES[key].includes(String(v)) ? String(v) : AUTO_DEFAULTS[key];
    if (typeof AUTO_DEFAULTS[key] === 'boolean') return v === true || v === 'true';
    const n = Number(v);
    if (Number.isNaN(n)) return AUTO_DEFAULTS[key];
    const lim = AUTO_LIMITS[key];
    return lim ? Math.max(lim.min, Math.min(lim.max, n)) : n;
  }
  function savePref(key, value) {
    GM_setValue(key, value);
    prefs[key] = loadPref(key);
    syncPrefInputs();
    updateNotifyIndicator();
    return prefs[key];
  }
  const prefs = {
    autoRefresh: loadPref('autoRefresh'),
    autoRefreshSec: loadPref('autoRefreshSec'),
    notifyEnabled: loadPref('notifyEnabled'),
    notifyWhenFocused: loadPref('notifyWhenFocused'),
    notifyAutoSec: loadPref('notifyAutoSec'),
    reminderEnabled: loadPref('reminderEnabled'),
    reminderMin: loadPref('reminderMin'),
    attProportional: loadPref('attProportional'),
    attGroup: loadPref('attGroup'),
    attSens: loadPref('attSens'),
    dueReminder: loadPref('dueReminder'),
    dueHour: loadPref('dueHour'),
    sendCheck: loadPref('sendCheck'),
    narrowLayout: loadPref('narrowLayout'),
    betaViewer: true, // sempre ativo (não configurável)
    sharedPolling: true, // sempre ativa (não configurável)
  };
  const auto = {
    timer: null,
    running: false,
    stopped: false,
    seenIds: null,
    lastSignature: null,
    pendingDomUpdate: false,
    failures: 0,
    restAvailable: true,
    lastCheckAt: 0,
    status: '',
  };
  // ---------- utilidades ---------- Sempre o MESMO endereco da pagina aberta (nunca o "base URL" configurado
  // no Jira): se o Jira for acessado por outro dominio/protocolo, uma URL diferente seria bloqueada pelo
  // navegador (CORS). Respeita instalacoes em subcaminho.
  function jiraBaseUrl() {
    const meta = q1('meta[name="ajs-context-path"]');
    const ctx = (meta && meta.content ? meta.content : '').replace(/\/+$/, '');
    return location.origin + ctx;
  }
  function currentUser() {
    const meta = q1('meta[name="ajs-remote-user"]');
    return meta && meta.content ? meta.content.trim().toLowerCase() : '';
  }
  function scrollAreaEl() {
    return gid('uhub-sidebar-scroll');
  }
  function activeTabKey() {
    const sa = scrollAreaEl();
    const li = (sa && sa.querySelector('#issue-tabs li.active-tab')) || q1('#issue-tabs li.active-tab');
    return (li && li.dataset && li.dataset.key) || COMMENT_TAB_KEY;
  }
  function tabShowsComments(key) {
    return key === COMMENT_TAB_KEY || key === ALL_TAB_KEY;
  }
  function domCommentIds(root) {
    const ids = new Set();
    if (!root) return ids;
    root.querySelectorAll('[id^="comment-"]').forEach((el) => {
      const m = /^comment-(\d+)$/.exec(el.id);
      if (m) ids.add(m[1]);
    });
    return ids;
  }
  function cleanText(t) {
    return String(t || '')
      .replace(/\[~([^\]]+)\]/g, '@$1')
      .replace(/\{[^}]*\}/g, '')
      .replace(/[*_+^~]{1,2}([^*_+^~]+)[*_+^~]{1,2}/g, '$1')
      .replace(/!\S+!/g, '[imagem]')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function hashString(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    return String(h);
  }
  function isLoginPage(doc) {
    return !!doc.querySelector('#login-form, form[name="loginform"], input[name="os_username"]');
  }
  class RefreshError extends Error {
    constructor(kind, message) { super(message); this.kind = kind; }
  }
  // ---------- deteccao (lista de comentarios) ----------
  async function fetchSnapshotRest(key) {
    const res = await fetch(`${jiraBaseUrl()}/rest/api/2/issue/${encodeURIComponent(key)}/comment?_=${Date.now()}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (res.status === 401) throw new RefreshError('session', 'HTTP 401');
    if (!res.ok) throw new RefreshError(res.status === 403 || res.status === 404 ? 'rest-unavailable' : 'http', 'HTTP ' + res.status);
    const type = res.headers.get('content-type') || '';
    if (!type.includes('json')) throw new RefreshError('rest-unavailable', 'resposta nao-JSON');
    const data = await res.json();
    const list = Array.isArray(data && data.comments) ? data.comments : null;
    if (!list) throw new RefreshError('rest-unavailable', 'formato inesperado');
    return list.map((c) => ({
      id: String(c.id),
      authorName: ((c.author && (c.author.name || c.author.key || c.author.emailAddress)) || '').toLowerCase(),
      authorDisplay: (c.author && c.author.displayName) || 'Alguém',
      text: cleanText(c.body),
      created: String(c.created || ''),
      version: String(c.updated || c.created || ''),
    }));
  }
  async function fetchPanelDoc(tabKey) {
    const key = state.issueKey;
    const base = `${jiraBaseUrl()}/browse/${encodeURIComponent(key)}?page=${encodeURIComponent(tabKey)}`;
    const urls = [`${base}&decorator=none&_=${Date.now()}`, `${base}&_=${Date.now()}`];
    let lastErr = null;
    for (const url of urls) {
      try {
        const res = await fetch(url, {
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        if (res.status === 401) throw new RefreshError('session', 'HTTP 401');
        if (!res.ok) throw new RefreshError('http', 'HTTP ' + res.status);
        const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
        if (isLoginPage(doc)) throw new RefreshError('session', 'pagina de login');
        if (REFRESH_TARGET_SELECTORS.some((sel) => doc.querySelector(sel))) return doc;
        lastErr = new RefreshError('format', 'painel nao encontrado na resposta');
      } catch (err) {
        if (err.kind === 'session') throw err;
        lastErr = err;
      }
    }
    throw lastErr || new RefreshError('format', 'painel nao encontrado');
  }
  function snapshotFromDoc(doc) {
    const out = [];
    doc.querySelectorAll('.activity-comment[id^="comment-"], [id^="comment-"].issue-data-block').forEach((el) => {
      const m = /^comment-(\d+)$/.exec(el.id);
      if (!m) return;
      const author = el.querySelector('.action-details a.user-hover, a.user-hover');
      const body = el.querySelector('.action-body');
      const text = cleanText(body ? body.textContent : '');
      const time = el.querySelector('.action-details time[datetime]');
      out.push({
        created: time ? time.getAttribute('datetime') : '',
        id: m[1],
        authorName: ((author && author.getAttribute('rel')) || '').toLowerCase(),
        authorDisplay: (author && author.textContent.trim()) || 'Alguém',
        text,
        version: hashString(text),
      });
    });
    return out;
  }
  async function fetchSnapshot() {
    if (auto.restAvailable) {
      try {
        return { list: await fetchSnapshotRest(state.issueKey), doc: null };
      } catch (err) {
        if (err.kind !== 'rest-unavailable') throw err;
        auto.restAvailable = false;
      }
    }
    const doc = await fetchPanelDoc(COMMENT_TAB_KEY);
    return { list: snapshotFromDoc(doc), doc };
  }
  function signatureOf(list) {
    return list.map((c) => `${c.id}:${c.version}`).sort().join('|');
  }
  // ---------- atualizacao do painel visivel ----------
  function userIsBusyInPanel() {
    const sa = scrollAreaEl();
    if (!sa) return false;
    if (sa.querySelector('.uhub-ie')) return true;
    const a = document.activeElement;
    if (a && sa.contains(a) && a.matches('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return true;
    const sel = window.getSelection && window.getSelection();
    if (sel && !sel.isCollapsed && sel.anchorNode && sa.contains(sel.anchorNode)) return true;
    return false;
  }
  function captureReadingPosition(sa) {
    const saTop = sa.getBoundingClientRect().top + parseFloat(getComputedStyle(sa).paddingTop || 0);
    const pos = { scrollTop: sa.scrollTop, id: null, offset: 0 };
    for (const el of sa.querySelectorAll('[id^="comment-"].issue-data-block, .activity-comment[id^="comment-"], .issue-data-block[id]')) {
      const r = el.getBoundingClientRect();
      if (r.bottom > saTop + 1) { pos.id = el.id; pos.offset = r.top - saTop; break; }
    }
    return pos;
  }
  function restoreReadingPosition(sa, pos) {
    if (pos.scrollTop < 5) { sa.scrollTop = 0; return; }
    if (pos.id) {
      const el = sa.querySelector('#' + CSS.escape(pos.id));
      if (el) {
        const saTop = sa.getBoundingClientRect().top + parseFloat(getComputedStyle(sa).paddingTop || 0);
        sa.scrollTop += (el.getBoundingClientRect().top - saTop) - pos.offset;
        return;
      }
    }
    sa.scrollTop = pos.scrollTop;
  }
  // Troca o painel atual pelo painel novo. Retorna true se trocou.
  function applyPanelDoc(doc, highlightIds) {
    // edicao no lugar aberta: trocar o painel apagaria o texto em edicao
    try { const s0 = scrollAreaEl(); if (s0 && s0.querySelector('.uhub-ie')) return false; } catch {}
    const sa = scrollAreaEl();
    let fresh = null;
    let current = null;
    for (const sel of REFRESH_TARGET_SELECTORS) {
      const f = doc.querySelector(sel);
      if (!f) continue;
      const c = (sa && sa.querySelector(sel)) || q1(sel);
      if (c) { fresh = f; current = c; break; }
    }
    if (!fresh || !current) return false;
    const pos = sa ? captureReadingPosition(sa) : null;
    const twixi = {};
    current.querySelectorAll('.twixi-block[id]').forEach((el) => {
      twixi[el.id] = el.classList.contains('collapsed') ? 'collapsed' : 'expanded';
    });
    const imported = document.importNode(fresh, true);
    current.replaceWith(imported);
    Object.entries(twixi).forEach(([id, st]) => {
      const el = imported.querySelector('#' + CSS.escape(id)) || (imported.id === id ? imported : null);
      if (!el) return;
      el.classList.toggle('collapsed', st === 'collapsed');
      el.classList.toggle('expanded', st === 'expanded');
    });
    (highlightIds || []).forEach((id) => {
      const el = imported.querySelector('#comment-' + CSS.escape(id));
      if (el) {
        el.classList.remove('uhub-new-comment');
        void el.offsetWidth;
        el.classList.add('uhub-new-comment');
      }
    });
    enforceActivityOrder();
    if (sa && pos) restoreReadingPosition(sa, pos);
    rememberDomComments();
    decorateReplyButtons();
    revealOwnNewComment();
    scrollToNewestOnOpen();
    return true;
  }
  // Ordem cronologica rigorosa da atividade. O Jira as vezes coloca o comentario recem-enviado no fim da lista
  // (ou devolve o painel em outra ordem). Sempre que a lista muda, os itens sao reordenados pela DATA/HORA (os
  // ids do Jira NAO sao cronologicos), no sentido do botao de ordenacao do Jira (padrao: mais recentes
  // primeiro). Roda no mesmo quadro, antes de a tela ser desenhada; itens sem data, fixados ou em edicao ficam
  // no lugar.
  function parseJiraTime(v) {
    const t = Date.parse(String(v || '').trim().replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
    return Number.isNaN(t) ? NaN : t;
  }
  function activityTime(el) {
    const t = el.querySelector('.action-details time[datetime]') || el.querySelector('time[datetime]');
    return t ? parseJiraTime(t.getAttribute('datetime')) : NaN;
  }
  function activityNewestFirst(sa) {
    const b = sa.querySelector('#sort-button') || q1('#sort-button');
    if (b) {
      const o = (b.getAttribute('data-order') || '').toLowerCase();
      if (o === 'asc') return true;
      if (o === 'desc') return false;
      if (/antig|oldest/i.test(b.textContent || '')) return false;
    }
    return true;
  }
  let orderRetry = null;
  function enforceActivityOrder({ keepPosition = false } = {}) {
    const sa = scrollAreaEl();
    if (!sa) return false;
    const newestFirst = activityNewestFirst(sa);
    const containers = new Set();
    sa.querySelectorAll('.issue-data-block').forEach((b) => { if (b.parentElement) containers.add(b.parentElement); });
    let moved = false;
    let busy = false;
    let pos = null;
    containers.forEach((ct) => {
      const keyed = [...ct.children]
        .filter((el) => el.classList.contains('issue-data-block') && !/pin/i.test(el.className))
        .map((el, i) => ({ el, i, t: activityTime(el), n: Number((/(\d+)$/.exec(el.id) || [])[1]) || 0 }))
        .filter((k) => !Number.isNaN(k.t));
      if (keyed.length < 2) return;
      const sorted = [...keyed].sort((a, b) => (newestFirst ? (b.t - a.t) || (b.n - a.n) : (a.t - b.t) || (a.n - b.n)) || (a.i - b.i));
      if (sorted.every((k, i) => k === keyed[i])) return;
      if (keyed.some((k) => k.el.querySelector('iframe, textarea, form, [contenteditable="true"]'))) { busy = true; return; }
      if (keepPosition && !moved) pos = captureReadingPosition(sa);
      const marks = keyed.map((k) => { const m = document.createComment(''); k.el.before(m); return m; });
      sorted.forEach((k, i) => marks[i].after(k.el));
      marks.forEach((m) => m.remove());
      moved = true;
    });
    clearTimeout(orderRetry);
    if (busy) orderRetry = setTimeout(() => { try { if (state.applied) enforceActivityOrder(); } catch {} }, 1000);
    if (moved) {
      if (pos && !(ownPost && Date.now() - ownPost.at < 90000)) restoreReadingPosition(sa, pos);
      try { diag({ kind: 'order-fixed' }); } catch {}
    }
    return moved;
  }
  // Tudo que esta visivel no painel conta como "ja visto" (evita notificar o que ja aparece)
  function rememberDomComments() {
    if (!auto.seenIds) return;
    domCommentIds(scrollAreaEl()).forEach((id) => auto.seenIds.add(id));
  }
  // ---------- notificacoes ----------
  // ---------- Filtro de notificacoes: so issues NAO aprovadas, NAO silenciadas e em que voce e responsavel, solicitante ou seguidor ----------
  const NOTIF_MUTE_KEY = 'uhub-notif-muted';
  const notifElig = new Map();
  const notifSkipSeen = new Set();
  function notifLog(e) { try { diag({ kind: 'notif-gate', err: String((e && e.message) || e) }); } catch {} }
  function notifSkip(key, why) {
    try {
      const sig = `${key}|${why}`;
      if (notifSkipSeen.has(sig)) return;
      notifSkipSeen.add(sig);
      diag({ kind: 'notif-skip', skipped: String(key || ''), why: String(why || '') });
    } catch {}
  }
  function notifMutedMap() {
    try {
      const m = JSON.parse(GM_getValue(NOTIF_MUTE_KEY, '{}'));
      return m && typeof m === 'object' ? m : {};
    } catch (e) { notifLog(e); return {}; }
  }
  function notifIsMuted(key) {
    try { return !!notifMutedMap()[String(key || '').toUpperCase()]; } catch (e) { notifLog(e); return false; }
  }
  function notifSetMuted(key, on) {
    try {
      const K = String(key || '').toUpperCase();
      if (!K) return false;
      const m = notifMutedMap();
      if (on) m[K] = Date.now(); else delete m[K];
      GM_setValue(NOTIF_MUTE_KEY, JSON.stringify(m));
      notifElig.delete(K);
      return true;
    } catch (e) { notifLog(e); return false; }
  }
  // "Eu" = conta logada (usuario do Jira e nome exibido no cabecalho)
  function notifMe() {
    const names = new Set();
    try { const u = currentUser(); if (u) names.add(u); } catch (e) { notifLog(e); }
    try {
      const el = q1('#user-options [data-displayname]') || q1('[data-displayname]');
      const d = el && el.getAttribute('data-displayname');
      if (d) names.add(d.trim().toLowerCase());
    } catch (e) { notifLog(e); }
    return names;
  }
  async function notifGate(key, opts) {
    const K = String(key || '').toUpperCase();
    if (!K) return { ok: false, why: 'sem-issue' };
    const isStatus = !!(opts && opts.status);
    try {
      if (notifIsMuted(K)) return { ok: false, why: 'silenciada' };
      const cur = String(state.issueKey || getIssueKey() || '').toUpperCase();
      if (!isStatus && K === cur && issueIsFinal()) return { ok: false, why: 'aprovada', final: true };
      const hit = notifElig.get(K);
      if (!isStatus && hit && Date.now() - hit.at < 120000) return hit.v;
      const base = `${jiraBaseUrl()}/rest/api/2/issue/${encodeURIComponent(K)}`;
      const opt = { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } };
      const [r1, r2] = await Promise.all([
        fetch(`${base}?fields=status,assignee,reporter`, opt),
        fetch(`${base}/watchers`, opt).catch(() => null),
      ]);
      if (!r1.ok) throw new Error(`HTTP ${r1.status}`);
      const j1 = await r1.json();
      const f = (j1 && j1.fields) || {};
      const st = f.status || {};
      const cat = st.statusCategory && st.statusCategory.key;
      const final = cat === 'done' || (!!st.name && FINAL_STATUS_RE.test(String(st.name).trim()));
      const me = notifMe();
      const isMe = (u) => !!u && [u.name, u.key, u.displayName, u.emailAddress].some((x) => x && me.has(String(x).trim().toLowerCase()));
      let watching = false;
      let known = false;
      if (r2 && r2.ok) {
        const w = await r2.json();
        if (w && typeof w.isWatching === 'boolean') { watching = w.isWatching; known = true; }
      }
      const involved = isMe(f.assignee) || isMe(f.reporter) || watching || !known;
      const v = { ok: (isStatus || !final) && involved, why: (final && !isStatus) ? 'aprovada' : (involved ? '' : 'sem-vinculo'), final, involved };
      if (isStatus) notifElig.delete(K); else notifElig.set(K, { at: Date.now(), v });
      return v;
    } catch (e) {
      notifLog(e);
      const old = notifElig.get(K);
      return old ? (isStatus ? { ok: old.v.involved !== false, why: '' } : old.v) : { ok: true, why: 'sem-dados' };
    }
  }
  function claimNotification(id) {
    const key = 'uhub-notified-ids';
    let list = [];
    try { list = JSON.parse(GM_getValue(key, '[]')) || []; } catch (e) { list = []; }
    if (list.includes(id)) return false;
    list.push(id);
    if (list.length > 300) list = list.slice(-300);
    GM_setValue(key, JSON.stringify(list));
    return true;
  }
  function focusComment(id) {
    try { window.focus(); } catch {}
    const collapseBtn = gid('uhub-collapse-btn');
    if (document.documentElement.classList.contains('uhub-comments-collapsed') && collapseBtn) collapseBtn.click();
    setTimeout(() => {
      const el = id && q1('#uhub-sidebar-scroll #comment-' + CSS.escape(id));
      if (el) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        el.classList.remove('uhub-new-comment');
        void el.offsetWidth;
        el.classList.add('uhub-new-comment');
      }
    }, 250);
  }
  function sendSystemNotification(title, text, onclick, opts) {
    const sticky = !!(opts && opts.sticky);
    const autoMs = Math.max(5, Number(prefs.notifyAutoSec) || 30) * 1000;
    if (typeof GM_notification === 'function') {
      try {
        GM_notification({ title, text, silent: false, timeout: sticky ? 0 : autoMs, onclick });
      } catch (e) { console.warn('[Jira layout] notificação:', e); }
      return;
    }
    if (!('Notification' in window)) return;
    const show = () => {
      try {
        const n = new Notification(title, sticky ? { body: text, requireInteraction: true } : { body: text });
        n.onclick = () => { onclick(); n.close(); };
        if (!sticky) setTimeout(() => { try { n.close(); } catch (e) { /* ja fechada */ } }, autoMs);
      } catch (e) { console.warn('[Jira layout] notificação:', e); }
    };
    if (Notification.permission === 'granted') show();
    else if (Notification.permission !== 'denied') {
      try {
        let handled = false;
        const go = (p) => { if (handled) return; handled = true; if (p === 'granted') show(); };
        const r = Notification.requestPermission(go);
        if (r && typeof r.then === 'function') r.then(go).catch((e) => console.warn('[Jira layout] notificação:', e));
      } catch (e) { console.warn('[Jira layout] notificação:', e); }
    }
  }
  // Titulo da issue (summary) para identificar a notificacao
  function issueTitleForNotif() {
    try {
      const t = summaryText();
      if (t) return t.length > 120 ? `${t.slice(0, 119)}…` : t;
    } catch {}
    return '';
  }
  function notifyNewComments(comments) {
    const k = state.issueKey;
    notifGate(k).then((g) => {
      if (g && g.ok) notifyNewCommentsNow(comments);
      else notifSkip(k, g && g.why);
    }).catch((e) => { notifLog(e); });
  }
  function notifyNewCommentsNow(comments) {
    const toNotify = comments.filter((c) => claimNotification(c.id));
    if (!toNotify.length) return;
    const key = state.issueKey;
    const focused = document.visibilityState === 'visible' && document.hasFocus();
    const first = toNotify[toNotify.length - 1];
    try {
      const ncTitle = issueTitleForNotif() || key;
      const ncT0 = Date.now();
      toNotify.forEach((c, i) => {
        const s = String(c.text || '');
        ncAdd({
          id: `comment:${key}:${c.id}`, key, title: ncTitle, kind: 'comment', cid: String(c.id), at: ncT0 + i,
          text: `${c.authorDisplay}: ${(s.length > 140 ? `${s.slice(0, 137)}…` : s) || '(sem texto)'}`,
        });
      });
    } catch (e) { ncLog(e); }
    showToast(toNotify.length === 1
      ? `Novo comentário de ${first.authorDisplay}`
      : `${toNotify.length} novos comentários`, 5000);
    if (!prefs.notifyEnabled) return;
    if (focused && !prefs.notifyWhenFocused) return;
    const title = issueTitleForNotif() || key;
    let text;
    if (toNotify.length === 1) {
      const snippet = first.text.length > 140 ? first.text.slice(0, 137) + '…' : first.text;
      text = `${first.authorDisplay}: ${snippet || '(sem texto)'}`;
    } else {
      const names = [...new Set(toNotify.map((c) => c.authorDisplay))];
      text = `${toNotify.length} comentários: ${names.slice(0, 4).join(', ')}${names.length > 4 ? '…' : ''}`;
    }
    sendSystemNotification(title, text, () => focusComment(first.id), { sticky: true });
  }
  // ---------- Central de notificacoes (dados e sino) ---------- Registro unico (GM_getValue) lido por todas as abas; o BroadcastChannel leva a lista as outras abas na hora e a uniao por id garante que nada se perde (lido vence).
  const NC_KEY = 'uhub-nc-items';
  const NC_MAX = 200;
  let ncChan = null;
  let ncStarted = false;
  function ncLog(e) { try { diag({ kind: 'notif-center', err: String((e && e.message) || e) }); } catch {} }
  function ncRead() {
    try {
      const l = JSON.parse(GM_getValue(NC_KEY, '[]'));
      return Array.isArray(l) ? l.filter((x) => x && typeof x === 'object' && x.id && x.key) : [];
    } catch (e) { ncLog(e); return []; }
  }
  function ncMerge(a, b) {
    const m = new Map();
    a.concat(b).forEach((x) => {
      const p = m.get(x.id);
      m.set(x.id, p ? Object.assign({}, p, { read: !!(p.read || x.read) }) : x);
    });
    return Array.from(m.values());
  }
  function ncSave(list, quiet) {
    try {
      const sorted = list.filter((x) => x && x.key).sort((a, b) => (a.at || 0) - (b.at || 0)).slice(-NC_MAX);
      GM_setValue(NC_KEY, JSON.stringify(sorted));
      if (!quiet && ncChan) { try { ncChan.postMessage({ t: 'nc', list: sorted }); } catch (e) { ncLog(e); } }
      let detail = { fresh: [], remote: !!quiet, newest: null };
      if (ncSeen) {
        const old = sorted.filter((x) => ncSeen.has(x.id));
        detail = { fresh: sorted.filter((x) => !ncSeen.has(x.id)), remote: !!quiet, newest: old.length ? old[old.length - 1] : null };
        detail.fresh.forEach((x) => ncSeen.add(x.id));
      }
      document.dispatchEvent(new CustomEvent('uhub-nc-changed', { detail }));
    } catch (e) { ncLog(e); }
  }
  function ncUnread() { return ncRead().filter((x) => !x.read).length; }
  function ncAdd(item) {
    try {
      if (!item || !item.id || !item.key) return;
      ncStart();
      const cur = ncRead();
      const id = String(item.id);
      if (cur.some((x) => x.id === id)) return;
      cur.push({
        id, key: String(item.key || ''), title: String(item.title || ''), text: String(item.text || ''),
        kind: item.kind || 'other', cid: item.cid ? String(item.cid) : '', at: item.at || Date.now(),
        read: ncTabActive() && String(item.key || '') === String(state.issueKey || getIssueKey() || ''),
      });
      ncSave(cur);
    } catch (e) { ncLog(e); }
  }
  function ncMarkRead(ids) {
    try {
      const set = ids ? new Set(ids.map(String)) : null;
      const cur = ncRead();
      let changed = false;
      cur.forEach((x) => { if (!x.read && (!set || set.has(x.id))) { x.read = true; changed = true; } });
      if (changed) ncSave(cur);
    } catch (e) { ncLog(e); }
  }
  function ncSyncBadge() {
    try {
      const dot = gid('uhub-nc-dot');
      if (!dot) return;
      const n = ncUnread();
      dot.style.opacity = n ? '1' : '0';
      const a = gid('uhub-nc-btn');
      if (a) {
        const t = n ? `Central de notificações (${n} não lida${n > 1 ? 's' : ''})` : 'Central de notificações';
        a.title = t;
        a.setAttribute('aria-label', t);
      }
    } catch (e) { ncLog(e); }
  }
  function ncStart() {
    if (ncStarted) return;
    ncStarted = true;
    try { document.addEventListener('uhub-nc-changed', ncSyncBadge); } catch (e) { ncLog(e); }
    ncPopInit();
    try { document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ncSyncBadge(); }); } catch (e) { ncLog(e); }
    try {
      if (typeof BroadcastChannel !== 'function') return;
      ncChan = new BroadcastChannel('uhub-nc');
      ncChan.onmessage = (ev) => {
        try {
          const d = ev && ev.data;
          if (!d) return;
          if (d.t === 'focus') { ncOnFocusReq(d); return; }
          if (d.t === 'ack') { ncOnAck(d); return; }
          if (d.t === 'spot') { ncSpotDone = true; ncSpotClose(false); return; }
          if (d.t !== 'nc' || !Array.isArray(d.list)) return;
          ncSave(ncMerge(ncRead(), d.list.filter((x) => x && x.id)), true);
        } catch (e) { ncLog(e); }
      };
    } catch (e) { ncLog(e); }
  }
  function ncBuildBell() {
    ncStart();
    const ICON_BELL = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>';
    const li = makeHeaderLink('uhub-nc-btn', 'uhub-nc-header-item', 'Central de notificações', 'Central de notificações', ICON_BELL, (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      try { document.dispatchEvent(new CustomEvent('uhub-nc-toggle')); } catch (e) { ncLog(e); }
    });
    const a = li.firstChild;
    a.style.position = 'relative';
    a.setAttribute('aria-expanded', 'false');
    const dot = mk('span');
    dot.id = 'uhub-nc-dot';
    dot.setAttribute('aria-hidden', 'true');
    dot.style.cssText = `position:absolute;top:3px;right:3px;width:8px;height:8px;border-radius:50%;background:#ED7000;pointer-events:none;opacity:${ncUnread() ? 1 : 0};transition:opacity 0.2s ease`;
    a.appendChild(dot);
    return li;
  }
  // ---------- Central de notificacoes (popover) ---------- Lista em ordem decrescente, eventos seguidos da mesma issue viram uma linha so, 30 por vez ao rolar.
  const NC_PAGE = 30;
  let ncPopReady = false;
  let ncView = [];
  function ncPopInit() {
    if (ncPopReady) return;
    ncPopReady = true;
    try {
      GM_addStyle(`
#uhub-nc-pop { position: fixed; display: none; flex-direction: column; box-sizing: border-box; background: var(--uhub-bg, #fff); border: 1px solid var(--uhub-border, #dfe1e6); border-radius: 4px; box-shadow: 0 8px 24px rgba(9, 30, 66, 0.25); z-index: max(var(--uhub-z-floor, -100000), calc(var(--uhub-z, 500) + 150)); overflow: hidden; font-size: 11px; color: #172b4d; line-height: 1.4 }
#uhub-nc-pop.uhub-open { display: flex }
#uhub-nc-pop .nc-head { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 16px; border-bottom: 1px solid var(--uhub-border, #dfe1e6); background: var(--uhub-bg-subtle, #f7f8f9) }
#uhub-nc-pop .nc-head strong { flex: 1 1 auto; font-size: 14px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em }
#uhub-nc-pop .nc-icon-btn { appearance: none; border: 0; background: transparent; width: 30px; height: 30px; min-height: 30px; padding: 0; border-radius: 4px; display: inline-flex; align-items: center; justify-content: center; color: #42526e; cursor: pointer; flex: 0 0 auto }
#uhub-nc-pop .nc-icon-btn:hover:not(:disabled) { background: rgba(9, 30, 66, 0.08); color: #172b4d }
#uhub-nc-pop .nc-icon-btn:disabled { opacity: 0.4; cursor: default }
#uhub-nc-pop .nc-icon-btn:focus-visible, #uhub-nc-pop .nc-item:focus-visible { outline: 2px solid #4c9aff; outline-offset: -2px }
#uhub-nc-pop .nc-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain }
#uhub-nc-pop .nc-item { appearance: none; display: block; width: 100%; box-sizing: border-box; text-align: left; border: 0; border-bottom: 1px solid #ebecf0; background: #ffffff; padding: 10px 16px; font: inherit; color: inherit; cursor: pointer }
#uhub-nc-pop .nc-item:hover { background: #f4f5f7 }
#uhub-nc-pop .nc-item.nc-unread { background: #eaf2ff }
#uhub-nc-pop .nc-item.nc-unread:hover { background: #deebff }
#uhub-nc-pop .nc-top { display: flex; align-items: baseline; gap: 8px }
#uhub-nc-pop .nc-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 400 }
#uhub-nc-pop .nc-unread .nc-title { font-weight: 700 }
#uhub-nc-pop .nc-time { flex: 0 0 auto; color: #6b778c; font-variant-numeric: tabular-nums }
#uhub-nc-pop .nc-text { margin-top: 2px; color: #42526e; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere }
#uhub-nc-pop .nc-unread .nc-text { color: #172b4d; font-weight: 600 }
#uhub-nc-pop .nc-state { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; padding: 32px 24px; color: #6b778c }
#uhub-nc-pop .nc-state svg { opacity: 0.5 }
#uhub-nc-pop .nc-state strong { font-size: 14px; color: #172b4d }
#uhub-nc-pop .nc-state button { appearance: none; border: 1px solid var(--uhub-border, #dfe1e6); background: var(--uhub-bg-subtle, #f7f8f9); border-radius: 4px; min-height: 30px; padding: 0 12px; margin-top: 6px; font: inherit; color: #172b4d; cursor: pointer }
#uhub-nc-pop .nc-loading { padding: 12px; text-align: center; color: #6b778c }
`);
      document.addEventListener('uhub-nc-toggle', () => ncPopToggle());
      document.addEventListener('pointerdown', ncPopOutside, true);
      document.addEventListener('keydown', (ev) => {
        try { if (ev.key === 'Escape' && ncPopOpen()) { ev.stopPropagation(); ncPopToggle(false); } } catch (e) { ncLog(e); }
      }, true);
      window.addEventListener('resize', () => { try { if (ncPopOpen()) ncPopPlace(); } catch (e) { ncLog(e); } });
      setInterval(() => { if (ncPopOpen()) ncPopTime(); }, 30000);
      ncLiveInit();
    } catch (e) { ncLog(e); }
  }
  function ncPopOpen() {
    const p = gid('uhub-nc-pop');
    return !!(p && p.classList.contains('uhub-open') && !p.classList.contains('nc-closing'));
  }
  function ncPopEl() {
    let p = gid('uhub-nc-pop');
    if (p) return p;
    p = mk('div');
    p.id = 'uhub-nc-pop';
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-label', 'Central de notificações');
    p.addEventListener('click', ncPopClick);
    document.body.appendChild(p);
    return p;
  }
  function ncPopOutside(ev) {
    try {
      if (!ncPopOpen()) return;
      const t = ev.target;
      if (t && t.closest && (t.closest('#uhub-nc-pop') || t.closest('#uhub-nc-btn'))) return;
      ncPopToggle(false);
    } catch (e) { ncLog(e); }
  }
  function ncPopPlace() {
    const btn = gid('uhub-nc-btn');
    const p = gid('uhub-nc-pop');
    if (!btn || !p) return;
    const r = btn.getBoundingClientRect();
    const w = Math.min(380, window.innerWidth - 16);
    const top = Math.round(r.bottom + 6);
    p.style.width = `${w}px`;
    p.style.top = `${top}px`;
    p.style.left = `${Math.round(Math.max(8, Math.min(r.left, window.innerWidth - w - 8)))}px`;
    p.style.maxHeight = `${Math.max(160, Math.min(560, window.innerHeight - top - 12))}px`;
  }
  function ncPopToggle(force) {
    try {
      const open = ncPopOpen();
      const want = force === undefined ? !open : !!force;
      if (want === open) return;
      const btn = gid('uhub-nc-btn');
      if (btn) btn.setAttribute('aria-expanded', String(want));
      if (!want) {
        const q = gid('uhub-nc-pop');
        if (q) {
          q.classList.add('nc-closing');
          clearTimeout(ncCloseT);
          ncCloseT = setTimeout(() => { q.classList.remove('uhub-open', 'nc-closing'); }, 130);
        }
        return;
      }
      try { toggleSettingsPanel(false); } catch {}
      try { toggleNotifyPopover(false); } catch {}
      try { toggleMetaPopover(false); } catch {}
      const p = ncPopEl();
      ncPopRender(p);
      ncPopPlace();
      clearTimeout(ncCloseT);
      p.classList.remove('nc-closing');
      p.classList.add('uhub-open');
    } catch (e) { ncLog(e); }
  }
  function ncAgo(ts) {
    const s = Math.max(0, Math.floor((Date.now() - (ts || 0)) / 1000));
    if (s < 60) return 'agora';
    const m = Math.floor(s / 60);
    if (m < 60) return `há ${m} min`;
    const h = Math.floor(m / 60);
    if (h < 24) return `há ${h} h`;
    const d = Math.floor(h / 24);
    if (d < 7) return `há ${d} d`;
    const dt = new Date(ts);
    return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
  }
  function ncGroups(list) {
    const sorted = list.slice().sort((a, b) => (b.at || 0) - (a.at || 0));
    const out = [];
    sorted.forEach((x) => {
      const g = out[out.length - 1];
      if (g && x.key && g.key === x.key) g.items.push(x);
      else out.push({ key: x.key || '', items: [x] });
    });
    return out;
  }
  function ncGroupText(g) {
    if (g.items.length === 1) return g.items[0].text;
    if (g.items.every((x) => x.kind === 'comment')) {
      const names = [];
      g.items.forEach((x) => { const n = String(x.text).split(': ')[0]; if (n && !names.includes(n)) names.push(n); });
      return `${g.items.length} comentários: ${names.slice(0, 4).join(', ')}${names.length > 4 ? '…' : ''}`;
    }
    return `${g.items.length} novidades`;
  }
  function ncRow(g, idx) {
    const unread = g.items.some((x) => !x.read);
    const b = mk('button');
    b.type = 'button';
    b.className = `nc-item${unread ? ' nc-unread' : ''}`;
    if (ncFresh && g.items.some((x) => ncFresh.has(x.id))) b.classList.add('nc-fresh');
    b.dataset.i = String(idx);
    b.title = g.key;
    const top = mk('div');
    top.className = 'nc-top';
    const t = mk('span');
    t.className = 'nc-title';
    t.textContent = g.items[0].title || g.key || 'Notificação';
    const when = mk('span');
    when.className = 'nc-time';
    when.dataset.at = String(g.items[0].at || 0);
    when.textContent = ncAgo(g.items[0].at);
    top.appendChild(t);
    top.appendChild(when);
    const tx = mk('div');
    tx.className = 'nc-text';
    tx.textContent = ncGroupText(g);
    b.appendChild(top);
    b.appendChild(tx);
    if (g.items.length < 2) return b;
    return ncGroupWrap(g, b, top, when, t);
  }
  function ncState(title, msg, label, onClick) {
    const d = mk('div');
    d.className = 'nc-state';
    d.innerHTML = '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>';
    const s = mk('strong');
    s.textContent = title;
    const m = mk('span');
    m.textContent = msg;
    d.appendChild(s);
    d.appendChild(m);
    if (label) {
      const b = mk('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', onClick);
      d.appendChild(b);
    }
    return d;
  }
  function ncAppend(body, upto) {
    const n = Number(body.dataset.n) || 0;
    const end = Math.min(upto, ncView.length);
    const frag = document.createDocumentFragment();
    for (let i = n; i < end; i += 1) frag.appendChild(ncRow(ncView[i], i));
    body.appendChild(frag);
    body.dataset.n = String(end);
  }
  function ncPopScroll(ev) {
    try {
      const body = ev.currentTarget;
      if (ncPending && body.scrollTop <= 4) { ncPopFlush(); return; }
      const n = Number(body.dataset.n) || 0;
      if (n >= ncView.length || body.querySelector('.nc-loading')) return;
      if (body.scrollTop + body.clientHeight < body.scrollHeight - 48) return;
      const ld = mk('div');
      ld.className = 'nc-loading';
      ld.textContent = 'Carregando…';
      body.appendChild(ld);
      setTimeout(() => { try { ld.remove(); ncAppend(body, n + NC_PAGE); } catch (e) { ncLog(e); } }, 160);
    } catch (e) { ncLog(e); }
  }
  function ncPopSyncMark() {
    try {
      const m = gid('uhub-nc-markall');
      if (m) m.disabled = !ncUnread();
    } catch (e) { ncLog(e); }
  }
  function ncPopTime() {
    try {
      const p = gid('uhub-nc-pop');
      if (!p) return;
      Array.from(p.querySelectorAll('.nc-time')).forEach((el) => { el.textContent = ncAgo(Number(el.dataset.at)); });
    } catch (e) { ncLog(e); }
  }
  function ncPopRender(p) {
    p.textContent = '';
    let list = null;
    try {
      list = JSON.parse(GM_getValue(NC_KEY, '[]'));
      if (!Array.isArray(list)) throw new Error('formato inválido');
      list = list.filter((x) => x && typeof x === 'object' && x.id);
    } catch (e) { ncLog(e); list = null; }
    ncKnown = new Set(list ? list.map((x) => x.id) : []);
    ncPending = 0;
    const head = mk('div');
    head.className = 'nc-head';
    const h = mk('strong');
    h.textContent = 'Notificações';
    const mark = mk('button');
    mark.type = 'button';
    mark.id = 'uhub-nc-markall';
    mark.className = 'nc-icon-btn';
    mark.title = 'Marcar todas como lidas';
    mark.setAttribute('aria-label', 'Marcar todas como lidas');
    mark.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12.5 6.5 17 15 8"></path><path d="M11 16.5 12.5 18 22 8"></path></svg>';
    mark.disabled = !list || !list.some((x) => !x.read);
    mark.addEventListener('click', (ev) => {
      ev.preventDefault();
      try {
        ncMarkRead(null);
        ncPopSyncMark();
      } catch (e) { ncLog(e); }
    });
    head.appendChild(h);
    head.appendChild(mark);
    const body = mk('div');
    body.className = 'nc-body';
    if (!list) {
      body.appendChild(ncState('Não foi possível carregar', 'Tente novamente em instantes.', 'Tentar de novo', () => ncPopRender(p)));
    } else if (!list.length) {
      body.appendChild(ncState('Tudo em dia', 'Comentários, mudanças de status, anexos e prazos das suas issues aparecem aqui.'));
    } else {
      ncView = ncGroups(list);
      body.dataset.n = '0';
      ncAppend(body, NC_PAGE);
      body.addEventListener('scroll', ncPopScroll);
    }
    p.appendChild(head);
    p.appendChild(body);
  }
  function ncFail(msg, key) {
    try { diag({ kind: 'nc-click-fail', target: String(key || ''), msg: String(msg || '') }); } catch {}
    try { showToast(String(msg || 'Erro ao abrir a notificação'), 6000); } catch {}
  }
  function ncGoto(key, cid) {
    try {
      if (!key) { ncFail('Esta notificação não tem issue associada', ''); return; }
      if ((state.issueKey || getIssueKey()) === key) { ncStat('mesmaAba'); focusComment(cid || null); return; }
      ncAskTab(key, cid);
    } catch (e) { ncLog(e); ncFail(`Não foi possível abrir ${key}: ${(e && e.message) || e}`, key); }
  }
  function ncPopClick(ev) {
    try {
      const sub = ev.target && ev.target.closest ? ev.target.closest('.nc-sub') : null;
      if (sub) { ncPopSubClick(sub); return; }
      const row = ev.target && ev.target.closest && ev.target.closest('.nc-item');
      if (!row) return;
      const g = ncView[Number(row.dataset.i)];
      if (!g) { ncFail('Notificação não encontrada na lista. Feche e abra a central e tente de novo', ''); return; }
      if (g.items.length > 1) { ncGroupToggle(row); return; }
      if (g.key) ncMarkKeyRead(g.key); else ncMarkRead(g.items.map((x) => x.id));
      ncPopSyncMark();
      ncPopToggle(false);
      const withCid = g.items.find((x) => x.cid);
      ncGoto(g.key, withCid ? withCid.cid : '');
    } catch (e) { ncLog(e); ncFail(`Erro ao abrir a notificação: ${(e && e.message) || e}`, ''); }
  }
  // ---------- Central de notificacoes (tempo real e aba aberta) ---------- Com a lista aberta: se o topo esta visivel, a novidade entra na hora; se nao, ela espera (aviso "N novas") ate voce rolar ate o topo ou fechar a lista. Ao clicar num item, as outras abas sao consultadas; se nenhuma conseguir vir para a frente, abre nova aba.
  const ncAsks = new Map();
  let ncKnown = new Set();
  let ncPending = 0;
  let ncFresh = null;
  function ncLiveInit() {
    try {
      GM_addStyle(`
#uhub-nc-pop .nc-fresh { animation: nc-fresh 0.35s ease-out }
@keyframes nc-fresh { from { opacity: 0.25 } to { opacity: 1 } }
#uhub-nc-pop .nc-pending { position: absolute; top: 56px; left: 50%; transform: translateX(-50%); z-index: 2; appearance: none; border: 0; border-radius: 15px; height: 30px; min-height: 30px; padding: 0 14px; background: #172b4d; color: #ffffff; font: inherit; font-weight: 600; cursor: pointer; box-shadow: 0 2px 8px rgba(9, 30, 66, 0.3) }
#uhub-nc-pop .nc-pending:hover { background: #253858 }
@media (prefers-reduced-motion: reduce) { #uhub-nc-pop .nc-fresh { animation: none } }
`);
      document.addEventListener('uhub-nc-changed', ncPopLive);
      ncLinksInit();
      ncGroupInit();
      ncFxInit();
    } catch (e) { ncLog(e); }
  }
  function ncPendingUI() {
    try {
      const p = gid('uhub-nc-pop');
      if (!p) return;
      let b = p.querySelector('.nc-pending');
      if (!ncPending) { if (b) b.remove(); return; }
      if (!b) {
        b = mk('button');
        b.type = 'button';
        b.className = 'nc-pending';
        b.addEventListener('click', () => { try { ncPopFlush(); } catch (e) { ncLog(e); } });
        p.appendChild(b);
      }
      b.textContent = ncPending === 1 ? '↑ 1 nova' : `↑ ${ncPending} novas`;
    } catch (e) { ncLog(e); }
  }
  function ncPopFlush() {
    try {
      const p = gid('uhub-nc-pop');
      if (!p || !ncPopOpen()) return;
      const prev = ncKnown;
      const openBody = p.querySelector('.nc-body');
      ncOpenIds = new Set();
      if (openBody) {
        Array.from(openBody.querySelectorAll('.nc-group.nc-open > .nc-item')).forEach((h) => {
          const og = ncView[Number(h.dataset.i)];
          if (og) og.items.forEach((x) => ncOpenIds.add(x.id));
        });
      }
      ncFresh = new Set(ncRead().filter((x) => !prev.has(x.id)).map((x) => x.id));
      ncPopRender(p);
      ncOpenIds = null;
      ncFresh = null;
      ncPendingUI();
    } catch (e) { ncFresh = null; ncOpenIds = null; ncLog(e); }
  }
  function ncPopLive() {
    try {
      if (!ncPopOpen()) return;
      const p = gid('uhub-nc-pop');
      const body = p && p.querySelector('.nc-body');
      if (!body) return;
      const list = ncRead();
      const byId = new Map(list.map((x) => [x.id, x]));
      const fade = [];
      const mark = (el, unread) => {
        if (unread) el.classList.add('nc-unread');
        else if (el.classList.contains('nc-unread')) fade.push(el);
      };
      Array.from(body.querySelectorAll('.nc-item, .nc-sub')).forEach((el) => {
        if (el.classList.contains('nc-sub')) {
          const cur = byId.get(el.dataset.id);
          if (cur) mark(el, !cur.read);
          return;
        }
        const g = ncView[Number(el.dataset.i)];
        if (!g) return;
        mark(el, g.items.some((x) => { const cur = byId.get(x.id); return cur ? !cur.read : !x.read; }));
      });
      ncFadeRead(fade);
      ncPopSyncMark();
      ncPending = list.filter((x) => !ncKnown.has(x.id)).length;
      if (!ncPending) { ncPendingUI(); return; }
      if (body.scrollTop <= 4) ncPopFlush();
      else ncPendingUI();
    } catch (e) { ncLog(e); }
  }
  function ncOpenNew(key, cid, href) {
    try {
      const url = href || `${jiraBaseUrl()}/browse/${encodeURIComponent(key)}${cid ? `?focusedCommentId=${encodeURIComponent(cid)}` : ''}`;
      let w = null;
      try { w = window.open('', `uhub-issue-${key}`); } catch (e) { ncLog(e); }
      if (w) {
        let fresh = false;
        try { fresh = w.location.href === 'about:blank'; } catch { fresh = false; }
        ncStat(fresh ? 'novaAba' : 'abaReaproveitada');
        if (fresh) w.location.href = url;
        try { w.focus(); } catch {}
        return;
      }
      ncStat('novaAba');
      try { if (typeof GM_openInTab === 'function') { GM_openInTab(url, { active: true, insert: true }); return; } } catch (e) { ncLog(e); }
      window.open(url, '_blank', 'noopener');
    } catch (e) { ncLog(e); ncFail(`Não foi possível abrir a aba de ${key}: ${(e && e.message) || e}`, key); }
  }
  function ncAskTab(key, cid) {
    try {
      if (!ncChan) { ncOpenNew(key, cid); return; }
      const req = Math.random().toString(36).slice(2);
      const ask = { have: false, done: false, t1: 0, t2: 0, fin: null };
      ask.fin = (open) => {
        if (ask.done) return;
        ask.done = true;
        clearTimeout(ask.t1);
        clearTimeout(ask.t2);
        ncAsks.delete(req);
        if (open) ncOpenNew(key, cid);
      };
      ncAsks.set(req, ask);
      ask.t1 = setTimeout(() => { if (!ask.have) ask.fin(true); }, 150);
      ask.t2 = setTimeout(() => ask.fin(true), 900);
      ncChan.postMessage({ t: 'focus', req, key, cid });
    } catch (e) { ncLog(e); ncOpenNew(key, cid); }
  }
  function ncOnFocusReq(d) {
    try {
      if (!ncChan || !d || !d.key || String(d.key) !== String(state.issueKey || getIssueKey() || '')) return;
      ncChan.postMessage({ t: 'ack', req: d.req, have: true });
      focusComment(d.cid || null);
      setTimeout(() => {
        try { ncChan.postMessage({ t: 'ack', req: d.req, ok: document.visibilityState === 'visible' }); } catch (e) { ncLog(e); }
      }, 250);
    } catch (e) { ncLog(e); }
  }
  function ncOnAck(d) {
    try {
      const ask = d && ncAsks.get(d.req);
      if (!ask) return;
      if (d.have) { ask.have = true; return; }
      if (d.ok) ncStat('abaVisivel');
      ask.fin(d.ok === false);
    } catch (e) { ncLog(e); }
  }
  // ---------- estatisticas de abas (resgate x aba nova) ----------
  function ncStat(k) {
    try {
      const s = JSON.parse(GM_getValue('uhub-nc-stats', '{}')) || {};
      s[k] = (s[k] || 0) + 1;
      GM_setValue('uhub-nc-stats', JSON.stringify(s));
    } catch (e) { ncLog(e); }
  }



  // ---------- Central de notificacoes (abas nomeadas) ---------- Cada aba de issue recebe o nome "uhub-issue-CHAVE". Clique com ctrl/cmd ou botao do meio num link de issue do Jira passa a abrir a aba por aqui (nomeada e ligada a esta), para a central achar e reaproveitar depois.
  function ncKeyFromHref(href) {
    try {
      const u = new URL(href, location.href);
      if (u.origin !== location.origin) return '';
      const m = /\/browse\/([A-Z][A-Z0-9_]*-\d+)\/?$/i.exec(u.pathname);
      return m ? m[1].toUpperCase() : '';
    } catch (e) { ncLog(e); return ''; }
  }
  function ncNameTab() {
    try {
      const key = state.issueKey || getIssueKey();
      if (key) window.name = `uhub-issue-${key}`;
    } catch (e) { ncLog(e); }
  }
  function ncOnLinkClick(ev) {
    try {
      if (!ev.isTrusted || ev.defaultPrevented) return;
      const a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
      if (!a) return;
      const wants = ev.type === 'auxclick'
        ? ev.button === 1
        : ev.button === 0 && (ev.ctrlKey || ev.metaKey || a.target === '_blank');
      if (!wants) return;
      const key = ncKeyFromHref(a.href);
      if (!key) return;
      ev.preventDefault();
      ev.stopPropagation();
      ncOpenNew(key, '', a.href);
    } catch (e) { ncLog(e); }
  }
  function ncLinksInit() {
    try {
      ncNameTab();
      document.addEventListener('click', ncOnLinkClick, true);
      document.addEventListener('auxclick', ncOnLinkClick, true);
    } catch (e) { ncLog(e); }
  }
  // ---------- Central de notificacoes (grupos expansiveis) ---------- Clicar no grupo abre/fecha a lista individual, sob o mesmo titulo da issue.
  let ncOpenIds = null;
  function ncGroupInit() {
    try {
      GM_addStyle(`
#uhub-nc-pop .nc-group { border-bottom: 1px solid #ebecf0 }
#uhub-nc-pop .nc-group > .nc-item { border-bottom: 0 }
#uhub-nc-pop .nc-chev { flex: 0 0 auto; display: inline-flex; align-self: center; color: #6b778c; transition: transform 0.18s ease }
#uhub-nc-pop .nc-group.nc-open .nc-chev { transform: rotate(90deg) }
#uhub-nc-pop .nc-count { flex: 0 0 auto; align-self: center; min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box; border-radius: 9px; background: rgba(9, 30, 66, 0.1); color: #42526e; font-weight: 700; text-align: center; line-height: 18px }
#uhub-nc-pop .nc-unread .nc-count { background: #0052cc; color: #ffffff }
#uhub-nc-pop .nc-kids { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.18s ease }
#uhub-nc-pop .nc-group.nc-open > .nc-kids { grid-template-rows: 1fr }
#uhub-nc-pop .nc-kids-in { min-height: 0; overflow: hidden; visibility: hidden; transition: visibility 0s linear 0.18s }
#uhub-nc-pop .nc-group.nc-open .nc-kids-in { visibility: visible; transition-delay: 0s }
#uhub-nc-pop .nc-sub { appearance: none; display: flex; align-items: baseline; gap: 8px; box-sizing: border-box; width: calc(100% - 16px); margin-left: 16px; text-align: left; border: 0; border-left: 2px solid #dfe1e6; background: #ffffff; padding: 8px 16px 8px 12px; font: inherit; color: inherit; cursor: pointer }
#uhub-nc-pop .nc-sub:hover { background: #f4f5f7 }
#uhub-nc-pop .nc-sub.nc-unread { background: #eaf2ff }
#uhub-nc-pop .nc-sub.nc-unread:hover { background: #deebff }
#uhub-nc-pop .nc-sub:focus-visible { outline: 2px solid #4c9aff; outline-offset: -2px }
#uhub-nc-pop .nc-stext { flex: 1 1 auto; min-width: 0; color: #42526e; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere }
#uhub-nc-pop .nc-sub.nc-unread .nc-stext { color: #172b4d; font-weight: 600 }
@media (prefers-reduced-motion: reduce) { #uhub-nc-pop .nc-kids, #uhub-nc-pop .nc-chev { transition: none } }
`);
    } catch (e) { ncLog(e); }
  }
  function ncGroupWrap(g, b, top, when, title) {
    const chev = mk('span');
    chev.className = 'nc-chev';
    chev.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"></path></svg>';
    top.insertBefore(chev, title);
    const cnt = mk('span');
    cnt.className = 'nc-count';
    cnt.textContent = String(g.items.length);
    top.insertBefore(cnt, when);
    const wrap = mk('div');
    wrap.className = 'nc-group';
    const open = !!(ncOpenIds && g.items.some((x) => ncOpenIds.has(x.id)));
    if (open) wrap.classList.add('nc-open');
    b.setAttribute('aria-expanded', String(open));
    wrap.appendChild(b);
    const kids = mk('div');
    kids.className = 'nc-kids';
    const inner = mk('div');
    inner.className = 'nc-kids-in';
    g.items.forEach((x) => {
      const s = mk('button');
      s.type = 'button';
      s.className = `nc-sub${x.read ? '' : ' nc-unread'}`;
      s.dataset.id = x.id;
      const tx = mk('span');
      tx.className = 'nc-stext';
      tx.textContent = x.text;
      const tm = mk('span');
      tm.className = 'nc-time';
      tm.dataset.at = String(x.at || 0);
      tm.textContent = ncAgo(x.at);
      s.appendChild(tx);
      s.appendChild(tm);
      inner.appendChild(s);
    });
    kids.appendChild(inner);
    wrap.appendChild(kids);
    return wrap;
  }
  function ncGroupToggle(row) {
    try {
      const wrap = row.parentElement;
      if (!wrap || !wrap.classList.contains('nc-group')) return;
      row.setAttribute('aria-expanded', String(wrap.classList.toggle('nc-open')));
    } catch (e) { ncLog(e); }
  }
  function ncPopSubClick(sub) {
    try {
      const wrap = sub.closest('.nc-group');
      const head = wrap ? wrap.querySelector('.nc-item') : null;
      const g = head ? ncView[Number(head.dataset.i)] : null;
      if (!g) return;
      const it = g.items.find((x) => x.id === sub.dataset.id);
      if (!it) return;
      if (g.key) ncMarkKeyRead(g.key); else ncMarkRead([it.id]);
      ncPopSyncMark();
      ncPopToggle(false);
      ncGoto(g.key, it.cid || '');
    } catch (e) { ncLog(e); }
  }
  // ---------- Central de notificacoes (leitura automatica e fades) ---------- Aba da issue ativa/aberta = notificacoes dessa issue lidas. Marcar como lida some em fade, em cascata (cada linha comeca na metade da anterior).
  let ncCloseT = 0;
  function ncTabActive() { return document.visibilityState === 'visible' && document.hasFocus(); }
  function ncMarkKeyRead(key) {
    try {
      if (!key) return;
      const ids = ncRead().filter((x) => !x.read && x.key === key).map((x) => x.id);
      if (ids.length) ncMarkRead(ids);
    } catch (e) { ncLog(e); }
  }
  function ncAutoRead() {
    try {
      if (!ncTabActive()) return;
      ncMarkKeyRead(String(state.issueKey || getIssueKey() || ''));
    } catch (e) { ncLog(e); }
  }
  function ncFadeRead(els) {
    try {
      let step = 0;
      els.forEach((el) => {
        const g = el.closest('.nc-group');
        const hidden = el.classList.contains('nc-sub') && g && !g.classList.contains('nc-open');
        const delay = hidden ? 0 : Math.min(step, 10) * 90;
        if (!hidden) step += 1;
        if (!delay) el.classList.remove('nc-unread');
        else setTimeout(() => { try { el.classList.remove('nc-unread'); } catch (e) { ncLog(e); } }, delay);
      });
    } catch (e) { ncLog(e); }
  }
  function ncFxInit() {
    try {
      GM_addStyle(`
#uhub-nc-pop .nc-item, #uhub-nc-pop .nc-sub { transition: background-color 0.18s ease }
#uhub-nc-pop .nc-title, #uhub-nc-pop .nc-text, #uhub-nc-pop .nc-stext, #uhub-nc-pop .nc-count { transition: color 0.18s ease, font-weight 0.18s ease, background-color 0.18s ease }
#uhub-nc-pop .nc-icon-btn { transition: background-color 0.15s ease, color 0.15s ease, opacity 0.15s ease }
#uhub-nc-pop.nc-closing { opacity: 0; transition: opacity 0.12s ease }
#uhub-nc-pop .nc-pending { animation: nc-pop-in 0.18s ease-out }
@keyframes nc-pop-in { from { opacity: 0; transform: translateX(-50%) translateY(-4px) } }
@media (prefers-reduced-motion: reduce) { #uhub-nc-pop, #uhub-nc-pop * { transition: none !important; animation: none !important } }
`);
      document.addEventListener('visibilitychange', ncAutoRead);
      window.addEventListener('focus', ncAutoRead);
      ncSeen = new Set(ncRead().map((x) => x.id));
      try { const all = ncRead(); const clean = all.filter((x) => String(x.id).indexOf('test:') !== 0); if (clean.length !== all.length) ncSave(clean); } catch (e) { ncLog(e); }
      document.addEventListener('uhub-nc-changed', ncBellOnChange);
      ncSpotStart();
      document.addEventListener('uhub-nc-changed', ncAutoRead);
      ncAutoRead();
    } catch (e) { ncLog(e); }
  }
  // ---------- Central de notificacoes (balanco do sino) ---------- 4 balancos de 15 graus a cada novidade; 1 so se ela entra num grupo da mesma issue; nenhum se a origem e a propria aba ativa ou se a central esta aberta.
  let ncSeen = null;
  function ncBellShake(n) {
    try {
      const svg = q1('#uhub-nc-btn svg');
      if (!svg || !svg.animate) return;
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      svg.style.transformOrigin = '50% 8%';
      svg.animate([
        { transform: 'rotate(0deg)', easing: 'ease-in-out' },
        { transform: 'rotate(-15deg)', easing: 'ease-in-out', offset: 0.25 },
        { transform: 'rotate(15deg)', easing: 'ease-in-out', offset: 0.75 },
        { transform: 'rotate(0deg)' },
      ], { duration: 300, iterations: n });
    } catch (e) { ncLog(e); }
  }
  function ncBellOnChange(ev) {
    try {
      const d = ev && ev.detail;
      const f = d && d.fresh ? d.fresh.filter((x) => !x.read) : [];
      if (!f.length) return;
      if (document.visibilityState !== 'visible' || ncPopOpen()) return;
      if (!d.remote && ncTabActive()) return;
      const myKey = String(state.issueKey || getIssueKey() || '');
      if (ncTabActive() && f.every((x) => x.key === myKey)) return;
      const same = f.every((x) => x.key && x.key === f[0].key);
      const joins = same && (f.length > 1 || !!(d.newest && d.newest.key === f[0].key));
      ncBellShake(joins ? 1 : 4);
    } catch (e) { ncLog(e); }
  }
  // ---------- Central de notificacoes (apresentacao na primeira vez) ---------- Balao ancorado no sino, uma unica vez: aparece quando o sino esta visivel e a aba esta a vista, acompanha redimensionamentos e some ao ser dispensado (nas outras abas tambem).
  const NC_SPOT_KEY = 'uhub-nc-spotlight';
  let ncSpotDone = false;
  let ncSpotTries = 0;
  let ncSpotTimer = 0;
  let ncSpotIv = 0;
  let ncSpotRaf = 0;
  function ncSpotSeen() {
    try { return !!GM_getValue(NC_SPOT_KEY, false); } catch (e) { return false; }
  }
  function ncSpotStart() {
    try {
      if (ncSpotSeen()) return;
      ncSpotTimer = setInterval(ncSpotTry, 1500);
    } catch (e) { ncLog(e); }
  }
  function ncSpotTry() {
    try {
      if (ncSpotDone || ncSpotSeen() || ncSpotTries > 80) { clearInterval(ncSpotTimer); return; }
      ncSpotTries += 1;
      if (gid('uhub-nc-spot') || document.visibilityState !== 'visible') return;
      const btn = gid('uhub-nc-btn');
      const r = btn ? btn.getBoundingClientRect() : null;
      if (!r || !r.width || !r.height) return;
      clearInterval(ncSpotTimer);
      ncSpotShow();
    } catch (e) { ncLog(e); }
  }
  function ncSpotPlace() {
    try {
      const el = gid('uhub-nc-spot');
      if (!el) return;
      const btn = gid('uhub-nc-btn');
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const w = Math.min(340, vw - 16);
      const r = btn ? btn.getBoundingClientRect() : null;
      const ok = !!(r && r.width && r.height);
      const cx = ok ? r.left + r.width / 2 : vw - 40;
      const top = ok ? Math.round(r.bottom + 12) : 64;
      const left = Math.round(Math.max(8, Math.min(cx - w / 2, vw - w - 8)));
      el.style.width = `${w}px`;
      el.style.top = `${top}px`;
      el.style.left = `${left}px`;
      el.style.setProperty('--ns-arrow', `${Math.round(Math.max(14, Math.min(cx - left - 6, w - 26)))}px`);
      el.classList.toggle('ns-noarrow', !ok);
    } catch (e) { ncLog(e); }
  }
  function ncSpotReflow() {
    if (ncSpotRaf) return;
    ncSpotRaf = requestAnimationFrame(() => { ncSpotRaf = 0; ncSpotPlace(); });
  }
  function ncSpotKey(ev) {
    try { if (ev.key === 'Escape') { ev.stopPropagation(); ncSpotClose(true); } } catch (e) { ncLog(e); }
  }
  function ncSpotOnToggle() { ncSpotClose(true); }
  function ncSpotClose(remember) {
    try {
      clearInterval(ncSpotTimer);
      clearInterval(ncSpotIv);
      window.removeEventListener('resize', ncSpotReflow);
      document.removeEventListener('keydown', ncSpotKey, true);
      document.removeEventListener('uhub-nc-toggle', ncSpotOnToggle);
      const btn = gid('uhub-nc-btn');
      if (btn) btn.classList.remove('ns-pulse');
      if (remember) {
        ncSpotDone = true;
        GM_setValue(NC_SPOT_KEY, true);
        if (ncChan) { try { ncChan.postMessage({ t: 'spot' }); } catch (e) { ncLog(e); } }
      }
      const el = gid('uhub-nc-spot');
      if (el) {
        el.classList.add('ns-out');
        setTimeout(() => { try { el.remove(); } catch (e) { ncLog(e); } }, 220);
      }
    } catch (e) { ncLog(e); }
  }
  function ncSpotShow() {
    try {
      GM_addStyle(`
#uhub-nc-spot { position: fixed; box-sizing: border-box; z-index: max(var(--uhub-z-floor, -100000), calc(var(--uhub-z, 500) + 170)); background: #ffffff; color: #172b4d; border: 1px solid var(--uhub-border, #dfe1e6); border-radius: 6px; box-shadow: 0 8px 24px rgba(9, 30, 66, 0.3); font-size: 11px; line-height: 1.5; animation: ns-in 0.25s ease-out }
#uhub-nc-spot.ns-out { opacity: 0; transition: opacity 0.2s ease }
#uhub-nc-spot .ns-arrow { position: absolute; top: -7px; left: var(--ns-arrow, 24px); width: 12px; height: 12px; background: #ffffff; border-left: 1px solid var(--uhub-border, #dfe1e6); border-top: 1px solid var(--uhub-border, #dfe1e6); transform: rotate(45deg) }
#uhub-nc-spot.ns-noarrow .ns-arrow { display: none }
#uhub-nc-spot .ns-body { position: relative; box-sizing: border-box; max-height: calc(100vh - 80px); overflow-y: auto; padding: 16px; border-radius: 6px; background: #ffffff }
#uhub-nc-spot .ns-tag { display: inline-block; height: 18px; line-height: 18px; padding: 0 8px; border-radius: 9px; background: #ED7000; color: #ffffff; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase }
#uhub-nc-spot strong { display: block; margin: 8px 24px 8px 0; font-size: 14px; font-weight: 700; line-height: 1.3 }
#uhub-nc-spot ul { margin: 0 0 12px; padding: 0; list-style: none }
#uhub-nc-spot li { position: relative; margin: 0 0 6px; padding: 0 0 0 14px }
#uhub-nc-spot li::before { content: ""; position: absolute; left: 0; top: 6px; width: 5px; height: 5px; border-radius: 50%; background: #ED7000 }
#uhub-nc-spot .ns-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px }
#uhub-nc-spot .ns-btn { appearance: none; min-height: 30px; padding: 0 12px; border: 1px solid var(--uhub-border, #dfe1e6); border-radius: 4px; background: #f4f5f7; color: #172b4d; font: inherit; font-weight: 600; cursor: pointer; transition: background-color 0.15s ease }
#uhub-nc-spot .ns-btn:hover { background: #ebecf0 }
#uhub-nc-spot .ns-btn.ns-primary { background: var(--uhub-accent, #0052cc); border-color: var(--uhub-accent, #0052cc); color: #ffffff }
#uhub-nc-spot .ns-btn.ns-primary:hover { background: var(--uhub-accent-hover, #0747a6) }
#uhub-nc-spot .ns-x { appearance: none; position: absolute; top: 8px; right: 8px; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: #6b778c; font-size: 18px; line-height: 30px; cursor: pointer; transition: background-color 0.15s ease }
#uhub-nc-spot .ns-x:hover { background: rgba(9, 30, 66, 0.08); color: #172b4d }
#uhub-nc-spot button:focus-visible { outline: 2px solid #4c9aff; outline-offset: 1px }
#uhub-nc-btn.ns-pulse { animation: ns-pulse 1.8s ease-out infinite }
@keyframes ns-in { from { opacity: 0; transform: translateY(-6px) } }
@keyframes ns-pulse { 0% { box-shadow: 0 0 0 0 rgba(237, 112, 0, 0.55) } 70%, 100% { box-shadow: 0 0 0 8px rgba(237, 112, 0, 0) } }
@media (prefers-reduced-motion: reduce) { #uhub-nc-spot, #uhub-nc-btn.ns-pulse { animation: none } #uhub-nc-spot.ns-out { transition: none } }
`);
      const el = mk('div');
      el.id = 'uhub-nc-spot';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', 'Novidade: central de notificações');
      el.innerHTML = '<span class="ns-arrow"></span><div class="ns-body"><button type="button" class="ns-x" aria-label="Fechar">×</button><span class="ns-tag">Novo</span><strong>Central de notificações</strong><ul><li>Comentários, status, anexos e prazos reunidos aqui, do mais recente ao mais antigo.</li><li>Lido e não lido sincronizados entre as abas do Jira.</li><li>Clique numa notificação para ir direto à aba da issue.</li></ul><div class="ns-actions"><button type="button" class="ns-btn" data-a="ok">Entendi</button><button type="button" class="ns-btn ns-primary" data-a="open">Abrir a central</button></div></div>';
      el.addEventListener('click', (ev) => {
        const b = ev.target && ev.target.closest ? ev.target.closest('button') : null;
        if (!b) return;
        const open = b.getAttribute('data-a') === 'open';
        ncSpotClose(true);
        if (open) document.dispatchEvent(new CustomEvent('uhub-nc-toggle'));
      });
      document.body.appendChild(el);
      ncSpotPlace();
      const btn = gid('uhub-nc-btn');
      if (btn) btn.classList.add('ns-pulse');
      window.addEventListener('resize', ncSpotReflow);
      document.addEventListener('keydown', ncSpotKey, true);
      document.addEventListener('uhub-nc-toggle', ncSpotOnToggle);
      ncSpotIv = setInterval(ncSpotPlace, 300);
    } catch (e) { ncLog(e); }
  }
  // ---------- estado / status ----------
  function setStatus(text) {
    auto.status = text;
    const el = gid('uhub-auto-status');
    if (el) el.textContent = text;
    updateNotifyIndicator();
    const btn = gid('uhub-refresh-btn');
    if (btn) btn.title = `Atualizar tudo agora (sem recarregar a página)\n${text}`;
  }
  function timeNow() {
    return new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
  // ---------- ciclo de verificacao ----------
  async function checkForChanges({ manual = false, pageDoc = null } = {}) {
    if (auto.running) return 'busy';
    if (!state.applied) return 'idle';
    if (!state.issueKey) state.issueKey = getIssueKey();
    if (!state.issueKey) return 'idle';
    if (navigator.onLine === false) throw new RefreshError('network', 'sem conexão');
    auto.running = true;
    try {
      const { list, doc: commentDoc } = await fetchSnapshot();
      const signature = signatureOf(list);
      const firstRun = auto.seenIds === null;
      let baselineMax = 0;
      if (firstRun) {
        const onScreen = domCommentIds(scrollAreaEl());
        scrollAreaEl() && scrollAreaEl().querySelectorAll('.activity-comment[id^="comment-"]').forEach((el) => {
          const t = activityTime(el);
          if (!Number.isNaN(t) && t > baselineMax) baselineMax = t;
        });
        auto.seenIds = onScreen.size ? onScreen : new Set(list.map((c) => c.id));
        auto.lastSignature = null;
      }
      const me = currentUser();
      auto.lastList = list;
      const newOnes = list.filter((c) => !auto.seenIds.has(c.id));
      const newFromOthers = newOnes.filter((c) => !me || c.authorName !== me);
      let statusChanged = false;
      try {
        statusChanged = await checkIssueStatus({ firstRun, commentFromOthers: !firstRun && newFromOthers.length > 0, pageDoc });
      } catch (err) {
        if (err && err.kind === 'session') throw err;
        console.warn('[Jira layout] verificação de status:', err);
      }
      const changed = manual || auto.pendingDomUpdate || signature !== auto.lastSignature
        || (statusChanged && activeTabKey() !== COMMENT_TAB_KEY);
      let updated = false;
      if (changed) {
        const tab = activeTabKey();
        if (tabShowsComments(tab)) {
          // edicao no lugar aberta: nem a atualizacao manual troca o painel (antes virava erro "painel nao encontrado")
          if ((!manual && userIsBusyInPanel()) || !!(scrollAreaEl() && scrollAreaEl().querySelector('.uhub-ie'))) {
            auto.pendingDomUpdate = true;
          } else {
            const doc = (tab === COMMENT_TAB_KEY && commentDoc) ? commentDoc : await fetchPanelDoc(tab);
            // so comentarios de outras pessoas ganham destaque; o seu nunca
            updated = applyPanelDoc(doc, newFromOthers.map((c) => c.id));
            if (!updated) throw new RefreshError('format', 'painel nao encontrado na pagina');
            auto.pendingDomUpdate = false;
          }
        } else {
          auto.pendingDomUpdate = false;
        }
      }
      list.forEach((c) => auto.seenIds.add(c.id));
      auto.lastSignature = signature;
      updateWaiting(list);
      if (!firstRun) discardDraftIfPosted(newOnes.filter((c) => me && c.authorName === me));
      const fresh = firstRun
        ? (baselineMax ? newFromOthers.filter((c) => parseJiraTime(c.created) > baselineMax) : [])
        : newFromOthers;
      if (fresh.length) {
        notifyNewComments(fresh);
        markUnreadComments(fresh.map((c) => c.id));
      }
      auto.failures = 0;
      auto.lastCheckAt = Date.now();
      hub.lastFull = auto.lastCheckAt;
      setStatus(prefs.autoRefresh
        ? `${autoStatusSummary()} · última verificação ${timeNow()}`
        : `Atualização automática desligada · última verificação ${timeNow()}`);
      return updated ? 'updated' : 'unchanged';
    } finally {
      auto.running = false;
    }
  }
  // Status da issue: botao de transicoes (#opsbar-opsbar-transitions), seu menu
  // (#opsbar-transitions_more_drop), os demais botoes da toolbar e os campos que mudam junto (Resolucao, Status
  // se existir, Datas). Deteccao leve via REST (?fields=status). So quando o status mudou a pagina da issue e
  // baixada e os trechos acima sao trocados pelos novos (links de transicao com token novo). Se o proprio Jira
  // ja atualizou a tela (voce fez a transicao nesta aba), nada e trocado nem notificado. Sem REST, compara com
  // a pagina inteira a cada 4 verificacoes.
  const statusState = {
    id: null,
    restOk: true,
    cycle: 0,
    pendingDoc: null,
    pendingNotify: null,
  };
  function resetStatusState() {
    resetExtrasState();
    statusState.id = null;
    statusState.restOk = true;
    statusState.cycle = 0;
    statusState.pendingDoc = null;
    statusState.pendingNotify = null;
  }
  function displayedStatusText(root) {
    const el = (root || document).querySelector('#opsbar-transitions_more .dropdown-text, #opsbar-transitions_more');
    return el ? cleanText(el.textContent) : '';
  }
  async function fetchStatusRest(key) {
    const res = await fetch(`${jiraBaseUrl()}/rest/api/2/issue/${encodeURIComponent(key)}?fields=status,updated,duedate,attachment&_=${Date.now()}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (res.status === 401) throw new RefreshError('session', 'HTTP 401');
    if (!res.ok) throw new RefreshError(res.status === 403 || res.status === 404 ? 'rest-unavailable' : 'http', 'HTTP ' + res.status);
    if (!(res.headers.get('content-type') || '').includes('json')) throw new RefreshError('rest-unavailable', 'resposta nao-JSON');
    const data = await res.json();
    const st = data && data.fields && data.fields.status;
    if (!st || st.id === undefined) throw new RefreshError('rest-unavailable', 'formato inesperado');
    const f = data.fields;
    const att = Array.isArray(f.attachment)
      ? f.attachment.map((x) => ({
        id: String(x.id),
        name: String(x.filename || ''),
        by: ((x.author && (x.author.name || x.author.key)) || '').toLowerCase(),
        byDisplay: (x.author && x.author.displayName) || '',
      }))
      : null;
    return { id: String(st.id), name: String(st.name || ''), updated: String(f.updated || ''), due: String(f.duedate || ''), att };
  }
  async function fetchIssuePageDoc({ fresh = false } = {}) {
    const url = fresh
      ? `${jiraBaseUrl()}/browse/${encodeURIComponent(state.issueKey)}`
      : `${jiraBaseUrl()}/browse/${encodeURIComponent(state.issueKey)}?_=${Date.now()}`;
    const res = await fetch(url, {
      credentials: 'same-origin',
      cache: fresh ? 'reload' : 'no-store',
    });
    if (res.status === 401) throw new RefreshError('session', 'HTTP 401');
    if (!res.ok) throw new RefreshError('http', 'HTTP ' + res.status);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    if (isLoginPage(doc)) throw new RefreshError('session', 'pagina de login');
    if (!doc.querySelector('#opsbar-transitions_more, .aui-toolbar2-primary')) throw new RefreshError('format', 'toolbar nao encontrada');
    return doc;
  }
  // Quem fez a ultima mudanca de status (para nao notificar voce mesmo)
  async function lastStatusChangeAuthor(key) {
    try {
      const res = await fetch(`${jiraBaseUrl()}/rest/api/2/issue/${encodeURIComponent(key)}?fields=status&expand=changelog&_=${Date.now()}`, {
        credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      const data = await res.json();
      const hist = (data && data.changelog && data.changelog.histories) || [];
      for (let i = hist.length - 1; i >= 0; i -= 1) {
        const h = hist[i];
        if ((h.items || []).some((it) => it.field === 'status')) {
          return {
            name: ((h.author && (h.author.name || h.author.key)) || '').toLowerCase(),
            display: (h.author && h.author.displayName) || '',
            historyId: String(h.id || h.created || ''),
          };
        }
      }
    } catch {}
    return null;
  }
  // O usuario esta usando a toolbar (menu aberto, dialogo de transicao etc.)?
  function userIsBusyInToolbar() {
    if (q1('.command-bar .aui-dropdown2-trigger[aria-expanded="true"], .command-bar .aui-dropdown2-active')) return true;
    if (q1('.jira-dialog.jira-dialog-open, .aui-dialog2[open], .aui-dialog2:not([aria-hidden="true"]):not(.hidden)')) return true;
    const a = document.activeElement;
    if (a && a.closest && a.closest('.command-bar') && !a.closest('#uhub-notify-status_container, #uhub-tools_container')) return true;
    return false;
  }
  function importFresh(node) {
    const copy = document.importNode(node, true);
    [copy, ...copy.querySelectorAll('[resolved]')].forEach((el) => el.removeAttribute && el.removeAttribute('resolved'));
    return copy;
  }
  function replaceById(doc, id) {
    const fresh = doc.getElementById(id);
    const cur = gid(id);
    if (!fresh || !cur) return false;
    cur.replaceWith(importFresh(fresh));
    return true;
  }
  // Troca na pagina atual os trechos que dependem do status
  function applyStatusDoc(doc) {
    const curUl = q1('header#stalker .aui-toolbar2-primary') || q1('.aui-toolbar2-primary');
    const newUl = doc.querySelector('.aui-toolbar2-primary');
    if (!curUl || !newUl) return false;
    const menuIds = new Set();
    const collect = (root) => root.querySelectorAll('[aria-controls]').forEach((t) => menuIds.add(t.getAttribute('aria-controls')));
    collect(curUl);
    collect(newUl);
    const ours = curUl.querySelector('#uhub-notify-status_container');
    const tools = curUl.querySelector('#uhub-tools_container');
    const keep = new Set([ours, tools].filter(Boolean));
    [...curUl.children].forEach((li) => { if (!keep.has(li)) li.remove(); });
    [...newUl.children].forEach((li) => {
      if (li.id === 'uhub-notify-status_container' || li.id === 'uhub-tools_container') return;
      curUl.insertBefore(importFresh(li), tools || ours || null);
    });
    menuIds.forEach((id) => {
      if (!id) return;
      const fresh = doc.getElementById(id);
      const cur = gid(id);
      if (fresh && cur) cur.replaceWith(importFresh(fresh));
      else if (fresh && !cur) {
        const bar = curUl.closest('.command-bar') || curUl.parentNode;
        bar.appendChild(importFresh(fresh));
      } else if (!fresh && cur && !cur.closest('.aui-toolbar2-primary')) {
        if (!q1(`[aria-controls="${CSS.escape(id)}"]`)) cur.remove();
      }
    });
    ['status-val', 'resolution-val'].forEach((id) => {
      const cur = gid(id);
      if (cur && !cur.classList.contains('active')) replaceById(doc, id);
    });
    const freshDates = doc.querySelector('#datesmodule .mod-content');
    const curDates = q1('#datesmodule .mod-content');
    if (freshDates && curDates) curDates.replaceWith(importFresh(freshDates));
    if (!gid('uhub-watch-btn')) buildToolbarActions();
    renderWaiting();
    return true;
  }
  // Atualizacao completa (botao de atualizar): troca, pelos dados novos do servidor, tudo o que pode mudar na
  // issue — titulo, botoes, Detalhes, Descricao, Anexos, Links, Subtarefas, Pessoas e Datas (os comentarios e o
  // status seguem o fluxo proprio). So troca o que de fato mudou, preserva modulos recolhidos e nunca mexe no
  // que voce esta editando. Paineis de plugins (Tempo, Desenvolvimento, Agile...) ficam de fora: eles sao
  // montados pelo proprio plugin e quebrariam se trocados.
  const FULL_REFRESH_MODULES = [
    ['details-module', 'Detalhes'],
    ['descriptionmodule', 'Descrição'],
    ['attachmentmodule', 'Anexos'],
    ['linkingmodule', 'Links'],
    ['view-subtasks', 'Subtarefas'],
    ['peoplemodule', 'Pessoas'],
    ['datesmodule', 'Datas'],
  ];
  function pageWin() {
    try { return (typeof unsafeWindow !== 'undefined' && unsafeWindow) || window; } catch (e) { return window; }
  }
  // Pede ao Jira para inicializar o conteudo trocado (edicao inline, tooltips, visualizador de anexos...) — o
  // mesmo aviso que ele usa quando recarrega um painel sozinho.
  function jiraContentAdded(el, why) {
    // motivo opcional (padrao: painel recarregado, como antes); o editor no lugar usa 'dialogReady', igual a janela do Jira
    const rk = why || 'panelRefreshed';
    const w = pageWin();
    const $ = w.jQuery || (w.AJS && w.AJS.$);
    if (!$ || !el) return false;
    try {
      const J = w.JIRA;
      if (J && typeof J.trigger === 'function' && J.Events && J.Events.NEW_CONTENT_ADDED) {
        const reason = (J.CONTENT_ADDED_REASON && J.CONTENT_ADDED_REASON[rk]) || rk;
        J.trigger(J.Events.NEW_CONTENT_ADDED, [$(el), reason]);
        return true;
      }
    } catch {}
    try {
      if (typeof w.require === 'function') {
        const events = w.require('jira/util/events');
        const types = w.require('jira/util/events/types');
        const reasons = w.require('jira/util/events/reasons');
        if (events && types && types.NEW_CONTENT_ADDED) {
          events.trigger(types.NEW_CONTENT_ADDED, [$(el), (reasons && reasons[rk]) || rk]);
          return true;
        }
      }
    } catch {}
    return false;
  }
  // "Assinatura" do conteudo visivel: texto + links + imagens (ignora atributos que o proprio navegador/AUI
  // mexe, como resolved/aria-*)
  const OUR_DECORATIONS = '[id^="uhub-"], #uhub-sendcheck, .uhub-att-sel, .uhub-att-selbar, .uhub-me-avatar, .uhub-att-nodel-trash, .uhub-att-li, .uhub-reply-btn, .uhub-copy-btn, .uhub-more-li, .uhub-att-cite, .uhub-att-inspect, .uhub-att-vtag, .uhub-att-new, .uhub-due, .uhub-attg-label, .uhub-attg-chip, .uhub-attg-head';
  // Assinatura da lista de anexos: so ids e tamanhos. As miniaturas ganham previas, selos e outro src de imagem
  // do script, entao comparar o HTML inteiro fazia o modulo ser trocado a toa e os anexos piscavam.
  function attModuleSignature(el) {
    try {
      if (!el || !el.querySelector || !(el.id === 'attachmentmodule' || el.querySelector('#attachment_thumbnails'))) return null;
      const lis = Array.from(el.querySelectorAll('li.attachment-content'));
      if (!lis.length) return null;
      const parts = lis.map((li) => {
        const a = li.querySelector('a.attachment-title') || li.querySelector('.attachment-thumb a[href]');
        const href = a ? (a.getAttribute('href') || '') : '';
        const m = /\/secure\/attachment\/(\d+)\//.exec(href);
        const sz = li.querySelector('.attachment-size');
        return `${m ? m[1] : href}:${sz ? cleanText(sz.textContent) : ''}`;
      });
      return `att:${hashString(parts.join('|'))}`;
    } catch (e) {
      try { diag({ kind: 'att-signature', msg: String((e && e.message) || e) }); } catch {}
      return null;
    }
  }
  function contentSignature(el) {
    if (!el) return '';
    const attSig = attModuleSignature(el);
    if (attSig !== null) return attSig;
    // campo que foi para a barra de resumo conta como se estivesse no lugar (senao o modulo seria trocado a toa)
    const moved = Object.keys(rmHome).some((k) => rmHome[k] && el.contains(rmHome[k]));
    if (moved || el.querySelector(OUR_DECORATIONS) || el.querySelector('li.uhub-attg')) {
      el = el.cloneNode(true);
      if (moved) {
        const w = document.createTreeWalker(el, NodeFilter.SHOW_COMMENT);
        const marks = [];
        for (let n = w.nextNode(); n; n = w.nextNode()) if (n.data.startsWith('uhub-rm:')) marks.push(n);
        marks.forEach((m) => {
          const f = REVIEW_META_FIELDS.find((x) => x.key === m.data.slice(8));
          const live = f && q1(`#uhub-review-meta ${f.sel}`);
          if (live) m.replaceWith(live.cloneNode(true));
        });
      }
      el.querySelectorAll(OUR_DECORATIONS).forEach((n) => n.remove());
      el.querySelectorAll('#attachment_thumbnails').forEach((list) => {
        if (!list.querySelector('li.uhub-attg')) return;
        Array.from(list.querySelectorAll('li.attachment-content'))
          .sort((a, b) => Number(a.dataset.uhubOrd || 0) - Number(b.dataset.uhubOrd || 0))
          .forEach((li) => list.appendChild(li));
        list.querySelectorAll('li.uhub-attg').forEach((w) => w.remove());
      });
    }
    const parts = [uhubTo24h(cleanText(el.textContent), true)];
    el.querySelectorAll('a[href], img[src]').forEach((n) => {
      const v = n.getAttribute('href') || n.getAttribute('src') || '';
      parts.push(v.replace(/([?&]atl_token=)[^&]*/g, '$1'));
    });
    return hashString(parts.join('\u0001'));
  }
  function userIsEditingIn(el) {
    if (!el) return false;
    const EDITING = '.editable-field.active, .uhub-edit-frozen, form.aui.dirty, .inline-edit-fields, .uhub-ie';
    if (el.matches(EDITING) || el.querySelector(EDITING)) return true;
    // campo deste modulo que esta na barra de resumo sendo editado conta como edicao no modulo
    if (REVIEW_META_FIELDS.some((f) => rmHome[f.key] && el.contains(rmHome[f.key]) && userIsEditingIn(q1(`#uhub-review-meta ${f.sel}`)))) return true;
    const a = document.activeElement;
    if (a && el.contains(a) && a.matches('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return true;
    const sel = window.getSelection && window.getSelection();
    if (sel && !sel.isCollapsed && sel.anchorNode && el.contains(sel.anchorNode)) return true;
    return false;
  }
  function replaceModule(cur, fresh) {
    const copy = importFresh(fresh);
    const wasCollapsed = cur.classList.contains('collapsed');
    copy.classList.toggle('collapsed', wasCollapsed);
    const btn = copy.querySelector(':scope > .mod-header [aria-expanded]');
    if (btn) btn.setAttribute('aria-expanded', String(!wasCollapsed));
    cur.replaceWith(copy);
    jiraContentAdded(copy);
    // gravador temporario: quem trocou o modulo de anexos (para achar o deslocamento ~1-2 min depois do envio)
    try {
      if (copy.id === 'attachmentmodule' && attRec.until && performance.now() < attRec.until) {
        const st = String(new Error().stack || '').split('\n').slice(2, 6).map((l) => l.trim().replace(/\(.*\//, '(').slice(0, 90));
        attRecPut('replace', { by: st, nTiles: copy.querySelectorAll('li.attachment-content').length });
      }
    } catch (e) { attRecLog(e); }
    // Anexos trocados (ex.: fim do envio): decora no mesmo quadro; antes os controles do cabecalho entravam um quadro depois
    try { if (copy.id === 'attachmentmodule' && state.applied) { placeAttachments(); decorateAttachments(); } } catch (e) { try { diag({ kind: 'att-replace', msg: String((e && e.message) || e) }); } catch {} }
    return copy;
  }
  // Insere um modulo novo (ex.: Anexos depois do primeiro anexo) na mesma posicao relativa que ele tem na
  // pagina nova
  function insertModuleLikeDoc(fresh) {
    let prev = fresh.previousElementSibling;
    while (prev) {
      const anchor = prev.id && gid(prev.id);
      if (anchor && anchor.parentNode && !anchor.closest('#uhub-sidebar')) {
        const copy = importFresh(fresh);
        anchor.after(copy);
        jiraContentAdded(copy);
        return true;
      }
      prev = prev.previousElementSibling;
    }
    return false;
  }
  // Troca, na tela, os modulos da lista que mudaram na pagina nova (mesmas protecoes da atualizacao completa)
  function applyModuleList(doc, list, report) {
    list.forEach(([id, label]) => {
      const cur = gid(id);
      const fresh = doc.getElementById(id);
      if (cur && cur.closest('#uhub-sidebar')) return;
      if (cur && fresh) {
        if (contentSignature(cur) === contentSignature(fresh)) return;
        if (userIsEditingIn(cur)) {
          report.skipped.push(label);
          return;
        }
        replaceModule(cur, fresh);
        report.replaced.push(label);
      } else if (!cur && fresh) {
        if (insertModuleLikeDoc(fresh)) report.replaced.push(label);
      } else if (cur && !fresh) {
        if (userIsEditingIn(cur)) report.skipped.push(label);
        else {
          cur.remove();
          report.replaced.push(label);
        }
      }
    });
    return report;
  }
  function applyFullIssueDoc(doc) {
    const report = { replaced: [], skipped: [] };
    if (!doc) return report;
    if (!userIsBusyInToolbar()) {
      const curUl = q1('header#stalker .aui-toolbar2-primary');
      const newUl = doc.querySelector('.aui-toolbar2-primary');
      if (curUl && newUl) {
        const mine = [...curUl.children].filter((li) => li.id !== 'uhub-notify-status_container');
        const sigCur = mine.map((li) => contentSignature(li)).join('|');
        const sigNew = [...newUl.children].map((li) => contentSignature(li)).join('|');
        if (sigCur !== sigNew) {
          applyStatusDoc(doc);
          report.replaced.push('Botões');
        }
      }
    }
    const curSummary = gid('summary-val');
    const newSummary = doc.getElementById('summary-val');
    if (curSummary && newSummary && contentSignature(curSummary) !== contentSignature(newSummary)) {
      if (userIsEditingIn(curSummary.parentNode) || curSummary.classList.contains('active')) report.skipped.push('Título');
      else {
        const copy = importFresh(newSummary);
        curSummary.replaceWith(copy);
        jiraContentAdded(copy);
        report.replaced.push('Título');
      }
    }
    applyModuleList(doc, FULL_REFRESH_MODULES, report);
    measureHeaderHeight();
    return report;
  }
  // Pendencias nao lidas: contador no favicon + "(N) ● " no titulo da aba. - Comentario novo de outra pessoa:
  // pendente ate ficar visivel na coluna de comentarios, com a aba em foco, por ~1,5 s (faixa vermelha a
  // esquerda do comentario enquanto nao lido). - Mudanca de status (sem comentario): pendente ate voce entrar
  // na aba. Fica salvo por issue (sobrevive a recarregar a pagina) e e compartilhado entre abas da mesma issue:
  // lido em uma, some nas outras.
  const UNREAD_STORE = 'uhub-unread';
  const UNREAD_SEEN_MS = 500;
  const unread = {
    ids: new Set(),
    status: false,
    seenSince: new Map(),
    statusSeenSince: 0,
    timer: null,
    baseTitle: null,
    titleObserver: null,
    iconOriginals: null,
    iconBase: null,
    iconBaseTried: false,
    lastCount: -1,
  };
  function readUnreadStore() {
    try { return JSON.parse(GM_getValue(UNREAD_STORE, '{}')) || {}; } catch (e) { return {}; }
  }
  function writeUnreadStore(mutator) {
    const all = readUnreadStore();
    mutator(all);
    const tooOld = Date.now() - 7 * 24 * 3600 * 1000;
    Object.keys(all).forEach((k) => {
      const v = all[k];
      if (!v || (!(v.ids && v.ids.length) && !v.status) || (v.firstAt || v.at || 0) < tooOld) delete all[k];
    });
    GM_setValue(UNREAD_STORE, JSON.stringify(all));
  }
  function saveUnread() {
    const key = state.issueKey;
    if (!key) return;
    writeUnreadStore((all) => {
      const prev = all[key];
      const now = Date.now();
      const hadPending = !!(prev && ((prev.ids && prev.ids.length) || prev.status));
      all[key] = {
        ids: [...unread.ids].slice(-200),
        status: unread.status,
        at: now,
        firstAt: hadPending && prev.firstAt ? prev.firstAt : now,
        title: unread.baseTitle || prev && prev.title || '',
        summary: issueTitleForNotif() || (prev && prev.summary) || '',
      };
    });
  }
  function markUnreadComments(ids) {
    if (!ids || !ids.length) return;
    ids.forEach((id) => unread.ids.add(String(id)));
    saveUnread();
    renderUnread();
    ensureUnreadWatcher();
  }
  function markUnreadStatus() {
    unread.status = true;
    unread.statusSeenSince = 0;
    saveUnread();
    renderUnread();
    ensureUnreadWatcher();
  }
  document.addEventListener('visibilitychange', () => { try { if (state.applied) renderUnread(); } catch {} });
  function unreadCount() {
    return unread.ids.size + (unread.status ? 1 : 0);
  }
  function tabIsActive() {
    return document.visibilityState === 'visible' && document.hasFocus();
  }
  function commentEl(id) {
    return q1('#uhub-sidebar-scroll #comment-' + CSS.escape(id));
  }
  // Comentario visivel de verdade na coluna (abaixo do campo fixo de comentario, dentro da area que rola,
  // coluna nao minimizada)
  function commentIsVisible(el) {
    if (!el || (document.documentElement.classList.contains('uhub-comments-collapsed') && !cstackOn())) return false;
    const sa = gid('uhub-sidebar-scroll');
    if (!sa) return false;
    const sr = sa.getBoundingClientRect();
    const add = gid('addcomment');
    const top = Math.max(sr.top, 0, add ? add.getBoundingClientRect().bottom : sr.top);
    const bottom = Math.min(sr.bottom, window.innerHeight);
    const r = el.getBoundingClientRect();
    if (!r.height) return false;
    const visible = Math.min(r.bottom, bottom) - Math.max(r.top, top);
    return visible >= Math.min(r.height * 0.5, 60);
  }
  let unreadSyncCounter = 0;
  function unreadTick() {
    unreadSyncCounter = (unreadSyncCounter + 1) % 4;
    const stored = unreadSyncCounter === 0 ? readUnreadStore()[state.issueKey] : { ids: [...unread.ids], status: unread.status };
    let changed = false;
    const storedIds = new Set((stored && stored.ids) || []);
    [...unread.ids].forEach((id) => {
      if (!storedIds.has(id)) { unread.ids.delete(id); changed = true; }
    });
    if (unread.status && !(stored && stored.status)) { unread.status = false; changed = true; }
    const now = Date.now();
    const active = tabIsActive();
    [...unread.ids].forEach((id) => {
      const el = commentEl(id);
      if (el && !el.classList.contains('uhub-unread')) el.classList.add('uhub-unread');
      if (active && commentIsVisible(el)) {
        if (!unread.seenSince.has(id)) unread.seenSince.set(id, now);
        else if (now - unread.seenSince.get(id) >= UNREAD_SEEN_MS) {
          unread.ids.delete(id);
          unread.seenSince.delete(id);
          if (el) el.classList.remove('uhub-unread');
          setReadAt(id, now);
          changed = true;
        }
      } else {
        unread.seenSince.delete(id);
      }
    });
    if (unread.status) {
      if (active) {
        if (!unread.statusSeenSince) unread.statusSeenSince = now;
        else if (now - unread.statusSeenSince >= UNREAD_SEEN_MS) {
          unread.status = false;
          unread.statusSeenSince = 0;
          changed = true;
        }
      } else unread.statusSeenSince = 0;
    }
    if (changed) saveUnread();
    renderUnread();
    if (!unreadCount()) stopUnreadWatcher();
  }
  function ensureUnreadWatcher() {
    if (unread.timer) return;
    unread.timer = setInterval(unreadTick, 125);
  }
  function stopUnreadWatcher() {
    if (unread.timer) {
      clearInterval(unread.timer);
      unread.timer = null;
    }
  }
  // ---------- titulo da aba ---------- Prefixos do titulo da aba: "(N) ● " (nao lidos) e "⏳3h " (aguardando
  // voce)
  const TITLE_PREFIX_RE = /^(\(\d+\) ● )?(⏳\S+ )?/;
  let titleWaitingLabel = '';
  // Selo da aba (titulo e favicon): some na hora em que a aba fica visivel; os comentarios continuam destacados
  // ate voce le-los
  function tabBadgeCount() {
    return document.visibilityState === 'visible' ? 0 : unreadCount();
  }
  function wantedTitle(base) {
    const n = tabBadgeCount();
    return `${n > 0 ? `(${n}) ● ` : ''}${titleWaitingLabel ? `⏳${titleWaitingLabel} ` : ''}${base}`;
  }
  function applyTitle() {
    const cur = document.title;
    const base = cur.replace(TITLE_PREFIX_RE, '');
    unread.baseTitle = base;
    const want = wantedTitle(base);
    if (cur !== want) document.title = want;
  }
  function watchTitle() {
    const t = q1('title');
    if (!t || unread.titleObserver) return;
    unread.titleObserver = new MutationObserver(() => {
      const base = document.title.replace(TITLE_PREFIX_RE, '');
      if (document.title !== wantedTitle(base)) applyTitle();
    });
    unread.titleObserver.observe(t, { childList: true, characterData: true, subtree: true });
  }
  // ---------- favicon com contador ----------
  function iconLinks() {
    return [...qa('link[rel~="icon"], link[rel="shortcut icon"]')];
  }
  function loadBaseIcon() {
    return new Promise((resolve) => {
      if (unread.iconBaseTried) return resolve(unread.iconBase);
      unread.iconBaseTried = true;
      const link = iconLinks()[0];
      const href = (link && link.href) || `${location.origin}/favicon.ico`;
      const img = new Image();
      img.onload = () => { unread.iconBase = img; resolve(img); };
      img.onerror = () => resolve(null);
      img.src = href;
    });
  }
  function drawBadgeIcon(n, base) {
    const size = 32;
    const c = mk('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    try {
      if (base) g.drawImage(base, 0, 0, size, size);
      else {
        g.fillStyle = '#0052cc';
        g.beginPath();
        g.arc(16, 16, 14, 0, Math.PI * 2);
        g.fill();
      }
    } catch {}
    const label = n > 9 ? '9+' : String(n);
    const r = 11;
    const cx = size - r;
    const cy = r;
    g.fillStyle = '#de350b';
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = '#ffffff';
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = `bold ${label.length > 1 ? 13 : 16}px Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, cx, cy + 1);
    try { return c.toDataURL('image/png'); } catch (e) {
      return base ? drawBadgeIcon(n, null) : null;
    }
  }
  async function applyFavicon(n) {
    if (n > 0) {
      if (!unread.iconOriginals) {
        let links = iconLinks();
        if (!links.length) {
          const l = mk('link');
          l.rel = 'icon';
          l.dataset.uhubCreated = '1';
          document.head.appendChild(l);
          links = [l];
        }
        unread.iconOriginals = links.map((el) => ({ el, href: el.getAttribute('href') }));
      }
      const base = await loadBaseIcon();
      if (tabBadgeCount() !== n) return;
      const url = drawBadgeIcon(n, base);
      if (!url) return;
      unread.iconOriginals.forEach(({ el }) => { el.setAttribute('href', url); });
    } else if (unread.iconOriginals) {
      unread.iconOriginals.forEach(({ el, href }) => {
        if (el.dataset.uhubCreated) el.remove();
        else if (href !== null) el.setAttribute('href', href);
      });
      unread.iconOriginals = null;
    }
  }
  function renderUnread() {
    const n = tabBadgeCount();
    const base = document.title.replace(TITLE_PREFIX_RE, '');
    if (n === unread.lastCount && document.title === wantedTitle(base)) return;
    const countChanged = n !== unread.lastCount;
    unread.lastCount = n;
    applyTitle();
    if (countChanged) applyFavicon(n);
    watchTitle();
  }
  function startUnread() {
    const stored = readUnreadStore()[state.issueKey];
    unread.ids = new Set(((stored && stored.ids) || []).map(String));
    unread.status = !!(stored && stored.status);
    unread.seenSince.clear();
    unread.statusSeenSince = 0;
    unread.lastCount = -1;
    renderUnread();
    if (unreadCount() && stored && !stored.summary) saveUnread();
    if (unreadCount()) ensureUnreadWatcher();
    startReminder();
  }
  // Lembrete de pendencias: repete uma notificacao-resumo a cada N minutos (padrao 30) enquanto houver
  // comentario/status nao lido em alguma issue. Uma unica notificacao por vez para todas as abas (trava
  // compartilhada); e enviada por uma aba que tenha pendencia, e clicar nela leva a essa aba.
  const REMINDER_LAST_KEY = 'uhub-reminder-last';
  const REMINDER_TICK_MS = 30000;
  const tabId = Math.random().toString(36).slice(2);
  let reminderTimer = null;
  function pendingIssues() {
    const all = readUnreadStore();
    const snoozed = readSnooze();
    return Object.keys(all)
      .map((key) => ({ key, ...all[key] }))
      .filter((v) => (v.ids && v.ids.length) || v.status)
      .filter((v) => !(snoozed[v.key] && snoozed[v.key].at > Date.now()))
      .sort((a, b) => (a.firstAt || a.at || 0) - (b.firstAt || b.at || 0));
  }
  function reminderText(list) {
    const name = (v) => v.summary || v.key;
    if (list.length === 1) {
      const v = list[0];
      const n = (v.ids ? v.ids.length : 0);
      const parts = [];
      if (n) parts.push(n === 1 ? '1 comentário não lido' : `${n} comentários não lidos`);
      if (v.status) parts.push('status não visto');
      return { title: name(v), text: `Lembrete: ${parts.join(' e ')}` };
    }
    const names = list.map(name);
    return {
      title: names.join(' · '),
      text: `Lembrete: ${list.length} issues com itens não lidos`,
    };
  }
  function reminderTick() {
    if (!state.applied || !prefs.reminderEnabled || !prefs.notifyEnabled) return;
    if (!unreadCount()) return;
    const intervalMs = prefs.reminderMin * 60000;
    const now = Date.now();
    const list = pendingIssues();
    if (!list.length) return;
    const due = list.filter((v) => now - (v.firstAt || v.at || now) >= intervalMs);
    if (!due.length) return;
    let last = {};
    try { last = JSON.parse(GM_getValue(REMINDER_LAST_KEY, '{}')) || {}; } catch (e) { last = {}; }
    if (last.at && now - last.at < intervalMs) return;
    if (tabIsActive() && !prefs.notifyWhenFocused) return;
    GM_setValue(REMINDER_LAST_KEY, JSON.stringify({ at: now, by: tabId }));
    setTimeout(() => {
      let cur = {};
      try { cur = JSON.parse(GM_getValue(REMINDER_LAST_KEY, '{}')) || {}; } catch (e) { cur = {}; }
      if (cur.by !== tabId) return;
      (async () => {
        try {
          const okList = [];
          for (const v of due) {
            const g = await notifGate(v.key);
            if (g && g.ok) okList.push(v); else notifSkip(v.key, g && g.why);
          }
          if (!okList.length) return;
          const { title, text } = reminderText(okList);
          okList.forEach((v) => {
            try {
              const one = reminderText([v]);
              ncAdd({ id: `reminder:${cur.at || Date.now()}:${v.key}`, key: v.key, title: one.title, kind: 'reminder', text: one.text });
            } catch (e) { ncLog(e); }
          });
          sendSystemNotification(title, text, () => {
            const first = [...unread.ids][0];
            focusComment(first || null);
          });
        } catch (e) { notifLog(e); }
      })();
    }, 400 + Math.floor(Math.random() * 300));
  }
  function startReminder() {
    if (reminderTimer) return;
    reminderTimer = setInterval(reminderTick, REMINDER_TICK_MS);
  }
  function stopReminder() {
    if (reminderTimer) {
      clearInterval(reminderTimer);
      reminderTimer = null;
    }
  }
  function stopUnread() {
    stopReminder();
    stopUnreadWatcher();
    if (unread.titleObserver) {
      unread.titleObserver.disconnect();
      unread.titleObserver = null;
    }
    unread.ids = new Set();
    unread.status = false;
    unread.lastCount = -1;
    titleWaitingLabel = '';
    applyTitle();
    applyFavicon(0);
    qa('.uhub-unread').forEach((el) => el.classList.remove('uhub-unread'));
  }
  function notifyStatusChange(info) {
    markUnreadStatus();
    const k = state.issueKey;
    notifGate(k, { status: true }).then((g) => {
      if (g && g.ok) notifyStatusChangeNow(info);
      else notifSkip(k, g && g.why);
    }).catch((e) => { notifLog(e); });
  }
  function notifyStatusChangeNow(info) {
    const key = state.issueKey;
    const who = info.by ? ` por ${info.by}` : '';
    showToast(`Status alterado para ${info.name}${who}`, 5000);
    try {
      ncAdd({ id: `status:${key}:${info.id || info.name}:${info.stamp}`, key, title: issueTitleForNotif() || key, kind: 'status', text: `Status: ${info.name}${who}` });
    } catch (e) { ncLog(e); }
    if (!prefs.notifyEnabled) return;
    const focused = document.visibilityState === 'visible' && document.hasFocus();
    if (focused && !prefs.notifyWhenFocused) return;
    if (!claimNotification(`status:${key}:${info.id || info.name}:${info.stamp}`)) return;
    sendSystemNotification(issueTitleForNotif() || key, `Status: ${info.name}${who}`, () => {
      try { window.focus(); } catch {}
    });
  }
  function flushPendingStatus() {
    if (!statusState.pendingDoc || userIsBusyInToolbar()) return false;
    const doc = statusState.pendingDoc;
    const note = statusState.pendingNotify;
    statusState.pendingDoc = null;
    statusState.pendingNotify = null;
    const nudge = statusState.pendingNudge;
    statusState.pendingNudge = false;
    if (displayedStatusText() === displayedStatusText(doc)) return false;
    applyStatusDoc(doc);
    if (note) notifyStatusChange(note);
    if (nudge) nudgeStatus();
    return true;
  }
  // ---------- Anexos e datas: atualizacao automatica + aviso ----------
  // Junto com a verificacao de status (mesma consulta leve ao Jira), a cada ciclo o script tambem confere se a
  // data de atualizacao da issue, a lista de anexos ou o prazo mudaram. Se mudaram, baixa a pagina da issue e
  // troca na tela so os modulos Anexos e Datas, com as mesmas protecoes da atualizacao completa: nao mexe no
  // que voce esta editando (se algo estiver em edicao, tenta de novo em alguns segundos). Anexo novo de outra
  // pessoa e mudanca de prazo feita por outra pessoa geram aviso (toast + notificacao do navegador), igual a
  // comentarios e status. O que voce mesmo fez nao gera aviso.
  const LIVE_MODULE_IDS = ['attachmentmodule', 'datesmodule'];
  const extrasState = { key: '', updated: null, att: null, due: null, domDirty: false, retryAt: 0 };
  function resetExtrasState() {
    extrasState.key = '';
    extrasState.updated = null;
    extrasState.att = null;
    extrasState.due = null;
    extrasState.domDirty = false;
    extrasState.retryAt = 0;
  }
  function formatDueBr(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
  }
  function dueFieldLabel() {
    const el = gid('due-date');
    return (el && el.getAttribute('data-name')) || 'Prazo';
  }
  // Quem fez a ultima mudanca de prazo (para nao avisar voce sobre o que voce mesmo fez)
  async function lastDueChangeAuthor(key) {
    try {
      const res = await fetch(`${jiraBaseUrl()}/rest/api/2/issue/${encodeURIComponent(key)}?fields=duedate&expand=changelog&_=${Date.now()}`, {
        credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      const data = await res.json();
      const hist = (data && data.changelog && data.changelog.histories) || [];
      for (let i = hist.length - 1; i >= 0; i -= 1) {
        const h = hist[i];
        if ((h.items || []).some((it) => it.fieldId === 'duedate' || String(it.field || '').toLowerCase() === 'duedate')) {
          return {
            name: ((h.author && (h.author.name || h.author.key)) || '').toLowerCase(),
            display: (h.author && h.author.displayName) || '',
            historyId: String(h.id || h.created || ''),
          };
        }
      }
    } catch (e) { /* sem autoria: avisa mesmo assim */ }
    return null;
  }
  function scrollToModule(id) {
    try { window.focus(); } catch (e) { /* ok */ }
    const el = gid(id);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  function announceExtra(message, claimId, onclick) {
    markUnreadStatus();
    const k = state.issueKey;
    notifGate(k).then((g) => {
      if (g && g.ok) announceExtraNow(message, claimId, onclick);
      else notifSkip(k, g && g.why);
    }).catch((e) => { notifLog(e); });
  }
  function announceExtraNow(message, claimId, onclick) {
    try {
      ncAdd({ id: String(claimId), key: state.issueKey, title: issueTitleForNotif() || state.issueKey, kind: 'extra', text: String(message) });
    } catch (e) { ncLog(e); }
    showToast(message, 5000);
    if (!prefs.notifyEnabled) return;
    const focused = document.visibilityState === 'visible' && document.hasFocus();
    if (focused && !prefs.notifyWhenFocused) return;
    if (!claimNotification(claimId)) return;
    sendSystemNotification(issueTitleForNotif() || state.issueKey, message, onclick);
  }
  async function handleExtras(rest, getDoc) {
    const key = state.issueKey;
    if (extrasState.key !== key) {
      resetExtrasState();
      extrasState.key = key;
    }
    const ids = rest.att ? rest.att.map((a) => a.id) : null;
    if (extrasState.updated === null) {
      extrasState.updated = rest.updated;
      extrasState.att = ids ? new Set(ids) : null;
      extrasState.due = rest.due;
      try { renderWaiting(); } catch (e) { console.warn('[Jira layout] tag de espera:', e); }
      return;
    }
    const added = rest.att && extrasState.att ? rest.att.filter((a) => !extrasState.att.has(a.id)) : [];
    const removed = ids && extrasState.att ? [...extrasState.att].filter((id) => !ids.includes(id)) : [];
    const dueChanged = rest.due !== extrasState.due;
    const changed = !!(added.length || removed.length || dueChanged || rest.updated !== extrasState.updated);
    const retry = extrasState.domDirty && Date.now() >= extrasState.retryAt;
    if (!changed && !retry) return;
    const prevDue = extrasState.due;
    extrasState.updated = rest.updated;
    try { renderWaiting(); } catch (e) { console.warn('[Jira layout] tag de espera:', e); }
    if (ids) extrasState.att = new Set(ids);
    extrasState.due = rest.due;
    // 1) tela: troca so Anexos e Datas, e so se de fato mudaram. Com o visualizador de anexos aberto, deixa
    // a troca para depois (tenta de novo a cada poucos segundos ate ele ser fechado).
    const viewer = gid('uhub-beta-viewer');
    if (false && viewer && !viewer.hidden) {
      extrasState.domDirty = true;
    } else {
      try {
        const doc = await getDoc();
        const mods = FULL_REFRESH_MODULES.filter(([id]) => LIVE_MODULE_IDS.includes(id));
        const report = applyModuleList(doc, mods, { replaced: [], skipped: [] });
        extrasState.domDirty = report.skipped.length > 0;
        bvLiveSync();
      } catch (err) {
        if (err && err.kind === 'session') throw err;
        extrasState.domDirty = true;
        console.warn('[Jira layout] atualização de anexos/datas:', err);
      }
    }
    if (extrasState.domDirty) extrasState.retryAt = Date.now() + 5000;
    // 2) avisos (so quando algo realmente mudou, nunca numa simples nova tentativa da tela)
    if (!changed) return;
    const me = currentUser();
    const fromOthers = added.filter((a) => !(me && a.by === me));
    if (fromOthers.length) {
      const who = [...new Set(fromOthers.map((a) => a.byDisplay).filter(Boolean))];
      const byTxt = who.length ? ` · ${who.slice(0, 3).join(', ')}${who.length > 3 ? '…' : ''}` : '';
      const nm = fromOthers[0].name.length > 80 ? `${fromOthers[0].name.slice(0, 79)}…` : fromOthers[0].name;
      const msg = fromOthers.length === 1 ? `📎 Novo anexo: ${nm}${byTxt}` : `📎 ${fromOthers.length} novos anexos${byTxt}`;
      announceExtra(msg, `att:${key}:${fromOthers.map((a) => a.id).join(',')}`, () => scrollToModule('attachmentmodule'));
    }
    if (dueChanged) {
      const author = await lastDueChangeAuthor(key);
      if (!(author && me && author.name === me)) {
        const label = dueFieldLabel();
        const fmt = (v) => formatDueBr(v) || 'sem data';
        const who = author && author.display ? ` · ${author.display}` : '';
        const msg = rest.due
          ? `📅 ${label}: ${fmt(prevDue)} → ${fmt(rest.due)}${who}`
          : `📅 ${label} removido (era ${fmt(prevDue)})${who}`;
        announceExtra(msg, `due:${key}:${rest.due}:${(author && author.historyId) || ''}`, () => scrollToModule('datesmodule'));
      }
    }
  }
  // ---------- fim: anexos e datas ----------
  // Retorna true se o status mudou (tela atualizada ou pendente)
  async function checkIssueStatus({ firstRun, commentFromOthers, pageDoc = null }) {
    const key = state.issueKey;
    statusState.cycle += 1;
    let docMemo = pageDoc;
    const getDoc = async () => {
      if (!docMemo) docMemo = await fetchIssuePageDoc();
      return docMemo;
    };
    if (statusState.pendingDoc) {
      flushPendingStatus();
      if (statusState.pendingDoc) return false;
    }
    let rest = null;
    if (statusState.restOk) {
      try {
        rest = await fetchStatusRest(key);
      } catch (err) {
        if (err.kind === 'session') throw err;
        if (err.kind === 'rest-unavailable') statusState.restOk = false;
        else throw err;
      }
    }
    if (rest) {
      try {
        await handleExtras(rest, getDoc);
      } catch (err) {
        if (err && err.kind === 'session') throw err;
        console.warn('[Jira layout] anexos/datas:', err);
      }
    }
    if (rest) {
      if (firstRun || statusState.id === null) {
        statusState.id = rest.id;
        return false;
      }
      if (rest.id === statusState.id) return false;
    } else if (firstRun || statusState.cycle % 4 !== 0) {
      return false;
    }
    const doc = await getDoc();
    const newText = displayedStatusText(doc);
    if (rest) statusState.id = rest.id;
    if (!newText || newText === displayedStatusText()) return false;
    const author = await lastStatusChangeAuthor(key);
    const me = currentUser();
    const byMe = !!(author && me && author.name === me);
    const note = (!commentFromOthers && !byMe)
      ? { id: rest ? rest.id : '', name: (rest && rest.name) || newText, by: author ? author.display : '', stamp: (author && author.historyId) || String(Math.floor(Date.now() / 600000)) }
      : null;
    if (userIsBusyInToolbar()) {
      statusState.pendingDoc = doc;
      statusState.pendingNotify = note;
      statusState.pendingNudge = !byMe;
      return true;
    }
    applyStatusDoc(doc);
    if (note) notifyStatusChange(note);
    if (!byMe) nudgeStatus();
    return true;
  }
  // Lembrete sutil para mudar o status: depois que VOCE comenta, ou quando outra pessoa muda o status, o
  // botao de status pulsa de leve por ~10 s (para na hora se voce clicar nele). Sobrevive ao Jira redesenhar a toolbar.
  let statusNudgeUntil = 0;
  function nudgeStatus() {
    statusNudgeUntil = Date.now() + 10000;
    syncStatusNudge();
    clearTimeout(nudgeStatus.t);
    nudgeStatus.t = setTimeout(syncStatusNudge, 10050);
  }
  function syncStatusNudge() {
    const on = state.applied && Date.now() < statusNudgeUntil;
    qa('#opsbar-opsbar-transitions').forEach((li) => { if (li.classList.contains('uhub-status-nudge') !== on) li.classList.toggle('uhub-status-nudge', on); });
  }
  document.addEventListener('pointerdown', (ev) => {
    if (statusNudgeUntil && ev.target.closest && ev.target.closest('#opsbar-opsbar-transitions')) { statusNudgeUntil = 0; syncStatusNudge(); }
  }, true);
  // Cor do Prioritize: marca o botao de status e a etiqueta do menu quando o texto e "Prioritize" (as demais cores vem
  // da categoria do Jira, so por CSS). Idempotente: so escreve quando muda; com o layout desligado remove tudo.
  function statusColorLog(e) { try { diag({ kind: 'status-color', err: String((e && e.message) || e) }); } catch {} }
  function syncStatusColor() {
    try {
      const on = !!state.applied;
      const isPrio = (el) => !!el && String(cleanText(el.textContent) || '').trim().toLowerCase() === 'prioritize';
      const mark = (el, want) => { if (el.classList.contains('uhub-st-prio') !== want) el.classList.toggle('uhub-st-prio', want); };
      Array.from(qa('#opsbar-transitions_more')).forEach((b) => {
        try { mark(b, on && isPrio(b.querySelector('.dropdown-text') || b)); } catch (e) { statusColorLog(e); }
      });
      Array.from(qa('#opsbar-transitions_more_drop .jira-issue-status-lozenge')).forEach((l) => {
        try { mark(l, on && isPrio(l)); } catch (e) { statusColorLog(e); }
      });
    } catch (e) { statusColorLog(e); }
  }
  // Prioritize automatico: quando VOCE muda o status para "Prioritize" (botao #opsbar-transitions_more), a
  // Prioridade vai para "Highest" e o "Ficar pronto" para o dia de hoje (REST, igual ao botao de trocar).
  // Detecta pela troca do texto do botao de status com a pagina aberta; mudanca feita por outra pessoa nao conta.
  const prioritizeState = { key: '', text: '', busy: false, timer: 0 };
  function prioritizeLog(e) {
    try { diag({ kind: 'prioritize', err: String((e && e.message) || e) }); } catch {}
  }
  function prioritizeStatusText() {
    const el = q1('#opsbar-transitions_more .dropdown-text') || gid('opsbar-transitions_more');
    return el ? String(cleanText(el.textContent) || '').toLowerCase() : '';
  }
  function prioritizeToday() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  async function prioritizeRun(key) {
    const st = prioritizeState;
    if (st.busy) return;
    st.busy = true;
    try {
      const base = `${jiraBaseUrl()}/rest/api/2/issue/${encodeURIComponent(key)}`;
      const get = async (url) => {
        const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      };
      const data = await get(`${base}?fields=status,priority,duedate&expand=editmeta&_=${Date.now()}`);
      const f = (data && data.fields) || {};
      if (String((f.status && f.status.name) || '').trim().toLowerCase() !== 'prioritize') return;
      let meta = data && data.editmeta && data.editmeta.fields;
      if (!meta) {
        try { const d2 = await get(`${base}/editmeta?_=${Date.now()}`); meta = d2 && d2.fields; } catch (e) { prioritizeLog(e); }
      }
      const known = !!meta;
      meta = meta || {};
      const canPrio = known ? !!meta.priority : true;
      const canDue = known ? !!meta.duedate : true;
      const allowed = meta.priority && Array.isArray(meta.priority.allowedValues) ? meta.priority.allowedValues : null;
      const hit = allowed ? allowed.find((p) => p && String(p.name || '').trim().toLowerCase() === 'highest') : null;
      const prio = hit ? (hit.id !== undefined ? { id: String(hit.id) } : { name: String(hit.name) }) : (allowed ? null : { name: 'Highest' });
      const today = prioritizeToday();
      const fields = {};
      if (canPrio && prio && String((f.priority && f.priority.name) || '').trim().toLowerCase() !== 'highest') fields.priority = prio;
      if (canDue && String(f.duedate || '').slice(0, 10) !== today) fields.duedate = today;
      const warns = [];
      if (!canPrio) warns.push('Prioridade não editável');
      else if (!prio) warns.push('prioridade Highest não encontrada');
      if (!canDue) warns.push('data não editável');
      if (!Object.keys(fields).length) {
        if (warns.length) showToast(`Prioritize: ${warns.join(' · ')}`, 4000);
        return;
      }
      const res = await fetch(base, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Atlassian-Token': 'no-check', Accept: 'application/json' },
        body: JSON.stringify({ fields }),
      });
      if (!res.ok && res.status !== 204) {
        let det = '';
        try {
          const j = await res.json();
          det = (j && j.errors && Object.values(j.errors).join('; ')) || (j && j.errorMessages && j.errorMessages.join('; ')) || '';
        } catch {}
        showToast(det ? `Prioritize: não foi possível ajustar (${det})` : `Prioritize: não foi possível ajustar (HTTP ${res.status})`, 4500);
        return;
      }
      try { await refreshComments(); } catch (e) { prioritizeLog(e); }
      try { syncReviewMeta(); } catch (e) { prioritizeLog(e); }
      showToast(warns.length ? `Prioritize aplicado (${warns.join(' · ')})` : '⚡ Prioritize: prioridade Highest e data de hoje aplicadas', 3500);
    } catch (e) {
      prioritizeLog(e);
      showToast('Prioritize: falha ao ajustar prioridade e data', 3500);
    } finally {
      st.busy = false;
    }
  }
  async function prioritizeStart(key) {
    try {
      const author = await lastStatusChangeAuthor(key);
      const me = currentUser();
      if (author && me && author.name !== me) return;
      await prioritizeRun(key);
    } catch (e) { prioritizeLog(e); }
  }
  function prioritizeCheck() {
    try {
      const key = state.issueKey || getIssueKey();
      const text = prioritizeStatusText();
      if (!key || !text) return;
      const st = prioritizeState;
      if (st.key !== key) { st.key = key; st.text = text; return; }
      if (text === st.text) return;
      const prev = st.text;
      st.text = text;
      if (text !== 'prioritize' || prev === 'prioritize' || !state.applied) return;
      prioritizeStart(key);
    } catch (e) { prioritizeLog(e); }
  }
  try {
    const prioritizeMo = new MutationObserver(() => {
      if (prioritizeState.timer) return;
      prioritizeState.timer = setTimeout(() => { prioritizeState.timer = 0; prioritizeCheck(); }, 300);
    });
    prioritizeMo.observe(document, { childList: true, subtree: true, characterData: true });
  } catch (e) { prioritizeLog(e); }
  function handleCheckError(err) {
    const kind = err && err.kind;
    if (kind === 'session') {
      auto.stopped = true;
      stopAutoRefreshTimer();
      setStatus('Pausado: sua sessão do Jira expirou. Recarregue a página para retomar.');
      showToast('Sessão do Jira expirou — recarregue a página', 8000);
      return;
    }
    auto.failures += 1;
    const wait = Math.min(MAX_BACKOFF_SEC, currentIntervalSec() * Math.pow(2, auto.failures));
    const reason = kind === 'network' ? 'sem conexão' : 'falha ao consultar o Jira';
    setStatus(`${reason[0].toUpperCase() + reason.slice(1)} · nova tentativa em ${wait}s`);
    console.warn('[Jira layout] atualização de comentários:', err);
  }
  function nextDelaySec() {
    const base = currentIntervalSec();
    if (!auto.failures) return base;
    return Math.min(MAX_BACKOFF_SEC, base * Math.pow(2, auto.failures));
  }
  // Comentarios adiantados: o Jira so desenha o texto depois de baixar os arquivos pesados. Aqui o texto e buscado
  // logo no inicio e mostrado na hora. Se o Jira desenhar a lista dele depois, as copias repetidas saem no mesmo quadro.
  function earlyPreview(doc, sa) {
    try {
      const ph = gid('activity-panel-placeholder');
      const frag = doc.querySelector('#issue_actions_container');
      if (!ph || !frag || !sa || !sa.contains(ph)) return false;
      const modContent = () => { const am = gid('activitymodule'); return am ? am.querySelector('.mod-content') : null; };
      const offsetOf = (el) => {
        const m = modContent();
        return (el && m) ? el.getBoundingClientRect().top - m.getBoundingClientRect().top : NaN;
      };
      let pad = 0;
      try { pad = Number(GM_getValue('uhub-tabs-h', 0)) || 0; } catch (e) { pad = 0; }
      if (pad < 0 || pad > 200) pad = 0;
      const box = mk('div');
      box.setAttribute('data-uhub-preview', '1');
      box.style.cssText = 'pointer-events:none;user-select:none;padding-top:' + pad + 'px';
      const copy = document.importNode(frag, true);
      [copy].concat(Array.from(copy.querySelectorAll('[id]'))).forEach((el) => el.removeAttribute('id'));
      Array.from(copy.querySelectorAll('script, jira-comment-pins, jira-comment-reactions, jira-comment-pins-discovery')).forEach((el) => el.remove());
      box.appendChild(copy);
      ph.appendChild(box);
      let prevOff = NaN;
      let first = true;
      let raf = 0;
      let mo = null;
      const stop = () => { try { if (mo) mo.disconnect(); } catch (e) { chatResizeLog(e); } mo = null; };
      const tick = () => {
        raf = 0;
        try {
          if (box.isConnected) {
            if (first) {
              first = false;
              const o = offsetOf(box.querySelector('.activity-comment'));
              if (!Number.isNaN(o)) prevOff = o;
            }
            const real = Array.from(sa.querySelectorAll('.activity-comment')).some((el) => !el.closest('[data-uhub-preview]'));
            if (!real) return;
            box.remove();
          }
          stop();
          const ro = offsetOf(sa.querySelector('.activity-comment'));
          if (!Number.isNaN(ro) && !Number.isNaN(prevOff) && sa.scrollTop < 2) {
            const delta = ro - prevOff;
            const np = Math.round(pad + delta);
            if (Math.abs(delta) >= 2 && np >= 0 && np <= 200) GM_setValue('uhub-tabs-h', np);
          }
        } catch (e) { chatResizeLog(e); }
      };
      mo = new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(tick); });
      mo.observe(sa, { childList: true, subtree: true });
      setTimeout(stop, 120000);
      raf = requestAnimationFrame(tick);
      return true;
    } catch (e) { chatResizeLog(e); return false; }
  }
  let earlyDone = false;
  async function earlyComments() {
    if (earlyDone) return;
    earlyDone = true;
    try {
      const sa0 = scrollAreaEl();
      const why = (m) => console.info('[Jira Uhub] adiantar comentários: ' + m + ' | ' + Math.round(performance.now()) + ' ms');
      const key = activeTabKey();
      if (!tabShowsComments(key) || !state.applied || !state.issueKey) { why('aba não mostra comentários ou layout não pronto'); return; }
      if (domCommentIds(sa0).size) { why('comentários já estavam na tela'); return; }
      const doc = await fetchPanelDoc(key);
      why('painel recebido');
      const sa = scrollAreaEl();
      if (!state.applied || !sa || domCommentIds(sa).size || userIsBusyInPanel()) { why('a tela mudou enquanto buscava'); return; }
      if (!domCommentIds(doc).size) { why('painel recebido sem comentários'); return; }
      if (!earlyPreview(doc, sa)) {
        why('não achou onde colocar');
        try {
          const am = gid('activitymodule');
          const frag = doc.querySelector('#activitymodule') || doc.querySelector('#issue_actions_container') || doc.querySelector('#comment-tabpanel-tabpanel') || doc.querySelector('.issuePanelWrapper');
          console.info('[Jira Uhub] diagnóstico painel | no painel recebido: ' + REFRESH_TARGET_SELECTORS.map((s) => s + '=' + (doc.querySelector(s) ? 'sim' : 'não')).join(', '));
          console.info('[Jira Uhub] diagnóstico painel | na tela agora: ' + REFRESH_TARGET_SELECTORS.map((s) => s + '=' + (q1(s) ? 'sim' : 'não')).join(', '));
          console.info('[Jira Uhub] diagnóstico painel | #activitymodule agora: ' + (am ? am.outerHTML.replace(/\s+/g, ' ').slice(0, 900) : 'não existe'));
          console.info('[Jira Uhub] diagnóstico painel | recebido começa com: ' + (frag ? frag.outerHTML.replace(/\s+/g, ' ').slice(0, 900) : '?'));
        } catch (e) { chatResizeLog(e); }
        return;
      }
      console.info('[Jira Uhub] comentários adiantados (prévia) em ' + Math.round(performance.now()) + ' ms');
      const dedupe = () => {
        try {
          const seen = new Set();
          Array.from(sa.querySelectorAll('.activity-comment[id^="comment-"]')).forEach((el) => {
            if (seen.has(el.id)) el.remove(); else seen.add(el.id);
          });
        } catch (e) { chatResizeLog(e); }
      };
      let raf = 0;
      const mo = new MutationObserver(() => {
        if (raf) return;
        raf = requestAnimationFrame(() => { raf = 0; dedupe(); });
      });
      mo.observe(sa, { childList: true, subtree: true });
      setTimeout(() => { try { mo.disconnect(); } catch (e) { chatResizeLog(e); } }, 30000);
    } catch (e) { chatResizeLog(e); console.info('[Jira Uhub] adiantar comentários: erro ' + String((e && e.message) || e)); }
  }
  function scheduleAutoRefresh(delaySec) {
    stopAutoRefreshTimer();
    if (!prefs.autoRefresh || auto.stopped || !state.applied) return;
    try {
      if (document.readyState !== 'complete' && performance.now() < 8000) {
        auto.timer = setTimeout(() => scheduleAutoRefresh(delaySec), 400);
        return;
      }
    } catch (e) { chatResizeLog(e); }
    auto.timer = setTimeout(runAutoCycle, Math.max(0.15, delaySec) * 1000);
  }
  async function runAutoCycle() {
    auto.timer = null;
    if (!prefs.autoRefresh || auto.stopped || !state.applied) return;
    try {
      if (!hubFeeds()) await checkForChanges();
    } catch (err) {
      handleCheckError(err);
    }
    scheduleAutoRefresh(nextDelaySec());
  }
  function stopAutoRefreshTimer() {
    if (auto.timer) {
      clearTimeout(auto.timer);
      auto.timer = null;
    }
  }
  function onVisibilityForAutoRefresh() {
    if (!prefs.autoRefresh || auto.stopped || !state.applied) return;
    refreshAutoStatusText();
    if (auto.running) return;
    if (isTabVisible()) {
      const elapsedSec = (Date.now() - auto.lastCheckAt) / 1000;
      const wait = elapsedSec >= ACTIVE_TAB_SEC ? 0.15 : Math.max(0.15, ACTIVE_TAB_SEC - elapsedSec);
      scheduleAutoRefresh(wait);
    } else {
      scheduleAutoRefresh(nextDelaySec());
    }
  }
  function onOnlineForAutoRefresh() {
    if (!prefs.autoRefresh || auto.stopped || !state.applied) return;
    auto.failures = 0;
    scheduleAutoRefresh(0.2);
  }
  // ---------- Verificacao compartilhada entre abas ----------
  // Varias abas de issues abertas nao precisam perguntar ao Jira cada uma por si. Uma aba "central" (a que
  // esta a vista; se nenhuma estiver, a de menor id) pergunta por TODAS as issues abertas numa unica consulta
  // (/rest/api/2/search: so data de atualizacao e status) e avisa as outras pelo BroadcastChannel. Cada aba,
  // ao ver que a SUA issue mudou, roda na hora a verificacao completa (comentarios, status, anexos, datas).
  // Aba a vista: continua com o proprio ciclo completo de sempre (1s). Aba escondida: alem de reagir na hora ao
  // aviso da central, ainda faz a verificacao completa a cada 30s (ou 2x o intervalo de 2o plano, o que for
  // maior) como rede de seguranca. Se a central falhar ou sumir, as abas voltam sozinhas ao modo antigo.
  const HUB_BEAT_MS = 2000;
  const HUB_PEER_TTL_MS = 6500;
  const HUB_SAFETY_HIDDEN_SEC = 30;
  const HUB_MAX_KEYS = 50;
  const HUB_KEY_RE = /^[A-Z][A-Z0-9_]*-\d+$/i;
  const hub = {
    started: false, ch: null, beatTimer: null, pollTimer: null, polling: false,
    peers: new Map(), token: null, lastData: 0, lastFull: 0, lastStatusAt: 0,
    checking: false, rerun: false, sentBye: false, fails: 0, blockedUntil: 0,
  };
  function hubWanted() {
    return !!(prefs.sharedPolling && prefs.autoRefresh && state.applied && !auto.stopped && state.issueKey
      && typeof BroadcastChannel === 'function');
  }
  function hubSend(m) {
    try { if (hub.ch) hub.ch.postMessage(m); } catch (e) { /* canal fechado */ }
  }
  function hubPeersFresh() {
    const now = Date.now();
    const list = [];
    hub.peers.forEach((p, id) => {
      if (now - p.at > HUB_PEER_TTL_MS) hub.peers.delete(id);
      else list.push({ id, key: p.key, vis: p.vis });
    });
    list.push({ id: tabId, key: state.issueKey, vis: isTabVisible() });
    return list;
  }
  // Mesma regra em todas as abas, entao todas chegam a mesma central: a de menor id entre as que estao a vista;
  // se nenhuma estiver a vista, a de menor id entre todas.
  function hubLeaderId(list) {
    const vis = list.filter((p) => p.vis);
    return (vis.length ? vis : list).map((p) => p.id).sort()[0];
  }
  function hubLabel() {
    if (!hub.started || !hubWanted()) return '';
    const peers = hubPeersFresh();
    if (peers.length < 2) return '';
    if (hubLeaderId(peers) === tabId) return ' · esta aba verifica para todas';
    return hub.lastData && Date.now() - hub.lastData < 15000 ? ' · verificação feita por outra aba' : '';
  }
  function hubBeat() {
    if (!hub.started) return;
    if (!hubWanted()) {
      if (!hub.sentBye) { hubSend({ t: 'bye', id: tabId }); hub.sentBye = true; }
      hub.lastData = 0;
      hub.token = null;
      return;
    }
    hub.sentBye = false;
    hubSend({ t: 'hb', id: tabId, key: state.issueKey, vis: isTabVisible() });
    hubLoopKick();
  }
  function hubOnMessage(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hb' && m.id) {
      hub.peers.set(m.id, { key: m.key, vis: !!m.vis, at: Date.now() });
      hubLoopKick();
    } else if (m.t === 'bye' && m.id) {
      hub.peers.delete(m.id);
      hubLoopKick();
    } else if (m.t === 'hello' && m.id !== tabId) {
      if (hubWanted()) hubSend({ t: 'hb', id: tabId, key: state.issueKey, vis: isTabVisible() });
    } else if (m.t === 'data') {
      hubOnData(m);
    }
  }
  // Chegou o "resumo" da central: se a data de atualizacao ou o status da MINHA issue mudou, verifica tudo agora
  function hubOnData(m) {
    if (!hub.started || !hubWanted() || !m || !m.items) return;
    const it = m.items[String(state.issueKey || '').toUpperCase()];
    if (!it) return;
    const now = Date.now();
    hub.lastData = now;
    if (!auto.lastCheckAt || m.at > auto.lastCheckAt) auto.lastCheckAt = Math.min(m.at || now, now);
    const token = `${it.u}|${it.s}`;
    if (hub.token === null) hub.token = token;
    else if (token !== hub.token) { hub.token = token; hubTriggerCheck(); }
    if (now - hub.lastStatusAt > 5000) { hub.lastStatusAt = now; try { refreshAutoStatusText(); } catch (e) { /* ok */ } }
  }
  async function hubTriggerCheck() {
    if (hub.checking) { hub.rerun = true; return; }
    hub.checking = true;
    try {
      for (let n = 0; n < 20; n += 1) {
        hub.rerun = false;
        let r;
        try { r = await checkForChanges(); } catch (err) { handleCheckError(err); break; }
        if (r === 'busy') { hub.rerun = true; await sleep(200); }
        if (!hub.rerun) break;
      }
    } finally { hub.checking = false; }
  }
  // true = a central esta me mantendo em dia; o ciclo proprio desta aba pode pular a consulta ao Jira
  function hubFeeds() {
    if (!hub.started || !hubWanted()) return false;
    if (isTabVisible()) return false;
    if (hub.checking) return true;
    if (auto.failures || auto.pendingDomUpdate || statusState.pendingDoc) return false;
    const now = Date.now();
    const expectSec = hubPeersFresh().some((p) => p.vis) ? ACTIVE_TAB_SEC : prefs.autoRefreshSec;
    if (!hub.lastData || now - hub.lastData > Math.max(5, expectSec * 3) * 1000) return false;
    const safetySec = Math.max(HUB_SAFETY_HIDDEN_SEC, prefs.autoRefreshSec * 2);
    return now - hub.lastFull < safetySec * 1000;
  }
  async function hubFetchOne(key) {
    const res = await fetch(`${jiraBaseUrl()}/rest/api/2/issue/${encodeURIComponent(key)}?fields=updated,status&_=${Date.now()}`, {
      credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
    });
    if (res.status === 401) throw new RefreshError('session', 'HTTP 401');
    if (!res.ok) throw new RefreshError('http', 'HTTP ' + res.status);
    const d = await res.json();
    const f = (d && d.fields) || {};
    return { key: String((d && d.key) || key).toUpperCase(), u: String(f.updated || ''), s: String((f.status && f.status.id) || '') };
  }
  async function hubFetch(keys) {
    const jql = `key in (${keys.join(',')})`;
    const res = await fetch(`${jiraBaseUrl()}/rest/api/2/search?jql=${encodeURIComponent(jql)}&fields=updated,status&maxResults=${HUB_MAX_KEYS}&validateQuery=false&_=${Date.now()}`, {
      credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
    });
    if (res.status === 401) throw new RefreshError('session', 'HTTP 401');
    if (res.status === 400) {
      // alguma chave invalida/inexistente derrubou a consulta conjunta: pergunta uma a uma so desta vez
      const out = {};
      const all = await Promise.allSettled(keys.map(hubFetchOne));
      all.forEach((r) => { if (r.status === 'fulfilled') out[r.value.key] = { u: r.value.u, s: r.value.s }; });
      if (!Object.keys(out).length) throw new RefreshError('http', 'HTTP 400');
      return out;
    }
    if (!res.ok) throw new RefreshError(res.status === 403 || res.status === 404 ? 'rest-unavailable' : 'http', 'HTTP ' + res.status);
    if (!(res.headers.get('content-type') || '').includes('json')) throw new RefreshError('rest-unavailable', 'resposta nao-JSON');
    const data = await res.json();
    if (!data || !Array.isArray(data.issues)) throw new RefreshError('rest-unavailable', 'formato inesperado');
    const items = {};
    data.issues.forEach((i) => {
      const f = i.fields || {};
      items[String(i.key).toUpperCase()] = { u: String(f.updated || ''), s: String((f.status && f.status.id) || '') };
    });
    return items;
  }
  function hubLoopKick() {
    if (!hub.started || hub.pollTimer || hub.polling || !hubWanted()) return;
    hub.pollTimer = setTimeout(hubLeaderTick, 0);
  }
  async function hubLeaderTick() {
    hub.pollTimer = null;
    if (!hub.started || !hubWanted()) return;
    const peers = hubPeersFresh();
    if (hubLeaderId(peers) !== tabId || Date.now() < hub.blockedUntil) {
      hub.pollTimer = setTimeout(hubLeaderTick, 1000);
      return;
    }
    let delay = peers.some((p) => p.vis) ? ACTIVE_TAB_SEC : prefs.autoRefreshSec;
    hub.polling = true;
    try {
      const keys = [...new Set(peers.map((p) => p.key).filter((k) => HUB_KEY_RE.test(k || '')).map((k) => k.toUpperCase()))].slice(0, HUB_MAX_KEYS);
      if (keys.length) {
        if (navigator.onLine === false) throw new RefreshError('network', 'sem conexão');
        const items = await hubFetch(keys);
        hub.fails = 0;
        const msg = { t: 'data', from: tabId, at: Date.now(), items };
        hubSend(msg);
        hubOnData(msg);
      }
    } catch (err) {
      hub.fails += 1;
      if (err && err.kind === 'rest-unavailable') hub.blockedUntil = Date.now() + 10 * 60000;
      delay = Math.min(MAX_BACKOFF_SEC, delay * Math.pow(2, Math.min(hub.fails, 6)));
      try { diag({ kind: 'hub-poll', error: String((err && err.message) || err).slice(0, 200) }); } catch (e) { /* ok */ }
    } finally { hub.polling = false; }
    if (hub.started && hubWanted()) hub.pollTimer = setTimeout(hubLeaderTick, Math.max(0.5, delay) * 1000);
  }
  function hubStart() {
    if (hub.started || typeof BroadcastChannel !== 'function') return;
    try {
      hub.ch = new BroadcastChannel('uhub-shared-poll-v1');
      hub.ch.onmessage = (ev) => hubOnMessage(ev.data);
    } catch (e) { hub.ch = null; return; }
    hub.started = true;
    hub.peers.clear();
    hub.token = null;
    hub.lastData = 0;
    hub.lastFull = 0;
    hub.fails = 0;
    hub.blockedUntil = 0;
    hub.sentBye = false;
    document.addEventListener('visibilitychange', hubBeat);
    // Aba nova: se apresenta e espera um instante a resposta das outras antes de decidir se e a central
    // (assim nao faz uma consulta a toa so porque ainda nao conhecia as demais abas).
    hub.pollTimer = setTimeout(hubLeaderTick, 400);
    hubBeat();
    hubSend({ t: 'hello', id: tabId });
    hub.beatTimer = setInterval(hubBeat, HUB_BEAT_MS);
  }
  function hubStop() {
    if (!hub.started) return;
    hub.started = false;
    hubSend({ t: 'bye', id: tabId });
    clearInterval(hub.beatTimer);
    clearTimeout(hub.pollTimer);
    hub.beatTimer = null;
    hub.pollTimer = null;
    document.removeEventListener('visibilitychange', hubBeat);
    try { if (hub.ch) hub.ch.close(); } catch (e) { /* ok */ }
    hub.ch = null;
    hub.peers.clear();
    hub.token = null;
    hub.lastData = 0;
  }
  // ---------- fim: verificacao compartilhada entre abas ----------
  function startAutoRefresh() {
    auto.stopped = false;
    auto.failures = 0;
    auto.seenIds = null;
    auto.lastSignature = null;
    auto.pendingDomUpdate = false;
    auto.restAvailable = true;
    resetStatusState();
    startUnread();
    document.addEventListener('visibilitychange', onVisibilityForAutoRefresh);
    window.addEventListener('online', onOnlineForAutoRefresh);
    hubStart();
    setStatus(autoStatusSummary());
    if (prefs.autoRefresh) scheduleAutoRefresh(isTabVisible() ? 1 : 2);
  }
  function stopAutoRefresh() {
    hubStop();
    stopAutoRefreshTimer();
    stopUnread();
    document.removeEventListener('visibilitychange', onVisibilityForAutoRefresh);
    window.removeEventListener('online', onOnlineForAutoRefresh);
  }
  // ---------- refresh manual (botao) ----------
  async function refreshComments() {
    if (state.refreshing || auto.running) return;
    const btn = gid('uhub-refresh-btn');
    const body = scrollAreaEl();
    state.refreshing = true;
    if (btn) btn.classList.add('uhub-spinning');
    if (body) body.classList.add('uhub-loading');
    try {
      auto.stopped = false;
      if (!state.issueKey) state.issueKey = getIssueKey();
      const pageDoc = await fetchIssuePageDoc({ fresh: true });
      const result = await checkForChanges({ manual: true, pageDoc });
      const report = applyFullIssueDoc(pageDoc);
      if (result === 'updated' || result === 'unchanged') {
        const toast = gid('uhub-refresh-toast');
        if (!toast || !toast.classList.contains('uhub-show')) {
          showToast(report.skipped.length
            ? `Atualizado · exceto ${report.skipped.join(', ')} (em edição)`
            : 'Tudo atualizado', report.skipped.length ? 4000 : 1600);
        }
      }
      if (prefs.autoRefresh) scheduleAutoRefresh(nextDelaySec());
    } catch (err) {
      handleCheckError(err);
      if (err.kind !== 'session') showToast('Não foi possível atualizar agora', 3000);
    } finally {
      state.refreshing = false;
      if (btn) btn.classList.remove('uhub-spinning');
      if (body) body.classList.remove('uhub-loading');
    }
  }
  // ---------- secao no painel de ajustes ----------
  function buildCheckboxRow(key, label) {
    const row = mk('label');
    row.className = 'sp-check';
    const input = mk('input');
    input.type = 'checkbox';
    input.checked = !!prefs[key];
    input.dataset.key = key;
    const span = mk('span');
    span.textContent = label;
    row.appendChild(input);
    row.appendChild(span);
    row.appendChild(makeParamResetButton(key, AUTO_DEFAULTS[key] ? 'ativado' : 'desativado'));
    return { row, input };
  }
  function buildAutoRefreshSection() {
    const frag = document.createDocumentFragment();
    const newSec = (title) => {
      const s = mk('div');
      s.className = 'sp-section';
      s.innerHTML = `<div class="sp-section-title">${title}</div>`;
      frag.appendChild(s);
      return s;
    };
    let wrap = newSec('Atualização');
    const auto1 = buildCheckboxRow('autoRefresh', 'Atualizar automaticamente');
    auto1.input.addEventListener('change', () => {
      savePref('autoRefresh', auto1.input.checked);
      if (prefs.autoRefresh) {
        auto.stopped = false;
        auto.failures = 0;
        scheduleAutoRefresh(0.2);
      } else {
        stopAutoRefreshTimer();
        setStatus('Atualização automática desligada');
      }
      interval.input.disabled = !prefs.autoRefresh;
    });
    wrap.appendChild(auto1.row);

    const interval = mk('div');
    interval.className = 'sp-field';
    const lbl = mk('label');
    const lblText = mk('span');
    lblText.textContent = 'Intervalo (aba em segundo plano)';
    const val = mk('span');
    val.className = 'sp-val';
    val.textContent = `${prefs.autoRefreshSec}s`;
    lbl.appendChild(lblText);
    lbl.appendChild(val);
    lbl.appendChild(makeParamResetButton('autoRefreshSec', `${AUTO_DEFAULTS.autoRefreshSec}s`));
    interval.input = mk('input');
    interval.input.type = 'range';
    interval.input.dataset.key = 'autoRefreshSec';
    interval.input.min = AUTO_LIMITS.autoRefreshSec.min;
    interval.input.max = AUTO_LIMITS.autoRefreshSec.max;
    interval.input.step = 15;
    interval.input.value = prefs.autoRefreshSec;
    interval.input.disabled = !prefs.autoRefresh;
    interval.input.addEventListener('input', () => { val.textContent = `${interval.input.value}s`; });
    interval.input.addEventListener('change', () => {
      savePref('autoRefreshSec', Number(interval.input.value));
      val.textContent = `${prefs.autoRefreshSec}s`;
      if (prefs.autoRefresh && !auto.stopped) {
        refreshAutoStatusText();
        if (!isTabVisible()) scheduleAutoRefresh(nextDelaySec());
      }
    });
    const hint = mk('div');
    hint.className = 'sp-hint';
    hint.textContent = 'Com a aba aberta e ativa, a verificação ocorre a cada 1s. Este intervalo vale quando a aba estiver em segundo plano (padrão 15s).';
    interval.appendChild(lbl);
    interval.appendChild(interval.input);
    interval.appendChild(hint);
    wrap.appendChild(interval);
    wrap = newSec('Notificações');
    const n1 = buildCheckboxRow('notifyEnabled', 'Avisos do sistema (todas as issues)');
    n1.input.addEventListener('change', () => {
      savePref('notifyEnabled', n1.input.checked);
      n2.input.disabled = !prefs.notifyEnabled;
    });
    wrap.appendChild(n1.row);
    const n1Hint = mk('div');
    n1Hint.className = 'sp-hint';
    n1Hint.textContent = 'Desligado: sem avisos do sistema nem lembretes, em todas as issues. A central de notificações continua recebendo comentários, status, anexos e datas.';
    wrap.appendChild(n1Hint);
    const n2 = buildCheckboxRow('notifyWhenFocused', 'Avisar também com a aba em foco');
    n2.input.disabled = !prefs.notifyEnabled;
    n2.input.addEventListener('change', () => savePref('notifyWhenFocused', n2.input.checked));
    wrap.appendChild(n2.row);
    try {
      const nAuto = mk('div');
      nAuto.className = 'sp-field';
      const nLbl = mk('label');
      const nLblText = mk('span');
      nLblText.textContent = 'Fechar avisos sozinhos após';
      const nVal = mk('span');
      nVal.className = 'sp-val';
      nVal.textContent = `${prefs.notifyAutoSec}s`;
      nLbl.appendChild(nLblText);
      nLbl.appendChild(nVal);
      nAuto.input = mk('input');
      nAuto.input.type = 'range';
      nAuto.input.dataset.key = 'notifyAutoSec';
      nAuto.input.min = AUTO_LIMITS.notifyAutoSec.min;
      nAuto.input.max = AUTO_LIMITS.notifyAutoSec.max;
      nAuto.input.step = 5;
      nAuto.input.value = prefs.notifyAutoSec;
      nAuto.input.disabled = !prefs.notifyEnabled;
      nAuto.input.addEventListener('input', () => { nVal.textContent = `${nAuto.input.value}s`; });
      nAuto.input.addEventListener('change', () => {
        savePref('notifyAutoSec', Number(nAuto.input.value));
        nVal.textContent = `${prefs.notifyAutoSec}s`;
      });
      const nHint = mk('div');
      nHint.className = 'sp-hint';
      nHint.textContent = 'Avisos de status, anexo, prazo e lembrete somem depois desse tempo (padrão 30s). Avisos de comentário novo ficam até você dispensar.';
      nAuto.appendChild(nLbl);
      nAuto.appendChild(nAuto.input);
      nAuto.appendChild(nHint);
      wrap.appendChild(nAuto);
    } catch (e) { console.warn('[Jira layout] ajuste de notificações:', e); }
    frag.appendChild(buildNotifyStatusSection());
    wrap = newSec('Lembretes');
    const r1 = buildCheckboxRow('reminderEnabled', 'Lembrete de não lidos (repete até você ler)');
    r1.input.addEventListener('change', () => {
      savePref('reminderEnabled', r1.input.checked);
      rInterval.input.disabled = !prefs.reminderEnabled;
    });
    wrap.appendChild(r1.row);
    const rInterval = mk('div');
    rInterval.className = 'sp-field';
    const rLbl = mk('label');
    const rLblText = mk('span');
    rLblText.textContent = 'Repetir lembrete a cada';
    const rVal = mk('span');
    rVal.className = 'sp-val';
    rVal.textContent = `${prefs.reminderMin} min`;
    rLbl.appendChild(rLblText);
    rLbl.appendChild(rVal);
    rLbl.appendChild(makeParamResetButton('reminderMin', `${AUTO_DEFAULTS.reminderMin} min`));
    rInterval.input = mk('input');
    rInterval.input.type = 'range';
    rInterval.input.dataset.key = 'reminderMin';
    rInterval.input.min = AUTO_LIMITS.reminderMin.min;
    rInterval.input.max = AUTO_LIMITS.reminderMin.max;
    rInterval.input.step = 5;
    rInterval.input.value = prefs.reminderMin;
    rInterval.input.disabled = !prefs.reminderEnabled;
    rInterval.input.addEventListener('input', () => { rVal.textContent = `${rInterval.input.value} min`; });
    rInterval.input.addEventListener('change', () => {
      savePref('reminderMin', Number(rInterval.input.value));
      rVal.textContent = `${prefs.reminderMin} min`;
    });
    const rHint = mk('div');
    rHint.className = 'sp-hint';
    rHint.textContent = 'Um aviso-resumo das issues com comentário ou status não lido, só as não aprovadas em que você é responsável, solicitante ou seguidor. Precisa dos avisos do sistema ligados.';
    rInterval.appendChild(rLbl);
    rInterval.appendChild(rInterval.input);
    rInterval.appendChild(rHint);
    wrap.appendChild(rInterval);
    const d1 = buildCheckboxRow('dueReminder', 'Lembrete de prazo');
    d1.input.disabled = !prefs.notifyEnabled;
    d1.input.addEventListener('change', () => {
      savePref('dueReminder', d1.input.checked);
      dHour.input.disabled = !prefs.dueReminder || !prefs.notifyEnabled;
    });
    wrap.appendChild(d1.row);
    const dHour = mk('div');
    dHour.className = 'sp-field';
    const dLbl = mk('label');
    const dLblText = mk('span');
    dLblText.textContent = 'Avisar a partir de';
    const dVal = mk('span');
    dVal.className = 'sp-val';
    const fmtHour = (h) => `${String(h).padStart(2, '0')}:00`;
    dVal.textContent = fmtHour(prefs.dueHour);
    dLbl.appendChild(dLblText);
    dLbl.appendChild(dVal);
    dLbl.appendChild(makeParamResetButton('dueHour', fmtHour(AUTO_DEFAULTS.dueHour)));
    dHour.input = mk('input');
    dHour.input.type = 'range';
    dHour.input.dataset.key = 'dueHour';
    dHour.input.min = AUTO_LIMITS.dueHour.min;
    dHour.input.max = AUTO_LIMITS.dueHour.max;
    dHour.input.step = 1;
    dHour.input.value = prefs.dueHour;
    dHour.input.disabled = !prefs.dueReminder || !prefs.notifyEnabled;
    dHour.input.addEventListener('input', () => { dVal.textContent = fmtHour(dHour.input.value); });
    dHour.input.addEventListener('change', () => {
      savePref('dueHour', Number(dHour.input.value));
      dVal.textContent = fmtHour(prefs.dueHour);
    });
    const dHint = mk('div');
    dHint.className = 'sp-hint';
    dHint.textContent = 'Avisa na véspera, no dia e uma vez se vencer sem concluir. Vale para as issues Internal Review que você abriu e em que é responsável, solicitante ou seguidor. Para de avisar se o prazo mudar ou a issue for aprovada.';
    dHour.appendChild(dLbl);
    dHour.appendChild(dHour.input);
    dHour.appendChild(dHint);
    wrap.appendChild(dHour);
    return frag;
  }
  function buildNotifyStatusSection() {
    const wrap = mk('div');
    wrap.className = 'sp-section';
    wrap.innerHTML = '<div class="sp-section-title">Estado das notificações</div>';
    const box = mk('div');
    box.id = 'uhub-notify-status-box';
    wrap.appendChild(box);
    return wrap;
  }
  function syncPrefInputs() {
    const panel = gid('uhub-settings-panel');
    if (!panel) return;
    panel.querySelectorAll('.sp-check input[data-key]').forEach((input) => {
      input.checked = !!prefs[input.dataset.key];
    });
    const n2 = panel.querySelector('.sp-check input[data-key="notifyWhenFocused"]');
    if (n2) n2.disabled = !prefs.notifyEnabled;
    const nA = panel.querySelector('input[data-key="notifyAutoSec"]');
    if (nA) {
      nA.disabled = !prefs.notifyEnabled;
      nA.value = prefs.notifyAutoSec;
      const nV = nA.closest('.sp-field') && nA.closest('.sp-field').querySelector('.sp-val');
      if (nV) nV.textContent = `${prefs.notifyAutoSec}s`;
    }
    const range = panel.querySelector('input[data-key="autoRefreshSec"]');
    if (range) {
      range.disabled = !prefs.autoRefresh;
      range.value = prefs.autoRefreshSec;
      const v = range.closest('.sp-field') && range.closest('.sp-field').querySelector('.sp-val');
      if (v) v.textContent = `${prefs.autoRefreshSec}s`;
    }
    const rRange = panel.querySelector('input[data-key="reminderMin"]');
    if (rRange) {
      rRange.disabled = !prefs.reminderEnabled;
      rRange.value = prefs.reminderMin;
      const v = rRange.closest('.sp-field') && rRange.closest('.sp-field').querySelector('.sp-val');
      if (v) v.textContent = `${prefs.reminderMin} min`;
    }
    const dChk = panel.querySelector('.sp-check input[data-key="dueReminder"]');
    if (dChk) dChk.disabled = !prefs.notifyEnabled;
    const dRange = panel.querySelector('input[data-key="dueHour"]');
    if (dRange) {
      dRange.disabled = !prefs.dueReminder || !prefs.notifyEnabled;
      dRange.value = prefs.dueHour;
      const v = dRange.closest('.sp-field') && dRange.closest('.sp-field').querySelector('.sp-val');
      if (v) v.textContent = `${String(prefs.dueHour).padStart(2, '0')}:00`;
    }
    panel.querySelectorAll('.sp-choice').forEach(syncChoiceField);
    syncAllResetButtons();
  }
  // Estado das notificacoes (secao nos Ajustes): mostra se a verificacao automatica esta rodando e se as notificacoes estao ligadas e com entrega confirmada: verde = tudo ativo e confirmado pelo teste, amarelo = ativo mas ainda nao testado, vermelho = problema (sessao expirada, falha de conexao, bloqueio), cinza = notificacoes ou verificacao automatica desligadas. Nenhum site/script consegue ler se o Windows/macOS esta bloqueando as notificacoes do Chrome; por isso a "entrega" e confirmada pelo usuario no teste (e vale por 30 dias).
  const NOTIFY_CONFIRM_KEY = 'notifyConfirmedAt';
  const NOTIFY_CONFIRM_TTL = 30 * 24 * 3600 * 1000;
  // Botoes da toolbar: icone de 16px em contorno (mesmo padrao dos icones do Jira) + texto. Acompanhar = olho; Lembrete = despertador.
  const ICON_WATCH = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 8s2.3-4.5 6.5-4.5S14.5 8 14.5 8s-2.3 4.5-6.5 4.5S1.5 8 1.5 8Z"/><circle cx="8" cy="8" r="2.1"/></svg>';
  const ICON_REMIND = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8.8" r="5"/><path d="M8 6.3v2.7l1.7 1"/><path d="M2.4 3.3 4.6 1.8M13.6 3.3 11.4 1.8"/></svg>';
  const ICON_MUTE = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6.6a4 4 0 0 1 8 0v2.9l1.2 2H2.8L4 9.5Z"/><path d="M6.5 13.4a1.6 1.6 0 0 0 3 0"/><path d="M2.3 2.3l11.4 11.4"/></svg>';
  const watchState = { on: null, err: false, busy: false };
  async function watchFetch() {
    const key = state.issueKey || getIssueKey();
    if (!key) return;
    try {
      const res = await fetch(`${jiraBaseUrl()}/rest/api/2/issue/${encodeURIComponent(key)}/watchers`, {
        credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      watchState.on = !!(j && j.isWatching);
      watchState.err = false;
    } catch (e) {
      watchState.err = true;
      notifLog(e);
    } finally {
      syncToolbarActions();
    }
  }
  // Le o estado do controle nativo de acompanhar do Jira (#watching-toggle); devolve null se nao der para saber
  function watchNativeState() {
    try {
      const el = gid('watching-toggle');
      if (!el) return null;
      const inner = (el.querySelector && el.querySelector('input[type="checkbox"], aui-toggle')) || null;
      if (typeof el.checked === 'boolean') return el.checked;
      if (inner && typeof inner.checked === 'boolean') return inner.checked;
      for (const t of [el, inner]) {
        if (!t) continue;
        for (const a of ['aria-checked', 'aria-pressed']) {
          const v = t.getAttribute(a);
          if (v === 'true') return true;
          if (v === 'false') return false;
        }
        if (t.hasAttribute('checked')) return true;
        if (/\b(watch-state-on|watching)\b/i.test(String(t.className || ''))) return true;
      }
      return null;
    } catch (e) { notifLog(e); return null; }
  }
  function watchEffective() {
    const n = watchNativeState();
    return n === null ? watchState.on : n;
  }
  async function onWatchClick(ev) {
    try {
      ev.preventDefault();
      ev.stopPropagation();
      if (watchState.busy) return;
      const nativeEl = gid('watching-toggle');
      if (nativeEl && watchNativeState() !== null) {
        const target = (nativeEl.querySelector && nativeEl.querySelector('input[type="checkbox"]')) || nativeEl;
        watchState.busy = true;
        target.click();
        setTimeout(() => { watchState.busy = false; syncToolbarActions(); watchFetch(); }, 900);
        return;
      }
      const key = state.issueKey || getIssueKey();
      const me = currentUser();
      if (!key || !me) { showToast('Não foi possível identificar a issue ou o usuário', 4000); return; }
      if (watchState.on === null) {
        await watchFetch();
        if (watchState.on === null) showToast('Não foi possível ler se você acompanha esta issue', 4000);
        return;
      }
      watchState.busy = true;
      const want = !watchState.on;
      try {
        const base = `${jiraBaseUrl()}/rest/api/2/issue/${encodeURIComponent(key)}/watchers`;
        const res = want
          ? await fetch(base, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Atlassian-Token': 'no-check' }, body: JSON.stringify(me) })
          : await fetch(`${base}?username=${encodeURIComponent(me)}`, { method: 'DELETE', credentials: 'same-origin', headers: { 'X-Atlassian-Token': 'no-check' } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        watchState.on = want;
        notifElig.delete(String(key).toUpperCase());
        showToast(want ? 'Você está acompanhando esta issue' : 'Você deixou de acompanhar esta issue', 2600);
      } catch (e) {
        notifLog(e);
        showToast(`Não foi possível ${want ? 'acompanhar' : 'deixar de acompanhar'} a issue: ${(e && e.message) || e}`, 5000);
      } finally {
        watchState.busy = false;
        syncToolbarActions();
      }
    } catch (e) { notifLog(e); }
  }
  function onRemindClick(ev) {
    try {
      ev.preventDefault();
      ev.stopPropagation();
      toggleNotifyPopover();
    } catch (e) { notifLog(e); }
  }
  function onMuteClick(ev) {
    try {
      ev.preventDefault();
      ev.stopPropagation();
      const key = state.issueKey || getIssueKey();
      if (!key) { showToast('Não foi possível identificar a issue', 3000); return; }
      const on = !notifIsMuted(key);
      notifSetMuted(key, on);
      showToast(on ? 'Issue silenciada. Seus lembretes continuam' : 'Notificações desta issue reativadas', 2600);
      syncToolbarActions();
    } catch (e) { notifLog(e); }
  }
  // Compartilhar: os botoes nativos de opsbar-jira.issue.tools vao para um menu no icone de compartilhar. Sao MOVIDOS (nao copiados): tudo do Jira continua funcionando. Se o Jira redesenhar o grupo, o novo entra no menu; ao desligar o layout, volta ao lugar.
  const ICON_SHARE = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="3.5" r="1.8"/><circle cx="4" cy="8" r="1.8"/><circle cx="12" cy="12.5" r="1.8"/><path d="M5.6 7.1l4.8-2.7M5.6 8.9l4.8 2.7"/></svg>';
  const TOOLS_ID = 'opsbar-jira.issue.tools';
  let toolsAnchor = null;
  function toolsPop() {
    let p = gid('uhub-tools-pop');
    if (!p) {
      p = mk('div');
      p.id = 'uhub-tools-pop';
      p.setAttribute('role', 'menu');
      p.setAttribute('aria-label', 'Compartilhar e exportar');
    }
    const host = q1('header#stalker .command-bar') || document.body;
    if (p.parentElement !== host) host.appendChild(p);
    return p;
  }
  // Itens do menu Compartilhar: o rotulo visivel (.trigger-label/.dropdown-text) vazio recebe texto. O <p class="assistive"> do Jira e escondido e nao conta como rotulo.
  function toolsLabel(group) {
    group.querySelectorAll('a.aui-button, button.aui-button').forEach((b) => {
      const lb = b.querySelector('.trigger-label, .dropdown-text');
      if (lb && cleanText(lb.textContent)) return;
      if (!lb && b.querySelector('.uhub-tools-lbl')) return;
      const as = b.querySelector('.assistive');
      const raw = (as && cleanText(as.textContent)) || b.getAttribute('aria-label') || b.getAttribute('title') || b.getAttribute('original-title') || '';
      const txt = /share/i.test(b.id || '') ? 'Compartilhar' : (raw.replace(/\s*\(.*$/, '').replace(/\s+este item$/i, '').trim() || 'Opção');
      if (lb) { lb.textContent = txt; lb.dataset.uhubLbl = '1'; return; }
      const s = mk('span');
      s.className = 'uhub-tools-lbl';
      s.textContent = txt;
      b.appendChild(s);
    });
  }
  function ensureToolsMenu() {
    try {
      const btn = gid('uhub-tools-btn');
      if (!btn || !document.documentElement.classList.contains('uhub-wide')) return;
      const pop = toolsPop();
      const all = Array.from(document.querySelectorAll(`[id="${TOOLS_ID}"]`));
      const fresh = all.find((g) => !pop.contains(g));
      if (fresh) {
        if (toolsAnchor) toolsAnchor.remove();
        toolsAnchor = document.createComment('uhub-tools-anchor');
        fresh.before(toolsAnchor);
        all.forEach((g) => { if (g !== fresh) g.remove(); });
        fresh.classList.add('uhub-tools-group');
        pop.appendChild(fresh);
      }
      const grp = pop.querySelector('.uhub-tools-group');
      if (grp) toolsLabel(grp);
      const has = !!pop.querySelector('.uhub-tools-group .aui-button');
      const li = btn.parentElement;
      if (li && li.hidden !== !has) li.hidden = !has;
    } catch (e) { notifLog(e); }
  }
  function placeToolsPop() {
    const btn = gid('uhub-tools-btn');
    const pop = gid('uhub-tools-pop');
    if (!btn || !pop) return;
    const r = btn.getBoundingClientRect();
    const w = pop.offsetWidth || 220;
    const top = Math.round(r.bottom + 6);
    const left = Math.round(Math.max(8, Math.min(r.left, window.innerWidth - w - 8)));
    pop.style.top = `${top}px`;
    pop.style.left = `${left}px`;
    // Se algum ancestral da toolbar deslocar o position:fixed, corrige pela diferenca medida
    const pr = pop.getBoundingClientRect();
    if (Math.abs(pr.top - top) > 1 || Math.abs(pr.left - left) > 1) {
      pop.style.top = `${Math.round(2 * top - pr.top)}px`;
      pop.style.left = `${Math.round(2 * left - pr.left)}px`;
    }
  }
  function toggleToolsPop(force) {
    try {
      const pop = gid('uhub-tools-pop');
      const btn = gid('uhub-tools-btn');
      const open = force !== undefined ? force : !(pop && pop.classList.contains('uhub-open'));
      if (open) { ensureToolsMenu(); toggleNotifyPopover(false); toggleSettingsPanel(false); toggleMetaPopover(false); }
      if (!open && pop) {
        pop.querySelectorAll('[aria-controls]').forEach((t) => {
          const d = gid(t.getAttribute('aria-controls'));
          if (d && d.hasAttribute('open')) { try { d.open = false; } catch (e) { d.removeAttribute('open'); } }
        });
      }
      if (pop) pop.classList.toggle('uhub-open', open);
      if (open) placeToolsPop();
      if (btn) { btn.classList.toggle('active', open); btn.setAttribute('aria-expanded', String(open)); }
    } catch (e) { notifLog(e); }
  }
  function onToolsClick(ev) {
    ev.preventDefault();
    ev.stopPropagation();
    toggleToolsPop();
  }
  function restoreToolsMenu() {
    try {
      toggleToolsPop(false);
      const pop = gid('uhub-tools-pop');
      const g = pop && pop.querySelector('.uhub-tools-group');
      if (g) {
        g.classList.remove('uhub-tools-group');
        g.querySelectorAll('.uhub-tools-lbl').forEach((s) => s.remove());
        g.querySelectorAll('[data-uhub-lbl]').forEach((s) => { s.textContent = ''; delete s.dataset.uhubLbl; });
        if (toolsAnchor && toolsAnchor.isConnected) toolsAnchor.before(g);
        else { const sec = q1('header#stalker .aui-toolbar2-secondary'); if (sec) sec.prepend(g); else g.remove(); }
      }
      if (toolsAnchor) toolsAnchor.remove();
      toolsAnchor = null;
    } catch (e) { notifLog(e); }
  }

  // Command-bar com a mesma largura e bordas de #uhub-review-meta: primeiro botao na borda esquerda da faixa, ultimo terminando na borda direita. Sem a faixa na tela, volta ao normal.
  // Toolbar em 2 linhas: soma a largura de todos os botoes visiveis (nao muda com a quebra, entao nao ha vai-e-volta) e compara com o espaco da linha
  function cbSplit(ops, avail) {
    const root = document.documentElement;
    let on = false;
    try {
      const inner = ops.querySelector('.aui-toolbar2-inner');
      if (root.classList.contains('uhub-wide') && inner) {
        const W = avail || inner.clientWidth;
        const gap = parseFloat(getComputedStyle(inner).columnGap) || 0;
        let sum = 0;
        let n = 0;
        ops.querySelectorAll('.aui-button').forEach((b) => {
          const w = b.getBoundingClientRect().width;
          if (!w) return;
          sum += w;
          n += 1;
        });
        on = n > 1 && W > 0 && sum + gap * (n - 1) > W + 0.5;
      }
      if (root.classList.contains('uhub-tb-split') !== on) root.classList.toggle('uhub-tb-split', on);
    } catch (e) { notifLog(e); }
    return on;
  }
  // Cabecalho da issue (trilha e titulo) com a mesma largura e bordas de #uhub-review-meta; sem a faixa, volta ao normal
  function alignPageHeader(r) {
    try {
      const ph = q1('header#stalker .aui-page-header');
      if (!ph) return;
      const S = ph.style;
      if (!r || !r.width) {
        if (S.width) ['width', 'margin-left', 'margin-right', 'box-sizing'].forEach((p) => S.removeProperty(p));
        return;
      }
      const h = ph.getBoundingClientRect();
      const fx = (v) => `${Math.round(v * 100) / 100}px`;
      const mN = (parseFloat(getComputedStyle(ph).marginLeft) || 0) + (r.left - h.left);
      // So regrava com diferenca real (>= 0,5px), como na toolbar
      const dW = S.width ? Math.abs((parseFloat(S.width) || 0) - r.width) : Infinity;
      const dM = S.marginLeft ? Math.abs((parseFloat(S.marginLeft) || 0) - mN) : Infinity;
      if (S.boxSizing !== 'border-box') S.setProperty('box-sizing', 'border-box', 'important');
      if (dW >= 0.5) S.setProperty('width', fx(r.width), 'important');
      if (dM >= 0.5) S.setProperty('margin-left', fx(mN), 'important');
      if (S.marginRight !== '0px') S.setProperty('margin-right', '0px', 'important');
    } catch (e) { notifLog(e); }
  }


  // Seta do Lembrar = seta nativa do "Mais". Ela nao fica no ::after do botao (a 6.55.13 nao achava): procura em ::before/::after do botao e de cada filho o pseudo-elemento que desenha algo e copia o estilo inteiro para o Lembrar, no mesmo lado. Sem fonte, usa a seta propria
  const REMIND_ARROW_PROPS = ['content', 'display', 'position', 'top', 'right', 'bottom', 'left', 'width', 'height', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'font-family', 'font-size', 'font-style', 'font-weight', 'font-variant', 'line-height', 'vertical-align', 'text-indent', 'text-rendering', '-webkit-font-smoothing', 'color', 'opacity', 'background-color', 'background-image', 'background-position', 'background-size', 'background-repeat', '-webkit-mask-image', '-webkit-mask-position', '-webkit-mask-size', '-webkit-mask-repeat', 'mask-image', 'mask-position', 'mask-size', 'mask-repeat', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'transform', 'flex-grow', 'flex-shrink', 'flex-basis'];
  const REMIND_OWN_ARROW = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\'%3E%3Cpath d=\'M8.292 10.293a1.009 1.009 0 0 0 0 1.419l2.939 2.965c.218.215.5.322.779.322s.556-.107.769-.322l2.93-2.955a1.01 1.01 0 0 0 0-1.419.987.987 0 0 0-1.406 0l-2.298 2.317-2.307-2.327a.99.99 0 0 0-1.406 0z\'/%3E%3C/svg%3E") center / 16px 16px no-repeat';
  function arrowSource(btn) {
    const els = [btn, ...btn.querySelectorAll('*')];
    for (const el of els) {
      for (const pe of ['::after', '::before']) {
        const cs = getComputedStyle(el, pe);
        const c = cs.content;
        if (cs.display === 'none' || !c || c === 'none' || c === 'normal') continue;
        const drawsNothing = (c === '""' || c === "''") && cs.backgroundImage === 'none'
          && (cs.getPropertyValue('-webkit-mask-image') || 'none') === 'none'
          && !['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(cs[`border${s}Width`]) > 0);
        if (drawsNothing) continue;
        return { el, pe, cs };
      }
    }
    return null;
  }
  function remindArrowSync() {
    try {
      const more = gid('opsbar-operations_more');
      const rb = gid('uhub-remind-btn');
      if (!more || !rb || !more.getClientRects().length) return;
      const src = arrowSource(more);
      const cb = getComputedStyle(more);
      const P = '!important';
      const pos = cb.position === 'static' ? 'relative' : cb.position;
      let css = `html.uhub-wide header#stalker #uhub-remind-btn { position: ${pos} ${P}; padding-left: ${cb.paddingLeft} ${P}; padding-right: ${cb.paddingRight} ${P} }`;
      if (src) {
        // left/bottom NAO sao copiados: o navegador devolve o left ja convertido para a largura do Mais (45px) e, com left e right juntos, vale o left; a seta caia em cima do texto. Presa so pela direita, como no Mais
        const decl = REMIND_ARROW_PROPS.filter((p) => p !== 'left' && p !== 'bottom').map((p) => { const v = src.cs.getPropertyValue(p); return v ? `${p}: ${v} ${P}` : ''; }).filter(Boolean).join('; ');
        css += `\nhtml.uhub-wide header#stalker #uhub-remind-btn${src.pe} { ${decl}; left: auto ${P}; bottom: auto ${P} }`;
      } else {
        css += `\nhtml.uhub-wide header#stalker #uhub-remind-btn::after { content: "" ${P}; display: inline-block ${P}; width: 16px; height: 16px; margin: 0 0 0 4px; vertical-align: -3px; background-color: currentColor; -webkit-mask: ${REMIND_OWN_ARROW}; mask: ${REMIND_OWN_ARROW} }`;
      }
      remindArrowSync.info = {
        src: src ? `${src.el === more ? 'botao' : (src.el.className || src.el.tagName.toLowerCase())}${src.pe}` : 'propria',
        pos: src ? src.cs.position : '',
        padL: cb.paddingLeft,
        padR: cb.paddingRight,
      };
      let st = gid('uhub-remind-arrow-css');
      if (!st) { st = mk('style'); st.id = 'uhub-remind-arrow-css'; (document.head || document.documentElement).appendChild(st); }
      if (st.textContent !== css) st.textContent = css;
    } catch (e) { notifLog(e); }
  }
  function alignCommandBar() {
    try {
      remindArrowSync();
      const ops = q1('header#stalker .command-bar .ops-menus.aui-toolbar2');
      if (!ops) return;
      const S = ops.style;
      const rm = gid('uhub-review-meta');
      const r = rm && rm.isConnected ? rm.getBoundingClientRect() : null;
      const wide = document.documentElement.classList.contains('uhub-wide');
      alignPageHeader(wide ? r : null);
      if (!r || !r.width || !wide) {
        if (S.width) ['width', 'margin-left', 'margin-right'].forEach((p) => S.removeProperty(p));
        cbSplit(ops, 0);
        return;
      }
      // Decide a divisao antes de medir os botoes: as medidas abaixo ja refletem o layout final
      const split = cbSplit(ops, r.width);
      const o = ops.getBoundingClientRect();
      // Recuo real entre a caixa e o primeiro/ultimo botao visivel (padding, margem ou pseudo-elemento do AUI): e descontado para os botoes, e nao a caixa, encostarem nas bordas da faixa
      let minL = Infinity;
      let maxR = -Infinity;
      ops.querySelectorAll('.aui-button').forEach((b) => {
        const br = b.getBoundingClientRect();
        if (!br.width || !br.height) return;
        if (br.left < minL) minL = br.left;
        if (br.right > maxR) maxR = br.right;
      });
      const padL = Number.isFinite(minL) ? minL - o.left : 0;
      // Em 2 linhas o ultimo botao nao encosta na borda direita: o recuo nao vale (evita a caixa crescer sozinha)
      const padR = (Number.isFinite(maxR) && !split) ? o.right - maxR : 0;
      const fx = (v) => `${Math.round(v * 100) / 100}px`;
      const mN = (parseFloat(getComputedStyle(ops).marginLeft) || 0) + (r.left - padL - o.left);
      const wN = r.width + padL + padR;
      // So regrava com diferenca real (>= 0,5px): evita o grupo da direita "tremer" por fracoes de pixel
      const dW = S.width ? Math.abs((parseFloat(S.width) || 0) - wN) : Infinity;
      const dM = S.marginLeft ? Math.abs((parseFloat(S.marginLeft) || 0) - mN) : Infinity;
      if (dW >= 0.5) S.setProperty('width', fx(wN), 'important');
      if (dM >= 0.5) S.setProperty('margin-left', fx(mN), 'important');

      if (S.marginRight !== '0px') S.setProperty('margin-right', '0px', 'important');
      if (Number.isFinite(minL) && gid('uhub-mute-btn')) document.documentElement.classList.add('uhub-cb-ready');
    } catch (e) { notifLog(e); }
  }
  const cbAlign = { ro: null, rm: null, raf: 0 };
  // Titulo: guarda a altura antes do Jira abrir o campo (clique ou Enter/Espaco). O campo tem 1 linha so; com a altura reservada, um titulo de 2 linhas nao encolhe ao editar
  function sumFreeze(ev) {
    try {
      if (!document.documentElement.classList.contains('uhub-wide')) return;
      if (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ') return;
      const t = ev.target;
      const sv = t && t.closest ? t.closest('header#stalker #summary-val.inactive') : null;
      if (!sv) return;
      const h = sv.getBoundingClientRect().height;
      if (h) sv.style.setProperty('--uhub-sum-h', `${Math.round(h * 2) / 2}px`);
    } catch (e) { notifLog(e); }
  }
  ['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, sumFreeze, true));
  // Comentarios: mede margem do #activitymodule e espacamento da coluna quando a toolbar fica pronta (antes dos 7s) e mantem esses valores
  (() => {
    const t0 = performance.now();
    const step = () => {
      try {
        const root = document.documentElement;
        const sc = gid('uhub-sidebar-scroll');
        const am = sc && sc.querySelector(':scope > #activitymodule');
        if (sc && am && root.classList.contains('uhub-cb-ready') && !root.classList.contains('uhub-cstack') && !sc.hasAttribute('data-uhub-pin')) {
          const mt = getComputedStyle(am).marginTop;
          const pt = getComputedStyle(sc).paddingTop;
          root.style.setProperty('--uhub-act-mt', mt);
          // guarda so o espaco proprio da coluna; a altura do campo de comentario entra viva pela variavel (campo aberto empurra a lista)
          const ah = parseFloat(getComputedStyle(root).getPropertyValue('--uhub-addcomment-h')) || 0;
          root.style.setProperty('--uhub-scr-pt0', `${Math.max(0, (parseFloat(pt) || 0) - ah)}px`);
          sc.setAttribute('data-uhub-pin', '');

          return;
        }
      } catch (e) { notifLog(e); return; }
      if (performance.now() - t0 < 6000) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  })();
  // Topbar: o conteudo fica invisivel (o fundo azul aparece normal) ate parar de se reorganizar (compactacao automatica, itens que o Jira manda para "Mais"). Pronto = 500ms sem mudanca depois do HTML carregado; no maximo 2,5s
  (() => {
    try {
      GM_addStyle('html:not(.uhub-hdr-ready):not(.uhub-layout-off) #header .aui-header-inner { visibility: hidden; animation: uhub-hdr-show 0s linear 2.5s forwards } @keyframes uhub-hdr-show { to { visibility: visible } }');
      const t0 = performance.now();
      let last = '';
      let since = 0;
      const sig = () => {
        const p = q1('#header .aui-header-primary > .aui-nav');
        const s = q1('#header .aui-header-secondary');
        if (!p || !s) return '';
        const a = p.getBoundingClientRect();
        const b = s.getBoundingClientRect();
        const hdr = (document.documentElement.className.match(/uhub-hdr-\d/g) || []).join(',');
        return `${Math.round(a.left)}|${Math.round(a.width)}|${Math.round(b.left)}|${Math.round(b.width)}|${hdr}`;
      };
      const done = (why) => {
        document.documentElement.classList.add('uhub-hdr-ready');

      };
      const step = (now) => {
        try {
          if (now - t0 > 2500) { done('limite'); return; }
          const s = sig();
          if (s !== last) { last = s; since = now; } else if (s && document.readyState !== 'loading' && now - since >= 500) { done('estavel'); return; }
        } catch (e) { notifLog(e); done('erro'); return; }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    } catch (e) { notifLog(e); }
  })();
  // Diagnostico (ls): o Chrome avisa cada deslocamento de layout que nao veio de clique/tecla, com o elemento que se moveu e de onde para onde. Registra ate 40 por pagina
  (() => {
    try {
      if (typeof PerformanceObserver !== 'function' || !(PerformanceObserver.supportedEntryTypes || []).includes('layout-shift')) return;
      const sel = (n) => {
        const parts = [];
        let el = n && n.nodeType === 1 ? n : (n && n.parentElement);
        for (let i = 0; el && i < 3; i += 1, el = el.parentElement) {
          parts.unshift(el.id ? `#${el.id}` : `${el.tagName.toLowerCase()}${el.classList.length ? '.' + Array.from(el.classList).slice(0, 2).join('.') : ''}`);
          if (el.id) break;
        }
        return parts.join('>') || '?';
      };
      const rc = (r) => `${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`;
      let count = 0;
      new PerformanceObserver((list) => {
        try {
          list.getEntries().forEach((e) => {
            if (e.hadRecentInput || count >= 40 || !document.documentElement.classList.contains('uhub-wide')) return;
            // Para cada elemento que se moveu: o container e os 3 irmaos logo acima, com a altura atual (mostra o que cresceu e empurrou)
            const above = (n) => {
              try {
                const el = n && n.nodeType === 1 ? n : (n && n.parentElement);
                if (!el) return '';
                const sibs = [];
                let p = el.previousElementSibling;
                for (let i = 0; p && i < 3; i += 1, p = p.previousElementSibling) sibs.push(`${sel(p)}:${Math.round(p.getBoundingClientRect().height)}`);
                const pa = el.parentElement;
                const sp = pa ? ` | pad ${getComputedStyle(pa).paddingTop} | mt ${getComputedStyle(el).marginTop} | before ${getComputedStyle(pa, '::before').height}` : '';
                return ` [em ${sel(pa)} | acima: ${sibs.join(', ') || '-'}${sp}]`;
              } catch (err) { return ''; }
            };
            const src = (e.sources || []).slice(0, 4).map((s) => `${sel(s.node)} ${rc(s.previousRect)} -> ${rc(s.currentRect)}${above(s.node)}`);
            if (!src.length) return;
            count += 1;
            diag({ kind: 'ls', ms: Math.round(e.startTime), v: Math.round(e.value * 10000) / 10000, src });
          });
        } catch (err) { notifLog(err); }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch (e) { notifLog(e); }
  })();
  // Carregamento: o Jira foca o link do projeto na trilha (fica destacado e mostrava os copiar). Enquanto voce nao clicou nem digitou, esse foco automatico e desfeito
  (() => {
    let touched = false;
    const mark = () => { touched = true; };
    document.addEventListener('pointerdown', mark, true);
    document.addEventListener('keydown', mark, true);
    const drop = (el) => { try { if (!touched && el && el.closest && el.closest('header#stalker .aui-nav-breadcrumbs')) el.blur(); } catch (e) { notifLog(e); } };
    document.addEventListener('focusin', (ev) => drop(ev.target), true);
    [0, 300, 1000, 2500].forEach((ms) => setTimeout(() => drop(document.activeElement), ms));
  })();

  // Popup "Compartilhar este item": o Jira calcula a posicao pelo botao, que fica dentro do menu Compartilhar (fixo) ou ja escondido quando o menu fecha; ai a conta da 0,0 (canto superior esquerdo). Aqui ele e preso logo abaixo do botao visivel (Compartilhar no menu ou, se o menu fechou, o botao do menu), dentro da tela
  const SHARE_POP_ID = 'inline-dialog-share-entity-popup-viewissue';
  const sharePop = { mo: null, el: null, raf: 0 };
  function sharePopAnchor() {
    const vis = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return (r.width && r.height) ? r : null; };
    return vis(q1(`#jira-share-trigger, .share-trigger, [aria-controls="${SHARE_POP_ID}"]`)) || vis(gid('uhub-tools-btn'));
  }
  function placeSharePop() {
    try {
      const el = gid(SHARE_POP_ID);
      if (!el || !document.documentElement.classList.contains('uhub-wide')) return;
      if (getComputedStyle(el).display === 'none') return;
      const a = sharePopAnchor();
      if (!a) return;
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const w = el.offsetWidth || 320;
      const h = el.offsetHeight || 0;
      const left = Math.round(Math.max(8, Math.min(a.left, vw - w - 8)));
      let top = Math.round(a.bottom + 6);
      if (h && top + h > vh - 8 && a.top - h - 6 >= 8) top = Math.round(a.top - h - 6);
      const S = el.style;
      // So regrava o que mudou: o observador abaixo nao entra em ciclo com as proprias mudancas
      const set = (p, v) => { if (S.getPropertyValue(p) !== v || S.getPropertyPriority(p) !== 'important') S.setProperty(p, v, 'important'); };
      set('position', 'fixed');
      set('top', `${top}px`);
      set('left', `${left}px`);
      set('right', 'auto');
      set('bottom', 'auto');
    } catch (e) { notifLog(e); }
  }
  function sharePopKick() {
    if (sharePop.raf) return;
    sharePop.raf = requestAnimationFrame(() => { sharePop.raf = 0; placeSharePop(); });
  }
  function sharePopWatch() {
    try {
      const el = gid(SHARE_POP_ID);
      if (el && el !== sharePop.el && typeof MutationObserver === 'function') {
        if (sharePop.mo) sharePop.mo.disconnect();
        sharePop.el = el;
        sharePop.mo = new MutationObserver(sharePopKick);
        sharePop.mo.observe(el, { attributes: true, attributeFilter: ['style', 'class', 'aria-hidden', 'open'] });
      }
      sharePopKick();
    } catch (e) { notifLog(e); }
  }
  // O Jira cria o popup no primeiro clique: algumas tentativas curtas ate ele existir
  document.addEventListener('click', (ev) => {
    try {
      const t = ev.target;
      if (!t || !t.closest || !t.closest(`#jira-share-trigger, .share-trigger, [aria-controls="${SHARE_POP_ID}"]`)) return;
      [0, 60, 200, 500].forEach((ms) => setTimeout(sharePopWatch, ms));
    } catch (e) { notifLog(e); }
  }, true);
  window.addEventListener('resize', sharePopKick, { passive: true });
  function cbAlignKick() {
    if (cbAlign.raf) return;
    cbAlign.raf = requestAnimationFrame(() => { cbAlign.raf = 0; alignCommandBar(); });
  }
  function watchCommandBarAlign() {
    try {
      if (!cbAlign.ro && typeof ResizeObserver === 'function') {
        cbAlign.ro = new ResizeObserver(() => { try { rmFit(); alignCommandBar(); } catch (e) { notifLog(e); } });
        window.addEventListener('resize', cbAlignKick, { passive: true });
      }
      const rm = gid('uhub-review-meta');
      if (cbAlign.ro && rm !== cbAlign.rm) {
        if (cbAlign.rm) cbAlign.ro.unobserve(cbAlign.rm);
        cbAlign.rm = rm;
        if (rm) cbAlign.ro.observe(rm);
      }
    } catch (e) { notifLog(e); }
    alignCommandBar();
  }
  // Carregamento: alinha a cada quadro (no maximo 1,5s) ate a toolbar estar no lugar; sem a faixa na tela, libera assim mesmo
  function cbAlignBoot() {
    if (cbAlignBoot.on) return;
    cbAlignBoot.on = true;
    const t0 = performance.now();
    const step = () => {
      try {
        watchCommandBarAlign();
        const root = document.documentElement;
        if (root.classList.contains('uhub-cb-ready')) { cbAlignBoot.on = false; return; }
        if (performance.now() - t0 > 1500) { root.classList.add('uhub-cb-ready'); cbAlignBoot.on = false; return; }
      } catch (e) { notifLog(e); cbAlignBoot.on = false; document.documentElement.classList.add('uhub-cb-ready'); return; }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function snoozeWhen(at) {
    const t = fmtClock(at);
    return /^\d{2}:\d{2}$/.test(t) ? `às ${t}` : t;
  }
  function setSnoozeAt(at) {
    try {
      const key = state.issueKey || getIssueKey();
      if (!key) { showToast('Não foi possível identificar a issue', 3000); return false; }
      if (!(at > Date.now())) { showToast('Escolha um horário no futuro', 3000); return false; }
      writeSnooze((all) => { all[key] = { at, summary: summaryText().slice(0, 160) }; });
      showToast(`Vou lembrar desta issue ${snoozeWhen(at)}`, 2600);
      return true;
    } catch (e) { notifLog(e); return false; }
  }
  function setBtnLabel(btn, on) {
    btn.querySelectorAll('.tb-label > span').forEach((s) => s.classList.toggle('tb-show', s.dataset.s === (on ? 'on' : 'off')));
  }
  function syncToolbarActions() {
    try {
      ensureToolsMenu();
      if (gid('uhub-review-meta') !== cbAlign.rm) watchCommandBarAlign(); else cbAlignKick();
      const m = gid('uhub-mute-btn');
      if (m) {
        const mk0 = state.issueKey || getIssueKey();
        const mOn = !!(mk0 && notifIsMuted(mk0));
        const mv = mOn ? '1' : '0';
        if (m.dataset.on !== mv) {
          m.dataset.on = mv;
          const t = mOn ? 'Notificações desta issue silenciadas (lembretes que você marcou continuam). Clique para reativar' : 'Silenciar notificações desta issue (lembretes que você marcou continuam)';
          m.title = t;
          m.setAttribute('aria-label', t);
          m.setAttribute('aria-pressed', String(mOn));
        }
      }
      const w = gid('uhub-watch-btn');
      if (w) {
        const on = watchEffective();
        const v = on === null ? (watchState.err ? '?' : '') : (on ? '1' : '0');
        if (w.dataset.on !== v) {
          w.dataset.on = v;
          setBtnLabel(w, on === true);
          const t = on === null ? 'Não foi possível ler se você acompanha esta issue. Clique para tentar de novo'
            : (on ? 'Você acompanha esta issue. Clique para deixar de acompanhar' : 'Você não acompanha esta issue. Clique para acompanhar');
          w.title = t;
          w.setAttribute('aria-label', t);
          w.setAttribute('aria-pressed', String(!!on));
        }
      }
      const r = gid('uhub-remind-btn');
      if (r) {
        const key = state.issueKey || getIssueKey();
        const cur = key && readSnooze()[key];
        const act = !!(cur && cur.at > Date.now());
        const sig = act ? `1:${cur.at}` : '0';
        if (r.dataset.sig !== sig) {
          r.dataset.sig = sig;
          r.dataset.on = act ? '1' : '0';
          setBtnLabel(r, act);
          const t = act ? `Lembrete ${snoozeWhen(cur.at)}. Clique para alterar ou cancelar` : 'Lembrar desta issue';
          r.title = t;
          r.setAttribute('aria-label', t);
        }
      }
    } catch (e) { notifLog(e); }
  }
  function notificationsOn() { return !!(prefs.notifyEnabled && prefs.autoRefresh); }
  const notifyUi = { asking: false, showTips: false, lastTestAt: 0 };
  function usesGmNotification() {
    return typeof GM_notification === 'function';
  }
  function sitePermission() {
    if (usesGmNotification()) return 'extension';
    if (!('Notification' in window)) return 'unsupported';
    return Notification.permission;
  }
  function confirmedAt() {
    const v = Number(GM_getValue(NOTIFY_CONFIRM_KEY, 0)) || 0;
    return (v && Date.now() - v < NOTIFY_CONFIRM_TTL) ? v : 0;
  }
  function fmtDate(ts) {
    return new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
  function notifyHealth() {
    const perm = sitePermission();
    const monitor = !prefs.autoRefresh
      ? 'Desligado'
      : auto.stopped
        ? 'Pausado (sessão do Jira expirou)'
        : auto.failures
          ? `Com falha · ${auto.status}`
          : auto.lastCheckAt
            ? `Ativo · ${isTabVisible() ? `1s ativa / ${prefs.autoRefreshSec}s 2º plano` : `${prefs.autoRefreshSec}s (2º plano)`} · última ${new Date(auto.lastCheckAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
            : `Ativo · ${isTabVisible() ? `1s ativa / ${prefs.autoRefreshSec}s 2º plano` : `${prefs.autoRefreshSec}s (2º plano)`} · iniciando…`;
    const notif = !prefs.notifyEnabled ? 'Desligadas'
      : perm === 'denied' ? 'Bloqueadas pelo navegador'
        : perm === 'unsupported' ? 'Não suportadas neste navegador'
          : 'Ativadas';
    const conf = confirmedAt();
    const delivery = conf ? `Confirmada em ${fmtDate(conf)}` : 'Ainda não confirmada — faça o teste';
    let st;
    let summary;
    if (!prefs.autoRefresh || !prefs.notifyEnabled) {
      st = 'off';
      summary = !prefs.autoRefresh ? 'Verificação automática desligada' : 'Notificações desligadas';
    } else if (auto.stopped || auto.failures || perm === 'denied' || perm === 'unsupported') {
      st = 'error';
      summary = auto.stopped ? 'Pausado: recarregue a página'
        : auto.failures ? 'Falha ao consultar o Jira'
          : 'Notificações bloqueadas';
    } else if (!conf) {
      st = 'untested';
      summary = 'Ativas · entrega ainda não testada';
    } else {
      st = 'ok';
      summary = 'Ativas e funcionando';
    }
    return { st, summary, monitor, notif, delivery };
  }
  // ---------- Balao de apresentacao (motor unico) ---------- Todos os baloes de novidade usam este motor: mesmo visual do balao da central de notificacoes, aparece uma unica vez por pessoa (chave gravada), so depois dos baloes anteriores (after), quando o alvo esta visivel e nenhum outro balao esta aberto. Acompanha rolagem e redimensionamento, se esconde se o alvo sumir e fecha nas outras abas assim que for dispensado em uma.
  const spotLive = {};
  const spotWait = {};
  function spotLog(e) { try { diag({ kind: 'spotlight', err: String((e && e.message) || e) }); } catch {} }
  function spotSeen(key) { try { return !!GM_getValue(key, false); } catch (e) { return false; } }
  // Conta so balao visivel: um balao da pagina escondido atras do visualizador nao bloqueia os do visualizador
  function spotAnyOpen() { return !!(gid('uhub-nc-spot') || Array.from(qa('.uhub-spot')).some((e) => e.style.visibility !== 'hidden')); }
  // Alvo realmente a vista: nada por cima dele (ex.: visualizador aberto sobre a toolbar)
  function spotOnTop(a, r) {
    try {
      const x = Math.min(Math.max(r.left + r.width / 2, 0), window.innerWidth - 1);
      const y = Math.min(Math.max(r.top + r.height / 2, 0), window.innerHeight - 1);
      const hit = document.elementFromPoint(x, y);
      return !hit || hit === a || a.contains(hit) || !!(hit.closest && hit.closest('.uhub-spot'));
    } catch (e) { spotLog(e); return true; }
  }
  // pulse aceita id ("uhub-watch-btn") ou seletor ("#uhub-beta-viewer .bv-actions"), para alvos recriados a cada render
  function spotPulseEls(opt) {
    const out = [];
    (opt.pulse || []).forEach((p) => {
      if (/^[#.[]/.test(p)) Array.from(qa(p)).forEach((e) => out.push(e));
      else { const e = gid(p); if (e) out.push(e); }
    });
    return out;
  }
  function spotPulseHit(opt, t) {
    return (opt.pulse || []).some((p) => !!t.closest(/^[#.[]/.test(p) ? p : `#${p}`));
  }
  function spotCss() {
    if (spotCss.done) return;
    spotCss.done = true;
    GM_addStyle(`
.uhub-spot { position: fixed; box-sizing: border-box; z-index: max(var(--uhub-z-floor, -100000), calc(var(--uhub-z, 500) + 170)); background: #ffffff; color: #172b4d; border: 1px solid var(--uhub-border, #dfe1e6); border-radius: 6px; box-shadow: 0 8px 24px rgba(9, 30, 66, 0.3); font-size: 11px; line-height: 1.5; animation: uhub-spot-in 0.25s ease-out }
.uhub-spot.ns-out { opacity: 0; transition: opacity 0.2s ease }
.uhub-spot .ns-arrow { position: absolute; top: -7px; left: var(--ns-arrow, 24px); width: 12px; height: 12px; background: #ffffff; border-left: 1px solid var(--uhub-border, #dfe1e6); border-top: 1px solid var(--uhub-border, #dfe1e6); transform: rotate(45deg) }
.uhub-spot .ns-body { position: relative; box-sizing: border-box; max-height: calc(100vh - 80px); overflow-y: auto; padding: 16px; border-radius: 6px; background: #ffffff }
.uhub-spot .ns-tag { display: inline-block; height: 18px; line-height: 18px; padding: 0 8px; border-radius: 9px; background: #ED7000; color: #ffffff; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase }
.uhub-spot strong { display: block; margin: 8px 24px 8px 0; font-size: 14px; font-weight: 700; line-height: 1.3 }
.uhub-spot ul { margin: 0 0 12px; padding: 0; list-style: none }
.uhub-spot li { position: relative; margin: 0 0 6px; padding: 0 0 0 14px }
.uhub-spot li::before { content: ""; position: absolute; left: 0; top: 6px; width: 5px; height: 5px; border-radius: 50%; background: #ED7000 }
.uhub-spot li b { font-weight: 700 }
.uhub-spot .ns-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px }
.uhub-spot .ns-btn { appearance: none; min-height: 30px; padding: 0 12px; border: 1px solid var(--uhub-border, #dfe1e6); border-radius: 4px; background: #f4f5f7; color: #172b4d; font: inherit; font-weight: 600; cursor: pointer; transition: background-color 0.15s ease }
.uhub-spot .ns-btn:hover { background: #ebecf0 }
.uhub-spot .ns-btn.ns-primary { background: var(--uhub-accent, #0052cc); border-color: var(--uhub-accent, #0052cc); color: #ffffff }
.uhub-spot .ns-btn.ns-primary:hover { background: var(--uhub-accent-hover, #0747a6) }
.uhub-spot .ns-x { appearance: none; position: absolute; top: 8px; right: 8px; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: #6b778c; font-size: 18px; line-height: 30px; cursor: pointer; transition: background-color 0.15s ease }
.uhub-spot .ns-x:hover { background: rgba(9, 30, 66, 0.08); color: #172b4d }
.uhub-spot button:focus-visible { outline: 2px solid #4c9aff; outline-offset: 1px }
.uhub-spot-pulse { animation: uhub-spot-pulse 1.8s ease-out infinite }
.uhub-spot.uhub-spot-top { z-index: 2147483200 }
#uhub-beta-viewer .bv-actions.uhub-spot-pulse { border-radius: 6px }
@keyframes uhub-spot-in { from { opacity: 0; transform: translateY(-6px) } }
@keyframes uhub-spot-pulse { 0% { box-shadow: 0 0 0 0 rgba(237, 112, 0, 0.55) } 70%, 100% { box-shadow: 0 0 0 8px rgba(237, 112, 0, 0) } }
@media (prefers-reduced-motion: reduce) { .uhub-spot, .uhub-spot-pulse { animation: none } .uhub-spot.ns-out { transition: none } }
`);
  }
  function spotPlace(s) {
    try {
      const a = s.opt.anchor();
      const r = a ? a.getBoundingClientRect() : null;
      const ok = !!(r && r.width && r.height && r.bottom > 0 && r.top < window.innerHeight) && spotOnTop(a, r);
      const vis = ok ? '' : 'hidden';
      if (s.el.style.visibility !== vis) s.el.style.visibility = vis;
      if (!ok) return;
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const w = Math.min(340, vw - 16);
      const cx = r.left + r.width / 2;
      const left = Math.round(Math.max(8, Math.min(cx - w / 2, vw - w - 8)));
      s.el.style.width = `${w}px`;
      s.el.style.top = `${Math.round(r.bottom + 12)}px`;
      s.el.style.left = `${left}px`;
      s.el.style.setProperty('--ns-arrow', `${Math.round(Math.max(14, Math.min(cx - left - 6, w - 26)))}px`);
      spotPulseEls(s.opt).forEach((b) => { if (!b.classList.contains('uhub-spot-pulse')) b.classList.add('uhub-spot-pulse'); });
    } catch (e) { spotLog(e); }
  }
  function spotClose(key, remember) {
    try {
      if (remember) GM_setValue(key, true);
      const s = spotLive[key];
      if (!s) return;
      delete spotLive[key];
      clearInterval(s.iv);
      window.removeEventListener('resize', s.onResize);
      window.removeEventListener('keydown', s.onKey, true);
      document.removeEventListener('click', s.onUse, true);
      spotPulseEls(s.opt).forEach((b) => b.classList.remove('uhub-spot-pulse'));
      s.el.classList.add('ns-out');
      setTimeout(() => { try { s.el.remove(); } catch (e) { spotLog(e); } }, 220);
    } catch (e) { spotLog(e); }
  }
  function spotShow(opt) {
    try {
      spotCss();
      const el = mk('div');
      el.className = opt.cls ? `uhub-spot ${opt.cls}` : 'uhub-spot';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', `Novidade: ${escHtml(opt.title)}`);
      const items = (opt.items || []).map((t) => (Array.isArray(t)
        ? `<li><b>${escHtml(t[0])}</b> ${escHtml(t[1])}</li>`
        : `<li>${escHtml(t)}</li>`)).join('');
      const acts = (opt.actions || []).map((a, i) => `<button type="button" class="ns-btn${a.primary ? ' ns-primary' : ''}" data-i="${i}">${escHtml(a.label)}</button>`).join('');
      el.innerHTML = `<span class="ns-arrow"></span><div class="ns-body"><button type="button" class="ns-x" aria-label="Fechar">×</button><span class="ns-tag">${escHtml(opt.tag || 'Novo')}</span><strong>${escHtml(opt.title)}</strong><ul>${items}</ul><div class="ns-actions">${acts}</div></div>`;
      el.addEventListener('click', (ev) => {
        try {
          const b = ev.target && ev.target.closest ? ev.target.closest('button') : null;
          if (!b) return;
          ev.stopPropagation();
          const a = b.dataset.i !== undefined ? (opt.actions || [])[Number(b.dataset.i)] : null;
          spotClose(opt.key, true);
          if (a && a.run) a.run();
        } catch (e) { spotLog(e); }
      });
      document.body.appendChild(el);
      const s = { el, opt, iv: 0 };
      s.onResize = () => spotPlace(s);
      // Esc fecha primeiro o balao visivel (antes do visualizador); balao escondido nao intercepta
      s.onKey = (ev) => { try { if (ev.key !== 'Escape' || s.el.style.visibility === 'hidden') return; ev.stopPropagation(); spotClose(opt.key, true); } catch (e) { spotLog(e); } };
      s.onUse = (ev) => {
        try {
          const t = ev.target;
          if (t && t.closest && spotPulseHit(opt, t)) spotClose(opt.key, true);
        } catch (e) { spotLog(e); }
      };
      spotLive[opt.key] = s;
      spotPlace(s);
      window.addEventListener('resize', s.onResize);
      window.addEventListener('keydown', s.onKey, true);
      document.addEventListener('click', s.onUse, true);
      s.iv = setInterval(() => {
        try {
          if (spotSeen(opt.key)) { spotClose(opt.key, false); return; }
          if (opt.dropIfGone) { const a = opt.anchor(); if (!a || !a.isConnected) { spotClose(opt.key, false); return; } }
          spotPlace(s);
        } catch (e) { spotLog(e); }
      }, 300);
    } catch (e) { spotLog(e); }
  }
  function spotOffer(opt) {
    try {
      if (spotSeen(opt.key) || spotLive[opt.key] || spotWait[opt.key]) return;
      let tries = 0;
      const stop = () => { clearInterval(spotWait[opt.key]); delete spotWait[opt.key]; };
      spotWait[opt.key] = setInterval(() => {
        try {
          tries += 1;
          if (spotSeen(opt.key) || spotLive[opt.key] || tries > (opt.tries || 120)) { stop(); return; }
          if (document.visibilityState !== 'visible' || spotAnyOpen()) return;
          if (opt.after && !opt.after.every(spotSeen)) return;
          const a = opt.anchor();
          const r = a ? a.getBoundingClientRect() : null;
          if (!r || !r.width || !r.height || !spotOnTop(a, r)) return;
          stop();
          spotShow(opt);
        } catch (e) { spotLog(e); }
      }, opt.every || 1500);
    } catch (e) { spotLog(e); }
  }
  // Balao dos botoes Acompanhar e Lembrar (uma vez por pessoa, depois do balao da central)
  function spotToolbarStart() {
    spotOffer({
      key: 'uhub-spot-toolbar-v1',
      after: [NC_SPOT_KEY],
      anchor: () => gid('uhub-notify-status_container'),
      pulse: ['uhub-watch-btn', 'uhub-remind-btn', 'uhub-mute-btn'],
      title: 'Acompanhar e Lembrar',
      items: [
        ['Acompanhar:', 'o mesmo acompanhar do Jira, sempre à vista. Verde = você recebe as notificações desta issue.'],
        ['Lembrar:', 'em 30 min, 1 h, 3 h, amanhã ou no dia e hora que você escolher. Dourado = há lembrete marcado.'],
        ['Silenciar:', 'pausa as notificações só desta issue; os lembretes que você marcou continuam. Vermelho = silenciada.'],
        ['Ajustes:', 'o estado e o teste das notificações agora ficam no painel de Ajustes.'],
      ],
      actions: [
        { label: 'Entendi' },
        { label: 'Marcar um lembrete', primary: true, run: () => toggleNotifyPopover(true) },
      ],
    });
  }
  // Baloes do visualizador (uma vez por pessoa): primeiro as acoes da barra, depois o (i). Ficam acima do
  // visualizador; se ele fechar antes de dispensar, o balao sai sem gravar e volta na proxima abertura.
  function bvSpotStart() {
    try {
      const base = { cls: 'uhub-spot-top', dropIfGone: true, every: 600, tries: 200 };
      spotOffer(Object.assign({}, base, {
        key: 'uhub-spot-bv-actions-v1',
        anchor: () => q1('#uhub-beta-viewer .bv-actions'),
        pulse: ['#uhub-beta-viewer .bv-actions'],
        title: 'Ações do visualizador',
        items: [
          ['Fundo:', 'alterna entre claro e escuro para conferir a peça nos dois contextos.'],
          ['Citar:', 'coloca o arquivo no novo comentário sem sair daqui.'],
          ['Renomear, baixar e deletar:', 'direto no visualizador. Em imagens de zip, valem para o zip.'],
          ['Original e Foco:', 'abre o arquivo em nova aba ou esconde as barras (Esc sai).'],
        ],
        actions: [{ label: 'Entendi', primary: true }],
      }));
      spotOffer(Object.assign({}, base, {
        key: 'uhub-spot-bv-info-v1',
        after: ['uhub-spot-bv-actions-v1'],
        anchor: () => q1('#uhub-beta-viewer .bv-info-btn'),
        pulse: ['#uhub-beta-viewer .bv-info-btn'],
        title: 'Detalhes do arquivo',
        items: [
          ['Imagens:', 'dimensões, perfil de cor, metadados e contagem de cores.'],
          ['PDFs:', 'páginas, tamanhos e metadados do documento.'],
          ['Vídeos:', 'duração, resolução e qualidade.'],
        ],
        actions: [
          { label: 'Entendi' },
          { label: 'Ver detalhes', primary: true, run: () => { const b = q1('#uhub-beta-viewer .bv-info-btn'); if (b) b.click(); } },
        ],
      }));
    } catch (e) { spotLog(e); }
  }
  // Compatibilidade: o nome antigo continua valendo, para nenhuma chamada esquecida travar a página
  function buildNotifyIndicator() { buildToolbarActions(); }
  // Acompanha em tempo real o controle nativo (#watching-toggle): cliques/mudancas nele, volta para a aba e um relogio de 1s
  function watchStartSync() {
    if (watchStartSync.on) return;
    watchStartSync.on = true;
    const later = (ev) => {
      try {
        if (ev.target && ev.target.closest && ev.target.closest('#watching-toggle')) {
          setTimeout(syncToolbarActions, 60);
          setTimeout(watchFetch, 900);
        }
      } catch (e) { notifLog(e); }
    };
    document.addEventListener('click', later, true);
    document.addEventListener('change', later, true);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') watchFetch(); });
    setInterval(() => { if (document.visibilityState === 'visible') syncToolbarActions(); }, 1000);
  }
  // Clique nos botoes da command-bar nao rola a pagina. O AUI foca o menu/dialogo antes de posiciona-lo e o navegador rola a pagina ate ele. Por 1,2s depois do clique a posicao da pagina fica travada (restaurada antes de ser desenhada); rolar de proposito (roda, toque) solta a trava na hora.
  const cbScroll = { on: false, until: 0, raf: 0, snap: [] };
  // Tudo que pode rolar quando o menu recebe foco: os ancestrais da command-bar (o menu mora dentro dela) e a propria pagina
  function cbScrollTargets() {
    const out = [];
    const add = (el) => { if (el && !out.includes(el)) out.push(el); };
    let n = (cbScroll.from && cbScroll.from.isConnected ? cbScroll.from : null) || q1('header#stalker .command-bar');
    while (n && n !== document.documentElement) { add(n); n = n.parentElement; }
    add(document.scrollingElement);
    add(document.documentElement);
    add(document.body);
    return out;
  }
  function cbScrollBack() {
    cbScroll.snap.forEach((s) => {
      if (s.el.scrollTop !== s.t || s.el.scrollLeft !== s.l) s.el.scrollTo({ top: s.t, left: s.l, behavior: 'instant' });
    });
  }
  // Causa: o AUI chama focus() no menu antes de posiciona-lo. Na pagina, focus() dentro da command-bar e dos menus passa a nao rolar (preventScroll); o foco continua indo para o menu.
  function cbFocusPatch() {
    try {
      const W = (typeof pageWin === 'function' && pageWin()) || window;
      const P = W.HTMLElement && W.HTMLElement.prototype;
      if (!P || P.__uhubFocus) return;
      const orig = P.focus;
      const sel = '.command-bar, .aui-dropdown2, aui-dropdown-menu, .aui-dropdown2-trigger, [aria-haspopup]:not([aria-haspopup="false"]), .aui-inline-dialog, aui-inline-dialog, #uhub-tools-pop, #uhub-notify-pop';
      const fn = function () {
        try {
          if (document.documentElement.classList.contains('uhub-wide') && this && this.closest && this.closest(sel)) {
            return orig.call(this, { preventScroll: true });
          }
        } catch (e) { /* cai no foco normal */ }
        return orig.apply(this, arguments);
      };
      P.focus = typeof exportFunction === 'function' ? exportFunction(fn, W) : fn;
      P.__uhubFocus = true;
    } catch (e) { notifLog(e); }
  }
  function cbScrollHold() {
    cbScroll.raf = 0;
    if (!cbScroll.on) return;
    if (Date.now() > cbScroll.until) { cbScroll.on = false; return; }
    cbScrollBack();
    cbScroll.raf = requestAnimationFrame(cbScrollHold);
  }
  // Botoes que abrem menu, balao ou dialogo em qualquer lugar da pagina (toolbar, topo, anexos, comentarios, editor) e os itens de menu
  const CB_POP_TRIGGERS = 'header#stalker .command-bar .aui-button, #uhub-tools-pop .aui-button, .aui-dropdown2-trigger, [aria-haspopup]:not([aria-haspopup="false"]), .aui-dropdown2 [role="menuitem"], aui-dropdown-menu [role="menuitem"]';
  function cbScrollLock(ev) {
    try {
      if (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ') return;
      const t = ev.target;
      const hit = t && t.closest && t.closest(CB_POP_TRIGGERS);
      if (!hit || hit.closest('#uhub-beta-viewer')) return;
      if (!cbScroll.on) {
        cbScroll.from = hit;
        cbScroll.snap = cbScrollTargets().map((el) => ({ el, t: el.scrollTop, l: el.scrollLeft }));
      }
      cbScroll.on = true;
      cbScroll.until = Date.now() + 1200;
      if (!cbScroll.raf) cbScroll.raf = requestAnimationFrame(cbScrollHold);
    } catch (e) { notifLog(e); }
  }
  function cbScrollGuardInit() {
    if (cbScrollGuardInit.on) return;
    cbScrollGuardInit.on = true;
    cbFocusPatch();
    document.addEventListener('pointerdown', cbScrollLock, true);
    document.addEventListener('keydown', cbScrollLock, true);
    document.addEventListener('scroll', () => {
      try { if (cbScroll.on && Date.now() <= cbScroll.until) cbScrollBack(); } catch (e) { notifLog(e); }
    }, { passive: true, capture: true });
    ['wheel', 'touchmove'].forEach((t) => window.addEventListener(t, () => { cbScroll.on = false; }, { passive: true, capture: true }));
  }
  function buildToolbarActions() {
    try {
      const toolbar = q1('header#stalker .aui-toolbar2-primary')
        || q1('.aui-toolbar2-primary');
      if (!toolbar) return;
      if (toolbar.querySelector('#uhub-watch-btn')) return;
      qa('#uhub-notify-status_container').forEach((el) => el.remove());
      const li = mk('li');
      li.id = 'uhub-notify-status_container';
      const mkBtn = (id, icon, offText, onText, title, onClick, extra) => {
        const a = mk('a');
        a.id = id;
        a.className = 'aui-button';
        a.href = '#';
        a.setAttribute('role', 'button');
        a.title = title;
        a.setAttribute('aria-label', title);
        a.dataset.on = '';
        a.innerHTML = `<span class="icon aui-icon aui-icon-small uhub-tb-ic">${icon}</span> <span class="trigger-label tb-label"><span data-s="off" class="tb-show">${offText}</span><span data-s="on">${onText}</span></span>`;
        a.addEventListener('click', onClick);
        if (extra) extra(a);
        return a;
      };
      li.appendChild(mkBtn('uhub-watch-btn', ICON_WATCH, 'Acompanhar', 'Acompanhando', 'Acompanhar esta issue', onWatchClick, (a) => a.setAttribute('aria-pressed', 'false')));
      li.appendChild(mkBtn('uhub-remind-btn', ICON_REMIND, 'Lembrar', 'Lembrete', 'Lembrar desta issue', onRemindClick, (a) => { a.setAttribute('aria-haspopup', 'dialog'); a.setAttribute('aria-expanded', 'false'); }));
      const mute = mk('a');
      mute.id = 'uhub-mute-btn';
      mute.className = 'aui-button';
      mute.href = '#';
      mute.setAttribute('role', 'button');
      mute.title = 'Silenciar notificações desta issue (lembretes que você marcou continuam)';
      mute.setAttribute('aria-label', mute.title);
      mute.setAttribute('aria-pressed', 'false');
      mute.dataset.on = '';
      mute.innerHTML = `<span class="icon aui-icon aui-icon-small uhub-tb-ic">${ICON_MUTE}</span>`;
      mute.addEventListener('click', onMuteClick);
      li.appendChild(mute);
      qa('#uhub-tools_container').forEach((el) => el.remove());
      const tli = mk('li');
      tli.id = 'uhub-tools_container';
      tli.hidden = true;
      const tb = mk('a');
      tb.id = 'uhub-tools-btn';
      tb.className = 'aui-button';
      tb.href = '#';
      tb.setAttribute('role', 'button');
      tb.title = 'Compartilhar e exportar';
      tb.setAttribute('aria-label', tb.title);
      tb.setAttribute('aria-haspopup', 'menu');
      tb.setAttribute('aria-expanded', 'false');
      tb.innerHTML = `<span class="icon aui-icon aui-icon-small uhub-tb-ic">${ICON_SHARE}</span>`;
      tb.addEventListener('click', onToolsClick);
      tli.appendChild(tb);
      toolbar.appendChild(tli);
      toolbar.appendChild(li);
      ensureToolsMenu();
      cbAlignBoot();
      syncToolbarActions();
      watchStartSync();
      cbScrollGuardInit();
      watchFetch();
      spotToolbarStart();
    } catch (e) { notifLog(e); }
  }
  function updateNotifyIndicator() {
    try {
      syncToolbarActions();
      renderNotifyStatus();
    } catch (e) { notifLog(e); }
  }
  function ensureNotifyPopover() {
    let pop = gid('uhub-notify-pop');
    if (pop) return pop;
    pop = mk('div');
    pop.id = 'uhub-notify-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Lembrar desta issue');
    pop.addEventListener('keydown', (ev) => {
      try {
        if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
        const list = Array.from(pop.querySelectorAll('.np2-item, .np2-link'));
        if (!list.length) return;
        ev.preventDefault();
        const i = list.indexOf(document.activeElement);
        const n = ev.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
        list[n].focus({ preventScroll: true });
      } catch (e) { notifLog(e); }
    });
    pop.addEventListener('pointerdown', (ev) => {
      try { if (snoozeCalOpen() && !(ev.target.closest && ev.target.closest('.np2-custom'))) closeSnoozeCal(false); } catch (e) { notifLog(e); }
    });
    document.body.appendChild(pop);
    return pop;
  }
  function positionNotifyPopover() {
    const btn = gid('uhub-remind-btn');
    const root = document.documentElement;
    let top = 120;
    let left = 16;
    if (btn) {
      const r = btn.getBoundingClientRect();
      top = Math.round(r.bottom + 4);
      left = Math.round(Math.min(Math.max(8, r.right - 260), window.innerWidth - 268));
    }
    root.style.setProperty('--uhub-np-top', `${Math.max(8, top)}px`);
    root.style.setProperty('--uhub-np-left', `${Math.max(8, left)}px`);
  }
  // Calendario do "Lembrar": mesma marcacao e classes do calendario do Jira (Ficar pronto), entao usa o CSS do proprio Jira. Coluna wk (semana ISO, como o Jira), domingo primeiro, 6 linhas fixas. Clicar no dia so seleciona; o lembrete e marcado em Confirmar. Horario de 5 em 5 minutos.
  const CAL_MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const CAL_DIAS = [['Dom', 'Domingo'], ['Seg', 'Segunda-feira'], ['Ter', 'Terça-feira'], ['Qua', 'Quarta-feira'], ['Qui', 'Quinta-feira'], ['Sex', 'Sexta-feira'], ['Sáb', 'Sábado']];
  function calIsoWeek(d) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const wd = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - wd);
    const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil(((t - y0) / 86400000 + 1) / 7);
  }
  function buildSnoozeCalendar(startAt, onConfirm, onCancel) {
    const pad = (n) => String(n).padStart(2, '0');
    const b0 = new Date(startAt);
    const st = { y: b0.getFullYear(), m: b0.getMonth(), sel: new Date(b0.getFullYear(), b0.getMonth(), b0.getDate()), h: b0.getHours(), min: b0.getMinutes() - (b0.getMinutes() % 5) };
    const today0 = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime(); };
    const when = () => new Date(st.sel.getFullYear(), st.sel.getMonth(), st.sel.getDate(), st.h, st.min, 0, 0).getTime();
    const cal = mk('div');
    cal.className = 'calendar active uhub-cal';
    cal.setAttribute('role', 'group');
    cal.setAttribute('aria-label', 'Escolha o dia e a hora do lembrete');
    // cabecalho: titulo + navegacao
    const head = mk('div');
    head.className = 'calendar-header';
    const title = mk('h2');
    title.id = 'uhub-cal-title';
    title.className = 'row title';
    title.setAttribute('aria-live', 'polite');
    const nav = mk('div');
    nav.className = 'row nav-row';
    let draw = () => {};
    const shift = (dm) => { const d = new Date(st.y, st.m + dm, 1); st.y = d.getFullYear(); st.m = d.getMonth(); };
    const navBtn = (cls, txt, label, fn) => {
      const b = mk('button');
      b.type = 'button';
      b.className = cls;
      b.textContent = txt;
      b.setAttribute('aria-label', label);
      b.addEventListener('click', (ev) => { ev.stopPropagation(); fn(); draw(); });
      nav.appendChild(b);
    };
    navBtn('prev-year combobox-trigger', '«', 'Ir para o ano anterior', () => shift(-12));
    navBtn('prev-month combobox-trigger', '‹', 'Ir para o mês anterior', () => shift(-1));
    navBtn('go-today', 'Hoje', 'Ir para hoje', () => { const t = new Date(); st.y = t.getFullYear(); st.m = t.getMonth(); st.sel = new Date(today0()); });
    navBtn('next-month combobox-trigger', '›', 'Ir para o próximo mês', () => shift(1));
    navBtn('next-year combobox-trigger', '»', 'Ir para o próximo ano', () => shift(12));
    head.appendChild(title);
    head.appendChild(nav);
    // grade
    const table = mk('table');
    table.setAttribute('role', 'grid');
    table.setAttribute('aria-labelledby', 'uhub-cal-title');
    table.cellSpacing = '0';
    table.cellPadding = '0';
    const thead = mk('thead');
    thead.setAttribute('role', 'rowgroup');
    const hr = mk('tr');
    hr.className = 'daynames';
    hr.setAttribute('role', 'row');
    const wk = mk('th');
    wk.className = 'name wn';
    wk.setAttribute('role', 'columnheader');
    wk.setAttribute('aria-label', 'Semana');
    wk.textContent = 'wk';
    hr.appendChild(wk);
    CAL_DIAS.forEach(([s, l], i) => {
      const th = mk('th');
      th.setAttribute('role', 'columnheader');
      th.scope = 'col';
      th.className = `day name${i === 0 || i === 6 ? ' weekend' : ''}`;
      th.setAttribute('aria-label', l);
      th.textContent = s;
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);
    const tbody = mk('tbody');
    tbody.setAttribute('role', 'rowgroup');
    table.appendChild(tbody);
    // horario (5 em 5 min)
    const time = mk('div');
    time.className = 'row uhub-cal-time';
    const tl = mk('label');
    tl.htmlFor = 'uhub-cal-h';
    tl.textContent = 'Horário';
    const sh = mk('select');
    sh.id = 'uhub-cal-h';
    sh.setAttribute('aria-label', 'Hora');
    for (let h = 0; h < 24; h += 1) { const o = mk('option'); o.value = String(h); o.textContent = pad(h); sh.appendChild(o); }
    const sep = mk('span');
    sep.textContent = ':';
    sep.setAttribute('aria-hidden', 'true');
    const sm = mk('select');
    sm.setAttribute('aria-label', 'Minutos');
    for (let m = 0; m < 60; m += 5) { const o = mk('option'); o.value = String(m); o.textContent = pad(m); sm.appendChild(o); }
    time.appendChild(tl);
    time.appendChild(sh);
    time.appendChild(sep);
    time.appendChild(sm);
    // dica + acoes
    const tip = mk('div');
    tip.className = 'ttip';
    tip.setAttribute('aria-live', 'polite');
    const act = mk('div');
    act.className = 'actions-row';
    const ok = mk('button');
    ok.type = 'button';
    ok.className = 'confirm';
    ok.textContent = 'Confirmar';
    ok.setAttribute('aria-label', 'Confirmar');
    const no = mk('button');
    no.type = 'button';
    no.className = 'cancel';
    no.textContent = 'Cancelar';
    no.setAttribute('aria-label', 'Cancelar');
    act.appendChild(ok);
    act.appendChild(no);
    const sync = () => {
      sh.value = String(st.h);
      sm.value = String(st.min);
      const at = when();
      const future = at > Date.now();
      ok.disabled = !future;
      const d = new Date(at);
      tip.textContent = future ? `Lembrar em ${pad(d.getDate())}/${pad(d.getMonth() + 1)} às ${pad(d.getHours())}:${pad(d.getMinutes())}` : 'Escolha um horário no futuro';
    };
    draw = () => {
      title.textContent = `${CAL_MESES[st.m]}, ${st.y}`;
      tbody.innerHTML = '';
      const first = new Date(st.y, st.m, 1);
      const days = new Date(st.y, st.m + 1, 0).getDate();
      const t0 = today0();
      const selTs = st.sel.getTime();
      let n = 1 - first.getDay();
      for (let r = 0; r < 6; r += 1) {
        const tr = mk('tr');
        tr.setAttribute('role', 'row');
        tr.className = (n + 6 >= 1 && n <= days) ? 'daysrow' : 'emptyrow';
        const w = calIsoWeek(new Date(st.y, st.m, n + 1));
        const th = mk('th');
        th.setAttribute('role', 'rowheader');
        th.scope = 'row';
        th.className = 'day wn';
        th.setAttribute('aria-label', `Semana ${w}`);
        th.textContent = String(w);
        tr.appendChild(th);
        for (let c = 0; c < 7; c += 1, n += 1) {
          const td = mk('td');
          if (n < 1 || n > days) { td.className = 'emptycell'; tr.appendChild(td); continue; }
          const ts = new Date(st.y, st.m, n).getTime();
          const isSel = ts === selTs;
          const past = ts < t0;
          td.className = `day day-${n}${ts === t0 ? ' today' : ''}${c === 0 || c === 6 ? ' weekend' : ''}${isSel ? ' selected' : ''}${past ? ' disabled uhub-past' : ''}`;
          td.setAttribute('role', 'gridcell');
          td.setAttribute('aria-selected', String(isSel));
          td.tabIndex = isSel ? 0 : -1;
          if (past) td.setAttribute('aria-disabled', 'true');
          td.dataset.ts = String(ts);
          td.textContent = String(n);
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      sync();
    };
    const focusSel = () => { const t = tbody.querySelector('td.selected'); if (t) t.focus({ preventScroll: true }); };
    tbody.addEventListener('click', (ev) => {
      try {
        ev.stopPropagation();
        const td = ev.target && ev.target.closest && ev.target.closest('td.day');
        if (!td || td.classList.contains('uhub-past')) return;
        st.sel = new Date(Number(td.dataset.ts));
        draw();
        focusSel();
      } catch (e) { notifLog(e); }
    });
    tbody.addEventListener('keydown', (ev) => {
      try {
        if (ev.key === 'Enter') { ev.preventDefault(); if (!ok.disabled) ok.click(); return; }
        const k = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[ev.key];
        if (!k) return;
        ev.preventDefault();
        ev.stopPropagation();
        const d = new Date(st.sel.getFullYear(), st.sel.getMonth(), st.sel.getDate() + k);
        if (d.getTime() < today0()) return;
        st.sel = d;
        st.y = d.getFullYear();
        st.m = d.getMonth();
        draw();
        focusSel();
      } catch (e) { notifLog(e); }
    });
    [sh, sm].forEach((s) => {
      s.addEventListener('click', (ev) => ev.stopPropagation());
      s.addEventListener('change', () => { st.h = Number(sh.value); st.min = Number(sm.value); sync(); });
    });
    ok.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const at = when();
      if (at > Date.now()) onConfirm(at); else { showToast('Escolha um horário no futuro', 3000); sync(); }
    });
    no.addEventListener('click', (ev) => { ev.stopPropagation(); onCancel(); });
    cal.appendChild(head);
    cal.appendChild(table);
    cal.appendChild(time);
    cal.appendChild(tip);
    cal.appendChild(act);
    draw();
    return cal;
  }
  // Calendario flutuante do "Escolher dia e hora…": abre ao lado do menu (troca de lado se nao couber)
  const ICON_CAL = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="12" height="11" rx="1.5"/><path d="M2 6.5h12M5.5 1.8v2.4M10.5 1.8v2.4"/></svg>';
  function snoozeCalOpen() { return !!gid('uhub-snooze-cal'); }
  function closeSnoozeCal(refocus) {
    const c = gid('uhub-snooze-cal');
    if (!c) return;
    c.remove();
    const row = q1('#uhub-notify-pop .np2-custom');
    if (row) {
      row.setAttribute('aria-expanded', 'false');
      if (refocus) row.focus({ preventScroll: true });
    }
  }
  function placeSnoozeCal(box, row) {
    const pop = gid('uhub-notify-pop');
    if (!box || !pop) return;
    const pr = pop.getBoundingClientRect();
    const rr = (row || pop).getBoundingClientRect();
    const w = box.offsetWidth || 240;
    const h = box.offsetHeight || 300;
    const vw = document.documentElement.clientWidth;
    let left = pr.left - w - 6;
    if (left < 8) left = pr.right + 6;
    if (left + w > vw - 8) left = Math.max(8, Math.min(pr.left, vw - w - 8));
    const top = Math.max(8, Math.min(rr.top - 8, window.innerHeight - h - 8));
    box.style.left = `${Math.round(left)}px`;
    box.style.top = `${Math.round(top)}px`;
  }
  function openSnoozeCal(row) {
    try {
      closeSnoozeCal(false);
      const key = state.issueKey || getIssueKey();
      const cur = key && readSnooze()[key];
      const next5 = Math.ceil((Date.now() + 3600000) / 300000) * 300000;
      const box = mk('div');
      box.id = 'uhub-snooze-cal';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-label', 'Escolher dia e hora do lembrete');
      const cal = buildSnoozeCalendar(
        cur && cur.at > Date.now() ? cur.at : next5,
        (at) => { if (setSnoozeAt(at)) { syncToolbarActions(); toggleNotifyPopover(false); } },
        () => closeSnoozeCal(true),
      );
      box.appendChild(cal);
      box.style.visibility = 'hidden';
      document.body.appendChild(box);
      try {
        const cs = getComputedStyle(cal);
        const clear = cs.backgroundColor === 'rgba(0, 0, 0, 0)' || cs.backgroundColor === 'transparent';
        if (clear && !parseFloat(cs.borderTopWidth)) cal.classList.add('uhub-cal-fallback');
      } catch (e) { notifLog(e); }
      placeSnoozeCal(box, row);
      box.style.visibility = '';
      if (row) row.setAttribute('aria-expanded', 'true');
      window.addEventListener('resize', () => closeSnoozeCal(false), { once: true });
      const sel = cal.querySelector('td.selected');
      if (sel) sel.focus({ preventScroll: true });
    } catch (e) { notifLog(e); }
  }
  // Menu "Lembrar" no padrao dos menus do Jira: lembrete marcado (se houver), atalhos com o horario a direita e "Escolher dia e hora…"
  function renderNotifyPopover() {
    try {
      const pop = ensureNotifyPopover();
      closeSnoozeCal(false);
      pop.innerHTML = '';
      const pad = (n) => String(n).padStart(2, '0');
      const hm = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
      const dayText = (ts) => {
        const d = new Date(ts);
        const t = new Date();
        const tm = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
        if (d.toDateString() === t.toDateString()) return `Hoje às ${hm(ts)}`;
        if (d.toDateString() === tm.toDateString()) return `Amanhã às ${hm(ts)}`;
        return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} às ${hm(ts)}`;
      };
      const heading = (txt) => { const h = mk('div'); h.className = 'np2-heading'; h.textContent = txt; pop.appendChild(h); };
      const sep = () => { const s = mk('div'); s.className = 'np2-sep'; s.setAttribute('role', 'separator'); pop.appendChild(s); };
      const item = (label, right, onClick, isSvg) => {
        const b = mk('button');
        b.type = 'button';
        b.className = 'np2-item';
        const l = mk('span');
        l.className = 'np2-label';
        l.textContent = label;
        b.appendChild(l);
        const w = mk('span');
        w.className = 'np2-when';
        if (isSvg) w.innerHTML = right; else w.textContent = right;
        b.appendChild(w);
        b.addEventListener('click', (ev) => { ev.stopPropagation(); onClick(b); });
        pop.appendChild(b);
        return b;
      };
      const key = state.issueKey || getIssueKey();
      const cur = key && readSnooze()[key];
      if (cur && cur.at > Date.now()) {
        heading('Lembrete marcado');
        const box = mk('div');
        box.className = 'np2-current';
        box.innerHTML = `<span class="np2-current-ic">${ICON_REMIND}</span>`;
        const t = mk('span');
        t.className = 'np2-current-txt';
        t.textContent = dayText(cur.at);
        box.appendChild(t);
        const rm = mk('button');
        rm.type = 'button';
        rm.className = 'np2-link';
        rm.textContent = 'Remover';
        rm.setAttribute('aria-label', 'Remover lembrete');
        rm.addEventListener('click', (ev) => {
          ev.stopPropagation();
          clearSnooze();
          syncToolbarActions();
          renderNotifyPopover();
          const f = q1('#uhub-notify-pop .np2-item');
          if (f) f.focus({ preventScroll: true });
        });
        box.appendChild(rm);
        pop.appendChild(box);
        sep();
      }
      heading('Lembrar em');
      [['m30', 'Em 30 minutos'], ['h1', 'Em 1 hora'], ['h3', 'Em 3 horas'], ['tomorrow', 'Amanhã']].forEach(([k, label]) => {
        item(label, hm(snoozeTarget(k)), () => {
          setSnooze(k);
          syncToolbarActions();
          toggleNotifyPopover(false);
          const rb = gid('uhub-remind-btn');
          if (rb) rb.focus({ preventScroll: true });
        });
      });
      sep();
      const custom = item('Escolher dia e hora…', ICON_CAL, (b) => { if (snoozeCalOpen()) closeSnoozeCal(false); else openSnoozeCal(b); }, true);
      custom.classList.add('np2-custom');
      custom.setAttribute('aria-haspopup', 'dialog');
      custom.setAttribute('aria-expanded', 'false');
    } catch (e) { notifLog(e); }
  }
  function renderNotifyStatus() {
    const pop = gid('uhub-notify-status-box');
    if (!pop) return;
    const h = notifyHealth();
    const sig = [h.st, h.summary, h.notif, h.delivery, notifyUi.asking, notifyUi.showTips, sitePermission(), !!(auto.stopped || auto.failures)].join('|');
    if (pop.dataset.sig === sig) {
      const mv = pop.querySelector('.np-row[data-k="monitor"] span');
      if (mv && mv.textContent !== h.monitor) mv.textContent = h.monitor;
      return;
    }
    pop.dataset.sig = sig;
    pop.dataset.state = h.st;
    pop.innerHTML = '';
    const body = mk('div');
    body.className = 'np-body';
    const summary = mk('div');
    summary.className = 'np-summary';
    summary.innerHTML = '<i></i><span></span>';
    summary.querySelector('span').textContent = h.summary;
    body.appendChild(summary);
    const row = (label, value) => {
      const r = mk('div');
      r.className = 'np-row';
      r.dataset.k = label === 'Verificação' ? 'monitor' : label;
      const b = mk('b');
      b.textContent = label;
      const v = mk('span');
      v.textContent = value;
      r.appendChild(b);
      r.appendChild(v);
      body.appendChild(r);
    };
    row('Verificação', h.monitor);
    row('Notificações', h.notif);
    row('Entrega', h.delivery);

    const actions = mk('div');
    actions.className = 'np-actions';
    const btn = (label, onClick, primary) => {
      const b = mk('button');
      b.type = 'button';
      b.textContent = label;
      if (primary) b.className = 'np-primary';
      b.addEventListener('click', (ev) => { ev.stopPropagation(); onClick(); });
      actions.appendChild(b);
      return b;
    };
    if (sitePermission() !== 'unsupported') {
      btn('Enviar notificação de teste', () => runNotificationTest(), prefs.autoRefresh && prefs.notifyEnabled);
    }
    if (auto.stopped || auto.failures) btn('Verificar agora', () => refreshComments());
    body.appendChild(actions);
    if (notifyUi.asking) {
      const ask = mk('div');
      ask.className = 'np-ask';
      const q = mk('div');
      q.textContent = 'A notificação de teste apareceu no seu computador?';
      ask.appendChild(q);
      const askActions = mk('div');
      askActions.className = 'np-actions';
      const yes = mk('button');
      yes.type = 'button';
      yes.className = 'np-primary';
      yes.textContent = 'Sim, apareceu';
      yes.addEventListener('click', (ev) => {
        ev.stopPropagation();
        GM_setValue(NOTIFY_CONFIRM_KEY, Date.now());
        notifyUi.asking = false;
        notifyUi.showTips = false;
        updateNotifyIndicator();
      });
      const no = mk('button');
      no.type = 'button';
      no.textContent = 'Não apareceu';
      no.addEventListener('click', (ev) => {
        ev.stopPropagation();
        GM_setValue(NOTIFY_CONFIRM_KEY, 0);
        notifyUi.asking = false;
        notifyUi.showTips = true;
        updateNotifyIndicator();
      });
      askActions.appendChild(yes);
      askActions.appendChild(no);
      ask.appendChild(askActions);
      body.appendChild(ask);
    }
    if (notifyUi.showTips) {
      const tips = mk('div');
      tips.className = 'np-ask';
      tips.innerHTML = '<div><b>O sistema está bloqueando as notificações do Chrome.</b> Verifique:</div>';
      const ul = mk('ul');
      ul.className = 'np-tips';
      const items = sitePermission() === 'extension'
        ? [
          'Windows: Configurações › Sistema › Notificações › "Google Chrome" ativado, e "Não perturbe" desligado.',
          'macOS: Ajustes do Sistema › Notificações › Google Chrome › Permitir notificações; modo Foco desligado.',
          'Depois de ajustar, clique em "Enviar notificação de teste" de novo.',
        ]
        : [
          'Clique no cadeado ao lado do endereço do site › Notificações › Permitir.',
          'Windows/macOS: permita notificações do Google Chrome nas configurações do sistema.',
          'Depois de ajustar, recarregue a página e teste de novo.',
        ];
      items.forEach((t) => {
        const li = mk('li');
        li.textContent = t;
        ul.appendChild(li);
      });
      tips.appendChild(ul);
      body.appendChild(tips);
    }
    pop.appendChild(body);
  }
  function toggleNotifyPopover(force) {
    try {
      const pop = gid('uhub-notify-pop');
      const isOpen = !!(pop && pop.classList.contains('uhub-open'));
      const shouldOpen = force !== undefined ? force : !isOpen;
      const b = gid('uhub-remind-btn');
      if (!shouldOpen) {
        closeSnoozeCal(false);
        if (pop) pop.classList.remove('uhub-open');
        if (b) b.setAttribute('aria-expanded', 'false');
        return;
      }
      toggleSettingsPanel(false);
      toggleMetaPopover(false);
      renderNotifyPopover();
      positionNotifyPopover();
      ensureNotifyPopover().classList.add('uhub-open');
      if (b) b.setAttribute('aria-expanded', 'true');
      const f1 = q1('#uhub-notify-pop .np2-item, #uhub-notify-pop .np2-link');
      if (f1) f1.focus({ preventScroll: true });
    } catch (e) { notifLog(e); }
  }
  async function runNotificationTest() {
    const perm = sitePermission();
    if (perm === 'default') {
      try { await Notification.requestPermission(); } catch {}
    }
    if (sitePermission() === 'denied') {
      notifyUi.asking = false;
      notifyUi.showTips = true;
      toggleSettingsPanel(true);
      updateNotifyIndicator();
      return;
    }
    notifyUi.lastTestAt = Date.now();
    sendSystemNotification(
      issueTitleForNotif() || 'Teste de notificação',
      'Se você está vendo isto, as notificações de comentários estão funcionando.',
      () => focusComment(null)
    );
    notifyUi.asking = true;
    notifyUi.showTips = false;
    toggleSettingsPanel(true);
    updateNotifyIndicator();
  }
  // Botao de alternar entre layout otimizado e o padrao do Jira na topbar (#uhub-settings-header-nav).
  // Ao desligar, desfaz o layout e mantem apenas este icone na topbar para poder reativar na aba atual.
  function onLayoutToggleClick(ev) {
    ev.preventDefault();
    ev.stopPropagation();
    if (state.applied) {
      state.userDisabled = true;
      resetLayout({ keepToggle: true });
      document.documentElement.classList.add('uhub-layout-off');
    } else {
      state.userDisabled = false;
      document.documentElement.classList.remove('uhub-layout-off');
      applyLayout();
    }
    syncLayoutToggle();
    refitHeader(true);
  }
  function buildLayoutToggle() {
    buildHeaderSettingsButton();
    syncLayoutToggle();
  }
  function syncLayoutToggle() {
    const btn = gid('uhub-layout-toggle');
    if (!btn) return;
    const on = !!state.applied;
    btn.classList.toggle('uhub-active', on);
    btn.setAttribute('aria-pressed', String(on));
    const icon = on ? ICON_LAYOUT_TOGGLE_ON : ICON_LAYOUT_TOGGLE_OFF;
    if (btn.innerHTML !== icon) btn.innerHTML = icon;
    const title = on
      ? 'Layout Enhanced ativado (clique para voltar ao layout padrão do Jira)'
      : 'Layout padrão do Jira (clique para ativar o Layout Enhanced)';
    if (btn.title !== title) {
      btn.title = title;
      btn.setAttribute('aria-label', title);
    }
  }
  // Nav lateral esquerda: recolhida por padrao, com botao pra reexpandir
  // Nav lateral do Jira: o estado real e o do proprio Jira (body.aui-sidebar-collapsed, que ele lembra entre
  // paginas). O botao aciona o toggle nativo do Jira e a nossa classe so acompanha; usar o "«" do Jira tambem
  // sincroniza. Ao mudar, as colunas sao recalculadas (a nav ocupa 56px recolhida ou ~280px aberta).
  function nativeNavCollapsed() { return document.body.classList.contains('aui-sidebar-collapsed'); }
  function setNavCollapsed(collapsed) {
    const root = document.documentElement;
    if (nativeNavCollapsed() !== collapsed) { const t = q1('#sidebar .aui-sidebar-toggle'); if (t) t.click(); }
    root.classList.toggle('uhub-nav-collapsed', collapsed);
    syncNavToggle();
  }
  function syncNavToggle() {
    const btn = gid('uhub-nav-toggle');
    const collapsed = document.documentElement.classList.contains('uhub-nav-collapsed');
    if (btn) {
      const html = collapsed ? ICON_NAV_EXPAND : ICON_NAV_COLLAPSE;
      if (btn.innerHTML !== html) btn.innerHTML = html;
      btn.title = collapsed ? 'Expandir a navegação lateral' : 'Recolher a navegação lateral';
    }
    if (state.applied) { applyResponsive(); positionNavToggle(); measureEdgeFix(); }
  }
  let navObserver = null;
  function buildNavToggle() {
    if (!navObserver) {
      // "«" nativo (ou atalho "[") mudou o estado: a nossa classe acompanha
      navObserver = new MutationObserver(() => {
        if (!state.applied) return;
        const n = nativeNavCollapsed();
        if (n !== document.documentElement.classList.contains('uhub-nav-collapsed')) {
          document.documentElement.classList.toggle('uhub-nav-collapsed', n);
          syncNavToggle();
        }
      });
      navObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
    if (gid('uhub-nav-toggle')) return;
    const btn = mk('button');
    btn.id = 'uhub-nav-toggle';
    btn.type = 'button';
    btn.addEventListener('click', () => setNavCollapsed(!document.documentElement.classList.contains('uhub-nav-collapsed')));
    document.body.appendChild(btn);
    syncNavToggle();
    positionNavToggle();
  }
  function positionNavToggle() {
    const btn = gid('uhub-nav-toggle');
    if (!btn) return;
    const collapsed = document.documentElement.classList.contains('uhub-nav-collapsed');
    // botao fixo: sempre logo abaixo da topbar (a conta antiga somava a rolagem e o botao subia 34 px depois de carregar)
    const hdr = gid('header');
    const top = `${hdr ? Math.round(hdr.getBoundingClientRect().height) + 8 : 64}px`;
    const left = collapsed ? `${NAV_COLLAPSED_WIDTH + 4}px` : '284px';
    if (btn.style.top !== top) btn.style.top = top;
    if (btn.style.left !== left) btn.style.left = left;
  }
  // Altura combinada da topbar do Jira (#header) + cabecalho da issue (header#stalker). A sidebar de
  // comentarios (e o painel de config) comecam exatamente onde esses dois terminam, para pertencer a mesma
  // hierarquia vertical das colunas de conteudo e metadados — nunca ao lado da topbar nem do cabecalho da
  // issue. Recalculada sempre que a altura desses elementos muda (titulo que quebra em 2 linhas,
  // redimensionamento).
  let headerResizeObserver = null;
  function measureHeaderHeight() {
    const topbar = gid('header');
    const stalker = q1('header#stalker');
    const topbarH = topbar ? topbar.getBoundingClientRect().height : 0;
    const stalkerH = stalker ? stalker.getBoundingClientRect().height : 0;
    const bar = stalker && stalker.querySelector('.command-bar, .ops-menus.aui-toolbar2');
    const floating = document.documentElement.classList.contains('uhub-float');
    const totalH = floating
      ? Math.round(topbarH + LAYOUT.floatTopOffset)
      : (bar && stalkerH)
        ? Math.round(topbarH + (bar.getBoundingClientRect().top - stalker.getBoundingClientRect().top))
        : Math.round(topbarH + stalkerH);
    document.documentElement.style.setProperty('--uhub-header-h', `${totalH}px`);
    document.documentElement.style.setProperty('--uhub-topbar-h', `${Math.round(topbarH)}px`);
    const sidebarHeader = gid('uhub-sidebar-header');
    const sidebarHeaderH = sidebarHeader ? sidebarHeader.getBoundingClientRect().height : 0;
    document.documentElement.style.setProperty('--uhub-sidebar-content-top', `${totalH + Math.round(sidebarHeaderH)}px`);
    if (sidebarHeaderH) document.documentElement.style.setProperty('--uhub-sidebar-header-h', `${Math.round(sidebarHeaderH)}px`);
  }
  // Correcao de subpixel/bordas do Jira: garante que o respiro entre as colunas e a coluna de comentarios seja
  // EXATAMENTE --uhub-col-gap. Medido e aplicado antes da pintura (sem salto visivel).
  function measureEdgeFix() {
    if (!document.documentElement.classList.contains('uhub-wide')) return;
    const root = document.documentElement;
    const gap = 24;
    const collapsed = root.classList.contains('uhub-comments-collapsed');
    const floating = root.classList.contains('uhub-float');
    const L = computeLayout();
    const off = L.off || 0;
    const fullW = root.classList.contains('uhub-narrow') || root.classList.contains('uhub-cstack');
    const panelW = collapsed ? 0 : L.chatW + gap;
    [['.issue-body-content', '--uhub-body-fix', fullW ? 0 : panelW], ['header#stalker', '--uhub-stalker-fix', panelW]].forEach(([sel, v, sidebarW]) => {
      const el = q1(sel);
      if (!el) return;
      const desiredRight = root.clientWidth - off - gap - sidebarW;
      const cur = parseFloat(root.style.getPropertyValue(v)) || 0;
      const delta = el.getBoundingClientRect().right - desiredRight;
      if (Math.abs(delta) >= 0.5 && Math.abs(cur + delta) < 40 + off) root.style.setProperty(v, `${Math.round((cur + delta) * 2) / 2}px`);
    });
  }
  // Ao mudar a largura da janela (ex.: passar de 3840px), recalcula colunas e folgas na hora
  window.addEventListener('resize', () => {
    try {
      cancelAnimationFrame(window.__uhubEdgeRaf);
      window.__uhubEdgeRaf = requestAnimationFrame(() => {
        try {
          if (!state.applied) return;
          applyResponsive();
          measureEdgeFix();
        } catch (e) { chatResizeLog(e); }
      });
    } catch (e) { chatResizeLog(e); }
  });
  // Faixa de metadados: vira 2 colunas assim que os itens deixam de caber em uma linha so
  function rmFit() {
    try {
      const strip = gid('uhub-review-meta');
      if (!strip || strip.hidden || !strip.getClientRects().length) return;
      if (strip.querySelector('.active')) return;
      const items = Array.from(strip.querySelectorAll('.rm-item')).filter((el) => el.getClientRects().length);
      if (items.length < 2) return;
      const had = strip.classList.contains('uhub-rm-two');
      if (had) strip.classList.remove('uhub-rm-two');
      const minBottom = Math.min(...items.map((el) => el.offsetTop + el.offsetHeight));
      const wrapped = items.some((el) => el.offsetTop >= minBottom - 1);
      if (wrapped) strip.classList.add('uhub-rm-two');
    } catch (e) { chatResizeLog(e); }
  }
  window.addEventListener('resize', () => { try { requestAnimationFrame(rmFit); } catch (e) { chatResizeLog(e); } });
  setInterval(() => { try { if (!document.hidden) rmFit(); } catch (e) { chatResizeLog(e); } }, 600);
  // Faixa: observada desde que e criada. Mudou o conteudo (campo preenchido, avatar, valor trocado pelo Jira) ou o tamanho -> decide 1 linha ou 2 colunas na hora, antes da tela ser desenhada. Nao observa a classe da faixa (o proprio rmFit a troca: entraria em ciclo)
  const rmFitWatch = { el: null, mo: null, ro: null };
  function rmFitAttach() {
    try {
      const s = gid('uhub-review-meta');
      if (!s || s === rmFitWatch.el) return;
      rmFitWatch.el = s;
      if (rmFitWatch.mo) rmFitWatch.mo.disconnect();
      if (rmFitWatch.ro) rmFitWatch.ro.disconnect();
      rmFitWatch.mo = new MutationObserver(() => { try { rmFit(); } catch (e) { chatResizeLog(e); } });
      rmFitWatch.mo.observe(s, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
      if (typeof ResizeObserver === 'function') {
        rmFitWatch.ro = new ResizeObserver(() => { try { rmFit(); } catch (e) { chatResizeLog(e); } });
        rmFitWatch.ro.observe(s);
      }
      rmFit();
    } catch (e) { chatResizeLog(e); }
  }
  try { new MutationObserver(rmFitAttach).observe(document.documentElement, { childList: true, subtree: true }); } catch (e) { chatResizeLog(e); }
  function watchHeaderHeight() {
    measureHeaderHeight();
    measureEdgeFix();
    if (typeof ResizeObserver === 'undefined') return;
    if (headerResizeObserver) headerResizeObserver.disconnect();
    headerResizeObserver = new ResizeObserver(() => { measureHeaderHeight(); measureEdgeFix(); });
    const topbar = gid('header');
    const stalker = q1('header#stalker');
    const sidebarHeader = gid('uhub-sidebar-header');
    if (topbar) headerResizeObserver.observe(topbar);
    if (stalker) headerResizeObserver.observe(stalker);
    if (sidebarHeader) headerResizeObserver.observe(sidebarHeader);
  }
  function unwatchHeaderHeight() {
    if (headerResizeObserver) {
      headerResizeObserver.disconnect();
      headerResizeObserver = null;
    }
  }
  // Altura do #addcomment "pinado" (que agora e fixed, fora do fluxo normal), para que a lista de comentarios
  // que rola por baixo dele nunca fique escondida atras. Recalculada sempre que o formulario expande/recolhe (o
  // usuario clica para comentar, abre a toolbar do TinyMCE, etc).
  let addCommentResizeObserver = null;
  function measureAddCommentHeight() {
    const addComment = gid('addcomment');
    acPhSync();
    const h = addComment ? Math.round(addComment.getBoundingClientRect().height) : 0;
    // aberto: altura propria (--uhub-ac-live-h); o CSS escolhe entre aberta e fechada pela classe, entao fechar/enviar nao espera esta medida
    if (addComment && addComment.classList.contains('uhub-ac-open') && (addComment.classList.contains('active') || !addComment.classList.contains('uhub-ac-live'))) {
      document.documentElement.style.setProperty('--uhub-ac-live-h', `${h}px`);
      placeMyAvatar();
      return;
    }
    document.documentElement.style.setProperty('--uhub-addcomment-h', `${h}px`);
    // campo pronto e vazio: guarda a altura para reservar o espaco certo na proxima abertura
    try { if (addComment && !addComment.classList.contains('uhub-ac-pre')) acSaveH(addComment); } catch (e) { acPreLog(e); }
    placeMyAvatar();
  }
  // ---------- Sua foto ao lado do novo comentario ----------
  const MY_AVATAR_SIZE = 32;
  function myAvatarSrc() {
    const img = q1('#header-details-user-fullname img, #user-options img');
    let src = img ? (img.currentSrc || img.getAttribute('src') || '') : '';
    if (img && (!src || /^data:image\/svg/.test(src))) {
      const m = /url\(["']?([^"')]+)["']?\)/.exec(getComputedStyle(img).backgroundImage || '');
      if (m) src = m[1];
    }
    return /^https?:|^\//.test(src) ? src.replace(/([?&]size=)(xsmall|small)\b/, '$1medium') : src;
  }
  function placeMyAvatar() {
    const ac = gid('addcomment');
    let av = ac && ac.querySelector(':scope > .uhub-me-avatar');
    if (!ac || !state.applied || !ac.classList.contains('uhub-pinned-footer')) { if (av) av.remove(); return; }
    const src = myAvatarSrc();
    if (!src) { if (av) av.remove(); return; }
    if (!av) {
      av = mk('img');
      av.className = 'uhub-me-avatar';
      av.alt = '';
      av.decoding = 'async';
      av.addEventListener('error', () => {
        const orig = (q1('#header-details-user-fullname img') || {}).src;
        if (orig && av.src !== orig) av.src = orig; else av.remove();
      });
      ac.appendChild(av);
    }
    if (av.getAttribute('src') !== src && !av.dataset.fallback) av.setAttribute('src', src);
    const name = (q1('meta[name="ajs-remote-user-fullname"]') || {}).content || '';
    const title = name ? `Comentando como ${name}` : 'Seu comentário';
    if (av.title !== title) av.title = title;
    const box = ['#addcomment form .jira-wikifield', '#addcomment form .wiki-edit', '#addcomment #footer-comment-button', '#addcomment form']
      .map((q) => q1(q)).find((e) => e && e.getBoundingClientRect().width > 0);
    const inner = gid('addcomment-inner') || ac;
    if (!box) { av.hidden = true; return; }
    const ar = ac.getBoundingClientRect();
    const br = box.getBoundingClientRect();
    const ir = inner.getBoundingClientRect();
    const free = br.left - ir.left;
    if (free < MY_AVATAR_SIZE + 8) { av.hidden = true; return; }
    av.hidden = false;
    const left = `${Math.round(ir.left - ar.left - ac.clientLeft + ac.scrollLeft + (free - MY_AVATAR_SIZE) / 2)}px`;
    const top = `${Math.round(br.top - ar.top - ac.clientTop + ac.scrollTop + Math.max(0, (Math.min(br.height, 42) - MY_AVATAR_SIZE) / 2))}px`;
    if (av.style.left !== left) av.style.left = left;
    if (av.style.top !== top) av.style.top = top;
  }
  function watchAddCommentHeight() {
    measureAddCommentHeight();
    if (typeof ResizeObserver === 'undefined') return;
    if (addCommentResizeObserver) addCommentResizeObserver.disconnect();
    const addComment = gid('addcomment');
    if (!addComment) return;
    addCommentResizeObserver = new ResizeObserver(() => measureAddCommentHeight());
    addCommentResizeObserver.observe(addComment);
  }
  function unwatchAddCommentHeight() {
    if (addCommentResizeObserver) {
      addCommentResizeObserver.disconnect();
      addCommentResizeObserver = null;
    }
  }
  // Reconciliacao permanente. Ao enviar um comentario (e em outras acoes), o Jira recarrega a issue via AJAX e
  // RECRIA #activitymodule, #addcomment e o cabecalho na posicao original, descartando nossa organizacao. Este
  // observador detecta essas reconstrucoes e reorganiza na hora: move a lista nova para a coluna de
  // comentarios, descarta a copia antiga, re-fixa o campo de comentario e volta a medir as alturas.
  let reconcileObserver = null;
  let reconcileScheduled = false;
  let observedStalker = null;
  let observedAddComment = null;
  function reconcileLayout() {
    reconcileScheduled = false;
    if (!state.applied) return;
    placeSidebar();
    const scrollArea = gid('uhub-sidebar-scroll');
    if (!scrollArea) return;
    const outside = [...qa('#activitymodule')]
      .filter((m) => !scrollArea.contains(m));
    if (outside.length) {
      const fresh = outside[outside.length - 1];
      scrollArea.querySelectorAll('#activitymodule').forEach((old) => old.remove());
      outside.forEach((m) => { if (m !== fresh) m.remove(); });
      scrollArea.appendChild(fresh);
      rememberDomComments();
    }
    qa('#addcomment').forEach((el) => {
      if (!el.classList.contains('uhub-pinned-footer')) el.classList.add('uhub-pinned-footer');
    });
    buildHeaderSettingsButton();
    watchTopbar();
    enforceActivityOrder({ keepPosition: true });
    syncStatusNudge();
    syncStatusColor();
    decorateCopyButtons();
    decorateReplyButtons();
    placeDetailsInSidebar();
    placeAttachments();
    decorateAttachments();
    renderDueChip();
    placeMyAvatar();
    acPhSync();
    styleDescriptionEditors();
    revealOwnNewComment();
    scrollToNewestOnOpen();
    renderWaiting();
    acPreKick();
    ecVeilKick();
    ieSync();
    if (!gid('uhub-watch-btn')) buildToolbarActions();
    const stalker = q1('header#stalker');
    if (stalker !== observedStalker) {
      observedStalker = stalker;
      watchHeaderHeight();
    }
    const addComment = gid('addcomment');
    if (addComment !== observedAddComment) {
      observedAddComment = addComment;
      watchAddCommentHeight();
    }
  }
  function scheduleReconcile() {
    if (reconcileScheduled) return;
    reconcileScheduled = true;
    requestAnimationFrame(reconcileLayout);
  }
  function startReconcileObserver() {
    if (reconcileObserver) return;
    observedStalker = q1('header#stalker');
    observedAddComment = gid('addcomment');
    reconcileObserver = new MutationObserver((recs) => {
      try {
        const skip = '#uhub-beta-viewer, #uhub-settings-panel, #uhub-notify-pop, #uhub-refresh-toast, .uhub-ie';
        for (const r of recs) {
          const t = r.target;
          const el = t && (t.nodeType === 1 ? t : t.parentElement);
          if (!el || !el.closest || !el.closest(skip)) { scheduleReconcile(); return; }
        }
      } catch (e) { chatResizeLog(e); scheduleReconcile(); }
    });
    reconcileObserver.observe(document.body, { childList: true, subtree: true });
  }
  function stopReconcileObserver() {
    if (reconcileObserver) {
      reconcileObserver.disconnect();
      reconcileObserver = null;
    }
  }
  // Sobreposicoes do Jira (visualizador de anexos, dialogos com fundo escurecido etc.). Algumas usam z-index
  // menor que o das nossas camadas fixas, ou ficam dentro de um conteiner com camada baixa, e acabavam abaixo
  // da coluna de comentarios. Detectamos qualquer sobreposicao de tela cheia aberta e, enquanto ela existir,
  // baixamos a base de camadas do script (--uhub-z) para ficar abaixo dela. Ao fechar, volta ao normal.
  const UHUB_Z_DEFAULT = 500;
  const UHUB_Z_SPAN = 201;
  const OUR_SELECTORS = '#uhub-sidebar, #addcomment, #uhub-settings-panel, #uhub-notify-pop, #uhub-nav-toggle, #uhub-refresh-toast, #uhub-beta-viewer, html.uhub-meta-open #viewissuesidebar';
  let overlayObserver = null;
  let overlayScheduled = false;
  function isOurs(el) {
    return !!(el && el.closest && el.closest(OUR_SELECTORS));
  }
  function findOpenOverlay() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const points = [[w * 0.03, h * 0.5], [w * 0.3, h * 0.97], [w * 0.5, h * 0.5]];
    for (const [x, y] of points) {
      let el = document.elementFromPoint(x, y);
      while (el && el !== document.body && el !== document.documentElement) {
        if (!isOurs(el)) {
          const cs = getComputedStyle(el);
          if (cs.position === 'fixed' || cs.position === 'absolute') {
            const r = el.getBoundingClientRect();
            const coversViewport = r.width >= w * 0.9 && r.height >= h * 0.9;
            const isPageWrapper = el.querySelector('#issue-content, #header, #uhub-sidebar');
            if (coversViewport && !isPageWrapper) return el;
          }
        }
        el = el.parentElement;
      }
    }
    return null;
  }
  // z-index efetivo da sobreposicao no nivel da pagina: o do ancestral posicionado mais externo que define
  // z-index (ou o proprio elemento).
  function effectiveRootZ(el) {
    let z = 0;
    for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.position !== 'static' && cs.zIndex !== 'auto') {
        const v = parseInt(cs.zIndex, 10);
        if (!Number.isNaN(v)) z = v;
      }
    }
    return z;
  }
  function updateOverlayLayering() {
    overlayScheduled = false;
    if (!state.applied) return;
    const overlay = findOpenOverlay();
    let base = UHUB_Z_DEFAULT;
    let floor = -100000;
    let compress = false;
    if (overlay) {
      const rootZ = effectiveRootZ(overlay);
      if (rootZ > UHUB_Z_SPAN) {
        base = Math.min(UHUB_Z_DEFAULT, rootZ - UHUB_Z_SPAN);
      } else if (rootZ >= 1) {
        base = -100000;
        floor = 0;
        compress = true;
      } else {
        base = rootZ - UHUB_Z_SPAN;
      }
    }
    const root = document.documentElement;
    if (root.style.getPropertyValue('--uhub-z') !== String(base)) root.style.setProperty('--uhub-z', String(base));
    if (root.style.getPropertyValue('--uhub-z-floor') !== String(floor)) root.style.setProperty('--uhub-z-floor', String(floor));
    root.classList.toggle('uhub-overlay-open', !!overlay);
    root.classList.toggle('uhub-overlay-compress', compress);
  }
  function scheduleOverlayCheck() {
    if (overlayScheduled) return;
    overlayScheduled = true;
    requestAnimationFrame(updateOverlayLayering);
  }
  function onOverlayMutations(records) {
    try {
      if (onOverlayMutations.t) return;
      for (const r of records) {
        if (!isOurs(r.target)) {
          onOverlayMutations.t = setTimeout(() => { onOverlayMutations.t = 0; scheduleOverlayCheck(); }, 120);
          return;
        }
      }
    } catch (e) { chatResizeLog(e); }
  }
  function onAnyClickForOverlay() {
    scheduleOverlayCheck();
    setTimeout(scheduleOverlayCheck, 150);
    setTimeout(scheduleOverlayCheck, 500);
  }
  function startOverlayWatcher() {
    if (overlayObserver) return;
    overlayObserver = new MutationObserver(onOverlayMutations);
    overlayObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'aria-hidden', 'hidden', 'open'],
    });
    document.addEventListener('click', onAnyClickForOverlay, true);
    document.addEventListener('keydown', onAnyClickForOverlay, true);
    updateOverlayLayering();
  }
  function stopOverlayWatcher() {
    if (overlayObserver) {
      overlayObserver.disconnect();
      overlayObserver = null;
    }
    document.removeEventListener('click', onAnyClickForOverlay, true);
    document.removeEventListener('keydown', onAnyClickForOverlay, true);
    document.documentElement.style.removeProperty('--uhub-z');
    document.documentElement.style.removeProperty('--uhub-z-floor');
    document.documentElement.classList.remove('uhub-overlay-open', 'uhub-overlay-compress');
  }
  // Edicao inline estavel nos Detalhes do Item. No modo de edicao o Jira troca o valor por um campo de
  // formulario com largura propria; no layout compacto (flex-wrap) isso fazia o item quebrar para a linha de
  // baixo. No instante do clique (antes do Jira trocar o conteudo) guardamos a largura atual do item e a
  // mantemos ate a edicao terminar.
  const frozen = new Map();
  function unfreezeItem(li) {
    const f = frozen.get(li);
    if (!f) return;
    frozen.delete(li);
    if (f.observer) f.observer.disconnect();
    clearTimeout(f.timer);
    li.classList.remove('uhub-edit-frozen');
    li.style.removeProperty('width');
    if (f.value) {
      f.value.classList.remove('uhub-edit-frozen-value');
      f.value.style.removeProperty('--uhub-frozen-w');
      f.value.style.removeProperty('--uhub-frozen-h');
    }
  }
  function unfreezeAll() {
    [...frozen.keys()].forEach(unfreezeItem);
  }
  function freezeEditableItem(value) {
    const li = value.closest('#issuedetails > li');
    if (!li || frozen.has(li)) return;
    const w = li.getBoundingClientRect().width;
    const vr = value.getBoundingClientRect();
    const vw = vr.width;
    if (!vw) return;
    value.style.setProperty('--uhub-frozen-h', `${vr.height}px`);
    li.style.setProperty('width', `${w}px`, 'important');
    value.style.setProperty('--uhub-frozen-w', `${vw}px`);
    value.classList.add('uhub-edit-frozen-value');
    li.classList.add('uhub-edit-frozen');
    const f = { value, observer: null, timer: null };
    frozen.set(li, f);
    f.observer = new MutationObserver(() => {
      if (!li.isConnected || !value.isConnected || !value.classList.contains('active')) unfreezeItem(li);
    });
    f.observer.observe(value, { attributes: true, attributeFilter: ['class'] });
    f.timer = setTimeout(() => {
      if (!value.isConnected || !value.classList.contains('active')) unfreezeItem(li);
    }, 1500);
  }
  function onDetailsEditIntent(ev) {
    if (!state.applied) return;
    if (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ') return;
    const t = ev.target;
    const value = t && t.closest && t.closest('#issuedetails .editable-field');
    if (!value || value.classList.contains('active')) return;
    freezeEditableItem(value);
  }
  function startDetailsEditGuard() {
    document.addEventListener('pointerdown', onDetailsEditIntent, true);
    document.addEventListener('keydown', onDetailsEditIntent, true);
  }
  function stopDetailsEditGuard() {
    document.removeEventListener('pointerdown', onDetailsEditIntent, true);
    document.removeEventListener('keydown', onDetailsEditIntent, true);
    unfreezeAll();
  }
  // Campo de comentario: operacoes seguras sobre o editor do Jira. O editor tem dois modos (abas Visual/Texto).
  // Em ambos, o <textarea id=comment> guarda o texto em wiki markup ([~usuario], [texto|url], [^anexo]) — e ele
  // que e enviado. Para inserir/restaurar conteudo sem quebrar mencoes, links e anexos: - modo Texto:
  // escrevemos o wiki markup direto no textarea; - modo Visual: inserimos a mencao no editor exatamente no
  // formato que o Jira gera e CONFERIMOS se o Jira a converteu para [~usuario]; se nao, desfazemos e usamos o
  // proprio conversor do Jira (Texto -> edita -> Visual). O rascunho e restaurado sempre por esse caminho
  // oficial. As operacoes sao enfileiradas (varios cliques em sequencia nao se atropelam).
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(cond, timeout = 6000, step = 50) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      try {
        const v = cond();
        if (v) return v;
      } catch {}
      await sleep(step);
    }
    return null;
  }
  let editorQueue = Promise.resolve();
  function enqueueEditorOp(fn) {
    const run = editorQueue.then(fn);
    editorQueue = run.catch((err) => console.warn('[Jira layout] editor de comentário:', err));
    return run;
  }
  function normWiki(v) {
    return String(v || '').replace(/\u00a0/g, ' ').replace(/[ \t]+$/gm, '').trim();
  }
  function acEl() { return gid('addcomment'); }
  function acTextarea() { const a = acEl(); return a && a.querySelector('textarea#comment'); }
  function acIsOpen() { const a = acEl(); return !!(a && a.classList.contains('active') && acTextarea()); }
  function acMode() {
    const a = acEl();
    const sel = a && a.querySelector('.editor-toggle-tabs li.aui-nav-selected[data-mode]');
    if (sel) return sel.getAttribute('data-mode');
    const ta = acTextarea();
    return ta && ta.getAttribute('data-rich-editor-active') === 'true' ? 'wysiwyg' : 'source';
  }
  function acIframe() {
    const a = acEl();
    return a && a.querySelector('.rte-container iframe, iframe[id^="mce_"]');
  }
  function acEditorBody() {
    const f = acIframe();
    try {
      const d = f && (f.contentDocument || (f.contentWindow && f.contentWindow.document));
      return (d && d.body) || null;
    } catch (e) { return null; }
  }
  function acEditorReady() {
    if (!acIsOpen()) return false;
    const a = acEl();
    const ta = acTextarea();
    if (!ta || ta.disabled) return false;
    const hasRichShell = !!(a && a.querySelector('rich-editor, .editor-toggle-tabs, .jira-wikifield'));
    if (!hasRichShell) return true;
    const sel = a.querySelector('.editor-toggle-tabs li.aui-nav-selected[data-mode]');
    const richAttr = ta.getAttribute('data-rich-editor-active');
    const wikiInit = ta.classList.contains('wiki-editor-initialised') || ta.classList.contains('wiki-edit-wrapped');
    if (!sel && richAttr === null && !wikiInit) return false;
    if (acMode() === 'source') {
      return richAttr === null || richAttr === 'false';
    }
    if (richAttr !== null && richAttr !== 'true') return false;
    const body = acEditorBody();
    if (!body) return false;
    const tm = pageWin().tinymce;
    if (tm && typeof tm.get === 'function') {
      const ed = tinyEditor();
      if (!ed || ed.initialized === false) return false;
    }
    return true;
  }
  function tinyEditor() {
    try {
      const tm = pageWin().tinymce;
      if (!tm || typeof tm.get !== 'function') return null;
      const rich = acEl() && acEl().querySelector('rich-editor[id]');
      const ed = rich ? tm.get(rich.id) : null;
      if (ed) return ed;
      const act = tm.activeEditor;
      if (act && typeof act.getElement === 'function' && acEl().contains(act.getElement())) return act;
    } catch {}
    return null;
  }
  function findCommentTrigger() {
    return gid('footer-comment-button')
      || q1('#addcomment .mod-footer a, #addcomment .mod-footer button, #addcomment .inline-comment')
      || gid('comment-issue')
      || q1('.issueaction-comment-issue.inline-comment');
  }
  async function openCommentForm() {
    if (acEditorReady()) return true;
    if (!acIsOpen()) {
      const b = findCommentTrigger();
      if (!b) return false;
      b.click();
    }
    let ok = await waitFor(acEditorReady, 8000);
    if (!ok && !acIsOpen()) {
      const fallback = gid('comment-issue') || q1('.issueaction-comment-issue.inline-comment');
      if (fallback) {
        fallback.click();
        ok = await waitFor(acEditorReady, 4000);
      }
    }
    if (ok) watchEditorKeys();
    return !!ok;
  }
  // Pagina isolada de comentario (AddComment!default.jspa): o link por tras de "Adicione um comentario..." so abre
  // o campo na propria issue quando o Jira ja ligou o ouvinte dele. Clique (ou envio) antes disso seguia o link e
  // trocava de pagina. Este ouvinte roda por ultimo (window, fase de bolha): se o Jira nao tratou, barra a troca de
  // pagina e repete ate o Jira assumir. Ctrl/Cmd/clique do meio seguem o comportamento normal.
  const AC_PAGE_RE = /\/secure\/AddComment(?:!default)?\.jspa/i;
  const acNav = { tries: 0, timer: 0, at: 0 };
  function acNavGuard(ev) {
    try {
      if (!state.applied || ev.defaultPrevented) return;
      const isSubmit = ev.type === 'submit';
      if (!isSubmit && (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey)) return;
      const t = ev.target;
      const el = isSubmit ? t : (t && t.closest ? t.closest('a[href]') : null);
      if (!el || !el.getAttribute) return;
      const url = (isSubmit ? el.getAttribute('action') : el.getAttribute('href')) || '';
      if (!AC_PAGE_RE.test(url)) return;
      ev.preventDefault();
      const now = Date.now();
      if (now - acNav.at > 10000) acNav.tries = 0;
      acNav.at = now;
      acNav.tries += 1;
      const info = { kind: 'ac-page-blocked', how: ev.type, by: ev.isTrusted ? 'pessoa' : 'script', el: `${el.tagName.toLowerCase()}#${el.id || ''}`, ready: document.readyState, ms: Math.round(performance.now()), open: acIsOpen(), live: !!(acEl() && acEl().classList.contains('uhub-ac-live')) };
      // so a primeira tentativa de cada sequencia vai para o diagnostico (nao enche o historico)
      if (acNav.tries === 1) diag(info);
      clearTimeout(acNav.timer);
      if (acNav.tries > 15) {
        diag({ ...info, result: 'desistiu' });
        if (ev.isTrusted || isSubmit) showToast('O Jira ainda está carregando. Tente de novo em instantes', 3000);
        return;
      }
      if (ev.isTrusted && acNav.tries === 1) showToast(isSubmit ? 'Enviando…' : 'Abrindo o campo de comentário…', 1500);
      acNav.timer = setTimeout(() => {
        try {
          if (!state.applied || !el.isConnected) return;
          if (isSubmit) {
            if (typeof el.requestSubmit === 'function') el.requestSubmit();
            else { const sb = gid('issue-comment-add-submit'); if (sb && el.contains(sb)) sb.click(); }
          } else if (!acIsOpen()) el.click();
        } catch (e) { acPreLog(e); }
      }, 400);
    } catch (e) { acPreLog(e); }
  }
  try {
    window.addEventListener('click', acNavGuard, false);
    window.addEventListener('submit', acNavGuard, false);
  } catch (e) { acPreLog(e); }
  async function setEditorMode(mode) {
    if (acMode() === mode) return true;
    const btn = acEl() && acEl().querySelector(`.editor-toggle-tabs li[data-mode="${mode}"] button`);
    if (!btn) return false;
    btn.click();
    const ok = await waitFor(() => acMode() === mode && (mode === 'source' || acEditorReady()), 6000);
    await sleep(mode === 'wysiwyg' ? 250 : 80);
    return !!ok;
  }
  function writeSourceText(text) {
    const ta = acTextarea();
    if (!ta) return false;
    ta.value = text;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
    ta.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  // Troca todo o conteudo pelo wiki markup informado, pelo conversor do Jira
  async function replaceCommentWiki(wiki) {
    veilEditor(true);
    try {
      return await replaceCommentWikiInner(wiki);
    } finally {
      veilEditor(false);
    }
  }
  async function replaceCommentWikiInner(wiki) {
    const prev = acMode();
    if (prev === 'wysiwyg' && !(await setEditorMode('source'))) return false;
    writeSourceText(wiki);
    if (prev === 'wysiwyg') {
      await setEditorMode('wysiwyg');
      if (normWiki(wiki)) await waitFor(() => { const b = acEditorBody(); return b && cleanText(b.textContent); }, 4000);
    }
    return true;
  }
  // Uma "referencia" inserida no comentario: mencao a pessoa ([~usuario]) ou link de anexo ([^arquivo]). Mesmo
  // motor robusto para as duas.
  function asRef(r) {
    return typeof r === 'string' ? { kind: 'mention', user: r, display: r } : r;
  }
  // Nome de arquivo com [ ] | { } quebra o [^arquivo] do Jira: nesses casos cita como link normal
  // [nome|url-do-anexo] (o nome troca [] por ())
  function attNeedsUrlLink(r) { return /[[\]|{}]/.test(r.file); }
  function attAbsUrl(r) {
    return new URL(r.href, location.origin).href.replace(/\[/g, '%5B').replace(/\]/g, '%5D').replace(/\|/g, '%7C');
  }
  function attSafeLabel(r) {
    return r.file.replace(/[[{]/g, '(').replace(/[\]}]/g, ')').replace(/\|/g, '-');
  }
  function refWiki(r) {
    r = asRef(r);
    if (r.kind === 'attachment') return attNeedsUrlLink(r) ? `[${attSafeLabel(r)}|${attAbsUrl(r)}]` : `[^${r.file}]`;
    return `[~${r.user}]`;
  }
  function refLabel(r) {
    r = asRef(r);
    return r.kind === 'attachment' ? r.file : r.display;
  }
  function hasMention(wiki, user) {
    return normWiki(wiki).toLowerCase().includes(refWiki(user).toLowerCase());
  }
  // Insere a referencia no fim do texto (usado so no caminho reserva)
  function addMentionToWiki(wiki, user) {
    if (hasMention(wiki, user)) return wiki;
    const text = String(wiki || '').replace(/[ \t\u00a0]+$/, '');
    return `${text}${text ? ' ' : ''}${refWiki(user)} `;
  }
  // Insere a referencia onde esta o cursor do campo em modo Texto Espacos ao redor da referencia sem quebrar a
  // marcacao do Jira: nada de espaco antes do fecho de *negrito*, _italico_ etc. nem depois da abertura.
  const WIKI_MARK = '*_+^~-?';
  function wikiSpaceBefore(before) {
    if (!before || /[\s\u00a0]$/.test(before)) return '';
    const last = before.slice(-1);
    const prev = before.slice(-2, -1);
    if (WIKI_MARK.includes(last) && (!prev || /[\s\u00a0([{]/.test(prev))) return '';
    return ' ';
  }
  function wikiSpaceAfter(after) {
    if (/^[\s\u00a0]/.test(after)) return '';
    const first = after.charAt(0);
    const next = after.charAt(1);
    if (first && WIKI_MARK.includes(first) && (!next || /[\s\u00a0.,;:!?)\]}]/.test(next))) return '';
    return ' ';
  }
  // Posicao segura no wiki: nunca dentro de [mencao], [link|url], [^anexo] ou !imagem!; se o campo nunca
  // recebeu o cursor, vai para o fim.
  function safeWikiCaret(v, pos) {
    pos = Math.max(0, Math.min(v.length, pos));
    const lineStart = v.lastIndexOf('\n', pos - 1) + 1;
    let lineEnd = v.indexOf('\n', pos);
    if (lineEnd < 0) lineEnd = v.length;
    const line = v.slice(lineStart, lineEnd);
    const rel = pos - lineStart;
    const re = /\[[^\[\]\n]*\]|![^!\s][^!\n]*!/g;
    let m;
    while ((m = re.exec(line))) {
      if (rel > m.index && rel < m.index + m[0].length) return lineStart + m.index + m[0].length;
    }
    return pos;
  }
  function insertMentionAtCaret(ta, user) {
    const v = ta.value;
    const touched = caretIsReal(ta);
    let start = touched && typeof ta.selectionStart === 'number' ? ta.selectionStart : v.length;
    let end = touched && typeof ta.selectionEnd === 'number' ? ta.selectionEnd : start;
    start = safeWikiCaret(v, Math.max(start, end));
    end = start;
    const before = v.slice(0, start);
    const after = v.slice(end);
    const pre = wikiSpaceBefore(before);
    const post = wikiSpaceAfter(after);
    const ins = `${pre}${refWiki(user)}${post}`;
    writeSourceText(before + ins + after);
    const caret = before.length + ins.length;
    try {
      ta.focus();
      ta.setSelectionRange(caret, caret);
    } catch {}
    markCaret(ta);
  }
  // Lembra que o cursor do campo Texto e "de verdade" (voce clicou/digitou)
  function markCaret(ta) {
    if (!ta) return;
    ta.dataset.uhubCaret = '1';
    ta.dataset.uhubCaretLen = String(ta.value.length);
  }
  function caretIsReal(ta) {
    return ta.dataset.uhubCaret === '1' && ta.dataset.uhubCaretLen === String(ta.value.length);
  }
  ['mouseup', 'keyup', 'input'].forEach((t) => document.addEventListener(t, (ev) => {
    const ta = ev.target;
    if (ta && ta.id === 'comment' && ta.tagName === 'TEXTAREA' && ta.closest && ta.closest('#addcomment') && ev.isTrusted) markCaret(ta);
  }, true));
  function profileHref(user) {
    const ctx = (q1('meta[name="ajs-context-path"]') || {}).content || '';
    return `${ctx}/secure/ViewProfile.jspa?name=${encodeURIComponent(user)}`;
  }
  // Mencao (Responder) — motor robusto 1. Espera o editor "assentar" (logo apos abrir, o Jira ainda reescreve o
  // conteudo; inserir antes disso fazia a mencao sumir). 2. Caminho rapido e invisivel: insere a mencao no
  // cursor PELO PROPRIO EDITOR (API do TinyMCE ou edicao nativa do navegador), no mesmo HTML que o Jira gera ao
  // digitar @. 3. Conferencia dupla e tardia (~0,9 s): a mencao precisa estar no texto que sera enviado
  // ([~usuario]) E na tela. So entao conta como feita. 4. Se falhar: caminho garantido pelo conversor do Jira
  // (marca no cursor, Texto -> troca pela mencao -> Visual), com o editor "velado" para nao piscar. 5. Vigia
  // por 4 s: se o editor apagar a mencao depois, refaz sozinho. Tudo fica registrado no diagnostico (Ajustes ->
  // Copiar diagnostico).
  const DIAG_KEY = 'uhub-diag';
  function diag(entry) {
    try {
      let list = [];
      try { list = JSON.parse(GM_getValue(DIAG_KEY, '[]')) || []; } catch (e) { list = []; }
      list.push({ t: new Date().toISOString(), issue: state.issueKey, ...entry });
      if (list.length > 60) list = list.slice(-60);
      GM_setValue(DIAG_KEY, JSON.stringify(list));
    } catch {}
  }

  // ---------- Gravador temporario: area de soltar e envio de anexos ---------- So mede e registra no
  // diagnostico, nao muda nada na tela. Grava ~25 s apos o carregamento e 20 s depois de soltar/escolher
  // arquivos: quando a area de soltar (issue-drop-zone__target) aparece e o HTML dela, os saltos de layout
  // perto dos anexos e a estrutura do anexo enquanto sobe. Remover depois de validar.
  function attRecLog(e) { try { diag({ kind: 'att-rec', err: String((e && e.message) || e) }); } catch {} }
  const attRec = { until: 0, t0: 0, cap: { node: 0, shift: 0, sb: 0 }, mo: null, po: null, timer: 0, upload: false, seen: new WeakSet() };
  // Gravador desligado (medicao concluida). true = liga de novo para uma nova investigacao
  const ATT_REC_ON = false;
  function attRecRect(el) {
    try {
      if (!el || !el.getBoundingClientRect) return null;
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    } catch (e) { return null; }
  }
  function attRecDesc(el) {
    try {
      if (!el || el.nodeType !== 1) return el && el.nodeName ? el.nodeName : null;
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 4).join('.') : '';
      return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls ? '.' + cls : ''}`;
    } catch (e) { return null; }
  }
  // HTML resumido: sem base64 e, na lista de anexos, so o primeiro item
  function attRecHtml(el, trim) {
    try {
      if (!el) return null;
      let c = el;
      if (trim) {
        c = el.cloneNode(true);
        const l = c.querySelector('#attachment_thumbnails');
        if (l) while (l.children.length > 1) l.lastElementChild.remove();
      }
      return String(c.outerHTML || '').replace(/data:[^"')\s]{40,}/g, 'data:…').replace(/\s{2,}/g, ' ').slice(0, 2500);
    } catch (e) { return null; }
  }
  function attRecPut(kind, data) {
    try {
      if (!ATT_REC_ON) return;
      const k = kind === 'shift' ? 'shift' : (kind === 'sidebar' ? 'sb' : 'node');
      if (attRec.cap[k] >= 30) return;
      attRec.cap[k] += 1;
      const now = performance.now();
      diag({ kind: `att-rec-${kind}`, ms: Math.round(now), since: Math.round(now - attRec.t0), upload: attRec.upload, amRect: attRecRect(gid('attachmentmodule')), hasTarget: !!q1('#attachmentmodule .issue-drop-zone__target'), ...data });
    } catch (e) { attRecLog(e); }
  }
  function attRecSnap(why) {
    try {
      const zone = q1('#attachmentmodule .issue-drop-zone') || gid('attachmentmodule');
      // medidas reais da area de soltar antes e depois do Jira monta-la (para reservar o espaco so com CSS)
      const cssOf = (el) => {
        if (!el) return null;
        const cs = getComputedStyle(el);
        return { cls: typeof el.className === 'string' ? el.className.slice(0, 80) : '', rect: attRecRect(el), pad: cs.padding, bor: cs.borderWidth, borStyle: cs.borderStyle, borColor: cs.borderColor, rad: cs.borderRadius, mar: cs.margin, minH: cs.minHeight, h: cs.height, bs: cs.boxSizing, disp: cs.display, bg: cs.backgroundColor };
      };
      const css = { mod: cssOf(q1('#attachmentmodule > .mod-content')), dz: cssOf(q1('#attachmentmodule [duitype$="AttachmentsDropZone"]')), target: cssOf(q1('#attachmentmodule .issue-drop-zone__target')), text: cssOf(q1('#attachmentmodule .issue-drop-zone__text')), list: cssOf(gid('attachment_thumbnails')) };
      attRecPut('snap', { why, zone: attRecHtml(zone, true), zoneRect: attRecRect(zone), targetRect: attRecRect(q1('#attachmentmodule .issue-drop-zone__target')), tileRect: attRecRect(q1('#attachment_thumbnails li.attachment-content')), css });
    } catch (e) { attRecLog(e); }
  }
  function attRecOnMut(records) {
    try {
      if (performance.now() > attRec.until) { attRecStop(); return; }
      for (const r of records) {
        const t = r.target;
        if (!t || t.nodeType !== 1) continue;
        const inAm = t.id === 'attachmentmodule' || !!t.closest('#attachmentmodule');
        // painel de comentarios durante o envio: o que e trocado ali (para achar a piscada)
        if (attRec.upload) {
          if (r.type === 'attributes' && (t === document.documentElement || t.closest('#uhub-sidebar, #addcomment'))) {
            const v = t.getAttribute(r.attributeName);
            if (r.oldValue !== v) attRecPut('sidebar', { attr: r.attributeName, target: attRecDesc(t), from: String(r.oldValue || '').slice(0, 120), to: String(v || '').slice(0, 120) });
          }
          const els = (list) => Array.from(list).filter((n) => n.nodeType === 1);
          const add = els(r.addedNodes);
          const rem = els(r.removedNodes);
          add.forEach((n) => { if (n.id === 'activitymodule' || (n.querySelector && n.querySelector('#activitymodule'))) attRecPut('sidebar', { what: 'activitymodule novo', parent: attRecDesc(n.parentElement), inSidebar: !!n.closest('#uhub-sidebar') }); });
          if (t.tagName !== 'TIME' && t.closest('#uhub-sidebar') && (add.length || rem.length)) attRecPut('sidebar', { target: attRecDesc(t), added: add.slice(0, 3).map(attRecDesc), removed: rem.slice(0, 3).map(attRecDesc), nAdd: add.length, nRem: rem.length });
        }
        // itens que saem da lista (moved = foram para outro lugar, ex.: agrupamento de versoes)
        if (t.id === 'attachment_thumbnails') {
          for (const n of r.removedNodes) {
            if (!n || n.nodeType !== 1) continue;
            const a = n.querySelector ? n.querySelector('a.attachment-title, .upload-progress-bar__file-name') : null;
            attRecPut('removed', { node: attRecDesc(n), name: a ? cleanText(a.textContent).slice(0, 80) : null, moved: n.isConnected, newParent: n.isConnected ? attRecDesc(n.parentElement) : null });
          }
        }
        for (const n of r.addedNodes) {
          if (!n || n.nodeType !== 1 || n.tagName === 'WBR' || attRec.seen.has(n)) continue;
          if (!inAm && n.id !== 'attachmentmodule') continue;
          if (n.closest('[id^="uhub-"]') || (typeof n.className === 'string' && /(^|\s)uhub-/.test(n.className))) continue;
          attRec.seen.add(n);
          const isTarget = n.matches('.issue-drop-zone__target') || !!n.querySelector('.issue-drop-zone__target');
          const inList = !!(n.parentElement && n.parentElement.id === 'attachment_thumbnails');
          if (!isTarget && !inList && !attRec.upload && n.id !== 'attachmentmodule') continue;
          attRecPut(isTarget ? 'target' : (n.id === 'attachmentmodule' ? 'module' : 'added'), { node: attRecDesc(n), parent: attRecDesc(n.parentElement), rect: attRecRect(n), html: n.id === 'attachmentmodule' ? null : attRecHtml(n, true) });
          // card de envio: estilos reais das linhas do nome (para conferir a sobreposicao)
          if (n.matches('.attachments-upload-progress-bar')) {
            requestAnimationFrame(() => {
              try {
                const rows = Array.from(n.querySelectorAll('dl > *, .upload-progress-bar__file-name')).slice(0, 7).map((el) => {
                  const cs = getComputedStyle(el);
                  return { el: attRecDesc(el), rect: attRecRect(el), pos: cs.position, float: cs.cssFloat, disp: cs.display, h: cs.height, lh: cs.lineHeight, fs: cs.fontSize, ls: cs.letterSpacing, ws: cs.whiteSpace, mt: cs.marginTop, tr: cs.transform };
                });
                attRecPut('pbstyle', { rows });
              } catch (e) { attRecLog(e); }
            });
          }
        }
      }
    } catch (e) { attRecLog(e); }
  }
  function attRecOnShift(list) {
    try {
      if (performance.now() > attRec.until) return;
      const am = gid('attachmentmodule');
      const inSb = (n) => { const e = n && (n.nodeType === 1 ? n : n.parentElement); return !!(e && e.closest('#uhub-sidebar')); };
      const near = (n) => !am || inSb(n) || !!(n && (am === n || am.contains(n) || (am.compareDocumentPosition(n) & 4)));
      const rr = (x) => (x ? [Math.round(x.x), Math.round(x.y), Math.round(x.width), Math.round(x.height)] : null);
      list.getEntries().forEach((en) => {
        if (en.hadRecentInput || en.value < 0.0005) return;
        const srcs = Array.from(en.sources || []);
        if (srcs.length && !srcs.some((s) => near(s.node))) return;
        attRecPut('shift', { value: Number(en.value.toFixed(4)), at: Math.round(en.startTime), src: srcs.slice(0, 4).map((s) => ({ node: attRecDesc(s.node), prev: rr(s.previousRect), cur: rr(s.currentRect) })) });
      });
    } catch (e) { attRecLog(e); }
  }
  function attRecStop() {
    try {
      if (!attRec.mo && !attRec.po && !attRec.until) return;
      clearTimeout(attRec.timer);
      attRecSnap(attRec.upload ? 'fim do envio' : 'fim do carregamento');
      attRec.until = 0;
      attRec.upload = false;
      if (attRec.mo) { attRec.mo.disconnect(); attRec.mo = null; }
      if (attRec.po) { attRec.po.disconnect(); attRec.po = null; }
    } catch (e) { attRecLog(e); }
  }
  function attRecArm(ms, upload) {
    try {
      if (!ATT_REC_ON) return;
      attRec.t0 = performance.now();
      attRec.until = attRec.t0 + ms;
      attRec.upload = !!upload;
      attRec.cap.node = 0;
      attRec.cap.shift = 0;
      attRec.cap.sb = 0;
      if (!attRec.mo && typeof MutationObserver === 'function') {
        attRec.mo = new MutationObserver(attRecOnMut);
        attRec.mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['class', 'style', 'hidden'] });
      }
      if (!attRec.po && typeof PerformanceObserver === 'function') {
        try { attRec.po = new PerformanceObserver(attRecOnShift); attRec.po.observe({ type: 'layout-shift', buffered: !upload }); } catch (e) { attRec.po = null; }
      }
      clearTimeout(attRec.timer);
      attRec.timer = setTimeout(attRecStop, ms + 50);
    } catch (e) { attRecLog(e); }
  }
  try {
    const attRecBoot = () => {
      try { if (!isInternalReview()) return; attRecArm(25000, false); attRecSnap('DOMContentLoaded'); } catch (e) { attRecLog(e); }
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attRecBoot, { once: true });
    else attRecBoot();
    const attRecUp = (ev) => {
      try {
        const t = ev.target;
        if (ev.type === 'change' && !(t && t.matches && t.matches('input[type="file"]'))) return;
        if (ev.type === 'drop' && !(ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length)) return;
        if (!gid('attachmentmodule') || !isInternalReview()) return;
        attRecStop();
        attRecArm(150000, true);
        attRecSnap('antes do envio');
      } catch (e) { attRecLog(e); }
    };
    document.addEventListener('drop', attRecUp, true);
    document.addEventListener('change', attRecUp, true);
  } catch (e) { attRecLog(e); }
  function captureEditorDiagnostic() {
    const a = acEl();
    const ta = acTextarea();
    const sel = a && a.querySelector('.editor-toggle-tabs li.aui-nav-selected[data-mode]');
    return {
      hasAddComment: !!a,
      open: acIsOpen(),
      ready: acEditorReady(),
      mode: acIsOpen() ? acMode() : null,
      selectedTabMode: sel ? sel.getAttribute('data-mode') : null,
      richAttr: ta ? ta.getAttribute('data-rich-editor-active') : null,
      taClasses: ta ? ta.className : null,
      valLen: ta ? ta.value.length : 0,
      hasRichEditor: !!(a && a.querySelector('rich-editor')),
      hasIframe: !!acIframe(),
      hasBody: !!acEditorBody(),
      tinyApi: !!tinyEditor(),
      hasFooterBtn: !!gid('footer-comment-button'),
      hasCommentIssueBtn: !!gid('comment-issue'),
    };
  }
  // Editores de comentario sempre abrem no modo Visual (novo, citacao, resposta, edicao e comentario em transicao)
  const visualDefault = new WeakMap();
  function commentTabsTextarea(tabs) {
    let p = tabs.parentElement;
    for (let i = 0; i < 6 && p; i++, p = p.parentElement) {
      const t = p.querySelector('textarea');
      if (t) return t;
    }
    return null;
  }
  function forceVisualEditors() {
    try {
      Array.from(qa('.editor-toggle-tabs')).forEach((tabs) => {
        let rec = visualDefault.get(tabs);
        if (!rec) { rec = { done: false, tries: 0, last: 0 }; visualDefault.set(tabs, rec); }
        if (rec.done) return;
        const ta = commentTabsTextarea(tabs);
        if (!ta) return;
        if (!(ta.name === 'comment' || ta.id === 'comment')) { rec.done = true; return; }
        if (tabs.closest('.uhub-editor-veil')) return;
        const sel = tabs.querySelector('li.aui-nav-selected[data-mode]');
        if (!sel) return;
        if (sel.getAttribute('data-mode') === 'wysiwyg') { rec.done = true; return; }
        if (rec.tries >= 5) { rec.done = true; return; }
        if (Date.now() - rec.last < 400) return;
        const btn = tabs.querySelector('li[data-mode="wysiwyg"] button');
        if (!btn) return;
        rec.tries += 1;
        rec.last = Date.now();
        btn.click();
        setTimeout(forceVisualEditors, 500);
      });
    } catch (e) {
      diag({ where: 'visual-default', error: String(e && (e.stack || e.message) || e).slice(0, 500) });
    }
  }
  try {
    let visualTick = false;
    new MutationObserver(() => {
      if (visualTick) return;
      visualTick = true;
      requestAnimationFrame(() => { visualTick = false; forceVisualEditors(); });
    }).observe(document, { childList: true, subtree: true });
  } catch (e) {
    diag({ where: 'visual-default-init', error: String(e && (e.stack || e.message) || e).slice(0, 500) });
  }
  function capturePageDiagnosticState() {
    const s = {
      url: location.href,
      issue: state.issueKey,
      applied: state.applied,
      lite: state.lite,
      narrowMode: narrow.mode,
      W: document.documentElement.clientWidth,
      H: window.innerHeight,
      zFloor: document.documentElement.style.getPropertyValue('--uhub-z-floor'),
      zBase: document.documentElement.style.getPropertyValue('--uhub-z'),
      htmlClasses: document.documentElement.className,
    };
    try { s.type = getIssueType(); } catch {}
    try {
      const box = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { l: Math.round(b.left), w: Math.round(b.width) }; };
      const mainEl = q1('header#stalker .aui-page-header-main');
      s.headerAlign = {
        stalker: box(q1('header#stalker')),
        pageHeader: box(q1('header#stalker .aui-page-header')),
        headerInner: box(q1('header#stalker .aui-page-header-inner')),
        headerImage: box(q1('header#stalker .aui-page-header-image')),
        headerMain: box(mainEl),
        summary: box(gid('summary-val')),
        toolbar: box(q1('header#stalker .command-bar .ops-menus.aui-toolbar2')),
        reviewMeta: box(gid('uhub-review-meta')),
        pagerFilled: !!q1('#issue-header-pager *'),
        mainPadR: mainEl ? getComputedStyle(mainEl).paddingRight : '',
        split: document.documentElement.classList.contains('uhub-tb-split'),
        btnMore: box(gid('opsbar-operations_more')),
        btnRemind: box(gid('uhub-remind-btn')),
        remindLabels: Array.from(qa('#uhub-remind-btn .tb-label > span')).map((s) => `${s.textContent.trim()}:${Math.round(s.getBoundingClientRect().width)}`),

        remindArrow: remindArrowSync.info || null,



      };
    } catch (e) { try { diag({ kind: 'diag-header', msg: String(e && e.message || e) }); } catch {} }
    try { s.editor = captureEditorDiagnostic(); } catch {}
    try {
      s.attachmentsSel = {
        totalTiles: qa('#attachment_thumbnails li.attachment-content').length,
        selectedCount: attSel.size,
        selectedIds: Array.from(attSel),
      };
    } catch {}
    try {
      const getTree = (el) => el ? `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className ? '.' + el.className.trim().replace(/\s+/g, '.') : ''}` : 'null';
      s.structure = {
        main: getTree(q1('.issue-main-column')),
        sidebar: getTree(gid('uhub-sidebar')),
        attachments: getTree(gid('attachmentmodule')),
        details: getTree(gid('details-module')),
        reviewMeta: getTree(gid('uhub-review-meta')),
        modals: [...qa('.aui-dialog2[aria-hidden="false"], .jira-dialog.jira-dialog-open, #uhub-settings-panel.uhub-open, #uhub-notify-pop.uhub-open, #uhub-beta-viewer:not([hidden])')].map(getTree),
      };
    } catch {}
    return s;
  }
  function mentionHtml(user, display) {
    const r = asRef(user);
    const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    if (r.kind === 'attachment' && attNeedsUrlLink(r)) {
      return `<a href="${esc(attAbsUrl(r))}" data-mce-href="${esc(attAbsUrl(r))}">${esc(attSafeLabel(r))}</a>`;
    }
    if (r.kind === 'attachment') {
      return `<a class="attachment-title" title="${esc(r.file)}" href="${esc(new URL(r.href, location.origin).href)}" data-mce-href="${esc(new URL(r.href, location.origin).href)}">${esc(r.file)}</a>`;
    }
    const u = r.user;
    const href = profileHref(u);
    return `<a class="user-hover" contenteditable="false" tabindex="-1" title="Seguir link" href="${esc(new URL(href, location.origin).href)}" rel="${esc(u)}" data-mce-href="${esc(href)}">${esc(display || r.display)}</a>`;
  }
  function refBodySelector(user) {
    const r = asRef(user);
    if (r.kind === 'attachment') return `a[href*="/secure/attachment/${CSS.escape(String(r.id))}/"]`;
    return `a.user-hover[rel="${CSS.escape(r.user)}"]`;
  }
  function bodyHasAnyText() {
    const b = acEditorBody();
    return !!(b && (cleanText(b.textContent) || b.querySelector('a, img')));
  }
  // Elementos da referencia no editor (anexo: pelo ID no link OU pelo nome do arquivo, caso o editor renderize
  // o link com outro formato de URL)
  function bodyRefEls(user) {
    const body = acEditorBody();
    if (!body) return [];
    const r = asRef(user);
    const found = Array.from(body.querySelectorAll(refBodySelector(user)));
    if (r.kind === 'attachment') {
      body.querySelectorAll('a[href*="/secure/attachment/"]').forEach((a) => {
        const t = cleanText(a.textContent);
        if (!found.includes(a) && (t === r.file || t === attSafeLabel(r))) found.push(a);
      });
    }
    return found;
  }
  function bodyHasMention(user) {
    return bodyRefEls(user).length > 0;
  }
  function wikiRefCount(wiki, user) {
    const w = normWiki(wiki).toLowerCase();
    const needle = refWiki(user).toLowerCase();
    let n = 0;
    let i = w.indexOf(needle);
    while (i >= 0) { n += 1; i = w.indexOf(needle, i + needle.length); }
    return n;
  }
  function mentionPresent(user) {
    const ta = acTextarea();
    if (!ta) return false;
    if (acMode() === 'source') return hasMention(ta.value, user);
    return hasMention(ta.value, user) && bodyHasMention(user);
  }
  // Espera o editor parar de ser reescrito (sem mudancas por 160 ms)
  async function waitEditorSettled(maxMs = 2500) {
    if (acMode() === 'source') return;
    const t0 = Date.now();
    let body = acEditorBody();
    let last = Date.now();
    let mo = null;
    const watch = (b) => {
      if (mo) mo.disconnect();
      if (!b) return;
      mo = new MutationObserver(() => { last = Date.now(); });
      mo.observe(b, { childList: true, subtree: true, characterData: true, attributes: true });
    };
    watch(body);
    while (Date.now() - t0 < maxMs) {
      const cur = acEditorBody();
      if (cur !== body) { body = cur; last = Date.now(); watch(body); }
      if (body && Date.now() - last >= 160) break;
      await sleep(30);
    }
    if (mo) mo.disconnect();
  }
  // Ponto de insercao: cursor do editor (preservado mesmo sem foco) ou fim do texto
  function editorRange(body) {
    const doc = body.ownerDocument;
    let range = null;
    try {
      const sel = doc.defaultView.getSelection();
      if (sel && sel.rangeCount && body.contains(sel.getRangeAt(0).startContainer)) range = sel.getRangeAt(0).cloneRange();
    } catch (e) { range = null; }
    if (!range) {
      let p = body.lastElementChild;
      if (!p || !/^(P|DIV|LI)$/.test(p.tagName)) {
        p = doc.createElement('p');
        body.appendChild(p);
      }
      range = doc.createRange();
      range.selectNodeContents(p);
    }
    range.collapse(false);
    if (range.startContainer === body) {
      const prev = body.childNodes[range.startOffset - 1];
      const next = body.childNodes[range.startOffset];
      const isBlock = (n) => n && n.nodeType === 1 && /^(P|DIV|LI|H[1-6]|BLOCKQUOTE|PRE)$/.test(n.tagName);
      if (isBlock(prev)) { range.selectNodeContents(prev); range.collapse(false); }
      else if (isBlock(next)) { range.selectNodeContents(next); range.collapse(true); }
      else {
        const p = doc.createElement('p');
        range.insertNode(p);
        range.selectNodeContents(p);
        range.collapse(true);
      }
    }
    const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    const inLink = startEl && startEl.closest && startEl.closest('a');
    if (inLink && body.contains(inLink)) {
      range.setStartAfter(inLink);
      range.collapse(true);
    }
    return range;
  }
  // O texto logo depois do cursor ja comeca com espaco? (evita espaco duplo)
  function nextCharIsSpace(body, range) {
    try {
      const doc = body.ownerDocument;
      const block = (() => {
        const el = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
        return (el && el.closest && el.closest('p, li, div')) || body;
      })();
      const post = doc.createRange();
      post.setStart(range.startContainer, range.startOffset);
      post.setEnd(block, block.childNodes.length);
      const ch = post.toString().charAt(0);
      return /[\s\u00a0]/.test(ch);
    } catch (e) { return false; }
  }
  function needsSpaceBefore(body, range) {
    try {
      const doc = body.ownerDocument;
      const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const block = (startEl && startEl.closest && startEl.closest('p, li, div')) || body;
      const pre = doc.createRange();
      pre.setStart(body.contains(block) ? block : body, 0);
      pre.setEnd(range.startContainer, range.startOffset);
      const ch = pre.toString().slice(-1);
      return !!ch && !/[\s ]/.test(ch);
    } catch (e) { return false; }
  }
  // Depois de inserir, o campo fica focado com o cursor logo apos o espaco:
  // e so continuar digitando (o texto nunca gruda no nome/anexo)
  function focusEditorBody(body) {
    try {
      const w = body.ownerDocument.defaultView;
      const sel = w.getSelection();
      const r = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
      w.focus();
      body.focus({ preventScroll: true });
      if (!state.applied) { const a = acEl(); if (a) a.scrollIntoView({ block: 'nearest' }); }
      if (r) { sel.removeAllRanges(); sel.addRange(r); }
    } catch {}
  }
  // Verifica se a linha atual antes do cursor ja possui texto ou elemento inline no mesmo paragrafo
  function lineHasTextBeforeCursor(body, range) {
    try {
      const doc = body.ownerDocument;
      const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const block = (startEl && startEl.closest && startEl.closest('p, li, div, h1, h2, h3, h4, h5, h6, blockquote, pre')) || body;
      const pre = doc.createRange();
      pre.setStart(body.contains(block) ? block : body, 0);
      pre.setEnd(range.startContainer, range.startOffset);
      const frag = pre.cloneContents();
      const brs = frag.querySelectorAll('br');
      if (brs.length) {
        const lastBr = brs[brs.length - 1];
        const afterBr = doc.createRange();
        afterBr.setStartAfter(lastBr);
        afterBr.setEnd(frag, frag.childNodes.length);
        const sub = afterBr.cloneContents();
        const txt = (sub.textContent || '').replace(/[\s\u00a0\u200b]/g, '');
        return !!(txt || sub.querySelector('a, img'));
      }
      const txt = (frag.textContent || '').replace(/[\s\u00a0\u200b]/g, '');
      return !!(txt || frag.querySelector('a, img'));
    } catch (e) { return false; }
  }
  // Insere HTML no cursor pelo proprio editor (sem mexer no DOM por fora)
  function editorInsertHtml(html, { trailingSpace = false, startCleanLine = false } = {}) {
    const body = acEditorBody();
    if (!body) return 'no-body';
    const doc = body.ownerDocument;
    const range = editorRange(body);
    const breakBefore = startCleanLine && lineHasTextBeforeCursor(body, range);
    const spaceBefore = !breakBefore && !/^<br\b/i.test(html) && needsSpaceBefore(body, range);
    const fullHtml = (breakBefore ? '<br>' : (spaceBefore ? ' ' : '')) + html
      + (trailingSpace && !nextCharIsSpace(body, range) ? '&nbsp;' : '');
    const ed = tinyEditor();
    if (ed && typeof ed.insertContent === 'function') {
      try {
        if (ed.selection && typeof ed.selection.setRng === 'function') ed.selection.setRng(range);
        ed.insertContent(fullHtml);
        if (typeof ed.nodeChanged === 'function') ed.nodeChanged();
        ed.fire('change');
        focusEditorBody(body);
        return 'api';
      } catch {}
    }
    try {
      const frag = range.createContextualFragment(fullHtml);
      const last = frag.lastChild;
      range.insertNode(frag);
      const sel = doc.defaultView.getSelection();
      if (sel && last) {
        const after = doc.createRange();
        if (last.nodeType === 3) after.setStart(last, last.textContent.length);
        else after.setStartAfter(last);
        after.collapse(true);
        sel.removeAllRanges();
        sel.addRange(after);
      }
      body.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
      body.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
      focusEditorBody(body);
      return 'native';
    } catch {}
    return 'failed';
  }
  function removeInsertedMention(user) {
    const body = acEditorBody();
    if (!body) return;
    const all = bodyRefEls(user);
    const a = all[all.length - 1];
    if (!a) return;
    const next = a.nextSibling;
    if (next && next.nodeType === 3 && /^[  ]/.test(next.textContent)) next.textContent = next.textContent.slice(1);
    a.remove();
    const ed = tinyEditor();
    try { if (ed) { ed.fire('input'); ed.fire('change'); } else body.dispatchEvent(new InputEvent('input', { bubbles: true })); } catch {}
  }
  // Esconde o editor durante o caminho garantido (sem "piscada")
  function veilEditor(on) {
    const a = acEl();
    if (!a) return;
    if (on) {
      const content = a.querySelector('.wiki-edit-content') || a.querySelector('#comment-wiki-edit');
      if (content && !content.dataset.uhubLockH) {
        content.dataset.uhubLockH = '1';
        const h = content.getBoundingClientRect().height;
        content.style.setProperty('height', `${h}px`, 'important');
        content.style.setProperty('overflow', 'hidden', 'important');
      }
      a.classList.add('uhub-editor-veil');
    } else {
      a.classList.remove('uhub-editor-veil');
      a.querySelectorAll('[data-uhub-lock-h]').forEach((el) => {
        el.style.removeProperty('height');
        el.style.removeProperty('overflow');
        delete el.dataset.uhubLockH;
      });
    }
  }
  // ---------- Campo de comentario pronto na hora ----------
  // O Jira so monta o editor ao clicar e o desmonta ao cancelar (~1 s a cada vez). Aqui ele e aberto ao carregar,
  // velado e com a altura final ja reservada, e fica sempre aberto: Cancelar so limpa o texto. Depois de enviar,
  // o Jira recria o campo e a reconciliacao o reabre do mesmo jeito, antes da tela ser pintada.
  const AC_H_KEY = 'uhub-ac-ready-h3';
  const acPre = { el: null, running: false, fails: 0, at: 0, ready: false, waiting: false, user: false };
  // Altura real do conteudo do campo, sem a reserva (min-height) do script: a reserva mascarava o crescimento final
  function acContentH(a) {
    try {
      const ar = a.getBoundingClientRect();
      let bottom = ar.top;
      Array.from(a.children).forEach((c) => {
        if (c.classList.contains('uhub-me-avatar')) return;
        const cs = getComputedStyle(c);
        if (cs.display === 'none' || cs.position === 'absolute' || cs.position === 'fixed') return;
        const r = c.getBoundingClientRect();
        if (r.bottom > bottom) bottom = r.bottom;
      });
      const st = getComputedStyle(a);
      return Math.round(bottom - ar.top + a.scrollTop + parseFloat(st.paddingBottom || 0) + parseFloat(st.borderBottomWidth || 0));
    } catch (e) { acPreLog(e); return 0; }
  }
  // Clique no campo antes de ele estar pronto: o Jira abre, e o script mantem velado ate o editor ficar pronto
  function acPreOnClick(ev) {
    try {
      // cliques disparados pelo proprio script (abrir o formulario) nao sao da pessoa: nao mexem no foco nem abrem nada
      if (!ev.isTrusted) return;
      const st = gid('uhub-ac-stub');
      const ac0 = acEl();
      // botoes do desenho: Adicionar envia assim que o editor ficar pronto; Cancelar limpa o texto
      let sb = null;
      if (st && ac0 && !ac0.classList.contains('uhub-ac-live')) {
        ac0.querySelectorAll(':scope > #uhub-ac-shell :is(.uhub-shell-submit, .uhub-shell-cancel)').forEach((b) => {
          const r = b.getBoundingClientRect();
          if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) sb = b;
        });
      }
      if (sb) {
        ev.preventDefault();
        if (sb.classList.contains('uhub-shell-cancel')) { st.value = ''; st.blur(); acGeoShow(ac0, false); return; }
        if (st.value.trim()) { acPre.sendAfter = true; showToast('Envio assim que o editor ficar pronto…', 2500); }
        else st.focus({ preventScroll: true });
        return;
      }
      // clique em qualquer outro ponto do campo enquanto o editor carrega: o cursor vai para a moldura, que ja aceita texto
      if (st && ac0 && !ac0.classList.contains('uhub-ac-live') && ev.target && ev.target.closest && ev.target.closest('#addcomment') && st.offsetParent) {
        if (ev.target !== st) st.focus({ preventScroll: true });
        if (!ac0.classList.contains('uhub-ac-open')) acGeoShow(ac0, true);
      }
      if (!state.applied || acPre.running) return;
      const t = ev.target;
      if (!t || !t.closest || !t.closest('#addcomment') || acIsOpen()) return;
      acPre.ready = true;
      acPre.user = true;
      acPreKick();
    } catch (e) { acPreLog(e); }
  }
  try { document.addEventListener('click', acPreOnClick, true); } catch (e) { acPreLog(e); }
  // Enquanto o editor monta escondido, o Jira foca o editor oculto (ao abrir e ao terminar de montar). O foco volta para onde a pessoa estava: nenhuma tecla vai para um campo invisivel
  const acFocus = { last: null };
  try {
    document.addEventListener('focusin', (ev) => {
      try {
        const t = ev.target;
        const a = acEl();
        const hiddenPhase = !!(a && a.classList.contains('uhub-pinned-footer') && !a.classList.contains('uhub-ac-live'));
        const inHidden = hiddenPhase && t && t !== document.body && a.contains(t) && t.id !== 'uhub-ac-stub';
        if (!inHidden) { acFocus.last = t; return; }
        const back = acFocus.last;
        if (back && back !== t && back !== document.body && back.isConnected && typeof back.focus === 'function') back.focus({ preventScroll: true });
        else if (typeof t.blur === 'function') t.blur();

      } catch (e) { acPreLog(e); }
    }, true);
  } catch (e) { acPreLog(e); }
  // Abre assim que o Jira montou a pagina e o navegador respirou (sem esperar imagens e videos, que levavam ~8 s).
  // Enquanto isso a moldura ja ocupa o lugar final e aceita texto.
  function acPreGate() {
    if (acPre.ready) return true;
    if (acPre.waiting) return false;
    acPre.waiting = true;
    let fired = false;
    const go = () => {
      try {
        if (fired) return;
        fired = true;
        const idle = () => { acPre.ready = true; acPre.waiting = false; acPreKick(); };
        if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(idle, { timeout: 300 });
        else setTimeout(idle, 300);
      } catch (e) { acPre.waiting = false; acPreLog(e); }
    };
    try {
      if (document.readyState !== 'loading') go();
      else { document.addEventListener('DOMContentLoaded', go, { once: true }); setTimeout(go, 15000); }
    } catch (e) { acPre.waiting = false; acPreLog(e); }
    return false;
  }
  function acPreLog(e) { try { diag({ kind: 'ac-pre', err: String((e && e.message) || e) }); } catch {} }
  function acReadyH() {
    try { const v = Number(GM_getValue(AC_H_KEY, 0)); return v > 40 && v < 800 ? v : 0; } catch (e) { return 0; }
  }
  function acSaveH(a) {
    try {
      if (!a || !a.isConnected || !acEditorReady() || normWiki((acTextarea() || {}).value)) return;
      if (a.classList.contains('uhub-ac-open')) return;
      const h = acContentH(a);
      if (h <= 40 || h >= 800) return;
      if (h !== acReadyH()) GM_setValue(AC_H_KEY, h);
      document.documentElement.style.setProperty('--uhub-ac-ready-h', `${h}px`);
    } catch (e) { acPreLog(e); }
  }

  // limpeza de dados antigos da investigacao (registro do gravador e desenho copiado do editor, ate ~1,3 MB guardados)
  try { ['uhub-acrec-last', 'uhub-ac-shell'].forEach((k) => { if (GM_getValue(k, '')) GM_setValue(k, ''); }); } catch (e) { acPreLog(e); }


  // Ctrl+Enter na moldura: envia assim que o editor ficar pronto (passando pela conferencia de sempre)
  try {
    document.addEventListener('keydown', (ev) => {
      try {
        if (!ev.target || ev.target.id !== 'uhub-ac-stub' || !isSubmitKey(ev)) return;
        ev.preventDefault();
        acPre.sendAfter = true;
        showToast('Envio assim que o editor ficar pronto…', 2500);
      } catch (e) { acPreLog(e); }
    }, true);
  } catch (e) { acPreLog(e); }
  // ---------- Esqueleto por medidas (substitui a copia do editor) ----------
  // Guarda so numeros (posicao e tamanho de cada parte do editor pronto), nunca HTML nem classes do Jira
  const AC_GEO_KEY = 'uhub-ac-geo4';
  // seguranca: se algo rolar o campo fechado por dentro, volta a zero e recoloca a foto
  try {
    document.addEventListener('scroll', (ev) => {
      try {
        const t = ev.target;
        if (!t || t.id !== 'addcomment' || t.classList.contains('uhub-ac-open') || !t.scrollTop) return;
        t.scrollTop = 0;
        placeMyAvatar();
      } catch (e) { acPreLog(e); }
    }, true);
  } catch (e) { acPreLog(e); }
  let acGeoCache;
  let acGeoOpenCache;
  // medidas do campo ABERTO e vazio (barras, abas, area de 172 px, botoes), para o esqueleto aberto
  const AC_GEO_OPEN_KEY = 'uhub-ac-geo-open1';
  function acGeoRead(open) {
    if (open) {
      if (acGeoOpenCache === undefined) { try { acGeoOpenCache = JSON.parse(GM_getValue(AC_GEO_OPEN_KEY, '') || 'null'); } catch (e) { acGeoOpenCache = null; } }
      return acGeoOpenCache;
    }
    if (acGeoCache === undefined) { try { acGeoCache = JSON.parse(GM_getValue(AC_GEO_KEY, '') || 'null'); } catch (e) { acGeoCache = null; } }
    return acGeoCache;
  }
  function acGeoCapture(a, open) {
    try {
      if (!a || !a.isConnected || !a.classList.contains('uhub-ac-live') || !acEditorReady() || normWiki((acTextarea() || {}).value)) return;
      const f = acIframe();
      const fr = f ? f.getBoundingClientRect() : null;
      if (!fr || !fr.height) return;
      const ar = a.getBoundingClientRect();
      if (a.classList.contains('uhub-ac-open') !== !!open || (open && acHasText())) return;
      const ox = ar.left + a.clientLeft;
      const oy = ar.top + a.clientTop - a.scrollTop;
      const box = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return null;
        return { x: Math.round(r.left - ox), y: Math.round(r.top - oy), w: Math.round(r.width), h: Math.round(r.height) };
      };
      const px = (v) => parseFloat(v) || 0;
      const data = {
        v: 2, w: Math.round(ar.width), h: Math.round(ar.height), open: !!open,
        ta: box(f), area: box(f.closest('.tox-tinymce') || f),
        bar: box(a.querySelector('.wiki-edit-toolbar')), tabs: box(a.querySelector('.editor-toggle-tabs')),
        sub: box(gid('issue-comment-add-submit')), can: box(gid('issue-comment-add-cancel')),
        foto: box(a.querySelector(':scope > .uhub-me-avatar')),
        tools: Array.from(a.querySelectorAll('.wiki-edit-toolbar button, .wiki-edit-toolbar a.aui-button')).map(box).filter(Boolean).slice(0, 30),
        tp: '8px 10px 0 10px', fs: '14px', ff: '', lh: '', col: '',
      };
      const b = acEditorBody();
      if (b) {
        const bs = b.ownerDocument.defaultView.getComputedStyle(b);
        data.tp = `${px(bs.marginTop) + px(bs.paddingTop)}px ${px(bs.marginRight) + px(bs.paddingRight)}px 0 ${px(bs.marginLeft) + px(bs.paddingLeft)}px`;
        data.fs = bs.fontSize; data.ff = bs.fontFamily; data.lh = bs.lineHeight; data.col = bs.color;
      }
      const json = JSON.stringify(data);
      const gk = open ? AC_GEO_OPEN_KEY : AC_GEO_KEY;
      if (GM_getValue(gk, '') !== json) GM_setValue(gk, json);
      if (open) acGeoOpenCache = data; else acGeoCache = data;
    } catch (e) { acPreLog(e); }
  }
  function acGeoApply(a, stub, data) {
    try {
      if (a.querySelector(':scope > #uhub-ac-shell')) return;
      const d = data !== undefined ? data : acGeoRead(false);
      if (!d || d.v !== 2 || !d.ta) return;
      const w = a.getBoundingClientRect().width;
      if (!w || Math.abs(w - d.w) > 2) return;
      const el = mk('div');
      el.id = 'uhub-ac-shell';
      el.setAttribute('aria-hidden', 'true');
      el.inert = true;
      const add = (bx, cls, tag, txt) => {
        if (!bx) return null;
        const n = mk(tag || 'div');
        n.className = `uhub-sk ${cls}`;
        Object.assign(n.style, { left: `${bx.x}px`, top: `${bx.y}px`, width: `${bx.w}px`, height: `${bx.h}px` });
        if (txt) n.textContent = txt;
        el.appendChild(n);
        return n;
      };
      add(d.bar, 'uhub-sk-bar');
      (d.tools || []).forEach((t) => add(t, 'uhub-sk-tool'));
      add(d.area, 'uhub-sk-area');
      add(d.tabs, 'uhub-sk-tabs');
      add(d.sub, 'uhub-sk-btn uhub-sk-primary uhub-shell-submit', 'div', 'Adicionar');
      add(d.can, 'uhub-sk-btn uhub-shell-cancel', 'div', 'Cancelar');
      const fotoBox = d.foto ? { x: Math.max(0, d.foto.x), y: d.open ? d.foto.y : Math.round(d.ta.y + Math.max(0, (Math.min(d.ta.h, 42) - 32) / 2)), w: 32, h: 32 } : null;
      const foto = add(fotoBox, 'uhub-sk-foto', 'img');
      if (foto) { foto.alt = ''; const src = myAvatarSrc(); if (src) foto.src = src; }
      a.insertBefore(el, stub);
      stub.classList.add('uhub-ac-stub-shell');
      stub.placeholder = '';
      Object.assign(stub.style, { top: `${d.ta.y}px`, left: `${d.ta.x}px`, width: `${d.ta.w}px`, height: `${d.ta.h}px`, padding: d.tp, fontSize: d.fs });
      if (d.ff) stub.style.fontFamily = d.ff;
      if (d.lh) stub.style.lineHeight = d.lh;
      if (d.col) stub.style.color = d.col;
    } catch (e) { acPreLog(e); }
  }
  // Editor ainda carregando: troca no mesmo quadro o esqueleto fechado pelo aberto (ou o contrario). O campo nasce no tamanho final e o editor real assume o lugar sem salto
  function acGeoShow(a, open) {
    try {
      if (!a || a.classList.contains('uhub-ac-live') || !a.classList.contains('uhub-pinned-footer')) return false;
      const stub = a.querySelector(':scope > #uhub-ac-stub');
      if (!stub) return false;
      const d = acGeoRead(!!open);
      const w = a.getBoundingClientRect().width;
      const fits = !!(d && d.v === 2 && d.ta && w && Math.abs(w - d.w) <= 2 && (!open || d.h > 40));
      // sem medidas do campo aberto (primeira vez): abre quando o editor ficar pronto
      if (open && !fits) return false;
      if (open) document.documentElement.style.setProperty('--uhub-ac-open-h', `${d.h}px`);
      if (fits) {
        const old = a.querySelector(':scope > #uhub-ac-shell');
        if (old) old.remove();
        acGeoApply(a, stub, d);
      }
      a.classList.toggle('uhub-ac-open', !!open);
      placeMyAvatar();
      return true;
    } catch (e) { acPreLog(e); return false; }
  }
  // digitar na moldura (inclusive chegando por Tab) tambem abre
  try {
    document.addEventListener('input', (ev) => {
      try {
        const t = ev.target;
        if (!t || t.id !== 'uhub-ac-stub' || !t.value.trim()) return;
        const a = acEl();
        if (a && !a.classList.contains('uhub-ac-open')) acGeoShow(a, true);
      } catch (e) { acPreLog(e); }
    }, true);
  } catch (e) { acPreLog(e); }
  // ---------- Campo fechado/aberto: barras so aparecem com o campo aberto ----------
  const acUser = { at: 0 };
  const acFrames = new WeakSet();
  const AC_KEEP_OPEN = '#addcomment, .aui-layer, .aui-dropdown2, aui-dropdown-menu, .tox, .tox-tinymce-aux, aui-inline-dialog, .aui-inline-dialog, .ajs-layer, #uhub-sendcheck, .jira-dialog, .aui-blanket, section[role="dialog"], #uhub-beta-viewer, .uhub-reply-btn, .uhub-att-cite';
  function acHasText() {
    try { return !!normWiki((acTextarea() || {}).value) || (acMode() !== 'source' && bodyHasAnyText()); } catch (e) { return false; }
  }
  function acSetOpen(on) {
    try {
      const a = acEl();
      if (!a || !!on === a.classList.contains('uhub-ac-open')) return;
      a.classList.toggle('uhub-ac-open', !!on);
      acPhSync();
      placeMyAvatar();
      // abriu vazio: guarda as medidas do campo aberto para o esqueleto aberto da proxima carga
      if (on) requestAnimationFrame(() => requestAnimationFrame(() => { try { acGeoCapture(a, true); } catch (e) { acPreLog(e); } }));
      // fechou: atualiza as medidas do campo compacto para a proxima carga
      if (!on) setTimeout(() => { try { acSaveH(a); acGeoCapture(a); } catch (e) { acPreLog(e); } }, 300);
    } catch (e) { acPreLog(e); }
  }
  function acSyncOpen() {
    const a = acEl();
    if (a && a.classList.contains('uhub-ac-live') && !a.classList.contains('uhub-ac-open') && acHasText()) acSetOpen(true);
  }
  // cliques e teclas dentro do editor (outro documento) tambem abrem o campo
  function acWatchFrame() {
    try {
      const b = acEditorBody();
      const d = b && b.ownerDocument;
      if (!d || acFrames.has(d)) return;
      acFrames.add(d);
      const go = (ev) => { if (ev.isTrusted) { acUser.at = Date.now(); acSetOpen(true); } };
      d.addEventListener('pointerdown', go, true);
      d.addEventListener('keydown', go, true);
      // texto-guia some ao escrever (teclado, colar ou mencao inserida pelo script) e volta se o campo ficar vazio
      try { new MutationObserver(() => acPhSync()).observe(b, { childList: true, subtree: true, characterData: true }); } catch (e) { acPreLog(e); }
      acPhSync();
    } catch (e) { acPreLog(e); }
  }
  try {
    window.addEventListener('keydown', (ev) => { if (ev.isTrusted) acUser.at = Date.now(); }, true);
    document.addEventListener('pointerdown', (ev) => {
      try {
        if (!ev.isTrusted || !state.applied) return;
        acUser.at = Date.now();
        const a = acEl();
        if (!a) return;
        if (!a.classList.contains('uhub-ac-live')) {
          // editor ainda carregando: clique no campo abre o esqueleto aberto na hora; clique fora (sem texto) fecha
          const t0 = ev.target;
          const st0 = a.querySelector(':scope > #uhub-ac-stub');
          if (t0 && t0.closest && t0.closest('#addcomment')) { if (!a.classList.contains('uhub-ac-open')) acGeoShow(a, true); }
          else if (a.classList.contains('uhub-ac-open') && !(st0 && st0.value.trim()) && !(t0 && t0.closest && t0.closest(AC_KEEP_OPEN))) acGeoShow(a, false);
          return;
        }
        const t = ev.target;
        if (t && t.closest && t.closest('#addcomment')) { acSetOpen(true); return; }
        if (!a.classList.contains('uhub-ac-open') || (t && t.closest && t.closest(AC_KEEP_OPEN))) return;
        if (!acHasText()) acSetOpen(false);
      } catch (e) { acPreLog(e); }
    }, true);
    // foco por teclado (Tab) abre; foco dado pelo proprio Jira, sem acao da pessoa, nao abre
    document.addEventListener('focusin', (ev) => {
      try {
        const a = acEl();
        if (!a || !a.classList.contains('uhub-ac-live') || Date.now() - acUser.at > 1000) return;
        if (ev.target && a.contains(ev.target) && ev.target.id !== 'uhub-ac-stub') acSetOpen(true);
      } catch (e) { acPreLog(e); }
    }, true);
  } catch (e) { acPreLog(e); }
  // Texto-guia do Jira ("Adicione um comentario...", no idioma do Jira): fica no campo enquanto ele estiver vazio
  const acPh = { text: '' };
  function acPhText() {
    try {
      const a = acEl();
      const s = a && Array.from(a.querySelectorAll('span')).find((el) => {
        const t = el.textContent.trim();
        return el.id !== 'uhub-ac-ph' && !el.children.length && t.length > 3 && t.length < 60 && /(\.\.\.|…)$/.test(t);
      });
      if (s) acPh.text = s.textContent.trim();
    } catch (e) { acPreLog(e); }
    return acPh.text || 'Adicione um comentário...';
  }
  // Copia do texto-guia no documento principal, por cima da area de escrita (Visual ou Texto): nao depende do editor
  function acPhSync() {
    try {
      const a = acEl();
      let ph = a && a.querySelector(':scope > #uhub-ac-ph');
      const ta = acTextarea();
      const b = acEditorBody();
      const live = !!(state.applied && a && a.classList.contains('uhub-pinned-footer') && a.classList.contains('uhub-ac-live'));
      if (!live) { if (ph && !ph.hidden) ph.hidden = true; return; }
      const src = acMode() === 'source';
      const area = src ? ta : (acIframe() || ta);
      const r = area ? area.getBoundingClientRect() : null;
      const show = !!(r && r.width > 0 && r.height > 0 && !acHasText());
      if (!ph) {
        ph = mk('span');
        ph.id = 'uhub-ac-ph';
        ph.setAttribute('aria-hidden', 'true');
        ph.hidden = true;
        a.appendChild(ph);
      }
      const txt = acPhText();
      if (ph.textContent !== txt) ph.textContent = txt;
      if (ph.hidden === show) ph.hidden = !show;
      if (!show) return;
      // posicao da primeira linha: padding do textarea (Texto) ou primeiro paragrafo dentro do editor (Visual)
      let dx = 8;
      let dy = 8;
      let fs = '14px';
      let lh = '20px';
      if (area.tagName === 'TEXTAREA') {
        const cs = getComputedStyle(area);
        dx = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.paddingLeft) || 0);
        dy = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.paddingTop) || 0);
        fs = cs.fontSize;
        lh = cs.lineHeight;
      } else if (b && b.ownerDocument && b.ownerDocument.defaultView) {
        const w = b.ownerDocument.defaultView;
        const el = b.firstElementChild || b;
        const er = el.getBoundingClientRect();
        const cs = w.getComputedStyle(el);
        dx = area.clientLeft + er.left + (parseFloat(cs.paddingLeft) || 0);
        dy = area.clientTop + er.top + (parseFloat(cs.paddingTop) || 0);
        fs = cs.fontSize;
        lh = cs.lineHeight;
      }
      const ar = a.getBoundingClientRect();
      const left = Math.round(r.left - ar.left - a.clientLeft + a.scrollLeft + dx);
      const top = Math.round(r.top - ar.top - a.clientTop + a.scrollTop + dy);
      const css = `left:${left}px;top:${top}px;max-width:${Math.max(0, Math.round(r.width - dx - 8))}px;font-size:${fs};line-height:${lh}`;
      if (ph.dataset.css !== css) { ph.dataset.css = css; ph.style.cssText = css; }
    } catch (e) { acPreLog(e); }
  }
  // modo Texto: o texto-guia acompanha a digitacao
  try { document.addEventListener('input', (ev) => { try { if (ev.target && ev.target.id === 'comment') acPhSync(); } catch (e) { acPreLog(e); } }, true); } catch (e) { acPreLog(e); }
  // Moldura no tamanho final do campo enquanto o editor carrega; se o Jira recriar o campo, o texto vai junto
  function acStub(a) {
    let s = a.querySelector(':scope > #uhub-ac-stub');
    if (s) return s;
    const old = gid('uhub-ac-stub');
    s = mk('textarea');
    s.id = 'uhub-ac-stub';
    s.placeholder = acPhText();
    s.setAttribute('aria-label', 'Novo comentário (o editor termina de carregar sozinho)');
    if (old) { s.value = old.value; old.remove(); }
    a.appendChild(s);
    acGeoApply(a, s);
    return s;
  }
  function acPreKick() {
    try {
      if (!state.applied) return;
      const a = acEl();
      if (!a) return;
      const live = a.classList.contains('uhub-ac-live');
      if (!live) {
        const s0 = acStub(a);
        // largura da coluna ainda mudando: tenta de novo ate o esqueleto encaixar
        if (s0 && !a.querySelector(':scope > #uhub-ac-shell')) acGeoApply(a, s0, acGeoRead(a.classList.contains('uhub-ac-open')));
      }
      if (acPre.running) return;
      if (document.documentElement.classList.contains('uhub-comments-collapsed')) return;
      if (acPre.el !== a) { acPre.el = a; acPre.fails = 0; acPre.at = 0; }
      const stub = a.querySelector(':scope > #uhub-ac-stub');
      const hasText = !!(stub && stub.value.trim());
      if (acIsOpen()) {
        if (acEditorReady() && !hasText) { if (!live) a.classList.add('uhub-ac-live'); return; }
        if (live) return;
        // aberto por outro caminho (botao Comentar da barra, rascunho): termina velado, sem roubar o foco
        acPre.user = 'auto';
      } else {
        if (live && acPre.fails < 3) {
          // o Jira fechou o formulario (depois de enviar): volta inteiro ao campo fechado no mesmo quadro (antes ficava marcado como aberto, com altura solta)
          a.classList.remove('uhub-ac-live', 'uhub-ac-open');
          const osh = a.querySelector(':scope > #uhub-ac-shell');
          if (osh) osh.remove();
          const s1 = acStub(a);
          if (s1 && !a.querySelector(':scope > #uhub-ac-shell')) acGeoApply(a, s1);
          placeMyAvatar();
        }
        if (!acPreGate()) return;
      }
      if (acPre.fails >= 3) { if (!a.classList.contains('uhub-ac-live')) a.classList.add('uhub-ac-live'); return; }
      if (Date.now() - acPre.at < 2000) return;
      acPre.running = true;
      acPre.at = Date.now();
      const h = acReadyH();
      if (h) document.documentElement.style.setProperty('--uhub-ac-ready-h', `${h}px`);
      a.classList.add('uhub-ac-pre');
      enqueueEditorOp(() => acPreOpen(a));
    } catch (e) { acPre.running = false; acPreLog(e); }
  }
  // Devolve o foco para onde estava: o campo fica pronto, mas nao rouba o teclado
  function acPreBlur(prev) {
    try {
      const a = acEl();
      const act = document.activeElement;
      if (!a || !act || !a.contains(act)) return;
      if (prev && prev !== act && prev !== document.body && prev.isConnected && !a.contains(prev) && typeof prev.focus === 'function') prev.focus({ preventScroll: true });
      else if (typeof act.blur === 'function') act.blur();
    } catch (e) { acPreLog(e); }
  }
  async function acPreOpen(a) {
    const t0 = performance.now();
    const prev = document.activeElement;
    const sx = window.scrollX;
    const sy = window.scrollY;
    const how = acPre.user;
    acPre.user = false;
    const user = !!how;
    let touched = how === true;
    let inside = how === true;
    const mark = (ev) => {
      touched = true;
      try { const t = ev && ev.target; if (ev.type === 'pointerdown' && t && t.closest && t.closest('#addcomment')) inside = true; } catch (e) { acPreLog(e); }
    };
    const evs = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    let ok = false;
    try {
      evs.forEach((t) => window.addEventListener(t, mark, { capture: true, passive: true }));
      if (a !== acEl() || !state.applied) return;
      if (user) {
        // o Jira ja foi acionado (clique na moldura, botao da barra ou rascunho): so espera, sem clicar de novo
        await waitFor(acIsOpen, 300, 30);
        ok = acIsOpen() ? !!(await waitFor(acEditorReady, 12000, 50)) : await openCommentForm();
        if (ok) watchEditorKeys();
      } else ok = await openCommentForm();
      // o Jira ainda pode estar montando: segue velado ate ficar pronto (limite total de 12 s)
      if (!ok && a === acEl() && acIsOpen()) ok = !!(await waitFor(acEditorReady, Math.max(0, 12000 - (performance.now() - t0)), 50));
      let typed = '';
      if (ok) {
        await waitEditorSettled(500);
        // so revela quando a area de escrita ja tem a altura final e tudo ficou parado (o Jira encaixa a barra e a area por ultimo; revelar antes fazia o campo crescer na frente da pessoa)
        let target = 0;
        let last = '';
        let since = performance.now();
        const t1 = performance.now();
        let fh = 0;
        while (performance.now() - t1 < 8000) {
          // campo aberto durante o carregamento: a area final e a do editor aberto
          try { const sd = acGeoRead(a.classList.contains('uhub-ac-open')); target = sd && sd.ta && sd.ta.h > 20 ? sd.ta.h : 0; } catch (e) { target = 0; }
          const f = acIframe();
          fh = f ? Math.round(f.getBoundingClientRect().height) : 0;
          const key = `${acContentH(a)}|${fh}`;
          if (key !== last) { last = key; since = performance.now(); }
          else {
            const still = performance.now() - since;
            const tall = acMode() !== 'wysiwyg' || fh > 20;
            const sized = !target || acMode() !== 'wysiwyg' || Math.abs(fh - target) <= 6 || still >= 900;
            if (tall && sized && still >= 300) break;
          }
          await sleep(40);
        }
        // texto digitado na moldura: entra direto no editor (sem trocar de modo), e no mesmo instante o editor real assume o lugar e recebe o cursor. Nenhuma tecla se perde no caminho
        const stub = a.querySelector(':scope > #uhub-ac-stub');
        const stubFocused = !!(stub && document.activeElement === stub);
        if (stubFocused) { touched = true; inside = true; }
        typed = stub ? stub.value.replace(/\s+$/, '') : '';
        if (typed) {
          let moved = false;
          const ed = tinyEditor();
          const cur = normWiki((acTextarea() || {}).value);

          if (!acPre.draftWiki && !cur && acMode() !== 'source' && ed && typeof ed.setContent === 'function' && typeof ed.insertContent === 'function') {
            try {
              const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ {2}/g, ' \u00a0');
              ed.setContent('');
              ed.insertContent(typed.split('\n').map((l) => `<p>${l ? esc(l) : '<br>'}</p>`).join(''));
              try { ed.fire('input'); ed.fire('change'); } catch (e) { acPreLog(e); }
              moved = true;
            } catch (e) { acPreLog(e); }
          }
          if (!moved) {
            // rascunho (ou texto com formatacao wiki): passa pelo conversor do Jira ainda por baixo do veu; a moldura segue aceitando teclas
            const hadFocus = document.activeElement === stub;
            moved = !!(await replaceCommentWiki(cur ? `${typed}\n${cur}` : typed));
            if (hadFocus && document.activeElement !== stub) stub.focus({ preventScroll: true });
            // o que foi digitado durante a passagem entra no fim
            const extra = stub.value.startsWith(typed) ? stub.value.slice(typed.length) : '';
            if (moved && extra.trim()) {
              try {
                const e2 = tinyEditor();
                if (e2 && typeof e2.insertContent === 'function' && acMode() !== 'source') {
                  e2.selection.select(e2.getBody(), true);
                  e2.selection.collapse(false);
                  e2.insertContent(extra.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>'));
                } else if (acTextarea()) writeSourceText(acTextarea().value + extra);
              } catch (e) { acPreLog(e); }
            }
          }
          acPre.draftWiki = '';
          if (moved) { stub.value = ''; touched = true; inside = true; }
        }
        a.classList.remove('uhub-ac-pre');
        a.classList.add('uhub-ac-live');
        if (typed || stubFocused || a.classList.contains('uhub-ac-open')) acSetOpen(true);
        acWatchFrame();
      }
      if (!touched) {
        acPreBlur(prev);
        if (window.scrollX !== sx || window.scrollY !== sy) window.scrollTo(sx, sy);
      } else if (ok && inside) {
        try {
          const ed = tinyEditor();
          if (acMode() !== 'source' && ed && typeof ed.focus === 'function') {
            ed.focus();
            if (typed && ed.selection && typeof ed.getBody === 'function') { ed.selection.select(ed.getBody(), true); ed.selection.collapse(false); }
          } else if (acTextarea()) acTextarea().focus({ preventScroll: true });
        } catch (e) { acPreLog(e); }
      }
      acPre.fails = ok ? 0 : acPre.fails + 1;
      if (ok && acPre.sendAfter) {
        acPre.sendAfter = false;
        waitFor(() => normWiki((acTextarea() || {}).value), 2000, 40).then(() => { try { const sb = gid('issue-comment-add-submit'); if (sb) sb.click(); } catch (e) { acPreLog(e); } });
      }
      // so falhas ficam no diagnostico
      if (!ok) { try { diag({ kind: 'ac-pre', ok: false, how: how || 'auto-load', editor: captureEditorDiagnostic() }); } catch (e) { acPreLog(e); } }
    } catch (e) { acPre.fails += 1; acPreLog(e); }
    finally {
      acPre.running = false;
      try { evs.forEach((t) => window.removeEventListener(t, mark, { capture: true, passive: true })); } catch (e) { acPreLog(e); }
      // texto da moldura que nao conseguiu entrar no editor: guardado como rascunho, nada se perde
      try {
        const stub = a.querySelector(':scope > #uhub-ac-stub');
        const left = stub ? stub.value.trim() : '';
        if (left && state.issueKey) {
          writeDrafts((all) => { all[state.issueKey] = { wiki: left, at: Date.now() }; });
          stub.value = '';
          showToast('Seu texto foi guardado como rascunho', 3000);
        }
      } catch (e) { acPreLog(e); }
      requestAnimationFrame(() => {
        try {
          a.classList.remove('uhub-ac-pre'); a.classList.add('uhub-ac-live'); acSaveH(a); acPhSync(); setTimeout(() => { try { acGeoCapture(a, a.classList.contains('uhub-ac-open')); } catch (e) { acPreLog(e); } }, 700);

        } catch (e) { acPreLog(e); }
      });
    }
  }
  // Cancelar: limpa o texto sem desmontar o editor. Se nao der para limpar com seguranca, deixa o Jira cancelar
  // normalmente e o campo e reaberto em segundo plano.
  function acKeepOnCancel(ev) {
    try {
      if (!state.applied || !acEditorReady()) return false;
      const ta = acTextarea();
      if (!ta) return false;
      if (acMode() === 'wysiwyg') {
        const ed = tinyEditor();
        if (!ed || typeof ed.setContent !== 'function') { acPre.at = 0; return false; }
        ed.setContent('');
        try { if (ed.undoManager && typeof ed.undoManager.clear === 'function') ed.undoManager.clear(); } catch (e) { acPreLog(e); }
        try { ed.fire('change'); ed.fire('input'); } catch (e) { acPreLog(e); }
      }
      ta.value = '';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      const f = gid('issue-comment-add');
      if (f) f.classList.remove('dirty');
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation();
      const act = document.activeElement;
      const a = acEl();
      if (a && act && a.contains(act) && typeof act.blur === 'function') act.blur();
      acSetOpen(false);
      return true;
    } catch (e) { acPreLog(e); acPre.at = 0; return false; }
  }
  // Caminho garantido: marca no cursor -> modo Texto -> troca pela mencao -> Visual
  async function mentionViaConverter(user, display) {
    if (!acIsOpen()) return false;
    const token = `UHUBMENTION${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    veilEditor(true);
    try {
      const placed = editorInsertHtml(token);
      const tokenPlaced = placed === 'api' || placed === 'native';
      await sleep(60);
      if (!(await setEditorMode('source'))) return false;
      const ta = acTextarea();
      let wiki = ta.value;
      if (tokenPlaced && wiki.includes(token)) {
        wiki = wiki.replace(token, (m, off, str) => {
          const before = str.slice(0, off);
          const after = str.slice(off + m.length);
          const pre = wikiSpaceBefore(before);
          const post = wikiSpaceAfter(after);
          return `${pre}${refWiki(user)}${post}`;
        });
      } else {
        wiki = addMentionToWiki(wiki.split(token).join(''), user);
      }
      if (!acIsOpen()) return false;
      writeSourceText(wiki);
      await setEditorMode('wysiwyg');
      await waitFor(() => bodyHasMention(user), 2500, 40);
      const ok = mentionPresent(user);
      if (ok) caretAfterRef(user);
      return ok;
    } finally {
      removeStrayToken(token);
      veilEditor(false);
    }
  }
  // Nunca deixa a marca temporaria para tras (nem no editor, nem no campo Texto)
  function removeStrayToken(token) {
    try {
      const ta = acTextarea();
      if (ta && ta.value.includes(token)) writeSourceText(ta.value.split(token).join(''));
      const body = acEditorBody();
      if (body && body.textContent.includes(token)) {
        const w = body.ownerDocument.createTreeWalker(body, 4);
        const hits = [];
        let n;
        while ((n = w.nextNode())) if (n.textContent.includes(token)) hits.push(n);
        hits.forEach((t) => { t.textContent = t.textContent.split(token).join(''); });
        body.dispatchEvent(new InputEvent('input', { bubbles: true }));
      }
    } catch {}
  }
  // Cursor logo depois da referencia inserida (cliques seguidos ficam em ordem)
  function caretAfterRef(user) {
    try {
      const els = bodyRefEls(user);
      const a = els[els.length - 1];
      if (!a) return;
      const doc = a.ownerDocument;
      const r = doc.createRange();
      const next = a.nextSibling;
      if (next && next.nodeType === 3 && /^[\s\u00a0]/.test(next.textContent)) r.setStart(next, 1);
      else r.setStartAfter(a);
      r.collapse(true);
      const sel = doc.defaultView.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      const ed = tinyEditor();
      if (ed && ed.selection && typeof ed.selection.setRng === 'function') ed.selection.setRng(r);
    } catch {}
  }
  async function mentionUser(user, display) {
    const log = { ref: refWiki(user), steps: [] };
    if (document.documentElement.classList.contains('uhub-comments-collapsed')) {
      const cb = gid('uhub-collapse-btn');
      if (cb) { cb.click(); log.steps.push('expanded'); await sleep(60); }
    }
    if (!acEl()) {
      showToast('Não há campo de comentário nesta issue', 3000);
      return 'noform';
    }
    try { acSetOpen(true); } catch (e) { acPreLog(e); }
    let slowShown = false;
    const slowT = setTimeout(() => { slowShown = true; showToast(`Inserindo ${refLabel(user)}…`, 8000); }, 1500);
    let res = false;
    try {
      const gen = editorGen;
      res = await mentionUserInner(user, display, log, gen);
      return res;
    } finally {
      clearTimeout(slowT);
      if (slowShown && res && res !== 'dup') showToast(`✓ ${refLabel(user)} inserido`, 1200);
    }
  }
  // Cancelar/enviar o comentario encerra qualquer insercao em andamento
  let editorGen = 0;

  // ---------- Janela de editar comentario sem salto ----------
  // O Jira busca o formulario no servidor e monta o editor a cada abertura; a barra de botoes descia 175 px na
  // frente da pessoa. O CSS deixa a janela invisivel ate aqui confirmarmos editor pronto e tamanho estavel.
  const ecW = { running: false };
  function ecVeilLog(e) { try { diag({ kind: 'ec-veil', err: String((e && e.message) || e) }); } catch {} }
  // Veu da janela de edicao: ligado no clique em Editar (antes do Jira montar a janela) e desligado quando o editor fica pronto
  let ecTok = 0;
  let ecPoll = null;
  function ecOpening(on) {
    try {
      const root = document.documentElement;
      clearInterval(ecPoll);
      ecPoll = null;
      if (!on) { root.classList.remove('uhub-ec-opening'); return; }
      root.classList.add('uhub-ec-opening');
      ecTok += 1;
      const tok = ecTok;
      // seguranca: se algo falhar, a janela aparece sozinha em ate 7 s
      setTimeout(() => { try { if (tok === ecTok) root.classList.remove('uhub-ec-opening'); } catch (e) { ecVeilLog(e); } }, 7000);
      // o Jira pode exibir a janela so trocando atributos (sem nova montagem): confere de perto ate ela ficar pronta
      ecPoll = setInterval(() => {
        try {
          if (!root.classList.contains('uhub-ec-opening')) { clearInterval(ecPoll); ecPoll = null; return; }
          ecVeilKick();
        } catch (e) { ecVeilLog(e); }
      }, 50);
    } catch (e) { ecVeilLog(e); }
  }
  try {
    document.addEventListener('pointerdown', (ev) => {
      try {
        if (!state.applied || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
        const a = ev.target && ev.target.closest ? ev.target.closest('a.edit-comment, a[id^="edit_comment_"], a[href*="EditComment"]') : null;
        if (a && !ieWants(a)) ecOpening(true);
      } catch (e) { ecVeilLog(e); }
    }, true);
  } catch (e) { ecVeilLog(e); }
  function ecEditorOf(dlg) {
    try {
      const tm = pageWin().tinymce;
      const rich = dlg.querySelector('rich-editor[id]');
      return tm && rich && typeof tm.get === 'function' ? tm.get(rich.id) : null;
    } catch (e) { return null; }
  }
  function ecVeilKick() {
    try {
      if (ecW.running) return;
      const d = gid('edit-comment');
      if (!d) return;
      const r0 = d.getBoundingClientRect();
      const shown = r0.width > 0 && r0.height > 0;
      // janela fechada: tira a marca; cada abertura traz um formulario novo (textarea nova) e nasce velada
      if (!shown) { if (d.classList.contains('uhub-ec-ready')) d.classList.remove('uhub-ec-ready'); return; }
      const ta0 = d.querySelector('textarea');
      if (!ta0 || ta0 === ecW.doneTa) return;
      if (d.classList.contains('uhub-ec-ready')) d.classList.remove('uhub-ec-ready');
      ecOpening(true);
      ecW.running = true;
      const t0 = performance.now();
      let last = '';
      let since = t0;
      const done = (why) => {
        ecW.running = false;
        try {
          const cur = gid('edit-comment');
          if (!cur) return;
          cur.classList.add('uhub-ec-ready');
          ecW.doneTa = cur.querySelector('textarea');
          ecOpening(false);
          if (why === 'ok') {
            const ta = cur.querySelector('textarea');
            const sel = cur.querySelector('.editor-toggle-tabs li.aui-nav-selected[data-mode]');
            const m = sel ? sel.getAttribute('data-mode') : '';
            const ed = ecEditorOf(cur);
            if (m !== 'source' && ed && typeof ed.focus === 'function') ed.focus();
            else if (ta && document.activeElement !== ta) ta.focus({ preventScroll: true });
          }
          // so falhas (tempo esgotado) ficam no diagnostico
          if (why !== 'ok') diag({ kind: 'ec-veil', end: why });
        } catch (e) { ecVeilLog(e); }
      };
      const tick = () => {
        try {
          const dlg = gid('edit-comment');
          if (!dlg) { ecW.running = false; return; }
          const r = dlg.getBoundingClientRect();
          // fechada antes de ficar pronta: para sem marcar
          if (!(r.width > 0 && r.height > 0)) { ecW.running = false; return; }
          if (performance.now() - t0 > 6000) { done('timeout'); return; }
          const ta = dlg.querySelector('textarea');
          const sel = dlg.querySelector('.editor-toggle-tabs li.aui-nav-selected[data-mode]');
          const m = sel ? sel.getAttribute('data-mode') : '';
          const f = dlg.querySelector('iframe');
          let ready = false;
          if (ta && !ta.disabled) {
            if (!dlg.querySelector('.jira-wikifield, rich-editor, .editor-toggle-tabs') || m === 'source') ready = true;
            else if (f) {
              let body = null;
              try { body = f.contentDocument ? f.contentDocument.body : null; } catch (e) { body = null; }
              let tm = null;
              try { tm = pageWin().tinymce; } catch (e) { tm = null; }
              const ed = ecEditorOf(dlg);
              ready = !!(body && (!tm || (ed && ed.initialized !== false)));
            }
          }
          const fh = f ? Math.round(f.getBoundingClientRect().height) : 0;
          const key = `${Math.round(r.top)}|${Math.round(r.height)}|${fh}`;
          if (key !== last) { last = key; since = performance.now(); }
          else if (ready && (m !== 'wysiwyg' || fh > 20) && performance.now() - since >= 300) { done('ok'); return; }
        } catch (e) { ecVeilLog(e); done('erro'); return; }
        setTimeout(tick, 40);
      };
      tick();
    } catch (e) { ecW.running = false; ecVeilLog(e); }
  }
  // ---------- Editar comentario no lugar ---------- O Editar abre o MESMO formulario da janela do Jira dentro do comentario (editor, mencoes e visibilidade do Jira). Salva enviando esse formulario e confere no REST; falha ao abrir = janela normal do Jira.
  const ie = { el: null, a: null, cid: '', orig: '', upd: '', action: '', h0: 0, saving: false, bypass: false, locked: false, pre: new Map(), docs: new WeakSet() };
  const IE_LINK = 'a.edit-comment, a[id^="edit_comment_"]';
  function ieLog(e, where) { try { diag({ kind: 'ie', where: where || '', err: String((e && e.message) || e).slice(0, 300) }); } catch {} }
  function ieCid(a) { try { return new URL(a.getAttribute('href') || '', location.href).searchParams.get('commentId') || ''; } catch (e) { return ''; } }
  function ieMotion() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; } catch (e) { return 'auto'; } }
  function ieKey() { return getIssueKey() || state.issueKey || ''; }
  function ieWants(a) {
    try { return !!(state.applied && !ie.bypass && a && a.closest && a.closest('#uhub-sidebar-scroll .activity-comment[id^="comment-"]') && /^\d+$/.test(ieCid(a)) && ieKey()); } catch (e) { return false; }
  }
  // formulario + data da ultima alteracao, pedidos ao passar o mouse no Editar (o clique ja encontra tudo pronto)
  function iePrefetch(a) {
    const cid = ieCid(a);
    const hit = ie.pre.get(cid);
    if (hit && Date.now() - hit.t < 30000) return hit.p;
    const p = (async () => {
      const u = new URL(a.getAttribute('href') || '', location.href);
      if (u.origin !== location.origin) throw new Error('destino');
      u.searchParams.set('decorator', 'dialog');
      u.searchParams.set('inline', 'true');
      const [fr, rr] = await Promise.all([
        fetch(u.href, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'text/html, */*' } }),
        fetch(`${jiraBaseUrl()}/rest/api/2/issue/${encodeURIComponent(ieKey())}/comment/${cid}`, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } }).catch(() => null),
      ]);
      if (!fr.ok) throw new Error(`form ${fr.status}`);
      const doc = new DOMParser().parseFromString(await fr.text(), 'text/html');
      if (isLoginPage(doc)) throw new Error('sessao');
      const form = doc.querySelector('form#comment-edit');
      if (!form || !form.querySelector('textarea[name="comment"]')) throw new Error('sem-form');
      let upd = '';
      try { if (rr && rr.ok) upd = String((await rr.json()).updated || ''); } catch (e) { upd = ''; }
      // o endereco de envio e relativo ao endereco do formulario (/secure/), como na janela do Jira
      return { form, action: new URL(form.getAttribute('action') || 'EditComment.jspa', u.href).href, upd };
    })();
    ie.pre.set(cid, { t: Date.now(), p });
    p.catch(() => ie.pre.delete(cid));
    return p;
  }
  function ieMode(w) { const s = w.querySelector('.editor-toggle-tabs li.aui-nav-selected[data-mode]'); return s ? s.getAttribute('data-mode') : ''; }
  function ieReady(w) {
    const ta = w.querySelector('textarea[name="comment"]');
    if (!ta || ta.disabled) return false;
    if (!w.querySelector('rich-editor, .editor-toggle-tabs')) return true;
    const m = ieMode(w);
    if (m === 'source') return true;
    const ed = ecEditorOf(w);
    const f = w.querySelector('iframe');
    let b = null;
    try { b = f && f.contentDocument ? f.contentDocument.body : null; } catch (e) { b = null; }
    if (!(m === 'wysiwyg' && ed && ed.initialized !== false && b)) return false;
    // o Jira so revela o editor (tox) depois de carregar o texto: antes disso o iframe ainda esta vazio
    const tox = w.querySelector('.tox.tox-tinymce');
    if (!tox || getComputedStyle(tox).visibility === 'hidden' || tox.getBoundingClientRect().height < 20) return false;
    if (normWiki(ta.value) && !b.textContent.trim() && !b.querySelector('img')) return false;
    return true;
  }
  // medidas do editor aberto (barra de cima, area de texto, rodape), aprendidas por largura da coluna: esqueleto e editor real nascem do mesmo tamanho
  const IE_GEO_KEY = 'uhub-ie-geo2';
  // medidas reais do editor do Jira (barra 42, rodape 79): a primeira abertura ja nasce no tamanho certo
  const IE_GEO_DEF = { tb: 42, ft: 79 };
  // area de escrita: automatica entre 120 px e metade da tela; pela alca, entre 120 px e 80% da tela
  const IE_MIN_H = 120;
  const IE_H_KEY = 'uhub-ie-h';
  function ieMaxH(auto) { return Math.max(IE_MIN_H, Math.round((auto ? 0.5 : 0.8) * window.innerHeight)); }
  function ieClampH(v, auto) { return Math.round(Math.min(Math.max(Number(v) || 0, IE_MIN_H), ieMaxH(auto))); }
  function ieManualH() { try { const v = Number(GM_getValue(IE_H_KEY, 0)); return v > 0 ? v : 0; } catch (e) { return 0; } }
  function ieCurH(w) { return parseFloat(w.style.getPropertyValue('--uhub-ie-edh')) || 0; }
  function ieSetH(w, v) {
    try {
      const s = `${v}px`;
      if (w.style.getPropertyValue('--uhub-ie-edh') !== s) w.style.setProperty('--uhub-ie-edh', s);
      const g = w.querySelector(':scope > .uhub-ie-grip');
      if (!g) return;
      [['aria-valuenow', String(v)], ['aria-valuemin', String(IE_MIN_H)], ['aria-valuemax', String(ieMaxH(false))]].forEach(([k, x]) => { if (g.getAttribute(k) !== x) g.setAttribute(k, x); });
    } catch (e) { ieLog(e, 'set-h'); }
  }
  // posicao da alca = topo real do editor (a barra pode quebrar linha em coluna estreita); so escreve se mudou
  function ieGripPos(w) {
    try {
      const ed = ieMode(w) === 'source' ? w.querySelector('textarea[name="comment"]') : w.querySelector('.tox.tox-tinymce');
      if (!ed) return;
      const t = Math.round(ed.getBoundingClientRect().top - w.getBoundingClientRect().top);
      const s = `${t}px`;
      if (t >= 0 && t < 400 && w.style.getPropertyValue('--uhub-ie-tb') !== s) w.style.setProperty('--uhub-ie-tb', s);
    } catch (e) { ieLog(e, 'grip-pos'); }
  }
  // automatico: acompanha o texto enquanto voce digita (no modo Texto so cresce)
  let ieFitRaf = 0;
  function ieFitSoon() { if (!ieFitRaf) ieFitRaf = requestAnimationFrame(() => { ieFitRaf = 0; ieFit(); }); }
  function ieFit() {
    try {
      const w = ie.el;
      if (!w || !w.classList.contains('uhub-ie-ready') || ieManualH() || ie.drag) return;
      let need = 0;
      if (ieMode(w) === 'source') {
        const ta = w.querySelector('textarea[name="comment"]');
        if (!ta) return;
        need = Math.max(ta.scrollHeight, ieCurH(w));
      } else {
        const f = w.querySelector('.tox iframe') || w.querySelector('iframe');
        let d = null;
        try { d = f ? f.contentDocument : null; } catch (e) { d = null; }
        if (!d || !d.body || !d.defaultView) return;
        const s = d.defaultView.getComputedStyle(d.body);
        need = d.body.scrollHeight + (parseFloat(s.marginTop) || 0) + (parseFloat(s.marginBottom) || 0);
      }
      ieSetH(w, ieClampH(need, true));
    } catch (e) { ieLog(e, 'fit'); }
  }
  function ieGripDown(ev) {
    try {
      const g = ev.target && ev.target.closest ? ev.target.closest('.uhub-ie > .uhub-ie-grip') : null;
      if (!g || ev.button !== 0 || g.parentElement !== ie.el) return;
      const w = ie.el;
      ev.preventDefault();
      const y0 = ev.clientY;
      const h0 = ieCurH(w);
      let y = y0;
      let raf = 0;
      let ended = false;
      ie.drag = true;
      g.classList.add('uhub-dragging');
      document.documentElement.classList.add('uhub-ie-resizing');
      try { g.setPointerCapture(ev.pointerId); } catch (e) { /* sem captura: segue pelos eventos do proprio elemento */ }
      const move = (e) => { y = e.clientY; if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (ie.el === w) ieSetH(w, ieClampH(h0 + y - y0, false)); }); };
      const up = () => {
        if (ended) return;
        ended = true;
        try {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          ['pointermove', 'pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => g.removeEventListener(t, t === 'pointermove' ? move : up));
          ie.drag = false;
          g.classList.remove('uhub-dragging');
          document.documentElement.classList.remove('uhub-ie-resizing');
          if (ie.el !== w || Math.abs(y - y0) < 2) return;
          const n = ieClampH(h0 + y - y0, false);
          ieSetH(w, n);
          GM_setValue(IE_H_KEY, n);
        } catch (e) { ieLog(e, 'grip-up'); }
      };
      g.addEventListener('pointermove', move);
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => g.addEventListener(t, up));
    } catch (e) { ieLog(e, 'grip-down'); }
  }
  function ieGripKey(ev) {
    try {
      const g = ev.target && ev.target.closest ? ev.target.closest('.uhub-ie > .uhub-ie-grip') : null;
      if (!g || g.parentElement !== ie.el) return;
      const w = ie.el;
      const cur = ieCurH(w);
      const step = ev.shiftKey ? 64 : 16;
      let v = null;
      if (ev.key === 'ArrowUp') v = cur - step;
      else if (ev.key === 'ArrowDown') v = cur + step;
      else if (ev.key === 'Home') v = IE_MIN_H;
      else if (ev.key === 'End') v = ieMaxH(false);
      if (v === null) return;
      ev.preventDefault();
      ev.stopPropagation();
      const n = ieClampH(v, false);
      ieSetH(w, n);
      GM_setValue(IE_H_KEY, n);
    } catch (e) { ieLog(e, 'grip-key'); }
  }
  function ieGeoAll() { try { const v = JSON.parse(GM_getValue(IE_GEO_KEY, '{}')); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }
  function ieGeoGet(w) {
    const all = ieGeoAll();
    const ks = Object.keys(all).map(Number).filter((k) => k > 0);
    if (!ks.length) return IE_GEO_DEF;
    const k = ks.sort((a, b) => Math.abs(a - w) - Math.abs(b - w))[0];
    return Object.assign({}, IE_GEO_DEF, all[String(k)]);
  }
  function ieGeoPredict(w, h) {
    const g = ieGeoGet(w);
    const m = ieManualH();
    // texto lido + 16 px de margem interna do editor (medido: 223 -> 239); altura escolhida pela alca tem prioridade
    const area = m ? ieClampH(m, false) : ieClampH(h + 16, true);
    return { tb: g.tb, ft: g.ft, area, total: g.tb + area + g.ft };
  }
  function ieGeoLearn(wrap, form, h0) {
    try {
      const tox = wrap.querySelector('.tox.tox-tinymce');
      if (!tox || !form) return;
      const fr = form.getBoundingClientRect();
      const tr = tox.getBoundingClientRect();
      const w = Math.round(fr.width);
      if (w < 200 || tr.height < 20) return;
      const all = ieGeoAll();
      const k = String(Math.round(w / 50) * 50);
      const old = Object.assign({}, IE_GEO_DEF, all[k]);
      const g = { tb: Math.round(tr.top - fr.top), ft: Math.round(fr.bottom - tr.bottom) };
      if (!(g.tb >= 0 && g.tb < 300 && g.ft >= 0 && g.ft < 400)) return;
      all[k] = g;
      const out = {};
      Object.keys(all).slice(-8).forEach((x) => { out[x] = all[x]; });
      GM_setValue(IE_GEO_KEY, JSON.stringify(out));
    } catch (e) { ieLog(e, 'geo'); }
  }
  // medidas de versoes antigas da edicao, sem uso: esvaziadas uma vez (so grava se ainda houver valor)
  try { ['uhub-ie-chrome', 'uhub-ie-geo'].forEach((k) => { const v = GM_getValue(k, null); if (v !== null && v !== '') GM_setValue(k, ''); }); } catch (e) { ieLog(e, 'old-keys'); }
  async function ieOpen(a) {
    const c = a.closest('.activity-comment[id^="comment-"]');
    const body = c && c.querySelector('.twixi-wrap.verbose > .action-body');
    if (!body) throw new Error('sem-corpo');
    const cid = ieCid(a);
    if (ie.el) {
      if (ie.cid === cid && ie.el.isConnected) { ieFocus(); return; }
      if (ie.el.isConnected && ieDirty()) {
        ie.el.scrollIntoView({ block: 'nearest', behavior: ieMotion() });
        ieFocus();
        showToast('Salve ou cancele a edição aberta primeiro', 2500);
        return;
      }
      ieClose(false);
    }
    if (c.classList.contains('collapsed')) { c.classList.remove('collapsed'); c.classList.add('expanded'); }
    const br = body.getBoundingClientRect();
    const h = Math.round(br.height);
    const geo = ieGeoPredict(Math.round(br.width), h);
    const wrap = mk('div');
    wrap.className = 'uhub-ie';
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', 'Editar comentário');
    wrap.setAttribute('aria-busy', 'true');
    wrap.style.height = `${geo.total}px`;
    wrap.style.setProperty('--uhub-ie-tb', `${geo.tb}px`);
    wrap.style.setProperty('--uhub-ie-edh', `${geo.area}px`);
    const sk = mk('div');
    sk.className = 'uhub-ie-sk';
    sk.setAttribute('aria-hidden', 'true');
    sk.innerHTML = '<i class="sk-bar"></i><i class="sk-area"></i><i class="sk-opts"></i><i class="sk-btn sk-save"></i><i class="sk-btn sk-cancel"></i>';
    wrap.appendChild(sk);
    const sa0 = scrollAreaEl();
    ie.keepTop = sa0 ? { sa: sa0, top: sa0.scrollTop } : null;
    body.after(wrap);

    c.classList.add('uhub-ie-on');
    a.classList.add('uhub-ie-active');
    Object.assign(ie, { el: wrap, a, cid, h0: h, saving: false, restored: false, html0: null });
    ieLock(true);
    let data;
    try { data = await iePrefetch(a); } catch (e) { if (ie.el === wrap) ieClose(false); throw e; }
    if (ie.el !== wrap) return;
    ie.pre.delete(cid);
    const form = document.importNode(data.form, true);
    const ta = form.querySelector('textarea[name="comment"]');
    Object.assign(ie, { action: data.action, upd: data.upd, orig: ta ? ta.value : '' });
    // rascunho guardado: entra no campo Texto e no conteudo inicial do Visual (mesmo formato que o Jira usa), antes de o editor montar
    try {
      const dr = ieDraftAll()[cid];
      if (dr && ta && normWiki(dr.wiki) !== normWiki(ta.value)) {
        const html = await ieRenderWiki(dr.wiki);
        if (ie.el !== wrap) return;
        const re = form.querySelector('rich-editor');
        if (html === null) showToast('Não foi possível recuperar o rascunho desta edição', 3000);
        else {
          ta.value = dr.wiki;
          if (re) {
            const box = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html').body.firstElementChild;
            const frag = document.createDocumentFragment();
            if (box) Array.from(box.childNodes).forEach((n) => frag.appendChild(document.importNode(n, true)));
            re.replaceChildren(frag);
          }
          ie.restored = true;
          // data do comentario quando o rascunho foi feito: se mudou depois, o aviso de conflito aparece ao salvar
          if (dr.upd) ie.upd = dr.upd;
        }
      }
    } catch (e) { ieLog(e, 'draft-restore'); }
    wrap.appendChild(form);

    // o aviso de conteudo novo faz o Jira marcar a lista de comentarios como area de soltar anexos: guarda que a marca nao era dela, para desfazer ao fechar
    try { const mc = q1('#activitymodule > .mod-content'); if (mc && !mc.classList.contains('issue-drop-zone')) mc.setAttribute('data-uhub-ie-dz', '1'); } catch (e) { ieLog(e, 'dz-mark'); }
    jiraContentAdded(wrap, 'dialogReady');
    ieWaitReady(wrap, a);
  }
  // pronto = editor montado e tamanho parado por 250 ms; 8 s sem isso = janela normal do Jira
  function ieWaitReady(w, a) {
    const t0 = performance.now();
    let last = '';
    let since = t0;
    const tick = () => {
      try {
        if (ie.el !== w || !w.isConnected) return;
        const ok = ieReady(w);
        // foco dado ainda invisivel: a barra de ferramentas que cresce ao focar ja se acomoda antes de aparecer
        if (ok && !w.dataset.uhubF) { w.dataset.uhubF = '1'; ieFocus(); }
        const fm = w.querySelector('form');
        const tx = w.querySelector('.tox.tox-tinymce');
        const key = `${fm ? Math.round(fm.getBoundingClientRect().height) : 0}|${tx ? Math.round(tx.getBoundingClientRect().height) : 0}|${ok}|${ieMode(w)}`;
        if (key !== last) { last = key; since = performance.now(); }
        if (ok && performance.now() - since >= 250) { ieShow(w); return; }
        if (performance.now() - t0 > 8000) { ieClose(false); ieFallback(a, 'editor nao ficou pronto'); return; }
      } catch (e) { ieLog(e, 'ready'); ieClose(false); ieFallback(a, e); return; }
      setTimeout(tick, 40);
    };
    tick();
  }
  function ieShow(w) {
    try {
      const form = w.querySelector('form');
      const cur = w.getBoundingClientRect().height;
      const H = form ? form.getBoundingClientRect().height : cur;

      ieGeoLearn(w, form, ie.h0 || 0);
      ie.keepTop = null;
      w.classList.add('uhub-ie-ready');
      w.removeAttribute('aria-busy');
      const sk = w.querySelector('.uhub-ie-sk');
      if (sk) sk.remove();
      if (!w.querySelector(':scope > .uhub-ie-grip')) {
        const g = mk('div');
        g.className = 'uhub-ie-grip';
        g.tabIndex = 0;
        g.setAttribute('role', 'separator');
        g.setAttribute('aria-orientation', 'horizontal');
        g.setAttribute('aria-label', 'Altura do editor: arraste ou use as setas; duplo clique volta ao automático');
        g.title = 'Arraste para ajustar a altura · duplo clique: automático';
        w.appendChild(g);
      }
      ieSetH(w, ieCurH(w));
      ieGripPos(w);
      // conteudo do editor no momento em que aparece: base para saber se houve alteracao de verdade
      try { const ed0 = ecEditorOf(w); ie.html0 = ed0 && typeof ed0.getContent === 'function' ? ed0.getContent() : null; } catch (e) { ie.html0 = null; ieLog(e, 'html0'); }
      if (ie.restored) showToast('Rascunho desta edição recuperado', 2500);
      try {
        if (ie.ro) ie.ro.disconnect();
        ie.ro = null;
        if (typeof ResizeObserver === 'function') { ie.ro = new ResizeObserver(() => { try { if (ie.el === w) ieGripPos(w); } catch (e) { ieLog(e, 'ro'); } }); ie.ro.observe(w); }
      } catch (e) { ieLog(e, 'ro-init'); }
      ieBindKeys(w);
      let fin = false;
      const finish = () => {
        try {
          if (fin) return;
          fin = true;
          w.removeEventListener('transitionend', onEnd);
          ['height', 'transition', 'overflow'].forEach((p) => { if (w.style.getPropertyValue(p)) w.style.removeProperty(p); });
          if (ie.el !== w) return;
          w.scrollIntoView({ block: 'nearest', behavior: ieMotion() });
          ieFocus();
        } catch (e) { ieLog(e, 'show-end'); }
      };
      const onEnd = (ev) => { if (ev.target === w && ev.propertyName === 'height') finish(); };
      // sem animacao de altura: a area de escrita tem altura definida pelo script, entao o espaco reservado ja e o final
      finish();
    } catch (e) { ieLog(e, 'show'); }
  }
  function ieFocus() {
    try {
      const w = ie.el;
      if (!w) return;
      const ed = ecEditorOf(w);
      if (ieMode(w) === 'wysiwyg' && ed && typeof ed.focus === 'function') { ed.focus(); return; }
      const ta = w.querySelector('textarea[name="comment"]');
      if (ta) ta.focus({ preventScroll: true });
    } catch (e) { ieLog(e, 'focus'); }
  }
  function ieDirty() {
    try {
      const w = ie.el;
      if (!w) return false;
      if (ie.restored) return true;
      const ed = ecEditorOf(w);
      if (ieMode(w) === 'wysiwyg' && ed && typeof ed.getContent === 'function') {
        if (typeof ie.html0 === 'string') return ed.getContent() !== ie.html0;
        if (typeof ed.isDirty === 'function') return !!ed.isDirty();
      }
      const ta = w.querySelector('textarea[name="comment"]');
      return !!ta && normWiki(ta.value) !== normWiki(ie.orig);
    } catch (e) { return true; }
  }
  // texto em wiki do Jira: no modo Visual passa pelo conversor do proprio Jira
  async function ieWiki(w) {
    const ta = w.querySelector('textarea[name="comment"]');
    const ed = ecEditorOf(w);
    if (ieMode(w) !== 'wysiwyg' || !ed) return ta ? ta.value : null;
    const conv = pageWin().require('jira/editor/converter');
    const r = await Promise.race([Promise.resolve(conv.convert(ed.getContent())), sleep(5000).then(() => { throw new Error('conversor sem resposta'); })]);
    return String(r === undefined || r === null ? '' : r);
  }
  async function ieFetchComment(cid, rendered) {
    const r = await fetch(`${jiraBaseUrl()}/rest/api/2/issue/${encodeURIComponent(ieKey())}/comment/${cid}${rendered ? '?expand=renderedBody' : ''}`, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`REST ${r.status}`);
    return r.json();
  }
  async function ieSave() {
    const w = ie.el;
    if (!w || ie.saving || ie.ask || !w.classList.contains('uhub-ie-ready')) return;
    // nada mudou: fecha sem enviar (o texto nao e regravado pela conversao do modo Visual)
    if (!ieDirty()) { try { ieDraftPut(ie.cid, null); } catch (e) { ieLog(e, 'draft-del'); } ieClose(true); return; }
    const cid = ie.cid;
    ie.saving = true;
    w.classList.add('uhub-ie-saving');
    w.setAttribute('aria-busy', 'true');
    try {
      const wiki = await ieWiki(w);
      if (ie.el !== w) return;
      if (wiki === null) throw new Error('sem-campo');
      if (!normWiki(wiki)) { showToast('O comentário não pode ficar vazio', 2500); return; }
      // alguem alterou o comentario enquanto voce editava: pergunta antes de sobrescrever
      const now0 = await ieFetchComment(cid, false).catch(() => null);
      if (ie.el !== w) return;
      if (now0 && ie.upd && now0.updated && now0.updated !== ie.upd) {
        const who = (now0.updateAuthor && now0.updateAuthor.displayName) || 'Outra pessoa';
        const ok = await ieAsk(`${who} alterou este comentário enquanto você editava. Salvar o seu texto por cima?`, 'Salvar por cima', 'Voltar a editar');
        if (!ok || ie.el !== w) { if (ie.el === w) ieFocus(); return; }
        ie.upd = now0.updated;
      }
      const form = w.querySelector('form');
      const ta = w.querySelector('textarea[name="comment"]');
      if (!form || !ta) throw new Error('sem-form');
      ta.value = wiki;
      const fd = new FormData(form);
      fd.set('comment', wiki);
      // mesmo formato da janela do Jira (campos de texto, sem arquivos)
      const body = new URLSearchParams();
      fd.forEach((v, k) => { if (typeof v === 'string') body.append(k, v); });
      const u = new URL(ie.action);
      if (u.origin !== location.origin) throw new Error('destino');
      u.searchParams.set('decorator', 'dialog');
      u.searchParams.set('inline', 'true');
      // redirect manual: sucesso do Jira e um redirecionamento para a issue (nao baixa a pagina inteira)
      const r = await fetch(u.href, { method: 'POST', body, credentials: 'same-origin', cache: 'no-store', redirect: 'manual', headers: { 'X-Atlassian-Token': 'no-check', Accept: 'text/html, */*' } });
      if (r.type !== 'opaqueredirect' && r.status >= 400) throw new Error(`HTTP ${r.status}`);
      if (r.type !== 'opaqueredirect') {
        const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
        if (isLoginPage(doc)) { showToast('Sua sessão do Jira expirou. Entre de novo; o texto continua aqui.', 5000); return; }
        const err = doc.querySelector('form .error, .aui-message-error');
        const msg = err ? cleanText(err.textContent) : '';
        if (msg) { showToast(msg.slice(0, 160), 5000); return; }
      }
      // confirmacao no Jira: o texto salvo (ou a data de alteracao) precisa ter mudado
      const c = await ieFetchComment(cid, true);
      if (!c || !(normWiki(c.body) === normWiki(wiki) || (ie.upd && c.updated && c.updated !== ie.upd))) throw new Error('nao confirmado');
      if (ie.el !== w) return;
      ieRender(w, c);
      try { ieDraftPut(cid, null); } catch (e) { ieLog(e, 'draft-del'); }
      ieClose(true);
      showToast('Comentário salvo', 1600);
      ieRefreshOne(cid);
    } catch (e) {
      ieLog(e, 'save');
      showToast('Não foi possível salvar. O texto continua aqui; tente de novo.', 4000);
    } finally {
      ie.saving = false;
      if (ie.el === w) { w.classList.remove('uhub-ie-saving'); w.removeAttribute('aria-busy'); }
    }
  }
  // texto novo ja formatado pelo Jira, no mesmo lugar (sem recarregar a lista nem mexer na rolagem)
  function ieRender(w, c) {
    try {
      const cm = w.closest('.activity-comment');
      const body = cm && cm.querySelector('.twixi-wrap.verbose > .action-body');
      if (!body || typeof c.renderedBody !== 'string') return;
      const d = new DOMParser().parseFromString(`<div>${c.renderedBody}</div>`, 'text/html');
      const box = d.body.firstElementChild;
      if (!box) return;
      const frag = document.createDocumentFragment();
      Array.from(box.childNodes).forEach((n) => frag.appendChild(document.importNode(n, true)));
      body.replaceChildren(frag);
      jiraContentAdded(body);
    } catch (e) { ieLog(e, 'render'); }
  }
  // Pergunta dentro do comentario, por cima dos botoes. Resolve true/false; Esc = nao; fechar a edicao = nao
  function ieAskEnd(v) { try { if (ie.ask) ie.ask.done(v); } catch (e) { ieLog(e, 'ask-end'); } }
  function ieAsk(msg, yes, no) {
    return new Promise((resolve) => {
      try {
        const w = ie.el;
        if (!w) { resolve(false); return; }
        ieAskEnd(false);
        const bar = mk('div');
        bar.className = 'uhub-ie-ask';
        bar.setAttribute('role', 'alertdialog');
        bar.setAttribute('aria-label', msg);
        const p = mk('span');
        p.className = 'uhub-ie-ask-msg';
        p.textContent = msg;
        p.title = msg;
        const mkB = (label, val, primary) => {
          const b = mk('button');
          b.type = 'button';
          b.className = primary ? 'aui-button aui-button-primary' : 'aui-button';
          b.textContent = label;
          b.addEventListener('click', (ev) => { try { ev.preventDefault(); ev.stopPropagation(); if (ie.ask && ie.ask.el === bar) ie.ask.done(val); } catch (e) { ieLog(e, 'ask-click'); } });
          return b;
        };
        const bn = mkB(no, false, false);
        bar.append(p, mkB(yes, true, true), bn);
        bar.addEventListener('keydown', (ev) => { try { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); if (ie.ask && ie.ask.el === bar) ie.ask.done(false); } } catch (e) { ieLog(e, 'ask-key'); } });
        ie.ask = { el: bar, done: (v) => { if (!ie.ask || ie.ask.el !== bar) return; ie.ask = null; bar.remove(); resolve(!!v); } };
        w.appendChild(bar);
        bn.focus({ preventScroll: true });
      } catch (e) { ieLog(e, 'ask'); resolve(false); }
    });
  }
  // Cancelar / Esc: com alteracoes, pergunta antes de descartar
  async function ieCancel() {
    try {
      const w = ie.el;
      if (!w || ie.ask) return;
      if (ieDirty()) {
        const ok = await ieAsk('Descartar as alterações deste comentário?', 'Descartar', 'Continuar editando');
        if (ie.el !== w) return;
        if (!ok) { ieFocus(); return; }
      }
      try { ieDraftPut(ie.cid, null); } catch (e) { ieLog(e, 'draft-del'); }
      ieClose(true);
    } catch (e) { ieLog(e, 'cancel'); }
  }
  // Rascunho por comentario (wiki do Jira), 7 dias; salvo 1 s depois de parar de digitar
  const IE_DRAFT_KEY = 'uhub-ie-drafts';
  let ieDraftT = 0;
  function ieDraftAll() { try { const v = JSON.parse(GM_getValue(IE_DRAFT_KEY, '{}')); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }
  function ieDraftPut(cid, rec) {
    if (!cid) return;
    const all = ieDraftAll();
    if (!rec && !all[cid]) return;
    if (rec) all[cid] = rec; else delete all[cid];
    const old = Date.now() - 7 * 864e5;
    Object.keys(all).forEach((k) => { if (!all[k] || !all[k].wiki || (all[k].at || 0) < old) delete all[k]; });
    GM_setValue(IE_DRAFT_KEY, JSON.stringify(all));
  }
  function ieDraftSoon() { clearTimeout(ieDraftT); ieDraftT = setTimeout(ieDraftSave, 1000); }
  async function ieDraftSave() {
    try {
      const w = ie.el;
      const cid = ie.cid;
      if (!w || !cid || ie.saving || !w.classList.contains('uhub-ie-ready')) return;
      if (!ieDirty()) { ieDraftPut(cid, null); return; }
      const wiki = await ieWiki(w);
      if (ie.el !== w || wiki === null || !normWiki(wiki)) return;
      ieDraftPut(cid, { wiki, at: Date.now(), upd: ie.upd || '' });
    } catch (e) { ieLog(e, 'draft'); }
  }
  // wiki -> HTML pelo proprio Jira (mesmo formato do conteudo inicial do editor Visual)
  async function ieRenderWiki(wiki) {
    const r = await fetch(`${jiraBaseUrl()}/rest/api/1.0/render`, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', Accept: 'text/html, */*', 'X-Atlassian-Token': 'no-check' }, body: JSON.stringify({ rendererType: 'atlassian-wiki-renderer', unrenderedMarkup: wiki, issueKey: ieKey() }) });
    return r.ok ? r.text() : null;
  }
  // Depois de salvar: so o cabecalho (selo "editado") e o resumo recolhido deste comentario vem do Jira; a lista nao recarrega
  async function ieRefreshOne(cid) {
    try {
      const doc = await fetchPanelDoc(COMMENT_TAB_KEY);
      const fresh = doc.querySelector(`#comment-${CSS.escape(cid)}`);
      const cur = commentEl(cid);
      if (!fresh || !cur || cur.querySelector('.uhub-ie')) return;
      [':scope > .twixi-wrap.verbose > .action-head', ':scope > .twixi-wrap.concise'].forEach((sel) => {
        const a = cur.querySelector(sel);
        const b = fresh.querySelector(sel);
        if (a && b) a.replaceWith(document.importNode(b, true));
      });
      cur.removeAttribute('data-uhub-reply');
      jiraContentAdded(cur);
      decorateReplyButtons();
      // so a sua edicao mudou: a verificacao automatica nao precisa recarregar o painel inteiro
      if (auto.running || !auto.lastList) return;
      const { list } = await fetchSnapshot();
      const others = (l) => l.filter((c) => c.id !== String(cid)).map((c) => `${c.id}:${c.version}`).sort().join('|');
      if (!auto.running && auto.lastList && list.some((c) => c.id === String(cid)) && others(list) === others(auto.lastList)) {
        auto.lastSignature = signatureOf(list);
        auto.lastList = list;
      }
    } catch (e) { ieLog(e, 'refresh-one'); }
  }
  function ieClose(refocus) {
    const w = ie.el;
    const a = ie.a;
    try { ieAskEnd(false); clearTimeout(ieDraftT); } catch (e) { ieLog(e, 'close-ask'); }
    try { Array.from(qa('#activitymodule > .mod-content[data-uhub-ie-dz]')).forEach((mc) => { mc.classList.remove('issue-drop-zone'); mc.removeAttribute('data-uhub-ie-dz'); }); } catch (e) { ieLog(e, 'dz-clean'); }
    Object.assign(ie, { el: null, a: null, cid: '', saving: false, keepTop: null, restored: false, html0: null, escLayer: false });

    try { if (ie.ro) ie.ro.disconnect(); ie.ro = null; ie.drag = false; document.documentElement.classList.remove('uhub-ie-resizing'); } catch (e) { ieLog(e, 'close-grip'); }
    try {
      if (w) {
        try { const ed = ecEditorOf(w); if (ed && typeof ed.remove === 'function') ed.remove(); } catch (e) { ieLog(e, 'editor-remove'); }
        w.remove();
      }
      Array.from(qa('.uhub-ie')).forEach((x) => x.remove());
      Array.from(qa('.uhub-ie-on')).forEach((x) => x.classList.remove('uhub-ie-on'));
      Array.from(qa('a.uhub-ie-active')).forEach((x) => x.classList.remove('uhub-ie-active'));
      if (refocus && a && a.isConnected) a.focus({ preventScroll: true });
    } catch (e) { ieLog(e, 'close'); }
    ieLock(false);
  }
  // pede ao Jira para nao recarregar a lista de comentarios enquanto ha edicao aberta
  function ieLock(on) {
    try {
      if (ie.locked === on) return;
      ie.locked = on;
      const w = pageWin();
      if (typeof w.require !== 'function') return;
      const ev = w.require('jira/util/events');
      const ty = w.require('jira/util/events/types');
      const t = ty && (on ? ty.LOCK_PANEL_REFRESHING : ty.UNLOCK_PANEL_REFRESHING);
      if (ev && t) ev.trigger(t, ['activitymodule']);
    } catch (e) { ieLog(e, 'lock'); }
  }
  // o Jira recriou o comentario durante a edicao: fecha limpo e avisa
  function ieSync() {
    try {
      if (ie.el && !ie.el.isConnected) {
        ieLog('comentario recriado durante a edicao', 'sync');
        showToast('A edição foi interrompida porque o Jira recarregou os comentários', 4000);
        ieClose(false);
      }
    } catch (e) { ieLog(e, 'sync'); }
  }
  function ieFallback(a, e) {
    ieLog(e, 'fallback');
    try {
      if (String((e && e.message) || e) === 'sessao') { showToast('Sua sessão do Jira expirou. Entre de novo para editar.', 5000); return; }
      if (!a || !a.isConnected) return;
      ie.bypass = true;
      ecOpening(true);
      a.click();
    } catch (x) { ieLog(x, 'fallback-click'); } finally { ie.bypass = false; }
  }
  // Ctrl/Cmd+Enter salva (captura: chega antes do Jira); Esc cancela se nada mudou
  function ieOnKey(ev) {
    try {
      // Esc: anota ja na captura (antes do Jira fechar o menu) se havia menu, lista ou sugestao aberta
      if (ev.key === 'Escape' && ie.el) ie.escLayer = !!(ie.el.querySelector('[aria-expanded="true"]') || q1('.aui-layer[aria-hidden="false"], aui-inline-dialog[open], .aui-inline-dialog[aria-hidden="false"]'));
      if (!ie.el || ev.key !== 'Enter' || !(ev.ctrlKey || ev.metaKey)) return;
      const t = ev.target;
      if (t && t.ownerDocument === document && !(t.closest && t.closest('.uhub-ie'))) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      ieSave();
    } catch (e) { ieLog(e, 'key'); }
  }
  function ieOnEsc(ev) {
    try {
      if (!ie.el || ev.key !== 'Escape' || ev.defaultPrevented) return;
      const t = ev.target;
      if (t && t.ownerDocument === document && !(t.closest && t.closest('.uhub-ie'))) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (ie.ask) { ieAskEnd(false); return; }
      if (ie.escLayer) { ie.escLayer = false; return; }
      if (ie.saving) return;
      ieCancel();
    } catch (e) { ieLog(e, 'esc'); }
  }
  // teclas digitadas dentro do editor visual (outro documento); religa se o Jira remontar o editor
  function ieBindKeys(w) {
    try {
      Array.from(w.querySelectorAll('iframe')).forEach((f) => {
        let d = null;
        try { d = f.contentDocument; } catch (e) { d = null; }
        if (!d || !d.defaultView || ie.docs.has(d)) return;
        ie.docs.add(d);
        d.defaultView.addEventListener('keydown', ieOnKey, true);
        d.addEventListener('keydown', ieOnEsc);
        d.addEventListener('input', () => { ieFitSoon(); ieDraftSoon(); });
        // texto maior que a altura escolhida: rola dentro do editor (o ajuste do Jira escondia a rolagem)
        try { if (d.head && !d.getElementById('uhub-ie-fcss')) { const st = d.createElement('style'); st.id = 'uhub-ie-fcss'; st.textContent = 'html { overflow-y: auto !important } body { overflow-y: visible !important }'; d.head.appendChild(st); } } catch (e) { ieLog(e, 'fcss'); }
      });
    } catch (e) { ieLog(e, 'keys'); }
  }
  try {
    window.addEventListener('click', (ev) => {
      try {
        const t = ev.target && ev.target.closest ? ev.target : null;
        if (!t) return;
        const cancel = t.closest('.uhub-ie a.cancel, .uhub-ie #comment-edit-cancel');
        if (cancel) { ev.preventDefault(); ev.stopImmediatePropagation(); if (!ie.saving) ieCancel(); return; }
        if (t.closest('.uhub-ie .editor-toggle-tabs') && ie.el) { const w = ie.el; [300, 1200].forEach((ms) => setTimeout(() => { if (ie.el === w) ieBindKeys(w); }, ms)); }
        if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
        const a = t.closest(IE_LINK);
        if (!a || !ieWants(a)) return;
        ev.preventDefault();
        ev.stopImmediatePropagation();
        ieOpen(a).catch((e) => ieFallback(a, e));
      } catch (e) { ieLog(e, 'click'); }
    }, true);
    window.addEventListener('keydown', ieOnKey, true);
    document.addEventListener('keydown', ieOnEsc);
    document.addEventListener('pointerdown', ieGripDown, true);
    document.addEventListener('keydown', ieGripKey, true);
    document.addEventListener('dblclick', (ev) => {
      try {
        const g = ev.target && ev.target.closest ? ev.target.closest('.uhub-ie > .uhub-ie-grip') : null;
        if (!g || g.parentElement !== ie.el) return;
        ev.preventDefault();
        GM_setValue(IE_H_KEY, 0);
        ieSetH(ie.el, ieClampH(ieCurH(ie.el), true));
        ieFit();
        showToast('Altura do editor: automática', 1400);
      } catch (e) { ieLog(e, 'grip-dbl'); }
    }, true);
    document.addEventListener('input', (ev) => { try { if (ie.el && ev.target && ev.target.closest && ev.target.closest('.uhub-ie')) { ieFitSoon(); ieDraftSoon(); } } catch (e) { ieLog(e, 'input'); } }, true);
    window.addEventListener('pagehide', () => { try { if (ie.el) ieDraftSave(); } catch (e) { ieLog(e, 'pagehide'); } });
    let ieRzRaf = 0;
    window.addEventListener('resize', () => {
      if (ieRzRaf) return;
      ieRzRaf = requestAnimationFrame(() => {
        ieRzRaf = 0;
        try { const w = ie.el; if (w && w.classList.contains('uhub-ie-ready')) { ieSetH(w, ieClampH(ieCurH(w), !ieManualH())); ieGripPos(w); } } catch (e) { ieLog(e, 'resize'); }
      });
    });
    // enquanto o editor monta escondido, o foco que o Jira/script da a ele nao pode rolar a coluna
    document.addEventListener('focusin', (ev) => {
      try {
        const k = ie.keepTop;
        if (!k || !ie.el || ie.el.classList.contains('uhub-ie-ready') || !ie.el.contains(ev.target)) return;
        requestAnimationFrame(() => { try { if (k.sa.isConnected && k.sa.scrollTop !== k.top) k.sa.scrollTop = k.top; } catch (e) { ieLog(e, 'keep'); } });
      } catch (e) { ieLog(e, 'focusin'); }
    }, true);
    document.addEventListener('submit', (ev) => {
      try {
        const f = ev.target;
        if (f && f.closest && f.closest('.uhub-ie')) { ev.preventDefault(); ev.stopImmediatePropagation(); ieSave(); }
      } catch (e) { ieLog(e, 'submit'); }
    }, true);
    document.addEventListener('pointerover', (ev) => {
      try {
        const a = ev.target && ev.target.closest ? ev.target.closest(IE_LINK) : null;
        if (a && ieWants(a)) iePrefetch(a).catch(() => {});
      } catch (e) { ieLog(e, 'hover'); }
    }, true);
  } catch (e) { ieLog(e, 'init'); }
  const cancelled = (gen) => gen !== editorGen || !acIsOpen();
  async function mentionUserInner(user, display, log, gen) {
    const wasOpen = acIsOpen();
    if (!(await openCommentForm())) {
      diag({ ...log, result: 'form-not-opened', editorState: captureEditorDiagnostic() });
      showToast('Não foi possível abrir o campo de comentário', 3000);
      return false;
    }
    log.mode = acMode();
    log.api = !!tinyEditor();
    if (!wasOpen) { await waitEditorSettled(); log.steps.push('settled'); }
    if (!wasOpen && !normWiki(acTextarea().value) && !bodyHasAnyText() && (readDrafts()[state.issueKey] || {}).wiki) {
      await restoreDraft();
      await waitEditorSettled(1200);
      log.steps.push('draft-restored');
    }
    const ta = acTextarea();
    const already = acMode() === 'source' ? hasMention(ta.value, user) : bodyHasMention(user);
    if (already) {
      diag({ ...log, result: 'dup' });
      return 'dup';
    }
    let ok = false;
    if (acMode() === 'source') {
      insertMentionAtCaret(ta, user);
      ok = hasMention(acTextarea().value, user);
      log.steps.push('source');
    } else {
      const before = wikiRefCount(ta.value, user);
      const how = editorInsertHtml(mentionHtml(user, display), { trailingSpace: true });
      log.steps.push(`insert:${how}`);
      if (how !== 'failed' && how !== 'no-body') {
        const fresh = () => bodyHasMention(user) && wikiRefCount((acTextarea() || {}).value, user) > before;
        await waitFor(fresh, 600, 30);
        await sleep(60);
        ok = fresh();
        log.steps.push(`verify:${ok}`);
        if (cancelled(gen)) { diag({ ...log, result: 'aborted' }); return 'aborted'; }
        if (!ok) removeInsertedMention(user);
      }
      if (!ok) {
        ok = await mentionViaConverter(user, display);
        log.steps.push(`converter:${ok}`);
        if (cancelled(gen)) { diag({ ...log, result: 'aborted' }); return 'aborted'; }
      }
      if (!ok && acIsOpen()) {
        await waitEditorSettled(1500);
        ok = mentionPresent(user) || await mentionViaConverter(user, display);
        log.steps.push(`retry:${ok}`);
      }
    }
    diag({ ...log, result: ok ? 'ok' : 'fail', wiki: (acTextarea() || {}).value });
    if (ok) watchMention(user, display);
    return ok;
  }
  // Citacao em lote de anexos: quebra linha simples (Shift+Enter) no mesmo paragrafo se a linha atual ja tiver texto e coloca cada anexo em sua propria linha na ordem de selecao.
  function lineHasTextBeforeWiki(before) {
    if (!before) return false;
    const lineStart = before.lastIndexOf('\n') + 1;
    const curLine = before.slice(lineStart).replace(/[ \t\u00a0]+/g, '');
    return curLine.length > 0;
  }
  function insertBatchAtCaretSource(ta, refs) {
    const v = ta.value;
    const touched = caretIsReal(ta);
    let start = touched && typeof ta.selectionStart === 'number' ? ta.selectionStart : v.length;
    let end = touched && typeof ta.selectionEnd === 'number' ? ta.selectionEnd : start;
    start = safeWikiCaret(v, Math.max(start, end));
    end = start;
    const before = v.slice(0, start);
    const after = v.slice(end);
    const pre = lineHasTextBeforeWiki(before) ? '\n' : '';
    const block = refs.map((r) => refWiki(r)).join('\n');
    const post = wikiSpaceAfter(after);
    const ins = `${pre}${block}${post}`;
    writeSourceText(before + ins + after);
    const caret = before.length + ins.length;
    try {
      ta.focus();
      ta.setSelectionRange(caret, caret);
    } catch {}
    markCaret(ta);
  }
  async function citeViaConverterBatch(refs) {
    if (!acIsOpen() || !refs.length) return false;
    const token = `UHUBBATCH${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    veilEditor(true);
    try {
      const placed = editorInsertHtml(token);
      const tokenPlaced = placed === 'api' || placed === 'native';
      await sleep(30);
      if (!(await setEditorMode('source'))) return false;
      const ta = acTextarea();
      let wiki = ta.value;
      const block = refs.map((r) => refWiki(r)).join('\n');
      if (tokenPlaced && wiki.includes(token)) {
        wiki = wiki.replace(token, (m, off, str) => {
          const before = str.slice(0, off).replace(/[ \t\u00a0]+$/, '');
          const after = str.slice(off + m.length);
          const pre = lineHasTextBeforeWiki(before) ? '\n' : '';
          return `${pre}${block}${wikiSpaceAfter(after)}`;
        });
      } else {
        const clean = wiki.split(token).join('').replace(/[ \t\u00a0]+$/, '');
        const pre = lineHasTextBeforeWiki(clean) ? '\n' : '';
        wiki = `${clean}${pre}${block} `;
      }
      if (!acIsOpen()) return false;
      writeSourceText(wiki);
      await setEditorMode('wysiwyg');
      await waitFor(() => refs.every((r) => bodyHasMention(r)), 2500, 30);
      const ok = refs.every((r) => mentionPresent(r));
      if (ok) {
        caretAfterRef(refs[refs.length - 1]);
        const b = acEditorBody();
        if (b) focusEditorBody(b);
      }
      return ok;
    } finally {
      removeStrayToken(token);
      veilEditor(false);
    }
  }
  async function citeRefs(refs) {
    if (!refs || !refs.length) return { ok: 0, dup: 0, fail: 0 };
    if (document.documentElement.classList.contains('uhub-comments-collapsed')) {
      const cb = gid('uhub-collapse-btn');
      if (cb) { cb.click(); await sleep(40); }
    }
    if (!acEl()) {
      showToast('Não há campo de comentário nesta issue', 3000);
      return { ok: 0, dup: 0, fail: 0, aborted: true };
    }
    const gen = editorGen;
    const wasOpen = acIsOpen();
    if (!(await openCommentForm())) {
      diag({ kind: 'cite-batch', count: refs.length, refs: refs.map(refWiki), result: 'form-not-opened', editorState: captureEditorDiagnostic() });
      showToast('Não foi possível abrir o campo de comentário', 3000);
      return { ok: 0, dup: 0, fail: refs.length, aborted: true };
    }
    if (!wasOpen) await waitEditorSettled();
    if (!wasOpen && !normWiki(acTextarea().value) && !bodyHasAnyText() && (readDrafts()[state.issueKey] || {}).wiki) {
      await restoreDraft();
      await waitEditorSettled(800);
    }
    if (cancelled(gen)) return { ok: 0, dup: 0, fail: 0, aborted: true };
    const ta = acTextarea();
    const mode = acMode();
    const toInsert = [];
    let dup = 0;
    for (const r of refs) {
      const already = mode === 'source'
        ? hasMention(ta.value, r)
        : (bodyHasMention(r) || hasMention(ta.value, r));
      if (already) dup += 1;
      else toInsert.push(r);
    }
    if (!toInsert.length) return { ok: 0, dup, fail: 0 };
    let ok = false;
    if (mode === 'source') {
      insertBatchAtCaretSource(ta, toInsert);
      ok = toInsert.every((r) => hasMention(acTextarea().value, r));
    } else {
      const html = toInsert.map((r) => mentionHtml(r, r.file)).join('<br>');
      const how = editorInsertHtml(html, { trailingSpace: true, startCleanLine: true });
      if (how !== 'failed' && how !== 'no-body') {
        const allReady = () => toInsert.every((r) => bodyHasMention(r) && hasMention((acTextarea() || {}).value, r));
        await waitFor(allReady, 400, 25);
        await sleep(50);
        ok = allReady();
        if (cancelled(gen)) return { ok: 0, dup, fail: 0, aborted: true };
        if (!ok) toInsert.forEach((r) => removeInsertedMention(r));
      }
      if (!ok && !cancelled(gen)) {
        ok = await citeViaConverterBatch(toInsert);
      }
      if (ok) {
        caretAfterRef(toInsert[toInsert.length - 1]);
        const b = acEditorBody();
        if (b) focusEditorBody(b);
      }
    }
    diag({ kind: 'cite-batch', count: toInsert.length, mode, result: ok ? 'ok' : 'fail', wiki: (acTextarea() || {}).value });
    return { ok: ok ? toInsert.length : 0, dup, fail: ok ? 0 : toInsert.length };
  }
  // 5) vigia: se o EDITOR (nao voce) apagar a mencao nos proximos segundos, refaz. Qualquer acao sua no campo
  // (digitar, clicar, colar, trocar de modo) encerra o vigia — a mencao apagada por voce nunca volta sozinha.
  function watchMention(user, display, attempt = 0) {
    const t0 = Date.now();
    const gen0 = editorGen;
    const mode0 = acMode();
    let touched = false;
    const onTouch = () => { touched = true; };
    const targets = [];
    const add = (el) => {
      if (!el) return;
      ['keydown', 'mousedown', 'paste', 'cut', 'drop'].forEach((t) => el.addEventListener(t, onTouch, true));
      targets.push(el);
    };
    add(acEl());
    const body = acEditorBody();
    if (body) add(body.ownerDocument);
    const cleanup = () => targets.forEach((el) => ['keydown', 'mousedown', 'paste', 'cut', 'drop'].forEach((t) => el.removeEventListener(t, onTouch, true)));
    const check = () => {
      if (touched || gen0 !== editorGen || !acIsOpen() || acMode() !== mode0 || Date.now() - t0 > 2500) { cleanup(); return; }
      if (!mentionPresent(user)) {
        cleanup();
        diag({ ref: refWiki(user), result: 'lost-after-insert', steps: ['watchdog'] });
        enqueueEditorOp(async () => {
          if (touched || gen0 !== editorGen || !acIsOpen() || mentionPresent(user)) return;
          await waitEditorSettled(1200);
          const ok = mentionPresent(user) || await mentionViaConverter(user, display);
          diag({ ref: refWiki(user), result: ok ? 'restored' : 'restore-failed', steps: ['watchdog-converter', `attempt:${attempt + 1}`] });
          if (attempt < 2) watchMention(user, display, attempt + 1);
        });
        return;
      }
      setTimeout(check, 200);
    };
    setTimeout(check, 200);
  }
  // ---------- Botao "Responder" em cada comentario ----------
  const ICON_REPLY = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6 4 2 8l4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M2.5 8H10a4 4 0 0 1 4 4v1" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  function decorateCommentCopyButtons(sa) {
    sa.querySelectorAll('.activity-comment[id^="comment-"]').forEach((c) => {
      const details = c.querySelector('.action-details');
      if (!details) return;
      const dateLink = details.querySelector('a.comment-created-date-link, a[href*="focusedId="]');
      if (!dateLink) return;
      const anchor = dateLink;
      let b = details.querySelector('.uhub-cmt-copy');
      if (b && (b.previousElementSibling === anchor || (b.previousElementSibling && b.previousElementSibling.classList.contains('update-info')))) return;
      if (!b) {
        b = mk('button');
        b.type = 'button';
        b.className = 'uhub-copy-btn uhub-cmt-copy';
        b.title = 'Copiar link do comentário';
        b.setAttribute('aria-label', 'Copiar link do comentário');
        b.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>';
      }
      anchor.after(b);
    });
  }
  function shortenCommentActionText(root) {
    if (!root) return;
    root.querySelectorAll('.action-head, .action-details, .twixi').forEach((el) => {
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        if (/adicionou um coment[aá]rio/i.test(n.nodeValue)) {
          n.nodeValue = n.nodeValue.replace(/adicionou um coment[aá]rio/gi, 'comentou');
        } else if (/\badded a comment\b/i.test(n.nodeValue)) {
          try { n.nodeValue = n.nodeValue.replace(/\badded a comment\b/gi, 'commented'); } catch (e) { try { diag({ kind: 'shorten-en', err: String((e && e.message) || e) }); } catch {} }
        }
      }
    });
  }
  function decorateReplyButtons() {
    const sa = gid('uhub-sidebar-scroll');
    if (!sa) return;
    try {
      shortenCommentActionText(sa);
      decorateReplyButtonsIn(sa);
    } finally {
      decorateCommentCopyButtons(sa);
      placeCommentButtonsAfterEdited(sa);
    }
  }
  // Em comentários editados, move "copiar link" e "Responder" para depois do selo "editado"
  function placeCommentButtonsAfterEdited(sa) {
    try {
      Array.from(sa.querySelectorAll('.activity-comment .action-details')).forEach((d) => {
        const ed = d.querySelector('.update-info');
        if (!ed) return;
        let ref = ed;
        [d.querySelector('.uhub-cmt-copy'), d.querySelector('.uhub-reply-btn')].forEach((b) => {
          if (!b) return;
          if (ref.nextElementSibling !== b) ref.after(b);
          ref = b;
        });
      });
    } catch (e) {
      try { diag({ kind: 'place-comment-buttons', err: String((e && e.message) || e) }); } catch {}
    }
  }
  // Responder: autor primeiro, depois as pessoas mencionadas no comentario, na ordem; sem repetir e sem a pessoa logada
  function replyPeople(c) {
    const out = [];
    try {
      const me = currentUser();
      const seen = new Set();
      const add = (a) => {
        const u = a && a.getAttribute('rel');
        const k = (u || '').toLowerCase();
        if (!u || seen.has(k) || (me && k === me)) return;
        seen.add(k);
        out.push({ user: u, display: cleanText(a.textContent).replace(/^@/, '') || u });
      };
      add(c.querySelector('.action-details a.user-hover[rel]'));
      c.querySelectorAll('.action-body a.user-hover[rel]').forEach(add);
    } catch (e) { try { diag({ kind: 'reply-people', err: String((e && e.message) || e) }); } catch {} }
    return out;
  }
  function decorateReplyButtonsIn(sa) {
    const me = currentUser();
    sa.querySelectorAll('.activity-comment[id^="comment-"]').forEach((c) => {
      if (c.hasAttribute('data-uhub-reply') && (c.querySelector('.uhub-reply-btn') || c.getAttribute('data-uhub-reply') === 'none')) return;
      c.setAttribute('data-uhub-reply', 'none');
      const people = replyPeople(c);
      if (!people.length) return;
      const user = people[0].user;
      const display = people[0].display;
      const btn = mk('button');
      btn.type = 'button';
      btn.className = 'uhub-reply-btn';
      btn.title = `Mencionar ${people.map((p) => p.display).join(', ')} no novo comentário`;
      btn.innerHTML = `${ICON_REPLY}<span>Responder</span>`;
      btn.dataset.user = user;
      btn.dataset.display = display;
      c.setAttribute('data-uhub-reply', '1');
      const details = c.querySelector('.action-details');
      const dateLink = details && (details.querySelector('.comment-created-date-link')
        || (details.querySelector('.date.user-tz') && details.querySelector('.date.user-tz').closest('a'))
        || details.querySelector('.date.user-tz'));
      const copyBtn = details && details.querySelector('.uhub-cmt-copy');
      if (copyBtn) copyBtn.after(btn);
      else if (dateLink) dateLink.after(btn);
      else if (details) details.appendChild(btn);
      else c.appendChild(btn);
    });
  }
  // Rascunho do comentario: salvo automaticamente (wiki markup do Jira, que preserva mencoes, links e anexos) e
  // restaurado sozinho ao reabrir a issue. Some ao enviar, ao clicar em Cancelar ou ao apagar todo o texto.
  const DRAFTS_KEY = 'uhub-drafts';
  const DRAFT_TTL = 14 * 24 * 3600 * 1000;
  const draft = { timer: null, lastSaved: '', suspendUntil: 0, busy: false, restoreTimer: null };
  const watchedEditorDocs = new WeakSet();
  function readDrafts() {
    try { return JSON.parse(GM_getValue(DRAFTS_KEY, '{}')) || {}; } catch (e) { return {}; }
  }
  function writeDrafts(mutator) {
    const all = readDrafts();
    mutator(all);
    const old = Date.now() - DRAFT_TTL;
    Object.keys(all).forEach((k) => { if (!all[k] || !all[k].wiki || (all[k].at || 0) < old) delete all[k]; });
    GM_setValue(DRAFTS_KEY, JSON.stringify(all));
  }
  function discardDraft() {
    const key = state.issueKey;
    draft.lastSaved = '';
    if (key && readDrafts()[key]) writeDrafts((all) => { delete all[key]; });
  }
  function draftTick(force) {
    if (!state.applied || !state.issueKey || draft.busy) return;
    if (!force && Date.now() < draft.suspendUntil) return;
    if (!acIsOpen()) return;
    const raw = acTextarea().value;
    const n = normWiki(raw);
    if (n === draft.lastSaved) return;
    const key = state.issueKey;
    if (n) {
      draft.lastSaved = n;
      writeDrafts((all) => { all[key] = { wiki: raw, at: Date.now() }; });
    } else if (draft.lastSaved) {
      discardDraft();
    }
  }
  // Depois de voce comentar: rola a coluna ate o seu comentario novo (o topo, com "Mais recentes primeiro") e
  // destaca brevemente.
  let ownPost = null;
  // Ao abrir a issue: a coluna de comentarios comeca no comentario mais recente (sem destaque). Nao interfere
  // se voce ja rolou a coluna ou se abriu um link para um comentario especifico.
  const openScroll = { key: '', done: false, userScrolled: false, bound: null };
  function scrollToNewestOnOpen() {
    const key = state.issueKey || getIssueKey();
    if (openScroll.key !== key) { openScroll.key = key; openScroll.done = false; openScroll.userScrolled = false; }
    if (openScroll.done) return;
    const sa = gid('uhub-sidebar-scroll');
    if (!sa) return;
    if (openScroll.bound !== sa) {
      openScroll.bound = sa;
      const mark = () => { openScroll.userScrolled = true; };
      ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach((t) => sa.addEventListener(t, mark, { passive: true }));
    }
    if (/[?&]focusedId=|#comment-/.test(location.href)) { openScroll.done = true; return; }
    const cs = sa.querySelectorAll('.activity-comment[id^="comment-"]');
    if (!cs.length) return;
    openScroll.done = true;
    if (openScroll.userScrolled) return;
    const t = (el) => { const x = el.querySelector('time[datetime]'); return x ? Date.parse(x.getAttribute('datetime')) || 0 : 0; };
    const first = cs[0];
    const last = cs[cs.length - 1];
    const newestFirst = cs.length === 1 || t(first) >= t(last);
    if (newestFirst) { if (sa.scrollTop !== 0) sa.scrollTop = 0; }
    else {
      const add = gid('addcomment');
      const top = Math.max(sa.getBoundingClientRect().top, add ? add.getBoundingClientRect().bottom : 0);
      sa.scrollTop += last.getBoundingClientRect().top - top - 8;
    }
  }
  function revealOwnNewComment() {
    if (!ownPost || Date.now() - ownPost.at > 90000) { ownPost = null; return; }
    const sa = gid('uhub-sidebar-scroll');
    const me = currentUser();
    if (!sa || !me) return;
    const mine = [...sa.querySelectorAll('.activity-comment[id^="comment-"]')].filter((c) => {
      const id = c.id.slice(8);
      if (ownPost.before.has(id)) return false;
      const a = c.querySelector('.action-details a.user-hover[rel]');
      return a && a.getAttribute('rel').toLowerCase() === me;
    });
    if (!mine.length) return;
    ownPost = null;
    nudgeStatus();
    const el = mine[0];
    const all = sa.querySelectorAll('.activity-comment[id^="comment-"]');
    if (cstackOn()) { const r = el.getBoundingClientRect(); if (r.top < 0 || r.bottom > window.innerHeight) el.scrollIntoView({ block: 'center' }); }
    else if (all[0] === el) sa.scrollTop = 0;
    else {
      const add = gid('addcomment');
      const top = Math.max(sa.getBoundingClientRect().top, add ? add.getBoundingClientRect().bottom : 0);
      sa.scrollTop += el.getBoundingClientRect().top - top - 8;
    }
    // seu comentario nao ganha destaque; o que veio antes conta como lido (voce acabou de responder)
    ownPostReadAll(sa);
  }
  function ownPostReadAll(sa) {
    try {
      sa.querySelectorAll('.uhub-new-comment').forEach((c) => c.classList.remove('uhub-new-comment'));
      if (unread.ids.size) { unread.ids.clear(); saveUnread(); renderUnread(); }
      ncMarkKeyRead(String(state.issueKey || getIssueKey() || ''));
    } catch (e) { try { diag({ kind: 'own-post', err: String((e && e.message) || e) }); } catch {} }
  }
  function onSubmitIntent() {

    editorGen += 1;
    closeSendCheck();
    ownPost = { at: Date.now(), before: new Set(domCommentIds(scrollAreaEl())) };
    discardDraft();
    draft.suspendUntil = Date.now() + 8000;
  }
  function onDocSubmitCapture(ev) {
    if (ev.target && ev.target.id === 'issue-comment-add') onSubmitIntent();
  }
  function onDocClickForDraft(ev) {
    const t = ev.target;
    if (!t || !t.closest) return;
    if (t.closest('#issue-comment-add-cancel')) {
      editorGen += 1;
      closeSendCheck();
      discardDraft();
      draft.suspendUntil = Date.now() + 3000;
      acKeepOnCancel(ev);
    } else if (t.closest('#issue-comment-add-submit')) {
      onSubmitIntent();
    }
  }
  function isSubmitKey(ev) {
    return ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)
      || (ev.ctrlKey && ev.altKey && (ev.key === 's' || ev.key === 'S'));
  }
  function onDocKeyForDraft(ev) {
    if (ev.defaultPrevented) return;
    if (isSubmitKey(ev) && ev.target && ev.target.id !== 'uhub-ac-stub' && ev.target.closest && ev.target.closest('#addcomment')) onSubmitIntent();
  }
  // Atalhos de envio digitados DENTRO do editor visual (outro documento)
  function watchEditorKeys() {
    const body = acEditorBody();
    const d = body && body.ownerDocument;
    if (!d || watchedEditorDocs.has(d)) return;
    watchedEditorDocs.add(d);
    try {
      d.addEventListener('keydown', onSendKeyCapture, true);
      d.addEventListener('keydown', (ev) => { if (isSubmitKey(ev) && !ev.defaultPrevented) onSubmitIntent(); }, true);
    } catch {}
  }
  // Conferencia antes de enviar o comentario Ao clicar em Adicionar (ou Ctrl+Enter), confere o texto e, se
  // notar algo, mostra um aviso discreto dentro do campo, com a correcao em 1 clique: - fala de anexo ("segue",
  // "em anexo", "v2", "nova versão"...) e nao cita nenhum -> oferece citar os anexos certos (a versao citada,
  // os que voce enviou depois do seu ultimo comentario, os novos ou o mais recente); - escreveu "@nome" sem
  // marcar a pessoa -> oferece marcar quem combina; - chegou comentario novo enquanto voce escrevia -> mostra
  // qual. "Enviar assim" envia sem mudar nada. Desligavel em Ajustes.
  const sendCheck = { bypass: false, lastIssues: null };
  const ATT_INTENT_RE = /(^|[^\p{L}])(segue[m]?|em anexo|anex(o|os|ei|ado|ada|ados|adas|ando)|subi|upei|nova vers[aã]o|vers[aã]o (nova|atualizada|ajustada|final)|print|arquivos?|v\d{1,3}|op\d{1,3})(?=$|[^\p{L}\d])/iu;
  function normTxt(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function commentSnapshot() {
    const ta = acTextarea();
    const mode = acMode();
    const out = { text: '', hasAttRef: false, mentions: new Set(), mode };
    if (mode === 'source' || !acEditorBody()) {
      const v = ta ? ta.value : '';
      out.text = v.replace(/\[~[^\]]+\]/g, ' ').replace(/\[[^\]|]*\|[^\]]+\]/g, (m) => (/\/secure\/attachment\//.test(m) ? ' ' : m));
      out.hasAttRef = /\[\^[^\]]+\]|![^!\s][^!\n]*!|\/secure\/(attachment|thumbnail)\//.test(v);
      (v.match(/\[~([^\]]+)\]/g) || []).forEach((m) => out.mentions.add(m.slice(2, -1).toLowerCase()));
    } else {
      const b = acEditorBody();
      const clone = b.cloneNode(true);
      clone.querySelectorAll('a.user-hover, a[href*="/secure/attachment/"]').forEach((a) => a.remove());
      out.text = clone.textContent || '';
      out.hasAttRef = !!b.querySelector('a[href*="/secure/attachment/"], img[src*="/secure/attachment/"], img[src*="/secure/thumbnail/"]')
        || /\[\^[^\]]+\]|![^!\s][^!\n]*!/.test(ta ? ta.value : '');
      b.querySelectorAll('a.user-hover[rel]').forEach((a) => out.mentions.add(String(a.getAttribute('rel')).toLowerCase()));
    }
    return out;
  }
  function peopleOnIssue() {
    const me = currentUser();
    const map = new Map();
    qa('#uhub-sidebar-scroll .action-details a.user-hover[rel], #peoplemodule a.user-hover[rel], #peoplemodule span.user-hover[rel]').forEach((a) => {
      const rel = String(a.getAttribute('rel') || '').trim();
      if (!rel || rel.toLowerCase() === me) return;
      const name = cleanText(a.textContent) || rel;
      if (!map.has(rel.toLowerCase())) map.set(rel.toLowerCase(), { user: rel, display: name });
    });
    return [...map.values()];
  }
  function matchPeople(word, people) {
    const w = normTxt(word).replace(/[._-]+$/, '');
    if (w.length < 2) return [];
    const score = (p) => {
      const d = normTxt(p.display);
      const u = normTxt(p.user);
      const parts = d.split(/\s+/);
      if (u === w || u.split('@')[0] === w || d === w) return 3;
      if (parts.some((x) => x === w) || u.startsWith(w)) return 2;
      if (parts.some((x) => x.startsWith(w)) || d.replace(/\s+/g, '').startsWith(w.replace(/[._-]/g, ''))) return 1;
      return 0;
    };
    const ranked = people.map((p) => ({ p, s: score(p) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
    if (!ranked.length) return [];
    const best = ranked[0].s;
    return ranked.filter((x) => x.s === best).map((x) => x.p).slice(0, 3);
  }
  function myLastCommentTime() {
    const me = currentUser();
    let last = 0;
    qa('#uhub-sidebar-scroll .activity-comment[id^="comment-"]').forEach((c) => {
      const a = c.querySelector('.action-details a.user-hover[rel]');
      if (!a || String(a.getAttribute('rel')).toLowerCase() !== me) return;
      const t = c.querySelector('time[datetime]');
      const ts = t ? Date.parse(t.getAttribute('datetime')) : 0;
      if (ts > last) last = ts;
    });
    return last;
  }
  // Quais anexos fazem sentido citar, do mais especifico ao mais generico
  function attachmentSuggestions(text) {
    const infos = Array.from(qa('#attachment_thumbnails li.attachment-content')).map(attLiInfo).filter(Boolean);
    if (!infos.length) return { refs: [], why: '' };
    const sens = prefs.attSens || 'normal';
    const n = normTxt(text);
    const vm = n.match(/(^|[^a-z\d])v(?:ersao\s*)?(\d{1,3})(?![\d])/);
    const om = n.match(/(^|[^a-z\d])op(?:cao\s*)?(\d{1,3})(?![\d])/);
    const byTime = (a, b) => a.t - b.t;
    const pick = (list, why) => ({ refs: list.sort(byTime).map((i) => attachmentRef(i.li)).filter(Boolean), why });
    if (vm) {
      const v = Number(vm[2]);
      let hits = infos.filter((i) => parseAttName(i.name, sens).ver === v && !parseAttName(i.name, sens).solo);
      if (om && hits.length) {
        const o = Number(om[2]);
        const h2 = hits.filter((i) => parseAttName(i.name, sens).op === o);
        if (h2.length) hits = h2;
      }
      if (hits.length) return pick(hits, `v${v}`);
    }
    const me = myFullName();
    const since = myLastCommentTime();
    const mine = infos.filter((i) => (!me || i.author.toLowerCase() === me) && i.t > since);
    if (mine.length && mine.length <= 8) return pick(mine, since ? 'enviados depois do seu último comentário' : 'enviados por você');
    const fresh = infos.filter((i) => attNewState.fresh.has(i.id));
    if (fresh.length && fresh.length <= 8) return pick(fresh, 'novos');
    const newest = infos.slice().sort(byTime).pop();
    return pick([newest], 'mais recente');
  }
  function analyzeComment() {
    const snap = commentSnapshot();
    const issues = [];
    const text = snap.text || '';
    if (!snap.hasAttRef && ATT_INTENT_RE.test(text)) {
      const sug = attachmentSuggestions(text);
      if (sug.refs.length) issues.push({ type: 'attach', refs: sug.refs, why: sug.why });
    }
    const people = peopleOnIssue();
    const re = /(^|[\s(,;:])@([\p{L}][\p{L}\d._-]{1,40})/gu;
    let m;
    const seen = new Set();
    while ((m = re.exec(text))) {
      const word = m[2].replace(/[._-]+$/, '');
      if (seen.has(word.toLowerCase())) continue;
      seen.add(word.toLowerCase());
      const cands = matchPeople(word, people).filter((p) => !snap.mentions.has(p.user.toLowerCase()));
      const already = matchPeople(word, people).some((p) => snap.mentions.has(p.user.toLowerCase()));
      if (already && !cands.length) continue;
      issues.push({ type: 'at', word, cands });
    }
    const fresh = [...unread.ids].map((id) => commentEl(id)).filter(Boolean);
    if (fresh.length) issues.push({ type: 'new', ids: [...unread.ids], n: fresh.length });
    return issues;
  }
  function sendCheckPanel() {
    const ac = acEl();
    if (!ac) return null;
    let p = ac.querySelector('#uhub-sendcheck');
    if (!p) {
      p = mk('div');
      p.id = 'uhub-sendcheck';
      p.setAttribute('role', 'alertdialog');
      p.setAttribute('aria-live', 'polite');
      const form = ac.querySelector('form') || ac;
      const actions = ac.querySelector('#issue-comment-add-submit');
      const anchor = actions ? (actions.closest('.buttons-container, .buttons, .form-footer') || actions) : null;
      if (anchor && anchor.parentElement) anchor.parentElement.insertBefore(p, anchor);
      else form.appendChild(p);
    }
    return p;
  }
  function closeSendCheck() {
    const p = gid('uhub-sendcheck');
    if (p) p.remove();
    sendCheck.lastIssues = null;
  }
  function renderSendCheck(issues) {
    const p = sendCheckPanel();
    if (!p) return;
    sendCheck.lastIssues = issues;
    p.innerHTML = '';
    const head = mk('div');
    head.className = 'sc-head';
    head.textContent = issues.length ? 'Antes de enviar' : 'Tudo certo';
    p.appendChild(head);
    const list = mk('div');
    list.className = 'sc-list';
    const mkBtn = (label, onClick, cls = '') => {
      const b = mk('button');
      b.type = 'button';
      b.className = `sc-btn ${cls}`.trim();
      b.textContent = label;
      b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); onClick(b); });
      return b;
    };
    issues.forEach((it) => {
      const row = mk('div');
      row.className = `sc-item sc-${it.type}`;
      const msg = mk('div');
      msg.className = 'sc-msg';
      const acts = mk('div');
      acts.className = 'sc-acts';
      if (it.type === 'attach') {
        msg.textContent = it.refs.length === 1
          ? `O texto fala de anexo, mas nenhum foi citado. Citar “${it.refs[0].file}” (${it.why})?`
          : `O texto fala de anexo, mas nenhum foi citado. Citar os ${it.refs.length} anexos ${it.why}?`;
        acts.appendChild(mkBtn(it.refs.length === 1 ? 'Citar' : `Citar ${it.refs.length}`, (b) => fixAttach(it.refs, b), 'sc-fix'));
        acts.appendChild(mkBtn('Escolher', () => chooseAttachments()));
      } else if (it.type === 'at') {
        if (it.cands.length) {
          msg.textContent = `“@${it.word}” não marca ninguém (a pessoa não será notificada).`;
          it.cands.forEach((c) => acts.appendChild(mkBtn(`Marcar ${c.display}`, (b) => fixAt(it.word, c, b), 'sc-fix')));
        } else {
          msg.textContent = `“@${it.word}” não marca ninguém e não achei essa pessoa na issue. Use o Responder no comentário dela ou digite @ e escolha da lista.`;
        }
      } else if (it.type === 'new') {
        msg.textContent = it.n === 1 ? 'Tem 1 comentário novo que você ainda não leu.' : `Tem ${it.n} comentários novos que você ainda não leu.`;
        acts.appendChild(mkBtn('Ver', () => focusComment(it.ids[0])));
      }
      row.appendChild(msg);
      if (acts.childNodes.length) row.appendChild(acts);
      list.appendChild(row);
    });
    p.appendChild(list);
    const foot = mk('div');
    foot.className = 'sc-foot';
    foot.appendChild(mkBtn(issues.length ? 'Enviar assim' : 'Enviar', () => submitBypassingCheck(), issues.length ? 'sc-send' : 'sc-send sc-primary'));
    foot.appendChild(mkBtn('Voltar ao texto', () => closeSendCheck(), 'sc-back'));
    p.appendChild(foot);
    const first = p.querySelector('.sc-fix') || p.querySelector('.sc-send');
    if (first && !sendCheck.quiet) try { first.focus({ preventScroll: true }); } catch {}
    watchSendCheckInput();
  }
  // Com o aviso aberto, voce corrigiu no texto? O aviso se atualiza sozinho.
  let sendCheckT = 0;
  function onSendCheckInput() {
    if (!gid('uhub-sendcheck')) return;
    clearTimeout(sendCheckT);
    sendCheckT = setTimeout(() => {
      if (!gid('uhub-sendcheck') || !acIsOpen()) return;
      sendCheck.quiet = true;
      try { renderSendCheck(analyzeComment()); } finally { sendCheck.quiet = false; }
    }, 450);
  }
  const sendCheckWatched = new WeakSet();
  function watchSendCheckInput() {
    const ta = acTextarea();
    const body = acEditorBody();
    [ta, body].forEach((el) => {
      if (!el || sendCheckWatched.has(el)) return;
      sendCheckWatched.add(el);
      el.addEventListener('input', onSendCheckInput);
      el.addEventListener('keyup', onSendCheckInput);
    });
  }
  async function recheckAfterFix() {
    await sleep(120);
    if (!acIsOpen()) { closeSendCheck(); return; }
    renderSendCheck(analyzeComment());
  }
  async function fixAttach(refs, btn) {
    if (btn) btn.disabled = true;
    const res = await enqueueEditorOp(() => citeRefs(refs));
    if (!res || res.aborted) return;
    recheckAfterFix();
  }
  function chooseAttachments() {
    closeSendCheck();
    const am = gid('attachmentmodule');
    if (am) am.scrollIntoView({ block: 'start', behavior: 'smooth' });
    showToast('Marque os anexos e use “Citar” no cabeçalho de Anexos', 3500);
  }
  async function fixAt(word, person, btn) {
    if (btn) btn.disabled = true;
    const token = `@${word}`;
    if (acMode() === 'source') {
      const ta = acTextarea();
      const i = ta.value.indexOf(token);
      if (i >= 0) {
        writeSourceText(ta.value.slice(0, i) + ta.value.slice(i + token.length));
        try { ta.focus(); ta.setSelectionRange(i, i); } catch {}
        markCaret(ta);
      }
    } else {
      const b = acEditorBody();
      if (b) {
        const w = b.ownerDocument.createTreeWalker(b, 4);
        let n;
        while ((n = w.nextNode())) {
          const i = n.nodeValue.indexOf(token);
          if (i < 0) continue;
          const r = b.ownerDocument.createRange();
          r.setStart(n, i);
          r.setEnd(n, i + token.length);
          r.deleteContents();
          r.collapse(true);
          const sel = b.ownerDocument.defaultView.getSelection();
          sel.removeAllRanges();
          sel.addRange(r);
          b.dispatchEvent(new InputEvent('input', { bubbles: true }));
          break;
        }
      }
    }
    await enqueueEditorOp(() => mentionUser(person.user, person.display));
    recheckAfterFix();
  }
  function submitBypassingCheck() {
    closeSendCheck();
    const btn = gid('issue-comment-add-submit');
    if (!btn) return;
    sendCheck.bypass = true;
    try { btn.click(); } finally { setTimeout(() => { sendCheck.bypass = false; }, 0); }
  }
  // true = pode enviar; false = mostrou o aviso e segurou o envio
  function sendCheckAllows() {
    if (sendCheck.bypass || !prefs.sendCheck || !state.applied || !acIsOpen()) return true;
    let issues = [];
    try { issues = analyzeComment(); } catch (e) { return true; }
    if (!issues.length) { closeSendCheck(); return true; }
    renderSendCheck(issues);
    try { diag({ kind: 'send-check', issues: issues.map((i) => i.type) }); } catch {}
    return false;
  }
  function blockEvent(ev) {
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();
  }
  function onSendClickCapture(ev) {
    const t = ev.target && ev.target.closest ? ev.target.closest('#issue-comment-add-submit') : null;
    if (!t || !t.closest('#addcomment')) return;
    if (!sendCheckAllows()) blockEvent(ev);
  }
  function onSendSubmitCapture(ev) {
    if (!ev.target || ev.target.id !== 'issue-comment-add') return;
    if (!sendCheckAllows()) blockEvent(ev);
  }
  function onSendKeyCapture(ev) {
    if (ev.key === 'Escape' && gid('uhub-sendcheck')) { blockEvent(ev); closeSendCheck(); return; }
    if (!isSubmitKey(ev)) return;
    const t = ev.target;
    const inEditorFrame = !!(t && t.ownerDocument && t.ownerDocument !== document);
    const inForm = !!(t && t.closest && t.closest('#addcomment'));
    if (!inEditorFrame && !inForm) return;
    if (!sendCheckAllows()) blockEvent(ev);
  }
  document.addEventListener('click', onSendClickCapture, true);
  document.addEventListener('submit', onSendSubmitCapture, true);
  document.addEventListener('keydown', onSendKeyCapture, true);
  // Comentario seu publicado com o mesmo texto do rascunho -> descarta
  function draftMatchesComment(d, c) {
    const a = cleanText(normWiki(d.wiki)).toLowerCase();
    const b = cleanText(c.text || '').toLowerCase();
    return !!a && !!b && (a === b || b.includes(a) || a.includes(b));
  }
  function discardDraftIfPosted(myNewComments) {
    const d = readDrafts()[state.issueKey];
    if (!d || !myNewComments || !myNewComments.length) return;
    if (acIsOpen() && normWiki(acTextarea().value) && !myNewComments.some((c) => draftMatchesComment(d, c))) return;
    if (myNewComments.some((c) => draftMatchesComment(d, c)) || !acIsOpen() || !normWiki(acTextarea().value)) discardDraft();
  }
  async function restoreDraft() {
    const key = state.issueKey;
    const d = readDrafts()[key];
    if (!d || !normWiki(d.wiki)) return;
    const me = currentUser();
    const mine = (auto.lastList || []).filter((c) => me && c.authorName === me);
    if (mine.some((c) => draftMatchesComment(d, c) && Date.parse(fixIsoOffset(c.created)) >= (d.at || 0) - 120000)) {
      discardDraft();
      return;
    }
    if (acIsOpen() && normWiki(acTextarea().value)) return;
    // campo ainda carregando: o rascunho aparece na hora na moldura e entra no editor quando ele fica pronto (abrir o editor a parte roubava o foco e segurava a troca por segundos)
    const a0 = acEl();
    if (state.applied && a0 && a0.classList.contains('uhub-pinned-footer') && !a0.classList.contains('uhub-ac-live')) {
      const s0 = acStub(a0);
      if (!s0.value.trim()) {
        s0.value = d.wiki;
        acPre.draftWiki = d.wiki;
        draft.lastSaved = normWiki(d.wiki);
        const tt = new Date(d.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        showToast(`Rascunho restaurado (${tt})`, 3500);
      }
      return;
    }
    draft.busy = true;
    try {
      if (!(await openCommentForm())) return;
      if (normWiki(acTextarea().value)) return;
      const ok = await replaceCommentWiki(d.wiki);
      if (ok) {
        draft.lastSaved = normWiki(d.wiki);
        const t = new Date(d.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        showToast(`Rascunho restaurado (${t})`, 3500);
      }
    } finally {
      draft.busy = false;
    }
  }
  function onPageHideForDraft() { draftTick(true); }
  function startDrafts() {
    draft.lastSaved = '';
    draft.suspendUntil = 0;
    draft.busy = false;
    document.addEventListener('submit', onDocSubmitCapture, true);
    document.addEventListener('click', onDocClickForDraft, true);
    document.addEventListener('keydown', onDocKeyForDraft, true);
    window.addEventListener('pagehide', onPageHideForDraft);
    draft.timer = setInterval(() => { draftTick(false); if (acIsOpen()) watchEditorKeys(); try { acWatchFrame(); acSyncOpen(); } catch (e) { acPreLog(e); } }, 1000);
    const t0 = Date.now();
    const waitBaseline = () => {
      if (!state.applied) return;
      if (auto.lastList || Date.now() - t0 > 5000) enqueueEditorOp(restoreDraft);
      else draft.restoreTimer = setTimeout(waitBaseline, 250);
    };
    draft.restoreTimer = setTimeout(waitBaseline, 600);
  }
  function stopDrafts() {
    draftTick(true);
    clearInterval(draft.timer);
    clearTimeout(draft.restoreTimer);
    draft.timer = null;
    document.removeEventListener('submit', onDocSubmitCapture, true);
    document.removeEventListener('click', onDocClickForDraft, true);
    document.removeEventListener('keydown', onDocKeyForDraft, true);
    window.removeEventListener('pagehide', onPageHideForDraft);
  }
  async function copyText(text) {
    try {
      if (typeof GM_setClipboard === 'function') {
        GM_setClipboard(text, 'text');
        return true;
      }
    } catch {}
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}
    try {
      const ta = mk('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }
  function summaryText() {
    const el = gid('summary-val');
    if (!el) return '';
    const input = el.querySelector('input, textarea');
    if (input && input.value) return input.value.trim();
    const h = el.querySelector('h1, h2, h3');
    return cleanText((h || el).textContent);
  }
  function makeCopyButton(id, label, getText) {
    const b = mk('button');
    b.type = 'button';
    b.id = id;
    b.className = 'uhub-copy-btn';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.innerHTML = ICON_COPY;
    b.addEventListener('click', async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const text = getText();
      if (!text) return;
      const ok = await copyText(text);
      if (ok) {
        b.innerHTML = ICON_CHECK;
        b.classList.add('uhub-copied');
        b.title = 'Copiado!';
        showToast(`Copiado: ${text.length > 60 ? text.slice(0, 57) + '…' : text}`, 1600);
        setTimeout(() => {
          b.innerHTML = ICON_COPY;
          b.classList.remove('uhub-copied');
          b.title = label;
        }, 1400);
      } else showToast('Não foi possível copiar', 2500);
    });
    return b;
  }
  function decorateCopyButtons() {
    const summary = gid('summary-val');
    if (summary && !(summary.nextElementSibling && summary.nextElementSibling.id === 'uhub-copy-summary')) {
      const old = gid('uhub-copy-summary');
      if (old) old.remove();
      summary.after(makeCopyButton('uhub-copy-summary', 'Copiar título', summaryText));
    }
    ensureKeyCopyButton();
  }
  function ensureKeyCopyButton() {
    try { if (typeof window.__uhubEnsureKeyCopy === 'function') window.__uhubEnsureKeyCopy(); } catch {}
  }
  // "Aguardando voce": o ultimo comentario e de outra pessoa e voce ainda nao respondeu. Selo no cabecalho da
  // coluna + "⏳3h" no titulo da aba. Neutro, amarelo a partir de 2h e vermelho a partir de 8h.
  const waiting = { since: 0, by: '', id: '', readAt: 0, seenSince: 0, timer: null, readTimer: null };
  function fixIsoOffset(s) {
    return String(s || '').replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  }
  function fmtWaiting(ms) {
    const min = Math.max(0, Math.floor(ms / 60000));
    if (min < 60) return `${min}min`;
    const h = Math.floor(min / 60);
    if (h < 24) return `${h}h`;
    return `${Math.floor(h / 24)}d`;
  }
  // Quando cada comentario foi lido por voce (compartilhado entre abas)
  const READ_AT_KEY = 'uhub-read-at';
  function readAtMap() {
    try { return JSON.parse(GM_getValue(READ_AT_KEY, '{}')) || {}; } catch (e) { return {}; }
  }
  function getReadAt(id) {
    return Number(readAtMap()[String(id)]) || 0;
  }
  function setReadAt(id, ts) {
    const map = readAtMap();
    if (map[String(id)]) return;
    map[String(id)] = ts;
    const keys = Object.keys(map);
    if (keys.length > 500) keys.sort((x, y) => map[x] - map[y]).slice(0, keys.length - 500).forEach((k) => delete map[k]);
    GM_setValue(READ_AT_KEY, JSON.stringify(map));
  }
  // Status final da issue: sem ampulheta nem selo
  const FINAL_STATUS_RE = /^(approved|aprovad[oa]|aprobad[oa]|approuv[eé]e?|done|hecho|fait|conclu[ií]d[oa]|finalizad[oa]|terminad[oa]|canceled|cancelled|cancelad[oa]|annul[eé]e?|closed|fechad[oa]|cerrad[oa]|ferm[eé]e?|resolved|resolvid[oa]|resuelt[oa]|r[eé]solu[e]?)$/i;
  function issueIsFinal() {
    const trig = gid('opsbar-transitions_more');
    if (trig && /status-category_done/.test(trig.className)) return true;
    const name = displayedStatusText();
    return !!name && FINAL_STATUS_RE.test(name.trim());
  }
  function updateWaiting(list) {
    const me = currentUser();
    const prevId = waiting.id;
    waiting.since = 0;
    waiting.by = '';
    waiting.id = '';
    if (list && list.length && me) {
      const withTime = list.map((c) => ({ c, t: Date.parse(fixIsoOffset(c.created)) }));
      withTime.sort((x, y) => (x.t || 0) - (y.t || 0) || Number(x.c.id) - Number(y.c.id));
      const last = withTime[withTime.length - 1];
      if (last && last.c.authorName !== me && last.t) {
        waiting.since = last.t;
        waiting.by = last.c.authorDisplay;
        waiting.id = String(last.c.id);
      }
    }
    if (waiting.id !== prevId) waiting.seenSince = 0;
    waiting.readAt = waiting.id ? getReadAt(waiting.id) : 0;
    renderWaiting();
  }
  // Tag "Aguardando você": aparece por 1 min, só na 1ª vez que cada modificação da issue (data "updated" do Jira) é vista. Fica gravada: recarregar a página não a traz de volta.
  const waitingPill = { key: '', stamp: '', shownAt: 0 };
  const WAITING_PILL_MS = 60000;
  const WAITING_SEEN_KEY = 'uhub-waiting-seen';
  function waitingPillAllowed() {
    try {
      const key = state.issueKey || getIssueKey();
      const stamp = (extrasState.updated === null || extrasState.updated === undefined) ? '' : String(extrasState.updated);
      if (!key || !stamp) return false;
      if (waitingPill.key === key && waitingPill.stamp === stamp) {
        return waitingPill.shownAt > 0 && Date.now() - waitingPill.shownAt < WAITING_PILL_MS;
      }
      let seen = {};
      try { seen = JSON.parse(GM_getValue(WAITING_SEEN_KEY, '{}')) || {}; } catch (e) { seen = {}; }
      waitingPill.key = key;
      waitingPill.stamp = stamp;
      if (seen[key] === stamp) { waitingPill.shownAt = 0; return false; }
      seen[key] = stamp;
      const keys = Object.keys(seen);
      if (keys.length > 200) keys.slice(0, keys.length - 200).forEach((k) => delete seen[k]);
      GM_setValue(WAITING_SEEN_KEY, JSON.stringify(seen));
      waitingPill.shownAt = Date.now();
      setTimeout(() => {
        try { renderWaiting(); } catch (e) { console.warn('[Jira layout] tag de espera:', e); }
      }, WAITING_PILL_MS + 500);
      return true;
    } catch (e) {
      console.warn('[Jira layout] tag de espera:', e);
      return false;
    }
  }
  function fmtDateShort(ts) {
    return new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
  function renderWaiting() {
    const header = gid('uhub-sidebar-header');
    let pill = gid('uhub-waiting');
    const setTitleLabel = (label) => {
      if (titleWaitingLabel !== label) {
        titleWaitingLabel = label;
        applyTitle();
        if (label) watchTitle();
      }
    };
    if (!waiting.since || issueIsFinal()) {
      if (pill) pill.remove();
      setTitleLabel('');
      return;
    }
    const showPill = waitingPillAllowed();
    if (!showPill && pill) { pill.remove(); pill = null; }
    if (header && !pill && showPill) {
      pill = mk('span');
      pill.id = 'uhub-waiting';
      const title = gid('uhub-sidebar-title');
      if (title) title.after(pill); else header.insertBefore(pill, header.firstChild);
    }
    const read = waiting.readAt && waiting.readAt >= waiting.since;
    const ms = (read ? waiting.readAt : Date.now()) - waiting.since;
    const label = fmtWaiting(ms);
    if (pill) {
      const text = read ? `Aguardou você por ${label}` : `Aguardando você há ${label}`;
      const level = ms >= 8 * 3600000 ? 'late' : ms >= 2 * 3600000 ? 'warn' : 'ok';
      if (pill.textContent !== text) pill.textContent = text;
      if (pill.dataset.level !== level) pill.dataset.level = level;
      const tip = read
        ? `Comentário de ${waiting.by} em ${fmtDateShort(waiting.since)}, lido por você em ${fmtDateShort(waiting.readAt)} — ainda sem resposta sua`
        : `Último comentário de ${waiting.by} em ${fmtDateShort(waiting.since)}, ainda não lido e sem resposta sua`;
      if (pill.title !== tip) pill.title = tip;
    }
    setTitleLabel(read ? '' : label);
  }
  // Marca como lido o ultimo comentario (mesma regra: visivel na coluna, aba em foco, por meio segundo) — vale
  // tambem para comentarios que ja estavam na issue quando voce a abriu.
  let waitingSyncCounter = 0;
  function waitingReadTick() {
    if (!waiting.since || !waiting.id || waiting.readAt) return;
    waitingSyncCounter = (waitingSyncCounter + 1) % 4;
    const other = waitingSyncCounter === 0 ? getReadAt(waiting.id) : 0;
    if (other) {
      waiting.readAt = other;
      renderWaiting();
      return;
    }
    const el = commentEl(waiting.id);
    if (tabIsActive() && commentIsVisible(el)) {
      const now = Date.now();
      if (!waiting.seenSince) waiting.seenSince = now;
      else if (now - waiting.seenSince >= UNREAD_SEEN_MS) {
        setReadAt(waiting.id, now);
        waiting.readAt = now;
        renderWaiting();
      }
    } else waiting.seenSince = 0;
  }
  function startWaiting() {
    const sa = gid('uhub-sidebar-scroll');
    if (sa && sa.querySelector('.activity-comment')) updateWaiting(snapshotFromDoc(sa));
    waiting.timer = setInterval(renderWaiting, 60000);
    waiting.readTimer = setInterval(waitingReadTick, 125);
  }
  function stopWaiting() {
    clearInterval(waiting.timer);
    clearInterval(waiting.readTimer);
    waiting.timer = null;
    waiting.readTimer = null;
    waiting.since = 0;
    waiting.id = '';
    waiting.readAt = 0;
    const pill = gid('uhub-waiting');
    if (pill) pill.remove();
    titleWaitingLabel = '';
  }
  // Descricao em edicao: o editor visual fica num documento proprio (iframe); aplicamos la dentro o mesmo 14px.
  function styleDescriptionEditors() {
    if (!document.documentElement.classList.contains('uhub-wide')) return;
    qa('#descriptionmodule iframe').forEach((f) => {
      const apply = () => {
        try {
          const d = f.contentDocument;
          if (!d || !d.head || d.getElementById('uhub-desc-14')) return;
          const st = d.createElement('style');
          st.id = 'uhub-desc-14';
          st.textContent = 'body, body *:not(.aui-icon) { font-size: 14px !important; }';
          d.head.appendChild(st);
        } catch {}
      };
      apply();
      if (!f.dataset.uhubDesc14) {
        f.dataset.uhubDesc14 = '1';
        f.addEventListener('load', apply);
      }
    });
  }
  // Detalhes do Item (#details-module): realocado para dentro do popover flutuante (#viewissuesidebar)
  // para desaparecer da coluna principal mantendo os campos restantes (Tipo, Componentes, Rotulos, Account...) acessiveis.
  let detailsAnchor = null;
  function placeDetailsInSidebar() {
    dedupeById('details-module', (m) => m.dataset.uhubPlaced === '1');
    const dm = gid('details-module');
    const sb = gid('viewissuesidebar');
    if (dm) dedupeById['details-module'] = dm;
    if (!dm || !sb || dm.parentElement === sb) return;
    if (!detailsAnchor || !detailsAnchor.isConnected) {
      detailsAnchor = document.createComment('uhub-details-anchor');
      dm.before(detailsAnchor);
    }
    dm.dataset.uhubPlaced = '1';
    sb.prepend(dm);
    let close = sb.querySelector('#uhub-meta-close');
    if (!close) {
      close = mk('button');
      close.id = 'uhub-meta-close';
      close.type = 'button';
      close.title = 'Fechar';
      close.innerHTML = ICON_CLOSE;
      close.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); toggleMetaPopover(false); });
      sb.prepend(close);
    }
    if (metaPopoverOpen()) expandMetaPopoverModules();
  }
  function restoreDetailsFromSidebar() {
    const dm = gid('details-module');
    if (dm) {
      delete dm.dataset.uhubPlaced;
      if (detailsAnchor && detailsAnchor.isConnected) detailsAnchor.before(dm);
      else if (dm.parentElement && dm.parentElement.id === 'viewissuesidebar') {
        const main = q1('.issue-main-column');
        if (main) main.prepend(dm);
      }
    }
    if (detailsAnchor) detailsAnchor.remove();
    detailsAnchor = null;
  }
  // Anexos: largura total, tamanho ajustavel e largura proporcional - #attachmentmodule passa a ficar abaixo
  // das DUAS colunas (conteudo e metadados), ocupando a largura toda. So muda de lugar no DOM: todos os
  // recursos do Jira (arrastar arquivos, visualizador, excluir) continuam. - Tamanho (largura de cada anexo)
  // ajustavel no cabecalho de Anexos e nos Ajustes; vale para todas as issues. Acima do tamanho da miniatura do
  // Jira, a imagem original do anexo e usada para nao ficar borrada. - Largura proporcional (opcional, ligada
  // por padrao): anexo estreito (retrato) ocupa menos espaco horizontal.
  const THUMB_NATIVE_MAX = 220;
  const DISPLAYABLE_IMG = /\.(jpe?g|png|gif|webp|bmp|svg|avif)(\?|#|$)/i;
  let attachAnchor = null;
  // Ao enviar anexo (e em outras atualizacoes) o Jira desenha um
  // #attachmentmodule NOVO no lugar original; o antigo, que movemos, ficaria
  // duplicado. Fica sempre so a versao mais nova (a que ainda nao decoramos).
  function dedupeById(id, isOurs) {
    const all = [...qa('#' + id)];
    if (all.length < 2) return;
    const placed = dedupeById[id];
    const keep = all.find((e) => e !== placed && !isOurs(e)) || all.find((e) => e !== placed) || all[0];
    all.forEach((e) => { if (e !== keep) e.remove(); });
  }
  function placeAttachments() {
    dedupeById('attachmentmodule', (m) => !!m.querySelector('.uhub-att-li, [data-uhub-att]'));
    const am = gid('attachmentmodule');
    const group = q1('.issue-body-content .aui-group.issue-body, .aui-group.issue-body');
    if (am) dedupeById.attachmentmodule = am;
    if (!am || !group || am.parentElement === group) return;
    if (!attachAnchor || !attachAnchor.isConnected) {
      attachAnchor = document.createComment('uhub-attachments-anchor');
      am.before(attachAnchor);
    }
    group.appendChild(am);
  }
  function restoreAttachments() {
    try {
      Array.from(qa('#attachment_thumbnails .uhub-att-justup')).forEach((li) => li.classList.remove('uhub-att-justup'));
      const upList = gid('attachment_thumbnails');
      if (upList) delete upList.dataset.uhubUp;
    } catch (e) { perRowLog(e); }
    const am = gid('attachmentmodule');
    if (am) {
      if (attachAnchor && attachAnchor.isConnected) attachAnchor.before(am);
      else if (am.parentElement && am.parentElement.matches('.aui-group.issue-body')) {
        const desc = gid('descriptionmodule');
        const main = q1('.issue-main-column');
        if (desc) desc.after(am); else if (main) main.appendChild(am);
      }
    }
    if (attachAnchor) attachAnchor.remove();
    attachAnchor = null;
  }
  function tileAspect(li, img) {
    const w = img.naturalWidth || Number(img.getAttribute('width')) || 0;
    const h = img.naturalHeight || Number(img.getAttribute('height')) || 0;
    if (!w || !h) return;
    li.style.setProperty('--uhub-aspect', (w / h).toFixed(4));
    li.setAttribute('data-uhub-aspect', '1');
  }
  function applyTileResolution(li) {
    const img = li.querySelector('img.attachment-thumb-img');
    const a = li.querySelector('.attachment-thumb a[href]');
    if (!img || !a) return;
    const full = a.getAttribute('href') || '';
    const isImage = li.getAttribute('data-attachment-type') === 'image' && DISPLAYABLE_IMG.test(full);
    if (!img.dataset.uhubThumb) img.dataset.uhubThumb = img.getAttribute('src') || '';
    const wantFull = isImage && effectiveAttSize() > THUMB_NATIVE_MAX && !img.dataset.uhubNoFull;
    const want = wantFull ? full : img.dataset.uhubThumb;
    if (!want || img.getAttribute('src') === want) return;
    if (wantFull && !img.dataset.uhubErrWatch) {
      img.dataset.uhubErrWatch = '1';
      img.addEventListener('error', () => {
        if (img.getAttribute('src') === full && img.dataset.uhubThumb) {
          img.dataset.uhubNoFull = '1';
          img.setAttribute('src', img.dataset.uhubThumb);
        }
      });
    }
    // troca para a versao grande so depois de ela carregar (evita o quadro em branco / piscada)
    if (!wantFull) {
      img.dataset.uhubSwap = '';
      img.setAttribute('src', want);
      return;
    }
    if (img.dataset.uhubSwap === want) return;
    img.dataset.uhubSwap = want;
    try {
      const pre = new Image();
      pre.onload = () => {
        try { if (img.dataset.uhubSwap === want && img.getAttribute('src') !== want) img.setAttribute('src', want); } catch (e) { perRowLog(e); }
      };
      pre.onerror = () => {
        try { img.dataset.uhubNoFull = '1'; img.dataset.uhubSwap = ''; } catch (e) { perRowLog(e); }
      };
      pre.src = want;
    } catch (e) {
      perRowLog(e);
      img.setAttribute('src', want);
    }
  }
  // Envio de anexos: enquanto houver barra de progresso, os anexos novos do lote ficam em primeiro (CSS
  // order). Quando o lote termina, os novos vao para a posicao da ordem configurada no menu do Jira
  // (data-sort-key / data-sort-order da lista) no mesmo quadro; os antigos nao se movem.
  function attUpTime(li) {
    const t = li.querySelector('.attachment-date time[datetime]');
    const v = t ? String(t.getAttribute('datetime') || '') : '';
    const n = /^\d+$/.test(v) ? Number(v) : Date.parse(v);
    return Number.isFinite(n) ? n : 0;
  }
  function attUploadOrder(list) {
    try {
      if (list.querySelector(':scope > .attachments-upload-progress-bar')) {
        list.dataset.uhubUp = '1';
        list.querySelectorAll(':scope > li.attachment-content:not([data-uhub-att])').forEach((li) => li.classList.add('uhub-att-justup'));
        return;
      }
      if (list.dataset.uhubUp !== '1') return;
      delete list.dataset.uhubUp;
      const lis = Array.from(list.querySelectorAll(':scope > li.attachment-content'));
      const isNew = (li) => li.classList.contains('uhub-att-justup') || !li.hasAttribute('data-uhub-att');
      const news = lis.filter(isNew);
      if (news.length && !list.querySelector(':scope > li.uhub-attg')) {
        const key = list.getAttribute('data-sort-key') || 'dateTime';
        const desc = (list.getAttribute('data-sort-order') || 'desc') !== 'asc';
        const idOf = (li) => { const r = attachmentRef(li); return r ? Number(r.id) || 0 : 0; };
        const nameOf = (li) => { const r = attachmentRef(li); return r ? r.file : ''; };
        const cmp = key === 'fileName'
          ? (a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { sensitivity: 'base' }) || (idOf(a) - idOf(b))
          : (a, b) => (attUpTime(a) - attUpTime(b)) || (idOf(a) - idOf(b));
        const ord = (a, b) => (desc ? -cmp(a, b) : cmp(a, b));
        const final = lis.filter((li) => !isNew(li));
        news.slice().sort(ord).forEach((n) => {
          let i = final.findIndex((o) => ord(n, o) < 0);
          if (i < 0) i = final.length;
          final.splice(i, 0, n);
        });
        for (let i = final.length - 1; i >= 0; i -= 1) {
          const li = final[i];
          const want = final[i + 1] || null;
          if (isNew(li) && li.nextElementSibling !== want) list.insertBefore(li, want);
        }
        final.forEach((li, i) => { li.dataset.uhubOrd = String(i); });
      }
      news.forEach((li) => li.classList.remove('uhub-att-justup'));
    } catch (e) { perRowLog(e); }
  }
  function decorateAttachments() {
    const list = gid('attachment_thumbnails');
    if (!list) return;
    attUploadOrder(list);
    list.querySelectorAll('li.attachment-content').forEach(addAttachmentCiteButton);
    syncAttSelection();
    list.querySelectorAll('li.attachment-content:not([data-uhub-att])').forEach((li) => {
      li.setAttribute('data-uhub-att', '1');
      const img = li.querySelector('img.attachment-thumb-img');
      if (!img) return;
      if (img.getAttribute('loading') === 'lazy' && !img.dataset.uhubThumb) img.setAttribute('loading', 'eager');
      if (img.complete && img.naturalWidth) tileAspect(li, img);
      else img.addEventListener('load', () => { if (!li.hasAttribute('data-uhub-aspect')) tileAspect(li, img); }, { once: true });
      applyTileResolution(li);
    });
    decorateAttachmentHeader();
    syncAttachmentControls();
    syncReviewChip();
    applyReviewSize();
    syncReviewMeta();
    applyAttachmentNewBadges();
    bindEditorPreview();
  }
  // ---------- Citar o anexo no novo comentario ---------- Balao preenchido com aspas vazadas: mesmo peso
  // visual da lixeira (preenchida)
  const ICON_CITE = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M3.5 2h9A1.5 1.5 0 0 1 14 3.5v6a1.5 1.5 0 0 1-1.5 1.5H7.2l-3 2.6a.5.5 0 0 1-.8-.4V11A1.5 1.5 0 0 1 2 9.5v-6A1.5 1.5 0 0 1 3.5 2zM5 4.6h2.2v2.2c0 1-.45 1.75-1.35 2.2l-.45-.7c.45-.3.7-.65.7-1.1H5zm3.8 0H11v2.2c0 1-.45 1.75-1.35 2.2l-.45-.7c.45-.3.7-.65.7-1.1H8.8z"/></svg>';
  function attachmentRef(li) {
    const link = li.querySelector('a.attachment-title') || li.querySelector('.attachment-thumb a[href]');
    if (!link) return null;
    const href = link.getAttribute('href') || '';
    const prev = li.querySelector('a[file-preview-id]');
    const m = /\/secure\/attachment\/(\d+)\/([^?#]+)/.exec(href);
    const id = (prev && prev.getAttribute('file-preview-id')) || (m && m[1]);
    let file = (prev && prev.getAttribute('file-preview-title')) || cleanText(li.querySelector('a.attachment-title') ? li.querySelector('a.attachment-title').textContent : '');
    if (!file && m) { try { file = decodeURIComponent(m[2]); } catch (e) { file = m[2]; } }
    if (!id || !file) return null;
    return { kind: 'attachment', id: String(id), file, href };
  }
  // Os cliques dos botoes do script sao tratados por UM ouvinte delegado (onUhubButtonClick), entao qualquer
  // botao funciona mesmo que o Jira recrie/clone o anexo ou o comentario: nao depende de ouvinte no elemento.
  function addAttachmentCiteButton(li) {
    const dt = li.querySelector('dl dt');
    const ref = attachmentRef(li);
    if (!dt || !ref) return;
    const tl = li.querySelector('a.attachment-title');
    if (tl && tl.childNodes.length === 1 && tl.firstChild.nodeType === 3 && /_./.test(tl.textContent)) {
      const parts = tl.textContent.split(/(?<=_)/);
      tl.textContent = '';
      parts.forEach((part, i) => {
        if (i) tl.appendChild(mk('wbr'));
        tl.appendChild(document.createTextNode(part));
      });
    }
    const canDelete = !!li.querySelector('.attachment-delete a[href]');
    li.classList.toggle('uhub-att-nodel', !canDelete);
    let ph = dt.querySelector(':scope > .uhub-att-nodel-trash');
    if (!canDelete && !ph) {
      const info = attLiInfo(li);
      ph = mk('span');
      ph.className = 'uhub-att-nodel-trash';
      ph.setAttribute('role', 'img');
      ph.title = `Sem permissão para excluir${info && info.author ? ` (enviado por ${info.author})` : ''}`;
      ph.setAttribute('aria-label', ph.title);
      // SVG proprio: a fonte de icones do Jira nem sempre carrega (ficava um quadrado vazio)
      ph.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 4h11M6 4V2.8c0-.4.3-.8.8-.8h2.4c.5 0 .8.4.8.8V4M4 4l.6 8.7c.1.7.6 1.3 1.4 1.3h4c.8 0 1.3-.6 1.4-1.3L12 4M6.7 6.8v4.4M9.3 6.8v4.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      dt.appendChild(ph);
    } else if (canDelete && ph) ph.remove();
    let b = dt.querySelector('.uhub-att-cite') || li.querySelector('.uhub-att-cite');
    if (!b) {
      b = mk('button');
      b.type = 'button';
      b.className = 'uhub-att-cite';
      b.innerHTML = ICON_CITE;
      dt.appendChild(b);
    }
    try {
      let rb = dt.querySelector('.uhub-att-rename') || li.querySelector('.uhub-att-rename');
      if (canDelete && !rb) {
        rb = mk('button');
        rb.type = 'button';
        rb.className = 'uhub-att-rename';
        rb.innerHTML = ICON_RENAME;
        dt.appendChild(rb);
      } else if (!canDelete && rb) { rb.remove(); rb = null; }
      if (rb) {
        const rt = 'Renomear este anexo';
        if (rb.title !== rt) rb.title = rt;
        const ra = `Renomear ${ref.file}`;
        if (rb.getAttribute('aria-label') !== ra) rb.setAttribute('aria-label', ra);
      }
    } catch (e) { attRenameLog(e); }
    const title = 'Citar este anexo no novo comentário';
    if (b.title !== title) b.title = title;
    const aria = `Citar ${ref.file} no novo comentário`;
    if (b.getAttribute('aria-label') !== aria) b.setAttribute('aria-label', aria);
    syncAttachmentInspectButton(li, ref);
  }
  const ICON_EYE = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="8" r="2.1" stroke="currentColor" stroke-width="1.4"/></svg>';
  // ---------- Renomear anexo ---------- O Jira nao tem "renomear": o script le o arquivo em memoria (sem download),
  // sobe com o nome novo, confere e so entao apaga o original. Se algo falhar, o original continua intacto.
  const ICON_RENAME = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M10.6 2.4a1.6 1.6 0 0 1 2.3 2.3L5.4 12.2 2.2 13l.8-3.2z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M9.4 3.6l2.3 2.3" stroke="currentColor" stroke-width="1.4"/></svg>';
  const attRenaming = new Set();
  function attRenameLog(e) { try { diag({ kind: 'rename', err: String((e && e.message) || e) }); } catch {} }
  function attSplitName(file) {
    const i = file.lastIndexOf('.');
    return i > 0 && i < file.length - 1 ? [file.slice(0, i), file.slice(i)] : [file, ''];
  }
  function attCleanName(s) {
    return String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim();
  }
  function attEndRename(li) {
    try {
      const w = li.querySelector('.uhub-att-rn');
      if (w) w.remove();
      const tl = li.querySelector('a.attachment-title');
      if (tl) tl.style.removeProperty('display');
    } catch (e) { attRenameLog(e); }
  }
  function attStartRename(li, ref) {
    try {
      if (attRenaming.has(ref.id) || li.querySelector('.uhub-att-rn')) return;
      const tl = li.querySelector('a.attachment-title');
      if (!tl) { showToast('Não foi possível renomear este anexo', 3000); return; }
      const parts = attSplitName(ref.file);
      const wrap = mk('span');
      wrap.className = 'uhub-att-rn';
      const inp = mk('input');
      inp.type = 'text';
      inp.className = 'uhub-att-rn-input';
      inp.value = parts[0];
      inp.spellcheck = false;
      inp.setAttribute('aria-label', 'Novo nome do anexo');
      const sfx = mk('span');
      sfx.className = 'uhub-att-rn-ext';
      sfx.textContent = parts[1];
      wrap.appendChild(inp);
      wrap.appendChild(sfx);
      tl.style.setProperty('display', 'none', 'important');
      tl.after(wrap);
      let finished = false;
      const cancel = () => { if (finished) return; finished = true; attEndRename(li); };
      inp.addEventListener('keydown', (ev) => {
        ev.stopPropagation();
        if (ev.key === 'Enter') {
          ev.preventDefault();
          if (finished) return;
          finished = true;
          attCommitRename(li, ref, inp.value, parts[1]);
        } else if (ev.key === 'Escape') { ev.preventDefault(); cancel(); }
      });
      inp.addEventListener('blur', () => { if (!document.hasFocus()) return; setTimeout(cancel, 150); });
      inp.focus();
      inp.select();
    } catch (e) { attRenameLog(e); attEndRename(li); }
  }
  async function attRenameFile(ref, newName) {
    const key = getIssueKey() || state.issueKey;
    if (!key) return { ok: false, why: 'Não foi possível identificar a issue' };
    let blob = null;
    try {
      const g = await fetch(new URL(ref.href, location.href).href, { credentials: 'same-origin' });
      if (!g.ok) return { ok: false, why: 'Não foi possível ler o arquivo' };
      blob = await g.blob();
    } catch (e) { attRenameLog(e); return { ok: false, why: 'Não foi possível ler o arquivo' }; }
    let newId = '';
    try {
      const fd = new FormData();
      fd.append('file', new File([blob], newName, { type: blob.type || 'application/octet-stream' }), newName);
      const up = await fetch(`${jiraBaseUrl()}/rest/api/2/issue/${encodeURIComponent(key)}/attachments`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-Atlassian-Token': 'no-check' },
        body: fd,
      });
      if (up.status === 403) return { ok: false, why: 'Sem permissão para anexar nesta issue' };
      if (up.status === 401) return { ok: false, why: 'Sessão expirada — recarregue a página' };
      if (!up.ok) return { ok: false, why: 'O Jira recusou o novo anexo' };
      const arr = await up.json();
      newId = String((arr && arr[0] && arr[0].id) || '');
    } catch (e) { attRenameLog(e); return { ok: false, why: 'Não foi possível enviar o arquivo renomeado' }; }
    if (!newId) return { ok: false, why: 'O Jira não confirmou o novo anexo' };
    const del = await deleteAttachment(ref.id);
    if (del !== 'ok') {
      await deleteAttachment(newId);
      return { ok: false, why: del === 'forbidden' ? 'Sem permissão para excluir o original' : 'Não foi possível excluir o original' };
    }
    return { ok: true, newId };
  }
  // Atualiza o anexo na tela na hora (nome, links e ids), para nao esperar o Jira recarregar a lista
  function attApplyRenamed(li, oldRef, newId, newName) {
    try {
      const oldId = oldRef.id;
      const encOld = encodeURIComponent(oldRef.file);
      const encNew = encodeURIComponent(newName);
      const els = [li].concat(Array.from(li.querySelectorAll('*')));
      els.forEach((el) => {
        Array.from(el.attributes).forEach((a) => {
          const v = a.value;
          let n = v;
          if (a.name === 'id') n = v === `del_${oldId}` ? `del_${newId}` : v;
          else if (v === oldId && /(^|-)id$/i.test(a.name)) n = newId;
          else if (v === oldRef.file) n = newName;
          else {
            n = v.split(`/secure/attachment/${oldId}/`).join(`/secure/attachment/${newId}/`);
            if (n !== v) n = n.split(encOld).join(encNew);
            n = n.split(`deleteAttachmentId=${oldId}`).join(`deleteAttachmentId=${newId}`);
          }
          if (n !== v) el.setAttribute(a.name, n);
        });
      });
      const tl = li.querySelector('a.attachment-title');
      if (tl) tl.textContent = newName;
      attSel.delete(oldId);
      addAttachmentCiteButton(li);
      syncAttSelection();
    } catch (e) { attRenameLog(e); }
  }
  async function attCommitRename(li, ref, typed, ext, onDone) {
    attEndRename(li);
    try {
      let base = attCleanName(typed);
      if (ext && base.toLowerCase().endsWith(ext.toLowerCase())) base = attCleanName(base.slice(0, base.length - ext.length));
      const newName = base + ext;
      if (!base || newName === ref.file) return;
      const clash = Array.from(qa('#attachment_thumbnails li.attachment-content')).some((x) => { const r = attachmentRef(x); return !!r && r.id !== ref.id && r.file === newName; });
      if (clash) { showToast('Já existe um anexo com esse nome', 3000); return; }
      const used = Array.from(qa(`[href*="/secure/attachment/${ref.id}/"], [src*="/secure/attachment/${ref.id}/"]`)).some((el) => !el.closest('#attachmentmodule, #uhub-beta-viewer'));
      if (used && !window.confirm('Este anexo é usado em comentários ou na descrição. Depois de renomear, essas referências deixam de funcionar. Renomear mesmo assim?')) return;
      attRenaming.add(ref.id);
      li.classList.add('uhub-att-busy');
      showToast('Renomeando…', 8000);
      const res = await attRenameFile(ref, newName);
      if (!res.ok) { showToast(res.why || 'Não foi possível renomear', 4000); return; }
      const cur = attLiById(ref.id);
      if (cur) attApplyRenamed(cur, ref, res.newId, newName);
      showToast(`Renomeado para “${newName}”`, 2500);
      if (onDone) { try { onDone({ ok: true, newId: res.newId, newName }); } catch (e) { attRenameLog(e); } }
    } catch (e) {
      attRenameLog(e);
      showToast('Não foi possível renomear', 3000);
    } finally {
      attRenaming.delete(ref.id);
      li.classList.remove('uhub-att-busy');
    }
  }
  // ---------- Botoes Renomear / Baixar / Deletar no Visualizador Beta ---------- Num arquivo de dentro de um zip,
  // as acoes valem para o zip inteiro (como o Citar).
  const ICON_DL = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2v8M4.8 7.2 8 10.4l3.2-3.2M2.5 13h11" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_TRASH = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 4h11M6 4V2.8c0-.4.3-.8.8-.8h2.4c.5 0 .8.4.8.8V4M4 4l.6 8.7c.1.7.6 1.3 1.4 1.3h4c.8 0 1.3-.6 1.4-1.3L12 4M6.7 6.8v4.4M9.3 6.8v4.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function bvActLog(e) { try { diag({ kind: 'bv-act', err: String((e && e.message) || e) }); } catch {} }
  function bvActTarget(item) {
    const li = attLiById(String(item.zip || item.id));
    const ref = li ? attachmentRef(li) : null;
    return ref ? { li, ref } : null;
  }
  function bvDownloadItem(item) {
    try {
      const tg = bvActTarget(item);
      const href = tg ? tg.ref.href : item.href;
      const file = tg ? tg.ref.file : item.file;
      if (!href) { showToast('Não foi possível baixar este arquivo', 3000); return; }
      const a = mk('a');
      a.href = new URL(href, location.href).href;
      a.download = file;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast(`Baixando ${file}`, 1800);
    } catch (e) { bvActLog(e); showToast('Não foi possível baixar este arquivo', 3000); }
  }
  function bvAfterDelete(delId) {
    try {
      const gone = (it) => String(it.zip || it.id) === delId;
      const all = bv.items || [];
      const rest = all.filter((it) => !gone(it));
      if (!rest.length) { closeBetaViewer(); return; }
      const cur = all.findIndex((it) => it.id === bv.activeId);
      let next = rest.find((it) => all.indexOf(it) > cur);
      if (!next) next = rest[rest.length - 1];
      bv.items = rest;
      bvSelectImage(next.id);
    } catch (e) { bvActLog(e); }
  }
  function bvDeleteItem(item) {
    try {
      const tg = bvActTarget(item);
      if (!tg) { showToast('Não foi possível identificar o anexo', 3000); return; }
      if (!tg.li.querySelector('.attachment-delete a[href]')) { showToast('Sem permissão para excluir este anexo', 3000); return; }
      const delId = tg.ref.id;
      confirmDeleteAttachments([delId], {
        title: item.zip ? 'Excluir o zip deste arquivo?' : 'Excluir este anexo?',
        names: [tg.ref.file],
        sub: item.zip ? 'Este arquivo está dentro de um zip: o zip inteiro será excluído.' : '',
        onDone: (result) => { if (result && result.ok) bvAfterDelete(delId); },
      });
    } catch (e) { bvActLog(e); }
  }
  function bvAfterRename(item, res) {
    try {
      if (!res || !res.ok) return;
      if (item.zip) { closeBetaViewer(); return; }
      openBetaViewer(res.newId, res.newName);
    } catch (e) { bvActLog(e); }
  }
  function bvStartRename(titleEl, item) {
    try {
      const tg = bvActTarget(item);
      if (!tg) { showToast('Não foi possível identificar o anexo', 3000); return; }
      if (!tg.li.querySelector('.attachment-delete a[href]')) { showToast('Sem permissão para renomear este anexo', 3000); return; }
      if (!titleEl || !titleEl.parentNode || attRenaming.has(tg.ref.id) || titleEl.parentNode.querySelector('.bv-rn')) return;
      const parts = attSplitName(tg.ref.file);
      const wrap = mk('div');
      wrap.className = 'bv-rn';
      const inp = mk('input');
      inp.type = 'text';
      inp.className = 'bv-rn-input';
      inp.value = parts[0];
      inp.spellcheck = false;
      inp.setAttribute('aria-label', item.zip ? 'Novo nome do zip' : 'Novo nome do arquivo');
      const sfx = mk('span');
      sfx.className = 'bv-rn-ext';
      sfx.textContent = parts[1];
      wrap.appendChild(inp);
      wrap.appendChild(sfx);
      let finished = false;
      const guard = (ev) => {
        if (ev.target !== inp) return;
        ev.stopPropagation();
        if (ev.key === 'Enter') { ev.preventDefault(); done(true); }
        else if (ev.key === 'Escape') { ev.preventDefault(); done(false); }
      };
      const done = (commit) => {
        if (finished) return;
        finished = true;
        window.removeEventListener('keydown', guard, true);
        const typed = inp.value;
        wrap.remove();
        titleEl.style.removeProperty('visibility');
        if (commit) attCommitRename(tg.li, tg.ref, typed, parts[1], (res) => bvAfterRename(item, res));
      };
      window.addEventListener('keydown', guard, true);
      inp.addEventListener('blur', () => { if (!document.hasFocus()) return; setTimeout(() => done(false), 150); });
      const mrow = titleEl.parentNode.querySelector('.bv-meta-row');
      const tw = (mrow && mrow.offsetWidth) ? Math.max(120, mrow.offsetWidth) : Math.min(Math.max(titleEl.offsetWidth, 220), Math.max(120, titleEl.parentNode.clientWidth - titleEl.offsetLeft));
      wrap.style.left = `${titleEl.offsetLeft}px`;
      wrap.style.top = `${titleEl.offsetTop}px`;
      wrap.style.width = `${tw}px`;
      wrap.style.height = `${titleEl.offsetHeight}px`;
      titleEl.style.visibility = 'hidden';
      titleEl.after(wrap);
      inp.focus();
      inp.select();
    } catch (e) { bvActLog(e); }
  }
  // Previa de PDF: 1a pagina desenhada no card (pdf.js), reaproveitada entre atualizacoes para nao piscar
  const pdfCache = new Map();
  let pdfWorkerReady = false, pdfQueue = Promise.resolve(), pdfErrs = 0;
  function pdfWarn(kind, e) {
    try { if (pdfErrs++ < 3) diag({ kind, msg: String(e && e.message || e) }); } catch {}
  }
  function pdfLib() {
    try {
      const lib = (typeof pdfjsLib !== 'undefined' && pdfjsLib) || (typeof unsafeWindow !== 'undefined' && unsafeWindow.pdfjsLib) || null;
      if (!lib || !lib.GlobalWorkerOptions) return null;
      if (!pdfWorkerReady) {
        pdfWorkerReady = true;
        const src = typeof GM_getResourceText === 'function' ? GM_getResourceText('pdfWorker') : '';
        if (src) lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      }
      return lib;
    } catch (e) { pdfWarn('pdf-lib-error', e); return null; }
  }
  async function pdfRender(ref, box) {
    const lib = pdfLib();
    if (!lib) throw new Error('pdf.js indisponivel');
    const res = await fetch(ref.href, { credentials: 'same-origin' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (Number(res.headers.get('content-length') || 0) > 30000000) throw new Error('PDF grande demais');
    const data = new Uint8Array(await res.arrayBuffer());
    const doc = await lib.getDocument({ data }).promise;
    try {
      const page = await doc.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: Math.min(2, 420 / (base.width || 420)) });
      const cv = mk('canvas');
      cv.width = Math.max(1, Math.round(vp.width));
      cv.height = Math.max(1, Math.round(vp.height));
      const ctx = cv.getContext('2d');
      if (!ctx) throw new Error('canvas indisponivel');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      box.appendChild(cv);
    } finally { try { doc.destroy(); } catch {} }
  }
  function pdfDone(id) {
    try {
      const list = gid('attachment_thumbnails');
      if (!list) return;
      Array.from(list.querySelectorAll('li.attachment-content')).forEach((li) => {
        const r = attachmentRef(li);
        if (r && r.id === id) syncPdfPreview(li, r);
      });
    } catch (e) { pdfWarn('pdf-preview-error', e); }
  }
  function syncPdfPreview(li, ref) {
    if (!li || !ref || !/\.pdf$/i.test(ref.file || '')) return;
    const thumb = li.querySelector('.attachment-thumb');
    const host = thumb ? thumb.querySelector(':scope > a') : null;
    if (!host) return;
    const old = host.querySelector(':scope > .uhub-pdfp');
    if (!attOn()) { if (old) old.remove(); li.classList.remove('uhub-pdf-on'); return; }
    let st = pdfCache.get(ref.id);
    if (!st) {
      if (pdfCache.size > 60) pdfCache.clear();
      st = { box: mk('div'), done: false, failed: false };
      st.box.className = 'uhub-pdfp';
      pdfCache.set(ref.id, st);
      const run = st;
      pdfQueue = pdfQueue.then(() => pdfRender(ref, run.box)).then(
        () => { run.done = true; pdfDone(ref.id); },
        (e) => { run.failed = true; pdfWarn('pdf-preview-error', e); }
      );
    }
    if (st.failed || !st.done) return;
    if (old !== st.box) {
      if (old) old.remove();
      host.appendChild(st.box);
    }
    li.classList.add('uhub-pdf-on');
  }
  // Previa de video: 1o quadro do video como thumb (mesmo estilo do PDF), reaproveitada entre atualizacoes para nao piscar
  const vidCache = new Map();
  const vidPos = new Map();
  let vidHot = null;
  let vidErrs = 0;
  function vidWarn(e) {
    try { if (vidErrs++ < 3) diag({ kind: 'video-preview-error', msg: String(e && e.message || e) }); } catch {}
  }
  function vidDone(id) {
    try {
      const list = gid('attachment_thumbnails');
      if (!list) return;
      Array.from(list.querySelectorAll('li.attachment-content')).forEach((li) => {
        const r = attachmentRef(li);
        if (r && r.id === id) syncVideoPreview(li, r);
      });
    } catch (e) { vidWarn(e); }
  }
  function syncVideoPreview(li, ref) {
    try {
      if (!li || !ref || !/\.(mp4|m4v|mov|webm|ogv)$/i.test(ref.file || '')) return;
      const thumb = li.querySelector('.attachment-thumb');
      const host = thumb ? thumb.querySelector(':scope > a') : null;
      if (!host) return;
      const old = host.querySelector(':scope > .uhub-vidp');
      if (!attOn()) { if (old) old.remove(); li.classList.remove('uhub-vid-on'); return; }
      let st = vidCache.get(ref.id);
      if (!st) {
        if (vidCache.size > 60) vidCache.clear();
        const box = mk('div');
        box.className = 'uhub-vidp';
        const v = mk('video');
        v.muted = true;
        v.preload = 'metadata';
        v.playsInline = true;
        v.tabIndex = -1;
        v.setAttribute('aria-hidden', 'true');
        st = { box, ready: false, failed: false };
        const run = st;
        v.addEventListener('loadeddata', () => { run.ready = true; vidDone(ref.id); }, { once: true });
        v.addEventListener('error', () => {
          run.failed = true;
          const l = box.closest('li.attachment-content');
          box.remove();
          if (l) l.classList.remove('uhub-vid-on');
          vidWarn(new Error('video sem previa: ' + ref.file));
        }, { once: true });
        box.appendChild(v);
        const bar = mk('i');
        bar.className = 'uhub-vidp-bar';
        box.appendChild(bar);
        v.addEventListener('timeupdate', () => {
          try {
            bar.style.width = (v.duration && v.currentTime > 0.5) ? `${Math.min(100, (v.currentTime / v.duration) * 100)}%` : '0';
            if (vidHot && vidHot.v === v) vidPos.set(ref.id, v.currentTime);
          } catch {}
        });
        vidCache.set(ref.id, st);
        v.src = (ref.href || '') + '#t=0.1';
      }
      if (st.failed || !st.ready) return;
      if (old !== st.box) {
        if (old) old.remove();
        host.appendChild(st.box);
      }
      li.classList.add('uhub-vid-on');
    } catch (e) { vidWarn(e); }
  }
  function vidStop() {
    if (!vidHot) return;
    clearTimeout(vidHot.t);
    try { vidHot.v.pause(); vidHot.box.classList.remove('uhub-vidp-play'); } catch {}
    vidHot = null;
  }
  document.addEventListener('mouseover', (ev) => {
    try {
      if (document.documentElement.classList.contains('uhub-beta-open')) { vidStop(); return; }
      const li = ev.target && ev.target.closest ? ev.target.closest('#attachment_thumbnails li.uhub-vid-on') : null;
      if (vidHot && vidHot.li === li) return;
      vidStop();
      if (!li || !attOn()) return;
      const ref = attachmentRef(li);
      const st = ref ? vidCache.get(ref.id) : null;
      const v = st && st.ready && !st.failed ? st.box.querySelector('video') : null;
      if (!v) return;
      const hot = { li, v, box: st.box, id: ref.id, t: 0 };
      vidHot = hot;
      hot.t = setTimeout(() => {
        try {
          if (vidHot !== hot || document.documentElement.classList.contains('uhub-beta-open')) return;
          const p = vidPos.get(hot.id);
          if (p > 0.5 && Math.abs(v.currentTime - p) > 0.5) v.currentTime = p;
          v.muted = true;
          v.loop = true;
          const pr = v.play();
          if (pr && pr.catch) pr.catch(() => {});
          hot.box.classList.add('uhub-vidp-play');
        } catch (e) { vidWarn(e); }
      }, 300);
    } catch (e) { vidWarn(e); }
  }, true);
  document.addEventListener('mouseout', (ev) => {
    if (vidHot && !(ev.relatedTarget && vidHot.li.contains(ev.relatedTarget))) vidStop();
  }, true);
  window.addEventListener('blur', vidStop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) vidStop(); });
  function isImageAttachmentLi(li, ref) {
    if (!li || !ref) return false;
    if (li.getAttribute('data-attachment-type') === 'image') return true;
    return DISPLAYABLE_IMG.test(ref.href || '') || DISPLAYABLE_IMG.test(ref.file || '');
  }
  function syncAttachmentInspectButton(li, ref) {
    const thumb = li.querySelector('.attachment-thumb');
    if (!thumb) return;
    let btn = thumb.querySelector(':scope > .uhub-att-inspect');
    const isZip = isZipAttachmentLi(li, ref);
    const zz = isZip ? bvZip(ref.id) : null;
    try { syncZipPreview(li, ref, zz); } catch (e) { if (!syncZipPreview.warned) { syncZipPreview.warned = true; try { diag({ kind: 'zip-preview-error', msg: String(e && e.message || e) }); } catch {} } }
    try { syncPdfPreview(li, ref); } catch (e) { pdfWarn('pdf-preview-error', e); }
    try { syncVideoPreview(li, ref); } catch (e) { vidWarn(e); }
    const isVidFile = /\.(mp4|m4v|mov|webm|ogv)$/i.test(ref.file || '');
    const isPdfFile = /\.pdf$/i.test(ref.file || '');
    const showable = isZip ? !!(zz.entries && zz.entries.length) : (isImageAttachmentLi(li, ref) || isVidFile || isPdfFile);
    if (true) { // botão olho removido: o clique na thumb abre o visualizador
      if (btn) btn.remove();
      return;
    }
    if (!btn) {
      btn = mk('button');
      btn.type = 'button';
      btn.className = 'uhub-att-inspect';
      btn.innerHTML = ICON_EYE;
      thumb.appendChild(btn);
    }
    const tip = isZip ? `Visualizar as ${zz.entries.length} imagens de ${ref.file} (Beta)` : (isVidFile ? `Assistir ${ref.file} (Beta)` : (isPdfFile ? `Ler ${ref.file} (Beta)` : `Visualizar ${ref.file} em 1:1 (Beta)`));
    if (btn.title !== tip) btn.title = tip;
    if (btn.getAttribute('aria-label') !== tip) btn.setAttribute('aria-label', tip);
  }
  function onUhubButtonClick(ev) {
    const t = ev.target && ev.target.closest ? ev.target.closest('.uhub-att-cite, .uhub-att-rename, .uhub-att-inspect, .uhub-reply-btn, .uhub-attg-chip, .uhub-cmt-copy') : null;
    if (!t) return;
    ev.preventDefault();
    ev.stopPropagation();
    try {
      if (t.classList.contains('uhub-att-inspect')) {
        const li = t.closest('li.attachment-content');
        const r = li && attachmentRef(li);
        if (!r) { showToast('Não foi possível identificar a imagem', 3000); return; }
        if (isZipAttachmentLi(li, r)) {
          const zf = bvZip(r.id).entries;
          if (!zf || !zf.length) { showToast('Lendo o conteúdo do zip… tente de novo em instantes', 2500); return; }
          bv.zipOpen.add(r.id);
          openBetaViewer(`${r.id}/${zf[0].index}`);
        } else openBetaViewer(r.id);
      } else if (t.classList.contains('uhub-att-rename')) {
        const li = t.closest('li.attachment-content');
        const r = li && attachmentRef(li);
        if (!r) { showToast('Não foi possível identificar o anexo', 3000); return; }
        attStartRename(li, r);
      } else if (t.classList.contains('uhub-att-cite')) {
        const li = t.closest('li.attachment-content');
        const r = li && attachmentRef(li);
        if (!r) { showToast('Não foi possível identificar o anexo', 3000); return; }
        enqueueEditorOp(async () => {
          const res = await mentionUser(r, r.file);
          if (res === 'dup') showToast('Este anexo já está citado no comentário', 1800);
          else if (res === 'aborted' || res === 'noform') {  }
          else if (res) {
            t.classList.add('uhub-done');
            setTimeout(() => t.classList.remove('uhub-done'), 1500);
          } else showToast('Não foi possível citar o anexo', 3000);
        });
      } else if (t.classList.contains('uhub-reply-btn')) {
        const c = t.closest('.activity-comment');
        // lido na hora do clique: vale o texto atual do comentario, mesmo se foi editado
        const people = c ? replyPeople(c) : [];
        if (!people.length) { showToast('Não há outras pessoas para mencionar', 3000); return; }
        enqueueEditorOp(async () => {
          try {
            let ok = 0;
            let dup = 0;
            let fail = 0;
            for (const p of people) {
              const r = await mentionUser(p.user, p.display);
              if (r === 'aborted' || r === 'noform') return;
              if (r === 'dup') dup += 1;
              else if (r) ok += 1;
              else fail += 1;
            }
            if (ok) {
              t.classList.add('uhub-reply-done');
              setTimeout(() => t.classList.remove('uhub-reply-done'), 1500);
            }
            if (fail) showToast(fail === people.length ? 'Não foi possível adicionar as menções' : `${fail} de ${people.length} menções não puderam ser adicionadas`, 3000);
            else if (!ok && dup) showToast(people.length > 1 ? 'Essas pessoas já estão mencionadas' : `${people[0].display} já está mencionado`, 1800);
          } catch (e) {
            try { diag({ kind: 'reply-all', err: String((e && e.message) || e) }); } catch {}
            showToast('Não foi possível adicionar as menções', 3000);
          }
        });
      } else if (t.classList.contains('uhub-cmt-copy')) {
        const c = t.closest('.activity-comment');
        const link = c && c.querySelector('.action-details a.comment-created-date-link, .action-details a[href*="focusedId="], .action-details a[href*="#comment-"]');
        let url = link ? new URL(link.getAttribute('href'), location.href).href : '';
        if (!url && c && /^comment-\d+$/.test(c.id) && getIssueKey()) {
          const cid = c.id.slice(8);
          url = `${jiraBaseUrl()}/browse/${getIssueKey()}?focusedId=${cid}&page=com.atlassian.jira.plugin.system.issuetabpanels:comment-tabpanel#comment-${cid}`;
        }
        if (!url) { showToast('Não foi possível encontrar o link do comentário', 3000); return; }
        copyText(url).then((ok) => {
          if (!ok) { showToast('Não foi possível copiar', 2500); return; }
          t.innerHTML = ICON_CHECK;
          t.classList.add('uhub-copied');
          showToast('Link do comentário copiado', 1600);
          clearTimeout(t._uhubT);
          t._uhubT = setTimeout(() => { t.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>'; t.classList.remove('uhub-copied'); }, 1400);
        });
      }
    } catch (e) {
      try { diag({ kind: 'button-click', err: String((e && e.message) || e) }); } catch {}
      showToast('Algo deu errado. Tente de novo.', 3000);
    }
  }
  document.addEventListener('click', onUhubButtonClick, true);
  // Imagens embutidas no corpo dos comentarios (coladas ou com miniatura): abrem no Visualizador Beta.
  // So intercepta quando o anexo esta na lista de anexos da issue; nos outros casos (ou com Cmd/Ctrl/Shift/Alt)
  // o clique segue o comportamento normal do Jira.
  function onCommentImageClick(ev) {
    try {
      if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      if (!prefs.betaViewer || !attOn()) return;
      const tgt = ev.target;
      if (!tgt || !tgt.closest) return;
      const img = tgt.closest('img');
      if (!img || img.classList.contains('rendericon') || !img.closest('.action-body')) return;
      if (img.closest('#uhub-beta-viewer, #addcomment, #attachment_thumbnails')) return;
      const a = img.closest('a');
      const fromSrc = /\/secure\/(?:attachment|thumbnail)\/(\d+)\//.exec(img.getAttribute('src') || '');
      const fromHref = a ? /\/secure\/attachment\/(\d+)\//.exec(a.getAttribute('href') || '') : null;
      const previewId = a ? a.getAttribute('file-preview-id') : '';
      if (a && !previewId && !fromHref) return;
      const id = previewId || (fromHref && fromHref[1]) || (fromSrc && fromSrc[1]) || '';
      if (!id) return;
      const li = Array.from(qa('#attachment_thumbnails li.attachment-content')).find((x) => {
        const r = attachmentRef(x);
        return !!r && r.id === String(id);
      });
      const ref = li ? attachmentRef(li) : null;
      if (!li || !ref || !isImageAttachmentLi(li, ref)) return;
      ev.preventDefault();
      ev.stopPropagation();
      openBetaViewer(ref.id, ref.file);
    } catch (e) {
      try { diag({ kind: 'comment-image-click', err: String((e && e.message) || e) }); } catch {}
    }
  }
  document.addEventListener('click', onCommentImageClick, true);
  // Clique na thumb ou no título do anexo (e em links de anexo nos comentários) abre no Visualizador, no lugar do visualizador padrão do Jira.
  function onAttachmentOpenClick(ev) {
    try {
      if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      if (!prefs.betaViewer || !attOn()) return;
      const tgt = ev.target;
      if (!tgt || !tgt.closest) return;
      if (tgt.closest('#uhub-beta-viewer, #uhub-att-pv, #addcomment, .uhub-att-sel, .attachment-delete, .uhub-att-cite, .uhub-att-rename, .uhub-att-rn, .uhub-attg-chip, .uhub-att-nodel-trash')) return;

      const a = tgt.closest('a[file-preview-id], a[href*="/secure/attachment/"]');
      if (!a) return;
      const m = /\/secure\/attachment\/(\d+)\//.exec(a.getAttribute('href') || '');
      const id = a.getAttribute('file-preview-id') || (m && m[1]) || '';
      if (!id) return;
      const li = Array.from(qa('#attachment_thumbnails li.attachment-content')).find((x) => {
        const r = attachmentRef(x);
        return !!r && r.id === String(id);
      });
      const ref = li ? attachmentRef(li) : null;
      if (!li || !ref) return;
      if (isZipAttachmentLi(li, ref)) {
        const zf = bvZip(ref.id).entries;
        if (!zf || !zf.length) return;
        ev.preventDefault();
        ev.stopPropagation();
        bv.zipOpen.add(ref.id);
        openBetaViewer(`${ref.id}/${zf[0].index}`);
        return;
      }
      const viewable = isImageAttachmentLi(li, ref) || /\.(mp4|m4v|mov|webm|ogv|pdf)$/i.test(ref.file || '');
      if (!viewable) return;
      ev.preventDefault();
      ev.stopPropagation();
      openBetaViewer(ref.id, ref.file);
    } catch (e) {
      try { diag({ kind: 'attachment-open-click', err: String((e && e.message) || e) }); } catch {}
    }
  }
  document.addEventListener('click', onAttachmentOpenClick, true);
  // ---------- Visualizador Unificado BETA: Leitor Vertical 1:1 + Light vs Dark (_dm) + Comparacao (max 2 imagens) ----------
  const BV_ZOOM_STEPS = [25, 50, 75, 100, 125, 150, 200, 250, 300];

  function bvParseDm(filename) {
    const m = /^(.+)(\.[^.]+)$/.exec(String(filename || ''));
    if (!m) return { base: String(filename || ''), isDm: false, ext: '' };
    const stem = m[1];
    const ext = m[2];
    const dm = /^(.+)_dm$/i.exec(stem);
    if (dm) return { base: dm[1], isDm: true, ext };
    return { base: stem, isDm: false, ext };
  }

  // Linha de metadados do topo: "por" normal e o nome de quem enviou em negrito
  function bvSetMeta(metaEl, parts, author) {
    try { parts = Array.from(parts || []).filter((p) => !/^\d+\/\d+$/.test(String(p))); } catch (e) { bvActLog(e); }
    try {
      metaEl.textContent = parts.join(' · ');
      if (author) {
        metaEl.appendChild(document.createTextNode(`${parts.length ? ' · ' : ''}por `));
        const b = mk('strong');
        b.textContent = author;
        metaEl.appendChild(b);
      }
    } catch (e) {
      metaEl.textContent = parts.concat(author ? [`por ${author}`] : []).join(' · ');
      diag({ where: 'bv-meta', error: String(e && (e.stack || e.message) || e).slice(0, 500) });
    }
  }
  // Nome de quem enviou o anexo (para anexos dentro de zip, o autor do zip)
  function bvAuthorOf(item) {
    try {
      const key = String((item && (item.zip || item.id)) || '');
      if (!key) return '';
      const li = Array.from(qa('#attachment_thumbnails li.attachment-content')).find((l) => {
        const r = attachmentRef(l);
        return r && r.id === key;
      });
      const info = li && attLiInfo(li);
      if (info && info.author) return String(info.author);
      if (!li) return '';
      const ref = attachmentRef(li);
      const fileName = ref ? ref.file : '';
      // Imagens comuns: o autor pode vir em outro atributo ("arquivo.png - Nome")
      const els = [li].concat(Array.from(li.querySelectorAll('*')));
      for (const e of els) {
        for (const a of ['title', 'aria-label', 'alt', 'original-title', 'data-original-title']) {
          const v = e.getAttribute && e.getAttribute(a);
          if (v && fileName && v.indexOf(fileName) === 0 && v.indexOf(' - ') > 0) {
            const au = v.split(' - ').pop().trim();
            if (au && au !== fileName) return au;
          }
        }
      }
      const ae = li.querySelector('.attachment-author, a.user-hover, .user-hover');
      const at = ae ? cleanText(ae.textContent) : '';
      if (at) return at;
      bvAuthorOf.warned = bvAuthorOf.warned || new Set();
      if (!bvAuthorOf.warned.has(key)) {
        bvAuthorOf.warned.add(key);
        diag({ where: 'bv-author-empty', id: key, html: String(li.outerHTML || '').slice(0, 900) });
      }
      return '';
    } catch (e) {
      diag({ where: 'bv-author', error: String(e && (e.stack || e.message) || e).slice(0, 500) });
      return '';
    }
  }
  function bvCollectImages() {
    const list = gid('attachment_thumbnails');
    if (!list) return [];
    const lis = attEnsureOrder(list);
    const out = [];
    lis.forEach((li) => {
      const ref = attachmentRef(li);
      if (ref && isZipAttachmentLi(li, ref)) { bvPushZipItems(out, li, ref); return; }
      const isVid = !!ref && /\.(mp4|m4v|mov|webm|ogv)$/i.test(ref.file || '');
      const isPdf = !!ref && /\.pdf$/i.test(ref.file || '');
      if (!ref || !(isVid || isPdf || isImageAttachmentLi(li, ref))) return;
      const img = li.querySelector('img.attachment-thumb-img');
      const thumbSrc = img ? (img.dataset.uhubThumb || img.getAttribute('src') || '') : '';
      const sizeEl = li.querySelector('.attachment-size');
      const dateEl = li.querySelector('.attachment-date time');
      const fullUrl = new URL(ref.href, location.origin).href;
      out.push({
        id: ref.id,
        file: ref.file,
        href: ref.href,
        fullUrl,
        thumbSrc,
        size: sizeEl ? cleanText(sizeEl.textContent) : '',
        date: dateEl ? cleanText(dateEl.textContent) : '',
        dm: bvParseDm(ref.file),
        isVideo: isVid,
        isPdf,
      });
    });
    return out;
  }

  function bvFindDmPair(item, all) {
    if (!item || item.isVideo || item.isPdf) return null;
    for (const o of all) {
      if (o.id === item.id || o.isVideo || o.isPdf) continue;
      if (o.dm.base === item.dm.base && o.dm.isDm !== item.dm.isDm && o.dm.ext.toLowerCase() === item.dm.ext.toLowerCase()) {
        return o;
      }
    }
    return null;
  }

  const bv = {
    open: false,
    items: [],
    activeId: '',
    mode: 'single',      // 'single' | 'dm' | 'compare'
    cmpStyle: 'sbs',     // 'curtain' | 'sbs' | 'flip'
    zoom: 'auto',        // 'auto' | 'fit' | numeric string '25'..'300'
    split: 50,
    flipShowB: true,
    syncScroll: true,
    lightStage: false,
    compareIds: [],      // max 2 image IDs
    zipOpen: new Set(),  // zips expandidos na barra de thumbs
    stripX: 0,
    natW: 0,
    natH: 0,
    prevFocus: null,
  };

  const bvVideoCache = new Map();
  // ---------- PDF no Visualizador Beta: paginas de cima para baixo, contador e salto de pagina ----------
  const bvPdfCache = new Map();
  const bvPdfPos = new Map();
  const bvPdfCtl = { token: 0, id: '', doc: null, stage: null, io: null, pages: [], w1: 0, cur: 1, hold: 0, holdTop: 0, onScroll: null, timer: 0, rt: 0, raf: 0 };
  let bvPdfQueue = Promise.resolve();
  let bvPdfErrs = 0;
  // Máquina fraca (poucos núcleos ou pouca memória): menos qualidade por página, menos páginas prontas, menos PDFs guardados
  const BV_PDF_SLOW = (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 8) <= 4;
  const BV_PDF_DPR = BV_PDF_SLOW ? 1.25 : 2;
  const BV_PDF_MAXPX = BV_PDF_SLOW ? 6000000 : 16000000;
  const BV_PDF_MARGIN = BV_PDF_SLOW ? '500px 0px' : '1400px 0px';
  const BV_PDF_PH = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 160'%3E%3Crect width='120' height='160' fill='%23f4f5f7'/%3E%3Ctext x='60' y='88' font-family='sans-serif' font-size='22' font-weight='700' text-anchor='middle' fill='%235e6c84'%3EPDF%3C/text%3E%3C/svg%3E";
  function bvPdfWarn(e, where) {
    try { if (bvPdfErrs++ < 5) diag({ where, error: String(e && (e.stack || e.message) || e).slice(0, 500) }); } catch {}
  }
  function bvPdfCleanup(full) {
    const c = bvPdfCtl;
    c.token += 1;
    try { if (c.io) c.io.disconnect(); } catch {}
    try { if (c.stage && c.onScroll) c.stage.removeEventListener('scroll', c.onScroll); } catch {}
    clearTimeout(c.timer);
    clearTimeout(c.rt);
    try { c.pages.forEach((p) => { if (p.task) p.task.cancel(); }); } catch {}
    c.io = null; c.stage = null; c.onScroll = null; c.doc = null; c.id = ''; c.pages = []; c.hold = 0;
    if (full) {
      bvPdfCache.forEach((e) => { try { if (e.doc) e.doc.destroy(); } catch {} });
      bvPdfCache.clear();
    }
  }
  function bvPdfLoad(item) {
    const hit = bvPdfCache.get(item.id);
    if (hit) { bvPdfCache.delete(item.id); bvPdfCache.set(item.id, hit); return hit.promise; }
    const lib = pdfLib();
    if (!lib) return Promise.reject(new Error('pdf.js indisponivel'));
    const entry = { doc: null, promise: null };
    entry.promise = (async () => {
      const res = await fetch(item.fullUrl, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (Number(res.headers.get('content-length') || 0) > 150000000) throw new Error('PDF grande demais');
      const total = Number(res.headers.get('content-length') || 0);
      let buf;
      if (res.body && res.body.getReader && total > 0) {
        buf = new Uint8Array(total);
        const rd = res.body.getReader();
        let got = 0;
        for (;;) {
          const part = await rd.read();
          if (part.done) break;
          const v = part.value;
          if (got + v.length > buf.length) {
            const nb = new Uint8Array(Math.max(got + v.length, buf.length * 2));
            nb.set(buf.subarray(0, got));
            buf = nb;
          }
          buf.set(v, got);
          got += v.length;
          if (entry.prog) { try { entry.prog(got, Math.max(total, got)); } catch {} }
        }
        if (got !== buf.length) buf = buf.slice(0, got);
      } else buf = new Uint8Array(await res.arrayBuffer());
      entry.bytes = buf.length;
      const doc = await lib.getDocument({ data: buf }).promise;
      entry.doc = doc;
      return doc;
    })();
    entry.promise.catch(() => { if (bvPdfCache.get(item.id) === entry) bvPdfCache.delete(item.id); });
    bvPdfCache.set(item.id, entry);
    const bvTot = () => { let s = 0; bvPdfCache.forEach((e) => { s += e.bytes || 0; }); return s; };
    while (bvPdfCache.size > 1 && (bvPdfCache.size > (BV_PDF_SLOW ? 3 : 6) || bvTot() > (BV_PDF_SLOW ? 100000000 : 250000000))) {
      const k = bvPdfCache.keys().next().value;
      const old = bvPdfCache.get(k);
      bvPdfCache.delete(k);
      if (old) old.dead = true;
      try { if (old && old.doc) old.doc.destroy(); } catch {}
    }
    return entry.promise;
  }
  function bvPdfCurrentPage(c, frac) {
    const sr = c.stage.getBoundingClientRect();
    const line = sr.top + sr.height * (frac || 0.35);
    let lo = 0, hi = c.pages.length - 1, ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (c.pages[mid].el.getBoundingClientRect().top <= line) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans + 1;
  }
  function bvPdfSync() {
    const c = bvPdfCtl;
    const st = c.stage;
    if (!st || !c.pages.length) return;
    let n = bvPdfCurrentPage(c);
    if (c.hold && Math.abs(st.scrollTop - c.holdTop) < 2) n = c.hold;
    else {
      c.hold = 0;
      if (st.scrollHeight > st.clientHeight && st.scrollTop + st.clientHeight >= st.scrollHeight - 2) n = c.pages.length;
    }
    c.cur = n;
    bvPdfPos.set(c.id, n);
    try {
      const sz = c.S && c.S.sizes[n - 1];
      if (sz) {
        const nw = (sz.w * 96) / 72, nh = (sz.h * 96) / 72;
        if (Math.abs(bv.natW - nw) > 0.5 || Math.abs(bv.natH - nh) > 0.5) {
          bv.natW = nw;
          bv.natH = nh;
          const r = gid('uhub-beta-viewer');
          const zl = r && r.querySelector('.bv-zoom-val');
          if (zl) zl.textContent = bvZoomLabel();
        }
      }
    } catch (e) { bvPdfWarn(e, 'pdf-sync'); }
    const inp = st.querySelector('.bv-pdf-cur');
    if (inp && document.activeElement !== inp) inp.value = String(n);
    const pv = st.querySelector('.bv-pdf-prev'), nx = st.querySelector('.bv-pdf-next');
    if (pv) pv.disabled = n <= 1;
    if (nx) nx.disabled = n >= c.pages.length;
  }
  function bvPdfGoto(n) {
    const c = bvPdfCtl;
    if (!c.stage || !c.pages.length) return;
    const k = Math.max(1, Math.min(c.pages.length, Math.round(Number(n) || 1)));
    const sr = c.stage.getBoundingClientRect();
    const pr = c.pages[k - 1].el.getBoundingClientRect();
    c.stage.scrollTop = k === 1 ? 0 : Math.max(0, c.stage.scrollTop + (pr.top - sr.top) - 12);
    c.cur = k;
    c.hold = k;
    c.holdTop = c.stage.scrollTop;
    bvPdfSync();
  }
  function bvPdfQueuePage(p, token) {
    bvPdfQueue = bvPdfQueue.then(() => bvPdfRenderPage(p, token)).catch(() => {});
  }
  async function bvPdfRenderPage(p, token) {
    const c = bvPdfCtl;
    if (token !== c.token || !p.want || p.busy || !c.doc) return;
    const cssW = p.el.getBoundingClientRect().width;
    if (cssW < 20 || (p.cv && p.cssW && Math.abs(cssW - p.cssW) / p.cssW < 0.1)) return;
    p.busy = true;
    try {
      const page = await c.doc.getPage(p.n);
      if (token !== c.token) return;
      const base = page.getViewport({ scale: 1 });
      // tamanho de cada página já vem de bvPdfSizes
      const w = p.el.getBoundingClientRect().width || cssW;
      let scale = (w / base.width) * Math.min(BV_PDF_DPR, window.devicePixelRatio || 1);
      const px = base.width * base.height * scale * scale;
      if (px > BV_PDF_MAXPX) scale *= Math.sqrt(BV_PDF_MAXPX / px);
      const vp = page.getViewport({ scale });
      const cv = mk('canvas');
      cv.width = Math.max(1, Math.round(vp.width));
      cv.height = Math.max(1, Math.round(vp.height));
      const ctx = cv.getContext('2d');
      if (!ctx) throw new Error('canvas indisponivel');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cv.width, cv.height);
      p.task = page.render({ canvasContext: ctx, viewport: vp });
      await p.task.promise;
      p.task = null;
      if (token !== c.token || !p.want) return;
      if (p.cv) p.cv.remove();
      p.cv = cv;
      p.cssW = w;
      p.el.appendChild(cv);
      p.el.classList.add('bv-pdf-done');
      try { page.cleanup(); } catch {}
    } catch (e) {
      p.task = null;
      if (!(e && e.name === 'RenderingCancelledException')) bvPdfWarn(e, 'pdf-page');
    } finally {
      p.busy = false;
      try {
        if (token !== c.token) { if (p.want && !p.cv) bvPdfQueuePage(p, c.token); }
        else if (p.want && p.cv && p.cssW) {
          const now = p.el.getBoundingClientRect().width;
          if (Math.abs(now - p.cssW) / p.cssW >= 0.1) bvPdfQueuePage(p, token);
        }
      } catch {}
    }
  }
  // Largura (px) de UMA página conforme o zoom: cada página usa o próprio tamanho e proporção
  function bvPdfPageW(sz, stage) {
    const nw = (((sz && sz.w) || 595) * 96) / 72;
    const nh = (((sz && sz.h) || 842) * 96) / 72;
    const sw = stage.clientWidth, sh = stage.clientHeight;
    const aw = Math.max(200, sw - 144);
    const ah = sh > 140 ? sh - 40 : 0;
    let m = bv.zoom;
    if (m === 'auto') m = (nw > sw - 144 || nh > sh - 40) ? 'fit' : '100';
    if (m === 'fit') {
      if (nw / nh < 0.45) return Math.round(Math.max(120, Math.min(aw, 900)));
      let w = aw;
      if (ah > 100) w = Math.min(aw, Math.floor((ah * nw) / nh));
      return Math.max(40, Math.round(w));
    }
    return Math.max(24, Math.round((nw * (Number(m) || 100)) / 100));
  }
  // Aplica o zoom em todas as páginas mantendo o ponto central da tela no mesmo lugar
  function bvPdfLayout(stage, keep) {
    const c = bvPdfCtl;
    if (!c.S || c.stage !== stage || !c.pages.length) return;
    bv.stgW = stage.clientWidth;
    bv.stgH = stage.clientHeight;
    let anc = null;
    if (keep) {
      const n = bvPdfCurrentPage(c, 0.5);
      const pr = c.pages[n - 1].el.getBoundingClientRect();
      const sr = stage.getBoundingClientRect();
      anc = {
        n,
        f: pr.height ? (sr.top + sr.height / 2 - pr.top) / pr.height : 0,
        fx: stage.scrollWidth > stage.clientWidth ? (stage.scrollLeft + stage.clientWidth / 2) / stage.scrollWidth : 0.5,
      };
    }
    c.pages.forEach((p) => {
      const w = bvPdfPageW(c.S.sizes[p.n - 1], stage);
      if (p.w !== w) { p.w = w; p.el.style.width = `${w}px`; }
    });
    if (anc) {
      const pr = c.pages[anc.n - 1].el.getBoundingClientRect();
      const sr = stage.getBoundingClientRect();
      stage.scrollTop += pr.top + anc.f * pr.height - (sr.top + sr.height / 2);
    }
    if (stage.scrollWidth > stage.clientWidth) {
      stage.scrollLeft = Math.max(0, Math.round((anc ? anc.fx : 0.5) * stage.scrollWidth - stage.clientWidth / 2));
    }
    const tk = c.token;
    clearTimeout(c.timer);
    c.timer = setTimeout(() => { if (tk === c.token) c.pages.forEach((p) => { if (p.want && p.cv) bvPdfQueuePage(p, tk); }); }, 200);
    bvPdfSync();
  }
  // Tamanho de todas as páginas (em lotes), guardado junto do PDF
  // Abre rápido: lê o tamanho das 30 primeiras páginas e completa o resto aos poucos, sem travar a tela
  function bvPdfSizes(ent, doc) {
    if (ent.sizesP) return ent.sizesP;
    const n = doc.numPages;
    const real = new Array(n);
    const out = new Array(n);
    const load = async (from, to) => {
      const jobs = [];
      for (let j = from; j < Math.min(n, to); j += 1) {
        jobs.push(doc.getPage(j + 1).then((pg) => {
          const v = pg.getViewport({ scale: 1 });
          if (v.width > 0 && v.height > 0) real[j] = { w: v.width, h: v.height };
        }).catch((e) => bvPdfWarn(e, 'pdf-sizes')));
      }
      await Promise.all(jobs);
    };
    ent.sizesP = load(0, 30).then(() => {
      const first = real.find((x) => x) || { w: 595, h: 842 };
      for (let j = 0; j < n; j += 1) out[j] = real[j] || first;
      ent.sizes = out;
      ent.sizesDone = (async () => {
        for (let i = 30; i < n; i += 25) {
          await new Promise((r) => setTimeout(r, 0));
          if (ent.dead) return;
          await load(i, i + 25);
          let ch = false;
          for (let j = i; j < Math.min(n, i + 25); j += 1) {
            const r = real[j];
            if (r && (Math.abs(r.w - out[j].w) > 0.5 || Math.abs(r.h - out[j].h) > 0.5)) { out[j] = r; ch = true; }
          }
          if (ch && ent.onSizes) ent.onSizes(i, Math.min(n, i + 25));
        }
      })().catch((e) => bvPdfWarn(e, 'pdf-sizes'));
      return out;
    });
    return ent.sizesP;
  }
  // Arrastar para navegar (imagens e PDF no leitor 1:1)
  function bvEnablePan(stage) {
    try {
      let st = null, last = 0, blockClick = false;
      const can = () => stage.scrollWidth > stage.clientWidth + 1 || stage.scrollHeight > stage.clientHeight + 1;
      stage.addEventListener('dragstart', (ev) => { if (bv.mode === 'single') ev.preventDefault(); });
      stage.addEventListener('pointerdown', (ev) => {
        st = null;
        if (ev.button !== 0 || ev.pointerType === 'touch' || bv.mode !== 'single') return;
        if (ev.target.closest && ev.target.closest('button, a, input, select, textarea, video, label, .bv-pdf-nav')) return;
        if (!can()) return;
        st = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, l: stage.scrollLeft, t: stage.scrollTop, on: false };
      });
      stage.addEventListener('pointermove', (ev) => {
        if (!st) {
          if (bv.mode === 'single' && ev.timeStamp - last > 250) { last = ev.timeStamp; stage.classList.toggle('bv-pannable', can()); }
          return;
        }
        if (ev.pointerId !== st.id) return;
        const dx = ev.clientX - st.x, dy = ev.clientY - st.y;
        if (!st.on) {
          if (Math.abs(dx) + Math.abs(dy) < 5) return;
          st.on = true;
          try { stage.setPointerCapture(ev.pointerId); } catch {}
          stage.classList.add('bv-panning');
        }
        stage.scrollLeft = st.l - dx;
        stage.scrollTop = st.t - dy;
        ev.preventDefault();
      });
      const end = (ev) => {
        if (!st || ev.pointerId !== st.id) return;
        try { if (st.on) stage.releasePointerCapture(ev.pointerId); } catch {}
        stage.classList.remove('bv-panning');
        if (st.on) { blockClick = true; setTimeout(() => { blockClick = false; }, 0); }
        st = null;
      };
      stage.addEventListener('pointerup', end);
      stage.addEventListener('pointercancel', end);
      stage.addEventListener('click', (ev) => { if (blockClick) { ev.preventDefault(); ev.stopPropagation(); } }, true);
    } catch (e) { bvPdfWarn(e, 'pdf-pan'); }
  }
  // Ficha do PDF: só o que importa para validar peças (compatibilidade Adobe)
  const BV_ICC_SP = { RGB: 'RGB', CMYK: 'CMYK', GRAY: 'Cinza', Lab: 'Lab', XYZ: 'XYZ' };
  const BV_PDF_VER = { '1.0': 'Acrobat 1', '1.1': 'Acrobat 2', '1.2': 'Acrobat 3', '1.3': 'Acrobat 4', '1.4': 'Acrobat 5', '1.5': 'Acrobat 6', '1.6': 'Acrobat 7', '1.7': 'Acrobat 8 ou mais novo', '2.0': 'ISO 32000-2' };
  // Procura os perfis de cor (ICC) dentro do arquivo, em blocos de 8 MB e sem travar a tela. Devolve null se o arquivo for grande demais
  async function bvPdfIcc(doc, bytes, limit) {
    if (bytes > limit) return null;
    const u8 = await doc.getData();
    const dec = new TextDecoder('latin1');
    const out = { icc: [], dev: [] };
    const seen = new Set();
    const CH = 8 * 1048576, OV = 1024;
    let tried = 0;
    for (let base = 0; base < u8.length && tried < 40; base += CH) {
      const start = Math.max(0, base - OV);
      const str = dec.decode(u8.subarray(start, Math.min(u8.length, base + CH + OV)));
      const lo = base - start;
      ['RGB', 'CMYK', 'Gray'].forEach((k) => { if (out.dev.indexOf(k) < 0 && str.indexOf(`/Device${k}`) >= 0) out.dev.push(k); });
      for (let i = str.indexOf('stream', lo); i >= 0 && i < lo + CH && tried < 40; i = str.indexOf('stream', i + 6)) {
        if (str.charCodeAt(i - 1) === 100) continue;
        const j = str.lastIndexOf('>>', i);
        if (j < 0 || i - j > 4) continue;
        let dict = str.slice(Math.max(0, j - 700), j);
        const ob = dict.lastIndexOf('obj');
        if (ob >= 0) dict = dict.slice(ob + 3);
        if (!/\/N\s+[134](?![0-9])/.test(dict) || /\/Subtype|\/Width|\/ObjStm|\/XRef|\/Metadata|\/Length1/.test(dict)) continue;
        tried += 1;
        try {
          let a = start + i + 6;
          if (u8[a] === 13) a += 1;
          if (u8[a] === 10) a += 1;
          const mL = /\/Length\s+(\d+)(\s+\d+\s+R)?/.exec(dict);
          let len = mL && !mL[2] ? Number(mL[1]) : 0;
          if (!len) len = Math.max(0, dec.decode(u8.subarray(a, Math.min(u8.length, a + 4194304))).indexOf('endstream'));
          if (!len || len > 4194304) continue;
          const flate = /\/Filter\s*\/(FlateDecode|Fl)(?![A-Za-z])/.test(dict);
          if (/\/Filter/.test(dict) && !flate) continue;
          let d = u8.subarray(a, a + len);
          if (flate) d = await bvInflate(d);
          if (d.length < 132 || String.fromCharCode(d[36], d[37], d[38], d[39]) !== 'acsp') continue;
          const p = bvIcc(d);
          const key = `${p.name}|${p.space}`;
          if (!seen.has(key)) { seen.add(key); out.icc.push(p); }
        } catch (e) { bvPdfWarn(e, 'pdf-icc-stream'); }
      }
      await new Promise((r) => setTimeout(r, 0));
    }
    return out;
  }
  async function bvPdfInfo(pop, item) {
    try {
      const doc = await bvPdfLoad(item);
      const ent = bvPdfCache.get(item.id);
      const md = await doc.getMetadata().catch(() => null);
      const info = (md && md.info) || {};
      const xmp = {};
      try {
        const all = md && md.metadata && typeof md.metadata.getAll === 'function' ? md.metadata.getAll() : null;
        if (all) Object.keys(all).forEach((k) => { xmp[k.toLowerCase()] = all[k]; });
      } catch {}
      let sizes = [];
      let full = true;
      if (ent) {
        sizes = await bvPdfSizes(ent, doc);
        if (ent.sizesDone) {
          full = false;
          await Promise.race([ent.sizesDone.then(() => { full = true; }), new Promise((r) => setTimeout(r, 3000))]);
          sizes = ent.sizes || sizes;
        }
      }
      if (!pop.isConnected) return;

      const paper = (w, h) => {
        const a = (Math.min(w, h) * 25.4) / 72, b = (Math.max(w, h) * 25.4) / 72;
        const t = [['A0', 841, 1189], ['A1', 594, 841], ['A2', 420, 594], ['A3', 297, 420], ['A4', 210, 297], ['A5', 148, 210], ['A6', 105, 148], ['Letter', 215.9, 279.4], ['Legal', 215.9, 355.6]]
          .find((x) => Math.abs(x[1] - a) < 2 && Math.abs(x[2] - b) < 2);
        return t ? t[0] : '';
      };
      const dl = mk('dl');
      const add = (k, v) => {
        const s = (v === undefined || v === null) ? '' : String(v).trim();
        if (!s) return null;
        const dt = mk('dt');
        dt.textContent = k;
        const dd = mk('dd');
        dd.textContent = s.length > 300 ? `${s.slice(0, 300)}…` : s;
        dl.appendChild(dt);
        dl.appendChild(dd);
        return dd;
      };
      add('Aplicativo criador', info.Creator || xmp['xmp:creatortool']);
      add('Motor gerador do PDF', info.Producer || xmp['pdf:producer']);
      const ver = String(info.PDFFormatVersion || '');
      add('Versão do PDF', ver ? `${ver}${BV_PDF_VER[ver] ? ` (${BV_PDF_VER[ver]})` : ''}` : '');
      const ddIcc = add('Perfil de cor (ICC)', 'Analisando…');
      const groups = new Map();
      sizes.forEach((s) => {
        const k = `${Math.round(s.w * 10)}x${Math.round(s.h * 10)}`;
        const g = groups.get(k);
        if (g) g.n += 1; else groups.set(k, { w: s.w, h: s.h, n: 1 });
      });
      const list = Array.from(groups.values()).sort((a, b) => b.n - a.n);
      const mm = (v) => Math.round(((v * 25.4) / 72) * 10) / 10;
      list.slice(0, 6).forEach((g, i) => {
        const nm = paper(g.w, g.h);
        add(i === 0 ? 'Caixa de mídia (MediaBox)' : '\u00a0', `${nm ? `${nm} · ` : ''}${mm(g.w)} × ${mm(g.h)} mm (${Math.round(g.w)} × ${Math.round(g.h)} pt)${list.length > 1 ? ` · ${g.n} pág.` : ''}`);
      });
      if (list.length > 6) add('\u00a0', `+${list.length - 6} outros tamanhos`);
      if (list.length > 1) add('\u00a0', 'Atenção: páginas de tamanhos diferentes');
      if (!full) add('\u00a0', 'Lista parcial: PDF muito longo');
      const ori = { v: 0, h: 0, q: 0 };
      sizes.forEach((s) => { if (Math.abs(s.w - s.h) < 1) ori.q += 1; else if (s.h > s.w) ori.v += 1; else ori.h += 1; });
      const parts = [['Vertical', ori.v], ['Horizontal', ori.h], ['Quadrada', ori.q]].filter((x) => x[1]);
      add('Orientação', parts.length === 1 ? parts[0][0] : parts.map((x) => `${x[0]} (${x[1]})`).join(' · '));
      add('Páginas', doc.numPages);
      add('Visualização rápida na Web (Linearized)', info.IsLinearized ? 'Sim' : 'Não');
      pop.textContent = '';
      pop.appendChild(dl);
      const lim = (typeof BV_PDF_SLOW !== 'undefined' && BV_PDF_SLOW) ? 40000000 : 120000000;
      bvPdfIcc(doc, (ent && ent.bytes) || 0, lim).then((r) => {
        if (!ddIcc || !ddIcc.isConnected) return;
        if (!r) { ddIcc.textContent = 'Não analisado (arquivo muito grande)'; return; }
        if (!r.icc.length) {
          const dev = r.dev.map((k) => ({ RGB: 'RGB', CMYK: 'CMYK', Gray: 'Cinza' }[k] || k));
          ddIcc.textContent = `Nenhum perfil incorporado${dev.length ? ` · usa ${dev.join(' e ')} do dispositivo` : ''}`;
          return;
        }
        const lines = r.icc.slice(0, 6).map((p) => `${p.name || 'Perfil sem nome'} (${BV_ICC_SP[p.space] || p.space})`);
        ddIcc.textContent = lines[0];
        let ref = ddIcc;
        lines.slice(1).forEach((t) => {
          const dt2 = mk('dt');
          dt2.textContent = '\u00a0';
          const dd2 = mk('dd');
          dd2.textContent = t;
          ref.after(dt2, dd2);
          ref = dd2;
        });
      }).catch((e) => {
        if (ddIcc && ddIcc.isConnected) ddIcc.textContent = 'Não foi possível ler o perfil';
        bvPdfWarn(e, 'pdf-icc');
      });
    } catch (e) {
      pop.textContent = 'Não foi possível ler os metadados deste PDF.';
      bvPdfWarn(e, 'pdf-info');
    }
  }
  function bvPdfBuildNav(c, stage, n) {
    const bar = mk('div');
    bar.className = 'bv-pdf-nav';
    const box = mk('div');
    box.className = 'bv-pdf-navbox';
    const mkB = (cls, title, pts) => {
      const b = mk('button');
      b.type = 'button';
      b.className = cls;
      b.title = title;
      b.setAttribute('aria-label', title);
      b.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="${pts}"></polyline></svg>`;
      return b;
    };
    const prev = mkB('bv-pdf-prev', 'Página anterior (Page Up)', '6 15 12 9 18 15');
    const next = mkB('bv-pdf-next', 'Próxima página (Page Down)', '6 9 12 15 18 9');
    const inp = mk('input');
    inp.type = 'text';
    inp.inputMode = 'numeric';
    inp.className = 'bv-pdf-cur';
    inp.value = '1';
    inp.title = 'Digite o número da página e tecle Enter';
    inp.setAttribute('aria-label', 'Ir para a página');
    const tot = mk('span');
    tot.textContent = `/ ${n}`;
    prev.addEventListener('click', () => bvPdfGoto(c.cur - 1));
    next.addEventListener('click', () => bvPdfGoto(c.cur + 1));
    inp.addEventListener('focus', () => inp.select());
    inp.addEventListener('blur', () => { inp.value = String(c.cur); });
    inp.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      const v = parseInt(inp.value, 10);
      if (v) bvPdfGoto(v);
      inp.blur();
    });
    box.appendChild(prev);
    box.appendChild(inp);
    box.appendChild(tot);
    box.appendChild(next);
    bar.appendChild(box);
    stage.appendChild(bar);
  }
  function bvPdfMount(wrap, item, metaEl, idx, total) {
    bvPdfCleanup(false);
    const c = bvPdfCtl;
    const token = c.token;
    c.id = item.id;
    c.S = null;
    const msg = mk('div');
    msg.className = 'bv-pdf-msg';
    msg.textContent = 'Carregando PDF…';
    wrap.classList.add('bv-wrap-c');
    wrap.appendChild(msg);
    const loading = bvPdfLoad(item);
    const e0 = bvPdfCache.get(item.id);
    if (e0 && !e0.doc) {
      e0.prog = (got, tot) => {
        if (msg.isConnected) msg.textContent = `Carregando PDF… ${Math.round((got / tot) * 100)}% (${(got / 1048576).toFixed(1)} de ${(tot / 1048576).toFixed(1)} MB)`;
      };
    }
    loading.then(async (doc) => {
      const ent = bvPdfCache.get(item.id);
      if (!ent || token !== c.token || !wrap.isConnected) return;
      const sizes = await bvPdfSizes(ent, doc);
      if (token !== c.token || !wrap.isConnected) return;
      const n = doc.numPages;
      let S = ent.st;
      if (!S) {
        const el = mk('div');
        el.className = 'bv-pdf-pages';
        el.addEventListener('dblclick', () => { const r = gid('uhub-beta-viewer'); if (r) bvToggleFitZoom(r); });
        const pages = [];
        for (let i = 1; i <= n; i += 1) {
          const pg = mk('div');
          pg.className = 'bv-pdf-page';
          pg.dataset.n = String(i);
          pg.style.aspectRatio = `${sizes[i - 1].w} / ${sizes[i - 1].h}`;
          const lab = mk('span');
          lab.textContent = String(i);
          pg.appendChild(lab);
          el.appendChild(pg);
          pages.push({ n: i, el: pg, cv: null, want: false, busy: false, cssW: 0, w: 0 });
        }
        S = { el, pages, sizes };
        ent.st = S;
        ent.onSizes = (a, b) => {
          try {
            for (let j = a; j < b; j += 1) {
              const sz = ent.sizes[j];
              if (sz && pages[j]) pages[j].el.style.aspectRatio = `${sz.w} / ${sz.h}`;
            }
            clearTimeout(c.szT);
            c.szT = setTimeout(() => { if (c.S === S && c.stage && c.stage.isConnected) bvPdfLayout(c.stage, true); }, 120);
          } catch (e) { bvPdfWarn(e, 'pdf-sizes-live'); }
        };
      }
      msg.remove();
      wrap.appendChild(S.el);
      const stage = wrap.closest('.bv-stage');
      if (!stage) return;
      c.S = S;
      c.doc = doc;
      c.pages = S.pages;
      c.stage = stage;
      bvPdfLayout(stage, false);
      const start = bvPdfPos.get(item.id) || 1;
      if (start > 1) bvPdfGoto(start);
      c.io = new IntersectionObserver((entries) => {
        const cur = c.cur || 1;
        entries.slice().sort((a, b) => Math.abs(Number(a.target.dataset.n) - cur) - Math.abs(Number(b.target.dataset.n) - cur)).forEach((en) => {
          const p = c.pages[Number(en.target.dataset.n) - 1];
          if (!p) return;
          p.want = en.isIntersecting;
          if (p.want) bvPdfQueuePage(p, token);
          else {
            if (p.task) { try { p.task.cancel(); } catch {} }
            if (p.cv) { p.cv.remove(); p.cv = null; p.el.classList.remove('bv-pdf-done'); }
          }
        });
      }, { root: stage, rootMargin: BV_PDF_MARGIN });
      c.onScroll = () => { if (c.raf) return; c.raf = requestAnimationFrame(() => { c.raf = 0; bvPdfSync(); }); };
      stage.addEventListener('scroll', c.onScroll, { passive: true });
      bvPdfBuildNav(c, stage, n);
      c.pages.forEach((p) => c.io.observe(p.el));
      bvPdfSync();
      const root = gid('uhub-beta-viewer');
      if (root) bvPositionNavButtons(root);
      bvSetMeta(metaEl, [`${idx + 1}/${total}`, `${n} ${n === 1 ? 'página' : 'páginas'}`, item.size, item.date].filter(Boolean), bvAuthorOf(item));
    }).catch((e) => {
      if (token !== c.token) return;
      msg.textContent = 'Não foi possível abrir este PDF. Use "Abrir original ↗".';
      bvPdfWarn(e, 'pdf-viewer');
    });
  }
  function bvPdfThumb(it, im) {
    im.src = BV_PDF_PH;
    let tries = 0;
    const tick = () => {
      try {
        const st = pdfCache.get(it.id);
        const cv = st && st.done && st.box ? st.box.querySelector('canvas') : null;
        if (cv) { im.src = cv.toDataURL('image/jpeg', 0.7); return; }
        if (!st || st.failed || tries++ > 40) return;
        setTimeout(tick, 500);
      } catch (e) { bvPdfWarn(e, 'pdf-strip-thumb'); }
    };
    tick();
  }
  document.addEventListener('keydown', (ev) => {
    try {
      const c = bvPdfCtl;
      if (!bv.open || !c.stage || !c.stage.isConnected || c.id !== bv.activeId || !c.pages.length || ev.defaultPrevented) return;
      const tag = ev.target && ev.target.tagName;
      if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA' || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const k = ev.key;
      if (k === 'PageDown') bvPdfGoto(c.cur + 1);
      else if (k === 'PageUp') bvPdfGoto(c.cur - 1);
      else if (k === 'Home') bvPdfGoto(1);
      else if (k === 'End') bvPdfGoto(c.pages.length);
      else if (k === 'ArrowDown') c.stage.scrollTop += 90;
      else if (k === 'ArrowUp') c.stage.scrollTop -= 90;
      else return;
      ev.preventDefault();
    } catch (e) { bvPdfWarn(e, 'pdf-keys'); }
  }, true);
  window.addEventListener('resize', () => {
    try {
      const c = bvPdfCtl;
      if (!bv.open || !c.stage || !c.stage.isConnected) return;
      clearTimeout(c.rt);
      c.rt = setTimeout(() => { const r = gid('uhub-beta-viewer'); if (r && !r.hidden) bvApplyZoomToStage(r, true); }, 150);
    } catch (e) { bvPdfWarn(e, 'pdf-resize'); }
  });
  function bvBindImgFallback(img, item) {
    // If it was already preloaded successfully, it will load instantly from cache
    const pre = bvGetPreloadedDimensions(item.fullUrl);
    if (pre) {
      const host = gid('uhub-beta-viewer');
      const w = bvScaledWidth(pre.w, { clientWidth: bv.stgW || (host ? host.clientWidth : window.innerWidth), clientHeight: bv.stgH || 0 }, pre.h);
      img.style.width = `${w}px`;
      img.style.aspectRatio = `${pre.w} / ${pre.h}`;
      img.decoding = 'sync';
    }
    img.src = bvBlobUrls.get(item.fullUrl) || item.fullUrl;
    img.onerror = () => {
      if (item.thumbSrc && img.src !== item.thumbSrc) img.src = item.thumbSrc;
    };
  }

  // Modo Auto: arquivo "Emkt..." (layout de e-mail) = 1:1. Senão, se a imagem passa das bordas/barras (com o mesmo respiro do modo Ajustar: 72px de cada lado e 20px em cima/embaixo), usa Ajustar; se cabe, 100%.
  function bvAutoMode(nw, nh, stageEl) {
    try {
      const it = bv.items.find((x) => x.id === bv.activeId);
      if (it && !it.isPdf && /^emkt/i.test(String(it.file || '').trim())) return '100';
      const sw = stageEl ? stageEl.clientWidth : 0;
      const sh = stageEl ? stageEl.clientHeight : 0;
      if (!nw || !nh || !sw || !sh) return '100';
      return (nw > sw - 144 || nh > sh - 40) ? 'fit' : '100';
    } catch (e) {
      console.warn('[Jira layout] zoom Auto:', e);
      return '100';
    }
  }
  function bvZoomLabel() {
    if (bv.zoom === 'auto') {
      const m = bvAutoMode(bv.natW, bv.natH, { clientWidth: bv.stgW || 0, clientHeight: bv.stgH || 0 });
      return m === 'fit' ? 'Auto · Ajustar' : 'Auto · 100%';
    }
    return bv.zoom === 'fit' ? 'Ajustar' : (bv.zoom === '100' ? '1:1 (100%)' : `${bv.zoom}%`);
  }
  function bvScaledWidth(naturalWidth, stageEl, naturalHeight) {
    const nw = naturalWidth || 600;
    const zMode = bv.zoom === 'auto' ? bvAutoMode(nw, naturalHeight, stageEl) : bv.zoom;
    if (zMode === 'fit') {
      const availW = Math.max(200, (stageEl ? stageEl.clientWidth : window.innerWidth) - 144);
      const availH = (stageEl && stageEl.clientHeight) ? stageEl.clientHeight - 40 : 0;
      let w = availW;
      if (naturalHeight && availH > 100) w = Math.min(availW, Math.floor((availH * nw) / naturalHeight));
      return Math.max(40, w);
    }
    const pct = Number(bv.zoom) || 100;
    return Math.max(120, Math.round((nw * pct) / 100));
  }

  // Clicar fora do conteudo (imagem, video, PDF, cartoes, barras e setas) fecha o visualizador. Arrastar para
  // mover a imagem ou rolar nao fecha.
  function bvBindOutsideClose(el) {
    try {
      const KEEP = 'button, a, input, select, textarea, label, img, video, canvas, iframe, .bv-top, .bv-subbar, .bv-side-nav, .bv-info-pop, .bv-pdf-page, .bv-sbs-pane, .bv-curtain-wrap, .bv-pill, [class*="bv-strip"], [class*="bv-pdf-nav"]';
      let down = null;
      const outside = (ev) => {
        const t = ev.target;
        if (!t || !t.closest || ev.button !== 0) return false;
        if (t.closest(KEEP)) return false;
        if (t.clientWidth && (ev.offsetX > t.clientWidth || ev.offsetY > t.clientHeight)) return false;
        return true;
      };
      el.addEventListener('mousedown', (ev) => {
        down = outside(ev) ? { x: ev.clientX, y: ev.clientY } : null;
      }, true);
      el.addEventListener('click', (ev) => {
        try {
          const d = down;
          down = null;
          if (!d || !outside(ev)) return;
          if (Math.abs(ev.clientX - d.x) + Math.abs(ev.clientY - d.y) >= 6) return;
          closeBetaViewer();
        } catch (e) { bvActLog(e); }
      }, true);
    } catch (e) { bvActLog(e); }
  }
  function ensureBetaViewer() {
    let el = gid('uhub-beta-viewer');
    if (el) return el;
    el = mk('div');
    el.id = 'uhub-beta-viewer';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Leitor vertical 1:1 e comparador');
    try { new MutationObserver(() => { if (el.hidden) el.dataset.bvLive = ''; }).observe(el, { attributes: true, attributeFilter: ['hidden'] }); } catch (e) { bvActLog(e); }
    bvBindOutsideClose(el);
    el.hidden = true;
    document.body.appendChild(el);
    return el;
  }

  function closeBetaViewer() {
    const el = gid('uhub-beta-viewer');
    if (!el || el.hidden) {
      bv.open = false;
      return;
    }
    el.hidden = true;
    el.innerHTML = '';
    el.classList.remove('bv-focus');
    bv.open = false;
    document.documentElement.classList.remove('uhub-beta-open');
    try { bvPdfCleanup(false); } catch {}
    bv.compareIds = [];
    if (bv.prevFocus && typeof bv.prevFocus.focus === 'function') {
      try { bv.prevFocus.focus({ preventScroll: true }); } catch {}
    }
    bv.prevFocus = null;
  }

  function openBetaViewer(imageId, fallbackFile) {
    if (!prefs.betaViewer) return;
    const items = bvCollectImages();
    if (!items.length) {
      showToast('Nenhuma imagem disponível para visualizar', 2500);
      return;
    }
    bv.items = items;
    bv.compareIds = [];
    const target = items.find((x) => x.id === String(imageId))
      || (fallbackFile && items.find((x) => x.file === fallbackFile))
      || items[0];
    bv.prevFocus = document.activeElement;
    bv.open = true;
    document.documentElement.classList.add('uhub-beta-open');
    bvSelectImage(target.id, 'single');
    bvSpotStart();
  }

  function openBetaViewerCompare(selectedIds) {
    if (!prefs.betaViewer) return;
    const items = bvCollectImages();
    const chosen = (selectedIds || []).map((id) => items.find((x) => x.id === String(id))).filter(Boolean);
    if (chosen.length !== 2 || chosen.some((x) => x.isVideo || x.isPdf)) {
      showToast('Selecione exatamente 2 imagens para comparar', 2500);
      return;
    }
    bv.items = items;
    bv.compareIds = [chosen[0].id, chosen[1].id];
    bv.activeId = chosen[0].id;
    bv.natW = 0;
    bv.natH = 0;
    bv.mode = 'compare';
    bv.prevFocus = document.activeElement;
    bv.open = true;
    document.documentElement.classList.add('uhub-beta-open');
    bvRender();
    bvSpotStart();
  }

  function bvSelectImage(imageId, requestedMode) {
    const items = bv.items;
    const idx = Math.max(0, items.findIndex((x) => x.id === String(imageId)));
    const item = items[idx];
    bv.activeId = item.id;
    bv.natW = 0;
    bv.natH = 0;

    const dmPair = bvFindDmPair(item, items);

    if (requestedMode) {
      bv.mode = requestedMode;
      if (requestedMode === 'dm') bv.cmpStyle = 'curtain';
      else if (requestedMode === 'compare') bv.cmpStyle = 'sbs';
    } else if (bv.mode === 'dm' && !dmPair) {
      bv.mode = 'single';
    }
    if ((item.isVideo || item.isPdf) && bv.mode !== 'single') bv.mode = 'single';

    bvRender();
  }

  function bvCompareItems() {
    return bv.compareIds.map((id) => bv.items.find((x) => x.id === id)).filter(Boolean).slice(0, 2);
  }
  // Comparacao (lado a lado, cortina, alternar): as setas trocam o item B e pulam o A. Se o novo B e video ou PDF, volta ao Leitor e mostra o arquivo sozinho. Devolve true quando tratou a seta.
  function bvStepCompareB(dir) {
    try {
      const pool = bvCompareItems();
      if (bv.mode !== 'compare' || pool.length !== 2) return false;
      const items = bv.items;
      const n = items.length;
      const a = pool[0];
      const b = pool[1];
      const i = items.findIndex((x) => x.id === b.id);
      if (n < 2 || i < 0) return false;
      let next = null;
      for (let s = 1; s <= n; s++) {
        const cand = items[(((i + dir * s) % n) + n) % n];
        if (cand.id !== a.id) { next = cand; break; }
      }
      if (!next || next.id === b.id) return true;
      if (next.isVideo || next.isPdf) {
        showToast('Este arquivo não suporta comparação: mostrando sozinho', 2400);
        bvSelectImage(next.id);
        return true;
      }
      bv.compareIds = [a.id, next.id];
      bv.natW = 0;
      bv.natH = 0;
      bvRender();
      return true;
    } catch (e) { bvActLog(e); return false; }
  }

  function bvResolvePair(item) {
    if (bv.mode === 'dm') {
      const pair = bvFindDmPair(item, bv.items);
      if (!pair) return null;
      const light = item.dm.isDm ? pair : item;
      const dark = item.dm.isDm ? item : pair;
      return {
        a: light,
        b: dark,
        labelA: 'Light mode',
        labelB: 'Dark mode',
      };
    }
    if (bv.mode === 'compare') {
      const pool = bvCompareItems();
      if (pool.length < 2) return null;
      return {
        a: pool[0],
        b: pool[1],
        labelA: `A: ${pool[0].file}`,
        labelB: `B: ${pool[1].file}`,
      };
    }
    return null;
  }

  // Remove A ou B da comparacao ativa (em qualquer modo: Light vs Dark ou Comparar) e volta ao Leitor 1:1 com a imagem restante
  function bvRemoveFromComparison(side) {
    const item = bv.items.find((x) => x.id === bv.activeId);
    const pair = item && bvResolvePair(item);
    if (!pair) return;
    const survivor = side === 'a' ? pair.b : pair.a;
    if (bv.mode === 'compare') {
      bv.compareIds = [survivor.id];
    }
    bv.activeId = survivor.id;
    bv.natW = 0;
    bv.natH = 0;
    bv.mode = 'single';
    bvRender();
  }

  function bvToggleStripCheckbox(imageId) {
    const id = String(imageId);
    try {
      const clicked = bv.items.find((x) => x.id === id);
      if (clicked && clicked.isVideo) {
        showToast('O comparador não está disponível para vídeos', 2200);
        bvRender();
        return;
      }
    } catch (e) { try { diag({ where: 'bv-compare-video', error: String(e && (e.stack || e.message) || e).slice(0, 500) }); } catch {} }
    const cur = bvCompareItems().map((x) => x.id);
    const pos = cur.indexOf(id);

    if (pos >= 0) {
      // Unchecking an image
      if (bv.mode === 'compare' && cur.length === 2) {
        bvRemoveFromComparison(pos === 0 ? 'a' : 'b');
        return;
      }
      bv.compareIds = cur.filter((x) => x !== id);
      bvRender();
      return;
    }

    // Checking a new image (max 2 allowed)
    if (cur.length >= 2) {
      showToast('Apenas 2 imagens podem ser comparadas por vez', 2200);
      bvRender();
      return;
    }

    if (cur.length === 0) {
      const activeItem = bv.items.find((x) => x.id === bv.activeId);
      if (bv.mode === 'single' && bv.activeId && bv.activeId !== id && !(activeItem && (activeItem.isVideo || activeItem.isPdf))) {
        // User is viewing image X and checks image Y -> immediately compare X vs Y
        bv.compareIds = [bv.activeId, id];
        bv.mode = 'compare';
        bv.natW = 0;
        bv.natH = 0;
      } else {
        // User checked the currently viewed image -> 1/2 selected
        bv.compareIds = [id];
      }
      bvRender();
      return;
    }

    // cur.length === 1 -> now we have 2 images -> open comparator!
    bv.compareIds = [cur[0], id];
    bv.mode = 'compare';
    bv.cmpStyle = 'sbs';
    bv.natW = 0;
    bv.natH = 0;
    bvRender();
  }

  function bvApplyZoomToStage(el, preserveAnchor = false) {
    const stage = el.querySelector('.bv-stage');
    if (!stage) return;
    bv.stgW = stage.clientWidth;
    bv.stgH = stage.clientHeight;
    if (bv.mode === 'single' && stage.querySelector('.bv-pdf-pages')) {
      try { bvPdfLayout(stage, preserveAnchor); } catch (e) { bvPdfWarn(e, 'pdf-zoom'); }
      const zl = el.querySelector('.bv-zoom-val');
      if (zl) zl.textContent = bvZoomLabel();
      bvPositionNavButtons(el);
      return;
    }
    const prevRatioY = preserveAnchor
      ? (stage.scrollHeight > stage.clientHeight ? (stage.scrollTop + stage.clientHeight / 2) / stage.scrollHeight : 0.5)
      : null;
    const prevRatioX = (preserveAnchor && stage.scrollWidth > stage.clientWidth)
      ? (stage.scrollLeft + stage.clientWidth / 2) / stage.scrollWidth
      : null;

    if (bv.mode === 'single') {
      const img = stage.querySelector('.bv-single-wrap img');
      if (img && img.naturalWidth) {
        img.style.width = `${bvScaledWidth(img.naturalWidth, stage, img.naturalHeight)}px`;
      }

    } else if (bv.cmpStyle === 'curtain') {
      const wrap = stage.querySelector('.bv-curtain-wrap');
      const imgA = wrap && wrap.querySelector('img.bv-img-a');
      if (wrap && imgA && imgA.naturalWidth) {
        wrap.style.width = `${bvScaledWidth(imgA.naturalWidth, stage, imgA.naturalHeight)}px`;
      }
    } else if (bv.cmpStyle === 'sbs') {
      stage.querySelectorAll('.bv-sbs-scroll img').forEach((img) => {
        if (!img.naturalWidth) return;
        const pane = img.closest('.bv-sbs-scroll');
        if (bv.zoom === 'fit') {
          const avail = Math.max(200, (pane ? pane.clientWidth : window.innerWidth / 2) - 32);
          const availH = pane ? pane.clientHeight - 28 : 0;
          const wFit = availH > 100 ? Math.min(avail, Math.floor((availH * img.naturalWidth) / img.naturalHeight)) : avail;
          img.style.width = `${wFit}px`;
        } else {
          img.style.width = `${Math.max(120, Math.round((img.naturalWidth * (Number(bv.zoom) || 100)) / 100))}px`;
        }
      });
    } else if (bv.cmpStyle === 'flip') {
      const stg = stage.querySelector('.bv-flip-stage');
      if (stg) {
        const imgs = [...stg.querySelectorAll('img')];
        const refImg = imgs.find((im) => im.naturalWidth) || imgs[0];
        if (refImg && refImg.naturalWidth) {
          const w = bvScaledWidth(refImg.naturalWidth, stage, refImg.naturalHeight);
          imgs.forEach((im) => { im.style.width = `${w}px`; });
        }
      }
    }

    if (prevRatioY !== null && stage.scrollHeight > stage.clientHeight) {
      stage.scrollTop = Math.max(0, Math.round(prevRatioY * stage.scrollHeight - stage.clientHeight / 2));
    }
    if (bv.mode === 'single' && stage.scrollWidth > stage.clientWidth) {
      stage.scrollLeft = Math.max(0, Math.round((prevRatioX === null ? 0.5 : prevRatioX) * stage.scrollWidth - stage.clientWidth / 2));
    }

    const zLbl = el.querySelector('.bv-zoom-val');
    if (zLbl) zLbl.textContent = bvZoomLabel();
    bvPositionNavButtons(el);
  }
  function bvPositionNavButtons(el) {
    if (!el || el.hidden) return;
    const prevBtn = el.querySelector('.bv-side-prev');
    const nextBtn = el.querySelector('.bv-side-next');
    const stg = el.querySelector('.bv-stage');
    const sr = stg ? stg.getBoundingClientRect() : null;
    if (!prevBtn || !nextBtn) {
      try {
        if (sr) {
          el.style.setProperty('--bv-nav-x', `${Math.round(sr.left + sr.width / 2)}px`);
          el.style.setProperty('--bv-nav-y', `${Math.round(sr.bottom - 54)}px`);
        }
      } catch {}
      return;
    }
    const midY = sr && sr.height > 0 ? Math.round(sr.top + sr.height / 2) : Math.round(window.innerHeight / 2);
    [prevBtn, nextBtn].forEach((b) => {
      const S = (k, v) => b.style.setProperty(k, v, 'important');
      S('position', 'fixed');
      S('top', `${midY}px`);
      S('transform', 'translateY(-50%)');
      S('width', '64px');
      S('height', '140px');
      S('padding', '0');
      S('display', 'flex');
      S('align-items', 'center');
      S('justify-content', 'center');
      S('background', 'none');
      S('border', 'none');
      S('border-radius', '0');
      S('box-shadow', 'none');
      S('z-index', '30');
      const s = b.querySelector('svg');
      if (s) {
        s.setAttribute('width', '40');
        s.setAttribute('height', '40');
        s.style.filter = 'none';
      }
    });
    try {
      if (sr) {
        el.style.setProperty('--bv-nav-x', `${Math.round(sr.left + sr.width / 2)}px`);
        el.style.setProperty('--bv-nav-y', `${Math.round(sr.bottom - 54)}px`);
      }
    } catch {}
    prevBtn.style.setProperty('left', '4px', 'important');
    prevBtn.style.setProperty('right', 'auto', 'important');
    nextBtn.style.setProperty('right', '4px', 'important');
    nextBtn.style.setProperty('left', 'auto', 'important');
  }

  // ---------- Imagens dentro de zips ----------
  const bvZipCache = new Map();
  const bvThumbCache = new Map();
  function isZipAttachmentLi(li, ref) {
    return !!ref && (/\.zip(?:$|[?#])/i.test(ref.file || '') || /\.zip(?:$|[?#])/i.test(ref.href || ''));
  }
  function bvIssueId() {
    let v = '';
    try { if (typeof issueNumericId === 'function') v = issueNumericId(); } catch (e) {}
    return String(v || (q1('meta[name="ajs-issue-id"]') || {}).content || '');
  }
  function bvZip(attId) {
    let z = bvZipCache.get(attId);
    if (z) return z;
    z = { entries: null, failed: false };
    bvZipCache.set(attId, z);
    const iid = bvIssueId();
    fetch(`/rest/api/2/attachment/${encodeURIComponent(attId)}/expand/human`, { credentials: 'include', headers: { Accept: 'application/json' } })
      .then((r) => { if (!r.ok) throw new Error('http'); return r.json(); })
      .then((d) => {
        z.entries = !iid ? [] : (d.entries || [])
          .filter((e) => /^image\/(png|jpe?g|gif|webp|bmp|avif)$/i.test(e.mediaType || '') && !/(^|\/)(__MACOSX|\.[^/.][^/]*)(\/|$)/.test(String(e.path || e.label || '')))
          .map((e) => ({
            index: e.index,
            name: String(e.path || e.label || '').split('/').pop(),
            size: e.size || '',
            url: new URL(`/secure/attachmentzip/unzip/${iid}/${attId}%5B${e.index}%5D/`, location.origin).href,
          }));
        bvZipLoaded(attId);
      })
      .catch(() => { z.failed = true; z.entries = []; });
    return z;
  }
  function bvZipLoaded(attId) {
    const list = gid('attachment_thumbnails');
    if (list) {
      list.querySelectorAll('li.attachment-content').forEach((li) => {
        const r = attachmentRef(li);
        if (r && r.id === attId) syncAttachmentInspectButton(li, r);
      });
    }
    bvRefreshItems();
  }
  // Previa do zip no anexo: ate 4 mini miniaturas das imagens de dentro (+N quando tem mais).
  // Reaproveita o mesmo bloco entre atualizacoes da pagina para nao piscar.
  const zpCache = new Map();
  function syncZipPreview(li, ref, zz) {
    if (!li || !ref) return;
    const thumb = li.querySelector('.attachment-thumb');
    const host = thumb ? thumb.querySelector(':scope > a') : null;
    if (!host) return;
    const old = host.querySelector(':scope > .uhub-zp');
    const entries = zz && Array.isArray(zz.entries) ? zz.entries : [];
    if (!attOn() || !entries.length) {
      if (old) old.remove();
      li.classList.remove('uhub-zp-on');
      return;
    }
    const sig = entries.map((e) => e.index).join(',');
    const key = `${ref.id}:${sig}`;
    if (old && old.getAttribute('data-sig') === sig) { li.classList.add('uhub-zp-on'); return; }
    if (old) old.remove();
    let box = zpCache.get(key);
    if (!box) {
      box = mk('div');
      box.className = `uhub-zp uhub-zp-${Math.min(entries.length, 4)}`;
      box.setAttribute('data-sig', sig);
      const extra = entries.length - 4;
      entries.slice(0, 4).forEach((e, i) => {
        const cell = mk('span');
        cell.className = 'uhub-zp-cell';
        const im = mk('img');
        im.alt = '';
        im.decoding = 'async';
        im.loading = 'lazy';
        im.draggable = false;
        im.src = (typeof bvBlobUrls !== 'undefined' && bvBlobUrls.get(e.url)) || e.url;
        im.onerror = () => { if (im.src !== e.url) im.src = e.url; };
        cell.appendChild(im);
        if (i === 3 && extra > 0) {
          const more = mk('span');
          more.className = 'uhub-zp-more';
          more.textContent = `+${extra}`;
          cell.appendChild(more);
        }
        box.appendChild(cell);
      });
      if (zpCache.size > 60) zpCache.clear();
      zpCache.set(key, box);
    }
    host.appendChild(box);
    li.classList.add('uhub-zp-on');
  }
  function bvPushZipItems(out, li, ref) {
    const z = bvZip(ref.id);
    if (!z.entries || !z.entries.length) return;
    const dateEl = li.querySelector('.attachment-date time');
    const date = dateEl ? cleanText(dateEl.textContent) : '';
    z.entries.forEach((e) => {
      out.push({
        id: `${ref.id}/${e.index}`,
        file: e.name,
        href: e.url,
        fullUrl: e.url,
        thumbSrc: '',
        size: e.size,
        date,
        dm: bvParseDm(e.name),
        zip: ref.id,
        zipFile: ref.file,
      });
    });
  }
  function bvRefreshItems() {
    const el = gid('uhub-beta-viewer');
    if (!el || el.hidden) return;
    const next = bvCollectImages();
    if (next.length === bv.items.length) return;
    bv.items = next;
    if (bv.items.some((x) => x.id === bv.activeId)) bvRender();
  }
  // Atualiza o visualizador aberto quando anexos sao enviados ou excluidos (sem recarregar a pagina)
  function bvLiveSync() {
    const el = gid('uhub-beta-viewer');
    if (!el || el.hidden || !bv.open) return;
    const sync = () => {
      const v = gid('uhub-beta-viewer');
      if (!v || v.hidden || !bv.open) return;
      const next = bvCollectImages();
      const sig = (l) => l.map((x) => x.id).join('|');
      if (sig(next) === sig(bv.items)) return;
      const oldIdx = Math.max(0, bv.items.findIndex((x) => x.id === bv.activeId));
      bv.items = next;
      if (!next.length) { closeBetaViewer(); showToast('Todos os anexos foram removidos', 2500); return; }
      const ids = new Set(next.map((x) => x.id));
      const activeGone = !ids.has(bv.activeId);
      const cmpBroken = bv.compareIds.length > 0 && !bv.compareIds.every((id) => ids.has(id));
      if (cmpBroken) bv.compareIds = [];
      if (activeGone) showToast('O anexo que você estava vendo foi removido', 2500);
      const target = activeGone ? next[Math.min(oldIdx, next.length - 1)].id : bv.activeId;
      bvSelectImage(target, (activeGone || cmpBroken) ? 'single' : undefined);
    };
    sync();
    setTimeout(sync, 600);
  }
  // Reaproveita o mesmo <img> entre renderizacoes: a thumb ja carregada nao pisca
  function bvThumbImg(it, key) {
    const k = key || it.id;
    let im = bvThumbCache.get(k);
    if (im) return im;
    im = mk('img');
    im.alt = it.file;
    im.decoding = 'async';
    if (it.zip) im.loading = 'lazy';
    if (it.isVideo) {
      try {
        const v = mk('video');
        v.muted = true;
        v.preload = 'metadata';
        v.playsInline = true;
        v.addEventListener('loadeddata', () => {
          try {
            const w = 160;
            const h = Math.max(1, Math.round(w * ((v.videoHeight || 9) / (v.videoWidth || 16))));
            const cv = mk('canvas');
            cv.width = w;
            cv.height = h;
            const ctx = cv.getContext('2d');
            if (!ctx) return;
            ctx.drawImage(v, 0, 0, w, h);
            im.src = cv.toDataURL('image/jpeg', 0.7);
            v.removeAttribute('src');
            v.load();
          } catch (e) { diag({ where: 'video-strip-thumb', error: String(e && (e.stack || e.message) || e).slice(0, 500) }); }
        }, { once: true });
        v.addEventListener('error', () => diag({ where: 'video-strip-thumb', error: 'video sem quadro: ' + it.file }), { once: true });
        v.src = it.fullUrl + '#t=0.1';
      } catch (e) { diag({ where: 'video-strip-thumb', error: String(e && (e.stack || e.message) || e).slice(0, 500) }); }
    } else {
      if (it.isPdf) {
        bvPdfThumb(it, im);
      } else {
        im.src = it.thumbSrc || bvBlobUrls.get(it.fullUrl) || it.fullUrl;
        im.onerror = () => { if (it.fullUrl && im.src !== it.fullUrl) im.src = it.fullUrl; };
      }
    }
    bvThumbCache.set(k, im);
    return im;
  }
  function bvZipColor(zipId) {
    const pal = ['#00875a', '#6554c0', '#ff8b00', '#00a3bf', '#c9372c'];
    const zips = [...new Set(bv.items.filter((x) => x.zip).map((x) => x.zip))];
    return pal[Math.max(0, zips.indexOf(zipId)) % pal.length];
  }
  // Zip aberto: vira uma secao recolhivel (cabecalho colorido + imagens de dentro numa caixa so)
  function bvZipSection(zipId, active) {
    try {
      const group = bv.items.filter((x) => x.zip === zipId);
      if (!group.length) return bvZipCard(zipId, active);
      const sec = mk('div');
      sec.className = 'bv-strip-sec';
      sec.style.setProperty('--bv-zc', bvZipColor(zipId));
      sec.setAttribute('role', 'group');
      sec.setAttribute('aria-label', `${group[0].zipFile}, ${group.length} imagens`);
      const head = mk('button');
      head.type = 'button';
      head.className = 'bv-strip-sechead';
      head.setAttribute('aria-expanded', 'true');
      head.title = `${group[0].zipFile} · ${group.length} imagens · clique para recolher`;
      const top = mk('span');
      top.className = 'bv-strip-sechead-top';
      top.innerHTML = '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      const tag = mk('span');
      tag.textContent = 'ZIP';
      top.appendChild(tag);
      const nm = mk('span');
      nm.className = 'bv-strip-sechead-name';
      nm.textContent = group[0].zipFile;
      const cnt = mk('span');
      cnt.className = 'bv-strip-sechead-count';
      cnt.textContent = `${group.length} imagens`;
      head.appendChild(top);
      head.appendChild(nm);
      head.appendChild(cnt);
      const collapse = () => { bv.zipOpen.delete(zipId); bvRender(); };
      head.addEventListener('click', collapse);
      head.addEventListener('keydown', (ev) => {
        if (ev.key !== 'ArrowLeft') return;
        ev.preventDefault();
        ev.stopPropagation();
        collapse();
      });
      sec.appendChild(head);
      return sec;
    } catch (e) {
      diag({ where: 'zip-section', error: String(e && (e.stack || e.message) || e).slice(0, 500) });
      return bvZipCard(zipId, active);
    }
  }
  function bvZipCard(zipId, active) {
    const group = bv.items.filter((x) => x.zip === zipId);
    const open = bv.zipOpen.has(zipId);
    const card = mk('div');
    card.className = `bv-strip-item bv-strip-zip${active && active.zip === zipId ? ' bv-strip-active' : ''}`;
    card.style.setProperty('--bv-zc', bvZipColor(zipId));
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-expanded', String(open));
    card.title = `${group[0].zipFile} · ${group.length} imagens · clique para ${open ? 'recolher' : 'expandir'}`;
    const th = mk('div');
    th.className = 'bv-strip-thumb';
    th.appendChild(bvThumbImg(group[0], `zip:${zipId}`));
    const badge = mk('span');
    badge.className = 'bv-strip-zipbadge';
    badge.textContent = `ZIP · ${group.length}`;
    th.appendChild(badge);
    card.appendChild(th);
    const nm = mk('div');
    nm.className = 'bv-strip-name';
    nm.textContent = group[0].zipFile;
    card.appendChild(nm);
    const toggle = () => {
      if (bv.zipOpen.has(zipId)) bv.zipOpen.delete(zipId); else bv.zipOpen.add(zipId);
      bvRender();
    };
    card.addEventListener('click', toggle);
    card.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      ev.preventDefault();
      ev.stopPropagation();
      toggle();
    });
    return card;
  }

  async function bvGetBlob(url) {
    const hit = bvBlobData.get(url);
    if (hit) return hit;
    const r = await fetch(url, { credentials: 'include' });
    if (!r.ok) throw new Error('http');
    return r.blob();
  }
  async function bvInflate(u8) {
    const ds = new DecompressionStream('deflate');
    const out = new Response(new Blob([u8]).stream().pipeThrough(ds));
    return new Uint8Array(await out.arrayBuffer());
  }
  function bvIcc(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const s4 = (o) => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
    const r = { name: '', space: s4(16).trim(), ver: `${u8[8]}.${u8[9] >> 4}` };
    try {
      const n = Math.min(dv.getUint32(128), 200);
      for (let i = 0; i < n; i++) {
        const o = 132 + i * 12;
        if (s4(o) !== 'desc') continue;
        const off = dv.getUint32(o + 4);
        if (s4(off) === 'mluc') {
          const l = dv.getUint32(off + 20), so = dv.getUint32(off + 24);
          r.name = new TextDecoder('utf-16be').decode(u8.subarray(off + so, off + so + l));
        } else {
          const l = dv.getUint32(off + 8);
          r.name = String.fromCharCode(...u8.subarray(off + 12, off + 11 + l));
        }
        break;
      }
    } catch (e) {}
    return r;
  }
  // Textos e datas gravados dentro do arquivo: EXIF (câmeras e Adobe), XMP (Adobe) e blocos de texto do PNG
  function bvExif(u8, o0, len) {
    const r = {};
    try {
      const dv = new DataView(u8.buffer, u8.byteOffset + o0, len);
      const le = String.fromCharCode(u8[o0], u8[o0 + 1]) === 'II';
      const g16 = (o) => dv.getUint16(o, le), g32 = (o) => dv.getUint32(o, le);
      const str = (o, n) => {
        let t = '';
        for (let i = 0; i < n && o + i < len; i += 1) { const c = dv.getUint8(o + i); if (!c) break; t += String.fromCharCode(c); }
        return t.trim();
      };
      const ifd = (off, depth) => {
        const n = g16(off);
        for (let i = 0; i < n && i < 200; i += 1) {
          const e = off + 2 + i * 12;
          const tag = g16(e), type = g16(e + 2), cnt = g32(e + 4);
          const vo = (type === 2 && cnt > 4) ? g32(e + 8) : e + 8;
          if (tag === 0x0131 && type === 2) r.software = str(vo, cnt);
          else if (tag === 0x0132 && type === 2) r.modified = str(vo, cnt);
          else if (tag === 0x9003 && type === 2) r.created = str(vo, cnt);
          else if (tag === 0x9004 && type === 2) r.digitized = str(vo, cnt);
          else if (tag === 0x0112 && type === 3) r.orient = g16(e + 8);
          else if (tag === 0xA001 && type === 3) r.cs = g16(e + 8);
          else if (tag === 0x8769 && depth < 1) ifd(g32(e + 8), depth + 1);
        }
      };
      ifd(g32(4), 0);
    } catch {}
    return r;
  }
  const bvExifDate = (s) => {
    const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}:\d{2}:\d{2})/.exec(String(s || ''));
    return m && m[1] !== '0000' ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : '';
  };
  const bvIsoDate = (s) => { if (!s) return ''; const d = new Date(s); return Number.isNaN(d.getTime()) ? String(s) : d.toLocaleString('pt-BR'); };
  function bvXmp(txt) {
    const pick = (tag) => {
      const a = new RegExp(`${tag}="([^"]*)"`, 'i').exec(txt);
      if (a) return a[1];
      const b = new RegExp(`<${tag}[^>]*>\\s*(?:<rdf:(?:Alt|Seq|Bag)>\\s*<rdf:li[^>]*>)?([^<]*)`, 'i').exec(txt);
      return b ? b[1].trim() : '';
    };
    return { tool: pick('xmp:CreatorTool'), created: pick('xmp:CreateDate'), modified: pick('xmp:ModifyDate'), icc: pick('photoshop:ICCProfile') };
  }
  async function bvReadMeta(item) {
    const blob = await bvGetBlob(item.fullUrl);
    const u8 = new Uint8Array(await blob.arrayBuffer());
    const dv = new DataView(u8.buffer);
    const s = (a, b) => String.fromCharCode(...u8.subarray(a, b));
    const u8d = new TextDecoder('utf-8');
    const m = { fmt: (blob.type || '').replace('image/', '').toUpperCase(), dpi: 0, depth: 0, mode: '', ch: 0, comp: '', alpha: '', il: '', sub: '', icc: null, srgb: false, sw: '', created: '', modified: '', orient: 1, frames: 0, ms: 0, loops: -1 };
    const useExif = (o, len) => {
      const x = bvExif(u8, o, len);
      m.sw = m.sw || x.software || '';
      m.created = m.created || bvExifDate(x.created || x.digitized);
      m.modified = m.modified || bvExifDate(x.modified);
      if (x.orient) m.orient = x.orient;
      if (x.cs === 1) m.exifSrgb = true;
    };
    const useXmp = (txt) => {
      const x = bvXmp(txt);
      m.sw = m.sw || x.tool;
      m.created = m.created || bvIsoDate(x.created);
      m.modified = m.modified || bvIsoDate(x.modified);
      m.xmpIcc = m.xmpIcc || x.icc;
    };
    try {
      if (s(1, 4) === 'PNG') {
        m.fmt = 'PNG';
        m.comp = 'Deflate (sem perda)';
        const CT = { 0: ['Tons de cinza', 1], 2: ['RGB', 3], 3: ['Indexado', 1], 4: ['Tons de cinza', 2], 6: ['RGB', 4] };
        let ct = -1, plte = 0, trns = false, ptime = '';
        for (let p = 8; p + 8 <= u8.length;) {
          const len = dv.getUint32(p), t = s(p + 4, p + 8), d = p + 8;
          if (t === 'IHDR') {
            m.depth = u8[d + 8];
            ct = u8[d + 9];
            if (CT[ct]) { m.mode = CT[ct][0]; m.ch = CT[ct][1]; }
            if (u8[d + 12] === 1) m.il = 'Entrelaçado (Adam7)';
          } else if (t === 'PLTE') plte = len / 3;
          else if (t === 'tRNS') trns = true;
          else if (t === 'pHYs' && u8[d + 8] === 1) m.dpi = Math.round(dv.getUint32(d) * 0.0254);
          else if (t === 'sRGB') m.srgb = true;
          else if (t === 'iCCP') {
            let z = d;
            while (u8[z]) z++;
            m.icc = bvIcc(await bvInflate(u8.subarray(z + 2, d + len)));
          } else if (t === 'tIME' && len >= 7) {
            const p2 = (n) => String(n).padStart(2, '0');
            ptime = `${p2(u8[d + 3])}/${p2(u8[d + 2])}/${dv.getUint16(d)} ${p2(u8[d + 4])}:${p2(u8[d + 5])}:${p2(u8[d + 6])}`;
          } else if (t === 'tEXt') {
            const z = u8.indexOf(0, d);
            if (z > d && z < d + len) {
              const key = s(d, z), val = s(z + 1, d + len);
              if (key === 'Software') m.sw = m.sw || val;
              else if (key === 'Creation Time') m.created = m.created || val;
            }
          } else if (t === 'iTXt') {
            const z = u8.indexOf(0, d);
            if (z > d && z < d + len && s(d, z) === 'XML:com.adobe.xmp') {
              let q = z + 3;
              while (q < d + len && u8[q]) q++;
              q++;
              while (q < d + len && u8[q]) q++;
              q++;
              let body = u8.subarray(q, d + len);
              if (u8[z + 1]) body = await bvInflate(body);
              useXmp(u8d.decode(body));
            }
          } else if (t === 'eXIf') useExif(d, len);
          else if (t === 'acTL') { m.frames = dv.getUint32(d); m.loops = dv.getUint32(d + 4); }
          else if (t === 'fcTL') m.ms += (dv.getUint16(d + 20) / (dv.getUint16(d + 22) || 100)) * 1000;
          else if (t === 'IEND') break;
          p += 12 + len;
        }
        if (ct === 3 && plte) m.mode = `Indexado (paleta de ${plte} cores)`;
        m.alpha = (ct === 4 || ct === 6) ? 'Sim (canal alfa)' : (trns ? (ct === 3 ? 'Sim (paleta com transparência)' : 'Sim (cor transparente)') : 'Não');
        if (ptime && !m.modified) m.modified = ptime;
      } else if (u8[0] === 0xFF && u8[1] === 0xD8) {
        m.fmt = 'JPEG';
        const parts = [];
        let adobe = -1, sof = 0, samp = [];
        for (let p = 2; p + 4 <= u8.length && u8[p] === 0xFF;) {
          const k = u8[p + 1], len = dv.getUint16(p + 2);
          if (k === 0xDA) break;
          if (k === 0xE0 && s(p + 4, p + 8) === 'JFIF') { const u = u8[p + 11], x = dv.getUint16(p + 12); m.dpi = u === 1 ? x : (u === 2 ? Math.round(x * 2.54) : 0); }
          else if (k === 0xE1 && s(p + 4, p + 8) === 'Exif') useExif(p + 10, len - 8);
          else if (k === 0xE1 && s(p + 4, p + 32) === 'http://ns.adobe.com/xap/1.0/') useXmp(u8d.decode(u8.subarray(p + 33, p + 2 + len)));
          else if (k === 0xE2 && s(p + 4, p + 15) === 'ICC_PROFILE') parts[u8[p + 16]] = u8.subarray(p + 18, p + 2 + len);
          else if (k === 0xEE && s(p + 4, p + 9) === 'Adobe') adobe = u8[p + 15];
          else if ((k >= 0xC0 && k <= 0xC3) || (k >= 0xC9 && k <= 0xCB)) {
            sof = k;
            m.depth = u8[p + 4];
            m.ch = u8[p + 9];
            samp = [];
            for (let c = 0; c < m.ch; c++) samp.push(u8[p + 11 + c * 3]);
          }
          p += 2 + len;
        }
        const prog = sof === 0xC2 || sof === 0xCA;
        m.comp = sof === 0xC3 ? 'JPEG sem perda' : `JPEG ${prog ? 'progressivo' : (sof >= 0xC9 ? 'aritmético' : 'baseline')} (DCT, com perdas)`;
        m.mode = m.ch === 1 ? 'Tons de cinza' : (m.ch === 4 ? (adobe === 2 ? 'CMYK (YCCK)' : 'CMYK') : (m.ch === 3 ? 'RGB' : ''));
        m.alpha = 'Não';
        if (m.ch === 3 && samp.length === 3 && samp[1] === 0x11 && samp[2] === 0x11) {
          m.sub = ({ 0x11: '4:4:4', 0x21: '4:2:2', 0x22: '4:2:0', 0x12: '4:4:0', 0x41: '4:1:1' })[samp[0]] || '';
        }
        const chunks = parts.filter(Boolean);
        if (chunks.length) {
          const all = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
          let o = 0;
          chunks.forEach((c) => { all.set(c, o); o += c.length; });
          m.icc = bvIcc(all);
        }
      } else if (s(0, 3) === 'GIF') {
        m.fmt = s(0, 6);
        m.comp = 'LZW (sem perda)';
        m.ch = 1;
        const gct = (u8[10] & 0x80) !== 0;
        m.mode = gct ? `Indexado (paleta de ${2 ** ((u8[10] & 7) + 1)} cores)` : 'Indexado (paleta por quadro)';
        m.depth = (u8[10] & 7) + 1;
        let trans = false;
        const skip = (q) => { while (q < u8.length && u8[q]) q += u8[q] + 1; return q + 1; };
        let p = 13 + (gct ? 3 * (2 ** ((u8[10] & 7) + 1)) : 0);
        while (p < u8.length) {
          const b = u8[p];
          if (b === 0x21) {
            if (u8[p + 1] === 0xF9) { if (u8[p + 3] & 1) trans = true; const d = dv.getUint16(p + 4, true); m.ms += (d <= 1 ? 10 : d) * 10; }
            else if (u8[p + 1] === 0xFF && s(p + 3, p + 14) === 'NETSCAPE2.0') m.loops = dv.getUint16(p + 16, true);
            p = skip(p + 2);
          } else if (b === 0x2C) {
            m.frames++;
            const f = u8[p + 9];
            p = skip(p + 11 + ((f & 0x80) ? 3 * (2 ** ((f & 7) + 1)) : 0));
          } else break;
        }
        m.alpha = trans ? 'Sim (cor transparente da paleta)' : 'Não';
      } else if (s(0, 4) === 'RIFF' && s(8, 12) === 'WEBP') {
        m.fmt = 'WebP';
        m.depth = 8;
        let alpha = false;
        for (let p = 12; p + 8 <= u8.length;) {
          const t = s(p, p + 4), sz = dv.getUint32(p + 4, true), d = p + 8;
          if (t === 'VP8 ') m.comp = 'VP8 (com perdas)';
          else if (t === 'VP8L') { m.comp = 'VP8L (sem perda)'; if ((dv.getUint32(d + 1, true) >>> 28) & 1) alpha = true; }
          else if (t === 'VP8X') { if (u8[d] & 0x10) alpha = true; }
          else if (t === 'ALPH') alpha = true;
          else if (t === 'ICCP') m.icc = bvIcc(u8.subarray(d, d + sz));
          else if (t === 'EXIF') { const x6 = s(d, d + 4) === 'Exif' ? 6 : 0; useExif(d + x6, sz - x6); }
          else if (t === 'XMP ') useXmp(u8d.decode(u8.subarray(d, d + sz)));
          else if (t === 'ANIM') m.loops = dv.getUint16(d + 4, true);
          else if (t === 'ANMF') { m.frames += 1; m.ms += u8[d + 12] | (u8[d + 13] << 8) | (u8[d + 14] << 16); }
          p += 8 + sz + (sz & 1);
        }
        m.comp = m.comp || (m.frames ? 'VP8/VP8L (animado)' : '');
        m.mode = 'RGB';
        m.ch = alpha ? 4 : 3;
        m.alpha = alpha ? 'Sim (canal alfa)' : 'Não';
      } else if (/\.svg$/i.test(item.file || '') || /svg/i.test(blob.type || '')) {
        m.fmt = 'SVG';
        const txt = u8d.decode(u8.subarray(0, Math.min(u8.length, 4000000)));
        const g = /Generator:\s*([^<]*?)(?:\s*-->|\s*<)/.exec(txt);
        const ink = /inkscape:version="([^"]*)"/.exec(txt);
        if (g) m.sw = g[1].split(',')[0].trim();
        else if (ink) m.sw = `Inkscape ${ink[1]}`;
        m.svg = { text: /<text[\s>]/i.test(txt), img: /<image[\s>]/i.test(txt) };
      }
    } catch (e) {}
    return m;
  }
  // Linhas da ficha da imagem: só o que existe e faz sentido para cada formato (dimensões, tamanho e autor já aparecem no topo)
  const BV_EXIF_ORI = { 2: 'espelhada na horizontal', 3: 'girada 180°', 4: 'espelhada na vertical', 5: 'transposta', 6: 'girada 90° no sentido horário', 7: 'transversa', 8: 'girada 90° no sentido anti-horário' };
  function bvImgRows(m) {
    const rows = [];
    if (!m) return rows;
    const add = (k, v) => { if (v) rows.push([k, String(v)]); };
    add('Formato', m.fmt === 'SVG' ? 'SVG (vetorial)' : m.fmt);
    if (m.fmt === 'SVG') {
      add('Texto como fonte (não convertido em curvas)', m.svg ? (m.svg.text ? 'Sim' : 'Não') : '');
      add('Imagens raster embutidas', m.svg ? (m.svg.img ? 'Sim' : 'Não') : '');
    } else {
      add('Compressão', m.comp);
      add('Modelo de cor', m.mode ? `${m.mode}${m.ch ? ` · ${m.ch} ${m.ch === 1 ? 'canal' : 'canais'}` : ''}` : '');
      const idx = /^Indexado/.test(m.mode);
      add('Profundidade', m.depth ? `${m.depth} ${m.depth === 1 ? 'bit' : 'bits'} por ${idx ? 'índice' : 'canal'}${m.ch && !idx ? ` (${m.depth * m.ch} bits por pixel)` : ''}` : '');
      add('Transparência', m.alpha);
      if (!/^GIF/.test(m.fmt)) {
        add('Perfil de cor (ICC)', m.icc ? `${m.icc.name || 'Sem nome'} (${BV_ICC_SP[m.icc.space] || m.icc.space}, ICC v${m.icc.ver})` : (m.srgb ? 'sRGB (marcador PNG)' : (m.exifSrgb ? 'sRGB (marcador EXIF)' : (m.xmpIcc ? `${m.xmpIcc} (indicado no XMP)` : 'Nenhum embutido'))));
      }
      add('Subamostragem de croma', m.sub);
      add('Entrelaçamento', m.il);
      add('Resolução', m.dpi ? `${m.dpi} ppi` : '');
      if (m.frames > 1) add('Animação', `${m.frames} quadros${m.ms ? ` · ${(m.ms / 1000).toFixed(2).replace('.', ',')} s` : ''}${m.loops === 0 ? ' · repete sem parar' : (m.loops > 0 ? ` · repete ${m.loops}×` : '')}`);
      add('Orientação gravada (EXIF)', BV_EXIF_ORI[m.orient] ? `${BV_EXIF_ORI[m.orient]} (valor ${m.orient})` : '');
    }
    add('Criado com', m.sw);
    return rows;
  }
  // Conta as cores diferentes da imagem (ignora pixels totalmente transparentes; para em 1 milhão)
  async function bvCountColors(item) {
    try {
      const blob = await bvGetBlob(item.fullUrl);
      const bmp = await createImageBitmap(blob);
      const w = bmp.width, h = bmp.height;
      if (!w || !h) return '';
      const cv = mk('canvas');
      const band = Math.max(1, Math.min(h, Math.floor(1000000 / w)));
      cv.width = w;
      cv.height = band;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      if (!ctx) return '';
      const seen = new Set();
      const LIMIT = 1000000;
      for (let y = 0; y < h && seen.size <= LIMIT; y += band) {
        const hh = Math.min(band, h - y);
        ctx.clearRect(0, 0, w, band);
        ctx.drawImage(bmp, 0, y, w, hh, 0, 0, w, hh);
        const d = ctx.getImageData(0, 0, w, hh).data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] === 0) continue;
          seen.add(((d[i] << 24) | (d[i + 1] << 16) | (d[i + 2] << 8) | d[i + 3]) >>> 0);
          if (seen.size > LIMIT) break;
        }
        await sleep(0);
      }
      if (bmp.close) bmp.close();
      return seen.size > LIMIT ? 'mais de 1.000.000' : seen.size.toLocaleString('pt-BR');
    } catch (e) {
      diag({ where: 'count-colors', error: String(e && (e.stack || e.message) || e).slice(0, 500) });
      return '';
    }
  }
  async function bvToggleInfo(el, item, btn) {
    const old = el.querySelector('.bv-info-pop');
    if (old) { old.remove(); btn.setAttribute('aria-expanded', 'false'); return; }
    const pop = mk('div');
    pop.className = 'bv-info-pop';
    pop.textContent = 'Lendo metadados…';
    const r = btn.getBoundingClientRect();
    pop.style.left = `${Math.round(r.left)}px`;
    pop.style.top = `${Math.round(r.bottom + 6)}px`;
    el.appendChild(pop);
    btn.setAttribute('aria-expanded', 'true');
    const off = (ev) => {
      if (pop.contains(ev.target) || btn.contains(ev.target)) return;
      pop.remove();
      btn.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', off, true);
    };
    document.addEventListener('pointerdown', off, true);
    if (item.isPdf) { bvPdfInfo(pop, item); return; }
    if (item.isVideo) {
      try {
        const fmtDur = (d) => (d >= 60 ? `${Math.floor(d / 60)}:${String(Math.floor(d % 60)).padStart(2, '0')}` : `${d.toFixed(1).replace('.', ',')} s`);
        const cached = bvVideoCache.get(item.id);
        let probe = (cached && cached.readyState >= 1) ? cached : null;
        if (!probe) {
          probe = mk('video');
          probe.muted = true;
          probe.preload = 'metadata';
          await new Promise((resolve) => {
            const t = setTimeout(resolve, 10000);
            const fin = () => { clearTimeout(t); resolve(); };
            probe.addEventListener('loadedmetadata', fin, { once: true });
            probe.addEventListener('error', fin, { once: true });
            probe.src = item.fullUrl;
          });
        }
        const vw = probe.videoWidth || 0;
        const vh = probe.videoHeight || 0;
        const vd = Number.isFinite(probe.duration) ? probe.duration : 0;
        if (probe !== cached) { try { probe.removeAttribute('src'); probe.load(); } catch {} }
        if (!pop.isConnected) return;

        let bytes = 0;
        const sm = /([\d.,]+)\s*(bytes?|kB|KB|MB|GB)/i.exec(item.size || '');
        if (sm) {
          const n = parseFloat(sm[1].replace(',', '.'));
          const u = sm[2].toLowerCase();
          bytes = Math.round(n * (u === 'gb' ? 1073741824 : u === 'mb' ? 1048576 : u === 'kb' ? 1024 : 1));
        }
        const info = { brand: '', vcodec: '', vprof: '', fps: 0, frames: 0, color: '', acodec: '', ach: 0, ahz: 0, hasAudio: false, parsed: false };
        const ext = ((item.file || '').split('.').pop() || '').toLowerCase();
        if (/^(mp4|m4v|mov)$/.test(ext) && bytes <= 200 * 1048576) {
          try {
            const blob = await bvGetBlob(item.fullUrl);
            if (!pop.isConnected) return;
            bytes = blob.size || bytes;
            const cc = (dv, o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
            const boxes = (dv, start, end) => {
              const out = [];
              let p = start;
              while (p + 8 <= end && out.length < 200) {
                let size = dv.getUint32(p);
                const type = cc(dv, p + 4);
                let hdr = 8;
                if (size === 1 && p + 16 <= end) { size = dv.getUint32(p + 8) * 4294967296 + dv.getUint32(p + 12); hdr = 16; }
                else if (size === 0) size = end - p;
                if (size < hdr || p + size > end) break;
                out.push({ type, start: p + hdr, end: p + size });
                p += size;
              }
              return out;
            };
            let pos = 0, guard = 0, moov = null;
            while (pos + 16 <= blob.size && guard++ < 64) {
              const h = new DataView(await blob.slice(pos, pos + 16).arrayBuffer());
              let size = h.getUint32(0);
              const type = cc(h, 4);
              let hdr = 8;
              if (size === 1) { size = h.getUint32(8) * 4294967296 + h.getUint32(12); hdr = 16; }
              else if (size === 0) size = blob.size - pos;
              if (size < hdr) break;
              if (type === 'ftyp') info.brand = cc(h, 8);
              if (type === 'moov') { moov = new DataView(await blob.slice(pos + hdr, pos + size).arrayBuffer()); break; }
              pos += size;
            }
            if (moov) {
              info.parsed = true;
              boxes(moov, 0, moov.byteLength).filter((b) => b.type === 'trak').forEach((trak) => {
                const mdia = boxes(moov, trak.start, trak.end).find((b) => b.type === 'mdia');
                if (!mdia) return;
                const kids = boxes(moov, mdia.start, mdia.end);
                const hdlr = kids.find((b) => b.type === 'hdlr');
                const mdhd = kids.find((b) => b.type === 'mdhd');
                const minf = kids.find((b) => b.type === 'minf');
                if (!hdlr || !minf) return;
                const kind = cc(moov, hdlr.start + 8);
                let ts = 0, dur = 0;
                if (mdhd) {
                  if (moov.getUint8(mdhd.start) === 1) { ts = moov.getUint32(mdhd.start + 20); dur = moov.getUint32(mdhd.start + 24) * 4294967296 + moov.getUint32(mdhd.start + 28); }
                  else { ts = moov.getUint32(mdhd.start + 12); dur = moov.getUint32(mdhd.start + 16); }
                }
                const stbl = boxes(moov, minf.start, minf.end).find((b) => b.type === 'stbl');
                if (!stbl) return;
                const st = boxes(moov, stbl.start, stbl.end);
                const stsd = st.find((b) => b.type === 'stsd');
                const stts = st.find((b) => b.type === 'stts');
                const entry = stsd ? boxes(moov, stsd.start + 8, stsd.end)[0] : null;
                if (kind === 'vide' && entry) {
                  info.vcodec = entry.type;
                  boxes(moov, entry.start + 78, entry.end).forEach((c) => {
                    if (c.type === 'avcC') {
                      const P = { 66: 'Baseline', 77: 'Main', 88: 'Extended', 100: 'High', 110: 'High 10', 122: 'High 4:2:2', 244: 'High 4:4:4' };
                      const pr = moov.getUint8(c.start + 1);
                      const lv = moov.getUint8(c.start + 3);
                      info.vprof = (P[pr] || ('perfil ' + pr)) + ' · nível ' + (lv / 10).toFixed(1);
                    } else if (c.type === 'hvcC') {
                      const pr = moov.getUint8(c.start + 1) & 31;
                      info.vprof = ({ 1: 'Main', 2: 'Main 10' })[pr] || ('perfil ' + pr);
                    } else if (c.type === 'colr') {
                      const ct = cc(moov, c.start);
                      if (ct === 'nclx' || ct === 'nclc') {
                        const PRI = { 1: 'BT.709', 5: 'BT.601', 6: 'BT.601', 9: 'BT.2020', 11: 'DCI-P3', 12: 'Display P3' };
                        const TRC = { 1: 'BT.709', 6: 'BT.601', 13: 'sRGB', 16: 'PQ (HDR10)', 18: 'HLG (HDR)' };
                        const MAT = { 1: 'BT.709', 5: 'BT.601', 6: 'BT.601', 9: 'BT.2020' };
                        const pri = moov.getUint16(c.start + 4), trc = moov.getUint16(c.start + 6), mat = moov.getUint16(c.start + 8);
                        info.color = 'primárias ' + (PRI[pri] || pri) + ' · curva ' + (TRC[trc] || trc) + ' · matriz ' + (MAT[mat] || mat);
                      }
                    }
                  });
                  if (stts && ts && dur) {
                    const n = moov.getUint32(stts.start + 4);
                    let total = 0;
                    for (let i = 0; i < n && i < 200000; i++) total += moov.getUint32(stts.start + 8 + i * 8);
                    info.frames = total;
                    info.fps = total / (dur / ts);
                  }
                } else if (kind === 'soun') {
                  info.hasAudio = true;
                  if (entry) {
                    info.acodec = entry.type;
                    info.ach = moov.getUint16(entry.start + 16);
                    info.ahz = moov.getUint32(entry.start + 24) >>> 16;
                  }
                }
              });
            }
          } catch (e) { try { diag({ where: 'video-info-parse', error: String(e && (e.stack || e.message) || e).slice(0, 500) }); } catch {} }
        }
        if (!pop.isConnected) return;

        const VC = { avc1: 'H.264 (AVC)', avc3: 'H.264 (AVC)', hvc1: 'H.265 (HEVC)', hev1: 'H.265 (HEVC)', av01: 'AV1', vp09: 'VP9', apcn: 'ProRes 422', apch: 'ProRes 422 HQ', apcs: 'ProRes 422 LT', apco: 'ProRes 422 Proxy', ap4h: 'ProRes 4444', jpeg: 'Motion JPEG' };
        const AC = { mp4a: 'AAC', 'ac-3': 'Dolby Digital', 'ec-3': 'Dolby Digital Plus', Opus: 'Opus', alac: 'ALAC', lpcm: 'PCM', sowt: 'PCM', twos: 'PCM' };
        const EXT = { mp4: 'MP4', m4v: 'M4V', mov: 'QuickTime (MOV)', webm: 'WebM', ogv: 'Ogg' };
        const gcd = (a, b) => (b ? gcd(b, a % b) : a);
        let ratio = '';
        if (vw && vh) {
          const g = gcd(vw, vh);
          const rw = vw / g, rh = vh / g;
          ratio = (rw <= 32 && rh <= 32) ? `${rw}:${rh}` : `${(vw / vh).toFixed(2).replace('.', ',')}:1`;
        }
        let rate = '';
        if (bytes && vd) {
          const mbps = (bytes * 8) / vd / 1e6;
          rate = mbps < 1 ? `${Math.round(mbps * 1000)} kb/s` : `${mbps.toFixed(2).replace('.', ',')} Mb/s`;
        }
        const container = info.brand ? (info.brand === 'qt  ' ? 'QuickTime (MOV)' : `MP4 (${info.brand.trim()})`) : (EXT[ext] || ext.toUpperCase());
        const vcName = info.vcodec ? ((VC[info.vcodec] || info.vcodec) + (info.vprof ? ` · ${info.vprof}` : '')) : '';
        const audioText = info.parsed
          ? (info.hasAudio
            ? [AC[info.acodec] || info.acodec, info.ach ? (info.ach === 1 ? 'mono' : info.ach === 2 ? 'estéreo' : `${info.ach} canais`) : '', info.ahz ? `${String(info.ahz / 1000).replace('.', ',')} kHz` : ''].filter(Boolean).join(' · ')
            : 'Sem faixa de áudio')
          : '';
        const vrows = [
          ['Contêiner', container],
          ['Proporção', ratio],
          ['Orientação', vw && vh ? (vw === vh ? 'Quadrado' : (vw > vh ? 'Horizontal' : 'Vertical')) : ''],
          ['Duração', vd ? fmtDur(vd) : ''],
          ['Taxa de bits (média)', rate],
          ['Codec de vídeo', vcName],
          ['Quadros por segundo (média)', info.fps ? `${String(Number(info.fps.toFixed(2))).replace('.', ',')} fps` : ''],
          ['Total de quadros', info.frames ? String(info.frames) : ''],
          ['Espaço de cor', info.color],
          ['Áudio', audioText],
        ];
        const dlv = mk('dl');
        vrows.forEach(([k, v]) => {
          if (!v) return;
          const dt = mk('dt');
          dt.textContent = k;
          const dd = mk('dd');
          dd.textContent = v;
          dlv.append(dt, dd);
        });
        pop.textContent = '';
        pop.appendChild(dlv);
      } catch (e) {
        try { diag({ where: 'video-info', error: String(e && (e.stack || e.message) || e).slice(0, 500) }); } catch {}
        if (pop.isConnected) pop.textContent = 'Não foi possível ler os metadados do vídeo.';
      }
      return;
    }
    const m = await bvReadMeta(item).catch((e) => { try { diag({ where: 'img-meta', error: String(e && (e.stack || e.message) || e).slice(0, 500) }); } catch {} return null; });
    if (!pop.isConnected) return;
    if (!m) { pop.textContent = 'Não foi possível ler os metadados desta imagem.'; return; }
    const dl = mk('dl');
    const put = (k, v) => {
      const dt = mk('dt');
      dt.textContent = k;
      const dd = mk('dd');
      dd.textContent = v;
      dl.append(dt, dd);
      return [dt, dd];
    };
    bvImgRows(m).forEach(([k, v]) => put(k, v));
    pop.textContent = '';
    pop.appendChild(dl);
    if (m.fmt !== 'SVG') {
      const [dtc, ddc] = put('Cores distintas', 'calculando…');
      bvCountColors(item).then((cc) => {
        if (cc) ddc.textContent = cc; else { dtc.remove(); ddc.remove(); }
      }).catch(() => { dtc.remove(); ddc.remove(); });
    }
  }

  function bvToggleFitZoom(el) {
    const curMode = bv.zoom === 'auto' ? bvAutoMode(bv.natW, bv.natH, { clientWidth: bv.stgW || 0, clientHeight: bv.stgH || 0 }) : bv.zoom;
    bv.zoom = curMode === '100' ? 'fit' : '100';
    bvApplyZoomToStage(el, true);
  }

  function bvMakeRemovablePill(label, isB, onRemove) {
    const pill = mk('span');
    pill.className = `bv-pill${isB ? ' bv-pill-b' : ''}`;
    const txt = mk('span');
    txt.textContent = label;
    txt.title = label;
    const rm = mk('button');
    rm.type = 'button';
    rm.className = 'bv-pill-rm';
    rm.title = `Remover ${label} da comparação`;
    rm.setAttribute('aria-label', `Remover ${label} da comparação`);
    rm.innerHTML = '<svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    rm.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    rm.addEventListener('dblclick', (ev) => ev.stopPropagation());
    rm.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      onRemove();
    });
    pill.appendChild(txt);
    pill.appendChild(rm);
    return pill;
  }

  const bvImageCache = new Map();
  const bvBlobUrls = new Map();
  const bvBlobData = new Map();
  function bvBlobFetch(url, img, prio) {
    const fallback = () => { if (!img.src) img.src = url; if (img.decode) img.decode().catch(() => {}); };
    fetch(url, { credentials: 'include', priority: prio || 'low' })
      .then((r) => { if (!r.ok) throw new Error('http'); return r.blob(); })
      .then((b) => {
        if (!bvImageCache.has(url)) return null;
        const u = URL.createObjectURL(b);
        bvBlobUrls.set(url, u);
        bvBlobData.set(url, b);
        img.decoding = 'async';
        img.src = u;
        return img.decode ? img.decode() : null;
      })
      .catch(fallback);
  }
  function bvPreload(url, prio) {
    if (!url) return;
    if (bvImageCache.has(url)) { const hit = bvImageCache.get(url); bvImageCache.delete(url); bvImageCache.set(url, hit); return; }
    const img = new Image();
    img.decoding = 'async';
    bvImageCache.set(url, img);
    bvBlobFetch(url, img, prio);
    if (bvImageCache.size > 40) {
      const old = bvImageCache.keys().next().value;
      bvImageCache.delete(old);
      const ou = bvBlobUrls.get(old);
      if (ou) { try { URL.revokeObjectURL(ou); } catch (e) {} }
      bvBlobUrls.delete(old);
      bvBlobData.delete(old);
    }
  }
  function bvGetPreloadedDimensions(url) {
    const img = bvImageCache.get(url);
    if (img && img.complete && img.naturalWidth) return { w: img.naturalWidth, h: img.naturalHeight };
    return null;
  }
  function bvPreloadNeighbors(items, idx) {
    for (let d = 1; d <= 6; d++) {
      const p = d === 1 ? 'high' : 'low';
      const next = items[(idx + d) % items.length];
      const prev = items[(idx - d + items.length * 7) % items.length];
      if (next) bvPreload(next.fullUrl, p);
      if (prev) bvPreload(prev.fullUrl, p);
    }
  }

  function bvRender() {
    const el = ensureBetaViewer();
    const items = bv.items;
    const idx = Math.max(0, items.findIndex((x) => x.id === bv.activeId));
    const item = items[idx];
    const bvNoPdf = items.filter((x) => !x.isPdf);
    if (!item.isPdf) {
      bvPreload(item.fullUrl, 'high');
      bvPreloadNeighbors(bvNoPdf, bvNoPdf.findIndex((x) => x.id === item.id));
    }

    const dmPair = bvFindDmPair(item, items);
    if (dmPair) bvPreload(dmPair.fullUrl);

    const cmpPool = bvCompareItems();
    if (cmpPool.length === 2) {
      bvPreload(cmpPool[0].fullUrl);
      bvPreload(cmpPool[1].fullUrl);
    }

    const hasCompare = cmpPool.length === 2;
    if (bv.mode === 'compare' && !hasCompare) bv.mode = 'single';
    const isComparing = bv.mode === 'dm' || bv.mode === 'compare';

    el.classList.toggle('bv-light-bg', !!bv.lightStage);
    { const oldList = el.querySelector('.bv-strip-list'); bv.stripX = oldList ? oldList.scrollLeft : 0; }
    let dmAnim = '', dmOldW = 0;
    try {
      const live = el.dataset.bvLive === '1';
      const oldDm = live ? el.querySelector('.bv-top .bv-mode-dm:not(.bv-ghost)') : null;
      if (live && !!oldDm !== !!dmPair) { dmAnim = dmPair ? 'in' : 'out'; dmOldW = oldDm ? oldDm.offsetWidth : 0; }
      el.dataset.bvLive = '1';
    } catch (e) { bvActLog(e); }
    el.innerHTML = '';

    // 3. Stage (Declare early so lateral buttons can be appended)
    const stage = mk('div');
    stage.className = 'bv-stage';

    // 1. Top Bar (Jira AUI style)
    const top = mk('div');
    top.className = 'bv-top';

    const brand = mk('div');
    brand.className = 'bv-brand';
    const badge = mk('span'); // selo Beta removido: não entra na tela

    // Setas laterais fora da imagem (ciclicas: da ultima volta para a primeira)
    const prevBtn = mk('button');
    prevBtn.type = 'button';
    prevBtn.className = 'bv-side-nav bv-side-prev';
    prevBtn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>';
    prevBtn.title = 'Imagem anterior (←)';
    prevBtn.setAttribute('aria-label', 'Imagem anterior');
    prevBtn.disabled = items.length <= 1;
    prevBtn.addEventListener('click', () => { if (!bvStepCompareB(-1)) bvSelectImage(items[(idx - 1 + items.length) % items.length].id); });

    const nextBtn = mk('button');
    nextBtn.type = 'button';
    nextBtn.className = 'bv-side-nav bv-side-next';
    nextBtn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>';
    nextBtn.title = 'Próxima imagem (→)';
    nextBtn.setAttribute('aria-label', 'Próxima imagem');
    nextBtn.disabled = items.length <= 1;
    nextBtn.addEventListener('click', () => { if (!bvStepCompareB(1)) bvSelectImage(items[(idx + 1) % items.length].id); });

    // Setas so com 2 ou mais itens navegaveis (imagens de zip contam). Com 1 item elas nem sao criadas.
    if (items.length > 1) {
      stage.appendChild(prevBtn);
      stage.appendChild(nextBtn);
    }
    let bvDownAt = null;
    stage.addEventListener('mousedown', (ev) => {
      bvDownAt = (ev.target === stage && ev.offsetX < stage.clientWidth && ev.offsetY < stage.clientHeight) ? { x: ev.clientX, y: ev.clientY } : null;
    });
    stage.addEventListener('click', (ev) => {
      try {
        if (ev.target !== stage || !bvDownAt || ev.button !== 0) return;
        const moved = Math.abs(ev.clientX - bvDownAt.x) + Math.abs(ev.clientY - bvDownAt.y);
        bvDownAt = null;
        if (moved < 6) closeBetaViewer();
      } catch (e) { bvActLog(e); }
    });

    const titleWrap = mk('div');
    titleWrap.className = 'bv-title-wrap';
    const titleEl = mk('div');
    titleEl.className = 'bv-title';
    titleEl.textContent = item.file;
    titleEl.title = item.file;
    const metaEl = mk('div');
    metaEl.className = 'bv-meta';

    // Apply preloaded dimensions immediately if available
    const dims = bvGetPreloadedDimensions(item.fullUrl);
    const dimStr = item.isPdf ? 'PDF' : (dims ? `${dims.w} × ${dims.h} px` : '... px');

    const metaParts = [`${idx + 1}/${items.length}`, dimStr];
    if (item.size) metaParts.push(item.size);
    if (item.date) metaParts.push(item.date);
    const upAuthor = bvAuthorOf(item);

    bvSetMeta(metaEl, metaParts, upAuthor);
    titleWrap.appendChild(titleEl);
    const infoBtn = mk('button');
    infoBtn.type = 'button';
    infoBtn.className = 'bv-info-btn';
    infoBtn.title = item.isPdf ? 'Informações do PDF (metadados, páginas e tamanhos)' : (item.isVideo ? 'Informações do vídeo (metadados e qualidade)' : 'Informações da imagem (metadados e perfil de cor)');
    infoBtn.setAttribute('aria-label', item.isPdf ? 'Informações do PDF' : (item.isVideo ? 'Informações do vídeo' : 'Informações da imagem'));
    infoBtn.setAttribute('aria-expanded', 'false');
    infoBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.4" stroke="currentColor" stroke-width="1.4"/><path d="M8 7.2v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="8" cy="4.9" r="0.9" fill="currentColor"/></svg>';
    infoBtn.addEventListener('click', (ev) => { ev.stopPropagation(); bvToggleInfo(el, item, infoBtn); });
    const metaRow = mk('div');
    metaRow.className = 'bv-meta-row';
    metaRow.appendChild(metaEl);
    metaRow.appendChild(infoBtn);
    titleWrap.appendChild(metaRow);
    brand.appendChild(titleWrap);
    top.appendChild(brand);

    // Center Controls (Mode Switcher + Zoom)
    const centerCtrl = mk('div');
    centerCtrl.className = 'bv-center-controls';

    // Primary Mode Switcher
    const modeSeg = mk('div');
    modeSeg.className = 'bv-seg';
    modeSeg.setAttribute('role', 'group');
    modeSeg.setAttribute('aria-label', 'Modo do visualizador');

    const mkModeBtn = (modeKey, label, { disabled = false, title = '' } = {}) => {
      const b = mk('button');
      b.type = 'button';
      b.textContent = label;
      b.disabled = disabled;
      if (title) b.title = title;
      b.setAttribute('aria-pressed', String(bv.mode === modeKey));
      b.addEventListener('click', () => {
        if (b.disabled || bv.mode === modeKey) return;
        bv.mode = modeKey;
        if (modeKey === 'dm') bv.cmpStyle = 'curtain';
        else if (modeKey === 'compare') bv.cmpStyle = 'sbs';
        // 5. Default zoom for Curtain / SBS in DM is 100%
        if ((bv.mode === 'dm' || bv.mode === 'compare') && bv.cmpStyle === 'curtain') {
            bv.zoom = '100';
        }
        bvRender();
      });
      return b;
    };

    modeSeg.appendChild(mkModeBtn('single', 'Leitor 1:1', {
      title: 'Leitura vertical contínua em tamanho real (1:1)',
    }));
    if (dmPair) {
      const dmBtn = mkModeBtn('dm', 'Light vs Dark', { title: `Comparar versão Light com ${dmPair.file}` });
      dmBtn.classList.add('bv-mode-dm');
      modeSeg.appendChild(dmBtn);
      if (dmAnim === 'in') {
        requestAnimationFrame(() => {
          try {
            if (!dmBtn.isConnected) return;
            const full = dmBtn.offsetWidth;
            const S = (k, v) => dmBtn.style.setProperty(k, v);
            const clr = () => ['padding-left', 'padding-right', 'border-left-width', 'opacity'].forEach((k) => dmBtn.style.removeProperty(k));
            dmBtn.style.transition = 'none';
            S('width', '0px'); S('padding-left', '0px'); S('padding-right', '0px'); S('border-left-width', '0px'); S('opacity', '0');
            void dmBtn.offsetWidth;
            dmBtn.style.removeProperty('transition');
            S('width', `${full}px`);
            clr();
            dmBtn.classList.add('bv-dm-blink');
            setTimeout(() => { try { dmBtn.style.removeProperty('width'); } catch (e) { bvActLog(e); } }, 280);
            setTimeout(() => { try { dmBtn.classList.remove('bv-dm-blink'); } catch (e) { bvActLog(e); } }, 1100);
          } catch (e) { bvActLog(e); }
        });
      }
    } else if (dmAnim === 'out' && dmOldW > 0) {
      const ghost = mk('button');
      ghost.type = 'button';
      ghost.className = 'bv-mode-dm bv-ghost';
      ghost.textContent = 'Light vs Dark';
      ghost.tabIndex = -1;
      ghost.setAttribute('aria-hidden', 'true');
      ghost.style.width = `${dmOldW}px`;
      ghost.style.pointerEvents = 'none';
      modeSeg.appendChild(ghost);
      requestAnimationFrame(() => {
        try {
          if (!ghost.isConnected) return;
          void ghost.offsetWidth;
          ghost.style.setProperty('width', '0px');
          ghost.style.setProperty('padding-left', '0px');
          ghost.style.setProperty('padding-right', '0px');
          ghost.style.setProperty('border-left-width', '0px');
          ghost.style.setProperty('opacity', '0');
          setTimeout(() => { try { ghost.remove(); } catch (e) { bvActLog(e); } }, 280);
        } catch (e) { bvActLog(e); }
      });
    }
    if (hasCompare) {
      modeSeg.appendChild(mkModeBtn('compare', 'Comparar (2)', {
        title: `Comparar ${cmpPool[0].file} e ${cmpPool[1].file}`,
      }));
    }
    centerCtrl.appendChild(modeSeg);

    // Zoom Controls
    const zoomBox = mk('div');
    zoomBox.className = 'bv-zoom';
    const effectiveZoomPct = () => {
      if (bv.zoom !== 'fit' && bv.zoom !== 'auto') return Number(bv.zoom) || 100;
      const stg = el.querySelector('.bv-stage');
      if (!bv.natW || !stg) return 100;
      return Math.max(25, Math.min(300, Math.round((bvScaledWidth(bv.natW, stg, bv.natH) / bv.natW) * 100)));
    };

    const zOut = mk('button');
    zOut.type = 'button';
    zOut.className = 'bv-icon-btn';
    zOut.textContent = '−';
    zOut.title = 'Diminuir zoom (- ou Ctrl+Scroll)';
    zOut.addEventListener('click', () => {
      const cur = effectiveZoomPct();
      const lower = [...BV_ZOOM_STEPS].reverse().find((z) => z < cur) || BV_ZOOM_STEPS[0];
      bv.zoom = String(lower);
      bvApplyZoomToStage(el, true);
    });

    const zVal = mk('button');
    zVal.type = 'button';
    zVal.className = 'bv-icon-btn bv-zoom-val';
    zVal.textContent = bvZoomLabel();
    zVal.title = 'Alternar entre Auto, Ajustar e 1:1 (100%) · duplo clique na imagem alterna 1:1 ↔ Ajustar';
    zVal.addEventListener('click', () => {
      bv.zoom = bv.zoom === 'auto' ? 'fit' : (bv.zoom === 'fit' ? '100' : 'auto');
      bvApplyZoomToStage(el, true);
    });

    const zIn = mk('button');
    zIn.type = 'button';
    zIn.className = 'bv-icon-btn';
    zIn.textContent = '+';
    zIn.title = 'Aumentar zoom (+ ou Ctrl+Scroll)';
    zIn.addEventListener('click', () => {
      const cur = effectiveZoomPct();
      const higher = BV_ZOOM_STEPS.find((z) => z > cur) || BV_ZOOM_STEPS[BV_ZOOM_STEPS.length - 1];
      bv.zoom = String(higher);
      bvApplyZoomToStage(el, true);
    });

    zoomBox.appendChild(zOut);
    zoomBox.appendChild(zVal);
    zoomBox.appendChild(zIn);
    centerCtrl.appendChild(zoomBox);
    top.appendChild(centerCtrl);

    // Right Actions
    const acts = mk('div');
    acts.className = 'bv-actions';

    const bgBtn = mk('button');
    bgBtn.type = 'button';
    bgBtn.className = 'bv-icon-btn bv-ico';
    bgBtn.innerHTML = bv.lightStage ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>' : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>';
    bgBtn.title = 'Alternar fundo (claro/escuro)';
    bgBtn.setAttribute('aria-label', bgBtn.title);
    bgBtn.addEventListener('click', () => {
      bv.lightStage = !bv.lightStage;
      el.classList.toggle('bv-light-bg', bv.lightStage);
      bgBtn.innerHTML = bv.lightStage ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>' : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>';
    });

    const citeBtn = mk('button');
    citeBtn.type = 'button';
    citeBtn.className = 'bv-icon-btn bv-ico bv-act-cite';
    citeBtn.innerHTML = ICON_CITE;
    citeBtn.setAttribute('aria-label', 'Citar');
    citeBtn.title = item.zip ? `Citar o zip ${item.zipFile} no novo comentário` : `Citar ${item.file} no novo comentário`;
    citeBtn.addEventListener('click', () => {
      let ref = { kind: 'attachment', id: item.id, file: item.file, href: item.href };
      if (item.zip) {
        try {
          const zli = Array.from(qa('#attachment_thumbnails li.attachment-content')).find((l) => { const r = attachmentRef(l); return r && r.id === String(item.zip); });
          const zr = zli && attachmentRef(zli);
          if (!zr) { showToast('Não foi possível identificar o zip', 3000); return; }
          ref = zr;
        } catch (e) { diag({ where: 'cite-zip', error: String(e && (e.stack || e.message) || e).slice(0, 500) }); return; }
      }
      enqueueEditorOp(async () => {
        const res = await mentionUser(ref, ref.file);
        if (res === 'dup') showToast('Este anexo já está citado no comentário', 1800);
        else if (res && res !== 'aborted' && res !== 'noform') {
          citeBtn.classList.add('bv-done');
          showToast(`✓ ${ref.file} citado no comentário`, 1600);
          setTimeout(() => citeBtn.classList.remove('bv-done'), 1500);
        }
      });
    });

    const openOrig = mk('a');
    openOrig.className = 'bv-icon-btn bv-ico bv-act-open';
    openOrig.href = item.href;
    openOrig.target = '_blank';
    openOrig.rel = 'noopener';
    openOrig.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M9 2.5h4.5V7M13.5 2.5l-6 6M12 9.5v3a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    openOrig.setAttribute('aria-label', 'Abrir original');
    openOrig.title = 'Abrir arquivo original em nova aba';

    const focusBtn = mk('button');
    focusBtn.type = 'button';
    focusBtn.className = 'bv-icon-btn bv-ico bv-act-focus';
    focusBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    focusBtn.title = 'Modo foco: oculta as barras (Esc ou clique fora para sair)';
    focusBtn.setAttribute('aria-label', 'Modo foco');
    focusBtn.addEventListener('click', () => {
      try {
        if (el.classList.contains('bv-focus')) return;
        const KEEP = 'button, a, input, select, textarea, label, img, video, canvas, iframe, .bv-pdf-page, .bv-sbs-pane, .bv-curtain-wrap, .bv-pill, .bv-info-pop, [class*="bv-pdf-nav"]';
        let dn = null;
        const relayout = () => { requestAnimationFrame(() => { try { bvPositionNavButtons(el); } catch (e) { bvActLog(e); } }); };
        const off = () => {
          window.removeEventListener('keydown', onKey, true);
          window.removeEventListener('mousedown', onDown, true);
          window.removeEventListener('click', onClick, true);
          el.classList.remove('bv-focus');
          relayout();
        };
        const alive = () => el.isConnected && !el.hidden && el.classList.contains('bv-focus');
        const onKey = (ev) => {
          try {
            if (!alive()) { off(); return; }
            if (ev.key !== 'Escape') return;
            ev.preventDefault();
            ev.stopImmediatePropagation();
            off();
          } catch (e) { bvActLog(e); }
        };
        const onDown = (ev) => { dn = { x: ev.clientX, y: ev.clientY }; };
        const onClick = (ev) => {
          try {
            if (!alive()) { off(); return; }
            const t = ev.target;
            if (!t || !t.closest || ev.button !== 0 || !el.contains(t)) return;
            if (t.closest(KEEP)) return;
            if (dn && Math.abs(ev.clientX - dn.x) + Math.abs(ev.clientY - dn.y) >= 6) return;
            ev.preventDefault();
            ev.stopImmediatePropagation();
            off();
          } catch (e) { bvActLog(e); }
        };
        el.classList.add('bv-focus');
        window.addEventListener('keydown', onKey, true);
        window.addEventListener('mousedown', onDown, true);
        window.addEventListener('click', onClick, true);
        relayout();
      } catch (e) { bvActLog(e); }
    });

    const closeBtn = mk('button');
    closeBtn.type = 'button';
    closeBtn.className = 'bv-icon-btn bv-close';
    closeBtn.innerHTML = `${ICON_CLOSE}<span>Fechar</span>`;
    closeBtn.title = 'Fechar visualizador (Esc)';
    closeBtn.addEventListener('click', closeBetaViewer);

    acts.appendChild(bgBtn);
    try {
      const act = bvActTarget(item);
      const canMod = !!(act && act.li.querySelector('.attachment-delete a[href]'));
      const what = item.zip ? 'o zip' : 'o arquivo';
      const noPerm = 'Sem permissão para alterar este anexo';
      const mkAct = (cls, icon, label, title, onClick, disabled) => {
        const b = mk('button');
        b.type = 'button';
        b.className = `bv-icon-btn bv-ico ${cls}`;
        b.innerHTML = icon;
        b.setAttribute('aria-label', label);
        b.title = title;
        b.disabled = !!disabled;
        b.addEventListener('click', onClick);
        return b;
      };
      acts.appendChild(mkAct('bv-act-rn', ICON_RENAME, 'Renomear', canMod ? `Renomear ${what}` : noPerm, () => bvStartRename(titleEl, item), !canMod));
      acts.appendChild(mkAct('bv-act-del', ICON_TRASH, 'Deletar', canMod ? `Deletar ${what}` : noPerm, () => bvDeleteItem(item), !canMod));
      acts.appendChild(mkAct('bv-act-dl', ICON_DL, 'Baixar', `Baixar ${what}`, () => bvDownloadItem(item), false));
    } catch (e) { bvActLog(e); }
    acts.appendChild(citeBtn);
    acts.appendChild(openOrig);
    acts.appendChild(focusBtn);
    acts.appendChild(closeBtn);
    top.appendChild(acts);
    // Botoes so de icone: com o mouse em cima por mais de 1,5s, expandem e mostram o texto
    try {
      Array.from(top.querySelectorAll('.bv-ico')).forEach((b) => {
        let wait = null, done = null, open = false, w0 = 0, m0 = 0, tgt = 0, lbl = null;
        const grow = () => {
          b.style.width = `${tgt}px`;
          if (lbl) lbl.style.opacity = '1';
        };
        const reset = () => {
          if (lbl) { lbl.remove(); lbl = null; }
          ['width', 'margin-right', 'padding-left', 'padding-right', 'justify-content', 'overflow', 'position', 'z-index'].forEach((p) => b.style.removeProperty(p));
          open = false;
        };
        const expand = () => {
          wait = null;
          try {
            if (open || !b.isConnected || b.disabled) return;
            const txt = String(b.getAttribute('aria-label') || b.title || '').split(' (')[0].trim();
            if (!txt) return;
            w0 = b.offsetWidth;
            m0 = parseFloat(getComputedStyle(b).marginRight) || 0;
            const rg = document.createRange();
            rg.selectNodeContents(b);
            const cw = rg.getBoundingClientRect().width;
            const padL = Math.max(0, (w0 - cw) / 2);
            b.style.width = `${w0}px`;
            b.style.marginRight = `${m0}px`;
            b.style.paddingLeft = `${padL}px`;
            b.style.paddingRight = '10px';
            b.style.justifyContent = 'flex-start';
            b.style.overflow = 'hidden';
            b.style.position = 'relative';
            b.style.zIndex = '3';
            lbl = mk('span');
            lbl.className = 'bv-ico-lbl';
            lbl.style.opacity = '0';
            lbl.textContent = txt;
            b.appendChild(lbl);
            tgt = Math.ceil(padL + cw + 6 + lbl.getBoundingClientRect().width + 10);
            open = true;
            void b.offsetWidth;
            grow();
          } catch (e) { bvActLog(e); }
        };
        const shrink = () => {
          try {
            clearTimeout(wait);
            wait = null;
            if (!open) return;
            if (lbl) lbl.style.opacity = '0';
            b.style.width = `${w0}px`;
            b.style.marginRight = `${m0}px`;
            clearTimeout(done);
            done = setTimeout(() => { try { reset(); } catch (e) { bvActLog(e); } }, 200);
          } catch (e) { bvActLog(e); }
        };
        b.addEventListener('mouseenter', () => {
          try {
            clearTimeout(done);
            if (open) { grow(); return; }
            clearTimeout(wait);
            wait = setTimeout(expand, 1500);
          } catch (e) { bvActLog(e); }
        });
        b.addEventListener('mouseleave', shrink);
        b.addEventListener('click', shrink);
      });
    } catch (e) { bvActLog(e); }
    el.appendChild(top);

    // 2. Subbar (for Comparison Modes: Curtain / Side-by-Side / Flip + Swap + Quick Remove)
    const sub = mk('div');
    sub.className = 'bv-subbar';
    sub.hidden = !isComparing;

    const pair = isComparing ? bvResolvePair(item) : null;

    if (isComparing && pair) {
      const styleSeg = mk('div');
      styleSeg.className = 'bv-seg';
      styleSeg.setAttribute('role', 'group');
      styleSeg.setAttribute('aria-label', 'Estilo de comparação');
      [
        ['curtain', 'Cortina deslizante'],
        ['sbs', 'Lado a lado'],
        ['flip', 'Alternar (A / B)'],
      ].forEach(([stKey, stLabel]) => {
        const b = mk('button');
        b.type = 'button';
        b.textContent = stLabel;
        b.setAttribute('aria-pressed', String(bv.cmpStyle === stKey));
        b.addEventListener('click', () => {
          if (bv.cmpStyle === stKey) return;
          bv.cmpStyle = stKey;
          bvRender();
        });
        styleSeg.appendChild(b);
      });
      sub.appendChild(styleSeg);

      if (bv.mode === 'compare' && bv.compareIds.length === 2) {
        const swapBtn = mk('button');
        swapBtn.type = 'button';
        swapBtn.className = 'bv-icon-btn';
        swapBtn.textContent = '⇄ Inverter A / B';
        swapBtn.title = 'Trocar posição entre A e B';
        swapBtn.addEventListener('click', () => {
          bv.compareIds = [bv.compareIds[1], bv.compareIds[0]];
          bvRender();
        });
        sub.appendChild(swapBtn);
      }

      if (bv.cmpStyle === 'sbs') {
        const syncBtn = mk('button');
        syncBtn.type = 'button';
        syncBtn.className = 'bv-icon-btn bv-w-sync';
        syncBtn.textContent = bv.syncScroll ? 'Rolagem sincronizada' : 'Rolagem independente';
        syncBtn.addEventListener('click', () => {
          bv.syncScroll = !bv.syncScroll;
          syncBtn.textContent = bv.syncScroll ? 'Rolagem sincronizada' : 'Rolagem independente';
        });
        sub.appendChild(syncBtn);
      } else if (bv.cmpStyle === 'flip') {
        const flipBtn = mk('button');
        flipBtn.type = 'button';
        flipBtn.className = 'bv-icon-btn bv-w-flip';
        flipBtn.textContent = bv.flipShowB ? 'Mostrando B (clique ou Espaço → A)' : 'Mostrando A (clique ou Espaço → B)';
        flipBtn.addEventListener('click', () => bvToggleFlip());
        sub.appendChild(flipBtn);

        const rmABtn = mk('button');
        rmABtn.type = 'button';
        rmABtn.className = 'bv-icon-btn';
        rmABtn.textContent = '× Remover A';
        rmABtn.title = `Remover ${pair.a.file} da comparação`;
        rmABtn.addEventListener('click', () => bvRemoveFromComparison('a'));

        const rmBBtn = mk('button');
        rmBBtn.type = 'button';
        rmBBtn.className = 'bv-icon-btn';
        rmBBtn.textContent = '× Remover B';
        rmBBtn.title = `Remover ${pair.b.file} da comparação`;
        rmBBtn.addEventListener('click', () => bvRemoveFromComparison('b'));

        sub.appendChild(rmABtn);
        sub.appendChild(rmBBtn);
      } else if (bv.cmpStyle === 'curtain') {
        const centerBtn = mk('button');
        centerBtn.type = 'button';
        centerBtn.className = 'bv-icon-btn';
        centerBtn.textContent = 'Centralizar 50%';
        centerBtn.addEventListener('click', () => {
          bv.split = 50;
          const cw = el.querySelector('.bv-curtain-wrap');
          if (cw) cw.style.setProperty('--bv-split', '50%');
        });
        sub.appendChild(centerBtn);
        const h = mk('span');
        h.className = 'bv-subhint';
        h.textContent = 'Arraste a divisória ou use Shift + ← / →';
        sub.appendChild(h);
      }
    }
    el.appendChild(sub);

    // 3. Stage content setup

    // Ctrl + Scroll for smooth zoom without taking hand off the mouse
    stage.addEventListener('wheel', (ev) => {
      if (!ev.ctrlKey && !ev.metaKey) return;
      ev.preventDefault();
      ev.stopPropagation();
      const cur = effectiveZoomPct();
      const factor = ev.deltaY < 0 ? 1.1 : (1 / 1.1);
      let next = Math.round(cur * factor);
      if (next === cur) next = ev.deltaY < 0 ? cur + 5 : cur - 5;
      next = Math.max(25, Math.min(300, next));
      if (next === cur) return;
      bv.zoom = String(next);
      bvApplyZoomToStage(el, true);
    }, { passive: false });

    const updateDims = (w, h) => {
      if (!w || !h || (bv.natW && bv.natH)) return;
      bv.natW = w;
      bv.natH = h;
      const upBy = bvAuthorOf(item);
      bvSetMeta(metaEl, [`${idx + 1}/${items.length}`, `${w} × ${h} px`, item.size, item.date].filter(Boolean), upBy);
      bvApplyZoomToStage(el);
    };

    if (!pair) {
      // Single 1:1 Vertical Reader
      const wrap = mk('div');
      wrap.className = 'bv-single-wrap';
      const img = mk('img');
      img.alt = item.file;
      img.decoding = 'async';
      img.title = 'Duplo clique para alternar 1:1 (100%) ↔ Ajustar à largura · Ctrl+Scroll para zoom';
      img.addEventListener('load', () => updateDims(img.naturalWidth, img.naturalHeight));
      img.addEventListener('dblclick', (ev) => {
        ev.preventDefault();
        bvToggleFitZoom(el);
      });
      if (item.isVideo) {
        try {
          let vid = bvVideoCache.get(item.id);
          if (!vid) {
            vid = mk('video');
            vid.controls = true;
            vid.preload = 'auto';
            vid.playsInline = true;
            vid.title = item.file;
            vid.style.cssText = 'display:block;max-width:100%;max-height:100%;background:#000';
            const vidKey = item.id;
            const vidNew = vid;
            vid.addEventListener('error', () => {
              if (bvVideoCache.get(vidKey) !== vidNew) return;
              bvVideoCache.delete(vidKey);
              showToast('Não foi possível reproduzir este vídeo (formato não suportado pelo navegador)', 3500);
            });
            vid.src = item.fullUrl;
            vid.addEventListener('timeupdate', () => { try { vidPos.set(vidKey, vidNew.currentTime); } catch {} });
            vid.addEventListener('ended', () => { try { vidPos.set(vidKey, 0); } catch {} });
            bvVideoCache.set(vidKey, vid);
            while (bvVideoCache.size > 4) {
              const oldKey = bvVideoCache.keys().next().value;
              const oldVid = bvVideoCache.get(oldKey);
              bvVideoCache.delete(oldKey);
              if (oldVid) { try { oldVid.pause(); oldVid.removeAttribute('src'); oldVid.load(); } catch {} }
            }
          } else {
            bvVideoCache.delete(item.id);
            bvVideoCache.set(item.id, vid);
          }
          wrap.style.cssText = 'position:absolute;inset:20px 72px;margin:0;min-height:0;display:flex;align-items:center;justify-content:center';
          const applyVidMeta = () => {
            try {
              const upBy = bvAuthorOf(item);
              const dim = vid.videoWidth ? `${vid.videoWidth} × ${vid.videoHeight} px` : '';
              bvSetMeta(metaEl, [`${idx + 1}/${items.length}`, dim, item.size, item.date].filter(Boolean), upBy);
            } catch (e) { diag({ where: 'video-meta', error: String(e && (e.stack || e.message) || e).slice(0, 500) }); }
          };
          if (vid.readyState >= 1) applyVidMeta();
          else vid.addEventListener('loadedmetadata', applyVidMeta, { once: true });
          wrap.appendChild(vid);
          try {
            vidStop();
            const t0 = vidPos.get(item.id) || 0;
            const jump = () => {
              if (t0 > 0.5 && Math.abs(vid.currentTime - t0) > 0.5) vid.currentTime = Math.max(0, Math.min(t0, (vid.duration || t0 + 1) - 0.2));
            };
            if (vid.readyState >= 1) jump(); else vid.addEventListener('loadedmetadata', jump, { once: true });
            const pr = vid.play();
            if (pr && pr.catch) pr.catch(() => {});
          } catch (e) { vidWarn(e); }
        } catch (e) { diag({ where: 'video-viewer', error: String(e && (e.stack || e.message) || e).slice(0, 500) }); }
      } else if (item.isPdf) {
        try { bvPdfMount(wrap, item, metaEl, idx, items.length); } catch (e) { bvPdfWarn(e, 'pdf-mount'); }
      } else {
        wrap.classList.add('bv-wrap-c');
        bvBindImgFallback(img, item);
        wrap.appendChild(img);
      }
      stage.appendChild(wrap);
    } else if (bv.cmpStyle === 'curtain') {
      // Curtain Slider Comparison (both pills have × remove button)
      const wrap = mk('div');
      wrap.className = 'bv-curtain-wrap';
      wrap.style.setProperty('--bv-split', `${bv.split}%`);

      const badges = mk('div');
      badges.className = 'bv-curtain-badges';
      badges.appendChild(bvMakeRemovablePill(pair.labelA, false, () => bvRemoveFromComparison('a')));
      badges.appendChild(bvMakeRemovablePill(pair.labelB, true, () => bvRemoveFromComparison('b')));
      wrap.appendChild(badges);

      const imgA = mk('img');
      imgA.className = 'bv-img-a';
      imgA.alt = pair.a.file;
      imgA.decoding = 'async';
      imgA.addEventListener('load', () => {
        updateDims(imgA.naturalWidth, imgA.naturalHeight);
        try { bvApplyZoomToStage(el); } catch (e) { diag({ where: 'curtain-zoom', error: String(e && (e.stack || e.message) || e).slice(0, 500) }); }
      });
      bvBindImgFallback(imgA, pair.a);

      const imgB = mk('img');
      imgB.className = 'bv-img-b';
      imgB.alt = pair.b.file;
      imgB.decoding = 'async';
      bvBindImgFallback(imgB, pair.b);

      const line = mk('div');
      line.className = 'bv-curtain-line';
      const knob = mk('div');
      knob.className = 'bv-curtain-knob';
      knob.tabIndex = 0;
      knob.setAttribute('role', 'slider');
      knob.setAttribute('aria-label', 'Divisória de comparação');
      knob.setAttribute('aria-valuemin', '0');
      knob.setAttribute('aria-valuemax', '100');
      knob.setAttribute('aria-valuenow', String(Math.round(bv.split)));
      knob.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M5.5 4 2 8l3.5 4M10.5 4 14 8l-3.5 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      line.appendChild(knob);

      const setSplitFromClientX = (clientX) => {
        const r = wrap.getBoundingClientRect();
        if (!r.width) return;
        const pct = Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100));
        bv.split = pct;
        wrap.style.setProperty('--bv-split', `${pct.toFixed(2)}%`);
        knob.setAttribute('aria-valuenow', String(Math.round(pct)));
      };

      let dragging = false;
      wrap.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0 || ev.target.closest('.bv-pill-rm')) return;
        dragging = true;
        try { wrap.setPointerCapture(ev.pointerId); } catch {}
        setSplitFromClientX(ev.clientX);
      });
      wrap.addEventListener('pointermove', (ev) => {
        if (!dragging) return;
        setSplitFromClientX(ev.clientX);
      });
      const stopDrag = (ev) => {
        if (!dragging) return;
        dragging = false;
        try { wrap.releasePointerCapture(ev.pointerId); } catch {}
      };
      wrap.addEventListener('pointerup', stopDrag);
      wrap.addEventListener('pointercancel', stopDrag);
      wrap.addEventListener('dblclick', (ev) => {
        if (ev.target.closest('.bv-curtain-knob, .bv-pill-rm')) return;
        ev.preventDefault();
        bvToggleFitZoom(el);
      });

      wrap.appendChild(imgA);
      wrap.appendChild(imgB);
      wrap.appendChild(line);
      stage.appendChild(wrap);
    } else if (bv.cmpStyle === 'sbs') {
      // Side-by-Side Synchronized Comparison (both pane headers have × remove button)
      const grid = mk('div');
      grid.className = 'bv-sbs-grid';

      const panes = [
        { imgItem: pair.a, label: pair.labelA, side: 'a' },
        { imgItem: pair.b, label: pair.labelB, side: 'b' },
      ].map(({ imgItem, label, side }) => {
        const pane = mk('div');
        pane.className = 'bv-sbs-pane';
        const head = mk('div');
        head.className = 'bv-sbs-head';
        const st = mk('strong');
        st.textContent = label;
        st.title = imgItem.file;

        const rightBox = mk('div');
        rightBox.className = 'bv-sbs-head-r';
        const dims = mk('span');
        dims.className = 'bv-meta';
        const rmBtn = mk('button');
        rmBtn.type = 'button';
        rmBtn.className = 'bv-sbs-rm';
        rmBtn.title = `Remover ${imgItem.file} da comparação`;
        rmBtn.setAttribute('aria-label', `Remover ${imgItem.file} da comparação`);
        rmBtn.innerHTML = '<svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
        rmBtn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          bvRemoveFromComparison(side);
        });
        rightBox.appendChild(dims);
        rightBox.appendChild(rmBtn);

        head.appendChild(st);
        head.appendChild(rightBox);

        const sc = mk('div');
        sc.className = 'bv-sbs-scroll';
        const im = mk('img');
        im.alt = imgItem.file;
        im.decoding = 'async';
        im.title = 'Duplo clique para alternar 1:1 (100%) ↔ Ajustar à largura';
        im.addEventListener('load', () => {
          dims.textContent = `${im.naturalWidth} × ${im.naturalHeight} px`;
          updateDims(im.naturalWidth, im.naturalHeight);
          bvApplyZoomToStage(el);
        });
        im.addEventListener('dblclick', (ev) => {
          ev.preventDefault();
          bvToggleFitZoom(el);
        });
        bvBindImgFallback(im, imgItem);
        sc.appendChild(im);
        pane.appendChild(head);
        pane.appendChild(sc);
        grid.appendChild(pane);
        return sc;
      });

      let syncingDst = null;
      const syncHandler = (srcPane, dstPane) => {
        if (!bv.syncScroll) return;
        const ex = srcPane._ex;
        if (ex && ex.t === srcPane.scrollTop && ex.l === srcPane.scrollLeft) { srcPane._ex = null; return; }
        srcPane._ex = null;
        const maxSrc = srcPane.scrollHeight - srcPane.clientHeight;
        const maxDst = dstPane.scrollHeight - dstPane.clientHeight;
        if (maxSrc > 0 && maxDst > 0) {
          dstPane.scrollTop = Math.abs(maxSrc - maxDst) <= 4
            ? srcPane.scrollTop
            : (srcPane.scrollTop / maxSrc) * maxDst;
        }
        const maxSrcX = srcPane.scrollWidth - srcPane.clientWidth;
        const maxDstX = dstPane.scrollWidth - dstPane.clientWidth;
        if (maxSrcX > 0 && maxDstX > 0) {
          dstPane.scrollLeft = (srcPane.scrollLeft / maxSrcX) * maxDstX;
        }
        dstPane._ex = { t: dstPane.scrollTop, l: dstPane.scrollLeft };
      };
      panes[0].addEventListener('scroll', () => syncHandler(panes[0], panes[1]), { passive: true });
      panes[1].addEventListener('scroll', () => syncHandler(panes[1], panes[0]), { passive: true });
      panes.forEach((p, i) => p.addEventListener('wheel', (ev) => {
        if (!bv.syncScroll || ev.ctrlKey || ev.metaKey) return;
        ev.preventDefault();
        const k = ev.deltaMode === 1 ? 16 : (ev.deltaMode === 2 ? p.clientHeight : 1);
        p.scrollTop += ev.deltaY * k;
        p.scrollLeft += ev.deltaX * k;
        p._ex = { t: p.scrollTop, l: p.scrollLeft };
        syncHandler(p, panes[1 - i]);
      }, { passive: false }));

      stage.appendChild(grid);
    } else if (bv.cmpStyle === 'flip') {
      // Blink / Flip Comparison (pill has × remove button, subbar also has Remove A / Remove B)
      const wrap = mk('div');
      wrap.className = 'bv-flip-wrap';

      const banner = mk('div');
      banner.className = 'bv-flip-banner';
      banner.appendChild(bvMakeRemovablePill(
        bv.flipShowB ? pair.labelB : pair.labelA,
        bv.flipShowB,
        () => bvRemoveFromComparison(bv.flipShowB ? 'b' : 'a')
      ));
      wrap.appendChild(banner);

      const stg = mk('div');
      stg.className = 'bv-flip-stage';
      stg.title = 'Clique ou pressione Espaço para alternar entre A e B · Duplo clique para zoom 1:1 / Ajustar';

      const imgA = mk('img');
      imgA.alt = pair.a.file;
      imgA.hidden = bv.flipShowB;
      imgA.addEventListener('load', () => updateDims(imgA.naturalWidth, imgA.naturalHeight));
      bvBindImgFallback(imgA, pair.a);

      const imgB = mk('img');
      imgB.alt = pair.b.file;
      imgB.hidden = !bv.flipShowB;
      imgB.addEventListener('load', () => updateDims(imgB.naturalWidth, imgB.naturalHeight));
      bvBindImgFallback(imgB, pair.b);

      stg.addEventListener('click', (ev) => {
        if (ev.target.closest('.bv-pill-rm')) return;
        bvToggleFlip();
      });
      stg.addEventListener('dblclick', (ev) => {
        if (ev.target.closest('.bv-pill-rm')) return;
        ev.preventDefault();
        bvToggleFitZoom(el);
      });
      stg.appendChild(imgA);
      stg.appendChild(imgB);
      wrap.appendChild(stg);
      stage.appendChild(wrap);
    }

    el.appendChild(stage);
    bvEnablePan(stage);

    // 4. Bottom Thumbnail Strip (all attached images with checkboxes, max 2 for comparator)
    const strip = mk('div');
    strip.className = 'bv-strip';
    strip.hidden = items.length < 2;

    if (items.length >= 2) {
      const checkedIds = bvCompareItems().map((x) => x.id);
      const info = mk('div');
      info.className = 'bv-strip-info';
      const infoTitle = mk('strong');
      infoTitle.textContent = checkedIds.length === 2
        ? 'Comparando 2 imagens'
        : 'Comparar imagens';
      const infoSub = mk('span');
      infoSub.textContent = checkedIds.length === 2
        ? 'Desmarque uma para remover da comparação'
        : (checkedIds.length === 1
          ? '1 marcada — marque mais 1 para comparar'
          : 'Marque 2 caixas para comparar lado a lado');
      info.appendChild(infoTitle);
      info.appendChild(infoSub);
      strip.appendChild(info);

      const listEl = mk('div');
      listEl.className = 'bv-strip-list';
      const seenZip = new Set();
      const secOf = new Map();
      items.forEach((it) => {
        let host = listEl;
        if (it.zip) {
          if (!seenZip.has(it.zip)) {
            seenZip.add(it.zip);
            if (bv.zipOpen.has(it.zip)) {
              const sec = bvZipSection(it.zip, item);
              secOf.set(it.zip, sec);
              listEl.appendChild(sec);
            } else listEl.appendChild(bvZipCard(it.zip, item));
          }
          if (!bv.zipOpen.has(it.zip)) return;
          host = secOf.get(it.zip) || listEl;
        }
        const slotIdx = checkedIds.indexOf(it.id);
        const isChecked = slotIdx >= 0;
        const isActiveSingle = bv.mode === 'single' && it.id === item.id;
        const isActiveCompare = isComparing && pair && (it.id === pair.a.id || it.id === pair.b.id);

        const card = mk('div');
        const nxt = items[items.indexOf(it) + 1];
        card.className = `bv-strip-item${(isActiveSingle || isActiveCompare) ? ' bv-strip-active' : ''}${it.zip ? ' bv-strip-child' : ''}${(it.zip && !(nxt && nxt.zip === it.zip)) ? ' bv-strip-child-last' : ''}`;
        if (it.zip) card.style.setProperty('--bv-zc', bvZipColor(it.zip));
        card.title = `${it.file}${it.size ? ` (${it.size})` : ''}${it.zip ? ` · dentro de ${it.zipFile}` : ''}`;

        const chkLabel = mk('label');
        chkLabel.className = 'bv-strip-chk';
        const chk = mk('input');
        chk.type = 'checkbox';
        chk.checked = isChecked;
        chk.disabled = (!isChecked && checkedIds.length >= 2) || !!it.isPdf;
        const chkTip = isChecked
          ? `Remover ${it.file} da comparação`
          : (checkedIds.length >= 2
            ? 'Apenas 2 imagens podem ser comparadas por vez'
            : `Marcar ${it.file} para comparar`);
        const chkTipF = it.isPdf ? 'PDFs não entram na comparação' : chkTip;
        chkLabel.title = chkTipF;
        chk.setAttribute('aria-label', chkTipF);
        if (it.isPdf) chkLabel.style.display = 'none';
        chkLabel.addEventListener('click', (ev) => ev.stopPropagation());
        chk.addEventListener('change', (ev) => {
          ev.stopPropagation();
          bvToggleStripCheckbox(it.id);
        });
        chkLabel.appendChild(chk);
        card.appendChild(chkLabel);

        if (isChecked) {
          const slotTag = mk('span');
          slotTag.className = 'bv-strip-slot';
          slotTag.textContent = slotIdx === 0 ? 'A' : 'B';
          card.appendChild(slotTag);
        }

        const th = mk('div');
        th.className = 'bv-strip-thumb';
        th.appendChild(bvThumbImg(it));
        card.appendChild(th);

        const nm = mk('div');
        nm.className = 'bv-strip-name';
        nm.textContent = it.file;
        card.appendChild(nm);

        card.addEventListener('click', () => {
          if (bv.mode === 'single') {
            if (it.id !== item.id) bvSelectImage(it.id, 'single');
          } else {
            bvSelectImage(it.id, 'single');
          }
        });

        host.appendChild(card);
      });
      strip.appendChild(listEl);
    }
    el.appendChild(strip);
    { const sl = strip.querySelector('.bv-strip-list'); if (sl && bv.stripX) sl.scrollLeft = bv.stripX; }

    el.hidden = false;
    bvApplyZoomToStage(el);
    requestAnimationFrame(() => {
      bvPositionNavButtons(el);
      const activeCard = strip.querySelector('.bv-strip-item.bv-strip-active');
      if (activeCard && typeof activeCard.scrollIntoView === 'function') {
        try { activeCard.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' }); } catch {}
      }
    });
    try { closeBtn.focus({ preventScroll: true }); } catch {}
  }

  function bvToggleFlip() {
    const el = gid('uhub-beta-viewer');
    if (!el || el.hidden || bv.cmpStyle !== 'flip') return;
    bv.flipShowB = !bv.flipShowB;
    const item = bv.items.find((x) => x.id === bv.activeId);
    const pair = item && bvResolvePair(item);
    if (!pair) return;
    const imgs = el.querySelectorAll('.bv-flip-stage img');
    if (imgs.length === 2) {
      imgs[0].hidden = bv.flipShowB;
      imgs[1].hidden = !bv.flipShowB;
    }
    const banner = el.querySelector('.bv-flip-banner');
    if (banner) {
      banner.innerHTML = '';
      banner.appendChild(bvMakeRemovablePill(
        bv.flipShowB ? pair.labelB : pair.labelA,
        bv.flipShowB,
        () => bvRemoveFromComparison(bv.flipShowB ? 'b' : 'a')
      ));
    }
    const btn = el.querySelector('.bv-subbar > .bv-icon-btn');
    if (btn) btn.textContent = bv.flipShowB ? 'Mostrando B (clique ou Espaço → A)' : 'Mostrando A (clique ou Espaço → B)';
  }

  document.addEventListener('keydown', (ev) => {
    if (!bv.open) return;
    const el = gid('uhub-beta-viewer');
    if (!el || el.hidden) { bv.open = false; return; }
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation();
      closeBetaViewer();
      return;
    }
    const tag = ev.target && ev.target.tagName;
    if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (ev.key === ' ' && (bv.mode === 'dm' || bv.mode === 'compare') && bv.cmpStyle === 'flip') {
      ev.preventDefault();
      bvToggleFlip();
    } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
      if ((bv.mode === 'dm' || bv.mode === 'compare') && bv.cmpStyle === 'curtain' && (ev.shiftKey || (document.activeElement && document.activeElement.classList.contains('bv-curtain-knob')))) {
        ev.preventDefault();
        const step = ev.shiftKey ? 10 : 2;
        bv.split = Math.max(0, Math.min(100, bv.split + (ev.key === 'ArrowRight' ? step : -step)));
        const cw = el.querySelector('.bv-curtain-wrap');
        if (cw) cw.style.setProperty('--bv-split', `${bv.split}%`);
        const kn = el.querySelector('.bv-curtain-knob');
        if (kn) kn.setAttribute('aria-valuenow', String(Math.round(bv.split)));
      } else if (bv.items.length > 1) {
        ev.preventDefault();
        if (bvStepCompareB(ev.key === 'ArrowRight' ? 1 : -1)) return;
        const idx = Math.max(0, bv.items.findIndex((x) => x.id === bv.activeId));
        const nextIdx = ev.key === 'ArrowRight' ? (idx + 1) % bv.items.length : (idx - 1 + bv.items.length) % bv.items.length;
        bvSelectImage(bv.items[nextIdx].id);
      }
    } else if (ev.key === '+' || ev.key === '=') {
      const zIn = el.querySelectorAll('.bv-zoom .bv-icon-btn')[2];
      if (zIn) zIn.click();
    } else if (ev.key === '-') {
      const zOut = el.querySelectorAll('.bv-zoom .bv-icon-btn')[0];
      if (zOut) zOut.click();
    } else if (ev.key === '0') {
      bv.zoom = '100';
      bvApplyZoomToStage(el, true);
    }
  }, true);
  // Rolagem do mouse no visualizador: sobre a faixa de miniaturas so rola a lista (nunca abre arquivo). No palco,
  // troca de arquivo quando nao ha o que rolar; com rolagem (PDF, Emkt), so no limite, em Auto/Ajustar e com um
  // gesto novo. Trackpad: 1 gesto = 1 troca. Roda do mouse: cada clique = 1 troca. Ctrl/Cmd continua sendo zoom.
  const bvWheel = { last: 0, scrolled: false, navigated: false, navAt: 0, sTarget: 0, sRaf: 0, sList: null, sN: 0 };
  function bvWheelStrip(list, d, notch) {
    try {
      const max = list.scrollWidth - list.clientWidth;
      if (max <= 0) return;
      const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      if (!notch || reduce) {
        if (bvWheel.sRaf) { cancelAnimationFrame(bvWheel.sRaf); bvWheel.sRaf = 0; }
        list.scrollLeft = Math.max(0, Math.min(max, list.scrollLeft + d));
        return;
      }
      const base = (bvWheel.sRaf && bvWheel.sList === list) ? bvWheel.sTarget : list.scrollLeft;
      bvWheel.sTarget = Math.max(0, Math.min(max, base + d));
      bvWheel.sList = list;
      bvWheel.sN = 0;
      if (bvWheel.sRaf) return;
      const step = () => {
        try {
          const l = bvWheel.sList;
          bvWheel.sN += 1;
          if (!l || !l.isConnected || bvWheel.sN > 60) { bvWheel.sRaf = 0; return; }
          const diff = bvWheel.sTarget - l.scrollLeft;
          if (Math.abs(diff) < 1) { l.scrollLeft = bvWheel.sTarget; bvWheel.sRaf = 0; return; }
          l.scrollLeft += Math.sign(diff) * Math.max(1, Math.abs(diff) * 0.3);
          bvWheel.sRaf = requestAnimationFrame(step);
        } catch (e) { bvWheel.sRaf = 0; bvActLog(e); }
      };
      bvWheel.sRaf = requestAnimationFrame(step);
    } catch (e) { bvActLog(e); }
  }
  document.addEventListener('wheel', (ev) => {
    try {
      if (!bv.open || ev.ctrlKey || ev.metaKey) return;
      const el = gid('uhub-beta-viewer');
      const t = ev.target;
      if (!el || el.hidden || !t || !t.closest || !el.contains(t)) return;
      if (t.closest('.bv-info-pop, input, select, textarea')) return;
      const k = ev.deltaMode === 1 ? 16 : (ev.deltaMode === 2 ? window.innerHeight : 1);
      const dy = ev.deltaY * k;
      const dx = ev.deltaX * k;
      const now = Date.now();
      if (now - bvWheel.last > 180) { bvWheel.scrolled = false; bvWheel.navigated = false; }
      bvWheel.last = now;
      const notch = ev.deltaMode !== 0 || (typeof ev.wheelDeltaY === 'number' && ev.wheelDeltaY !== 0 && ev.wheelDeltaY % 120 === 0 && !ev.deltaX);
      const strip = t.closest('.bv-strip');
      if (strip) {
        if (Math.abs(dx) > Math.abs(dy)) return;
        ev.preventDefault();
        const list = strip.querySelector('.bv-strip-list');
        if (list && dy) bvWheelStrip(list, dy, notch);
        return;
      }
      if (t.closest('.bv-top, .bv-subbar')) return;
      if (!dy || Math.abs(dx) > Math.abs(dy)) return;
      const dir = dy > 0 ? 1 : -1;
      const sc = t.closest('.bv-sbs-scroll') || el.querySelector('.bv-stage');
      if (!sc) return;
      if (bvWheel.navigated && !(notch && now - bvWheel.navAt > 140)) { ev.preventDefault(); ev.stopPropagation(); return; }
      const max = sc.scrollHeight - sc.clientHeight;
      if (max > 1) {
        const canMove = dir > 0 ? sc.scrollTop < max - 1 : sc.scrollTop > 1;
        if (canMove) { bvWheel.scrolled = true; return; }
        if (!(bv.zoom === 'auto' || bv.zoom === 'fit') || bvWheel.scrolled) return;
      }
      if (bv.items.length < 2) return;
      ev.preventDefault();
      ev.stopPropagation();
      bvWheel.navigated = true;
      bvWheel.navAt = now;
      if (bvStepCompareB(dir)) return;
      const idx = Math.max(0, bv.items.findIndex((x) => x.id === bv.activeId));
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= bv.items.length) return;
      bvSelectImage(bv.items[nextIdx].id);
    } catch (e) { bvActLog(e); }
  }, { capture: true, passive: false });
  // Anexos: versoes agrupadas, selo "novo" e previa ao passar o mouse Convencao interna: v1, v2, v3... =
  // versoes; OP1, OP2... = opcoes da MESMA versao (nunca escondidas); _dm = previa em dark mode da mesma
  // versao. Sem vN = v1. Prints colados (image-AAAA-MM-DD...) nunca agrupam. Os <li> do Jira so sao movidos
  // para dentro de um <li class=uhub-attg> (nada e clonado), entao links, previa nativa, lixeira etc.
  // continuam.
  const ATT_SEP = '[\\s._-]';
  const ATT_RE = {
    ext: /\.[a-z0-9]{2,5}$/i,
    archive: /\.zip$/i, // pacote: ZIP com vN explicito cobre todas as versoes menores
    paste: /^(image-\d{4}-\d{2}-\d{2}-|screenshot|screen shot|captura de tela|clipboard)/i,
    dm: new RegExp(`(^|${ATT_SEP})(dm|dark${ATT_SEP}?mode)(?=$|${ATT_SEP})`, 'i'),
    ver: new RegExp(`(^|${ATT_SEP})v(?:ers(?:a|ã)o|ersion)?${ATT_SEP}?0*(\\d{1,3})(?=$|${ATT_SEP})`, 'i'),
    op: new RegExp(`(^|${ATT_SEP})op(?:[cç](?:a|ã)o|tion)?${ATT_SEP}?0*(\\d{1,3})(?=$|${ATT_SEP})`, 'i'),
    words: new RegExp(`(^|${ATT_SEP})(final|ajustad[oa]|ajuste|revisad[oa]|revisao|corrigid[oa]|nov[oa]|copia|copy)(?=$|${ATT_SEP})`, 'g'),
    wide: new RegExp(`(^|${ATT_SEP})(dark|light|escuro|claro|\\d{2,5}x\\d{2,5}|\\d{2,5}px|\\d{4}-?\\d{2}-?\\d{2}|\\d{2}-\\d{2})(?=$|${ATT_SEP})`, 'g'),
  };
  const ATT_SENS_HINT = {
    estrito: 'Junta só nomes idênticos depois de tirar vN, OPn e _dm.',
    normal: 'Também ignora maiúsculas, separadores, "final", "ajustado", "cópia", "(1)". Recomendado.',
    amplo: 'Também ignora dark/light, tamanhos (1920px, 360x640) e datas no nome.',
  };
  const attParseCache = new Map();
  function parseAttName(name, sens) {
    const ck = `${sens}\u0001${name}`;
    if (attParseCache.has(ck)) return attParseCache.get(ck);
    const em = name.match(ATT_RE.ext);
    const ext = em ? em[0] : '';
    let s = name.slice(0, name.length - ext.length);
    let res;
    if (ATT_RE.paste.test(s)) {
      res = { solo: true, ver: 1, explicit: false, op: null, dm: false, key: '' };
    } else {
      let ver = 1;
      let op = null;
      let dm = false;
      let explicit = false;
      s = s.replace(ATT_RE.dm, (m, p) => { dm = true; return p; });
      s = s.replace(ATT_RE.ver, (m, p, n) => { ver = Number(n) || 1; explicit = true; return p; });
      s = s.replace(ATT_RE.op, (m, p, n) => { op = Number(n); return p; });
      let key;
      if (sens === 'estrito') {
        key = s.replace(/^[\s._-]+|[\s._-]+$/g, '') + ext.toLowerCase();
      } else {
        let k = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        k = k.replace(/\(\d{1,2}\)/g, ' ').replace(ATT_RE.words, ' ');
        if (sens === 'amplo') k = k.replace(ATT_RE.wide, ' ');
        k = k.replace(/[\s._-]+\d{1,2}$/, '');
        key = k.replace(/[\s._-]+/g, ' ').trim();
      }
      res = { solo: !key, ver, explicit, op, dm, key };
    }
    if (attParseCache.size > 2000) attParseCache.clear();
    attParseCache.set(ck, res);
    return res;
  }
  function attDisplayBase(name) {
    return name.replace(ATT_RE.ext, '')
      .replace(ATT_RE.dm, '$1').replace(ATT_RE.ver, '$1').replace(ATT_RE.op, '$1')
      .replace(/[\s._-]+$/, '').replace(/^[\s._-]+/, '') || name;
  }
  function attTagText(p) {
    const parts = [`v${p.ver}`];
    if (p.op != null) parts.push(`OP${p.op}`);
    if (p.dm) parts.push('dm');
    return parts.join(' · ');
  }
  function attLiInfo(li) {
    const ref = attachmentRef(li);
    if (!ref) return null;
    const t = li.querySelector('.attachment-date time[datetime], time[datetime]');
    const ts = t ? Date.parse(t.getAttribute('datetime')) : NaN;
    const thumbA = li.querySelector('.attachment-thumb a[title]');
    const title = thumbA ? thumbA.getAttribute('title') || '' : '';
    const author = title.includes(' - ') ? title.split(' - ').pop().trim() : '';
    return { li, id: ref.id, name: ref.file, t: Number.isFinite(ts) ? ts : 0, author };
  }
  function attAllLis(list) {
    return Array.from(list.querySelectorAll('li.attachment-content'));
  }
  // ordem original do Jira, preservada mesmo depois de mover os <li>
  function attEnsureOrder(list) {
    let max = -1;
    const lis = attAllLis(list);
    lis.forEach((li) => { const o = Number(li.dataset.uhubOrd); if (Number.isFinite(o) && li.dataset.uhubOrd !== '') max = Math.max(max, o); });
    lis.forEach((li) => { if (li.dataset.uhubOrd === undefined || li.dataset.uhubOrd === '') li.dataset.uhubOrd = String(++max); });
    return lis.sort((a, b) => Number(a.dataset.uhubOrd) - Number(b.dataset.uhubOrd));
  }
  function attSortItems(list) {
    return list.sort((a, b) => ((a.p.op ?? 0) - (b.p.op ?? 0)) || (Number(a.p.dm) - Number(b.p.dm)) || (a.t - b.t) || a.name.localeCompare(b.name));
  }
  function attMkVlist(items) {
    const vers = new Map();
    items.forEach((it) => { if (!vers.has(it.p.ver)) vers.set(it.p.ver, []); vers.get(it.p.ver).push(it); });
    return Array.from(vers.keys()).sort((a, b) => a - b).map((v) => ({ v, items: attSortItems(vers.get(v)) }));
  }
  // Palavras relevantes do nome do anexo (para associar ZIP com vN apenas a arquivos relacionados)
  const ATT_STOP_WORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'na', 'no', 'nas', 'nos', 'para', 'pra', 'pro', 'com', 'sem', 'por', 'um', 'uma', 'uns', 'umas', 'o', 'a', 'os', 'as', 'ao', 'aos']);
  function attRelevantWords(name) {
    let s = String(name || '').replace(ATT_RE.ext, '');
    s = s.replace(ATT_RE.dm, '$1').replace(ATT_RE.ver, '$1').replace(ATT_RE.op, '$1');
    s = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    s = s.replace(/\(\d{1,2}\)/g, ' ').replace(ATT_RE.words, ' ');
    const out = new Set();
    for (const raw of s.split(/[\s_-]+/)) {
      const w = raw.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
      if (w.length >= 2 && !/^\d{1,2}$/.test(w) && !ATT_STOP_WORDS.has(w)) out.add(w);
    }
    return out;
  }
  function attCommonWordCount(wordsA, wordsB) {
    let n = 0;
    wordsA.forEach((w) => { if (wordsB.has(w)) n += 1; });
    return n;
  }
  // Pacote (1B): um ZIP com vN explicito (N >= 2) absorve anexos nao colados com versao <= N que tenham
  // vN explicito OU 2 ou mais palavras relevantes em comum com o nome do ZIP. Prints colados nunca entram.
  function attBuildPackages(infos, groupOf) {
    const zips = infos
      .filter((it) => !it.p.solo && it.p.explicit && it.p.ver >= 2 && ATT_RE.archive.test(it.name))
      .sort((a, b) => (b.p.ver - a.p.ver) || (b.t - a.t));
    if (!zips.length) return;
    const nonSolo = infos.filter((it) => !it.p.solo);
    const maxAll = nonSolo.length ? Math.max(...nonSolo.map((it) => it.p.ver)) : 0;
    const wordsById = new Map(nonSolo.map((it) => [it.id, attRelevantWords(it.name)]));
    zips.forEach((top) => {
      if (groupOf.has(top.id)) return;
      const N = top.p.ver;
      const topWords = wordsById.get(top.id) || new Set();
      const members = nonSolo.filter((it) => {
        if (groupOf.has(it.id) || it.p.ver > N) return false;
        if (it.id === top.id || (!ATT_RE.archive.test(it.name) && it.p.explicit)) return true;
        return attCommonWordCount(topWords, wordsById.get(it.id) || new Set()) >= 2;
      });
      if (members.length < 2 || !members.some((it) => it.p.ver < N)) return;
      const pkg = { key: `pkg:${top.id}`, title: attDisplayBase(top.name), vlist: attMkVlist(members), pkg: true, isCurrent: maxAll <= N };
      members.forEach((it) => groupOf.set(it.id, pkg));
    });
  }
  function attBuildGroups(infos, sens) {
    infos.forEach((it) => { it.p = parseAttName(it.name, sens); });
    const groupOf = new Map();
    attBuildPackages(infos, groupOf);
    const map = new Map();
    infos.forEach((it) => {
      if (it.p.solo || groupOf.has(it.id)) return;
      if (!map.has(it.p.key)) map.set(it.p.key, []);
      map.get(it.p.key).push(it);
    });
    map.forEach((items, key) => {
      const vlist = attMkVlist(items);
      if (vlist.length < 2) return;
      const g = { key, title: attDisplayBase(items[0].name), vlist, isCurrent: true };
      items.forEach((it) => groupOf.set(it.id, g));
    });
    return groupOf;
  }
  const attGroupOpen = new Set();
  let attGroupSig = '';
  function attUnwrapAll(list) {
    const lis = attEnsureOrder(list);
    list.querySelectorAll('.uhub-att-vtag').forEach((n) => n.remove());
    lis.forEach((li) => { li.classList.remove('uhub-att-stackfx', 'uhub-att-older'); list.appendChild(li); });
    list.querySelectorAll(':scope > li.uhub-attg').forEach((w) => w.remove());
  }
  function applyAttachmentGrouping() {
    const list = gid('attachment_thumbnails');
    if (!list) return;
    const mode = 'off';
    const sens = prefs.attSens;
    const lis = attEnsureOrder(list);
    const infos = lis.map(attLiInfo).filter(Boolean);
    const groupOf = mode === 'off' ? new Map() : attBuildGroups(infos, sens);
    const wrapped = list.querySelector(':scope > li.uhub-attg');
    const sig = [mode, sens, infos.map((i) => `${i.id}:${i.li.dataset.uhubOrd}`).join(','),
      Array.from(attGroupOpen).join('|')].join('\u0001');
    if (!groupOf.size && !wrapped) {
      list.querySelectorAll('.uhub-att-vtag').forEach((n) => n.remove());
      attGroupSig = sig;
      return;
    }
    const intact = infos.every((i) => (i.li.parentElement === list) === !groupOf.has(i.id));
    if (sig === attGroupSig && intact && (!groupOf.size || wrapped)) return;
    attGroupSig = sig;
    attUnwrapAll(list);
    if (!groupOf.size) return;
    const done = new Set();
    const byId = new Map(infos.map((i) => [i.id, i]));
    infos.forEach((it) => {
      const g = groupOf.get(it.id);
      if (!g) { list.appendChild(it.li); return; }
      if (done.has(g)) return;
      done.add(g);
      list.appendChild(mode === 'frame' ? attRenderFrame(g) : attRenderStack(g));
    });
    groupOf.forEach((g, id) => {
      const it = byId.get(id);
      const thumb = it && it.li.querySelector('.attachment-thumb');
      if (!thumb) return;
      const tag = mk('span');
      tag.className = 'uhub-att-vtag';
      tag.textContent = attTagText(it.p);
      thumb.appendChild(tag);
    });
  }
  function attMkRow(items, cls) {
    const row = mk('div');
    row.className = `uhub-attg-row${cls ? ` ${cls}` : ''}`;
    items.forEach((it) => row.appendChild(it.li));
    return row;
  }
  function attRenderStack(g) {
    const w = mk('li');
    w.className = 'uhub-attg uhub-attg-stack';
    const last = g.vlist[g.vlist.length - 1];
    const older = g.vlist.slice(0, -1);
    const open = attGroupOpen.has(g.key);
    const label = mk('span');
    label.className = 'uhub-attg-label uhub-attg-cur';
    label.textContent = g.isCurrent ? `v${last.v} · atual` : `v${last.v}`;
    label.title = g.title;
    w.appendChild(label);
    const cur = attMkRow(last.items, 'uhub-attg-current');
    if (last.items[0]) last.items[0].li.classList.add('uhub-att-stackfx');
    w.appendChild(cur);
    const nOld = older.reduce((a, v) => a + v.items.length, 0);
    const chip = mk('button');
    chip.type = 'button';
    chip.className = 'uhub-attg-chip';
    chip.setAttribute('aria-expanded', String(open));
    chip.textContent = `${open ? '▾' : '▸'} ${older.map((v) => `v${v.v}`).join(', ')} · ${nOld} arquivo${nOld > 1 ? 's' : ''}`;
    chip.title = open ? 'Ocultar versões anteriores' : 'Mostrar versões anteriores';
    chip.dataset.g = g.key;
    w.appendChild(chip);
    const old = attMkRow(older.flatMap((v) => v.items), 'uhub-attg-older');
    older.forEach((v) => v.items.forEach((it) => it.li.classList.add('uhub-att-older')));
    if (!open) old.hidden = true;
    w.appendChild(old);
    return w;
  }
  function attRenderFrame(g) {
    const w = mk('li');
    w.className = 'uhub-attg uhub-attg-frame';
    const head = mk('div');
    head.className = 'uhub-attg-head';
    const t = mk('strong');
    t.textContent = g.title;
    const n = mk('span');
    n.textContent = `${g.vlist.length} versões`;
    head.appendChild(t);
    head.appendChild(n);
    w.appendChild(head);
    const vers = mk('div');
    vers.className = 'uhub-attg-vers';
    const maxV = g.vlist[g.vlist.length - 1].v;
    g.vlist.forEach((v) => {
      const box = mk('div');
      box.className = 'uhub-attg-ver';
      const lb = mk('span');
      const isCur = v.v === maxV && g.isCurrent;
      lb.className = `uhub-attg-label${isCur ? ' uhub-attg-cur' : ''}`;
      lb.textContent = isCur ? `v${v.v} · atual` : `v${v.v}`;
      box.appendChild(lb);
      box.appendChild(attMkRow(v.items));
      vers.appendChild(box);
    });
    w.appendChild(vers);
    return w;
  }
  // ---------- Selo "novo" (desde a sua ultima visita a esta issue) ----------
  const ATT_SEEN_KEY = 'uhub-att-seen';
  const attNewState = { key: '', known: null, fresh: new Set() };
  function myFullName() {
    const m = q1('meta[name="ajs-remote-user-fullname"]');
    return m && m.content ? m.content.trim().toLowerCase() : '';
  }
  function applyAttachmentNewBadges() {
    const list = gid('attachment_thumbnails');
    const key = state.issueKey || getIssueKey();
    if (!list || !key || !attOn()) return;
    const infos = attAllLis(list).map(attLiInfo).filter(Boolean);
    if (attNewState.key !== key) {
      let store = {};
      try { store = JSON.parse(GM_getValue(ATT_SEEN_KEY, '{}')) || {}; } catch (e) { store = {}; }
      const rec = store[key];
      attNewState.key = key;
      attNewState.saved = false;
      attNewState.fresh = new Set();
      attNewState.known = new Set(rec && Array.isArray(rec.ids) ? rec.ids : infos.map((i) => i.id));
    }
    const me = myFullName();
    let changed = false;
    infos.forEach((i) => {
      if (!attNewState.known.has(i.id)) {
        attNewState.known.add(i.id);
        changed = true;
        if (!me || i.author.toLowerCase() !== me) attNewState.fresh.add(i.id);
      }
    });
    if (changed || !attNewState.saved) {
      attNewState.saved = true;
      try {
        const store = JSON.parse(GM_getValue(ATT_SEEN_KEY, '{}')) || {};
        const prev = store[key] && Array.isArray(store[key].ids) ? store[key].ids : [];
        store[key] = { ids: Array.from(new Set(prev.concat(Array.from(attNewState.known)))).slice(-400), at: Date.now() };
        const keys = Object.keys(store);
        if (keys.length > 300) keys.sort((a, b) => (store[a].at || 0) - (store[b].at || 0)).slice(0, keys.length - 300).forEach((k) => delete store[k]);
        GM_setValue(ATT_SEEN_KEY, JSON.stringify(store));
      } catch {}
    }
    infos.forEach((i) => {
      const thumb = i.li.querySelector('.attachment-thumb');
      if (!thumb) return;
      const has = thumb.querySelector(':scope > .uhub-att-new');
      if (attNewState.fresh.has(i.id)) {
        if (!has) {
          const b = mk('span');
          b.className = 'uhub-att-new';
          b.textContent = 'novo';
          b.title = 'Adicionado desde a sua última visita';
          thumb.appendChild(b);
        }
      } else if (has) has.remove();
    });
  }
  // ---------- Previa ao passar o mouse em links de anexo (clique na imagem abre no Visualizador Beta) ----------
  const ATT_IMG_EXT = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;
  const attPv = { timer: 0, hideTimer: 0, link: null, el: null, imageId: '', imageFile: '' };
  function attPvEl() {
    if (attPv.el && attPv.el.isConnected) return attPv.el;
    const el = mk('div');
    el.id = 'uhub-att-pv';
    el.setAttribute('role', 'tooltip');
    el.hidden = true;
    el.innerHTML = '<div class="pv-img"><img alt=""></div><div class="pv-meta"><span class="pv-name"></span><span class="pv-size"></span></div>';
    const pvImgBox = el.querySelector('.pv-img');
    el.querySelector('img').addEventListener('error', () => {
      el.classList.add('pv-noimg');
      el.classList.remove('pv-clickable');
      if (!el.dataset.hasMeta) attPvHide();
    });
    el.querySelector('img').addEventListener('load', () => attPvPlace());
    el.addEventListener('mouseenter', () => {
      clearTimeout(attPv.hideTimer);
    });
    el.addEventListener('mouseleave', () => {
      clearTimeout(attPv.hideTimer);
      attPv.hideTimer = setTimeout(() => {
        if (!attPv.link || !attPv.link.matches(':hover')) attPvHide();
      }, 120);
    });
    pvImgBox.addEventListener('click', (ev) => {
      if (!prefs.betaViewer || !attPv.imageId) return;
      ev.preventDefault();
      ev.stopPropagation();
      const targetId = attPv.imageId;
      const targetFile = attPv.imageFile;
      attPvHide();
      openBetaViewer(targetId, targetFile);
    });
    document.body.appendChild(el);
    attPv.el = el;
    return el;
  }
  function attPvTarget(node) {
    const a = node && node.closest ? node.closest('a[href*="/secure/attachment/"]') : null;
    if (!a || a.querySelector('img:not(.rendericon)')) return null;
    if (a.closest('#attachment_thumbnails, #uhub-att-pv, #attachmentmodule_heading')) return null;
    return /\/secure\/attachment\/\d+\//.test(a.getAttribute('href') || '') ? a : null;
  }
  function attPvShow(a) {
    clearTimeout(attPv.hideTimer);
    const m = /\/secure\/attachment\/(\d+)\/([^?#]*)/.exec(a.getAttribute('href') || '');
    if (!m) return;
    const id = m[1];
    let file = '';
    try { file = decodeURIComponent(m[2]); } catch (e) { file = m[2]; }
    file = file.replace(new RegExp(`^${id}_`), '');
    const lis = Array.from(qa('#attachment_thumbnails li.attachment-content'));
    const li = lis.find((x) => { const r = attachmentRef(x); return r && r.id === id; })
      || lis.reverse().find((x) => { const r = attachmentRef(x); return r && r.file === file; });
    const tileImg = li && li.querySelector('img.attachment-thumb-img');
    let src = tileImg ? (tileImg.currentSrc || tileImg.getAttribute('src')) : '';
    if (!src && ATT_IMG_EXT.test(file)) src = `${location.origin}${(q1('meta[name="ajs-context-path"]') || {}).content || ''}/secure/thumbnail/${id}/_thumb_${id}.png`;
    const sizeEl = li && li.querySelector('.attachment-size');
    if (!src && !li) return;
    const ref = li ? attachmentRef(li) : null;
    const isImg = !!(src && ((li && isImageAttachmentLi(li, ref)) || ATT_IMG_EXT.test(file)));
    const resolvedId = (ref && ref.id) || id;
    const resolvedFile = file || (ref && ref.file) || '';
    const el = attPvEl();
    el.classList.toggle('pv-noimg', !src);
    const canInspect = !!(prefs.betaViewer && isImg && resolvedId);
    el.classList.toggle('pv-clickable', canInspect);
    const pvImgBox = el.querySelector('.pv-img');
    if (pvImgBox) pvImgBox.title = canInspect ? `Clique para abrir ${resolvedFile} no visualizador 1:1` : '';
    el.dataset.hasMeta = '1';
    const img = el.querySelector('img');
    if (src && img.getAttribute('src') !== src) img.setAttribute('src', src);
    el.querySelector('.pv-name').textContent = resolvedFile;
    el.querySelector('.pv-size').textContent = sizeEl ? cleanText(sizeEl.textContent) : '';
    attPv.link = a;
    attPv.imageId = canInspect ? resolvedId : '';
    attPv.imageFile = canInspect ? resolvedFile : '';
    el.hidden = false;
    attPvPlace();
  }
  function attPvPlace() {
    const el = attPv.el;
    const a = attPv.link;
    if (!el || el.hidden || !a || !a.isConnected) return;
    // link dentro do editor (iframe): soma a posicao do iframe na pagina
    const r0 = a.getBoundingClientRect();
    const fe = a.ownerDocument !== document && a.ownerDocument.defaultView && a.ownerDocument.defaultView.frameElement;
    const fr = fe ? fe.getBoundingClientRect() : { left: 0, top: 0 };
    const r = { left: r0.left + fr.left, top: r0.top + fr.top, bottom: r0.bottom + fr.top };
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    let top = r.bottom + 8;
    if (top + h > vh - 8 && r.top - 8 - h >= 8) top = r.top - 8 - h;
    const left = Math.max(8, Math.min(r.left, vw - w - 8));
    el.style.top = `${Math.round(Math.max(8, top))}px`;
    el.style.left = `${Math.round(left)}px`;
  }
  function attPvHide() {
    clearTimeout(attPv.timer);
    clearTimeout(attPv.hideTimer);
    attPv.link = null;
    attPv.imageId = '';
    attPv.imageFile = '';
    if (attPv.el) {
      attPv.el.hidden = true;
      attPv.el.classList.remove('pv-clickable');
    }
  }
  function onAttPvOver(ev) {
    try {
      if (ev.target && ev.target.closest && ev.target.closest('#uhub-beta-viewer')) return;
    } catch (e) { diag({ where: 'attpv-viewer', error: String(e && (e.stack || e.message) || e).slice(0, 500) }); }
    if (!attOn()) return;
    const a = attPvTarget(ev.target);
    if (!a) return;
    clearTimeout(attPv.hideTimer);
    if (attPv.link === a && attPv.el && !attPv.el.hidden) return;
    clearTimeout(attPv.timer);
    attPv.timer = setTimeout(() => { if (a.matches(':hover')) attPvShow(a); }, 150);
  }
  function onAttPvOut(ev) {
    const a = attPvTarget(ev.target);
    if (!a) return;
    if (ev.relatedTarget && (a.contains(ev.relatedTarget) || (attPv.el && attPv.el.contains(ev.relatedTarget)))) return;
    clearTimeout(attPv.timer);
    clearTimeout(attPv.hideTimer);
    attPv.hideTimer = setTimeout(() => {
      if (attPv.el && attPv.el.matches(':hover')) return;
      attPvHide();
    }, 150);
  }
  let attPvBound = false;
  // Previa tambem no comentario sendo escrito: o editor visual e um iframe e os eventos de mouse dele nao
  // chegam a pagina, entao os mesmos ouvintes sao ligados no documento do editor (e de novo se ele recarregar).
  function bindEditorPreview() {
    qa('#addcomment iframe').forEach((f) => {
      if (!f.__uhubPvLoad) { f.__uhubPvLoad = true; f.addEventListener('load', bindEditorPreview); }
      let d = null;
      try { d = f.contentDocument; } catch {}
      // marca no <body>: se o editor reescrever o documento (document.open), os ouvintes somem e o body e novo
      if (!d || !d.body || d.body.__uhubPv) return;
      d.body.__uhubPv = true;
      d.addEventListener('mouseover', onAttPvOver, true);
      d.addEventListener('mouseout', onAttPvOut, true);
      ['scroll', 'mousedown', 'keydown'].forEach((t) => d.addEventListener(t, () => { if (attPv.link) attPvHide(); }, true));
    });
  }
  function bindAttachmentPreview() {
    if (attPvBound) return;
    attPvBound = true;
    document.addEventListener('mouseover', onAttPvOver, true);
    document.addEventListener('mouseout', onAttPvOut, true);
    ['scroll', 'keydown', 'blur'].forEach((t) => window.addEventListener(t, () => { if (attPv.link) attPvHide(); }, true));
    window.addEventListener('mousedown', (ev) => {
      if (ev.target && ev.target.closest && ev.target.closest('#uhub-att-pv')) return;
      if (attPv.link) attPvHide();
    }, true);
  }
  // ---------- Lembrete de prazo ---------- Guarda o "Ficar pronto" das issues Internal Review que voce abriu e
  // avisa por notificacao na vespera e no dia, a partir do horario escolhido (padrao 08:00). Funciona com
  // qualquer issue do Jira aberta numa aba; antes de avisar, confere no Jira se o prazo mudou ou se ja foi
  // concluida.
  const DUE_TRACK_KEY = 'uhub-due-track';
  let dueTrackLast = '';
  function readDueTrack() {
    try { return JSON.parse(GM_getValue(DUE_TRACK_KEY, '{}')) || {}; } catch (e) { return {}; }
  }
  function writeDueTrack(mutate) {
    const all = readDueTrack();
    mutate(all);
    Object.keys(all).forEach((k) => { const d = dueDayDiff(all[k] && all[k].due); if (d === null || d < -2) delete all[k]; });
    const keys = Object.keys(all);
    if (keys.length > 150) keys.sort((a, b) => (all[a].at || 0) - (all[b].at || 0)).slice(0, keys.length - 150).forEach((k) => delete all[k]);
    GM_setValue(DUE_TRACK_KEY, JSON.stringify(all));
  }
  function dueDayDiff(iso, now = new Date()) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    if (!m) return null;
    const due = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((due - today) / 86400000);
  }
  // vespera, dia, e um aviso unico de vencido (no 1o ou 2o dia apos o prazo)
  function dueKind(d) {
    if (d === 1) return 'd1';
    if (d === 0) return 'd0';
    if (d === -1 || d === -2) return 'late';
    return null;
  }
  function dueShort(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? `${m[3]}/${m[2]}` : '';
  }
  // Chamado a cada passagem do layout (barato: so grava quando muda)
  function trackDueDate() {
    if (!state.applied) return;
    const key = state.issueKey || getIssueKey();
    if (!key) return;
    const t = q1('#due-date time[datetime]');
    const due = t ? (/^(\d{4}-\d{2}-\d{2})/.exec(t.getAttribute('datetime') || '') || [])[1] || '' : '';
    const final = issueIsFinal();
    const summary = summaryText().slice(0, 160);
    const sig = `${key}|${due}|${final}|${summary}`;
    if (sig === dueTrackLast) return;
    dueTrackLast = sig;
    writeDueTrack((all) => {
      if (!due || final) delete all[key];
      else all[key] = { due, summary, at: Date.now() };
    });
  }
  function notifiedHas(id) {
    try { return (JSON.parse(GM_getValue('uhub-notified-ids', '[]')) || []).includes(id); } catch (e) { return false; }
  }
  async function fetchDueInfo(key) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 6000) : null;
    try {
      const res = await fetch(`${jiraBaseUrl()}/rest/api/2/issue/${encodeURIComponent(key)}?fields=duedate,status,summary`, {
        credentials: 'same-origin', headers: { Accept: 'application/json' }, signal: ctrl ? ctrl.signal : undefined,
      });
      if (res.status === 404) {
        let j = null;
        try { j = await res.json(); } catch (e) { j = null; }
        return j && Array.isArray(j.errorMessages) && j.errorMessages.length ? { gone: true } : null;
      }
      if (!res.ok) return null;
      const j = await res.json();
      const f = (j && j.fields) || {};
      const st = f.status || {};
      const cat = st.statusCategory && st.statusCategory.key;
      return {
        due: f.duedate || '',
        final: cat === 'done' || (!!st.name && FINAL_STATUS_RE.test(String(st.name).trim())),
        summary: f.summary || '',
        hasDueField: Object.prototype.hasOwnProperty.call(f, 'duedate'),
      };
    } catch (e) {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  function openIssue(key) {
    if ((state.issueKey || getIssueKey()) === key) { try { window.focus(); } catch {} return; }
    const url = `${jiraBaseUrl()}/browse/${encodeURIComponent(key)}`;
    try {
      if (typeof GM_openInTab === 'function') { GM_openInTab(url, { active: true, insert: true }); return; }
    } catch {}
    window.open(url, '_blank', 'noopener');
  }
  let dueTickBusy = false;
  async function dueReminderTick() {
    if (dueTickBusy || !prefs.notifyEnabled || !prefs.dueReminder) return;
    const now = new Date();
    if (now.getHours() < prefs.dueHour) return;
    const all = readDueTrack();
    const cand = [];
    Object.keys(all).forEach((key) => {
      if (notifIsMuted(key)) return;
      const e = all[key] || {};
      const d = dueDayDiff(e.due, now);
      const kind = dueKind(d);
      if (!kind) return;
      const id = `due:${key}:${e.due}:${kind}`;
      if (!notifiedHas(id)) cand.push({ key, due: e.due, summary: e.summary || key, kind, id, d });
    });
    if (!cand.length) return;
    const quiet = tabIsActive() && !prefs.notifyWhenFocused;
    dueTickBusy = true;
    try {
      const ready = [];
      for (const c of cand) {
        const info = await fetchDueInfo(c.key);
        if (info && (info.gone || info.final || (info.hasDueField && !info.due))) {
          writeDueTrack((a) => { delete a[c.key]; });
          continue;
        }
        if (info && info.due && info.due !== c.due) {
          writeDueTrack((a) => { if (a[c.key]) { a[c.key].due = info.due; a[c.key].at = Date.now(); } });
          const d = dueDayDiff(info.due, now);
          const kind = dueKind(d);
          if (!kind) continue;
          c.due = info.due;
          c.kind = kind;
          c.d = d;
          c.id = `due:${c.key}:${c.due}:${kind}`;
          if (notifiedHas(c.id)) continue;
        }
        if (!info) continue;
        if (info.summary) c.summary = info.summary;
        const g = await notifGate(c.key);
        if (!g || !g.ok) {
          if (g && g.final) writeDueTrack((a) => { delete a[c.key]; });
          notifSkip(c.key, g && g.why);
          continue;
        }
        if (claimNotification(c.id)) ready.push(c);
      }
      if (!ready.length) return;
      const label = (c) => {
        if (c.kind === 'late') return `vencido ${c.d === -1 ? 'ontem' : `há ${-c.d} dias`} (${dueShort(c.due)})`;
        return c.kind === 'd0' ? `hoje (${dueShort(c.due)})` : `amanhã (${dueShort(c.due)})`;
      };
      try {
        ready.forEach((c) => {
          const sm = String(c.summary || c.key);
          ncAdd({ id: c.id, key: c.key, title: sm.length > 120 ? `${sm.slice(0, 119)}…` : sm, kind: 'due', text: `⏰ Prazo ${label(c)} · ${c.key}` });
        });
      } catch (e) { ncLog(e); }
      if (quiet) {
        // aba ativa: sem aviso do sistema; o registro na central ja foi feito acima
      } else if (ready.length === 1) {
        const c = ready[0];
        const title = c.summary.length > 120 ? `${c.summary.slice(0, 119)}…` : c.summary;
        sendSystemNotification(title, `⏰ Prazo ${label(c)} · ${c.key}`, () => openIssue(c.key));
      } else {
        const late = ready.filter((c) => c.kind === 'late').map((c) => c.key);
        const today = ready.filter((c) => c.kind === 'd0').map((c) => c.key);
        const tomorrow = ready.filter((c) => c.kind === 'd1').map((c) => c.key);
        const lines = [];
        if (late.length) lines.push(`Vencidos: ${late.join(', ')}`);
        if (today.length) lines.push(`Hoje: ${today.join(', ')}`);
        if (tomorrow.length) lines.push(`Amanhã: ${tomorrow.join(', ')}`);
        const first = ready.find((c) => c.kind === 'late') || ready.find((c) => c.kind === 'd0') || ready[0];
        sendSystemNotification(`⏰ ${ready.length} prazos`, lines.join(' · '), () => openIssue(first.key));
      }
      try { diag({ kind: 'due-reminder', sent: ready.map((c) => c.id) }); } catch {}
    } finally {
      dueTickBusy = false;
    }
  }
  // ---------- Modo revisao ---------- Esconde descricao, detalhes e metadados: ficam so os anexos (maiores) e
  // os comentarios. Nada e removido do DOM (so CSS), entao sair volta tudo exatamente como estava. Esc tambem
  // sai.
  function reviewOn() { return document.documentElement.classList.contains('uhub-review'); }
  // Tamanho no modo revisao: automatico (~3 por linha) ate voce mexer no controle de tamanho durante a revisao;
  // dai vale o seu (guardado so para o modo revisao). O botao de voltar retorna ao automatico.
  const REVIEW_SIZE_KEY = 'reviewAttSize';
  function reviewUserSize() {
    const v = Number(GM_getValue(REVIEW_SIZE_KEY, 0)) || 0;
    return v ? Math.max(LIMITS.attSize.min, Math.min(LIMITS.attSize.max, Math.round(v))) : 0;
  }
  function setReviewAttSize(v) {
    GM_setValue(REVIEW_SIZE_KEY, v ? Math.round(v) : 0);
    applyReviewSize();
    syncAttachmentControls();
  }
  function reviewTileSize() {
    const user = reviewUserSize();
    if (user) return user;
    const list = gid('attachment_thumbnails') || gid('attachmentmodule');
    const w = list ? list.getBoundingClientRect().width : 0;
    if (!w) return Math.max(settings.attSize, 360);
    const per = Math.floor((w - 14 * 2) / 3);
    return Math.round(Math.max(settings.attSize, Math.min(600, Math.max(320, per))));
  }
  function effectiveAttSize() {
    return parseFloat(document.documentElement.style.getPropertyValue('--uhub-att-w')) || settings.attSize;
  }
  function applyReviewSize() {
    if (!reviewOn()) return;
    const want = `${reviewTileSize()}px`;
    const root = document.documentElement;
    if (root.style.getPropertyValue('--uhub-att-w-review') !== want) {
      root.style.setProperty('--uhub-att-w-review', want);
      refreshAllTileResolutions();
    }
  }
  function setReviewMode(on) {
    const root = document.documentElement;
    if (on === reviewOn()) { syncReviewButton(); return; }
    if (on && !state.applied) return;
    const sa = gid('uhub-sidebar-scroll');
    const keepScroll = sa ? sa.scrollTop : 0;
    root.classList.toggle('uhub-review', on);
    if (on) {
      applyReviewSize();
      const am = gid('attachmentmodule');
      if (am) {
        if (am.classList.contains('collapsed')) { const t = am.querySelector('.toggle-title'); if (t) t.click(); }
        window.scrollTo({ top: 0 });
      }
    } else {
      root.style.removeProperty('--uhub-att-w-review');
      refreshAllTileResolutions();
    }
    if (sa) sa.scrollTop = keepScroll;
    measureEdgeFix();
    syncReviewButton();
    syncReviewMeta();
    syncAttachmentControls();
  }
  function syncReviewButton() {
    const b = gid('uhub-review-btn');
    if (!b) return;
    const on = reviewOn();
    b.classList.toggle('uhub-active', on);
    b.setAttribute('aria-pressed', String(on));
    const t = on ? 'Sair do modo revisão (Esc)' : 'Modo revisão: só os anexos (grandes) e os comentários';
    if (b.title !== t) b.title = t;
    const li = b.closest('li');
    if (li) li.hidden = !state.applied;
    syncReviewChip();
  }
  // Etiqueta "Modo revisão · Sair" ao lado do titulo Anexos (deixa claro por que o resto sumiu e como voltar)
  function syncReviewChip() {
    const h3 = q1('#attachmentmodule_heading h3');
    let chip = gid('uhub-review-chip');
    if (!reviewOn() || !h3) { if (chip) chip.remove(); return; }
    if (!chip) {
      chip = mk('button');
      chip.type = 'button';
      chip.id = 'uhub-review-chip';
      chip.title = 'Sair do modo revisão (Esc)';
      chip.innerHTML = '<span>Modo revisão</span><svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
      chip.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); setReviewMode(false); });
      ['pointerdown', 'mousedown'].forEach((t) => chip.addEventListener(t, (ev) => ev.stopPropagation()));
    }
    if (chip.parentElement !== h3.parentElement || chip.previousElementSibling !== h3) h3.after(chip);
    placeReviewChip();
  }
  // O rotulo "Anexos" do Jira e posicionado de forma absoluta (o <h3> quase nao ocupa largura); a etiqueta mede
  // onde o rotulo termina e fica 12px depois dele, centralizada na mesma linha.
  function placeReviewChip() {
    const chip = gid('uhub-review-chip');
    const h3 = q1('#attachmentmodule_heading h3');
    if (!chip || !h3 || !reviewOn()) return;
    const lbl = h3.querySelector('.aui-toggle-header-button-label') || h3.querySelector('button') || h3;
    const lr = lbl.getBoundingClientRect();
    const cr = chip.getBoundingClientRect();
    if (!lr.width || !cr.width) return;
    const curMl = parseFloat(chip.style.marginLeft) || parseFloat(getComputedStyle(chip).marginLeft) || 0;
    const ml = Math.max(10, Math.round(lr.right - (cr.left - curMl) + 12));
    if (chip.style.marginLeft !== `${ml}px`) chip.style.marginLeft = `${ml}px`;
    const curDy = parseFloat(chip.style.getPropertyValue('--uhub-chip-dy')) || 0;
    const dy = Math.round(((lr.top + lr.height / 2) - (cr.top + cr.height / 2) + curDy) * 2) / 2;
    if (Math.abs(dy - curDy) >= 0.5) chip.style.setProperty('--uhub-chip-dy', `${Math.max(-8, Math.min(8, dy))}px`);
  }
  try { document.fonts.ready.then(() => { try { placeReviewChip(); } catch {} }); } catch {}
  // ---------- Modo revisao: faixa com Prioridade, Responsavel, Solicitante e Ficar pronto (copias so de
  // leitura, atualizadas quando o Jira muda) ----------
  const REVIEW_META_FIELDS = [
    { sel: '#assignee-val', label: 'Responsável', key: 'assignee' },
    { sel: '#reporter-val', label: 'Solicitante', key: 'reporter' },
    { sel: '#priority-val', label: 'Prioridade', key: 'priority' },
    { sel: '#due-date', label: 'Ficar pronto', key: 'due' },
  ];
  // onde o campo morava (li de Detalhes, ou dt+dd de Pessoas/Datas): fica oculto enquanto o campo esta na barra
  function rmSrcBoxes(el) {
    const li = el.closest('li.item');
    if (li) return [li];
    const dd = el.closest('dd');
    if (!dd) return [];
    const dt = dd.previousElementSibling;
    return dt && dt.tagName === 'DT' ? [dt, dd] : [dd];
  }
  function reviewFieldLabel(src, fallback) {
    let t = '';
    const wrap = src.closest('.wrap');
    const strong = wrap && wrap.querySelector('strong.name');
    if (strong) t = strong.textContent;
    else {
      const dd = src.closest('dd');
      const dt = dd && dd.previousElementSibling && dd.previousElementSibling.tagName === 'DT' ? dd.previousElementSibling : null;
      if (dt) t = dt.textContent;
    }
    t = cleanText(t).replace(/:\s*$/, '');
    return t || fallback;
  }
  const ICON_META_INFO = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="5.1" r="0.95" fill="currentColor"/><path d="M8 7.5v4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  function metaPopoverOpen() {
    return document.documentElement.classList.contains('uhub-meta-open');
  }
  function positionMetaPopover() {
    const btn = gid('uhub-meta-info-btn');
    const root = document.documentElement;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const top = Math.max(8, Math.round(r.bottom + 6));
    const right = Math.max(8, Math.round(window.innerWidth - r.right));
    root.style.setProperty('--uhub-mp-top', `${top}px`);
    root.style.setProperty('--uhub-mp-right', `${right}px`);
  }
  function expandMetaPopoverModules() {
    const sb = gid('viewissuesidebar');
    if (!sb) return;
    sb.querySelectorAll('.module.toggle-wrap.collapsed').forEach((mod) => {
      if (getComputedStyle(mod).display === 'none') return;
      mod.classList.remove('collapsed');
      const btn = mod.querySelector(':scope > .mod-header .toggle-title');
      if (btn) btn.setAttribute('aria-expanded', 'true');
    });
    if (!sb.dataset.uhubNoToggle) {
      sb.dataset.uhubNoToggle = '1';
      sb.addEventListener('click', (ev) => {
        if (!metaPopoverOpen()) return;
        const trig = ev.target && ev.target.closest ? ev.target.closest('.mod-header .toggle-title, .mod-header h3') : null;
        if (trig) {
          ev.preventDefault();
          ev.stopPropagation();
          ev.stopImmediatePropagation();
        }
      }, true);
    }
  }
  function toggleMetaPopover(force) {
    const sb = gid('viewissuesidebar');
    const shouldOpen = !!(sb && state.applied && (force !== undefined ? force : !metaPopoverOpen()));
    if (shouldOpen) {
      toggleSettingsPanel(false);
      toggleNotifyPopover(false);
      expandMetaPopoverModules();
      positionMetaPopover();
    }
    document.documentElement.classList.toggle('uhub-meta-open', shouldOpen);
    const btn = gid('uhub-meta-info-btn');
    if (btn) {
      btn.classList.toggle('uhub-active', shouldOpen);
      btn.setAttribute('aria-expanded', String(shouldOpen));
    }
  }
  // Os campos REAIS do Jira vao para a faixa (edicao e menus continuam
  // funcionando) e voltam ao lugar ao sair. Se o Jira redesenhar o campo,
  // a versao nova substitui a antiga (nunca ha dois com o mesmo id).
  const rmHome = {};
  function rmRestore(strip) {
    REVIEW_META_FIELDS.forEach((f) => {
      const el = strip.querySelector(f.sel);
      const ph = rmHome[f.key];
      delete rmHome[f.key];
      if (ph && ph.parentElement) rmSrcBoxes(ph.parentElement).forEach((b) => b.classList.remove('uhub-moved'));
      if (el) {
        if (ph && ph.isConnected && ![...qa(f.sel)].some((e) => e !== el)) ph.replaceWith(el);
        else el.remove();
      }
      if (ph) ph.remove();
    });
  }
  // O Jira recria campos (ex.: ao salvar a Prioridade ele redesenha o modulo Detalhes). Para a copia nova nunca
  // aparecer nem por 1 quadro, vigiamos a insercao dela e resolvemos no mesmo ciclo (antes da pintura).
  const RM_SELS = REVIEW_META_FIELDS.map((f) => f.sel).join(',');
  let rmObserver = null;
  let rmSizer = null;
  function rmMeasure(strip, on) {
    if (!on) { if (rmSizer) rmSizer.disconnect(); rmSizer = null; return; }
    if (!rmSizer && window.ResizeObserver) {
      rmSizer = new ResizeObserver((es) => es.forEach((e) => {
        const v = e.target;
        if (v.querySelector(':scope > .active')) return; // aberto: mantem a medida do valor fechado
        const r = v.getBoundingClientRect();
        if (r.width) { v.style.setProperty('--rm-w', `${r.width.toFixed(2)}px`); v.style.setProperty('--rm-h', `${r.height.toFixed(2)}px`); }
      }));
    }
    if (rmSizer) strip.querySelectorAll('.rm-val').forEach((v) => rmSizer.observe(v));
  }
  function rmWatch(on) {
    if (!on) { if (rmObserver) rmObserver.disconnect(); rmObserver = null; return; }
    if (rmObserver) return;
    rmObserver = new MutationObserver((recs) => {
      const hit = recs.some((r) => r.type === 'attributes'
        ? r.target.matches(RM_SELS) && !!q1('.uhub-dup') // edicao terminou: a copia nova que esperava assume
        : [...r.addedNodes].some((n) => n.nodeType === 1 && (n.matches(RM_SELS) || n.querySelector(RM_SELS))));
      if (!hit) return;
      syncReviewMeta();
      rmObserver.takeRecords();
    });
    rmObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }
  const swapPermCache = new Map();
  const swapPermInFlight = new Set();
  function getSwapPermState(key) {
    return swapPermCache.get(key) || null;
  }
  function setSwapPermState(key, patch) {
    const prev = swapPermCache.get(key) || { assignee: true, reporter: true };
    swapPermCache.set(key, { ...prev, ...patch });
  }
  async function checkSwapPermissions(key) {
    if (!key || swapPermCache.has(key) || swapPermInFlight.has(key)) return;
    swapPermInFlight.add(key);
    try {
      const res = await fetch(`${jiraBaseUrl()}/rest/api/2/issue/${encodeURIComponent(key)}/editmeta?_=${Date.now()}`, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return;
      const data = await res.json();
      const fields = data && data.fields;
      if (fields && typeof fields === 'object') {
        setSwapPermState(key, {
          assignee: Object.prototype.hasOwnProperty.call(fields, 'assignee'),
          reporter: Object.prototype.hasOwnProperty.call(fields, 'reporter'),
        });
        if (state.applied) syncReviewMeta();
      }
    } catch {} finally {
      swapPermInFlight.delete(key);
    }
  }
  function syncReviewMeta() {
    let strip = gid('uhub-review-meta');
    const group = q1('.issue-body-content .aui-group.issue-body, .aui-group.issue-body');
    if (!state.applied || !group) {
      toggleMetaPopover(false);
      rmWatch(false);
      rmMeasure(null, false);
      if (strip) { rmRestore(strip); strip.remove(); renderDueChip(); }
      return;
    }
    rmWatch(true);
    if (!strip) {
      strip = mk('div');
      strip.id = 'uhub-review-meta';
      strip.setAttribute('role', 'group');
      strip.setAttribute('aria-label', 'Resumo da issue');
      strip.innerHTML = REVIEW_META_FIELDS.map((f) => `<div class="rm-item rm-${f.key}"><span class="rm-label"></span><span class="rm-val"></span></div>`).join('');
    }
    let infoBtn = strip.querySelector('#uhub-meta-info-btn');
    if (!infoBtn) {
      infoBtn = mk('button');
      infoBtn.type = 'button';
      infoBtn.id = 'uhub-meta-info-btn';
      infoBtn.title = 'Mais detalhes da issue (Colaboradores, Desenvolvimento, Ágil, Seguidores e datas)';
      infoBtn.setAttribute('aria-label', 'Mais detalhes da issue');
      infoBtn.setAttribute('aria-haspopup', 'dialog');
      infoBtn.setAttribute('aria-expanded', 'false');
      infoBtn.setAttribute('aria-controls', 'viewissuesidebar');
      infoBtn.innerHTML = ICON_META_INFO;
      infoBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        toggleMetaPopover();
      });
      strip.appendChild(infoBtn);
    } else if (strip.lastElementChild !== infoBtn) {
      strip.appendChild(infoBtn);
    }
    if (strip.parentElement !== group || group.firstElementChild !== strip) group.prepend(strip); // logo abaixo da toolbar
    rmMeasure(strip, true);
    let any = false;
    REVIEW_META_FIELDS.forEach((f) => {
      const item = strip.querySelector(`.rm-${f.key}`);
      const val = item.lastElementChild;
      const all = [...qa(f.sel)];
      const cur = all.find((e) => val.contains(e));
      const others = all.filter((e) => !strip.contains(e));
      // Campo da faixa em EDICAO de verdade (aberto e ainda nao enviado): e o unico que vale; a copia nova que o
      // Jira recriou fica oculta ate acabar. Se ja foi enviado ("saving") ou nao ha edicao, a versao nova do Jira
      // substitui a da faixa NA HORA (antes ficava "salvando" para sempre e o campo antigo aparecia duplicado).
      const editing = cur && cur.classList.contains('active') && !cur.classList.contains('saving');
      const fresh = editing ? null : others[0];
      others.forEach((o) => {
        if (o === fresh) return;
        o.classList.add('uhub-dup');
        rmSrcBoxes(o).forEach((x) => x.classList.add('uhub-moved'));
      });
      if (fresh) {
        fresh.classList.remove('uhub-dup');
        if (cur) cur.remove();
        if (rmHome[f.key]) rmHome[f.key].remove();
        const ph = document.createComment(`uhub-rm:${f.key}`);
        fresh.before(ph);
        rmHome[f.key] = ph;
        rmSrcBoxes(fresh).forEach((x) => x.classList.add('uhub-moved'));
        item.firstElementChild.textContent = reviewFieldLabel(fresh, f.label);
        val.prepend(fresh);
      }
      const el = val.querySelector(f.sel);
      item.hidden = !el;
      if (el) any = true;
    });

    // Botao de troca exclusiva entre Responsavel e Solicitante (setas esquerda/direita)
    const assigneeItem = strip.querySelector('.rm-assignee');
    const reporterItem = strip.querySelector('.rm-reporter');
    const hasBothUsers = false; // botão de troca removido da interface
    let swapBtn = strip.querySelector('.uhub-rm-pass');
    if (hasBothUsers) {
      const key = state.issueKey || getIssueKey();
      const aValEl = strip.querySelector('#assignee-val');
      const rValEl = strip.querySelector('#reporter-val');
      const domInited = !!(aValEl && aValEl.classList.contains('editable-field')) || !!(rValEl && rValEl.classList.contains('editable-field'));
      const domNoAssignee = domInited && aValEl && !aValEl.classList.contains('editable-field') && !aValEl.classList.contains('active');
      const domNoReporter = domInited && rValEl && !rValEl.classList.contains('editable-field') && !rValEl.classList.contains('active');
      const perm = key ? getSwapPermState(key) : null;
      if (key && !perm) checkSwapPermissions(key);

      const restrictedReason = (() => {
        if ((perm && perm.reporter === false) || domNoReporter) {
          if ((perm && perm.assignee === false) || domNoAssignee) {
            return 'Troca indisponível: sem permissão para alterar Responsável e Solicitante neste projeto';
          }
          return 'Troca indisponível: seu usuário não tem permissão para alterar o Solicitante neste projeto';
        }
        if ((perm && perm.assignee === false) || domNoAssignee) {
          return 'Troca indisponível: seu usuário não tem permissão para alterar o Responsável neste projeto';
        }
        return '';
      })();

      if (!swapBtn) {
        swapBtn = mk('button');
        swapBtn.type = 'button';
        swapBtn.className = 'uhub-rm-pass';
        swapBtn.innerHTML = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 5H3M3 5l3-3M3 5l3 3"/><path d="M3 11h10M13 11l-3-3M13 11l-3 3"/></svg>';
        swapBtn.style.cssText = 'appearance:none; border:1px solid var(--uhub-border); background:#ffffff; width:24px; height:24px; border-radius:4px; display:inline-flex; align-items:center; justify-content:center; color:#42526e; cursor:pointer; flex:0 0 auto; transition:background 0.12s ease, color 0.12s ease, border-color 0.12s ease';
        swapBtn.addEventListener('mouseenter', () => {
          if (swapBtn.disabled) return;
          swapBtn.style.background = '#deebff';
          swapBtn.style.borderColor = '#b3d4ff';
          swapBtn.style.color = '#0052cc';
        });
        swapBtn.addEventListener('mouseleave', () => {
          swapBtn.style.background = '#ffffff';
          swapBtn.style.borderColor = 'var(--uhub-border)';
          swapBtn.style.color = '#42526e';
        });
        swapBtn.addEventListener('click', async (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          if (swapBtn.disabled || swapBtn.dataset.busy === '1') return;
          const aHover = strip.querySelector('#assignee-val .user-hover[rel]');
          const rHover = strip.querySelector('#reporter-val .user-hover[rel]');
          const aUser = aHover ? (aHover.getAttribute('rel') || '').trim() : '';
          const rUser = rHover ? (rHover.getAttribute('rel') || '').trim() : '';
          const aName = aHover ? cleanText(aHover.textContent) : aUser;
          const rName = rHover ? cleanText(rHover.textContent) : rUser;
          if (!aUser || !rUser) {
            showToast('Não é possível trocar: Responsável ou Solicitante não definido', 2800);
            return;
          }
          if (aUser.toLowerCase() === rUser.toLowerCase()) {
            showToast('Responsável e Solicitante já são a mesma pessoa', 2400);
            return;
          }
          const curKey = state.issueKey || getIssueKey();
          if (!curKey) return;
          swapBtn.dataset.busy = '1';
          swapBtn.disabled = true;
          swapBtn.style.opacity = '0.5';
          try {
            const res = await fetch(`${jiraBaseUrl()}/rest/api/2/issue/${encodeURIComponent(curKey)}`, {
              method: 'PUT',
              credentials: 'same-origin',
              headers: {
                'Content-Type': 'application/json',
                'X-Atlassian-Token': 'no-check',
                Accept: 'application/json',
              },
              body: JSON.stringify({
                fields: {
                  assignee: { name: rUser },
                  reporter: { name: aUser },
                },
              }),
            });
            if (!res.ok && res.status !== 204) {
              let errDetail = '';
              try {
                const j = await res.json();
                if (j && j.errors) {
                  if (j.errors.reporter) setSwapPermState(curKey, { reporter: false });
                  if (j.errors.assignee) setSwapPermState(curKey, { assignee: false });
                }
                errDetail = (j && j.errors && Object.values(j.errors).join('; ')) || (j && j.errorMessages && j.errorMessages.join('; ')) || '';
              } catch {}
              showToast(errDetail ? `Não foi possível trocar: ${errDetail}` : `Não foi possível trocar (HTTP ${res.status})`, 3500);
              return;
            }
            await refreshComments();
            showToast(`⇄ Trocado: ${rName} (Resp.) ↔ ${aName} (Solic.)`, 2600);
          } catch (e) {
            showToast('Falha ao trocar Responsável e Solicitante', 3000);
          } finally {
            delete swapBtn.dataset.busy;
            syncReviewMeta();
          }
        });
      }
      if (swapBtn.previousElementSibling !== assigneeItem) {
        assigneeItem.after(swapBtn);
      }
      const isBusy = swapBtn.dataset.busy === '1';
      const isBlocked = !!restrictedReason;
      swapBtn.disabled = isBusy || isBlocked;
      swapBtn.style.opacity = isBlocked ? '0.4' : (isBusy ? '0.5' : '1');
      swapBtn.style.cursor = isBlocked ? 'not-allowed' : (isBusy ? 'wait' : 'pointer');
      if (isBlocked) {
        swapBtn.style.background = '#ffffff';
        swapBtn.style.borderColor = 'var(--uhub-border)';
        swapBtn.style.color = '#42526e';
      }
      const aH = strip.querySelector('#assignee-val .user-hover[rel]');
      const rH = strip.querySelector('#reporter-val .user-hover[rel]');
      const tip = restrictedReason || ((aH && rH)
        ? `Trocar Responsável (${cleanText(aH.textContent)}) ↔ Solicitante (${cleanText(rH.textContent)})`
        : 'Trocar Responsável ↔ Solicitante');
      if (swapBtn.title !== tip) swapBtn.title = tip;
      swapBtn.setAttribute('aria-label', tip);
    } else if (swapBtn) {
      swapBtn.remove();
    }
    const sb = gid('viewissuesidebar');
    if (!sb && metaPopoverOpen()) toggleMetaPopover(false);
    if (infoBtn) {
      infoBtn.hidden = !sb;
      infoBtn.classList.toggle('uhub-active', metaPopoverOpen());
      infoBtn.setAttribute('aria-expanded', String(metaPopoverOpen()));
    }
    if (metaPopoverOpen()) {
      expandMetaPopoverModules();
      positionMetaPopover();
    }
    strip.hidden = !any && !sb;
  }
  function onReviewBtnClick(ev) {
    ev.preventDefault();
    setReviewMode(!reviewOn());
  }
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || !reviewOn() || ev.defaultPrevented) return;
    if (gid('uhub-confirm-backdrop')) return;
    if (attSel.size) return;
    const a = document.activeElement;
    if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT|IFRAME)$/.test(a.tagName))) return;
    if (metaPopoverOpen() || q1('.aui-dialog2[aria-hidden="false"], .jira-dialog.jira-dialog-open, #uhub-settings-panel.uhub-open, #uhub-notify-pop.uhub-open')) return;
    setReviewMode(false);
  });
  window.addEventListener('resize', () => { if (reviewOn()) { applyReviewSize(); placeReviewChip(); } if (bv.open) { const el = gid('uhub-beta-viewer'); if (el) bvPositionNavButtons(el); } });
  // ---------- Adiar ("Lembrar em…") ----------
  const SNOOZE_KEY = 'uhub-snooze';
  function readSnooze() {
    try { return JSON.parse(GM_getValue(SNOOZE_KEY, '{}')) || {}; } catch (e) { return {}; }
  }
  function writeSnooze(mutate) {
    const all = readSnooze();
    mutate(all);
    const now = Date.now();
    Object.keys(all).forEach((k) => { if (!all[k] || !all[k].at || all[k].at < now - 7 * 86400000) delete all[k]; });
    GM_setValue(SNOOZE_KEY, JSON.stringify(all));
  }
  function snoozeTarget(kind) {
    const d = new Date();
    if (kind === 'tomorrow') {
      const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, prefs.dueHour || 8, 0, 0, 0);
      return t.getTime();
    }
    return Date.now() + ({ m30: 30, h1: 60, h3: 180 }[kind] || 60) * 60000;
  }
  function fmtClock(ts) {
    const d = new Date(ts);
    const today = new Date();
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    if (d.toDateString() === today.toDateString()) return hm;
    const tm = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    if (d.toDateString() === tm.toDateString()) return `amanhã ${hm}`;
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${hm}`;
  }
  function setSnooze(kind) {
    const key = state.issueKey || getIssueKey();
    if (!key) return;
    const at = snoozeTarget(kind);
    writeSnooze((all) => { all[key] = { at, summary: summaryText().slice(0, 160) }; });
    showToast(`Vou lembrar desta issue ${fmtClock(at).startsWith('amanhã') ? '' : 'às '}${fmtClock(at)}`, 2600);
  }
  function clearSnooze() {
    const key = state.issueKey || getIssueKey();
    writeSnooze((all) => { delete all[key]; });
  }
  function snoozeTick() {
    const all = readSnooze();
    const now = Date.now();
    const due = Object.keys(all).filter((k) => all[k] && all[k].at <= now);
    if (!due.length) return;
    const fire = due.filter((k) => claimNotification(`snooze:${k}:${all[k].at}`));
    writeSnooze((a) => { due.forEach((k) => { if (a[k] && a[k].at <= now) delete a[k]; }); });
    try {
      fire.forEach((k) => {
        const sm = String((all[k] && all[k].summary) || k);
        ncAdd({ id: `snooze:${k}:${all[k].at}`, key: k, title: sm.length > 120 ? `${sm.slice(0, 119)}…` : sm, kind: 'snooze', text: `🔔 Lembrete que você pediu · ${k}` });
      });
    } catch (e) { ncLog(e); }
    if (!fire.length || !prefs.notifyEnabled) return;
    if (tabIsActive() && !prefs.notifyWhenFocused) return;
    if (fire.length === 1) {
      const k = fire[0];
      const sm = all[k].summary || k;
      sendSystemNotification(sm.length > 120 ? `${sm.slice(0, 119)}…` : sm, `🔔 Lembrete que você pediu · ${k}`, () => openIssue(k));
    } else {
      sendSystemNotification(`🔔 ${fire.length} lembretes`, fire.join(', '), () => openIssue(fire[0]));
    }
  }
  function startDueReminders() {
    if (startDueReminders.started) return;
    startDueReminders.started = true;
    const safe = () => {
      try { snoozeTick(); } catch {}
      dueReminderTick().catch(() => { dueTickBusy = false; });
    };
    setTimeout(safe, 6000);
    setInterval(safe, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(safe, 1500); });
  }
  // ---------- Prazo ("Ficar pronto") no campo Datas ----------
  function renderDueChip() {
    try { trackDueDate(); } catch {}
    const span = gid('due-date');
    const existing = q1('.uhub-due');
    if (existing && span && span.classList.contains('active')) return; // data em edicao (sem <time>): o selo continua onde esta
    const time = span && span.querySelector('time[datetime]');
    const clear = () => {
      if (existing) existing.remove();
      qa('dd.uhub-due-dd').forEach((d) => d.classList.remove('uhub-due-dd'));
    };
    if (!state.applied || !span || !time || issueIsFinal()) { clear(); return; }
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(time.getAttribute('datetime') || '');
    if (!m) { clear(); return; }
    const dd = span.parentElement;
    if (dd && dd.tagName === 'DD' && !dd.classList.contains('uhub-due-dd')) dd.classList.add('uhub-due-dd');
    const due = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diff = Math.round((due - today) / 86400000);
    let cls;
    let txt;
    if (diff < 0) { cls = 'late'; txt = `Atrasado há ${-diff} ${-diff === 1 ? 'dia' : 'dias'}`; }
    else if (diff === 0) { cls = 'soon'; txt = 'Vence hoje'; }
    else if (diff === 1) { cls = 'soon'; txt = 'Vence amanhã'; }
    else { cls = 'ok'; txt = `Vence em ${diff} dias`; }
    let chip = existing;
    if (!chip || chip.previousElementSibling !== span) {
      if (chip) chip.remove();
      chip = mk('span');
      span.after(chip);
    }
    const wantCls = `uhub-due uhub-due-${cls}`;
    if (chip.className !== wantCls) chip.className = wantCls;
    if (chip.textContent !== txt) chip.textContent = txt;
    syncReviewMeta();
  }
  function refreshAllTileResolutions() {
    qa('#attachment_thumbnails li.attachment-content[data-uhub-att]').forEach(applyTileResolution);
  }
  // Tamanho dos anexos por issue: o que você escolher vale só para esta issue; sem escolha, calcula para preencher a largura
  // Anexos por linha (N): salvo por issue, 0 = automatico. A largura de cada anexo sai de N e da largura da lista;
  // a altura da miniatura (largura x 0,725) fica sempre entre 128 e 512px. Vale tambem no modo revisao.
  const PERROW = { gap: 14, ratio: 0.725, hMin: 128, hMax: 512, nMax: 12 };
  PERROW.sMin = Math.ceil(PERROW.hMin / PERROW.ratio);
  PERROW.sMax = Math.floor(PERROW.hMax / PERROW.ratio);
  function perRowLog(e) {
    try {
      const t = Date.now();
      if (perRowLog.at && t - perRowLog.at < 10000) return;
      perRowLog.at = t;
      diag({ kind: 'att-perrow', msg: String(e && e.message || e) });
    } catch {}
  }
  function issueSizeKey() { return `attPerRow:${getIssueKey() || state.issueKey || ''}`; }
  function issueUserSize() {
    try {
      const k = issueSizeKey();
      if (k === 'attPerRow:') return 0;
      const v = Math.round(Number(GM_getValue(k, 0)) || 0);
      return v >= 1 ? Math.min(PERROW.nMax, v) : 0;
    } catch (e) { perRowLog(e); return 0; }
  }
  function perRowAuto(W, count, lo, hi) {
    const P = PERROW;
    const target = reviewOn() ? 440 : 280;
    let best = lo;
    let bestScore = Infinity;
    for (let k = lo; k <= hi; k++) {
      const s = Math.floor((W - P.gap * (k - 1)) / k);
      const empty = Math.ceil(count / k) * k - count;
      const score = (empty / k) * 50 + (Math.abs(s - target) / target) * 50;
      if (score < bestScore - 0.01) { bestScore = score; best = k; }
    }
    return best;
  }
  function perRowInfo() {
    const P = PERROW;
    const fallback = { ok: false, n: 0, min: 2, max: 2, S: settings.attSize, count: 0, W: 0 };
    try {
      const list = gid('attachment_thumbnails');
      if (!list) return fallback;
      const W = list.getBoundingClientRect().width - 1;
      const count = Array.from(qa('#attachment_thumbnails li.attachment-content')).filter((li) => li.getClientRects().length).length;
      if (W < 200 || !count) return fallback;
      const hi = Math.max(1, Math.min(P.nMax, 8, Math.floor((W + P.gap) / (P.sMin + P.gap)), count));
      const lo = Math.min(Math.max(2, Math.ceil((W + P.gap) / (P.sMax + P.gap))), hi);
      let n;
      const user = issueUserSize();
      if (perRowInfo.hold) n = Math.max(lo, Math.min(hi, Math.round((W + P.gap) / (perRowInfo.hold + P.gap))));
      else if (user) n = Math.max(lo, Math.min(hi, user));
      else {
        n = Math.max(lo, Math.min(hi, 4));
        // trava de seguranca contra vai-e-volta (ex.: barra de rolagem aparecendo/sumindo)
        const f = perRowInfo;
        const now = Date.now();
        f.hist = (f.hist || []).filter((t) => now - t < 2000);
        if (f.last !== undefined && n !== f.last) f.hist.push(now);
        if (f.hist.length > 6 && f.last !== undefined) n = Math.max(lo, Math.min(hi, f.last));
        f.last = n;
      }
      let S = Math.max(P.sMin, Math.min(P.sMax, Math.floor((W - P.gap * (n - 1)) / n)));
      // anexo unico (1 por linha) no automatico: nao estica ate o teto, fica em no maximo 360px de largura (~261px de altura)
      if (n === 1 && !user) S = Math.min(S, 360);
      // anti-vai-e-volta: se so sobrou um espaco pequeno (ex.: barra de rolagem sumiu), mantem o tamanho
      // anterior, que ainda cabe. Encolher quando falta espaco continua imediato.
      const st = perRowInfo;
      if (st.keepS && st.keepN === n && st.keepCount === count && S > st.keepS && (S - st.keepS) * n <= 18) S = st.keepS;
      st.keepS = S;
      st.keepN = n;
      st.keepCount = count;
      return { ok: true, n, min: lo, max: hi, S, count, W };
    } catch (e) { perRowLog(e); return fallback; }
  }
  // Largura real de cada anexo, igual às regras do CSS (inclui "largura proporcional")
  function autoFitAttSize() {
    const base = settings.attSize;
    const list = gid('attachment_thumbnails');
    const W = list ? list.getBoundingClientRect().width - 1 : 0;
    const tiles = Array.from(qa('#attachment_thumbnails li.attachment-content')).filter((li) => li.getClientRects().length);
    if (W < 200 || !tiles.length) return base;
    const prop = document.documentElement.classList.contains('uhub-att-prop');
    const info = tiles.map((li) => ({
      isImg: li.getAttribute('data-attachment-type') === 'image',
      hasAsp: li.hasAttribute('data-uhub-aspect'),
      asp: parseFloat(li.style.getPropertyValue('--uhub-aspect')) || 1,
    }));
    const widthOf = (t, S) => {
      let w = S;
      if (prop) {
        if (!t.isImg) w = S * 0.725 + 2;
        else if (t.hasAsp) w = Math.max(Math.max(140, S * 0.4), Math.min(S * 0.725 * t.asp + 2, S));
      }
      return Math.min(w, W);
    };
    const gap = 14;
    const lo = Math.max(LIMITS.attSize.min, base);
    const hi = Math.max(lo, Math.min(LIMITS.attSize.max, 560));
    let best = lo;
    let bestScore = Infinity;
    for (let S = lo; S <= hi; S += 2) {
      const rows = [];
      let x = 0;
      for (const t of info) {
        const w = widthOf(t, S);
        if (x > 0 && x + gap + w > W) { rows.push(x); x = w; } else x = x ? x + gap + w : w;
      }
      rows.push(x);
      let left = 0;
      for (let i = 0; i < rows.length - 1; i++) left += W - rows[i];
      if (rows.length === 1) left = W - rows[0];
      const score = left + (S - lo) * 0.1;
      if (score < bestScore - 0.5) { bestScore = score; best = S; }
    }
    // trava de seguranca contra vai-e-volta (ex.: barra de rolagem aparecendo/sumindo)
    const f = autoFitAttSize;
    const now = Date.now();
    f.hist = (f.hist || []).filter((t) => now - t < 2000);
    if (f.last !== undefined && best !== f.last) f.hist.push(now);
    if (f.hist.length > 6 && f.last !== undefined) return f.last;
    f.last = best;
    return best;
  }
  // Recalcula quando os anexos mudam (imagem carregada, anexo novo) ou a largura da lista muda
  function bindAttFitWatchers() {
    const list = gid('attachment_thumbnails');
    if (!list || (bindAttFitWatchers.el === list && bindAttFitWatchers.mo)) return;
    if (bindAttFitWatchers.ro) bindAttFitWatchers.ro.disconnect();
    if (bindAttFitWatchers.mo) bindAttFitWatchers.mo.disconnect();
    bindAttFitWatchers.el = list;
    const run = () => {
      cancelAnimationFrame(applyAttWidth.raf);
      applyAttWidth.raf = requestAnimationFrame(applyAttWidth);
    };
    if (typeof ResizeObserver !== 'undefined') {
      let lastW = 0;
      bindAttFitWatchers.ro = new ResizeObserver(() => {
        const w = Math.round(list.getBoundingClientRect().width);
        if (w !== lastW) { lastW = w; run(); }
      });
      bindAttFitWatchers.ro.observe(list);
    }
    bindAttFitWatchers.mo = new MutationObserver(run);
    bindAttFitWatchers.mo.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-uhub-aspect', 'style', 'class', 'hidden'] });
  }
  function attWidthWanted() {
    try { return perRowInfo().S; } catch (e) { perRowLog(e); return settings.attSize; }
  }
  function applyAttWidth() {
    if (!attOn()) return;
    const root = document.documentElement;
    bindAttFitWatchers();
    const wantNum = attWidthWanted();
    const cur = parseFloat(root.style.getPropertyValue('--uhub-att-w')) || 0;
    if (cur && !reviewOn() && !issueUserSize() && Math.abs(cur - wantNum) < 1) return;
    if (cur === wantNum) return;
    root.style.setProperty('--uhub-att-w', `${wantNum}px`);
    refreshAllTileResolutions();
  }
  function setIssueAttSize(v) {
    try { perRowInfo.hold = 0; } catch (e) { perRowLog(e); }
    try {
      const k = issueSizeKey();
      if (k !== 'attPerRow:') GM_setValue(k, v ? Math.round(v) : 0);
    } catch (e) { perRowLog(e); }
    applyAttWidth();
    syncAttachmentControls();
  }
  window.addEventListener('resize', () => {
    try { if (perRowInfo.hold && window.innerWidth !== perRowInfo.holdWin) perRowInfo.hold = 0; } catch (e) { perRowLog(e); }
    cancelAnimationFrame(applyAttWidth.raf);
    applyAttWidth.raf = requestAnimationFrame(applyAttWidth);
  });
  // Clique em botao nao pode mudar a rolagem da pagina (o Jira as vezes rola sozinho ao abrir menus)
  document.addEventListener('click', (ev) => {
    try {
      if (!attOn()) return;
      const t = ev.target && ev.target.closest ? ev.target : null;
      if (!t || !t.closest('button, .aui-button, .aui-dd-parent, [aria-haspopup="true"]')) return;
      if (t.closest('a[href^="#"], #uhub-beta-viewer, #uhub-sidebar, #addcomment')) return;
      const x = window.scrollX;
      const y = window.scrollY;
      let touched = false;
      const mark = () => { touched = true; };
      const restore = () => {
        try { if (!touched && Math.abs(window.scrollY - y) > 2) window.scrollTo({ left: x, top: y, behavior: 'instant' }); } catch {}
      };
      const evs = ['wheel', 'touchmove', 'keydown'];
      evs.forEach((n) => window.addEventListener(n, mark, { passive: true }));
      window.addEventListener('scroll', restore, { passive: true });
      [0, 60, 150, 300, 500].forEach((ms) => setTimeout(restore, ms));
      setTimeout(() => {
        evs.forEach((n) => window.removeEventListener(n, mark));
        window.removeEventListener('scroll', restore);
      }, 700);
    } catch (e) { perRowLog(e); }
  }, true);
  function setAttSize(value) {
    settings.attSize = saveSetting('attSize', value);
    if (state.applied) applyColumnWidths();
    else { document.documentElement.style.setProperty('--uhub-att-w', `${settings.attSize}px`); syncAttachmentControls(); }
    refreshSliderUI();
    refreshAllTileResolutions();
  }
  // ---------- Excluir todos os anexos ----------
  function attachmentIds() {
    const ids = new Set();
    const mod = gid('attachmentmodule');
    if (!mod) return [];
    mod.querySelectorAll('[id^="del_"]').forEach((a) => { const m = /^del_(\d+)$/.exec(a.id); if (m) ids.add(m[1]); });
    mod.querySelectorAll('a[href*="deleteAttachmentId="]').forEach((a) => { const m = /deleteAttachmentId=(\d+)/.exec(a.getAttribute('href')); if (m) ids.add(m[1]); });
    mod.querySelectorAll('li.attachment-content, #file_attachments .attachment-content').forEach((li) => {
      const a = li.querySelector('a[file-preview-id]');
      if (a) { ids.add(String(a.getAttribute('file-preview-id'))); return; }
      const h = li.querySelector('a[href*="/secure/attachment/"]');
      const m = h && /\/secure\/attachment\/(\d+)\//.exec(h.getAttribute('href'));
      if (m) ids.add(m[1]);
    });
    return [...ids];
  }
  function pageAtlToken() {
    const meta = q1('meta[name="atlassian-token"]');
    if (meta && meta.content) return meta.content;
    const a = q1('a[href*="atl_token="]');
    const m = a && /atl_token=([^&]+)/.exec(a.getAttribute('href'));
    return m ? decodeURIComponent(m[1]) : '';
  }
  function issueNumericId() {
    const m = q1('meta[name="ajs-issue-id"]');
    if (m && m.content) return m.content;
    const k = gid('key-val');
    return (k && k.getAttribute('rel')) || '';
  }
  // Exclui um anexo: API REST do Jira; se ela nao existir, a acao classica
  async function deleteAttachment(id) {
    try {
      const res = await fetch(`${jiraBaseUrl()}/rest/api/2/attachment/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'X-Atlassian-Token': 'no-check', Accept: 'application/json' },
      });
      if (res.status === 204 || res.status === 200 || res.status === 404) return 'ok';
      if (res.status === 403) return 'forbidden';
      if (res.status === 401) return 'session';
    } catch {}
    try {
      const body = new URLSearchParams({ id: issueNumericId(), deleteAttachmentId: id, from: 'issue', atl_token: pageAtlToken() });
      const res = await fetch(`${jiraBaseUrl()}/secure/DeleteAttachment.jspa`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Atlassian-Token': 'no-check' },
        body,
      });
      if (res.ok || res.redirected) return 'ok';
      if (res.status === 403) return 'forbidden';
      if (res.status === 401) return 'session';
    } catch {}
    return 'error';
  }
  function removeAttachmentTile(id) {
    const mod = gid('attachmentmodule');
    if (!mod) return;
    mod.querySelectorAll('li.attachment-content, #file_attachments .attachment-content').forEach((li) => {
      const has = li.querySelector(`#del_${CSS.escape(id)}, a[file-preview-id="${CSS.escape(id)}"], a[href*="/secure/attachment/${id}/"]`);
      if (has) li.remove();
    });
  }
  function confirmDeleteAllAttachments() {
    confirmDeleteAttachments(attachmentIds(), {
      title: 'Excluir todos os anexos?',
      sub: 'Inclui anexos enviados por outras pessoas, se o Jira permitir para o seu usuário.',
    });
  }
  function escHtml(v) {
    return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function confirmDeleteAttachments(ids, { title, sub = '', names = [], onDone } = {}) {
    if (!ids.length || gid('uhub-confirm-backdrop')) return;
    const back = mk('div');
    back.id = 'uhub-confirm-backdrop';
    const list = names.length
      ? `<ul class="uc-list">${names.slice(0, 6).map((n) => `<li>${escHtml(n)}</li>`).join('')}${names.length > 6 ? `<li class="uc-more">e mais ${names.length - 6}</li>` : ''}</ul>`
      : '';
    back.innerHTML = `<div id="uhub-confirm" role="alertdialog" aria-modal="true" aria-labelledby="uhub-confirm-title">
      <h2 id="uhub-confirm-title">${escHtml(title)}</h2>
      <p class="uc-msg">Excluir <b>${ids.length} ${ids.length === 1 ? 'anexo' : 'anexos'}</b> desta issue? Não dá para desfazer.</p>
      ${list}
      ${sub ? `<p class="uc-sub">${escHtml(sub)}</p>` : ''}
      <div class="uc-progress" aria-live="polite"></div>
      <div class="uc-actions"><button type="button" class="uc-cancel">Cancelar</button><button type="button" class="uc-ok">Excluir ${ids.length}</button></div>
    </div>`;
    document.body.appendChild(back);
    const ok = back.querySelector('.uc-ok');
    const cancel = back.querySelector('.uc-cancel');
    const prog = back.querySelector('.uc-progress');
    let busy = false;
    const close = () => { if (!busy) { back.remove(); document.removeEventListener('keydown', onKey, true); } };
    const onKey = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    back.addEventListener('mousedown', (ev) => { if (ev.target === back) close(); });
    cancel.addEventListener('click', close);
    cancel.focus();
    ok.addEventListener('click', async () => {
      busy = true;
      ok.disabled = true;
      cancel.disabled = true;
      const result = { ok: 0, forbidden: 0, error: 0, session: 0 };
      let done = 0;
      const queue = ids.slice();
      const worker = async () => {
        while (queue.length) {
          const id = queue.shift();
          const r = await deleteAttachment(id);
          result[r] = (result[r] || 0) + 1;
          if (r === 'ok') removeAttachmentTile(id);
          done += 1;
          prog.textContent = `Excluindo… ${done} de ${ids.length}`;
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      busy = false;
      back.remove();
      document.removeEventListener('keydown', onKey, true);
      const parts = [`${result.ok} ${result.ok === 1 ? 'anexo excluído' : 'anexos excluídos'}`];
      if (result.forbidden) parts.push(`${result.forbidden} sem permissão`);
      if (result.session) parts.push('sessão expirada — recarregue a página');
      if (result.error) parts.push(`${result.error} com erro`);
      showToast(parts.join(' · '), 5000);
      syncAttachmentControls();
      if (onDone) { try { onDone(result); } catch {} }
      refreshComments();
    });
  }
  // Selecao de anexos: caixa no canto superior esquerdo de cada miniatura; com 1+ selecionado, o cabecalho de
  // Anexos mostra Citar / Excluir. Shift+clique seleciona um intervalo; Esc limpa.
  const attSel = new Set();
  let attSelAnchor = null;
  let attSelShift = false;
  function attVisibleLis() {
    return Array.from(qa('#attachment_thumbnails li.attachment-content'))
      .filter((li) => li.offsetParent !== null);
  }
  function attLiById(id) {
    return Array.from(qa('#attachment_thumbnails li.attachment-content'))
      .find((li) => { const r = attachmentRef(li); return r && r.id === id; }) || null;
  }
  function addAttachmentSelectBox(li, ref) {
    const thumb = li.querySelector('.attachment-thumb');
    if (!thumb) return;
    let box = thumb.querySelector(':scope > .uhub-att-sel');
    if (!box) {
      box = mk('label');
      box.className = 'uhub-att-sel';
      box.innerHTML = '<input type="checkbox">';
      thumb.appendChild(box);
    }
    const input = box.querySelector('input');
    const want = attSel.has(ref.id);
    if (input.checked !== want) input.checked = want;
    const label = `Selecionar ${ref.file}`;
    if (box.title !== label) { box.title = label; input.setAttribute('aria-label', label); }
    li.classList.toggle('uhub-att-selected', want);
  }
  function ensureAttSelBar() {
    const heading = gid('attachmentmodule_heading');
    const ops = heading && heading.querySelector('ul.ops');
    if (!ops) return null;
    let bar = ops.querySelector(':scope > .uhub-att-selbar');
    if (bar && !bar.__uhubLive) { bar.remove(); bar = null; }
    if (!bar) {
      bar = mk('li');
      bar.className = 'uhub-att-selbar';
      bar.innerHTML = '<label class="uhub-att-selall" title="Selecionar todos"><input type="checkbox" aria-label="Selecionar todos os anexos"></label>'
        + '<span class="uhub-att-selcount" aria-live="polite"></span>'
        + `<button type="button" class="uhub-att-selbtn uhub-att-selcmp" title="Comparar imagens selecionadas">${ICON_EYE}<span>Comparar</span></button>`
        + `<button type="button" class="uhub-att-selbtn uhub-att-selcite" title="Citar os selecionados no novo comentário">${ICON_CITE}<span>Citar</span></button>`
        + `<button type="button" class="uhub-att-selbtn uhub-att-seldel" title="Excluir os selecionados">${ICON_TRASH}<span>Excluir</span></button>`
        + '<button type="button" class="uhub-att-selclear" title="Limpar seleção (Esc)" aria-label="Limpar seleção"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>';
      bar.__uhubLive = true;
      ['pointerdown', 'mousedown', 'keydown'].forEach((t) => bar.addEventListener(t, (ev) => ev.stopPropagation()));
    }
    const sizeLi = ops.querySelector(':scope > .uhub-att-li');
    const before = sizeLi || ops.firstChild;
    if (before !== bar && bar.nextElementSibling !== before) ops.insertBefore(bar, before);
    return bar;
  }
  function syncAttSelection() {
    const lis = Array.from(qa('#attachment_thumbnails li.attachment-content'));
    const present = new Set();
    lis.forEach((li) => {
      const ref = attachmentRef(li);
      if (!ref) return;
      present.add(ref.id);
      addAttachmentSelectBox(li, ref);
    });
    Array.from(attSel).forEach((id) => { if (!present.has(id)) attSel.delete(id); });
    document.documentElement.classList.toggle('uhub-att-selecting', attSel.size > 0);
    const bar = ensureAttSelBar();
    if (!bar) return;
    const n = attSel.size;
    if (bar.hidden !== (n === 0)) bar.hidden = n === 0;
    const txt = `${n} ${n === 1 ? 'selecionado' : 'selecionados'}`;
    const cnt = bar.querySelector('.uhub-att-selcount');
    if (cnt.textContent !== txt) cnt.textContent = txt;
    const all = bar.querySelector('.uhub-att-selall input');
    const allOn = n > 0 && n >= present.size;
    if (all.checked !== allOn) all.checked = allOn;
    const mixed = n > 0 && n < present.size;
    if (all.indeterminate !== mixed) all.indeterminate = mixed;
    const cmp = bar.querySelector('.uhub-att-selcmp');
    if (cmp) {
      cmp.hidden = !prefs.betaViewer;
      const selImgCount = lis.filter((li) => {
        const ref = attachmentRef(li);
        return ref && attSel.has(ref.id) && isImageAttachmentLi(li, ref);
      }).length;
      cmp.disabled = selImgCount !== 2;
      const ct = selImgCount < 2
        ? 'Selecione 2 imagens para comparar'
        : (selImgCount > 2
          ? 'Selecione apenas 2 imagens por vez para comparar'
          : 'Comparar 2 imagens selecionadas');
      if (cmp.title !== ct) cmp.title = ct;
    }
    const deletable = Array.from(attSel).filter((id) => { const li = attLiById(id); return li && li.querySelector('.attachment-delete a[href]'); }).length;
    const del = bar.querySelector('.uhub-att-seldel');
    del.disabled = deletable === 0;
    const dt = deletable === 0 ? 'Você não tem permissão para excluir os selecionados' : (deletable < n ? `Excluir ${deletable} (${n - deletable} sem permissão)` : 'Excluir os selecionados');
    if (del.title !== dt) del.title = dt;
  }
  function setAttSelected(ids, on) {
    ids.forEach((id) => { if (on) attSel.add(id); else attSel.delete(id); });
    syncAttSelection();
  }
  function clearAttSelection() {
    if (!attSel.size) return;
    attSel.clear();
    attSelAnchor = null;
    syncAttSelection();
  }
  function onAttSelClickCapture(ev) {
    const box = ev.target && ev.target.closest ? ev.target.closest('.uhub-att-sel, .uhub-att-selall') : null;
    if (!box) return;
    attSelShift = !!ev.shiftKey;
    ev.stopPropagation();
  }
  function onAttSelChange(ev) {
    const input = ev.target;
    if (!input || input.type !== 'checkbox') return;
    const all = input.closest('.uhub-att-selall');
    if (all) {
      const ids = Array.from(qa('#attachment_thumbnails li.attachment-content')).map(attachmentRef).filter(Boolean).map((r) => r.id);
      const everything = ids.length && ids.every((id) => attSel.has(id));
      setAttSelected(ids, !everything);
      return;
    }
    const box = input.closest('.uhub-att-sel');
    const li = box && box.closest('li.attachment-content');
    const ref = li && attachmentRef(li);
    if (!ref) return;
    const on = input.checked;
    if (attSelShift && attSelAnchor && attSelAnchor !== ref.id) {
      const order = attVisibleLis().map((x) => (attachmentRef(x) || {}).id);
      const a = order.indexOf(attSelAnchor);
      const b = order.indexOf(ref.id);
      if (a >= 0 && b >= 0) {
        const slice = a <= b ? order.slice(a, b + 1) : order.slice(b, a + 1).reverse();
        setAttSelected(slice, on);
        attSelShift = false;
        return;
      }
    }
    attSelShift = false;
    attSelAnchor = ref.id;
    setAttSelected([ref.id], on);
  }
  async function citeSelectedAttachments() {
    const refs = Array.from(attSel)
      .map((id) => { const li = attLiById(id); return li ? attachmentRef(li) : null; })
      .filter(Boolean);
    if (!refs.length) return;
    const res = await enqueueEditorOp(() => citeRefs(refs));
    if (!res || res.aborted) return;
    const parts = [`${res.ok} ${res.ok === 1 ? 'anexo citado' : 'anexos citados'}`];
    if (res.dup) parts.push(`${res.dup} já ${res.dup === 1 ? 'estava' : 'estavam'} no comentário`);
    if (res.fail) parts.push(`${res.fail} não ${res.fail === 1 ? 'pôde' : 'puderam'} ser citado${res.fail === 1 ? '' : 's'}`);
    showToast(parts.join(' · '), 3000);
    if (!res.fail) clearAttSelection();
  }
  function deleteSelectedAttachments() {
    const sel = Array.from(attSel).map((id) => ({ id, li: attLiById(id) })).filter((x) => x.li);
    const can = sel.filter((x) => x.li.querySelector('.attachment-delete a[href]'));
    if (!can.length) { showToast('Você não tem permissão para excluir os selecionados', 3000); return; }
    const skipped = sel.length - can.length;
    confirmDeleteAttachments(can.map((x) => x.id), {
      title: can.length === 1 ? 'Excluir o anexo selecionado?' : 'Excluir os anexos selecionados?',
      names: can.map((x) => (attachmentRef(x.li) || {}).file || x.id),
      sub: skipped ? `${skipped} ${skipped === 1 ? 'selecionado não será excluído' : 'selecionados não serão excluídos'} (sem permissão).` : '',
      onDone: () => clearAttSelection(),
    });
  }
  function compareSelectedAttachments() {
    const list = gid('attachment_thumbnails');
    const order = list ? attEnsureOrder(list) : Array.from(qa('#attachment_thumbnails li.attachment-content'));
    const imgIds = order.map((li) => {
      const ref = attachmentRef(li);
      return (ref && attSel.has(ref.id) && isImageAttachmentLi(li, ref)) ? ref.id : null;
    }).filter(Boolean);
    if (imgIds.length !== 2) {
      showToast('Selecione exatamente 2 imagens para comparar', 2500);
      return;
    }
    openBetaViewerCompare(imgIds);
  }
  function onAttSelBarClick(ev) {
    const t = ev.target && ev.target.closest ? ev.target.closest('.uhub-att-selcmp, .uhub-att-selcite, .uhub-att-seldel, .uhub-att-selclear') : null;
    if (!t) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (t.disabled) return;
    if (t.classList.contains('uhub-att-selcmp')) compareSelectedAttachments();
    else if (t.classList.contains('uhub-att-selcite')) citeSelectedAttachments();
    else if (t.classList.contains('uhub-att-seldel')) deleteSelectedAttachments();
    else clearAttSelection();
  }
  function onAttSelKey(ev) {
    if (ev.key !== 'Escape' || !attSel.size || ev.defaultPrevented) return;
    if (gid('uhub-confirm-backdrop')) return;
    const a = document.activeElement;
    if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT|IFRAME)$/.test(a.tagName)) && !(a.closest && a.closest('.uhub-att-sel, .uhub-att-selbar'))) return;
    clearAttSelection();
  }
  document.addEventListener('click', onAttSelClickCapture, true);
  document.addEventListener('change', onAttSelChange, true);
  document.addEventListener('click', onAttSelBarClick, true);
  document.addEventListener('keydown', onAttSelKey);
  function decorateAttachmentHeader() {
    const heading = gid('attachmentmodule_heading');
    if (!heading) return;
    const old = heading.querySelector('.uhub-att-li');
    if (old && old.__uhubLive && old.querySelector('.uhub-att-delall') && old.querySelector('.uhub-att-reset')) { alignAttHeader(old); applyAttWidth(); syncAttachmentControls(); return; }
    if (old) old.remove();
    let ops = heading.querySelector('ul.ops');
    if (!ops) {
      ops = mk('ul');
      ops.className = 'ops';
      heading.appendChild(ops);
    }
    const li = mk('li');
    li.className = 'uhub-att-li';
    li.title = 'Tamanho dos anexos (vale para todas as issues)';
    const input = mk('input');
    input.type = 'range';
    input.min = 2;
    input.max = 12;
    input.step = 1;
    input.value = 4;
    input.setAttribute('aria-label', 'Anexos por linha');
    const minus = mk('span');
    minus.className = 'uhub-att-sign';
    minus.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 8h9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    const plus = mk('span');
    plus.className = 'uhub-att-sign';
    plus.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 8h9M8 3.5v9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    const nudge = (step) => {
      try {
        const cur = Number(input.value);
        const next = Math.max(Number(input.min), Math.min(Number(input.max), cur + step));
        if (next === cur) return;
        input.value = next;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      } catch (e) { perRowLog(e); }
    };
    minus.style.cursor = 'pointer';
    plus.style.cursor = 'pointer';
    minus.title = 'Diminuir as thumbs';
    plus.title = 'Aumentar as thumbs';
    minus.addEventListener('click', (ev) => { ev.preventDefault(); nudge(-1); });
    plus.addEventListener('click', (ev) => { ev.preventDefault(); nudge(1); });
    ['pointerdown', 'mousedown', 'click', 'keydown'].forEach((t) => li.addEventListener(t, (ev) => ev.stopPropagation()));
    input.addEventListener('input', () => {
      try { setIssueAttSize(Number(input.min) + Number(input.max) - Number(input.value)); } catch (e) { perRowLog(e); }
    });
    const reset = mk('button');
    reset.type = 'button';
    reset.className = 'uhub-att-reset';
    reset.title = `Voltar ao padrão (${DEFAULTS.attSize}px)`;
    reset.setAttribute('aria-label', reset.title);
    reset.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 8a5.5 5.5 0 1 0 1.7-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M2.2 1.8v3.6h3.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    reset.disabled = !issueUserSize();
    reset.addEventListener('click', () => { setIssueAttSize(0); });
    const delAll = mk('button');
    delAll.type = 'button';
    delAll.className = 'uhub-att-delall';
    delAll.title = 'Excluir todos os anexos';
    delAll.setAttribute('aria-label', 'Excluir todos os anexos');
    delAll.innerHTML = ICON_TRASH;
    delAll.hidden = !attachmentIds().length;
    delAll.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      confirmDeleteAllAttachments();
    });
    li.appendChild(minus);
    li.appendChild(input);
    li.appendChild(plus);
    li.appendChild(reset);
    li.appendChild(delAll);
    li.dataset.uhubBuilt = '1';
    li.__uhubLive = true;
    ops.insertBefore(li, ops.firstChild);
    alignAttHeader(li);
    syncAttachmentControls();
  }
  // Centro vertical dos nossos botoes = centro do botao nativo "..." (Opcoes)
  function alignAttHeader(li) {
    const heading = gid('attachmentmodule_heading');
    const ref = heading && heading.querySelector('.aui-dd-parent button, #attachments-actions-trigger-button');
    const btn = li.querySelector('.uhub-att-reset');
    if (!ref || !btn) return;
    const rr = ref.getBoundingClientRect();
    const br = btn.getBoundingClientRect();
    if (!rr.height || !br.height) return;
    const cur = parseFloat(li.style.getPropertyValue('--uhub-att-dy')) || -3;
    const delta = (rr.top + rr.height / 2) - (br.top + br.height / 2);
    if (Math.abs(delta) < 0.5) return;
    const next = Math.max(-10, Math.min(10, Math.round((cur + delta) * 2) / 2));
    li.style.setProperty('--uhub-att-dy', `${next}px`);
  }
  // Dica do controle "anexos por linha": aparece depois de 1,5 s com o mouse em cima
  function attTipHide() {
    try {
      clearTimeout(attTipHide.t);
      const el = gid('uhub-att-tip');
      if (el) el.hidden = true;
    } catch (e) { try { diag({ kind: 'att-tip', msg: String(e && e.message || e) }); } catch {} }
  }
  function attTipBind(li) {
    try {
      if (!li || li._uhubTipBound) return;
      li._uhubTipBound = true;
      let timer = 0;
      const cancel = () => { clearTimeout(timer); timer = 0; attTipHide(); };
      li.addEventListener('mouseenter', () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          try {
            const txt = li.dataset.uhubTip;
            if (!txt || !li.isConnected) return;
            let el = gid('uhub-att-tip');
            if (!el) {
              el = mk('div');
              el.id = 'uhub-att-tip';
              el.setAttribute('role', 'tooltip');
              el.hidden = true;
              document.body.appendChild(el);
            }
            if (el.textContent !== txt) el.textContent = txt;
            el.hidden = false;
            const r = li.getBoundingClientRect();
            const vw = document.documentElement.clientWidth;
            const left = Math.max(8, Math.min(r.left + r.width / 2 - el.offsetWidth / 2, vw - el.offsetWidth - 8));
            el.style.left = `${Math.round(left)}px`;
            el.style.top = `${Math.round(r.bottom + 8)}px`;
            clearTimeout(attTipHide.t);
            attTipHide.t = setTimeout(attTipHide, 8000);
          } catch (e) { try { diag({ kind: 'att-tip', msg: String(e && e.message || e) }); } catch {} }
        }, 1500);
      });
      li.addEventListener('mouseleave', cancel);
      li.addEventListener('pointerdown', cancel);
    } catch (e) { try { diag({ kind: 'att-tip', msg: String(e && e.message || e) }); } catch {} }
  }
  // Mantem os dois controles (cabecalho e Ajustes) sincronizados
  function syncAttachmentControls() {
    applyAttWidth();
    qa('#attachmentmodule_heading .uhub-att-li').forEach((li) => {
      const input = li.querySelector('input');
      const val = li.querySelector('.uhub-att-val');
      const rev = false;
      const pr = perRowInfo();
      if (input && pr.ok) {
        if (Number(input.min) !== pr.min) input.min = pr.min;
        if (Number(input.max) !== pr.max) input.max = pr.max;
        const iv = pr.min + pr.max - pr.n;
        if (Number(input.value) !== iv) input.value = iv;
        input.disabled = pr.max <= pr.min;
      }
      const prTxt = pr.ok ? `${pr.n} por linha` : '';
      if (val && prTxt && val.textContent !== prTxt) val.textContent = prTxt;
      const reset = li.querySelector('.uhub-att-reset');
      if (reset) {
        reset.disabled = rev ? !reviewUserSize() : !issueUserSize();
        const t = rev ? 'Voltar ao tamanho automático do modo revisão' : 'Voltar ao automático (anexos por linha)';
        if (reset.title !== t) { reset.title = t; reset.setAttribute('aria-label', t); }
      }
      if (li.hasAttribute('title')) li.removeAttribute('title');
      const lt = 'Tamanho dos anexos: arraste para a direita para aumentar (de 2 a 8 por linha). O valor fica salvo só para esta issue, inclusive no modo revisão. O botão ao lado volta ao automático.';
      if (li.dataset.uhubTip !== lt) li.dataset.uhubTip = lt;
      attTipBind(li);
      const del = li.querySelector('.uhub-att-delall');
      if (del) del.hidden = !attachmentIds().length;
    });
    document.documentElement.classList.remove('uhub-att-prop');
  }
  function buildAttachmentSection() {
    const wrap = mk('div');
    wrap.className = 'sp-section';
    wrap.innerHTML = '<div class="sp-section-title">Anexos</div>';
    const prNote = mk('div');
    prNote.className = 'sp-field';
    const prHint = mk('div');
    prHint.className = 'sp-hint';
    prHint.textContent = 'Tamanho dos anexos: use o controle "anexos por linha" no cabeçalho de Anexos (2 a 12). Vale por issue e no modo revisão; o automático escolhe sozinho.';
    prNote.appendChild(prHint);
    wrap.appendChild(prNote);
    const { row, input } = buildCheckboxRow('attProportional', 'Largura proporcional (anexo estreito ocupa menos espaço)');
    input.addEventListener('change', () => {
      savePref('attProportional', input.checked);
      syncAttachmentControls();
    });
    row.style.display = 'none';
    wrap.appendChild(row);
    return wrap;
  }
  // Campo de escolha (botoes segmentados) para prefs de texto
  function buildChoiceField({ key, label, defaultLabel, options, hint, onChange }) {
    const field = mk('div');
    field.className = 'sp-field sp-choice';
    const lb = mk('label');
    const lbSpan = mk('span');
    lbSpan.textContent = label;
    lb.appendChild(lbSpan);
    lb.appendChild(makeParamResetButton(key, defaultLabel));
    field.appendChild(lb);
    const seg = mk('div');
    seg.className = 'sp-seg';
    seg.dataset.key = key;
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', label);
    options.forEach(([v, text]) => {
      const b = mk('button');
      b.type = 'button';
      b.dataset.v = v;
      b.textContent = text;
      b.addEventListener('click', () => {
        if (prefs[key] === v) return;
        savePref(key, v);
        if (onChange) { onChange(v); return; }
        attGroupSig = '';
        applyAttachmentGrouping();
      });
      seg.appendChild(b);
    });
    field.appendChild(seg);
    const h = mk('div');
    h.className = 'sp-hint';
    field.appendChild(h);
    field._hint = hint;
    syncChoiceField(field);
    return field;
  }
  function syncChoiceField(field) {
    const seg = field.querySelector('.sp-seg');
    const key = seg.dataset.key;
    seg.querySelectorAll('button').forEach((b) => {
      const on = b.dataset.v === prefs[key];
      if (b.getAttribute('aria-pressed') !== String(on)) b.setAttribute('aria-pressed', String(on));
      b.disabled = key === 'attSens' && prefs.attGroup === 'off';
    });
    const h = field.querySelector('.sp-hint');
    const txt = field._hint ? field._hint() || '' : '';
    if (h.textContent !== txt) h.textContent = txt;
  }
  // Aplicacao do layout (idempotente)
  function applyLayout() {
    if (state.applied || state.userDisabled) return;
    if (!isInternalReview()) return;
    const activityModule = gid('activitymodule');
    const mainColumn = q1('.issue-main-column');
    if (!activityModule || !mainColumn) return;
    state.applied = true;
    state.issueKey = getIssueKey();
    document.documentElement.classList.add('uhub-wide', 'uhub-att', 'uhub-nav-collapsed');
    applyColumnWidths();
    placeDetailsInSidebar();
    placeAttachments();
    decorateAttachments();
    renderDueChip();
    bindAttachmentPreview();
    if (!state.dueTimer) state.dueTimer = setInterval(() => { if (state.applied) renderDueChip(); }, 60000);
    try {
      const mark = (nome) => {
        try {
          const nav = performance.getEntriesByType('navigation')[0] || {};
          const pins = Array.from(qa('jira-comment-pins'));
          console.info('[Jira Uhub] tempos ' + nome + ': ' + Math.round(performance.now()) + ' ms'
            + ' | HTML recebido: ' + Math.round(nav.responseEnd || 0) + ' ms'
            + ' | página: ' + document.readyState
            + ' | comentários na tela: ' + qa('.activity-comment').length
            + ' | botões Fixar existentes: ' + pins.length
            + ' | botões Fixar prontos: ' + pins.filter((p) => p.querySelector('button')).length);
        } catch (e) { chatResizeLog(e); }
      };
      mark('layout aplicado');
      [1000, 2500, 5000, 9000].forEach((ms) => setTimeout(() => mark('+' + ms + 'ms'), ms));
    } catch (e) { chatResizeLog(e); }
    decorateCopyButtons();
    buildSidebar();
    placeSidebar();
    buildSettingsPanel();
    buildHeaderSettingsButton();
    buildNotifyIndicator();
    buildLayoutToggle();
    buildNavToggle();
    document.addEventListener('pointerdown', onDocPointerDownForPanels, true);
    document.addEventListener('keydown', onDocKeyDownForPanels);
    watchHeaderHeight();
    watchAddCommentHeight();
    startReconcileObserver();
    startOverlayWatcher();
    startDetailsEditGuard();
    startAutoRefresh();
    decorateReplyButtons();
    startWaiting();
    startDrafts();
    acPreKick();
    syncStatusColor();
    document.documentElement.classList.remove('uhub-boot-pending', 'uhub-boot-head');
    disconnectBootObserver();
  }
  function disconnectBootObserver() {
    if (bootObserver) {
      bootObserver.disconnect();
      bootObserver = null;
    }
  }
  function resetLayout({ keepToggle = false } = {}) {
    try { restoreToolsMenu(); } catch {}
    try {
      const o = q1('.command-bar .ops-menus.aui-toolbar2');
      if (o) ['width', 'margin-left', 'margin-right'].forEach((p) => o.style.removeProperty(p));
      const ph = q1('header#stalker .aui-page-header');
      if (ph) ['width', 'margin-left', 'margin-right', 'box-sizing'].forEach((p) => ph.style.removeProperty(p));
      document.documentElement.classList.remove('uhub-tb-split');
    } catch (e) { try { diag({ kind: 'reset-cb', msg: String(e && e.message || e) }); } catch {} }
    try { ieClose(false); } catch {}
    resetLite();
    state.applied = false;
    syncReviewMeta();
    syncStatusColor();
    state.issueKey = null;
    document.documentElement.classList.remove(
      'uhub-wide', 'uhub-att', 'uhub-comments-collapsed', 'uhub-nav-collapsed', 'uhub-narrow', 'uhub-cstack', 'uhub-meta-open'
    );
    narrow.mode = '';
    narrow.autoCollapsed = false;
    narrow.autoExpanded = false;
    document.removeEventListener('pointerdown', onDocPointerDownForPanels, true);
    document.removeEventListener('keydown', onDocKeyDownForPanels);
    unwatchHeaderHeight();
    unwatchAddCommentHeight();
    stopReconcileObserver();
    stopOverlayWatcher();
    stopDetailsEditGuard();
    stopDrafts();
    stopWaiting();
    stopAutoRefresh();
    const addComment = gid('addcomment');
    if (addComment) addComment.classList.remove('uhub-pinned-footer', 'uhub-ac-pre', 'uhub-ac-live', 'uhub-ac-open');
    const acPhEl = gid('uhub-ac-ph');
    if (acPhEl) acPhEl.remove();
    document.documentElement.style.removeProperty('--uhub-ac-open-h');
    const acStubEl = gid('uhub-ac-stub');
    if (acStubEl) acStubEl.remove();
    const acShellEl = gid('uhub-ac-shell');
    if (acShellEl) acShellEl.remove();
    acPre.el = null;
    acPre.running = false;
    document.documentElement.style.removeProperty('--uhub-ac-ready-h');
    const sidebar = gid('uhub-sidebar');
    const activity = sidebar && sidebar.querySelector('#activitymodule');
    if (activity) {
      const main = q1('.issue-main-column');
      if (addComment && addComment.parentNode) addComment.parentNode.insertBefore(activity, addComment);
      else if (main) main.appendChild(activity);
    }
    if (sidebar) sidebar.remove();
    qa('.uhub-att-nodel').forEach((li) => li.classList.remove('uhub-att-nodel'));
    attSel.clear();
    document.documentElement.classList.remove('uhub-att-selecting', 'uhub-review');
    document.documentElement.style.removeProperty('--uhub-att-w-review');
    try {
      const rs = document.documentElement.style;
      Array.from(rs).filter((n) => n.indexOf('--uhub-') === 0 && n !== '--uhub-logo-h' && n !== '--uhub-create-h').forEach((n) => rs.removeProperty(n));
    } catch (e) { try { diag({ kind: 'reset-vars', msg: String(e && e.message || e) }); } catch {} }
    qa('.uhub-att-selected').forEach((li) => li.classList.remove('uhub-att-selected'));
    closeBetaViewer();
    qa('.uhub-reply-btn, .uhub-cmt-copy, .uhub-att-sel, .uhub-att-selbar, .uhub-att-cite, .uhub-att-rename, .uhub-att-inspect, .uhub-att-nodel-trash, .uhub-att-li, .uhub-copy-btn, #uhub-meta-close, #uhub-confirm-backdrop, #uhub-beta-viewer, #uhub-review-chip, #uhub-review-meta, #uhub-sendcheck').forEach((b) => b.remove());
    try {
      vidStop();
      qa('.uhub-pdfp, .uhub-vidp, .uhub-zp').forEach((b) => b.remove());
      qa('.uhub-pdf-on, .uhub-vid-on, .uhub-zp-on').forEach((li) => li.classList.remove('uhub-pdf-on', 'uhub-vid-on', 'uhub-zp-on'));
    } catch (e) { try { diag({ kind: 'reset-previews', msg: String(e && e.message || e) }); } catch {} }
    applyAttachmentGrouping();
    attGroupSig = '';
    attPvHide();
    qa('.uhub-att-new, .uhub-due, .uhub-att-vtag, .uhub-me-avatar').forEach((n) => n.remove());
    qa('dd.uhub-due-dd').forEach((d) => d.classList.remove('uhub-due-dd'));
    restoreDetailsFromSidebar();
    restoreAttachments();
    qa('#attachment_thumbnails li[data-uhub-att]').forEach((li) => {
      li.removeAttribute('data-uhub-att');
      li.removeAttribute('data-uhub-aspect');
      li.style.removeProperty('--uhub-aspect');
      const img = li.querySelector('img.attachment-thumb-img');
      if (img && img.dataset.uhubThumb) {
        if (img.getAttribute('src') !== img.dataset.uhubThumb) img.setAttribute('src', img.dataset.uhubThumb);
        delete img.dataset.uhubThumb;
        delete img.dataset.uhubSwap;
      }
    });
    document.documentElement.classList.remove('uhub-att-prop', 'uhub-anim', 'uhub-float', 'uhub-capped');
    try {
      qa('a.attachment-title wbr').forEach((w) => w.remove());
      qa('a.attachment-title').forEach((a) => a.normalize());
    } catch (e) { try { diag({ kind: 'reset-titles', msg: String(e && e.message || e) }); } catch {} }
    try {
      if (bindAttFitWatchers.ro) bindAttFitWatchers.ro.disconnect();
      if (bindAttFitWatchers.mo) bindAttFitWatchers.mo.disconnect();
      bindAttFitWatchers.ro = null;
      bindAttFitWatchers.mo = null;
      bindAttFitWatchers.el = null;
    } catch (e) { try { diag({ kind: 'reset-watchers', msg: String(e && e.message || e) }); } catch {} }
    qa('[data-uhub-reply]').forEach((c) => c.removeAttribute('data-uhub-reply'));
    ['uhub-settings-panel', 'uhub-notify-pop',
      'uhub-notify-status_container', 'uhub-nav-toggle', 'uhub-copy-summary'].forEach((id) => {
      const el = gid(id);
      if (el) el.remove();
    });
    ['uhub-settings-btn', 'uhub-refresh-btn'].forEach((id) => {
      const stray = gid(id);
      if (stray && !stray.closest('#uhub-settings-header-nav')) stray.remove();
    });
    if (!keepToggle) {
      const nav = gid('uhub-settings-header-nav');
      if (nav) nav.remove();
      const toggle = gid('uhub-layout-toggle');
      if (toggle) toggle.remove();
      document.documentElement.classList.remove('uhub-layout-off');
    }
  }
  // Topbar do Jira: botoes inseridos depois do carregamento (este script e outros) aumentam o bloco da
  // direita sem o Jira saber. Pedimos ao Jira para recalcular o "Mais" (ele escuta o resize) e marcamos o
  // bloco da esquerda quando ainda ha excedente (esmaece a borda em vez de cortar seco).
  function fitHeader() {
    const pr = q1('#header .aui-header-primary');
    if (pr) pr.classList.toggle('uhub-hdr-clip', pr.scrollWidth > pr.clientWidth + 1);
  }
  function refitHeader(askJira) {
    clearTimeout(refitHeader.t);
    if (askJira) requestAnimationFrame(() => { try { window.dispatchEvent(new Event('resize')); } catch {} });
    refitHeader.t = setTimeout(fitHeader, 300); // depois que o Jira reorganiza os itens
  }
  // Modo leve (issues que nao sao Internal Review): sem o layout de 3 colunas, so as funcoes de anexos
  // (selecionar, citar, excluir, tamanho, versoes, selo novo, previa) no lugar nativo do Jira.
  function attOn() { return state.applied || state.lite; }
  let liteObserver = null;
  let liteScheduled = false;
  function liteTick() {
    liteScheduled = false;
    if (!state.lite) return;
    watchTopbar();
    shortenCommentActionText(gid('activitymodule'));
    dedupeById('attachmentmodule', (m) => !!m.querySelector('.uhub-att-li, [data-uhub-att]'));
    const am = gid('attachmentmodule');
    if (am) dedupeById.attachmentmodule = am;
    decorateAttachments();
  }
  function applyLite() {
    if (true) return; // modo leve desativado: fora de Internal Review o script não age
    if (state.applied || state.lite || state.userDisabled || !gid('type-val') || isInternalReview()) return;
    state.lite = true;
    state.issueKey = getIssueKey();
    const root = document.documentElement;
    root.classList.add('uhub-att');
    root.classList.remove('uhub-boot-pending', 'uhub-boot-head');
    applyAttWidth();
    bindAttachmentPreview();
    refitHeader(false);
    liteTick();
    liteObserver = new MutationObserver(() => { if (!liteScheduled) { liteScheduled = true; requestAnimationFrame(liteTick); } });
    liteObserver.observe(document.body, { childList: true, subtree: true });
  }
  function resetLite() {
    state.lite = false;
    if (liteObserver) liteObserver.disconnect();
    liteObserver = null;
  }
  // Topbar do Jira (#033F9A): ela e responsiva (AUI), mas so recalcula quantos menus cabem quando a JANELA muda
  // de tamanho. Botoes adicionados depois (os nossos ou de outros complementos) alargam a area da direita sem
  // avisar e os menus se sobrepunham. Observamos a area da direita e pedimos o recalculo ao proprio Jira (o que
  // nao cabe vai para o "Mais" dele); se ainda assim sobrar sobreposicao, os menus da ponta saem de cena
  // (nunca o "Criar" nem o "Mais"). Vale em qualquer pagina de issue.
  let topbarRO = null;
  let topbarPinging = false;
  function watchTopbar() {
    const sec = q1('#header .aui-header-secondary');
    if (!sec || typeof ResizeObserver === 'undefined' || (topbarRO && topbarRO.el === sec)) return;
    if (topbarRO) topbarRO.disconnect();
    topbarRO = new ResizeObserver(() => {
      clearTimeout(watchTopbar.t);
      watchTopbar.t = setTimeout(() => {
        topbarPinging = true;
        window.dispatchEvent(new Event('resize'));
        topbarPinging = false;
        setTimeout(fitTopbar, 150);
      }, 50);
    });
    topbarRO.el = sec;
    topbarRO.observe(sec);
    fitTopbar();
  }
  function fitTopbar() {
    const pri = q1('#header .aui-header-primary > .aui-nav');
    const sec = q1('#header .aui-header-secondary');
    if (!pri || !sec) return;
    const root = document.documentElement;
    const lis = [...pri.children].filter((li) => li.tagName === 'LI');
    lis.forEach((li) => li.classList.remove('uhub-hdr-off'));
    root.classList.remove('uhub-hdr-1', 'uhub-hdr-2', 'uhub-hdr-3', 'uhub-hdr-4');
    const logoImg = q1('#header .aui-header-logo img');
    if (logoImg && logoImg.offsetHeight) root.style.setProperty('--uhub-logo-h', `${logoImg.offsetHeight}px`);
    const create = gid('create_link');
    if (create && create.offsetHeight) root.style.setProperty('--uhub-create-h', `${create.offsetHeight}px`);
    const fixed = [q1('#header .aui-header-before'), q1('#header .aui-header-logo')].filter(Boolean);
    const over = () => {
      const right = Math.max(0, ...fixed.concat(lis).filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect().right));
      return right > sec.getBoundingClientRect().left - 8;
    };
    const keep = (li) => li.id === 'create-menu' || !!li.querySelector('[aria-controls*="responsive"]') || /^(Mais|More)$/.test(cleanText(li.textContent));
    // 1o: menus da ponta saem (como o "Mais" do Jira faria); 2o: compacta em etapas, so o necessario
    // (1 icones mais juntos, 2 logo so com o simbolo, 3 "Criar" vira "+", 4 sai o seletor de apps)
    for (let i = lis.length - 1; i >= 0 && over(); i--) if (!keep(lis[i])) lis[i].classList.add('uhub-hdr-off');
    for (let lv = 1; lv <= 4 && over(); lv++) root.classList.add(`uhub-hdr-${lv}`);
  }
  window.addEventListener('resize', () => {
    if (topbarPinging || !state.applied) return;
    clearTimeout(fitTopbar.t);
    fitTopbar.t = setTimeout(fitTopbar, 200);
  });
  // Bootstrap Fase inicial: assim que o tipo da issue aparece no HTML (logo depois do cabecalho), ja aplica as
  // classes do layout e o botao de copiar — o cabecalho nunca aparece numa posicao e depois "pula" para outra.
  // Ate o tipo ser conhecido, o cabecalho da issue fica oculto (fracao de segundo, no mesmo carregamento do
  // HTML).
  function earlyApply() {
    if (state.applied || state.early || state.userDisabled) return;
    if (!gid('type-val')) return;
    state.early = true;
    try { console.info('[Jira Uhub] tipo da issue lido: "' + getIssueType() + '" → ' + (isInternalReview() ? 'Internal Review (layout ativado)' : 'outro tipo (layout não ativado)')); } catch (e) { try { diag({ kind: 'boot-log', err: String((e && e.message) || e) }); } catch {} }
    const root = document.documentElement;
    if (isInternalReview()) {
      root.classList.add('uhub-wide', 'uhub-att', 'uhub-nav-collapsed');
      applyColumnWidths();
      decorateCopyButtons();
      try { const rh = acReadyH(); if (rh) root.style.setProperty('--uhub-ac-ready-h', `${rh}px`); } catch (e) { acPreLog(e); }
      try { if (window.__uhubFix24h) window.__uhubFix24h(); if (window.__uhubEnsureKeyCopy) window.__uhubEnsureKeyCopy(); } catch (e) { try { diag({ kind: 'early-extras', msg: String(e && e.message || e) }); } catch {} }
    } else {
      root.classList.remove('uhub-boot-pending');
      root.classList.remove('uhub-boot-head');
    }
  }
  function bootTick() {
    earlyApply();
    if (state.applied || (state.early && isInternalReview())) watchTopbar();
    applyLayout();
    if (state.applied) document.documentElement.classList.remove('uhub-boot-head');
    else applyLite();
  }
  // Rede de seguranca: se o layout completo nao pode ser aplicado, volta tudo ao normal
  function bootValve() {
    if (state.applied) return;
    const root = document.documentElement;
    root.classList.remove('uhub-boot-pending', 'uhub-boot-head');
    if (state.early) {
      if (!state.lite) root.classList.remove('uhub-wide', 'uhub-att', 'uhub-nav-collapsed');
      else root.classList.remove('uhub-wide', 'uhub-nav-collapsed');
      const e = gid('uhub-copy-summary');
      if (e) e.remove();
    }
    disconnectBootObserver();
  }
  function startBoot() {
    state.early = false;
    document.documentElement.classList.add('uhub-boot-pending', 'uhub-boot-head');
    bootObserver = new MutationObserver(() => {
      try {
        if (document.hidden) { bootTick(); return; }
        if (startBoot.q) return;
        startBoot.q = true;
        requestAnimationFrame(() => { startBoot.q = false; try { bootTick(); } catch (e) { chatResizeLog(e); } });
      } catch (e) { chatResizeLog(e); }
    });
    bootObserver.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(bootValve, 4000);
  }
  injectStyles();
  startBoot();
  if (document.readyState !== 'loading') bootTick();
  document.addEventListener('DOMContentLoaded', bootTick);
  window.addEventListener('scroll', () => {
    if (!state.applied) return;
    positionNavToggle();
    const sp = gid('uhub-settings-panel');
    if (sp && sp.classList.contains('uhub-open')) positionSettingsPanel();
    const np = gid('uhub-notify-pop');
    if (np && np.classList.contains('uhub-open')) positionNotifyPopover();
    if (metaPopoverOpen()) positionMetaPopover();
  }, { passive: true });
  window.addEventListener('resize', () => {
    if (state.applied || state.lite || state.userDisabled) refitHeader(false);
    // so onde o layout de 3 colunas esta ativo (nao em outras issues nem no "Layout padrao")
    if (state.applied || (state.early && document.documentElement.classList.contains('uhub-wide'))) applyResponsive();
    if (state.applied) {
      positionNavToggle();
      updateSettingsWarning();
      measureEdgeFix();
      const sp = gid('uhub-settings-panel');
      if (sp && sp.classList.contains('uhub-open')) positionSettingsPanel();
      const np = gid('uhub-notify-pop');
      if (np && np.classList.contains('uhub-open')) positionNotifyPopover();
      if (metaPopoverOpen()) positionMetaPopover();
    }
  });
  // So reinicia quando a ISSUE muda. Trocar de aba (Todos/Comentarios/ Historico), abrir um link de comentario
  // etc. muda a URL da mesma issue e nao pode desmontar o layout.
  const issueKeyFromUrl = () => {
    const m = location.pathname.match(/\/browse\/([A-Z][A-Z0-9_]*-\d+)/i);
    return m ? m[1].toUpperCase() : location.pathname;
  };
  let lastIssueUrlKey = issueKeyFromUrl();
  try { startDueReminders(); } catch {}
  setInterval(() => {
    const key = issueKeyFromUrl();
    if (key !== lastIssueUrlKey) {
      lastIssueUrlKey = key;
      state.userDisabled = false;
      resetLayout();
      disconnectBootObserver();
      startBoot();
      bootTick();
    }
  }, 600);
})();