/**
 * View 4: Codebase evolution (Files, Directories, Line Churn, File Touch Timeline)
 */
import { t } from '../i18n.js';
import { escapeHtml, formatNumber } from './markdown.js';

export class CodebaseView {
  constructor(container, { onJumpStep }) {
    this.container = container;
    this.onJumpStep = onJumpStep;
    this.data = null;
    this.query = '';
    this.dirFilter = '';
    this.sortBy = 'total';
    this.sortDesc = true;
    this.selectedPath = null;
  }

  async mount() {
    if (!this.data) {
      this.container.innerHTML = `<div class="dash-page"><div class="panel">${escapeHtml(t('loadingCodebase'))}</div></div>`;
      const res = await fetch('/api/analytics/codebase');
      this.data = await res.json();
      if (this.data.files.length > 0) {
        this.selectedPath = this.data.files[0].path;
      }
    }
    this.render();
  }

  refreshLanguage() {
    if (this.data) {
      this.render();
    }
  }

  render() {
    const sum = this.data.summary;
    const dirs = this.data.directories || [];

    this.container.innerHTML = `
      <div class="dash-page">
        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">${escapeHtml(t('kpiUniqueFiles'))}</div>
            <div class="kpi-value">${formatNumber(sum.unique_files)}</div>
            <div class="kpi-sub">${escapeHtml(t('kpiDirsCount', { count: dirs.length }))}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">${escapeHtml(t('kpiFileOps'))}</div>
            <div class="kpi-value">${formatNumber(sum.total_reads)} / ${formatNumber(sum.total_edits)} / ${formatNumber(sum.total_writes)}</div>
            <div class="kpi-sub">${escapeHtml(t('kpiTotalFileOps', { count: formatNumber(sum.total_reads + sum.total_edits + sum.total_writes) }))}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">${escapeHtml(t('kpiLineChurn'))}</div>
            <div class="kpi-value">
              <span style="color:var(--green)">+${formatNumber(sum.lines_added)}</span>
              /
              <span style="color:var(--red)">-${formatNumber(sum.lines_removed)}</span>
            </div>
            <div class="kpi-sub">${escapeHtml(t('kpiLineChurnSub'))}</div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <h3 class="panel-title">${escapeHtml(t('topDirsTitle'))}</h3>
            ${this.dirFilter ? `<button id="clear-dir-btn" class="btn btn-sm">${escapeHtml(t('clearDirFilter', { dir: this.dirFilter }))}</button>` : ''}
          </div>
          <div id="dir-bars" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px"></div>
        </div>

        <div class="codebase-split">
          <div class="panel">
            <div class="panel-head">
              <h3 class="panel-title">${escapeHtml(t('fileHotspotsTitle'))}</h3>
              <input id="cb-file-search" type="search" class="toolbar-select" style="width:240px" placeholder="${escapeHtml(t('searchFilesPlaceholder'))}" value="${escapeHtml(this.query)}" />
            </div>
            <div id="cb-files-table" style="overflow-x:auto"></div>
          </div>

          <div class="panel drawer-sticky" id="cb-file-drawer"></div>
        </div>
      </div>
    `;

    this._renderDirs();
    this._renderFiles();
    this._renderDrawer();

    const clearDirBtn = this.container.querySelector('#clear-dir-btn');
    if (clearDirBtn) {
      clearDirBtn.addEventListener('click', () => {
        this.dirFilter = '';
        this.render();
      });
    }

    this.container.querySelector('#cb-file-search').addEventListener('input', (e) => {
      this.query = e.target.value.trim().toLowerCase();
      this._renderFiles();
    });
  }

  _renderDirs() {
    const el = this.container.querySelector('#dir-bars');
    const top = (this.data.directories || []).slice(0, 12);
    const maxTot = Math.max(1, ...top.map((d) => d.total));

    el.innerHTML = top
      .map((d) => {
        const readW = ((d.reads / maxTot) * 100).toFixed(1);
        const editW = ((d.edits / maxTot) * 100).toFixed(1);
        const writeW = ((d.writes / maxTot) * 100).toFixed(1);
        const active = this.dirFilter === d.dir;
        return `
          <button class="btn" data-dir="${escapeHtml(d.dir)}" style="text-align:left;padding:8px 10px;border-color:${active ? 'var(--accent)' : 'var(--border)'}">
            <div style="display:flex;justify-content:space-between;gap:8px;font-size:11.5px;margin-bottom:5px">
              <span style="font-family:var(--font-mono);overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escapeHtml(d.dir)}">${escapeHtml(d.dir)}</span>
              <span style="color:var(--text-muted);flex-shrink:0">${d.total} ops (${d.file_count} files)</span>
            </div>
            <div class="bar-track">
              <div style="width:${readW}%;background:var(--accent)" title="Read ${d.reads}"></div>
              <div style="width:${editW}%;background:var(--amber)" title="Edit ${d.edits}"></div>
              <div style="width:${writeW}%;background:var(--green)" title="Write ${d.writes}"></div>
            </div>
          </button>
        `;
      })
      .join('');

    el.querySelectorAll('[data-dir]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = btn.dataset.dir;
        this.dirFilter = this.dirFilter === d ? '' : d;
        this.render();
      });
    });
  }

  _renderFiles() {
    const wrap = this.container.querySelector('#cb-files-table');
    const q = this.query;
    let rows = (this.data.files || []).filter((f) => {
      if (this.dirFilter && f.dir !== this.dirFilter) return false;
      if (q && !f.path.toLowerCase().includes(q)) return false;
      return true;
    });

    rows.sort((a, b) => {
      const av = a[this.sortBy];
      const bv = b[this.sortBy];
      return this.sortDesc ? bv - av : av - bv;
    });

    const maxTot = Math.max(1, ...rows.map((r) => r.total));
    const sortArrow = (col) => (this.sortBy === col ? (this.sortDesc ? ' ↓' : ' ↑') : '');

    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>${escapeHtml(t('colFile'))}</th>
            <th class="sortable num" data-sort="total">${escapeHtml(t('colTotalOps'))}${sortArrow('total')}</th>
            <th class="sortable num" data-sort="reads">Read${sortArrow('reads')}</th>
            <th class="sortable num" data-sort="edits">Edit${sortArrow('edits')}</th>
            <th class="sortable num" data-sort="writes">Write${sortArrow('writes')}</th>
            <th class="sortable num" data-sort="lines_added">${escapeHtml(t('colLineDelta'))}${sortArrow('lines_added')}</th>
            <th class="sortable num" data-sort="last_step">${escapeHtml(t('colLastStep'))}${sortArrow('last_step')}</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .slice(0, 200)
            .map((f) => {
              const selected = f.path === this.selectedPath;
              const rW = ((f.reads / maxTot) * 100).toFixed(1);
              const eW = ((f.edits / maxTot) * 100).toFixed(1);
              const wW = ((f.writes / maxTot) * 100).toFixed(1);
              return `
                <tr class="clickable" data-file-path="${escapeHtml(f.path)}" style="${selected ? 'background:var(--accent-soft)' : ''}">
                  <td>
                    <div style="font-family:var(--font-mono);font-size:12px;font-weight:600">${escapeHtml(f.basename)}</div>
                    <div style="font-family:var(--font-mono);font-size:10.5px;color:var(--text-muted);word-break:break-all">${escapeHtml(f.dir)}</div>
                    <div class="bar-track" style="height:4px;margin-top:4px;max-width:180px">
                      <div style="width:${rW}%;background:var(--accent)"></div>
                      <div style="width:${eW}%;background:var(--amber)"></div>
                      <div style="width:${wW}%;background:var(--green)"></div>
                    </div>
                  </td>
                  <td class="num">${f.total}</td>
                  <td class="num">${f.reads}</td>
                  <td class="num">${f.edits}</td>
                  <td class="num">${f.writes}</td>
                  <td class="num" style="white-space:nowrap">
                    <span style="color:var(--green)">+${f.lines_added}</span>
                    <span style="color:var(--red)">-${f.lines_removed}</span>
                  </td>
                  <td class="num">#${f.last_step}</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
      ${rows.length > 200 ? `<div style="padding:8px;font-size:12px;color:var(--text-muted)">${escapeHtml(t('truncatedFilesNote', { total: rows.length }))}</div>` : ''}
    `;

    wrap.querySelectorAll('th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const col = th.dataset.sort;
        if (this.sortBy === col) this.sortDesc = !this.sortDesc;
        else {
          this.sortBy = col;
          this.sortDesc = true;
        }
        this._renderFiles();
      });
    });

    wrap.querySelectorAll('[data-file-path]').forEach((tr) => {
      tr.addEventListener('click', () => {
        this.selectedPath = tr.dataset.filePath;
        this._renderFiles();
        this._renderDrawer();
      });
    });
  }

  _renderDrawer() {
    const drawer = this.container.querySelector('#cb-file-drawer');
    const file = (this.data.files || []).find((f) => f.path === this.selectedPath);
    if (!file) {
      drawer.innerHTML = `<div style="color:var(--text-muted)">${escapeHtml(t('selectFilePrompt'))}</div>`;
      return;
    }

    const badgeCls = { read: 'pill-accent', edit: 'pill-amber', write: 'pill-green' };

    drawer.innerHTML = `
      <div style="margin-bottom:10px">
        <div style="font-size:14px;font-weight:700;font-family:var(--font-mono);word-break:break-all">${escapeHtml(file.basename)}</div>
        <div style="font-size:11px;color:var(--text-muted);font-family:var(--font-mono);word-break:break-all;margin-top:2px">${escapeHtml(file.path)}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
          <span class="pill pill-accent">Read ${file.reads}</span>
          <span class="pill pill-amber">Edit ${file.edits}</span>
          <span class="pill pill-green">Write ${file.writes}</span>
          <span class="pill pill-muted">+${file.lines_added} / -${file.lines_removed}</span>
        </div>
      </div>

      <div style="font-size:12px;font-weight:600;color:var(--text-muted);margin-bottom:8px">${escapeHtml(t('timelineEvents', { count: file.events.length }))}</div>
      <div style="display:flex;flex-direction:column;gap:6px">
        ${file.events
          .map(
            (ev) => `
          <button class="btn" data-jump-step="${ev.step_index}" style="text-align:left;padding:6px 10px;display:flex;justify-content:space-between;align-items:center;gap:6px">
            <div style="display:flex;align-items:center;gap:6px">
              <span class="pill ${badgeCls[ev.op] || 'pill-muted'}">${ev.op.toUpperCase()}</span>
              <span class="step-tag">#${ev.step_index} · Ch ${ev.chapter_id}</span>
            </div>
            <div style="font-size:11px;color:var(--text-muted);text-align:right">
              ${ev.added || ev.removed ? `<span style="color:var(--green)">+${ev.added}</span> <span style="color:var(--red)">-${ev.removed}</span> · ` : ''}
              <span>${escapeHtml(ev.ts.slice(5, 16))}</span>
            </div>
          </button>
        `
          )
          .join('')}
      </div>
    `;

    drawer.querySelectorAll('[data-jump-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.onJumpStep(Number(btn.dataset.jumpStep));
      });
    });
  }
}
