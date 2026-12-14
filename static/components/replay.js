/**
 * View 1: Reader-First conversation replay with on-demand engineering trace.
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
    this.activeTurnIndex = null;
    this.expandedChapters = new Set([0]);
    this.sidebarQuery = '';
    this.viewMode = 'reader'; // 'reader' | 'trace'
    this.quickFilter = 'all'; // all | thinking | media | error
    this.toolFilter = '';
    this.modelFilter = '';
    this.showSystem = false;
    this.expandThinking = false;
    this.expandToolOutputs = false;
    this.filterPopoverOpen = false;

    this._onDocClick = (e) => {
      if (this.filterPopoverOpen && !e.target.closest('.filter-popover-wrap')) {
        this.filterPopoverOpen = false;
        const pop = this.container.querySelector('#filter-popover');
        if (pop) pop.classList.add('hidden');
      }
    };
    document.addEventListener('click', this._onDocClick);

    this._renderShell();
    this._bindEvents();
  }

  _activeFilterCount() {
    let cnt = 0;
    if (this.quickFilter !== 'all') cnt++;
    if (this.toolFilter) cnt++;
    if (this.modelFilter) cnt++;
    if (this.showSystem) cnt++;
    return cnt;
  }

  _renderShell() {
    const tools = Object.keys(this.overview.counts?.tools || {});
    const models = Object.keys(this.overview.counts?.models || {});
    const filterCount = this._activeFilterCount();

    this.container.innerHTML = `
      <aside class="replay-sidebar" id="replay-sidebar">
        <div class="sidebar-header">
          <div class="sidebar-header-top">
            <span>${escapeHtml(t('sidebarChapters'))}</span>
            <span class="pill pill-muted">${this.overview.chapters.length}</span>
          </div>
          <input id="chapter-filter-input" type="search" value="${escapeHtml(this.sidebarQuery)}" placeholder="${escapeHtml(t('chapterFilterPlaceholder'))}" />
        </div>
        <div id="chapter-list" class="chapter-list"></div>
      </aside>

      <div class="replay-main">
        <div class="replay-toolbar">
          <div class="replay-toolbar-left">
            <button id="toggle-sidebar-btn" class="btn btn-sm btn-ghost" title="${escapeHtml(t('toggleSidebarTitle'))}">${escapeHtml(t('toggleSidebarBtn'))}</button>
            <div class="segmented" id="view-mode-switch">
              <button class="seg-btn ${this.viewMode === 'reader' ? 'active' : ''}" data-mode="reader">${escapeHtml(t('modeReader'))}</button>
              <button class="seg-btn ${this.viewMode === 'trace' ? 'active' : ''}" data-mode="trace">${escapeHtml(t('modeTrace'))}</button>
            </div>
          </div>

          <div class="filter-popover-wrap">
            <button id="filter-popover-btn" class="btn btn-sm btn-ghost" type="button">
              ${escapeHtml(t('filtersBtn'))} ▾
              ${filterCount > 0 ? `<span class="pill pill-accent" style="margin-left:2px">${filterCount}</span>` : ''}
            </button>
            <div id="filter-popover" class="filter-popover ${this.filterPopoverOpen ? '' : 'hidden'}">
              <div class="popover-section">
                <div class="filter-group" id="quick-filters">
                  <button class="filter-chip ${this.quickFilter === 'all' ? 'active' : ''}" data-filter="all">${escapeHtml(t('filterAll'))}</button>
                  <button class="filter-chip ${this.quickFilter === 'thinking' ? 'active' : ''}" data-filter="thinking">${escapeHtml(t('filterThinking'))}</button>
                  <button class="filter-chip ${this.quickFilter === 'media' ? 'active' : ''}" data-filter="media">${escapeHtml(t('filterMedia'))}</button>
                  <button class="filter-chip ${this.quickFilter === 'error' ? 'active' : ''}" data-filter="error">${escapeHtml(t('filterError'))}</button>
                </div>
              </div>
              <div class="popover-section popover-row">
                <select id="tool-filter-select" class="toolbar-select">
                  <option value="">${escapeHtml(t('allTools'))}</option>
                  ${tools.map((tool) => `<option value="${escapeHtml(tool)}" ${this.toolFilter === tool ? 'selected' : ''}>${escapeHtml(tool)}</option>`).join('')}
                </select>
                <select id="model-filter-select" class="toolbar-select">
                  <option value="">${escapeHtml(t('allModels'))}</option>
                  ${models.map((m) => `<option value="${escapeHtml(m)}" ${this.modelFilter === m ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('')}
                </select>
              </div>
              <div class="popover-section popover-checks">
                <label class="toggle-label"><input type="checkbox" id="chk-system" ${this.showSystem ? 'checked' : ''} /> ${escapeHtml(t('showSystemMsgs'))}</label>
                <label class="toggle-label"><input type="checkbox" id="chk-thinking" ${this.expandThinking ? 'checked' : ''} /> ${escapeHtml(t('expandThinking'))}</label>
                <label class="toggle-label"><input type="checkbox" id="chk-tools" ${this.expandToolOutputs ? 'checked' : ''} /> ${escapeHtml(t('expandToolOutputs'))}</label>
              </div>
              <div class="popover-footer">
                <button id="reset-filters-btn" class="btn btn-sm btn-ghost" type="button">${escapeHtml(t('resetFilters'))}</button>
              </div>
            </div>
          </div>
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
    this._renderSidebarTree();
  }

  _bindEvents() {
    this.container.querySelector('#toggle-sidebar-btn').addEventListener('click', () => {
      this.sidebarEl.classList.toggle('collapsed');
    });

    this.container.querySelector('#view-mode-switch').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mode]');
      if (!btn) return;
      this.viewMode = btn.dataset.mode;
      this.container.querySelectorAll('#view-mode-switch .seg-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      this._renderCurrentChapter();
    });

    this.container.querySelector('#filter-popover-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      this.filterPopoverOpen = !this.filterPopoverOpen;
      this.container.querySelector('#filter-popover').classList.toggle('hidden', !this.filterPopoverOpen);
    });

    this.container.querySelector('#chapter-filter-input').addEventListener('input', (e) => {
      this.sidebarQuery = e.target.value.trim().toLowerCase();
      this._renderSidebarTree();
    });

    this.container.querySelector('#quick-filters').addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-chip');
      if (!btn) return;
      this.quickFilter = btn.dataset.filter;
      this.container.querySelectorAll('.filter-chip').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      this._updateFilterBadge();
      this._renderCurrentChapter();
    });

    this.container.querySelector('#tool-filter-select').addEventListener('change', (e) => {
      this.toolFilter = e.target.value;
      this._updateFilterBadge();
      this._renderCurrentChapter();
    });

    this.container.querySelector('#model-filter-select').addEventListener('change', (e) => {
      this.modelFilter = e.target.value;
      this._updateFilterBadge();
      this._renderCurrentChapter();
    });

    this.container.querySelector('#chk-system').addEventListener('change', (e) => {
      this.showSystem = e.target.checked;
      this._updateFilterBadge();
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

    this.container.querySelector('#reset-filters-btn').addEventListener('click', () => {
      this.quickFilter = 'all';
      this.toolFilter = '';
      this.modelFilter = '';
      this.showSystem = false;
      this.expandThinking = false;
      this.expandToolOutputs = false;
      this.container.querySelectorAll('.filter-chip').forEach((b) => {
        b.classList.toggle('active', b.dataset.filter === 'all');
      });
      this.container.querySelector('#tool-filter-select').value = '';
      this.container.querySelector('#model-filter-select').value = '';
      this.container.querySelector('#chk-system').checked = false;
      this.container.querySelector('#chk-thinking').checked = false;
      this.container.querySelector('#chk-tools').checked = false;
      this._updateFilterBadge();
      this._renderCurrentChapter();
    });

    this.contentEl.addEventListener('click', (e) => {
      const copyBtn = e.target.closest('.copy-code-btn');
      if (copyBtn) {
        const pre = copyBtn.closest('.code-wrap')?.querySelector('pre');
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
        this.loadChapter(Number(navChapBtn.dataset.gotoChapter));
        return;
      }

      const metaBtn = e.target.closest('[data-toggle-meta]');
      if (metaBtn) {
        const box = metaBtn.closest('.msg-card')?.querySelector('.user-extras-box');
        if (box) box.classList.toggle('hidden');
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

  _updateFilterBadge() {
    const btn = this.container.querySelector('#filter-popover-btn');
    if (!btn) return;
    const cnt = this._activeFilterCount();
    btn.innerHTML = `${escapeHtml(t('filtersBtn'))} ▾${cnt > 0 ? ` <span class="pill pill-accent">${cnt}</span>` : ''}`;
  }

  _renderSidebarTree() {
    const q = this.sidebarQuery;
    const html = this.overview.chapters
      .map((ch) => {
        const chapMatch =
          !q || ch.title.toLowerCase().includes(q) || ch.excerpt.toLowerCase().includes(q);
        const allTurns = ch.turn_summaries || [];
        const matchingTurns = q
          ? allTurns.filter((turn) => turn.preview.toLowerCase().includes(q))
          : allTurns;

        if (q && !chapMatch && matchingTurns.length === 0) {
          return '';
        }

        const isActive = ch.id === this.currentChapterId;
        const isExpanded = q
          ? matchingTurns.length > 0 || (chapMatch && this.expandedChapters.has(ch.id))
          : this.expandedChapters.has(ch.id);
        const visibleTurns = q && matchingTurns.length > 0 ? matchingTurns : allTurns;

        const turnsHtml =
          isExpanded && visibleTurns.length > 0
            ? `<div class="turn-dropdown">
                ${visibleTurns
                  .map((turn) => {
                    const isTurnActive = isActive && turn.turn_index === this.activeTurnIndex;
                    return `
                      <button class="turn-row-btn ${isTurnActive ? 'active' : ''}" data-turn-chapter="${ch.id}" data-jump-turn="${turn.turn_index}">
                        <span class="turn-row-preview" title="${escapeHtml(turn.preview)}">${escapeHtml(turn.preview)}</span>
                        <span class="turn-row-meta">
                          ${turn.has_media ? `<span class="dot-accent" title="${escapeHtml(t('hasImageTitle'))}">●</span>` : ''}
                          ${turn.has_error ? `<span class="dot-err" title="${escapeHtml(t('hasErrorTitle'))}">●</span>` : ''}
                          <span>${escapeHtml((turn.local_time || '').slice(11, 16))}</span>
                        </span>
                      </button>
                    `;
                  })
                  .join('')}
              </div>`
            : '';

        return `
          <div class="chapter-group ${isActive ? 'active' : ''}">
            <div class="chapter-row-head ${isActive ? 'active' : ''}">
              <button class="chapter-chevron-btn" type="button" data-toggle-chapter="${ch.id}" aria-expanded="${isExpanded}">
                ${isExpanded ? '▾' : '▸'}
              </button>
              <button class="chapter-row-main" type="button" data-chapter-id="${ch.id}">
                <div class="sidebar-row-title" title="${escapeHtml(ch.title)}">${escapeHtml(ch.title)}</div>
                <div class="sidebar-row-sub">
                  <span>${ch.is_checkpoint ? `Ch ${ch.id}` : 'Ch 0'} · ${escapeHtml(ch.date)} · ${ch.turn_count} turns</span>
                  ${ch.error_count > 0 ? `<span class="dot-err" title="${ch.error_count} errors">●</span>` : ''}
                </div>
              </button>
            </div>
            ${turnsHtml}
          </div>
        `;
      })
      .join('');

    this.chapterListEl.innerHTML =
      html || `<div style="padding:10px;color:var(--text-muted);font-size:12px">${escapeHtml(t('noMatchingChapters'))}</div>`;

    this.chapterListEl.querySelectorAll('[data-toggle-chapter]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cid = Number(btn.dataset.toggleChapter);
        if (this.expandedChapters.has(cid)) {
          this.expandedChapters.delete(cid);
        } else {
          this.expandedChapters.add(cid);
        }
        this._renderSidebarTree();
      });
    });

    this.chapterListEl.querySelectorAll('[data-chapter-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = Number(btn.dataset.chapterId);
        if (cid === this.currentChapterId) {
          if (this.expandedChapters.has(cid)) {
            this.expandedChapters.delete(cid);
          } else {
            this.expandedChapters.add(cid);
          }
          this._renderSidebarTree();
        } else {
          this.loadChapter(cid);
        }
      });
    });

    this.chapterListEl.querySelectorAll('[data-jump-turn]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const turnCid = Number(btn.dataset.turnChapter);
        const tidx = Number(btn.dataset.jumpTurn);
        if (turnCid !== this.currentChapterId) {
          await this.loadChapter(turnCid, false);
        }
        this.activeTurnIndex = tidx;
        this._renderSidebarTree();
        const turnEl = this.contentEl.querySelector(`[data-turn-index="${tidx}"]`);
        if (turnEl) {
          turnEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });
  }

  async loadChapter(chapterId, resetScroll = true) {
    if (chapterId < 0 || chapterId >= this.overview.chapters.length) return;
    this.currentChapterId = chapterId;
    this.activeTurnIndex = null;
    this.expandedChapters = new Set([chapterId]);
    this._renderSidebarTree();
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
    const activeEl = this.chapterListEl.querySelector('.chapter-row-head.active');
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

    const chapterLabel = meta.is_checkpoint ? t('chapterNum', { id: meta.id }) : t('chapterInitial');
    const cpHtml = cp
      ? `
        <details class="checkpoint-inline">
          <summary>${escapeHtml(t('viewCheckpointSummary'))} · Step #${cp.step_index}</summary>
          <div class="checkpoint-inline-body">${renderMarkdown(cp.content)}</div>
        </details>
      `
      : '';

    const barHtml = `
      <div class="chapter-bar">
        <div class="chapter-bar-top">
          <div class="chapter-bar-info">
            <span class="chapter-bar-label">${escapeHtml(chapterLabel)}</span>
            <span class="chapter-bar-meta">${escapeHtml(meta.date)} · ${meta.turn_count} Turns · Steps #${meta.start_step}–#${meta.end_step}</span>
          </div>
          <div class="chapter-nav-btns">
            <button class="btn btn-sm btn-ghost" data-goto-chapter="${meta.id - 1}" ${meta.id === 0 ? 'disabled' : ''}>${escapeHtml(t('prevChapter'))}</button>
            <button class="btn btn-sm btn-ghost" data-goto-chapter="${meta.id + 1}" ${meta.id >= this.overview.chapters.length - 1 ? 'disabled' : ''}>${escapeHtml(t('nextChapter'))}</button>
          </div>
        </div>
        ${cpHtml}
      </div>
    `;

    const filteredTurns = chap.turns.filter((turn) => this._turnMatchesFilters(turn));
    const turnsHtml = filteredTurns.map((turn) => this._renderTurn(turn)).join('');

    this.contentEl.innerHTML =
      barHtml +
      (turnsHtml || `<div class="panel" style="color:var(--text-muted)">${escapeHtml(t('noMatchingTurns'))}</div>`);
  }

  _renderTurn(turn) {
    const userHtml = turn.user ? this._renderUserCard(turn.user) : '';
    const items = turn.items.filter((item) => {
      if (item.kind === 'SYSTEM_MESSAGE' && !this.showSystem) return false;
      if (this.modelFilter && item.kind === 'PLANNER_RESPONSE' && item.model !== this.modelFilter) {
        return false;
      }
      return true;
    });

    if (this.viewMode === 'trace') {
      const traceHtml = items.map((item) => this._renderTraceItem(item)).join('');
      return `
        <div class="turn-card" data-turn-index="${turn.turn_index}">
          ${userHtml}
          ${traceHtml}
        </div>
      `;
    }

    // Reader mode: group intermediate process items before each user-facing assistant reply
    const segments = [];
    let pendingProcess = [];

    const flushProcess = () => {
      if (pendingProcess.length > 0) {
        segments.push(this._renderProcessStrip(pendingProcess));
        pendingProcess = [];
      }
    };

    for (const item of items) {
      if (item.kind === 'ERROR_MESSAGE') {
        flushProcess();
        segments.push(this._renderErrorInline(item));
      } else if (item.kind === 'SYSTEM_MESSAGE' || item.kind === 'GENERIC') {
        pendingProcess.push({ kind: item.kind, item });
      } else if (item.kind === 'PLANNER_RESPONSE') {
        const filteredTools = (item.tool_executions || []).filter(
          (te) => !this.toolFilter || te.name === this.toolFilter
        );
        const hasReply = Boolean((item.content || '').trim());

        if (!hasReply) {
          pendingProcess.push({ kind: 'PLANNER_STEP', item, tools: filteredTools });
        } else {
          if (item.thinking || filteredTools.length > 0) {
            pendingProcess.push({ kind: 'PLANNER_ATTACHED', item, tools: filteredTools });
          }
          flushProcess();
          segments.push(this._renderAssistantProse(item));
        }
      }
    }
    flushProcess();

    return `
      <div class="turn-card" data-turn-index="${turn.turn_index}">
        ${userHtml}
        ${segments.join('')}
      </div>
    `;
  }

  _toolPillClass(name) {
    if (name === 'run_command') return 'pill-accent';
    if (name === 'edit_file') return 'pill-amber';
    if (name === 'write_file' || name === 'update_steps') return 'pill-green';
    if (name === 'read_file') return 'pill-cyan';
    if (name === 'search_web' || name === 'exit_plan_mode' || name === 'enter_plan_mode') {
      return 'pill-purple';
    }
    return 'pill-muted';
  }

  _summarizeProcess(entries) {
    let thoughtChars = 0;
    let totalMs = 0;
    const toolMap = new Map();
    let minStep = Infinity;
    let maxStep = -Infinity;
    let hasErr = false;

    const recordStep = (s) => {
      if (typeof s === 'number') {
        if (s < minStep) minStep = s;
        if (s > maxStep) maxStep = s;
      }
    };

    for (const ent of entries) {
      if (ent.kind === 'GENERIC') {
        recordStep(ent.item.step_index);
        if (ent.item.duration_ms) totalMs += ent.item.duration_ms;
        if (ent.item.error || ent.item.status === 'ERROR') hasErr = true;
        toolMap.set('output', (toolMap.get('output') || 0) + 1);
        continue;
      }
      if (ent.kind === 'SYSTEM_MESSAGE') {
        recordStep(ent.item.step_index);
        continue;
      }
      const item = ent.item;
      recordStep(item.step_index);
      if (item.thinking) thoughtChars += item.thinking.length;
      if (item.error) hasErr = true;
      for (const te of ent.tools || []) {
        recordStep(te.result_step_index);
        if (te.duration_ms) totalMs += te.duration_ms;
        if (te.error || ['ERROR', 'CANCELED', 'INVALID', 'INTERRUPTED'].includes(te.status)) {
          hasErr = true;
        }
        toolMap.set(te.name, (toolMap.get(te.name) || 0) + 1);
      }
    }

    const badges = [];
    if (thoughtChars > 0) {
      badges.push(`<span class="pill pill-muted">💭 ${formatNumber(thoughtChars)}</span>`);
    }
    for (const [name, cnt] of toolMap.entries()) {
      badges.push(`<span class="pill ${this._toolPillClass(name)}">${escapeHtml(name)} ×${cnt}</span>`);
    }
    if (!badges.length) {
      badges.push(`<span class="pill pill-muted">${entries.length} sys</span>`);
    }

    const stepRange =
      minStep <= maxStep ? (minStep === maxStep ? `#${minStep}` : `#${minStep}–#${maxStep}`) : '';

    return {
      badgesHtml: badges.join(''),
      totalMs,
      stepRange,
      hasErr,
    };
  }

  _renderProcessStrip(entries) {
    const { badgesHtml, totalMs, stepRange, hasErr } = this._summarizeProcess(entries);
    const openAttr = this.expandThinking || this.expandToolOutputs || hasErr ? 'open' : '';

    const innerHtml = entries
      .map((ent) => {
        if (ent.kind === 'SYSTEM_MESSAGE') return this._renderSystemRow(ent.item);
        if (ent.kind === 'GENERIC') return this._renderOrphanGeneric(ent.item);

        const item = ent.item;
        const stepAttr = ent.kind === 'PLANNER_STEP' ? `data-step="${item.step_index}"` : '';
        const thinkHtml = item.thinking
          ? `
            <details class="accordion thinking-acc" ${this.expandThinking ? 'open' : ''}>
              <summary><span>💭 Thinking (${formatNumber(item.thinking.length)} chars)</span></summary>
              <div class="accordion-body thinking-text">${escapeHtml(item.thinking)}</div>
            </details>
          `
          : '';
        const toolsHtml = (ent.tools || []).map((te) => this._renderToolExecution(te)).join('');
        const errHtml = item.error
          ? `<div style="color:var(--red);font-family:var(--font-mono);font-size:12px;margin:4px 0">Error: ${escapeHtml(item.error)}</div>`
          : '';

        return `<div class="trace-step-node" ${stepAttr}>${thinkHtml}${errHtml}${toolsHtml}</div>`;
      })
      .join('');

    return `
      <details class="activity-card ${hasErr ? 'has-err' : ''}" ${openAttr}>
        <summary class="activity-summary">
          <div class="activity-summary-left">
            <span class="process-chevron">▸</span>
            ${badgesHtml}
          </div>
          <div class="activity-summary-right">
            ${hasErr ? '<span class="pill pill-red">ERR</span>' : ''}
            ${totalMs > 0 ? `<span class="pill pill-muted">${formatDuration(totalMs)}</span>` : ''}
            ${stepRange ? `<span class="step-tag">${stepRange}</span>` : ''}
          </div>
        </summary>
        <div class="activity-body">${innerHtml}</div>
      </details>
    `;
  }

  _renderTraceItem(item) {
    if (item.kind === 'SYSTEM_MESSAGE') return this._renderSystemRow(item);
    if (item.kind === 'ERROR_MESSAGE') return this._renderErrorInline(item);
    if (item.kind === 'GENERIC') return this._renderOrphanGeneric(item);

    const tools = (item.tool_executions || []).filter(
      (te) => !this.toolFilter || te.name === this.toolFilter
    );
    const hasProcess = Boolean(item.thinking) || tools.length > 0 || Boolean(item.error);
    const hasReply = Boolean((item.content || '').trim());

    const thinkHtml = item.thinking
      ? `
        <details class="accordion thinking-acc" ${this.expandThinking ? 'open' : ''}>
          <summary><span>💭 Thinking (${formatNumber(item.thinking.length)} chars)</span></summary>
          <div class="accordion-body thinking-text">${escapeHtml(item.thinking)}</div>
        </details>
      `
      : '';
    const toolsHtml = tools.map((te) => this._renderToolExecution(te)).join('');
    const errHtml = item.error
      ? `<div style="color:var(--red);font-family:var(--font-mono);font-size:12px;margin:4px 0">Error: ${escapeHtml(item.error)}</div>`
      : '';

    if (!hasReply) {
      return hasProcess
        ? `<div class="activity-inline" data-step="${item.step_index}">${thinkHtml}${errHtml}<div class="tool-list">${toolsHtml}</div></div>`
        : '';
    }

    const railHtml = hasProcess
      ? `<div class="activity-inline">${thinkHtml}${errHtml}<div class="tool-list">${toolsHtml}</div></div>`
      : '';
    return `${railHtml}${this._renderAssistantProse(item)}`;
  }

  _renderUserCard(user) {
    const extrasEntries = Object.entries(user.extras || {});
    const extrasToggle = extrasEntries.length
      ? `<button class="btn btn-sm btn-ghost meta-header-btn" type="button" data-toggle-meta="1">${escapeHtml(t('metaToggle'))}</button>`
      : '';
    const extrasHtml = extrasEntries.length
      ? `
        <div class="user-extras-box hidden">
          ${extrasEntries
            .map(
              ([k, v]) =>
                `<div style="margin-bottom:8px"><strong>${escapeHtml(k)}</strong><pre class="output-pre">${escapeHtml(v)}</pre></div>`
            )
            .join('')}
        </div>
      `
      : '';

    const mediaHtml = (user.media || []).length
      ? `<div class="media-grid">
          ${user.media
            .map((m) =>
              m.exists
                ? `<button class="media-thumb-btn" type="button" data-media-step="${user.step_index}" data-media-idx="${m.idx}" data-media-url="${escapeHtml(m.url)}" data-media-caption="Step #${user.step_index} · ${escapeHtml(m.filename)}">
                    <img src="${escapeHtml(m.url)}" alt="${escapeHtml(m.filename)}" loading="lazy" />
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
            ${extrasToggle}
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

  _renderAssistantProse(item) {
    const isHydrogen = (item.model || '').includes('hydrogen');
    const modelShort = (item.model || 'model').replace('gemini-4-', '');
    const cacheDenom = item.input_tokens + item.cache_read_tokens;
    const hitRate = cacheDenom > 0 ? Math.round((item.cache_read_tokens / cacheDenom) * 100) : 0;

    return `
      <div class="msg-card msg-model ${isHydrogen ? 'is-hydrogen' : ''}" data-step="${item.step_index}">
        <div class="msg-header">
          <div class="msg-header-left">
            <span class="pill ${isHydrogen ? 'pill-purple' : 'pill-green'}">${escapeHtml(modelShort)}</span>
            <span class="step-tag">Step #${item.step_index}</span>
            ${item.status !== 'DONE' ? `<span class="pill pill-red">${escapeHtml(item.status)}</span>` : ''}
          </div>
          <div class="msg-header-right">
            <span class="pill pill-muted" title="Input ${formatNumber(item.input_tokens)} · Cache ${formatNumber(item.cache_read_tokens)} · Output ${formatNumber(item.output_tokens)}">
              in ${formatCompact(item.input_tokens)} · cache ${formatCompact(item.cache_read_tokens)} (${hitRate}%) · out ${formatCompact(item.output_tokens)}
            </span>
            <span class="step-tag">${escapeHtml(item.local_time)}</span>
          </div>
        </div>
        <div class="msg-body">
          ${renderMarkdown(item.content)}
        </div>
      </div>
    `;
  }

  _renderSystemRow(item) {
    return `
      <div class="msg-system" data-step="${item.step_index}">
        <details>
          <summary style="cursor:pointer;display:flex;align-items:center;gap:8px">
            <span class="pill pill-muted">${escapeHtml(item.category)}</span>
            <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(item.summary)}</span>
            <span class="step-tag">#${item.step_index}</span>
          </summary>
          <pre class="output-pre">${escapeHtml(item.body)}</pre>
        </details>
      </div>
    `;
  }

  _renderErrorInline(item) {
    return `
      <div class="msg-error-inline" data-step="${item.step_index}">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;font-size:12px">
          <span class="pill pill-red">ERROR</span>
          <span class="step-tag">#${item.step_index} · ${escapeHtml(item.local_time)}</span>
        </div>
        <pre class="output-pre" style="margin:0">${escapeHtml(item.error)}</pre>
      </div>
    `;
  }

  _renderOrphanGeneric(item) {
    return `
      <div class="tool-card" data-step="${item.step_index}">
        <div class="tool-card-head">
          <div class="tool-card-title">
            <span class="pill pill-muted">output</span>
          </div>
          <span class="step-tag">#${item.step_index} · ${escapeHtml(item.status)}</span>
        </div>
        <div class="tool-card-body">
          <pre class="output-pre" style="margin:0">${escapeHtml(item.error || item.output)}</pre>
        </div>
      </div>
    `;
  }

  _renderToolExecution(te) {
    const name = te.name;
    const args = te.args || {};
    const hasErr = Boolean(te.error) || ['ERROR', 'CANCELED', 'INVALID', 'INTERRUPTED'].includes(te.status);
    const resultStepAttr =
      te.result_step_index !== null && te.result_step_index !== undefined
        ? `data-step="${te.result_step_index}"`
        : '';

    if (name === 'exit_plan_mode' || name === 'enter_plan_mode') {
      const text = name === 'exit_plan_mode' ? args.plan || '' : args.reason || '';
      const label = name === 'exit_plan_mode' ? t('planExitLabel') : t('planEnterLabel');
      return `
        <div class="plan-handoff" ${resultStepAttr}>
          <details ${this.expandToolOutputs ? 'open' : ''}>
            <summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;font-weight:600;font-size:12.5px;color:var(--purple)">
              <span>${escapeHtml(label)}</span>
              <span class="step-tag">${te.result_step_index !== null ? `#${te.result_step_index}` : escapeHtml(te.status)}</span>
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
      const preview =
        lines.length > 40
          ? lines.slice(0, 40).join('\n') + `\n${t('moreLines', { count: lines.length - 40 })}`
          : content;
      bodyHtml = `<pre class="output-pre">${escapeHtml(preview)}</pre>${this._renderCollapsibleOutput(te.output, te.error)}`;
    } else if (name === 'search_web') {
      subtitle = args.query || '';
      bodyHtml = this._renderCollapsibleOutput(te.output, te.error);
    } else {
      subtitle = JSON.stringify(args).slice(0, 90);
      bodyHtml = `<pre class="output-pre">${escapeHtml(JSON.stringify(args, null, 2))}</pre>${this._renderCollapsibleOutput(te.output, te.error)}`;
    }

    const durStr =
      te.duration_ms !== null && te.duration_ms !== undefined ? formatDuration(te.duration_ms) : '';
    const statusBadge = hasErr
      ? `<span class="pill pill-red">${escapeHtml(te.status)}</span>`
      : te.is_background
        ? `<span class="pill pill-cyan">RUNNING</span>`
        : '';

    return `
      <div class="tool-card ${hasErr ? 'tool-err' : ''}" ${resultStepAttr}>
        <div class="tool-card-head">
          <div class="tool-card-title">
            <span class="pill ${this._toolPillClass(name)}">${escapeHtml(name)}</span>
            <span class="tool-path" title="${escapeHtml(subtitle)}">${escapeHtml(subtitle)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
            ${statusBadge}
            ${durStr ? `<span class="pill pill-muted">${durStr}</span>` : ''}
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
    if (this.quickFilter !== 'all' || this.toolFilter || this.modelFilter || !this.showSystem) {
      this.quickFilter = 'all';
      this.toolFilter = '';
      this.modelFilter = '';
      this.showSystem = true;
      this.container.querySelectorAll('.filter-chip').forEach((b) => {
        b.classList.toggle('active', b.dataset.filter === 'all');
      });
      this.container.querySelector('#tool-filter-select').value = '';
      this.container.querySelector('#model-filter-select').value = '';
      this.container.querySelector('#chk-system').checked = true;
      this._updateFilterBadge();
      needsRerender = true;
    }

    if (this.currentChapterId !== loc.chapter_id || !this.chapterCache.has(loc.chapter_id)) {
      await this.loadChapter(loc.chapter_id, false);
    } else if (needsRerender) {
      this._renderCurrentChapter();
    }

    this.expandedChapters.add(loc.chapter_id);
    this.activeTurnIndex = loc.turn_index;
    this._renderSidebarTree();
    const activeTurnBtn = this.chapterListEl?.querySelector('.turn-row-btn.active');
    if (activeTurnBtn) activeTurnBtn.scrollIntoView({ block: 'nearest' });

    const target = this.contentEl.querySelector(`[data-step="${stepIndex}"]`);
    if (target) {
      let ancestor = target.parentElement;
      while (ancestor && ancestor !== this.contentEl) {
        if (ancestor.tagName === 'DETAILS') ancestor.open = true;
        if (ancestor.classList.contains('hidden')) ancestor.classList.remove('hidden');
        ancestor = ancestor.parentElement;
      }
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
