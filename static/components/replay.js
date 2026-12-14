/**
 * View 1: Conversation & tool-call replay (Chapters -> Turns -> Items)
 */
import { t } from '../i18n.js';
import {
  escapeHtml,
  formatCompact,
  formatDuration,
  formatNumber,
  renderEditsDiff,
  renderMarkdown,
} from './markdown.js';

export class ReplayView {
  constructor(container, { overview, openLightbox, onChapterChange }) {
    this.container = container;
    this.overview = overview;
    this.openLightbox = openLightbox;
    this.onChapterChange = onChapterChange;

    this.chapterCache = new Map();
    this.currentChapterId = 0;
    this.sidebarQuery = '';
    this.quickFilter = 'all'; // all | chat | thinking | media | error
    this.toolFilter = '';
    this.modelFilter = '';
    this.showSystem = false;
    this.expandThinking = false;
    this.expandToolOutputs = false;

    this._renderShell();
    this._bindEvents();
  }

  _renderShell() {
    const tools = Object.keys(this.overview.counts?.tools || {});
    const models = Object.keys(this.overview.counts?.models || {});

    this.container.innerHTML = `
      <aside class="replay-sidebar" id="replay-sidebar">
        <div class="sidebar-header">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <strong style="font-size:12.5px">${escapeHtml(t('chaptersTitle', { count: this.overview.chapters.length }))}</strong>
            <span class="pill pill-muted">${formatNumber(this.overview.summary.total_turns)} Turns</span>
          </div>
          <input id="chapter-filter-input" type="search" value="${escapeHtml(this.sidebarQuery)}" placeholder="${escapeHtml(t('chapterFilterPlaceholder'))}" />
        </div>
        <div id="chapter-list" class="chapter-list"></div>
      </aside>

      <div class="replay-main">
        <div class="replay-toolbar">
          <button id="toggle-sidebar-btn" class="btn btn-sm" title="${escapeHtml(t('toggleSidebarTitle'))}">${escapeHtml(t('toggleSidebarBtn'))}</button>
          <div class="filter-group" id="quick-filters">
            <button class="filter-chip ${this.quickFilter === 'all' ? 'active' : ''}" data-filter="all">${escapeHtml(t('filterAll'))}</button>
            <button class="filter-chip ${this.quickFilter === 'chat' ? 'active' : ''}" data-filter="chat">${escapeHtml(t('filterChat'))}</button>
            <button class="filter-chip ${this.quickFilter === 'thinking' ? 'active' : ''}" data-filter="thinking">${escapeHtml(t('filterThinking'))}</button>
            <button class="filter-chip ${this.quickFilter === 'media' ? 'active' : ''}" data-filter="media">${escapeHtml(t('filterMedia'))}</button>
            <button class="filter-chip ${this.quickFilter === 'error' ? 'active' : ''}" data-filter="error">${escapeHtml(t('filterError'))}</button>
          </div>
          <select id="tool-filter-select" class="toolbar-select">
            <option value="">${escapeHtml(t('allTools'))}</option>
            ${tools.map((tool) => `<option value="${escapeHtml(tool)}" ${this.toolFilter === tool ? 'selected' : ''}>${escapeHtml(tool)}</option>`).join('')}
          </select>
          <select id="model-filter-select" class="toolbar-select">
            <option value="">${escapeHtml(t('allModels'))}</option>
            ${models.map((m) => `<option value="${escapeHtml(m)}" ${this.modelFilter === m ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('')}
          </select>
          <label class="toggle-label"><input type="checkbox" id="chk-system" ${this.showSystem ? 'checked' : ''} /> ${escapeHtml(t('showSystemMsgs'))}</label>
          <label class="toggle-label"><input type="checkbox" id="chk-thinking" ${this.expandThinking ? 'checked' : ''} /> ${escapeHtml(t('expandThinking'))}</label>
          <label class="toggle-label"><input type="checkbox" id="chk-tools" ${this.expandToolOutputs ? 'checked' : ''} /> ${escapeHtml(t('expandToolOutputs'))}</label>
        </div>
        <div id="replay-scroll" class="replay-scroll">
          <div id="replay-content" class="replay-content"></div>
        </div>
      </div>
    `;

    this.sidebarEl = this.container.querySelector('#replay-sidebar');
    this.chapterListEl = this.container.querySelector('#chapter-list');
    this.scrollEl = this.container.querySelector('#replay-scroll');
    this.contentEl = this.container.querySelector('#replay-content');
    this._renderChapterList();
  }

  _bindEvents() {
    this.container.querySelector('#toggle-sidebar-btn').addEventListener('click', () => {
      this.sidebarEl.classList.toggle('collapsed');
    });

    this.container.querySelector('#chapter-filter-input').addEventListener('input', (e) => {
      this.sidebarQuery = e.target.value.trim().toLowerCase();
      this._renderChapterList();
    });

    this.container.querySelector('#quick-filters').addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-chip');
      if (!btn) return;
      this.quickFilter = btn.dataset.filter;
      this.container.querySelectorAll('.filter-chip').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      this._renderCurrentChapter();
    });

    this.container.querySelector('#tool-filter-select').addEventListener('change', (e) => {
      this.toolFilter = e.target.value;
      this._renderCurrentChapter();
    });

    this.container.querySelector('#model-filter-select').addEventListener('change', (e) => {
      this.modelFilter = e.target.value;
      this._renderCurrentChapter();
    });

    this.container.querySelector('#chk-system').addEventListener('change', (e) => {
      this.showSystem = e.target.checked;
      this._renderCurrentChapter();
    });

    this.container.querySelector('#chk-thinking').addEventListener('change', (e) => {
      this.expandThinking = e.target.checked;
      this._renderCurrentChapter();
    });

    this.container.querySelector('#chk-tools').addEventListener('change', (e) => {
      this.expandToolOutputs = e.target.checked;
      this._renderCurrentChapter();
    });

    this.contentEl.addEventListener('click', (e) => {
      const copyBtn = e.target.closest('.copy-code-btn');
      if (copyBtn) {
        const pre = copyBtn.parentElement.querySelector('pre');
        if (pre && navigator.clipboard) {
          navigator.clipboard.writeText(pre.innerText).then(() => {
            copyBtn.textContent = t('copied');
            setTimeout(() => { copyBtn.textContent = t('copy'); }, 1200);
          });
        }
        return;
      }

      const navChapBtn = e.target.closest('[data-goto-chapter]');
      if (navChapBtn) {
        const cid = Number(navChapBtn.dataset.gotoChapter);
        this.loadChapter(cid);
        return;
      }

      const expandOutBtn = e.target.closest('[data-expand-output]');
      if (expandOutBtn) {
        const full = expandOutBtn.dataset.fullOutput || '';
        const pre = expandOutBtn.parentElement.querySelector('pre');
        if (pre) pre.textContent = full;
        expandOutBtn.remove();
        return;
      }

      const thumb = e.target.closest('.media-thumb-btn');
      if (thumb) {
        const step = Number(thumb.dataset.mediaStep);
        const idx = Number(thumb.dataset.mediaIdx);
        const turnEl = thumb.closest('.turn-card');
        const gallery = [];
        if (turnEl) {
          turnEl.querySelectorAll('.media-thumb-btn').forEach((btn) => {
            gallery.push({
              url: btn.dataset.mediaUrl,
              caption: btn.dataset.mediaCaption,
              step: Number(btn.dataset.mediaStep),
              idx: Number(btn.dataset.mediaIdx),
            });
          });
        }
        const startIdx = gallery.findIndex((g) => g.step === step && g.idx === idx);
        this.openLightbox(gallery, Math.max(0, startIdx));
        return;
      }

      const toolHead = e.target.closest('.tool-card-head');
      if (toolHead) {
        const body = toolHead.parentElement.querySelector('.tool-card-body');
        if (body) body.classList.toggle('hidden');
      }
    });
  }

  _renderChapterList() {
    const q = this.sidebarQuery;
    const html = this.overview.chapters
      .filter((ch) => !q || ch.title.toLowerCase().includes(q) || ch.excerpt.toLowerCase().includes(q))
      .map((ch) => {
        const isActive = ch.id === this.currentChapterId;
        const turnRows = isActive
          ? `<div class="turn-sublist">
              ${ch.turn_summaries
                .map(
                  (turn) => `
                <button class="turn-nav-btn" data-jump-turn="${turn.turn_index}">
                  <span class="step-tag">#${turn.start_step}</span>
                  <span class="turn-nav-preview" title="${escapeHtml(turn.preview)}">${escapeHtml(turn.preview)}</span>
                  ${turn.has_media ? `<span title="${escapeHtml(t('hasImageTitle'))}">🖼</span>` : ''}
                  ${turn.has_error ? `<span style="color:var(--red)" title="${escapeHtml(t('hasErrorTitle'))}">●</span>` : ''}
                </button>`
                )
                .join('')}
            </div>`
          : '';

        return `
          <div class="chapter-item ${isActive ? 'active' : ''}">
            <button class="chapter-btn" data-chapter-id="${ch.id}">
              <div class="chapter-row-top">
                <span>${ch.is_checkpoint ? `Ch ${ch.id} · Checkpoint` : `Ch 0 · Start`}</span>
                <span>${escapeHtml(ch.date)}</span>
              </div>
              <div class="chapter-title" title="${escapeHtml(ch.title)}">${escapeHtml(ch.title)}</div>
              <div class="chapter-meta-row">
                <span>${ch.turn_count} turns</span>
                <span>· ${ch.tool_count} tools</span>
                <span>· ${formatCompact(ch.max_context_tokens)} ctx</span>
                ${ch.error_count > 0 ? `<span class="pill pill-red">${ch.error_count} err</span>` : ''}
              </div>
            </button>
            ${turnRows}
          </div>
        `;
      })
      .join('');

    this.chapterListEl.innerHTML = html || `<div style="padding:12px;color:var(--text-muted)">${escapeHtml(t('noMatchingChapters'))}</div>`;

    this.chapterListEl.querySelectorAll('[data-chapter-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.loadChapter(Number(btn.dataset.chapterId));
      });
    });

    this.chapterListEl.querySelectorAll('[data-jump-turn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const turnEl = this.contentEl.querySelector(`[data-turn-index="${btn.dataset.jumpTurn}"]`);
        if (turnEl) {
          turnEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });
  }

  async loadChapter(chapterId, resetScroll = true) {
    if (chapterId < 0 || chapterId >= this.overview.chapters.length) return;
    this.currentChapterId = chapterId;
    this._renderChapterList();
    if (this.onChapterChange) this.onChapterChange(chapterId);

    if (!this.chapterCache.has(chapterId)) {
      this.contentEl.innerHTML = `<div class="panel" style="text-align:center;color:var(--text-muted)">${escapeHtml(t('loadingChapter'))}</div>`;
      const res = await fetch(`/api/chapters/${chapterId}`);
      if (!res.ok) {
        this.contentEl.innerHTML = `<div class="panel">${escapeHtml(t('loadChapterFailed', { id: chapterId }))}</div>`;
        return;
      }
      const data = await res.json();
      this.chapterCache.set(chapterId, data);
    }

    this._renderCurrentChapter();
    if (resetScroll) {
      this.scrollEl.scrollTop = 0;
    }
    const activeEl = this.chapterListEl.querySelector('.chapter-item.active');
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }

  prevChapter() {
    if (this.currentChapterId > 0) this.loadChapter(this.currentChapterId - 1);
  }

  nextChapter() {
    if (this.currentChapterId < this.overview.chapters.length - 1) {
      this.loadChapter(this.currentChapterId + 1);
    }
  }

  _turnMatchesFilters(turn) {
    if (this.quickFilter === 'thinking' && !turn.has_thinking) return false;
    if (this.quickFilter === 'media' && !turn.has_media) return false;
    if (this.quickFilter === 'error' && !turn.has_error) return false;
    if (this.toolFilter && !turn.tool_names.includes(this.toolFilter)) return false;
    if (this.modelFilter && !turn.models.includes(this.modelFilter)) return false;
    return true;
  }

  _renderCurrentChapter() {
    const chap = this.chapterCache.get(this.currentChapterId);
    if (!chap) return;
    const meta = chap.meta;
    const cp = chap.checkpoint;

    const cpHtml = cp
      ? `
        <details class="checkpoint-box">
          <summary class="checkpoint-summary">
            <span>📌 Compaction Checkpoint (Step #${cp.step_index} · ${escapeHtml(cp.local_time)})</span>
            <span class="pill pill-purple">In ${formatCompact(cp.input_tokens)} · Cache ${formatCompact(cp.cache_read_tokens)}</span>
          </summary>
          <div style="margin-top:10px">${renderMarkdown(cp.content)}</div>
        </details>
      `
      : '';

    const chapterLabel = meta.is_checkpoint ? t('chapterNum', { id: meta.id }) : t('chapterInitial');
    const bannerHtml = `
      <div class="chapter-banner">
        <div class="chapter-banner-head">
          <div>
            <h2>${escapeHtml(chapterLabel)} · ${escapeHtml(meta.title)}</h2>
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;font-size:12px;color:var(--text-muted)">
              <span>Steps #${meta.start_step}–#${meta.end_step}</span>
              <span>· ${escapeHtml(meta.start_time)} → ${escapeHtml(meta.end_time)}</span>
              <span>· ${meta.turn_count} Turns</span>
              <span>· ${meta.tool_count} Tool Calls</span>
              <span>· Peak Ctx ${formatCompact(meta.max_context_tokens)}</span>
            </div>
          </div>
          <div class="chapter-nav-btns">
            <button class="btn btn-sm" data-goto-chapter="${meta.id - 1}" ${meta.id === 0 ? 'disabled' : ''}>${escapeHtml(t('prevChapter'))}</button>
            <button class="btn btn-sm" data-goto-chapter="${meta.id + 1}" ${meta.id >= this.overview.chapters.length - 1 ? 'disabled' : ''}>${escapeHtml(t('nextChapter'))}</button>
          </div>
        </div>
        ${cpHtml}
      </div>
    `;

    const filteredTurns = chap.turns.filter((turn) => this._turnMatchesFilters(turn));
    const turnsHtml = filteredTurns.map((turn) => this._renderTurn(turn)).join('');

    this.contentEl.innerHTML =
      bannerHtml +
      (turnsHtml || `<div class="panel" style="color:var(--text-muted)">${escapeHtml(t('noMatchingTurns'))}</div>`);
  }

  _renderTurn(turn) {
    const userHtml = turn.user ? this._renderUserCard(turn.user) : '';
    const itemsHtml = turn.items
      .filter((item) => {
        if (item.kind === 'SYSTEM_MESSAGE' && !this.showSystem) return false;
        if (this.modelFilter && item.kind === 'PLANNER_RESPONSE' && item.model !== this.modelFilter) {
          return false;
        }
        return true;
      })
      .map((item) => this._renderItem(item))
      .join('');

    return `
      <div class="turn-card" data-turn-index="${turn.turn_index}">
        ${userHtml}
        ${itemsHtml}
      </div>
    `;
  }

  _renderUserCard(user) {
    const extrasEntries = Object.entries(user.extras || {});
    const extrasHtml = extrasEntries.length
      ? `
        <details class="accordion">
          <summary>${escapeHtml(t('extraMetadata', { keys: extrasEntries.map(([k]) => k).join(', ') }))}</summary>
          <div class="accordion-body">
            ${extrasEntries
              .map(
                ([k, v]) =>
                  `<div style="margin-bottom:8px"><strong>${escapeHtml(k)}</strong><pre class="output-pre">${escapeHtml(v)}</pre></div>`
              )
              .join('')}
          </div>
        </details>
      `
      : '';

    const mediaHtml = (user.media || []).length
      ? `<div class="media-grid">
          ${user.media
            .map((m) =>
              m.exists
                ? `<button class="media-thumb-btn" type="button" data-media-step="${user.step_index}" data-media-idx="${m.idx}" data-media-url="${escapeHtml(m.url)}" data-media-caption="Step #${user.step_index} · ${escapeHtml(m.filename)}">
                    <img src="${escapeHtml(m.url)}" alt="${escapeHtml(m.filename)}" loading="lazy" />
                    <span class="step-tag">${escapeHtml(m.filename.slice(0, 24))}</span>
                  </button>`
                : `<span class="media-missing" title="${escapeHtml(t('missingLocalFileTitle'))}">🖼 ${escapeHtml(m.filename)} (${escapeHtml(t('missingLocalFile'))})</span>`
            )
            .join('')}
        </div>`
      : '';

    return `
      <div class="msg-card msg-user" data-step="${user.step_index}">
        <div class="msg-header">
          <div class="msg-header-left">
            <span class="pill pill-accent">USER</span>
            <span class="step-tag">Step #${user.step_index}</span>
          </div>
          <div class="msg-header-right">
            <span class="step-tag">${escapeHtml(user.local_time)}</span>
          </div>
        </div>
        <div class="msg-body">
          ${renderMarkdown(user.text)}
          ${mediaHtml}
          ${extrasHtml}
        </div>
      </div>
    `;
  }

  _renderItem(item) {
    if (item.kind === 'SYSTEM_MESSAGE') {
      const catColor = {
        reminder: 'pill-muted',
        background_task: 'pill-cyan',
        plan_review: 'pill-purple',
        agent_message: 'pill-amber',
        other: 'pill-muted',
      }[item.category] || 'pill-muted';
      return `
        <div class="msg-system" data-step="${item.step_index}">
          <details>
            <summary style="cursor:pointer;display:flex;align-items:center;gap:8px">
              <span class="pill ${catColor}">SYS · ${escapeHtml(item.category)}</span>
              <span class="step-tag">#${item.step_index}</span>
              <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(item.summary)}</span>
              <span class="step-tag">${escapeHtml(item.local_time)}</span>
            </summary>
            <pre class="output-pre">${escapeHtml(item.body)}</pre>
          </details>
        </div>
      `;
    }

    if (item.kind === 'ERROR_MESSAGE') {
      return `
        <div class="msg-card msg-error" data-step="${item.step_index}">
          <div class="msg-header">
            <div class="msg-header-left">
              <span class="pill pill-red">ERROR_MESSAGE</span>
              <span class="step-tag">Step #${item.step_index}</span>
            </div>
            <span class="step-tag">${escapeHtml(item.local_time)}</span>
          </div>
          <div class="msg-body"><pre class="output-pre" style="margin:0">${escapeHtml(item.error)}</pre></div>
        </div>
      `;
    }

    if (item.kind === 'GENERIC') {
      return `
        <div class="msg-card" data-step="${item.step_index}">
          <div class="msg-header">
            <div class="msg-header-left">
              <span class="pill pill-muted">GENERIC</span>
              <span class="step-tag">Step #${item.step_index}</span>
              <span class="pill ${item.status === 'ERROR' ? 'pill-red' : 'pill-muted'}">${escapeHtml(item.status)}</span>
            </div>
            <span class="step-tag">${escapeHtml(item.local_time)}</span>
          </div>
          <div class="msg-body"><pre class="output-pre" style="margin:0">${escapeHtml(item.error || item.output)}</pre></div>
        </div>
      `;
    }

    const isHydrogen = (item.model || '').includes('hydrogen');
    const modelShort = (item.model || 'model').replace('gemini-4-', '');
    const cacheDenom = item.input_tokens + item.cache_read_tokens;
    const hitRate = cacheDenom > 0 ? Math.round((item.cache_read_tokens / cacheDenom) * 100) : 0;

    const thinkingHtml =
      item.thinking && this.quickFilter !== 'chat'
        ? `
        <details class="accordion thinking-acc" ${this.expandThinking ? 'open' : ''}>
          <summary>
            <span>💭 Thinking (${formatNumber(item.thinking.length)} chars)</span>
          </summary>
          <div class="accordion-body thinking-text">${escapeHtml(item.thinking)}</div>
        </details>
      `
        : '';

    const contentHtml = item.content ? renderMarkdown(item.content) : '';
    const errHtml = item.error
      ? `<div style="margin-top:8px;color:var(--red);font-family:var(--font-mono);font-size:12px">Error: ${escapeHtml(item.error)}</div>`
      : '';

    const tools =
      this.quickFilter === 'chat'
        ? []
        : (item.tool_executions || []).filter(
            (te) => !this.toolFilter || te.name === this.toolFilter
          );

    const toolsHtml = tools.length
      ? `<div class="tool-list">${tools.map((te) => this._renderToolExecution(te)).join('')}</div>`
      : '';

    return `
      <div class="msg-card msg-model ${isHydrogen ? 'is-hydrogen' : ''}" data-step="${item.step_index}">
        <div class="msg-header">
          <div class="msg-header-left">
            <span class="pill ${isHydrogen ? 'pill-purple' : 'pill-green'}">${escapeHtml(modelShort)}</span>
            <span class="step-tag">Step #${item.step_index}</span>
            ${item.status !== 'DONE' ? `<span class="pill pill-red">${escapeHtml(item.status)}</span>` : ''}
          </div>
          <div class="msg-header-right">
            <span class="pill pill-muted" title="Input / Cache Read / Output">
              in ${formatCompact(item.input_tokens)} · cache ${formatCompact(item.cache_read_tokens)} (${hitRate}%) · out ${formatCompact(item.output_tokens)}
            </span>
            <span class="step-tag">${escapeHtml(item.local_time)}</span>
          </div>
        </div>
        <div class="msg-body">
          ${thinkingHtml}
          ${contentHtml}
          ${errHtml}
          ${toolsHtml}
        </div>
      </div>
    `;
  }

  _renderToolExecution(te) {
    const name = te.name;
    const args = te.args || {};
    const hasErr = Boolean(te.error) || ['ERROR', 'CANCELED', 'INVALID', 'INTERRUPTED'].includes(te.status);
    const resultStepAttr = te.result_step_index !== null && te.result_step_index !== undefined
      ? `data-step="${te.result_step_index}"`
      : '';

    if (name === 'exit_plan_mode' || name === 'enter_plan_mode') {
      const text = name === 'exit_plan_mode' ? args.plan || '' : args.reason || '';
      const label = name === 'exit_plan_mode' ? t('planExitLabel') : t('planEnterLabel');
      return `
        <div class="plan-handoff" ${resultStepAttr}>
          <details ${this.expandToolOutputs ? 'open' : ''}>
            <summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;font-weight:600;font-size:12.5px;color:var(--purple)">
              <span>${label}</span>
              <span class="step-tag">${te.result_step_index !== null ? `Result #${te.result_step_index}` : te.status}</span>
            </summary>
            <div style="margin-top:8px">${renderMarkdown(text)}</div>
          </details>
        </div>
      `;
    }

    let subtitle = '';
    let bodyHtml = '';
    const defaultOpen = this.expandToolOutputs || hasErr;

    if (name === 'edit_file') {
      subtitle = args.Path || '';
      bodyHtml = renderEditsDiff(args);
    } else if (name === 'update_steps') {
      const steps = Array.isArray(args.steps) ? args.steps : [];
      const done = steps.filter((s) => s.status === 'done').length;
      subtitle = `${done}/${steps.length} done`;
      const pct = steps.length ? Math.round((done / steps.length) * 100) : 0;
      const icons = { done: '✅', in_progress: '🔄', pending: '⬜', skipped: '⏭', failed: '❌' };
      bodyHtml = `
        <div class="steps-progress"><div class="steps-progress-bar" style="width:${pct}%"></div></div>
        <ul class="checklist">
          ${steps
            .map(
              (s) =>
                `<li><span>${icons[s.status] || '•'}</span><span style="${s.status === 'done' ? 'text-decoration:line-through;color:var(--text-muted)' : ''}">${escapeHtml(s.title)}</span></li>`
            )
            .join('')}
        </ul>
      `;
    } else if (name === 'run_command') {
      subtitle = args.toolSummary || args.CommandLine || '';
      const exitBadge =
        te.exit_code !== null && te.exit_code !== undefined
          ? `<span class="pill ${te.exit_code === 0 ? 'pill-green' : 'pill-red'}">exit ${te.exit_code}</span>`
          : '';
      const bgBadge = te.is_background ? `<span class="pill pill-cyan">BACKGROUND</span>` : '';
      const bypassBadge = args.BypassSandbox ? `<span class="pill pill-amber">BypassSandbox</span>` : '';
      bodyHtml = `
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px">${exitBadge}${bgBadge}${bypassBadge}</div>
        <div class="cmd-box">$ ${escapeHtml(args.CommandLine || '')}</div>
        ${this._renderCollapsibleOutput(te.output, te.error)}
      `;
    } else if (name === 'read_file') {
      const range = args.StartLine || args.EndLine ? ` (L${args.StartLine ?? 1}–${args.EndLine ?? 'EOF'})` : '';
      subtitle = `${args.Path || ''}${range}`;
      bodyHtml = this._renderCollapsibleOutput(te.output, te.error);
    } else if (name === 'write_file') {
      subtitle = args.Path || '';
      const content = args.Content || '';
      const lines = content.split('\n');
      const preview = lines.length > 40 ? lines.slice(0, 40).join('\n') + `\n${t('moreLines', { count: lines.length - 40 })}` : content;
      bodyHtml = `<pre class="output-pre">${escapeHtml(preview)}</pre>${this._renderCollapsibleOutput(te.output, te.error)}`;
    } else if (name === 'search_web') {
      subtitle = args.query || '';
      bodyHtml = this._renderCollapsibleOutput(te.output, te.error);
    } else {
      subtitle = JSON.stringify(args).slice(0, 90);
      bodyHtml = `<pre class="output-pre">${escapeHtml(JSON.stringify(args, null, 2))}</pre>${this._renderCollapsibleOutput(te.output, te.error)}`;
    }

    const durBadge = te.duration_ms !== null && te.duration_ms !== undefined
      ? `<span class="pill pill-muted">${formatDuration(te.duration_ms)}</span>`
      : '';
    const statusBadge = hasErr
      ? `<span class="pill pill-red">${escapeHtml(te.status)}</span>`
      : te.is_background
        ? `<span class="pill pill-cyan">RUNNING</span>`
        : '';

    return `
      <div class="tool-card ${hasErr ? 'tool-err' : ''}" ${resultStepAttr}>
        <div class="tool-card-head">
          <div class="tool-card-title">
            <span class="pill pill-accent">${escapeHtml(name)}</span>
            <span class="tool-path" title="${escapeHtml(subtitle)}">${escapeHtml(subtitle)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
            ${statusBadge}
            ${durBadge}
            ${te.result_step_index !== null ? `<span class="step-tag">#${te.result_step_index}</span>` : ''}
          </div>
        </div>
        <div class="tool-card-body ${defaultOpen ? '' : 'hidden'}">
          ${bodyHtml}
        </div>
      </div>
    `;
  }

  _renderCollapsibleOutput(output, error) {
    let html = '';
    if (error) {
      html += `<pre class="output-pre" style="border-color:var(--red);color:var(--red)">${escapeHtml(error)}</pre>`;
    }
    if (output) {
      const lines = output.split('\n');
      if (lines.length > 25) {
        const truncated = lines.slice(0, 25).join('\n');
        html += `
          <div>
            <pre class="output-pre">${escapeHtml(truncated)}</pre>
            <button class="btn btn-sm" style="margin-top:6px" data-expand-output="1" data-full-output="${escapeHtml(output)}">${escapeHtml(t('expandAllOutput', { count: lines.length }))}</button>
          </div>
        `;
      } else {
        html += `<pre class="output-pre">${escapeHtml(output)}</pre>`;
      }
    }
    return html;
  }

  async scrollToStep(stepIndex) {
    const res = await fetch(`/api/step/${stepIndex}`);
    if (!res.ok) return;
    const loc = await res.json();

    let needsRerender = false;
    if (this.quickFilter !== 'all') {
      this.quickFilter = 'all';
      this.container.querySelectorAll('.filter-chip').forEach((b) => {
        b.classList.toggle('active', b.dataset.filter === 'all');
      });
      needsRerender = true;
    }
    if (this.toolFilter || this.modelFilter) {
      this.toolFilter = '';
      this.modelFilter = '';
      this.container.querySelector('#tool-filter-select').value = '';
      this.container.querySelector('#model-filter-select').value = '';
      needsRerender = true;
    }
    if (!this.showSystem) {
      this.showSystem = true;
      this.container.querySelector('#chk-system').checked = true;
      needsRerender = true;
    }

    if (this.currentChapterId !== loc.chapter_id || !this.chapterCache.has(loc.chapter_id)) {
      await this.loadChapter(loc.chapter_id, false);
    } else if (needsRerender) {
      this._renderCurrentChapter();
    }

    const target = this.contentEl.querySelector(`[data-step="${stepIndex}"]`);
    if (target) {
      const parentDetails = target.closest('details');
      if (parentDetails) parentDetails.open = true;
      const ownDetails = target.querySelector('details');
      if (ownDetails) ownDetails.open = true;
      const toolBody = target.querySelector('.tool-card-body.hidden');
      if (toolBody) toolBody.classList.remove('hidden');

      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.classList.add('step-highlight');
      setTimeout(() => target.classList.remove('step-highlight'), 2400);
    }
  }

  refreshLanguage() {
    const wasCollapsed = this.sidebarEl?.classList.contains('collapsed');
    const prevScroll = this.scrollEl ? this.scrollEl.scrollTop : 0;
    this._renderShell();
    this._bindEvents();
    if (wasCollapsed) this.sidebarEl.classList.add('collapsed');
    this._renderCurrentChapter();
    if (this.scrollEl) this.scrollEl.scrollTop = prevScroll;
  }
}
