/**
 * Main entry point for Antigravity Viewer.
 */
import { applyStaticI18n, t, toggleLang } from './i18n.js';
import { escapeHtml, formatNumber } from './components/markdown.js';
import { ReplayView } from './components/replay.js';
import { TelemetryView } from './components/telemetry.js';
import { ExecutionView } from './components/execution.js';
import { CodebaseView } from './components/codebase.js';

const state = {
  overview: null,
  sessionsMeta: null,
  activeView: 'replay',
  views: {},
  lightboxGallery: [],
  lightboxIndex: 0,
  lightbox: null,
  searchUi: null,
};

function initTheme() {
  const saved = localStorage.getItem('agy-viewer-theme') || 'dark';
  document.documentElement.setAttribute('data-theme', saved);
  document.getElementById('theme-toggle').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('agy-viewer-theme', next);
  });
}

function initLanguage() {
  const btn = document.getElementById('lang-toggle');
  const syncUi = () => {
    applyStaticI18n(document);
    btn.textContent = t('langToggleButton');
  };
  syncUi();

  btn.addEventListener('click', () => {
    toggleLang();
    syncUi();
    if (state.sessionsMeta) {
      renderSessionOptions(state.sessionsMeta);
    }
    if (state.overview?.empty) {
      renderEmptyState(state.overview.brain_dir);
    }
    if (state.searchUi) {
      state.searchUi.clear();
    }
    Object.values(state.views).forEach((v) => {
      if (v && typeof v.refreshLanguage === 'function') {
        v.refreshLanguage();
      }
    });
  });
}

function showTooltip(clientX, clientY, html) {
  const tip = document.getElementById('chart-tooltip');
  tip.innerHTML = html;
  tip.classList.remove('hidden');
  const pad = 14;
  let left = clientX + pad;
  let top = clientY + pad;
  const rect = tip.getBoundingClientRect();
  if (left + rect.width > window.innerWidth - 10) {
    left = clientX - rect.width - pad;
  }
  if (top + rect.height > window.innerHeight - 10) {
    top = clientY - rect.height - pad;
  }
  tip.style.left = `${Math.max(6, left)}px`;
  tip.style.top = `${Math.max(6, top)}px`;
}

function hideTooltip() {
  document.getElementById('chart-tooltip').classList.add('hidden');
}

function setupLightbox() {
  const lb = document.getElementById('lightbox');
  const img = document.getElementById('lightbox-img');
  const caption = document.getElementById('lightbox-caption');
  const prevBtn = document.getElementById('lightbox-prev');
  const nextBtn = document.getElementById('lightbox-next');

  function render() {
    const item = state.lightboxGallery[state.lightboxIndex];
    if (!item) return;
    img.src = item.url;
    caption.textContent = `${item.caption} (${state.lightboxIndex + 1}/${state.lightboxGallery.length})`;
    prevBtn.disabled = state.lightboxIndex <= 0;
    nextBtn.disabled = state.lightboxIndex >= state.lightboxGallery.length - 1;
  }

  function close() {
    lb.classList.add('hidden');
    img.src = '';
  }

  document.getElementById('lightbox-close').addEventListener('click', close);
  lb.querySelector('.lightbox-backdrop').addEventListener('click', close);
  prevBtn.addEventListener('click', () => {
    if (state.lightboxIndex > 0) {
      state.lightboxIndex--;
      render();
    }
  });
  nextBtn.addEventListener('click', () => {
    if (state.lightboxIndex < state.lightboxGallery.length - 1) {
      state.lightboxIndex++;
      render();
    }
  });

  return {
    open(gallery, startIdx = 0) {
      if (!gallery || !gallery.length) return;
      state.lightboxGallery = gallery;
      state.lightboxIndex = startIdx;
      render();
      lb.classList.remove('hidden');
    },
    close,
    isOpen: () => !lb.classList.contains('hidden'),
  };
}

async function switchView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  document.querySelectorAll('.view-pane').forEach((pane) => {
    pane.classList.toggle('active', pane.id === `view-${viewName}`);
  });
  const view = state.views[viewName];
  if (view && typeof view.mount === 'function') {
    await view.mount();
  }
}

async function jumpToStep(stepIndex) {
  await switchView('replay');
  if (state.views.replay) {
    await state.views.replay.scrollToStep(stepIndex);
  }
}

function setupGlobalSearch() {
  const input = document.getElementById('global-search-input');
  const dropdown = document.getElementById('search-dropdown');
  let timer = null;

  function highlightMatch(text, query) {
    const safe = escapeHtml(text);
    if (!query) return safe;
    const escapedQ = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try {
      return safe.replace(new RegExp(`(${escapedQ})`, 'ig'), '<mark>$1</mark>');
    } catch {
      return safe;
    }
  }

  async function runSearch(q) {
    if (!q.trim()) {
      dropdown.classList.add('hidden');
      dropdown.innerHTML = '';
      return;
    }
    const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&limit=60`);
    if (!res.ok) return;
    const data = await res.json();
    if (!data.results.length) {
      dropdown.innerHTML = `<div class="search-header"><span>${escapeHtml(t('searchNoMatch', { query: q }))}</span></div>`;
      dropdown.classList.remove('hidden');
      return;
    }

    dropdown.innerHTML = `
      <div class="search-header">
        <span>${escapeHtml(t('searchSummary', { total: formatNumber(data.total_matches), shown: data.results.length }))}</span>
        <span style="font-size:11px">${escapeHtml(t('searchClickHint'))}</span>
      </div>
      ${data.results
        .map(
          (r) => `
        <div class="search-item" data-step-jump="${r.step_index}">
          <div class="search-item-meta">
            <span class="pill pill-accent">${escapeHtml(r.type)}</span>
            ${r.tool_name ? `<span class="pill pill-muted">${escapeHtml(r.tool_name)}</span>` : ''}
            <span>Ch ${r.chapter_id} · #${r.step_index}</span>
            <span>${escapeHtml(r.ts)}</span>
          </div>
          <div class="search-item-snippet">${highlightMatch(r.snippet, q)}</div>
        </div>
      `
        )
        .join('')}
    `;
    dropdown.classList.remove('hidden');
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => runSearch(input.value), 220);
  });

  input.addEventListener('focus', () => {
    if (dropdown.innerHTML.trim()) dropdown.classList.remove('hidden');
  });

  dropdown.addEventListener('click', (e) => {
    const item = e.target.closest('[data-step-jump]');
    if (!item) return;
    const stepIdx = Number(item.dataset.stepJump);
    dropdown.classList.add('hidden');
    jumpToStep(stepIdx);
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-wrap')) {
      dropdown.classList.add('hidden');
    }
  });

  return {
    input,
    dropdown,
    clear() {
      input.value = '';
      dropdown.innerHTML = '';
      dropdown.classList.add('hidden');
    },
  };
}

function renderSessionOptions(sessionsPayload) {
  state.sessionsMeta = sessionsPayload;
  const select = document.getElementById('session-select');
  const sessions = sessionsPayload.sessions || [];
  if (!sessions.length) {
    select.innerHTML = `<option value="">${escapeHtml(t('noLocalSessions'))}</option>`;
    select.disabled = true;
    return;
  }

  select.disabled = false;
  select.innerHTML = sessions
    .map((s) => {
      const sizeMb = (s.size_bytes / (1024 * 1024)).toFixed(1);
      const shortId = s.id.slice(0, 8);
      const label = `[${shortId}] ${s.preview} (${sizeMb} MB)`;
      return `<option value="${escapeHtml(s.id)}">${escapeHtml(label)}</option>`;
    })
    .join('');

  if (sessionsPayload.active_id) {
    select.value = sessionsPayload.active_id;
  }
}

function setStatusToast(msg, isError = false) {
  const el = document.getElementById('status-toast');
  if (!el) return;
  if (!msg) {
    el.textContent = '';
    el.classList.add('hidden');
    el.classList.remove('pill-red');
    return;
  }
  el.textContent = msg;
  el.classList.remove('hidden');
  el.classList.toggle('pill-red', isError);
}

function renderEmptyState(brainDir) {
  setStatusToast('');
  const html = `
    <div class="empty-state">
      <h2>${escapeHtml(t('emptyTitle'))}</h2>
      <p style="color:var(--text-muted)">
        ${escapeHtml(t('emptyScannedDir'))}<code>${escapeHtml(brainDir || '')}</code>
      </p>
      <p>${escapeHtml(t('emptyHint'))}</p>
      <pre class="output-pre">npx antigravity-viewer /path/to/transcript_full.jsonl
# ${escapeHtml(t('sessionSelectTitle'))} / custom brain dir
npx antigravity-viewer --brain-dir /path/to/brain</pre>
    </div>
  `;
  document.getElementById('view-replay').innerHTML = html;
  document.getElementById('view-telemetry').innerHTML = '';
  document.getElementById('view-execution').innerHTML = '';
  document.getElementById('view-codebase').innerHTML = '';
  state.views = {};
}

async function applyOverview(overview) {
  state.overview = overview;
  if (overview.empty) {
    renderEmptyState(overview.brain_dir);
    return;
  }

  const sizeMb = (overview.file.size_bytes / (1024 * 1024)).toFixed(1);
  const selectEl = document.getElementById('session-select');
  if (selectEl) {
    selectEl.title = `${overview.file.name} · ${sizeMb} MB · ${formatNumber(overview.summary.total_steps)} steps`;
  }
  setStatusToast('');

  state.views.replay = new ReplayView(document.getElementById('view-replay'), {
    overview,
    openLightbox: (gallery, idx) => state.lightbox.open(gallery, idx),
  });
  state.views.telemetry = new TelemetryView(document.getElementById('view-telemetry'), {
    overview,
    showTooltip,
    hideTooltip,
    onJumpStep: jumpToStep,
  });
  state.views.execution = new ExecutionView(document.getElementById('view-execution'), {
    showTooltip,
    hideTooltip,
    onJumpStep: jumpToStep,
  });
  state.views.codebase = new CodebaseView(document.getElementById('view-codebase'), {
    onJumpStep: jumpToStep,
  });

  await state.views.replay.loadChapter(0);
  if (state.activeView !== 'replay') {
    await switchView(state.activeView);
  }
}

function setupSessionSwitcher() {
  const select = document.getElementById('session-select');
  const refreshBtn = document.getElementById('session-refresh-btn');

  select.addEventListener('change', async () => {
    const sid = select.value;
    if (!sid) return;
    select.disabled = true;
    setStatusToast(t('switchingSession'));
    state.searchUi.clear();
    try {
      const res = await fetch('/api/sessions/select', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: sid }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      await applyOverview(data.overview);
    } catch (err) {
      console.error(err);
      setStatusToast(t('switchFailed', { msg: err.message }), true);
    } finally {
      select.disabled = false;
    }
  });

  refreshBtn.addEventListener('click', async () => {
    refreshBtn.disabled = true;
    try {
      const res = await fetch('/api/sessions?refresh=1');
      if (res.ok) {
        const data = await res.json();
        renderSessionOptions(data);
      }
    } finally {
      refreshBtn.disabled = false;
    }
  });
}

async function bootstrap() {
  initTheme();
  initLanguage();
  state.lightbox = setupLightbox();
  state.searchUi = setupGlobalSearch();
  setupSessionSwitcher();

  const [sessionsRes, overviewRes] = await Promise.all([
    fetch('/api/sessions'),
    fetch('/api/overview'),
  ]);

  if (sessionsRes.ok) {
    renderSessionOptions(await sessionsRes.json());
  }
  const overview = await overviewRes.json();
  await applyOverview(overview);

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  document.addEventListener('keydown', (e) => {
    const activeTag = (document.activeElement?.tagName || '').toLowerCase();
    const isTyping = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';

    if (e.key === 'Escape') {
      if (state.lightbox.isOpen()) {
        state.lightbox.close();
      } else if (!state.searchUi.dropdown.classList.contains('hidden')) {
        state.searchUi.dropdown.classList.add('hidden');
        state.searchUi.input.blur();
      }
      return;
    }

    if (isTyping) return;

    if (e.key === '/') {
      e.preventDefault();
      state.searchUi.input.focus();
      state.searchUi.input.select();
    } else if (e.key === '[' && state.activeView === 'replay' && state.views.replay) {
      state.views.replay.prevChapter();
    } else if (e.key === ']' && state.activeView === 'replay' && state.views.replay) {
      state.views.replay.nextChapter();
    }
  });
}

bootstrap().catch((err) => {
  console.error(err);
  document.getElementById('view-replay').innerHTML =
    `<div class="dash-page"><div class="panel" style="color:var(--red)">${escapeHtml(t('initFailed', { msg: err.message }))}</div></div>`;
});
