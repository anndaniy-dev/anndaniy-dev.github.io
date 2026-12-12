import { CFG } from './config.js';
import {
  makeCanvas, drawText, roundRect, clamp, formatScore, measure, DISPLAY, UI, MONO,
} from './utils.js';

const ORANGE = '#ff5a1f';
const YELLOW = '#ffe14d';
const CREAM = '#fff6e0';
const MINT = '#3cf0c0';
const RED = '#ff3b30';

const RANK_COLORS = { S: YELLOW, A: MINT, B: ORANGE, C: '#9aa3b5', D: '#6b7488' };

function hazard(ctx, x, y, w, h) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  for (let i = -h; i < w + h; i += 46) {
    ctx.fillStyle = ORANGE;
    ctx.beginPath();
    ctx.moveTo(x + i, y);
    ctx.lineTo(x + i + 23, y);
    ctx.lineTo(x + i + 23 - h, y + h);
    ctx.lineTo(x + i - h, y + h);
    ctx.fill();
  }
  ctx.restore();
}

export class ShareCard {
  constructor({ url = 'incoming.game' } = {}) {
    this.url = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
  }

  challengeUrl(run) {
    const p = new URLSearchParams();
    if (run?.dailyNumber) p.set('d', run.dailyNumber);
    if (run?.seed) p.set('s', run.seed);
    const q = p.toString();
    return `https://${this.url}/${q ? `?${q}` : ''}`;
  }

  /** Draw the 9:16 share card. */
  render(run, { width = 1080, height = 1920 } = {}) {
    const c = makeCanvas(width, height);
    const ctx = c.getContext('2d');
    const S = width / 1080;

    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#0a0d16');
    bg.addColorStop(0.55, '#120b16');
    bg.addColorStop(1, '#2a1008');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Sunset wash + grid.
    const glow = ctx.createRadialGradient(width * 0.5, height * 0.72, 0, width * 0.5, height * 0.72, width * 0.95);
    glow.addColorStop(0, 'rgba(255,90,31,0.32)');
    glow.addColorStop(0.5, 'rgba(255,90,31,0.10)');
    glow.addColorStop(1, 'rgba(255,90,31,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(255,225,77,0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 54) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
    }
    for (let y = 0; y < height; y += 54) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    }

    // Frame.
    hazard(ctx, 0, 0, width, 22 * S);
    hazard(ctx, 0, height - 22 * S, width, 22 * S);
    hazard(ctx, 0, 0, 18 * S, height);
    hazard(ctx, width - 18 * S, 0, 18 * S, height);

    const pad = 84 * S;

    // Brand.
    drawText(ctx, 'INCOMING', pad, 150 * S, {
      size: 92 * S, family: DISPLAY, color: YELLOW, spacing: 2,
      glow: ORANGE, glowBlur: 22, stroke: '#150a10', strokeWidth: 8,
    });
    drawText(ctx, '↘ CATCH IT OR DUCK', pad, 214 * S, {
      size: 23 * S, family: DISPLAY, color: 'rgba(255,246,224,0.72)', spacing: 3,
    });

    const modeLabel = run?.mode === 'daily' ? `DAILY #${run.dailyNumber}` : 'SPRINT';
    drawText(ctx, modeLabel, width - pad, 150 * S, {
      size: 30 * S, family: MONO, color: CREAM, align: 'right', spacing: 2,
    });
    drawText(ctx, '60 SECONDS · ONE TAKE', width - pad, 192 * S, {
      size: 18 * S, family: MONO, color: 'rgba(255,246,224,0.45)', align: 'right', spacing: 2,
    });

    // Hero catch.
    const top = run?.topCatch;
    drawText(ctx, 'BEST CATCH', pad, 330 * S, {
      size: 22 * S, family: MONO, color: 'rgba(255,246,224,0.5)', spacing: 4,
    });
    drawText(ctx, top ? top.label : 'NOTHING YET', pad, 412 * S, {
      size: top && top.label.length > 13 ? 62 * S : 78 * S, family: DISPLAY, color: CREAM,
      stroke: '#150a10', strokeWidth: 6, spacing: 1,
    });
    if (top) {
      drawText(ctx, `+${formatScore(top.points)}`, pad, 470 * S, {
        size: 35 * S, family: DISPLAY, color: YELLOW, spacing: 1,
      });
    }

    // Score block.
    drawText(ctx, 'FINAL SCORE', pad, 610 * S, {
      size: 24 * S, family: MONO, color: 'rgba(255,246,224,0.55)', spacing: 5,
    });
    const scoreStr = formatScore(run?.score || 0);
    const scoreSize = clamp(1900 / Math.max(4, scoreStr.length), 84, 182) * S;
    drawText(ctx, scoreStr, pad - 6 * S, 790 * S, {
      size: scoreSize, family: DISPLAY, color: '#ffffff', spacing: -2,
      glow: ORANGE, glowBlur: 40, stroke: '#150a10', strokeWidth: 10,
    });

    // Rank badge.
    const rank = run?.rank || 'D';
    const color = RANK_COLORS[rank] || ORANGE;
    const rx = width - pad - 105 * S;
    const ry = 520 * S;
    const rr = 105 * S;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 4 * S;
    ctx.beginPath();
    ctx.arc(rx, ry + rr * 0.55, rr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,246,224,0.05)';
    ctx.fill();
    ctx.restore();
    drawText(ctx, rank, rx, ry + rr * 0.52, {
      size: 112 * S, family: DISPLAY, color, align: 'center', glow: color, glowBlur: 26,
    });
    drawText(ctx, run?.title || '', rx, ry + rr * 1.55 + 26 * S, {
      size: 17 * S, family: DISPLAY, color: 'rgba(255,246,224,0.72)', align: 'center', spacing: 2,
    });

    // Stats grid.
    const stats = [
      ['CAUGHT', run?.catches ?? 0],
      ['PERFECT', run?.perfects ?? 0],
      ['DODGED', run?.dodges ?? 0],
      ['STREAK', run?.bestCombo ?? 0],
    ];
    const gx = pad;
    const gy = 880 * S;
    const gw = width - pad * 2;
    const cell = gw / 4;
    ctx.fillStyle = 'rgba(255,246,224,0.04)';
    roundRect(ctx, gx, gy, gw, 168 * S, 22 * S);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,225,77,0.18)';
    ctx.lineWidth = 2 * S;
    ctx.stroke();
    for (let i = 0; i < stats.length; i++) {
      const [k, v] = stats[i];
      const x = gx + cell * (i + 0.5);
      drawText(ctx, String(v), x, gy + 74 * S, {
        size: 62 * S, family: DISPLAY, color: CREAM, align: 'center',
      });
      drawText(ctx, k, x, gy + 128 * S, {
        size: 18 * S, family: MONO, color: 'rgba(255,246,224,0.5)', align: 'center', spacing: 2,
      });
      if (i > 0) {
        ctx.strokeStyle = 'rgba(255,246,224,0.1)';
        ctx.beginPath();
        ctx.moveTo(gx + cell * i, gy + 22 * S);
        ctx.lineTo(gx + cell * i, gy + 146 * S);
        ctx.stroke();
      }
    }

    // Ducked / bonked line.
    drawText(ctx, `ACCURACY ${Math.round((run?.accuracy || 0) * 100)}%   ·   MISSED ${run?.misses ?? 0}   ·   BONKED ${run?.bonks ?? 0}`, width / 2, 1130 * S, {
      size: 21 * S, family: MONO, color: 'rgba(255,246,224,0.48)', align: 'center', spacing: 1,
    });

    // Challenge block.
    const boxY = 1270 * S;
    ctx.fillStyle = 'rgba(255,90,31,0.10)';
    roundRect(ctx, pad, boxY, width - pad * 2, 330 * S, 28 * S);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,90,31,0.5)';
    ctx.lineWidth = 3 * S;
    ctx.stroke();

    drawText(ctx, 'THINK YOU CAN CATCH MORE?', width / 2, boxY + 74 * S, {
      size: 34 * S, family: DISPLAY, color: YELLOW, align: 'center', spacing: 2,
    });
    drawText(ctx, run?.mode === 'daily' ? 'SAME STORM. SAME OBJECTS. EVERYONE.' : 'SAME OBJECTS. SAME ORDER. REPLAY IT.', width / 2, boxY + 130 * S, {
      size: 22 * S, family: MONO, color: 'rgba(255,246,224,0.7)', align: 'center', spacing: 1,
    });

    const url = this.challengeUrl(run).replace(/^https:\/\//, '');
    drawText(ctx, url, width / 2, boxY + 226 * S, {
      size: 30 * S, family: MONO, color: MINT, align: 'center', spacing: 1,
    });
    drawText(ctx, `${CFG.links.hashtag}  ·  ${CFG.links.home}`, width / 2, boxY + 284 * S, {
      size: 19 * S, family: MONO, color: 'rgba(255,246,224,0.4)', align: 'center', spacing: 3,
    });

    // Corner marks.
    drawText(ctx, new Date().toISOString().slice(0, 10), pad, height - 74 * S, {
      size: 18 * S, family: MONO, color: 'rgba(255,246,224,0.35)', spacing: 1,
    });
    drawText(ctx, 'NO HEADSET NEEDED', width - pad, height - 74 * S, {
      size: 18 * S, family: MONO, color: 'rgba(255,246,224,0.35)', align: 'right', spacing: 1,
    });

    return c;
  }

  text(run) {
    const top = run?.topCatch;
    const bits = [];
    bits.push(`I scored ${formatScore(run?.score || 0)} in ${CFG.title}${run?.mode === 'daily' ? ` (Daily #${run.dailyNumber})` : ''}.`);
    if (top) bits.push(`Best catch: ${top.label} (+${formatScore(top.points)}).`);
    if (run?.dodges) bits.push(`Dodged ${run.dodges} big ones.`);
    bits.push(`Beat my run → ${this.challengeUrl(run)}`);
    bits.push(CFG.links.hashtag);
    return bits.join(' ');
  }

  download(canvas, name = 'incoming-run.png') {
    return new Promise((resolve) => {
      try {
        canvas.toBlob((blob) => {
          if (!blob) { resolve(false); return; }
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = name;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 4000);
          resolve(true);
        }, 'image/png');
      } catch {
        resolve(false);
      }
    });
  }
}
