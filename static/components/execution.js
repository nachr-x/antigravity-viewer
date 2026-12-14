/**
 * View 3: Execution rhythm & anomaly analysis (Heatmap, Tool Latency/Frequency, Anomalies)
 */
import { t } from '../i18n.js';
import { escapeHtml, formatDuration, formatNumber } from './markdown.js';

export class ExecutionView {
  constructor(container, { showTooltip, hideTooltip, onJumpStep }) {
    this.container = container;
    this.showTooltip = showTooltip;
    this.hideTooltip = hideTooltip;
    this.onJumpStep = onJumpStep;
    this.data = null;
    this.anomalyKind = '';
  }

  async mount() {
    if (!this.data) {
      this.container.innerHTML = `<div class="dash-page"><div class="panel">${escapeHtml(t('loadingExecution'))}</div></div>`;
      const res = await fetch('/api/analytics/execution');
      this.data = await res.json();
    }
    this.render();
  }

  refreshLanguage() {
    if (this.data) {
      this.render();
    }
  }

  render() {
    this.container.innerHTML = `
      <div class="dash-page">
        <div class="panel">
          <div class="panel-head">
            <div>
              <h3 class="panel-title">${escapeHtml(t('heatmapTitle'))}</h3>
              <div style="font-size:12px;color:var(--text-muted)">${escapeHtml(t('heatmapSubtitle'))}</div>
            </div>
          </div>
          <div id="heatmap-wrap" style="overflow-x:auto"></div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <h3 class="panel-title">${escapeHtml(t('toolsStatsTitle'))}</h3>
          </div>
          <div id="tools-table-wrap" style="overflow-x:auto"></div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <h3 class="panel-title">${escapeHtml(t('anomaliesTitle', { count: this.data.anomalies.length }))}</h3>
            <select id="anomaly-kind-filter" class="toolbar-select">
              <option value="">${escapeHtml(t('allTypes'))}</option>
              <option value="ERROR" ${this.anomalyKind === 'ERROR' ? 'selected' : ''}>ERROR</option>
              <option value="ERROR_MESSAGE" ${this.anomalyKind === 'ERROR_MESSAGE' ? 'selected' : ''}>ERROR_MESSAGE</option>
              <option value="INTERRUPTED" ${this.anomalyKind === 'INTERRUPTED' ? 'selected' : ''}>INTERRUPTED</option>
              <option value="CANCELED" ${this.anomalyKind === 'CANCELED' ? 'selected' : ''}>CANCELED</option>
              <option value="INVALID" ${this.anomalyKind === 'INVALID' ? 'selected' : ''}>INVALID</option>
            </select>
          </div>
          <div id="anomalies-wrap" style="overflow-x:auto"></div>
        </div>
      </div>
    `;

    this._renderHeatmap();
    this._renderTools();
    this._renderAnomalies();

    this.container.querySelector('#anomaly-kind-filter').addEventListener('change', (e) => {
      this.anomalyKind = e.target.value;
      this._renderAnomalies();
    });
  }

  _renderHeatmap() {
    const wrap = this.container.querySelector('#heatmap-wrap');
    const rows = this.data.heatmap || [];
    if (!rows.length) {
      wrap.innerHTML = `<div style="color:var(--text-muted)">${escapeHtml(t('noActivityData'))}</div>`;
      return;
    }

    let maxCell = 1;
    rows.forEach((r) => r.hours.forEach((v) => { if (v > maxCell) maxCell = v; }));

    const cellW = 28;
    const cellH = 20;
    const padL = 86;
    const padT = 24;
    const W = padL + 24 * cellW + 12;
    const H = padT + rows.length * cellH + 10;

    const hourLabels = Array.from({ length: 24 }, (_, h) => {
      const x = padL + h * cellW + cellW / 2;
      return `<text x="${x}" y="15" text-anchor="middle" font-size="10" fill="var(--text-muted)">${String(h).padStart(2, '0')}</text>`;
    }).join('');

    const cells = rows
      .map((r, rIdx) => {
        const y = padT + rIdx * cellH;
        const rowTotal = r.hours.reduce((a, b) => a + b, 0);
        const label = `<text x="${padL - 8}" y="${y + 14}" text-anchor="end" font-size="11" font-family="var(--font-mono)" fill="var(--text-muted)">${r.date}</text>`;
        const rects = r.hours
          .map((v, h) => {
            const x = padL + h * cellW;
            const alpha = v === 0 ? 0.08 : 0.18 + 0.82 * Math.pow(v / maxCell, 0.65);
            const fill = v === 0 ? 'var(--border)' : 'var(--green)';
            return `<rect class="hm-cell" data-date="${r.date}" data-hour="${h}" data-val="${v}" data-total="${rowTotal}" x="${x + 1}" y="${y + 1}" width="${cellW - 3}" height="${cellH - 3}" rx="3" fill="${fill}" opacity="${alpha.toFixed(2)}" />`;
          })
          .join('');
        return label + rects;
      })
      .join('');

    wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;min-width:740px;height:auto;display:block">${hourLabels}${cells}</svg>`;

    wrap.querySelectorAll('.hm-cell').forEach((cell) => {
      cell.addEventListener('mousemove', (e) => {
        const d = cell.dataset.date;
        const h = Number(cell.dataset.hour);
        const v = Number(cell.dataset.val);
        const tot = Number(cell.dataset.total);
        this.showTooltip(
          e.clientX,
          e.clientY,
          `<div><strong>${d} ${String(h).padStart(2, '0')}:00–${String(h).padStart(2, '0')}:59</strong></div>` +
          `<div>Steps: <strong>${formatNumber(v)}</strong> (${escapeHtml(t('heatmapDayTotal', { total: formatNumber(tot) }))})</div>`
        );
      });
      cell.addEventListener('mouseleave', () => this.hideTooltip());
    });
  }

  _renderTools() {
    const wrap = this.container.querySelector('#tools-table-wrap');
    const tools = this.data.tools || [];
    const maxCount = Math.max(1, ...tools.map((tool) => tool.count));

    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>${escapeHtml(t('colToolName'))}</th>
            <th class="num">${escapeHtml(t('colCalls'))}</th>
            <th style="width:180px">${escapeHtml(t('colDistribution'))}</th>
            <th class="num">${escapeHtml(t('colErrors'))}</th>
            <th class="num">${escapeHtml(t('colBackground'))}</th>
            <th class="num">${escapeHtml(t('colP50'))}</th>
            <th class="num">${escapeHtml(t('colP95'))}</th>
            <th class="num">${escapeHtml(t('colMax'))}</th>
            <th class="num">${escapeHtml(t('colTotalTime'))}</th>
          </tr>
        </thead>
        <tbody>
          ${tools
            .map((tool) => {
              const pct = Math.round((tool.count / maxCount) * 100);
              return `
                <tr>
                  <td><span class="pill pill-accent">${escapeHtml(tool.name)}</span></td>
                  <td class="num">${formatNumber(tool.count)}</td>
                  <td>
                    <div class="bar-track"><div style="width:${pct}%;background:var(--accent)"></div></div>
                  </td>
                  <td class="num" style="color:${tool.errors > 0 ? 'var(--red)' : 'var(--text-dim)'}">${tool.errors + tool.interrupted}</td>
                  <td class="num">${tool.backgrounds}</td>
                  <td class="num">${formatDuration(tool.p50_ms)}</td>
                  <td class="num">${formatDuration(tool.p95_ms)}</td>
                  <td class="num">${formatDuration(tool.max_ms)}</td>
                  <td class="num">${formatDuration(tool.total_ms)}</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  _renderAnomalies() {
    const wrap = this.container.querySelector('#anomalies-wrap');
    const list = (this.data.anomalies || []).filter(
      (a) => !this.anomalyKind || a.kind === this.anomalyKind
    );

    if (!list.length) {
      wrap.innerHTML = `<div style="padding:12px;color:var(--text-muted)">${escapeHtml(t('noAnomalies'))}</div>`;
      return;
    }

    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Step</th>
            <th>${escapeHtml(t('colChapter'))}</th>
            <th>${escapeHtml(t('colType'))}</th>
            <th>${escapeHtml(t('colTool'))}</th>
            <th>${escapeHtml(t('colTime'))}</th>
            <th>${escapeHtml(t('colSummary'))}</th>
          </tr>
        </thead>
        <tbody>
          ${list
            .map(
              (a) => `
            <tr class="clickable" data-jump-step="${a.step_index}">
              <td class="num">#${a.step_index}</td>
              <td>Ch ${a.chapter_id}</td>
              <td><span class="pill ${a.kind === 'INTERRUPTED' ? 'pill-amber' : 'pill-red'}">${escapeHtml(a.kind)}</span></td>
              <td>${a.tool_name ? `<span class="pill pill-muted">${escapeHtml(a.tool_name)}</span>` : '-'}</td>
              <td style="white-space:nowrap;font-size:11.5px;color:var(--text-muted)">${escapeHtml(a.ts)}</td>
              <td style="font-family:var(--font-mono);font-size:11.5px;word-break:break-word">${escapeHtml(a.summary)}</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('[data-jump-step]').forEach((row) => {
      row.addEventListener('click', () => {
        this.onJumpStep(Number(row.dataset.jumpStep));
      });
    });
  }
}
