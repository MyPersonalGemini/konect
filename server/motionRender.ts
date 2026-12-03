import sharp from 'sharp';
import {
  VIDEO_DIMENSIONS,
  resolveStoryboardPalette,
  syncScenesToDuration,
  type ChartDataPoint,
  type FlowStepNode,
  type ThemePalette,
  type VideoAspectRatio,
  type VideoScene,
  type VideoStoryboard,
  type VideoStyleSpec,
  type VideoThemePreset,
} from '../src/lib/videoStoryboard.ts';
import {
  appendVideoFrames,
  attachJobAudio,
  createVideoRenderJob,
  encodeJobToMp4,
} from './video.ts';

const FONT_FAMILY = 'Noto Sans Bengali, Noto Sans, DejaVu Sans, sans-serif';

export function normalizeGeneratedScenes(
  rawScenes: Array<Record<string, unknown>>,
  targetTotalSec?: number
): VideoScene[] {
  const validLayouts = new Set<VideoScene['layout']>([
    'title_hero',
    'mystery_grid',
    'audio_pulse',
    'free_unlock',
    'receipt_ticket',
    'comment_box',
    'chat_delivery',
    'outro_heart',
    'chart_bar',
    'chart_trend',
    'flow_diagram',
    'ui_mockup',
    'feature_cards',
    'metric_highlight',
    'step_timeline',
    'closing_cta',
  ]);

  const mapped: VideoScene[] = rawScenes.slice(0, 48).map((s, idx) => {
    const rawChart = Array.isArray(s.chartData)
      ? (s.chartData as Array<Record<string, unknown>>)
          .slice(0, 6)
          .map((pt, pIdx) => ({
            label: String(pt.label || `P${pIdx + 1}`),
            value: Number.isFinite(Number(pt.value)) ? Number(pt.value) : 50,
            unit: pt.unit ? String(pt.unit) : undefined,
            color: pt.color ? String(pt.color) : undefined,
          }))
      : undefined;

    const rawSteps = Array.isArray(s.steps)
      ? (s.steps as Array<Record<string, unknown>>)
          .slice(0, 4)
          .map((st, sIdx) => ({
            title: String(st.title || `Step ${sIdx + 1}`),
            subtitle: st.subtitle ? String(st.subtitle) : undefined,
            status: (st.status === 'done' || st.status === 'active' || st.status === 'next'
              ? st.status
              : sIdx === 0
              ? 'done'
              : sIdx === 1
              ? 'active'
              : 'next') as 'done' | 'active' | 'next',
          }))
      : undefined;

    const layoutVal =
      typeof s.layout === 'string' && validLayouts.has(s.layout as VideoScene['layout'])
        ? (s.layout as VideoScene['layout'])
        : 'title_hero';

    return {
      id: `scene_${Date.now()}_${idx}`,
      layout: layoutVal,
      durationSec: Math.min(Math.max(Number(s.durationSec) || 2.2, 1.0), 45),
      kicker: String(s.kicker || ''),
      headline: String(s.headline || 'Motion Scene'),
      highlightWord: s.highlightWord ? String(s.highlightWord) : undefined,
      subtext: String(s.subtext || ''),
      caption: s.caption ? String(s.caption) : undefined,
      badgeText: s.badgeText ? String(s.badgeText) : undefined,
      bullets: Array.isArray(s.bullets) ? s.bullets.map(String).slice(0, 10) : [],
      metricValue: s.metricValue ? String(s.metricValue) : undefined,
      metricLabel: s.metricLabel ? String(s.metricLabel) : undefined,
      ...(rawChart && rawChart.length > 0 ? { chartData: rawChart } : {}),
      ...(rawSteps && rawSteps.length > 0 ? { steps: rawSteps } : {}),
    };
  });

  if (targetTotalSec && Number.isFinite(targetTotalSec) && targetTotalSec > 2 && mapped.length > 0) {
    return syncScenesToDuration(mapped, targetTotalSec);
  }

  return mapped;
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function easeOutBack(t: number): number {
  const c = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function approxCharUnits(ch: string): number {
  const code = ch.charCodeAt(0);
  if (ch === ' ') return 0.3;
  if (code >= 0x0980 && code <= 0x09ff) return 0.62;
  if (ch >= 'A' && ch <= 'Z') return 0.66;
  return 0.56;
}

function estimateWidth(text: string, fontSize: number): number {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    units += approxCharUnits(text[i]);
  }
  return units * fontSize;
}

function wrapTextToLines(text: string, maxWidth: number, fontSize: number, maxLines = 2): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (estimateWidth(test, fontSize) > maxWidth && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    } else {
      cur = test;
    }
  }
  if (cur && lines.length < maxLines) {
    lines.push(cur);
  }
  return lines;
}

function renderGlassPanel(params: {
  x: number;
  y: number;
  w: number;
  h: number;
  r?: number;
  palette: ThemePalette;
  accentGlow?: boolean;
}): string {
  const { x, y, w, h, r = 22, palette, accentGlow = false } = params;
  const fill = palette.isLight ? palette.surfaceSolid : 'url(#glassCardGrad)';
  const stroke = accentGlow ? palette.accent : palette.border;
  const topHighlight = palette.isLight
    ? ''
    : `<line x1="${(x + r).toFixed(1)}" y1="${(y + 1.2).toFixed(1)}" x2="${(x + w - r).toFixed(1)}" y2="${(y + 1.2).toFixed(1)}" stroke="#FFFFFF" stroke-opacity="0.20" stroke-width="1.4"/>`;
  return `
    <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-opacity="${accentGlow ? '0.55' : '1'}" stroke-width="1.5"/>
    ${topHighlight}
  `;
}

function renderHeadlineSvg(params: {
  headline: string;
  highlightWord?: string;
  x: number;
  y: number;
  maxWidth: number;
  fontSize: number;
  progress: number;
  palette: ThemePalette;
}): { svg: string; nextY: number } {
  const { headline, highlightWord, x, y, maxWidth, fontSize, progress, palette } = params;
  const lines = wrapTextToLines(headline, maxWidth, fontSize, 2);
  const lineHeight = fontSize * 1.26;
  const cleanHighlight = (highlightWord || '').trim().toLowerCase();
  const dy = (1 - progress) * 16;

  const chunks: string[] = [];
  lines.forEach((line, li) => {
    const words = line.split(/\s+/).filter(Boolean);
    const ly = y + fontSize + li * lineHeight + dy;
    const tx = x + maxWidth / 2;

    const tspans = words
      .map((w, wi) => {
        const cleanW = w.toLowerCase().replace(/[,.!?।]+$/g, '');
        const isHi =
          cleanHighlight.length > 0 &&
          (cleanHighlight.includes(cleanW) || cleanW.includes(cleanHighlight));
        const fill = isHi ? palette.highlightAccent : palette.textPrimary;
        const prefix = wi > 0 ? ' ' : '';
        return `<tspan fill="${fill}">${escapeXml(prefix + w)}</tspan>`;
      })
      .join('');

    chunks.push(
      `<text x="${tx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="${fontSize}" opacity="${progress.toFixed(3)}">${tspans}</text>`
    );
  });

  return {
    svg: chunks.join('\n'),
    nextY: y + lines.length * lineHeight + 6,
  };
}

function renderPointerSvg(x: number, y: number, opacity: number, clicking: boolean): string {
  if (opacity <= 0.05) return '';
  const s = clicking ? 0.88 : 1.08;
  return `
    <g transform="translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${s})" opacity="${opacity.toFixed(3)}">
      <polygon points="0,0 22,14 12,17 8,28" fill="#0F172A" stroke="#FFFFFF" stroke-width="2.4" stroke-linejoin="round"/>
    </g>
  `;
}

function renderBadgeSvg(
  text: string | undefined,
  cx: number,
  cy: number,
  progress: number,
  palette: ThemePalette
): string {
  if (!text || progress <= 0.05) return '';
  const fontSize = 18;
  const w = Math.max(110, Math.min(280, estimateWidth(text, fontSize) + 38));
  const h = 42;
  const s = 0.72 + 0.28 * easeOutBack(progress);
  const bg = palette.isLight ? '#F0FDF4' : '#09241D';
  return `
    <g transform="translate(${cx.toFixed(1)}, ${cy.toFixed(1)}) rotate(-7) scale(${s.toFixed(3)})" opacity="${Math.min(1, progress).toFixed(3)}">
      <rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="12" fill="${bg}" stroke="${palette.success}" stroke-width="2.4"/>
      <text x="0" y="6" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="${fontSize}" fill="${palette.success}">${escapeXml(text)}</text>
    </g>
  `;
}

function renderSceneSvg(params: {
  storyboard: VideoStoryboard;
  scene: VideoScene;
  sceneIndex: number;
  localFrame: number;
  globalFrame: number;
  durationFrames: number;
  width: number;
  height: number;
}): string {
  const { storyboard, scene, sceneIndex, localFrame, globalFrame, durationFrames, width, height } = params;
  const fps = storyboard.fps || 18;
  const palette = resolveStoryboardPalette(storyboard);
  const isVertical = height > width;
  const pad = isVertical ? 40 : 72;
  const contentW = width - pad * 2;

  const enter = easeOutCubic(localFrame / (fps * 0.28));
  const exitFrames = Math.max(3, Math.round(fps * 0.16));
  const exit =
    localFrame > durationFrames - exitFrames
      ? Math.max(0.15, (durationFrames - localFrame) / exitFrames)
      : 1;
  const stageProg = easeOutCubic((localFrame - fps * 0.08) / (fps * 0.45));
  const normTime = clamp01(localFrame / Math.max(1, durationFrames));

  const orb1X = width * (0.28 + Math.sin(globalFrame * 0.03) * 0.06);
  const orb1Y = height * (0.20 + Math.cos(globalFrame * 0.025) * 0.04);
  const orb2X = width * (0.72 - Math.cos(globalFrame * 0.028) * 0.06);
  const orb2Y = height * (0.76 + Math.sin(globalFrame * 0.022) * 0.05);

  // Top progress bar
  const totalScenes = Math.max(1, storyboard.scenes.length);
  const progressRatio = (sceneIndex + normTime) / totalScenes;
  const topBarSvg = `
    <rect x="0" y="0" width="${width}" height="3" fill="${palette.border}" opacity="0.45"/>
    <rect x="0" y="0" width="${(width * progressRatio).toFixed(1)}" height="3" fill="${palette.accent}"/>
  `;

  // Top-left subtle brand header lockup
  const brandTitle = (storyboard.title || 'Konekt Studio').slice(0, 26);
  const brandX = isVertical ? 28 : 44;
  const brandY = isVertical ? 30 : 24;
  const brandLockupSvg = `
    <g opacity="0.92">
      <rect x="${brandX}" y="${brandY}" width="32" height="32" rx="9" fill="${palette.surfaceSolid}" stroke="${palette.border}" stroke-width="1.2"/>
      <text x="${brandX + 16}" y="${brandY + 22}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="17" fill="${palette.accent}">K</text>
      <text x="${brandX + 44}" y="${brandY + 15}" font-family="${FONT_FAMILY}" font-weight="700" font-size="14" fill="${palette.textPrimary}">${escapeXml(brandTitle)}</text>
      <text x="${brandX + 44}" y="${brandY + 30}" font-family="${FONT_FAMILY}" font-weight="500" font-size="11" fill="${palette.textMuted}">${escapeXml(storyboard.customStyle?.brandSubtitle || 'Smart Motion Studio')}</text>
    </g>
  `;

  // Optional crisp kicker pill centered above headline
  const kickerY = isVertical ? 96 : 66;
  let headStartY = isVertical ? 142 : 104;
  let kickerSvg = '';
  if (scene.kicker && scene.kicker.trim()) {
    const kFont = 15;
    const kw = Math.min(contentW * 0.65, Math.max(120, estimateWidth(scene.kicker, kFont) + 38));
    const kx = (width - kw) / 2;
    kickerSvg = `
      <g opacity="${enter.toFixed(3)}">
        <rect x="${kx.toFixed(1)}" y="${kickerY}" width="${kw.toFixed(1)}" height="30" rx="15" fill="${palette.accentSoft}" stroke="${palette.accent}" stroke-opacity="0.35" stroke-width="1.2"/>
        <text x="${(width / 2).toFixed(1)}" y="${kickerY + 20}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="700" font-size="${kFont}" fill="${palette.accent}">${escapeXml(scene.kicker.slice(0, 32))}</text>
      </g>
    `;
    headStartY = kickerY + 46;
  }

  const headFontSize = isVertical ? 46 : 48;
  const headRes = renderHeadlineSvg({
    headline: scene.headline,
    highlightWord: scene.highlightWord,
    x: pad,
    y: headStartY,
    maxWidth: contentW,
    fontSize: headFontSize,
    progress: enter,
    palette,
  });

  // Visual Body Stage
  const captionH = scene.caption || scene.subtext ? (isVertical ? 118 : 96) : 44;
  const cardMaxW = isVertical ? contentW : Math.min(contentW, 780);
  const cardX = (width - cardMaxW) / 2;
  const bodyTop = Math.max(headRes.nextY + 18, isVertical ? 280 : 210);
  const bodyBottom = height - captionH - 20;
  const bodyH = Math.max(220, Math.min(isVertical ? 520 : 350, bodyBottom - bodyTop));
  const bodyY = bodyTop + Math.max(0, (bodyBottom - bodyTop - bodyH) / 2);

  let bodySvg = '';

  if (scene.layout === 'title_hero' || scene.layout === 'ui_mockup') {
    if (storyboard.customStyle?.heroVariant === 'claude_device') {
      const orbitDeg = ((localFrame / fps) * 48).toFixed(1);
      const handDeg = ((localFrame / fps) * 180).toFixed(1);
      const ringR = isVertical ? 84 : 94;
      const ringCx = isVertical ? width / 2 : cardX + ringR + 24;
      const ringCy = isVertical ? bodyY + ringR + 12 : bodyY + bodyH / 2;
      const devX = isVertical ? cardX : ringCx + ringR + 34;
      const devW = isVertical ? cardMaxW : cardX + cardMaxW - devX;
      const devY = isVertical ? ringCy + ringR + 22 : bodyY + 12;
      const devH = isVertical ? 210 : bodyH - 24;
      const bullets =
        scene.bullets && scene.bullets.length > 0
          ? scene.bullets.slice(0, 3)
          : [scene.subtext || 'Animated Scenes', scene.badgeText || 'Kinetic Ready'].filter(Boolean);

      const rowsSvg = bullets
        .map((b, bi) => {
          const ry = devY + 62 + bi * 46;
          return `
            <rect x="${(devX + 20).toFixed(1)}" y="${ry.toFixed(1)}" width="${(devW - 40).toFixed(1)}" height="36" rx="10" fill="${palette.accentSoft}"/>
            <rect x="${(devX + 30).toFixed(1)}" y="${(ry + 8).toFixed(1)}" width="20" height="20" rx="6" fill="${palette.accent}"/>
            <text x="${(devX + 40).toFixed(1)}" y="${(ry + 22).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="12" fill="#FFFFFF">✓</text>
            <text x="${(devX + 60).toFixed(1)}" y="${(ry + 23).toFixed(1)}" font-family="${FONT_FAMILY}" font-weight="700" font-size="15" fill="${palette.textPrimary}">${escapeXml(b.slice(0, 34))}</text>
          `;
        })
        .join('');

      bodySvg = `
        <g opacity="${enter.toFixed(3)}">
          <g transform="rotate(${orbitDeg} ${ringCx.toFixed(1)} ${ringCy.toFixed(1)})">
            <circle cx="${ringCx.toFixed(1)}" cy="${ringCy.toFixed(1)}" r="${ringR}" fill="none" stroke="${palette.accent}" stroke-opacity="0.45" stroke-width="2.5" stroke-dasharray="10 8"/>
          </g>
          <circle cx="${ringCx.toFixed(1)}" cy="${ringCy.toFixed(1)}" r="${ringR - 18}" fill="${palette.surfaceSolid}" stroke="${palette.accent}" stroke-width="2.5"/>
          <g transform="rotate(${handDeg} ${ringCx.toFixed(1)} ${ringCy.toFixed(1)})">
            <line x1="${ringCx.toFixed(1)}" y1="${ringCy.toFixed(1)}" x2="${ringCx.toFixed(1)}" y2="${(ringCy - (ringR - 36)).toFixed(1)}" stroke="${palette.accentSecondary}" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
          </g>
          <text x="${ringCx.toFixed(1)}" y="${(ringCy + 4).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="30" fill="${palette.accent}">${escapeXml((scene.metricValue || '01:00').slice(0, 8))}</text>
          <text x="${ringCx.toFixed(1)}" y="${(ringCy + 28).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="700" font-size="11" fill="${palette.textMuted}">${escapeXml((scene.metricLabel || 'MOTION').slice(0, 14))}</text>

          ${renderGlassPanel({ x: devX, y: devY, w: devW, h: devH, r: 22, palette, accentGlow: true })}
          <text x="${(devX + 24).toFixed(1)}" y="${(devY + 30).toFixed(1)}" font-family="${FONT_FAMILY}" font-weight="800" font-size="15" fill="${palette.textPrimary}">${escapeXml(brandTitle.slice(0, 22))}</text>
          <line x1="${(devX + 18).toFixed(1)}" y1="${(devY + 46).toFixed(1)}" x2="${(devX + devW - 18).toFixed(1)}" y2="${(devY + 46).toFixed(1)}" stroke="${palette.border}" stroke-width="1"/>
          ${rowsSvg}
        </g>
      `;
    } else {
      // Sleek dark browser card with "+ Follow" / action button that gets clicked by gliding cursor!
      const winW = cardMaxW;
      const winH = Math.min(bodyH, isVertical ? 320 : 280);
      const winX = cardX;
      const winY = bodyY + (bodyH - winH) / 2;
      const clickFrame = durationFrames * 0.52;
      const clicked = localFrame >= clickFrame;
      const isClicking = localFrame >= clickFrame - 3 && localFrame <= clickFrame + 3;
      const btnW = isVertical ? 168 : 184;
      const btnH = 54;
      const btnX = winX + winW - btnW - 34;
      const btnY = winY + winH / 2 + 28 - btnH / 2;
      const btnFill = clicked ? '#22C55E' : '#34D399';
      const btnText = clicked
        ? scene.badgeText?.includes('Follow')
          ? '✓ Following'
          : '✓ Activated'
        : scene.badgeText || '+ Follow';

      const curProg = easeOutCubic((localFrame - fps * 0.1) / Math.max(4, clickFrame - fps * 0.2));
      const curStartX = winX + winW * 0.56;
      const curStartY = winY + winH + 22;
      const curEndX = btnX + btnW * 0.52;
      const curEndY = btnY + btnH * 0.54;
      const cx = curStartX + (curEndX - curStartX) * curProg;
      const cy = curStartY + (curEndY - curStartY) * curProg;
      const scalePop = isClicking ? 0.94 : 1;

      const cardTitle = scene.metricValue || storyboard.title || 'Konekt Studio';
      const cardSub = scene.metricLabel || scene.subtext || 'All about AI & Automation';

      const rippleSvg = clicked
        ? (() => {
            const rp = clamp01((localFrame - clickFrame) / (fps * 0.45));
            return `<circle cx="${(btnX + btnW / 2).toFixed(1)}" cy="${(btnY + btnH / 2).toFixed(1)}" r="${(30 + rp * 55).toFixed(1)}" fill="none" stroke="#22C55E" stroke-width="2.5" opacity="${(1 - rp).toFixed(3)}"/>`;
          })()
        : '';

      bodySvg = `
        <g opacity="${enter.toFixed(3)}">
          ${renderGlassPanel({ x: winX, y: winY, w: winW, h: winH, r: 22, palette })}
          <line x1="${winX}" y1="${winY + 46}" x2="${winX + winW}" y2="${winY + 46}" stroke="${palette.border}" stroke-width="1"/>
          <circle cx="${winX + 26}" cy="${winY + 23}" r="5.5" fill="#64748B" opacity="0.65"/>
          <circle cx="${winX + 46}" cy="${winY + 23}" r="5.5" fill="#64748B" opacity="0.65"/>
          <circle cx="${winX + 66}" cy="${winY + 23}" r="5.5" fill="#64748B" opacity="0.65"/>

          <rect x="${winX + 34}" y="${btnY - 6}" width="68" height="68" rx="16" fill="#09101D" stroke="${palette.border}" stroke-width="1.2"/>
          <text x="${winX + 68}" y="${btnY + 38}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="30" fill="${palette.accent}">K</text>

          <text x="${winX + 120}" y="${btnY + 22}" font-family="${FONT_FAMILY}" font-weight="800" font-size="24" fill="${palette.textPrimary}">${escapeXml(cardTitle.slice(0, 26))}</text>
          <text x="${winX + 120}" y="${btnY + 48}" font-family="${FONT_FAMILY}" font-weight="500" font-size="15" fill="${palette.textMuted}">${escapeXml(cardSub.slice(0, 38))}</text>

          ${rippleSvg}
          <g transform="translate(${(btnX + btnW / 2).toFixed(1)}, ${(btnY + btnH / 2).toFixed(1)}) scale(${scalePop}) translate(${(-btnX - btnW / 2).toFixed(1)}, ${(-btnY - btnH / 2).toFixed(1)})">
            <rect x="${btnX.toFixed(1)}" y="${btnY.toFixed(1)}" width="${btnW}" height="${btnH}" rx="14" fill="${btnFill}"/>
            <text x="${(btnX + btnW / 2).toFixed(1)}" y="${(btnY + 34).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="19" fill="#06281E">${escapeXml(btnText.slice(0, 18))}</text>
          </g>
          ${renderPointerSvg(cx, cy, curProg, isClicking)}
        </g>
      `;
    }
  } else if (scene.layout === 'mystery_grid') {
    // 5x2 (or 4x2) glowing frosted "?" cards lighting up one by one!
    const count = Math.min(10, Math.max(4, scene.bullets?.length || Number(scene.metricValue) || 10));
    const cols = isVertical ? 2 : count > 6 ? 5 : count > 4 ? 4 : count;
    const rows = Math.ceil(count / cols);
    const gap = 14;
    const gridW = cardMaxW;
    const cardW = (gridW - gap * (cols - 1)) / cols;
    const cardH = Math.min(104, (bodyH - 76 - gap * (rows - 1)) / rows);
    const tabsY = bodyY;
    const cardsTop = tabsY + 52;

    const tab1W = 190;
    const tab2W = 190;
    const tabStartX = width / 2 - (tab1W + tab2W + 18) / 2;
    const tabsSvg = `
      <rect x="${tabStartX.toFixed(1)}" y="${tabsY}" width="${tab1W}" height="38" rx="19" fill="${palette.surfaceSolid}" stroke="${palette.accent}" stroke-opacity="0.45" stroke-width="1.3"/>
      <text x="${(tabStartX + tab1W / 2).toFixed(1)}" y="${tabsY + 24}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="700" font-size="15" fill="${palette.textPrimary}">${escapeXml((scene.kicker || 'আমাদের টিম').slice(0, 18))}</text>
      <rect x="${(tabStartX + tab1W + 18).toFixed(1)}" y="${tabsY}" width="${tab2W}" height="38" rx="19" fill="${palette.surfaceSolid}" stroke="${palette.accentSecondary}" stroke-opacity="0.45" stroke-width="1.3"/>
      <text x="${(tabStartX + tab1W + 18 + tab2W / 2).toFixed(1)}" y="${tabsY + 24}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="700" font-size="15" fill="${palette.accentSecondary}">${escapeXml((scene.badgeText || 'আপনার জন্য').slice(0, 18))}</text>
    `;

    const tilesSvg = Array.from({ length: count })
      .map((_, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const revealDelay = i * Math.max(1, Math.floor((durationFrames * 0.55) / count));
        const p = easeOutBack((localFrame - revealDelay) / Math.max(4, fps * 0.25));
        const tx = cardX + col * (cardW + gap);
        const ty = cardsTop + row * (cardH + gap) + (1 - clamp01(p)) * 18;
        const activeLit = localFrame >= revealDelay + 2;
        const lbl = scene.bullets?.[i] && scene.bullets[i].length <= 4 ? scene.bullets[i] : String(i + 1).padStart(2, '0');
        const colAccent = i % 2 === 0 ? palette.accent : palette.accentSecondary;

        return `
          <g opacity="${clamp01(p).toFixed(3)}">
            ${renderGlassPanel({ x: tx, y: ty, w: cardW, h: cardH, r: 16, palette, accentGlow: activeLit })}
            <rect x="${(tx + 14).toFixed(1)}" y="${(ty + 1.5).toFixed(1)}" width="${(cardW - 28).toFixed(1)}" height="2.5" rx="1.5" fill="${colAccent}" opacity="${activeLit ? '0.9' : '0.2'}"/>
            <text x="${(tx + cardW / 2).toFixed(1)}" y="${(ty + cardH * 0.52).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="30" fill="${colAccent}">?</text>
            <text x="${(tx + cardW / 2).toFixed(1)}" y="${(ty + cardH - 14).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="700" font-size="13" fill="${palette.textMuted}">${escapeXml(lbl)}</text>
          </g>
        `;
      })
      .join('\n');

    const footLabel = scene.subtext || `${count} Secret Items`;
    bodySvg = `
      ${tabsSvg}
      ${tilesSvg}
      <text x="${(width / 2).toFixed(1)}" y="${(cardsTop + rows * (cardH + gap) + 18).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="600" font-size="16" fill="${palette.textMuted}" opacity="${enter.toFixed(3)}">${escapeXml(footLabel.slice(0, 42))}</text>
    `;
  } else if (scene.layout === 'audio_pulse') {
    // Concentric pulsing sonar/radar rings + central glowing emblem + animated vertical equalizer!
    const cx = width / 2;
    const cy = bodyY + bodyH * 0.42;
    const rings = [0, 1, 2]
      .map((rIdx) => {
        const phase = ((localFrame / fps) * 0.9 + rIdx * 0.33) % 1;
        const rad = 54 + phase * 125;
        const op = (1 - phase) * 0.45;
        return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${rad.toFixed(1)}" fill="none" stroke="${palette.accent}" stroke-width="1.8" opacity="${op.toFixed(3)}"/>`;
      })
      .join('\n');

    const eqBars = Array.from({ length: 13 })
      .map((_, bi) => {
        const dist = Math.abs(bi - 6) / 6;
        const bh = 10 + (1 - dist * 0.55) * (14 + Math.abs(Math.sin(localFrame * 0.42 + bi * 0.8)) * 28);
        const bx = cx - 98 + bi * 16;
        const by = cy + 78 - bh / 2;
        return `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="7" height="${bh.toFixed(1)}" rx="3.5" fill="${palette.accent}" opacity="0.9"/>`;
      })
      .join('');

    bodySvg = `
      <g opacity="${enter.toFixed(3)}">
        ${rings}
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="54" fill="${palette.surfaceSolid}" stroke="${palette.accent}" stroke-opacity="0.5" stroke-width="2"/>
        <!-- Clean vector speaker/sound wave emblem -->
        <path d="M ${cx - 14} ${cy - 8} L ${cx - 4} ${cy - 8} L ${cx + 8} ${cy - 18} L ${cx + 8} ${cy + 18} L ${cx - 4} ${cy + 8} L ${cx - 14} ${cy + 8} Z" fill="none" stroke="${palette.accent}" stroke-width="2.8" stroke-linejoin="round"/>
        <path d="M ${cx + 15} ${cy - 10} A 14 14 0 0 1 ${cx + 15} ${cy + 10}" fill="none" stroke="${palette.accentSecondary}" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M ${cx + 21} ${cy - 17} A 22 22 0 0 1 ${cx + 21} ${cy + 17}" fill="none" stroke="${palette.accent}" stroke-width="2.4" stroke-linecap="round"/>
        ${eqBars}
      </g>
    `;
  } else if (scene.layout === 'free_unlock') {
    // Split Dark Glass Card: left glowing open-padlock + bold FREE, right slide-in check rows
    const winW = cardMaxW;
    const winH = Math.min(bodyH, 270);
    const winX = cardX;
    const winY = bodyY + (bodyH - winH) / 2;
    const splitVert = isVertical;
    const freeWord = (scene.metricValue || 'FREE').slice(0, 12);
    const leftCx = splitVert ? winX + winW / 2 : winX + winW * 0.26;
    const leftCy = splitVert ? winY + 84 : winY + winH / 2 + 6;
    const items = (scene.bullets && scene.bullets.length > 0 ? scene.bullets : [scene.subtext || 'সব টুল ফ্রি ব্যবহার করুন', scene.kicker || 'সম্পূর্ণ আনলক']).slice(0, 3);

    const rowsSvg = items
      .map((txt, idx) => {
        const rp = easeOutCubic((localFrame - (3 + idx * 4)) / (fps * 0.3));
        const rx = splitVert ? winX + 28 : winX + winW * 0.48;
        const rw = splitVert ? winW - 56 : winW * 0.46;
        const ry = (splitVert ? winY + 148 : winY + 52) + idx * 58 + (1 - rp) * 14;
        return `
          <g opacity="${rp.toFixed(3)}">
            <rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${rw.toFixed(1)}" height="46" rx="12" fill="rgba(255,255,255,0.05)" stroke="${palette.border}" stroke-width="1.2"/>
            <rect x="${(rx + 12).toFixed(1)}" y="${(ry + 11).toFixed(1)}" width="24" height="24" rx="7" fill="${palette.successSoft}"/>
            <text x="${(rx + 24).toFixed(1)}" y="${(ry + 28).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="14" fill="${palette.success}">✓</text>
            <text x="${(rx + 48).toFixed(1)}" y="${(ry + 29).toFixed(1)}" font-family="${FONT_FAMILY}" font-weight="600" font-size="17" fill="${palette.textPrimary}">${escapeXml(txt.slice(0, 34))}</text>
          </g>
        `;
      })
      .join('\n');

    bodySvg = `
      <g opacity="${enter.toFixed(3)}">
        ${renderGlassPanel({ x: winX, y: winY, w: winW, h: winH, r: 22, palette, accentGlow: true })}
        <!-- Unlocked padlock vector -->
        <rect x="${(leftCx - 72).toFixed(1)}" y="${(leftCy - 58).toFixed(1)}" width="44" height="32" rx="7" fill="none" stroke="${palette.accentSecondary}" stroke-width="2.6"/>
        <path d="M ${(leftCx - 60).toFixed(1)} ${(leftCy - 58).toFixed(1)} V ${(leftCy - 70).toFixed(1)} A 12 12 0 0 1 ${(leftCx - 36).toFixed(1)} ${(leftCy - 72).toFixed(1)}" fill="none" stroke="${palette.accentSecondary}" stroke-width="2.6" stroke-linecap="round"/>
        <text x="${leftCx.toFixed(1)}" y="${(leftCy + 20).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="60" fill="${palette.accentSecondary}">${escapeXml(freeWord)}</text>
        <rect x="${(leftCx - 74).toFixed(1)}" y="${(leftCy + 34).toFixed(1)}" width="148" height="4" rx="2" fill="${palette.accentSecondary}"/>
        ${rowsSvg}
      </g>
    `;
  } else if (scene.layout === 'receipt_ticket') {
    // Crisp white serrated receipt ticket sliding up with big cost figure (৳০ / $0) + green FREE stamp!
    const rw = Math.min(contentW, 380);
    const rh = Math.min(bodyH, 270);
    const rx = (width - rw) / 2;
    const ry = bodyY + (bodyH - rh) / 2 + (1 - enter) * 28;
    const tooth = 16;
    let ptsTop = `${rx},${ry + 10}`;
    for (let x = rx; x < rx + rw; x += tooth) {
      ptsTop += ` ${x + tooth / 2},${ry} ${Math.min(rx + rw, x + tooth)},${ry + 10}`;
    }
    let ptsBot = `${rx + rw},${ry + rh - 10}`;
    for (let x = rx + rw; x > rx; x -= tooth) {
      ptsBot += ` ${Math.max(rx, x - tooth / 2)},${ry + rh} ${Math.max(rx, x - tooth)},${ry + rh - 10}`;
    }
    const receiptPath = `M ${ptsTop} L ${rx + rw},${ry + rh - 10} ${ptsBot} Z`;
    const priceText = (scene.metricValue || '৳০').slice(0, 14);
    const labelText = (scene.metricLabel || scene.subtext || 'মোট খরচ').slice(0, 26);
    const stampText = (scene.badgeText || 'FREE').slice(0, 14);
    const stampP = easeOutCubic((localFrame - fps * 0.25) / (fps * 0.28));

    bodySvg = `
      <g opacity="${enter.toFixed(3)}">
        <path d="${receiptPath}" fill="#F8FAFC"/>
        <circle cx="${(rx + 28).toFixed(1)}" cy="${(ry + 44).toFixed(1)}" r="10" fill="#E2E8F0"/>
        <text x="${(rx + 48).toFixed(1)}" y="${(ry + 50).toFixed(1)}" font-family="${FONT_FAMILY}" font-weight="700" font-size="16" fill="#475569">${escapeXml(labelText)}</text>
        <line x1="${(rx + 24).toFixed(1)}" y1="${(ry + 72).toFixed(1)}" x2="${(rx + rw - 24).toFixed(1)}" y2="${(ry + 72).toFixed(1)}" stroke="#CBD5E1" stroke-width="1.8" stroke-dasharray="6 5"/>
        <text x="${(rx + 30).toFixed(1)}" y="${(ry + 158).toFixed(1)}" font-family="${FONT_FAMILY}" font-weight="800" font-size="72" fill="#0F172A">${escapeXml(priceText)}</text>
        <text x="${(rx + 30).toFixed(1)}" y="${(ry + 210).toFixed(1)}" font-family="${FONT_FAMILY}" font-weight="700" font-size="18" fill="#16A34A">✓ ${escapeXml((scene.bullets?.[0] || 'সম্পূর্ণ ফ্রি').slice(0, 28))}</text>
        <g transform="translate(${(rx + rw - 82).toFixed(1)}, ${(ry + 144).toFixed(1)}) rotate(-12) scale(${(0.7 + 0.3 * clamp01(stampP)).toFixed(3)})" opacity="${clamp01(stampP).toFixed(3)}">
          <rect x="-54" y="-22" width="108" height="44" rx="10" fill="#ECFDF5" stroke="#16A34A" stroke-width="2.5"/>
          <text x="0" y="7" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="20" fill="#16A34A">${escapeXml(stampText)}</text>
        </g>
      </g>
    `;
  } else if (scene.layout === 'comment_box') {
    // Dark frosted social comment composer with character-by-character typing cursor + glowing send button
    const winW = cardMaxW;
    const winH = Math.min(bodyH, 230);
    const winX = cardX;
    const winY = bodyY + (bodyH - winH) / 2;
    const keyword = scene.metricValue || scene.badgeText || 'টুলস';
    const typeProg = clamp01((localFrame - fps * 0.12) / (durationFrames * 0.48));
    const typedLen = Math.max(1, Math.round(keyword.length * typeProg));
    const shownWord = keyword.slice(0, typedLen);
    const showCursor = Math.floor(localFrame / 4) % 2 === 0;
    const sentReady = typeProg >= 0.92;

    bodySvg = `
      <g opacity="${enter.toFixed(3)}">
        ${renderGlassPanel({ x: winX, y: winY, w: winW, h: winH, r: 22, palette, accentGlow: true })}
        <text x="${winX + 36}" y="${winY + 48}" font-family="${FONT_FAMILY}" font-weight="700" font-size="20" fill="${palette.textPrimary}">💬 ${escapeXml((scene.metricLabel || 'কমেন্ট').slice(0, 24))}</text>
        <line x1="${winX + 26}" y1="${winY + 68}" x2="${winX + winW - 26}" y2="${winY + 68}" stroke="${palette.border}" stroke-width="1"/>
        <circle cx="${winX + 58}" cy="${winY + 138}" r="26" fill="${palette.accentSoft}" stroke="${palette.accent}" stroke-width="1.5"/>
        <text x="${winX + 58}" y="${winY + 145}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="18" fill="${palette.accent}">👤</text>
        <rect x="${winX + 100}" y="${winY + 106}" width="${winW - 208}" height="64" rx="18" fill="#070C17" stroke="${palette.border}" stroke-width="1.5"/>
        <text x="${winX + 124}" y="${winY + 146}" font-family="${FONT_FAMILY}" font-weight="700" font-size="24" fill="${palette.textPrimary}">${escapeXml(shownWord + (showCursor ? '|' : ''))}</text>
        <circle cx="${winX + winW - 62}" cy="${winY + 138}" r="28" fill="${sentReady ? '#22C55E' : palette.accentSecondary}"/>
        <polygon points="${winX + winW - 70},${winY + 128} ${winX + winW - 46},${winY + 138} ${winX + winW - 70},${winY + 148} ${winX + winW - 65},${winY + 138}" fill="#06281E"/>
      </g>
    `;
  } else if (scene.layout === 'chat_delivery') {
    // Dark frosted Messenger / Inbox card with sender badge + attachment card popping in + "Sent ✓"
    const winW = cardMaxW;
    const winH = Math.min(bodyH, 280);
    const winX = cardX;
    const winY = bodyY + (bodyH - winH) / 2;
    const bubbleP = easeOutCubic((localFrame - fps * 0.16) / (fps * 0.35));
    const deliveredP = easeOutCubic((localFrame - durationFrames * 0.55) / (fps * 0.25));

    const headerTitle = (scene.metricValue || 'Messenger').slice(0, 22);
    const senderName = (scene.metricLabel || 'আমাদের টিম').slice(0, 24);
    const attachTitle = (scene.bullets?.[0] || scene.headline).slice(0, 34);
    const sentStatus = (scene.badgeText || 'পাঠানো হয়েছে ✓').slice(0, 22);

    bodySvg = `
      <g opacity="${enter.toFixed(3)}">
        ${renderGlassPanel({ x: winX, y: winY, w: winW, h: winH, r: 22, palette, accentGlow: true })}
        <circle cx="${winX + 46}" cy="${winY + 42}" r="18" fill="${palette.accent}"/>
        <text x="${winX + 46}" y="${winY + 48}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="16" fill="#061220">⚡</text>
        <text x="${winX + 76}" y="${winY + 40}" font-family="${FONT_FAMILY}" font-weight="800" font-size="20" fill="${palette.textPrimary}">${escapeXml(headerTitle)}</text>
        <text x="${winX + 76}" y="${winY + 58}" font-family="${FONT_FAMILY}" font-weight="600" font-size="12" fill="${palette.accentSecondary}">● ${escapeXml((scene.subtext || 'নতুন মেসেজ').slice(0, 26))}</text>
        <line x1="${winX + 24}" y1="${winY + 74}" x2="${winX + winW - 24}" y2="${winY + 74}" stroke="${palette.border}" stroke-width="1"/>

        <text x="${winX + 34}" y="${winY + 104}" font-family="${FONT_FAMILY}" font-weight="700" font-size="15" fill="${palette.accentSecondary}">● ${escapeXml(senderName)}</text>

        <g transform="translate(0, ${((1 - bubbleP) * 18).toFixed(1)})" opacity="${bubbleP.toFixed(3)}">
          <rect x="${winX + 34}" y="${winY + 122}" width="${winW - 68}" height="88" rx="16" fill="rgba(56, 189, 248, 0.08)" stroke="${palette.accent}" stroke-opacity="0.35" stroke-width="1.3"/>
          <rect x="${winX + 52}" y="${winY + 140}" width="52" height="52" rx="12" fill="${palette.surfaceSolid}" stroke="${palette.border}" stroke-width="1.2"/>
          <text x="${winX + 78}" y="${winY + 174}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="22" fill="${palette.accentSecondary}">📄</text>
          <text x="${winX + 122}" y="${winY + 164}" font-family="${FONT_FAMILY}" font-weight="800" font-size="22" fill="${palette.textPrimary}">${escapeXml(attachTitle)}</text>
          <text x="${winX + 122}" y="${winY + 190}" font-family="${FONT_FAMILY}" font-weight="600" font-size="14" fill="${palette.textMuted}">${escapeXml((scene.kicker || 'এক্সক্লুসিভ লিস্ট').slice(0, 32))}</text>
          <circle cx="${winX + winW - 68}" cy="${winY + 166}" r="22" fill="${deliveredP > 0.3 ? '#22C55E' : palette.accent}" opacity="0.22"/>
          <text x="${winX + winW - 68}" y="${winY + 173}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="18" fill="${deliveredP > 0.3 ? '#22C55E' : palette.accent}">➤</text>
        </g>

        <text x="${winX + winW - 38}" y="${winY + 244}" text-anchor="end" font-family="${FONT_FAMILY}" font-weight="700" font-size="16" fill="${palette.success}" opacity="${deliveredP.toFixed(3)}">${escapeXml(sentStatus)}</text>
      </g>
    `;
  } else if (scene.layout === 'outro_heart' || scene.layout === 'closing_cta') {
    const cx = width / 2;
    const cy = bodyY + bodyH * 0.45;
    const pulse = 1 + Math.sin(localFrame * 0.25) * 0.04;
    const scale = easeOutBack(localFrame / (fps * 0.32)) * pulse;
    const boxSize = 138;
    const half = boxSize / 2;
    const heartPath = `M 0 18 C -26 -2 -30 -24 -14 -24 C -5 -24 0 -14 0 -14 C 0 -14 5 -24 14 -24 C 30 -24 26 -2 0 18 Z`;

    bodySvg = `
      <g opacity="${enter.toFixed(3)}">
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(105 * scale).toFixed(1)}" fill="none" stroke="${palette.accentSecondary}" stroke-opacity="0.28" stroke-width="2"/>
        <g transform="translate(${cx.toFixed(1)}, ${cy.toFixed(1)}) scale(${scale.toFixed(3)})">
          <rect x="${-half}" y="${-half}" width="${boxSize}" height="${boxSize}" rx="32" fill="#0B221D" stroke="${palette.accentSecondary}" stroke-width="2.2"/>
          <path d="${heartPath}" fill="none" stroke="${palette.accentSecondary}" stroke-width="4" stroke-linejoin="round" transform="scale(1.18)"/>
        </g>
        ${
          scene.badgeText
            ? renderBadgeSvg(scene.badgeText, cx + 115, cy - 58, stageProg, palette)
            : ''
        }
      </g>
    `;
  } else if (scene.layout === 'chart_bar') {
    const pts: ChartDataPoint[] =
      scene.chartData && scene.chartData.length > 0
        ? scene.chartData.slice(0, 6)
        : [
            { label: 'Q1', value: 42 },
            { label: 'Q2', value: 65 },
            { label: 'Q3', value: 84 },
            { label: 'Q4', value: 96 },
          ];
    const maxVal = Math.max(10, ...pts.map((p) => Number(p.value) || 0));
    const barZoneX = cardX + 44;
    const barZoneW = cardMaxW - 88;
    const barBaseY = bodyY + bodyH - 54;
    const barMaxH = Math.max(90, bodyH - 114);
    const slotW = barZoneW / pts.length;
    const barW = Math.min(82, slotW * 0.56);

    const bars = pts
      .map((pt, idx) => {
        const delay = easeOutCubic((stageProg - idx * 0.08) / 0.7);
        const h = Math.max(8, (Number(pt.value) / maxVal) * barMaxH * delay);
        const bx = barZoneX + idx * slotW + (slotW - barW) / 2;
        const by = barBaseY - h;
        const fill = idx === pts.length - 1 ? palette.accentSecondary : palette.accent;
        const valText = `${Math.round(Number(pt.value) * delay)}${pt.unit || ''}`;
        return `
          <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="10" fill="${fill}" opacity="0.92"/>
          <text x="${(bx + barW / 2).toFixed(1)}" y="${(by - 10).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="18" fill="${palette.textPrimary}">${escapeXml(valText)}</text>
          <text x="${(bx + barW / 2).toFixed(1)}" y="${(barBaseY + 26).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="600" font-size="15" fill="${palette.textMuted}">${escapeXml(pt.label)}</text>
        `;
      })
      .join('\n');

    bodySvg = `
      ${renderGlassPanel({ x: cardX, y: bodyY, w: cardMaxW, h: bodyH, r: 22, palette })}
      <line x1="${barZoneX}" y1="${barBaseY}" x2="${barZoneX + barZoneW}" y2="${barBaseY}" stroke="${palette.border}" stroke-width="2"/>
      ${bars}
    `;
  } else if (scene.layout === 'chart_trend') {
    const pts: ChartDataPoint[] =
      scene.chartData && scene.chartData.length > 0
        ? scene.chartData.slice(0, 6)
        : [
            { label: 'W1', value: 28 },
            { label: 'W2', value: 49 },
            { label: 'W3', value: 74 },
            { label: 'W4', value: 94 },
          ];
    const maxVal = Math.max(10, ...pts.map((p) => Number(p.value) || 0));
    const chartW = isVertical ? cardMaxW : cardMaxW * 0.64;
    const donutW = isVertical ? cardMaxW : cardMaxW - chartW - 18;
    const chartH = isVertical ? bodyH * 0.56 : bodyH;
    const cx = cardX;
    const cy = bodyY;

    const padInner = 42;
    const plotW = chartW - padInner * 2;
    const plotH = chartH - padInner * 2;
    const coords = pts.map((p, idx) => {
      const px = cx + padInner + (pts.length > 1 ? (idx / (pts.length - 1)) * plotW : plotW / 2);
      const py = cy + padInner + plotH - (Number(p.value) / maxVal) * plotH * stageProg;
      return { x: px, y: py, label: p.label, val: p.value, unit: p.unit || '' };
    });

    const linePts = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const areaPts = `${coords[0].x.toFixed(1)},${(cy + padInner + plotH).toFixed(1)} ${linePts} ${coords[
      coords.length - 1
    ].x.toFixed(1)},${(cy + padInner + plotH).toFixed(1)}`;

    const dotsSvg = coords
      .map(
        (c) => `
          <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="6.5" fill="${palette.surfaceSolid}" stroke="${palette.accent}" stroke-width="3.2"/>
          <text x="${c.x.toFixed(1)}" y="${(c.y - 12).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="700" font-size="14" fill="${palette.textPrimary}">${escapeXml(`${c.val}${c.unit}`)}</text>
          <text x="${c.x.toFixed(1)}" y="${(cy + chartH - 14).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="600" font-size="14" fill="${palette.textMuted}">${escapeXml(c.label)}</text>
        `
      )
      .join('\n');

    const donutX = isVertical ? cardX : cardX + chartW + 18;
    const donutY = isVertical ? bodyY + chartH + 14 : bodyY;
    const donutH = isVertical ? bodyH - chartH - 14 : bodyH;
    const ringCx = donutX + donutW / 2;
    const ringCy = donutY + donutH / 2 - 8;
    const radius = Math.min(donutW, donutH) * 0.28;
    const circ = 2 * Math.PI * radius;
    const pct = Math.min(0.95, Math.max(0.4, (pts[pts.length - 1]?.value || 84) / 100));
    const dashOffset = circ * (1 - pct * stageProg);

    bodySvg = `
      ${renderGlassPanel({ x: cx, y: cy, w: chartW, h: chartH, r: 22, palette })}
      <polygon points="${areaPts}" fill="${palette.accentSoft}" opacity="0.65"/>
      <polyline points="${linePts}" fill="none" stroke="${palette.accent}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      ${dotsSvg}

      ${renderGlassPanel({ x: donutX, y: donutY, w: donutW, h: donutH, r: 22, palette })}
      <circle cx="${ringCx.toFixed(1)}" cy="${ringCy.toFixed(1)}" r="${radius.toFixed(1)}" fill="none" stroke="${palette.border}" stroke-width="13"/>
      <circle cx="${ringCx.toFixed(1)}" cy="${ringCy.toFixed(1)}" r="${radius.toFixed(1)}" fill="none" stroke="${palette.accentSecondary}" stroke-width="13" stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}" transform="rotate(-90 ${ringCx.toFixed(1)} ${ringCy.toFixed(1)})"/>
      <text x="${ringCx.toFixed(1)}" y="${(ringCy + 10).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="28" fill="${palette.textPrimary}">${escapeXml(scene.metricValue || `${Math.round(pct * 100 * stageProg)}%`)}</text>
      <text x="${ringCx.toFixed(1)}" y="${(ringCy + radius + 30).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="600" font-size="15" fill="${palette.textMuted}">${escapeXml((scene.metricLabel || 'Growth').slice(0, 18))}</text>
    `;
  } else if (scene.layout === 'flow_diagram') {
    const steps: FlowStepNode[] =
      scene.steps && scene.steps.length > 0
        ? scene.steps
        : [
            { title: 'স্ক্রিপ্ট তৈরি', subtitle: 'AI রিসার্চ', status: 'done' },
            { title: 'ভয়েস ও ভিডিও', subtitle: 'অটো-রেন্ডার', status: 'active' },
            { title: 'পাবলিশ', subtitle: 'YouTube আপলোড', status: 'next' },
          ];
    const count = steps.length;
    const gap = 18;
    const boxW = isVertical ? cardMaxW : (cardMaxW - gap * (count - 1)) / count;
    const boxH = isVertical ? Math.min(100, (bodyH - gap * (count - 1)) / count) : Math.min(220, bodyH * 0.78);
    const startY = isVertical ? bodyY : bodyY + (bodyH - boxH) / 2;

    bodySvg = steps
      .map((st, idx) => {
        const p = easeOutCubic((localFrame - idx * 2) / (fps * 0.25));
        const bx = isVertical ? cardX : cardX + idx * (boxW + gap);
        const by = isVertical ? startY + idx * (boxH + gap) : startY + (1 - p) * 16;
        const active = st.status === 'active';
        const dotCol = st.status === 'done' ? palette.success : palette.accent;
        const arrow =
          !isVertical && idx < count - 1
            ? `<line x1="${(bx + boxW + 3).toFixed(1)}" y1="${(startY + boxH / 2).toFixed(1)}" x2="${(bx + boxW + gap - 3).toFixed(1)}" y2="${(startY + boxH / 2).toFixed(1)}" stroke="${palette.accent}" stroke-width="2.5" stroke-dasharray="5 4"/>`
            : '';

        return `
          <g opacity="${p.toFixed(3)}">
            ${renderGlassPanel({ x: bx, y: by, w: boxW, h: boxH, r: 18, palette, accentGlow: active })}
            <circle cx="${(bx + 34).toFixed(1)}" cy="${(by + (isVertical ? boxH / 2 : 36)).toFixed(1)}" r="16" fill="${dotCol}" fill-opacity="0.18"/>
            <text x="${(bx + 34).toFixed(1)}" y="${(by + (isVertical ? boxH / 2 + 6 : 42)).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="14" fill="${dotCol}">0${idx + 1}</text>
            <text x="${(bx + (isVertical ? 66 : 20)).toFixed(1)}" y="${(by + (isVertical ? boxH / 2 - 4 : 84)).toFixed(1)}" font-family="${FONT_FAMILY}" font-weight="700" font-size="19" fill="${palette.textPrimary}">${escapeXml(st.title.slice(0, 22))}</text>
            <text x="${(bx + (isVertical ? 66 : 20)).toFixed(1)}" y="${(by + (isVertical ? boxH / 2 + 20 : 114)).toFixed(1)}" font-family="${FONT_FAMILY}" font-weight="500" font-size="14" fill="${palette.textMuted}">${escapeXml((st.subtitle || '').slice(0, 26))}</text>
          </g>
          ${arrow}
        `;
      })
      .join('\n');
  } else {
    // feature_cards / step_timeline / metric_highlight fallback with dark glass check cards
    const items =
      scene.bullets && scene.bullets.length > 0
        ? scene.bullets.slice(0, 4)
        : [scene.subtext || scene.headline, scene.kicker || 'অটো-সিঙ্কড'].filter(Boolean);
    const cols = isVertical ? 1 : items.length > 2 ? 2 : items.length;
    const rowsCount = Math.ceil(items.length / cols);
    const gap = 16;
    const cw = (cardMaxW - gap * (cols - 1)) / cols;
    const ch = Math.min(125, (bodyH - gap * (rowsCount - 1)) / Math.max(1, rowsCount));

    bodySvg = items
      .map((txt, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const p = easeOutCubic((localFrame - idx * 2) / (fps * 0.25));
        const cx = cardX + col * (cw + gap);
        const cy = bodyY + row * (ch + gap) + (1 - p) * 14;
        return `
          <g opacity="${p.toFixed(3)}">
            ${renderGlassPanel({ x: cx, y: cy, w: cw, h: ch, r: 18, palette, accentGlow: idx === 0 })}
            <rect x="${(cx + 18).toFixed(1)}" y="${(cy + ch / 2 - 14).toFixed(1)}" width="28" height="28" rx="8" fill="${palette.accentSoft}"/>
            <text x="${(cx + 32).toFixed(1)}" y="${(cy + ch / 2 + 5).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="800" font-size="14" fill="${palette.accent}">✓</text>
            <text x="${(cx + 60).toFixed(1)}" y="${(cy + ch / 2 + 6).toFixed(1)}" font-family="${FONT_FAMILY}" font-weight="700" font-size="19" fill="${palette.textPrimary}">${escapeXml(txt.slice(0, 34))}</text>
          </g>
        `;
      })
      .join('\n');
  }

  // Bottom dark glass subtitle capsule
  let captionSvg = '';
  const capText = scene.caption || scene.subtext;
  if (capText) {
    const capFont = isVertical ? 21 : 19;
    const capLines = wrapTextToLines(capText, contentW - 140, capFont, 2);
    const capH = capLines.length > 1 ? 68 : 48;
    const capW = Math.min(
      contentW - (isVertical ? 80 : 120),
      Math.max(300, Math.max(...capLines.map((l) => estimateWidth(l, capFont))) + 64)
    );
    const capX = (width - capW) / 2;
    const capY = height - capH - 22;
    const textEls = capLines
      .map(
        (l, idx) =>
          `<text x="${(width / 2).toFixed(1)}" y="${(
            capY +
            (capLines.length > 1 ? 26 + idx * 25 : 31)
          ).toFixed(1)}" text-anchor="middle" font-family="${FONT_FAMILY}" font-weight="600" font-size="${capFont}" fill="${palette.capsuleText}">${escapeXml(l)}</text>`
      )
      .join('\n');

    captionSvg = `
      <g opacity="${enter.toFixed(3)}">
        <rect x="${capX.toFixed(1)}" y="${capY}" width="${capW.toFixed(1)}" height="${capH}" rx="14" fill="${palette.capsuleBg}" stroke="${palette.border}" stroke-width="1.2"/>
        ${textEls}
      </g>
    `;
  }

  // Bottom-right circular audio equalizer indicator (continuously animated across globalFrame!)
  const eqCx = width - (isVertical ? 44 : 56);
  const eqCy = height - (isVertical ? 46 : 46);
  const miniEq = Array.from({ length: 5 })
    .map((_, i) => {
      const h = 6 + Math.abs(Math.sin(globalFrame * 0.4 + i * 0.9)) * 14;
      const x = eqCx - 11 + i * 5;
      const y = eqCy - h / 2;
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="2.8" height="${h.toFixed(1)}" rx="1.4" fill="${palette.accent}"/>`;
    })
    .join('');

  const eqBadgeSvg = `
    <g opacity="0.9">
      <circle cx="${eqCx}" cy="${eqCy}" r="22" fill="${palette.surfaceSolid}" stroke="${palette.accent}" stroke-opacity="0.45" stroke-width="1.4"/>
      ${miniEq}
    </g>
  `;

  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${palette.bgStart}"/>
          <stop offset="100%" stop-color="${palette.bgEnd}"/>
        </linearGradient>
        <linearGradient id="glassCardGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${palette.surfaceSolid}" stop-opacity="0.92"/>
          <stop offset="100%" stop-color="${palette.bgStart}" stop-opacity="0.94"/>
        </linearGradient>
        <radialGradient id="orbA" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${palette.orbA}"/>
          <stop offset="100%" stop-color="transparent"/>
        </radialGradient>
        <radialGradient id="orbB" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${palette.orbB}"/>
          <stop offset="100%" stop-color="transparent"/>
        </radialGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#bgGrad)"/>
      <circle cx="${orb1X.toFixed(1)}" cy="${orb1Y.toFixed(1)}" r="${Math.round(width * 0.42)}" fill="url(#orbA)"/>
      <circle cx="${orb2X.toFixed(1)}" cy="${orb2Y.toFixed(1)}" r="${Math.round(width * 0.40)}" fill="url(#orbB)"/>
      ${topBarSvg}
      ${brandLockupSvg}
      ${eqBadgeSvg}
      <g opacity="${exit.toFixed(3)}">
        ${kickerSvg}
        ${headRes.svg}
        ${bodySvg}
        ${captionSvg}
      </g>
    </svg>
  `;
}

export async function renderStoryboardToMp4Buffer(
  input: {
    title: string;
    aspectRatio?: VideoAspectRatio;
    theme?: VideoThemePreset;
    customStyle?: VideoStyleSpec;
    scenes: VideoScene[];
  },
  audio?: {
    buffer: Buffer;
    mimeType: string;
    durationSec?: number;
  }
): Promise<{
  buffer: Buffer;
  filename: string;
  durationSec: number;
}> {
  const aspectRatio: VideoAspectRatio =
    input.aspectRatio === '9:16' || input.aspectRatio === '1:1' ? input.aspectRatio : '16:9';
  const theme: VideoThemePreset =
    input.customStyle?.baseTheme ||
    (input.theme === 'crisp_light' ||
    input.theme === 'sunset_amber' ||
    input.theme === 'midnight_cobalt'
      ? input.theme
      : 'emerald_slate');

  let scenes = input.scenes;
  if (audio?.durationSec && audio.durationSec > 2 && scenes.length > 0) {
    scenes = syncScenesToDuration(scenes, audio.durationSec);
  }

  const totalSec = scenes.reduce((acc, s) => acc + Math.max(1.0, s.durationSec), 0);
  const fps = totalSec > 90 ? 12 : 18;
  const dims = VIDEO_DIMENSIONS[aspectRatio];

  const storyboard: VideoStoryboard = {
    title: input.title || 'Konekt Studio',
    aspectRatio,
    fps,
    theme,
    ...(input.customStyle ? { customStyle: input.customStyle } : {}),
    scenes,
  };

  const jobId = await createVideoRenderJob(fps, storyboard.title);

  if (audio?.buffer && audio.buffer.length > 0) {
    await attachJobAudio(jobId, audio.buffer, audio.mimeType || 'audio/wav');
  }

  let globalFrameIndex = 0;
  const BATCH_SIZE = 10;

  for (let sIdx = 0; sIdx < scenes.length; sIdx++) {
    const scene = scenes[sIdx];
    const durationFrames = Math.max(12, Math.round(Math.max(1.0, scene.durationSec) * fps));

    for (let start = 0; start < durationFrames; start += BATCH_SIZE) {
      const count = Math.min(BATCH_SIZE, durationFrames - start);
      const batchGlobalStart = globalFrameIndex;
      const rendered = await Promise.all(
        Array.from({ length: count }, async (_, offset) => {
          const localFrame = start + offset;
          const svg = renderSceneSvg({
            storyboard,
            scene,
            sceneIndex: sIdx,
            localFrame,
            globalFrame: batchGlobalStart + offset,
            durationFrames,
            width: dims.width,
            height: dims.height,
          });
          const jpg = await sharp(Buffer.from(svg))
            .jpeg({ quality: 88 })
            .toBuffer();
          return jpg.toString('base64');
        })
      );

      await appendVideoFrames(jobId, globalFrameIndex, rendered);
      globalFrameIndex += count;
    }
  }

  const encoded = await encodeJobToMp4(jobId);
  return {
    buffer: encoded.buffer,
    filename: encoded.filename,
    durationSec: Math.round(totalSec * 10) / 10,
  };
}
