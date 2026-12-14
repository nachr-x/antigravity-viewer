/**
 * View 2: Token & context telemetry dashboard
 */
import { t } from '../i18n.js';
import { escapeHtml, formatCompact, formatNumber } from './markdown.js';

export class TelemetryView {
  constructor(container, { overview, showTooltip, hideTooltip, onJumpStep }) {
    this.container = container;
    this.overview = overview;
    this.showTooltip = showTooltip;
    this.hideTooltip = hideTooltip;
    this.onJumpStep = onJumpStep;
    this.data = null;
    this.dailyMetric = 'steps';
    this.rangeStart = 0;
    this.rangeEnd = Infinity;
  }

  async mount() {
    if (!this.data) {
      this.container.innerHTML = `<div class="dash-page"><div class="panel">${escapeHtml(t('loadingTelemetry'))}</div></div>`;
      const res = await fetch('/api/analytics/telemetry');
      this.data = await res.json();
      if (this.data.series.length > 0) {
        this.rangeStart = 0;
        this.rangeEnd = this.data.series[this.data.series.length - 1].step;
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
    const s = this.overview.summary;
    const tok = s.tokens;
    const totalSteps = s.total_steps;

    this.container.innerHTML = `
      <div class="dash-page">
        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">${escapeHtml(t('kpiStepsTurns'))}</div>
            <div class="kpi-value">${formatNumber(s.total_steps)}</div>
            <div class="kpi-sub">${escapeHtml(t('kpiActiveDaysSub', { turns: formatNumber(s.total_turns), days: s.active_days }))}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">${escapeHtml(t('kpiCacheRead'))}</div>
            <div class="kpi-value" style="color:var(--green)">${formatCompact(tok.cache_read)}</div>
            <div class="kpi-sub">${escapeHtml(t('kpiCacheHitRate', { rate: tok.cache_hit_rate }))}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">${escapeHtml(t('kpiInputOutput'))}</div>
            <div class="kpi-value" style="color:var(--accent)">${formatCompact(tok.input)} / ${formatCompact(tok.output)}</div>
            <div class="kpi-sub">${escapeHtml(t('kpiTotalOutput', { count: formatNumber(tok.output) }))}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">${escapeHtml(t('kpiPeakCtx'))}</div>
            <div class="kpi-value" style="color:var(--purple)">${formatCompact(tok.peak_context)}</div>
            <div class="kpi-sub">${escapeHtml(t('kpiCompactions', { count: s.total_checkpoints }))}</div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <div>
              <h3 class="panel-title">${escapeHtml(t('sawtoothTitle'))}</h3>
              <div style="font-size:12px;color:var(--text-muted)">${escapeHtml(t('sawtoothSubtitle'))}</div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <label style="font-size:12px;color:var(--text-muted)">
                ${escapeHtml(t('rangeStepLabel'))}
                <input id="tel-range-min" type="number" class="toolbar-select" style="width:82px" value="${this.rangeStart}" min="0" max="${totalSteps}" />
                –
                <input id="tel-range-max" type="number" class="toolbar-select" style="width:82px" value="${this.rangeEnd}" min="0" max="${totalSteps}" />
              </label>
              <button id="tel-range-apply" class="btn btn-sm btn-primary">${escapeHtml(t('applyRange'))}</button>
              <button id="tel-range-reset" class="btn btn-sm">${escapeHtml(t('resetRange'))}</button>
            </div>
          </div>
          <div id="sawtooth-wrap" style="width:100%;overflow:hidden"></div>
        </div>

        <div class="grid-2">
          <div class="panel">
            <div class="panel-head">
              <h3 class="panel-title">${escapeHtml(t('modelBreakdownTitle'))}</h3>
            </div>
            <div id="model-breakdown"></div>
          </div>

          <div class="panel">
            <div class="panel-head">
              <h3 class="panel-title">${escapeHtml(t('dailyChartTitle'))}</h3>
              <div class="filter-group" id="daily-metric-tabs">
                <button class="filter-chip ${this.dailyMetric === 'steps' ? 'active' : ''}" data-m="steps">Steps</button>
                <button class="filter-chip ${this.dailyMetric === 'output' ? 'active' : ''}" data-m="output">Output</button>
                <button class="filter-chip ${this.dailyMetric === 'ctx' ? 'active' : ''}" data-m="ctx">Input+Cache</button>
              </div>
            </div>
            <div id="daily-chart-wrap"></div>
          </div>
        </div>
      </div>
    `;

    this._renderSawtooth();
    this._renderModels();
    this._renderDaily();

    this.container.querySelector('#tel-range-apply').addEventListener('click', () => {
      const mn = Number(this.container.querySelector('#tel-range-min').value || 0);
      const mx = Number(this.container.querySelector('#tel-range-max').value || totalSteps);
      this.rangeStart = Math.max(0, Math.min(mn, mx));
      this.rangeEnd = Math.max(this.rangeStart + 1, mx);
      this._renderSawtooth();
    });

    this.container.querySelector('#tel-range-reset').addEventListener('click', () => {
      this.rangeStart = 0;
      this.rangeEnd = this.data.series.length ? this.data.series[this.data.series.length - 1].step : totalSteps;
      this.container.querySelector('#tel-range-min').value = this.rangeStart;
      this.container.querySelector('#tel-range-max').value = this.rangeEnd;
      this._renderSawtooth();
    });

    this.container.querySelector('#daily-metric-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-chip');
      if (!btn) return;
      this.dailyMetric = btn.dataset.m;
      this.container.querySelectorAll('#daily-metric-tabs .filter-chip').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      this._renderDaily();
    });
  }

  _renderSawtooth() {
    const wrap = this.container.querySelector('#sawtooth-wrap');
    const pts = this.data.series.filter((p) => p.step >= this.rangeStart && p.step <= this.rangeEnd);
    const cps = this.data.checkpoints.filter((c) => c.step >= this.rangeStart && c.step <= this.rangeEnd);

    if (!pts.length) {
      wrap.innerHTML = `<div style="padding:20px;color:var(--text-muted)">${escapeHtml(t('noModelCallsInRange'))}</div>`;
      return;
    }

    const W = 1040;
    const H = 310;
    const pad = { l: 58, r: 18, t: 22, b: 30 };
    const iw = W - pad.l - pad.r;
    const ih = H - pad.t - pad.b;

    const minX = pts[0].step;
    const maxX = Math.max(minX + 1, pts[pts.length - 1].step);
    const maxY = Math.max(1000, ...pts.map((p) => p.total_ctx)) * 1.06;

    const xOf = (step) => pad.l + ((step - minX) / (maxX - minX)) * iw;
    const yOf = (val) => pad.t + ih - (val / maxY) * ih;

    const cacheAreaPts = [
      `${xOf(pts[0].step).toFixed(1)},${(pad.t + ih).toFixed(1)}`,
      ...pts.map((p) => `${xOf(p.step).toFixed(1)},${yOf(p.cache).toFixed(1)}`),
      `${xOf(pts[pts.length - 1].step).toFixed(1)},${(pad.t + ih).toFixed(1)}`,
    ].join(' ');

    const totalLinePts = pts
      .map((p) => `${xOf(p.step).toFixed(1)},${yOf(p.total_ctx).toFixed(1)}`)
      .join(' ');

    const totalAreaPts = [
      `${xOf(pts[0].step).toFixed(1)},${(pad.t + ih).toFixed(1)}`,
      totalLinePts,
      `${xOf(pts[pts.length - 1].step).toFixed(1)},${(pad.t + ih).toFixed(1)}`,
    ].join(' ');

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => {
      const val = Math.round(maxY * r);
      const y = yOf(val);
      return `
        <line x1="${pad.l}" y1="${y}" x2="${W - pad.r}" y2="${y}" stroke="var(--border-subtle)" stroke-dasharray="3,3" />
        <text x="${pad.l - 6}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="var(--text-muted)">${formatCompact(val)}</text>
      `;
    }).join('');

    const cpLines = cps
      .map((cp) => {
        const x = xOf(cp.step);
        return `
          <line x1="${x.toFixed(1)}" y1="${pad.t}" x2="${x.toFixed(1)}" y2="${pad.t + ih}" stroke="var(--purple)" stroke-width="1" stroke-dasharray="3,3" opacity="0.7" />
          <text x="${x.toFixed(1)}" y="${pad.t - 5}" text-anchor="middle" font-size="9.5" fill="var(--purple)">C${cp.chapter_id}</text>
        `;
      })
      .join('');

    const xTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => {
      const s = Math.round(minX + (maxX - minX) * r);
      const x = xOf(s);
      return `<text x="${x}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="var(--text-muted)">#${s}</text>`;
    }).join('');

    wrap.innerHTML = `
      <svg id="sawtooth-svg" viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;cursor:crosshair">
        ${yTicks}
        ${xTicks}
        <polygon points="${totalAreaPts}" fill="var(--accent)" opacity="0.18" />
        <polygon points="${cacheAreaPts}" fill="var(--green)" opacity="0.22" />
        <polyline points="${totalLinePts}" fill="none" stroke="var(--accent)" stroke-width="1.5" />
        ${cpLines}
        <line id="saw-crosshair" x1="0" y1="${pad.t}" x2="0" y2="${pad.t + ih}" stroke="var(--amber)" stroke-width="1" visibility="hidden" />
        <circle id="saw-dot" cx="0" cy="0" r="4" fill="var(--amber)" visibility="hidden" />
        <rect id="saw-overlay" x="${pad.l}" y="${pad.t}" width="${iw}" height="${ih}" fill="transparent" />
      </svg>
      <div style="display:flex;gap:16px;font-size:11.5px;color:var(--text-muted);margin-top:6px">
        <span><span style="color:var(--accent)">■</span> ${escapeHtml(t('legendTotalCtx'))}</span>
        <span><span style="color:var(--green)">■</span> ${escapeHtml(t('legendCacheRead'))}</span>
        <span><span style="color:var(--purple)">┆</span> ${escapeHtml(t('legendCheckpoint', { count: this.data.checkpoints.length }))}</span>
      </div>
    `;

    const svg = wrap.querySelector('#sawtooth-svg');
    const overlay = wrap.querySelector('#saw-overlay');
    const crosshair = wrap.querySelector('#saw-crosshair');
    const dot = wrap.querySelector('#saw-dot');

    const findNearest = (clientX) => {
      const rect = svg.getBoundingClientRect();
      const svgX = ((clientX - rect.left) / rect.width) * W;
      const targetStep = minX + ((svgX - pad.l) / iw) * (maxX - minX);
      let lo = 0;
      let hi = pts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (pts[mid].step < targetStep) lo = mid + 1;
        else hi = mid;
      }
      if (lo > 0 && Math.abs(pts[lo - 1].step - targetStep) < Math.abs(pts[lo].step - targetStep)) {
        lo = lo - 1;
      }
      return pts[lo];
    };

    overlay.addEventListener('mousemove', (e) => {
      const p = findNearest(e.clientX);
      const x = xOf(p.step);
      const y = yOf(p.total_ctx);
      crosshair.setAttribute('x1', x);
      crosshair.setAttribute('x2', x);
      crosshair.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', x);
      dot.setAttribute('cy', y);
      dot.setAttribute('visibility', 'visible');

      const hit = p.total_ctx > 0 ? ((p.cache / p.total_ctx) * 100).toFixed(1) : '0.0';
      this.showTooltip(
        e.clientX,
        e.clientY,
        `<div><strong>Step #${p.step}</strong> (${escapeHtml(p.type)})</div>` +
        `<div style="color:var(--text-muted)">${escapeHtml(p.ts)} · ${escapeHtml(p.model)}</div>` +
        `<div>Context: <strong>${formatNumber(p.total_ctx)}</strong></div>` +
        `<div>Input: ${formatNumber(p.input)} · Cache: ${formatNumber(p.cache)} (${hit}%)</div>` +
        `<div>Output: ${formatNumber(p.output)}</div>` +
        `<div style="color:var(--accent);margin-top:2px">${escapeHtml(t('clickToJumpStep'))}</div>`
      );
    });

    overlay.addEventListener('mouseleave', () => {
      crosshair.setAttribute('visibility', 'hidden');
      dot.setAttribute('visibility', 'hidden');
      this.hideTooltip();
    });

    overlay.addEventListener('click', (e) => {
      const p = findNearest(e.clientX);
      this.hideTooltip();
      this.onJumpStep(p.step);
    });
  }

  _renderModels() {
    const el = this.container.querySelector('#model-breakdown');
    const models = this.data.models || [];
    const maxCalls = Math.max(1, ...models.map((m) => m.calls));

    el.innerHTML = models
      .map((m) => {
        const pct = Math.round((m.calls / maxCalls) * 100);
        const isHydro = m.model.includes('hydrogen');
        const color = isHydro ? 'var(--purple)' : 'var(--green)';
        return `
          <div style="margin-bottom:14px">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
              <strong style="font-size:13px">${escapeHtml(m.model)}</strong>
              <span class="pill pill-muted">${formatNumber(m.calls)} calls · ${m.tool_calls} tools</span>
            </div>
            <div class="bar-track" style="height:10px;margin-bottom:6px">
              <div style="width:${pct}%;background:${color}"></div>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:12px;font-size:11.5px;color:var(--text-muted)">
              <span>Output: ${formatCompact(m.output)} (avg ${m.avg_output}/call)</span>
              <span>Cache Hit: ${m.cache_hit_rate}%</span>
              <span>${escapeHtml(t('thinkingRateLabel', { rate: m.thinking_rate }))}</span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  _renderDaily() {
    const el = this.container.querySelector('#daily-chart-wrap');
    const rows = this.data.daily || [];
    if (!rows.length) {
      el.innerHTML = `<div style="color:var(--text-muted)">${escapeHtml(t('noDailyStats'))}</div>`;
      return;
    }

    const valOf = (d) =>
      this.dailyMetric === 'steps'
        ? d.steps
        : this.dailyMetric === 'output'
          ? d.output
          : d.input + d.cache;

    const maxVal = Math.max(1, ...rows.map(valOf));
    const W = 560;
    const H = 220;
    const pad = { l: 48, r: 10, t: 14, b: 36 };
    const iw = W - pad.l - pad.r;
    const ih = H - pad.t - pad.b;
    const bw = Math.max(8, iw / rows.length - 6);

    const bars = rows
      .map((d, idx) => {
        const val = valOf(d);
        const bh = (val / maxVal) * ih;
        const x = pad.l + idx * (iw / rows.length) + 3;
        const y = pad.t + ih - bh;
        return `
          <g class="daily-bar" data-idx="${idx}">
            <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(2, bh).toFixed(1)}" rx="3" fill="var(--accent)" opacity="0.85" />
            <text x="${(x + bw / 2).toFixed(1)}" y="${H - 18}" text-anchor="middle" font-size="9.5" fill="var(--text-muted)" transform="rotate(-25 ${(x + bw / 2).toFixed(1)} ${H - 18})">${d.date.slice(5)}</text>
          </g>
        `;
      })
      .join('');

    el.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">
        <line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${pad.t + ih}" stroke="var(--border)" />
        <line x1="${pad.l}" y1="${pad.t + ih}" x2="${W - pad.r}" y2="${pad.t + ih}" stroke="var(--border)" />
        <text x="${pad.l - 6}" y="${pad.t + 10}" text-anchor="end" font-size="10" fill="var(--text-muted)">${formatCompact(maxVal)}</text>
        <text x="${pad.l - 6}" y="${pad.t + ih}" text-anchor="end" font-size="10" fill="var(--text-muted)">0</text>
        ${bars}
      </svg>
    `;

    el.querySelectorAll('.daily-bar').forEach((g) => {
      const d = rows[Number(g.dataset.idx)];
      g.addEventListener('mousemove', (e) => {
        this.showTooltip(
          e.clientX,
          e.clientY,
          `<div><strong>${d.date}</strong></div>` +
          `<div>Steps: ${formatNumber(d.steps)} · Turns: ${formatNumber(d.turns)}</div>` +
          `<div>Output: ${formatNumber(d.output)}</div>` +
          `<div>Input+Cache: ${formatCompact(d.input + d.cache)}</div>` +
          `<div>Errors: ${d.errors}</div>`
        );
      });
      g.addEventListener('mouseleave', () => this.hideTooltip());
    });
  }
}
