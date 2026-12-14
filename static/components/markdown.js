/**
 * Safe HTML escaping, lightweight Markdown renderer, and line-level unified Diff renderer.
 */
import { t } from '../i18n.js';

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatNumber(n) {
  const num = Number(n || 0);
  return num.toLocaleString('en-US');
}

export function formatCompact(n) {
  const num = Number(n || 0);
  if (num >= 1e9) return (num / 1e9).toFixed(2) + 'B';
  if (num >= 1e6) return (num / 1e6).toFixed(2) + 'M';
  if (num >= 1e3) return (num / 1e3).toFixed(1) + 'K';
  return String(num);
}

export function formatDuration(ms) {
  if (ms === null || ms === undefined) return '-';
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const m = Math.floor(ms / 60000);
  const s = Math.round((ms % 60000) / 1000);
  return `${m}m${s}s`;
}

function renderInline(raw) {
  const parts = raw.split(/(`[^`\n]+`)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) {
        return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
      }
      let s = escapeHtml(part);
      s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => {
        return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
      });
      s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
      s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
      return s;
    })
    .join('');
}

function isTableDivider(line) {
  return /^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(line);
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((c) => c.trim());
}

function renderBlocks(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    if (/^\s*(?:---+|===+|\*\*\*+)\s*$/.test(line)) {
      out.push('<hr />');
      i++;
      continue;
    }

    const hMatch = line.match(/^(#{1,4})\s+(.*)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      out.push(`<h${level}>${renderInline(hMatch[2])}</h${level}>`);
      i++;
      continue;
    }

    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      isTableDivider(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      const thHtml = headers.map((h) => `<th>${renderInline(h)}</th>`).join('');
      const trHtml = rows
        .map(
          (r) =>
            `<tr>${headers
              .map((_, cIdx) => `<td>${renderInline(r[cIdx] || '')}</td>`)
              .join('')}</tr>`
        )
        .join('');
      out.push(`<table><thead><tr>${thHtml}</tr></thead><tbody>${trHtml}</tbody></table>`);
      continue;
    }

    if (/^\s*>/.test(line)) {
      const qLines = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        qLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      out.push(`<blockquote>${renderBlocks(qLines.join('\n'))}</blockquote>`);
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*[-*+]\s+/, ''))}</li>`);
        i++;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`);
        i++;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    const pLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^\s*(?:---+|===+|\*\*\*+)\s*$/.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !(
        lines[i].includes('|') &&
        i + 1 < lines.length &&
        isTableDivider(lines[i + 1])
      )
    ) {
      pLines.push(lines[i]);
      i++;
    }
    out.push(`<p>${pLines.map((ln) => renderInline(ln)).join('<br />')}</p>`);
  }

  return out.join('\n');
}

export function renderMarkdown(text) {
  if (!text) return '';
  const src = String(text).replace(/\r\n/g, '\n');
  const fenceRegex = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;
  const parts = [];
  let lastIdx = 0;
  let match;

  while ((match = fenceRegex.exec(src)) !== null) {
    if (match.index > lastIdx) {
      parts.push(renderBlocks(src.slice(lastIdx, match.index)));
    }
    const lang = escapeHtml(match[1] || '');
    const code = escapeHtml(match[2].replace(/\n$/, ''));
    parts.push(
      `<div class="code-wrap">` +
        `<div class="code-header">` +
          `<span class="code-lang">${lang || 'text'}</span>` +
          `<button class="copy-code-btn" type="button">${escapeHtml(t('copy'))}</button>` +
        `</div>` +
        `<pre><code class="lang-${lang}">${code}</code></pre>` +
      `</div>`
    );
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < src.length) {
    parts.push(renderBlocks(src.slice(lastIdx)));
  }

  return `<div class="md-prose">${parts.join('\n')}</div>`;
}

function computeLineOps(oldLines, newLines) {
  const n = oldLines.length;
  const m = newLines.length;
  let prefix = 0;
  while (prefix < n && prefix < m && oldLines[prefix] === newLines[prefix]) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < n - prefix &&
    suffix < m - prefix &&
    oldLines[n - 1 - suffix] === newLines[m - 1 - suffix]
  ) {
    suffix++;
  }

  const ops = [];
  for (let i = 0; i < prefix; i++) {
    ops.push({ type: 'ctx', text: oldLines[i], oldLn: i + 1, newLn: i + 1 });
  }

  const midA = oldLines.slice(prefix, n - suffix);
  const midB = newLines.slice(prefix, m - suffix);

  if (midA.length * midB.length <= 122500) {
    const aLen = midA.length;
    const bLen = midB.length;
    const dp = Array.from({ length: aLen + 1 }, () => new Int32Array(bLen + 1));
    for (let i = aLen - 1; i >= 0; i--) {
      for (let j = bLen - 1; j >= 0; j--) {
        if (midA[i] === midB[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
    }
    let i = 0;
    let j = 0;
    while (i < aLen && j < bLen) {
      if (midA[i] === midB[j]) {
        ops.push({ type: 'ctx', text: midA[i], oldLn: prefix + i + 1, newLn: prefix + j + 1 });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: 'del', text: midA[i], oldLn: prefix + i + 1, newLn: null });
        i++;
      } else {
        ops.push({ type: 'add', text: midB[j], oldLn: null, newLn: prefix + j + 1 });
        j++;
      }
    }
    while (i < aLen) {
      ops.push({ type: 'del', text: midA[i], oldLn: prefix + i + 1, newLn: null });
      i++;
    }
    while (j < bLen) {
      ops.push({ type: 'add', text: midB[j], oldLn: null, newLn: prefix + j + 1 });
      j++;
    }
  } else {
    for (let i = 0; i < midA.length; i++) {
      ops.push({ type: 'del', text: midA[i], oldLn: prefix + i + 1, newLn: null });
    }
    for (let j = 0; j < midB.length; j++) {
      ops.push({ type: 'add', text: midB[j], oldLn: null, newLn: prefix + j + 1 });
    }
  }

  for (let k = 0; k < suffix; k++) {
    const oldIdx = n - suffix + k;
    const newIdx = m - suffix + k;
    ops.push({ type: 'ctx', text: oldLines[oldIdx], oldLn: oldIdx + 1, newLn: newIdx + 1 });
  }

  return ops;
}

export function renderDiff(target, replacement) {
  const oldLines = (target || '').replace(/\r\n/g, '\n').split('\n');
  const newLines = (replacement || '').replace(/\r\n/g, '\n').split('\n');
  const ops = computeLineOps(oldLines, newLines);

  let added = 0;
  let removed = 0;
  const changedIndices = new Set();
  ops.forEach((op, idx) => {
    if (op.type === 'add') added++;
    if (op.type === 'del') removed++;
    if (op.type !== 'ctx') {
      for (let c = Math.max(0, idx - 3); c <= Math.min(ops.length - 1, idx + 3); c++) {
        changedIndices.add(c);
      }
    }
  });

  if (changedIndices.size === 0) {
    return `<div class="diff-block"><div style="padding:8px 10px;color:var(--text-muted)">${escapeHtml(t('diffNoChange'))}</div></div>`;
  }

  const rows = [];
  let prevIncluded = -1;
  for (let idx = 0; idx < ops.length; idx++) {
    if (!changedIndices.has(idx)) continue;
    if (prevIncluded !== -1 && idx > prevIncluded + 1) {
      rows.push(`<tr class="diff-sep"><td colspan="4">${escapeHtml(t('diffOmitted', { count: idx - prevIncluded - 1 }))}</td></tr>`);
    }
    const op = ops[idx];
    const cls = op.type === 'add' ? 'diff-add' : op.type === 'del' ? 'diff-del' : 'diff-ctx';
    const sign = op.type === 'add' ? '+' : op.type === 'del' ? '-' : ' ';
    rows.push(
      `<tr class="${cls}">` +
        `<td class="diff-ln">${op.oldLn ?? ''}</td>` +
        `<td class="diff-ln">${op.newLn ?? ''}</td>` +
        `<td class="diff-sign">${sign}</td>` +
        `<td>${escapeHtml(op.text)}</td>` +
      `</tr>`
    );
    prevIncluded = idx;
  }

  return (
    `<div class="diff-block">` +
      `<div style="padding:4px 8px;background:var(--bg-elev-2);border-bottom:1px solid var(--border-subtle);display:flex;gap:8px;font-size:11px;">` +
        `<span style="color:var(--green)">+${added}</span>` +
        `<span style="color:var(--red)">-${removed}</span>` +
      `</div>` +
      `<table class="diff-table"><tbody>${rows.join('')}</tbody></table>` +
    `</div>`
  );
}

export function renderEditsDiff(args) {
  if (Array.isArray(args?.Edits) && args.Edits.length > 0) {
    return args.Edits.map((ed, idx) => {
      return (
        `<div style="margin-top:${idx > 0 ? '8px' : '0'}">` +
          `<div style="font-size:11px;color:var(--text-muted);margin-bottom:2px">Edit #${idx + 1}</div>` +
          renderDiff(ed.Target || '', ed.Replacement || '') +
        `</div>`
      );
    }).join('');
  }
  return renderDiff(args?.Target || '', args?.Replacement || '');
}
