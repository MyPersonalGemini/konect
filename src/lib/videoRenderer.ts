import {
  VIDEO_DIMENSIONS,
  resolveStoryboardPalette,
  type ChartDataPoint,
  type FlowStepNode,
  type ThemePalette,
  type VideoScene,
  type VideoStoryboard,
} from './videoStoryboard.ts';

const FONT_STACK = '"Plus Jakarta Sans", "Noto Sans Bengali", system-ui, sans-serif';

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function easeOutCubic(t: number): number {
  const clamped = clamp01(t);
  return 1 - Math.pow(1 - clamped, 3);
}

function easeOutBack(t: number): number {
  const clamped = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(clamped - 1, 3) + c1 * Math.pow(clamped - 1, 2);
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  if (!text) return [];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.closePath();
}

function drawGlassCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  palette: ThemePalette,
  accentGlow = false
) {
  ctx.save();
  ctx.shadowColor = palette.isLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(0, 0, 0, 0.36)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 8;

  if (palette.isLight) {
    ctx.fillStyle = palette.surfaceSolid;
  } else {
    ctx.fillStyle = palette.surfaceSolid || 'rgba(15, 28, 48, 0.92)';
  }

  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = accentGlow ? palette.accent : palette.border;
  ctx.globalAlpha *= accentGlow ? 0.55 : 1;
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.stroke();

  if (!palette.isLight) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + r, y + 1.2);
    ctx.lineTo(x + w - r, y + 1.2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPointerCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  clicking: boolean,
  opacity: number
) {
  if (opacity <= 0.02) return;
  ctx.save();
  ctx.globalAlpha *= opacity;
  ctx.translate(x, y);
  const s = clicking ? 0.86 : 1;
  ctx.scale(s * 1.35, s * 1.35);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.40)';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(5, 3);
  ctx.lineTo(19, 12.5);
  ctx.lineTo(12.5, 14);
  ctx.lineTo(9.5, 20.5);
  ctx.closePath();
  ctx.fillStyle = '#0F172A';
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1.9;
  ctx.stroke();
  ctx.restore();
}

function drawStampBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  progress: number,
  rotateRad: number,
  palette: ThemePalette
) {
  if (!text || progress <= 0.02) return;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, progress);
  ctx.translate(cx, cy);
  ctx.rotate(rotateRad);
  const scale = 0.65 + 0.35 * easeOutBack(progress);
  ctx.scale(scale, scale);

  ctx.font = `800 18px ${FONT_STACK}`;
  const textW = ctx.measureText(text).width;
  const w = textW + 34;
  const h = 42;

  ctx.fillStyle = palette.isLight ? '#ECFDF5' : '#09241D';
  ctx.strokeStyle = palette.success;
  ctx.lineWidth = 2.5;
  drawRoundedRect(ctx, -w / 2, -h / 2, w, h, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = palette.success;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 1);
  ctx.restore();
}

function drawKineticHeadline(
  ctx: CanvasRenderingContext2D,
  headline: string,
  highlightWord: string | undefined,
  x: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  center: boolean,
  localFrame: number,
  fps: number,
  palette: ThemePalette
): number {
  const words = (headline || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return y;
  const cleanHighlight = (highlightWord || '').trim().toLowerCase();

  ctx.font = `800 ${fontSize}px ${FONT_STACK}`;
  const spaceW = fontSize * 0.28;
  const lineHeight = fontSize * 1.22;

  const wordTokens = words.map((w, idx) => {
    const cleanW = w.toLowerCase().replace(/[,.!?।]+$/g, '');
    return {
      word: w,
      idx,
      width: ctx.measureText(w).width,
      isHighlighted:
        cleanHighlight.length > 0 &&
        (cleanHighlight.includes(cleanW) || cleanW.includes(cleanHighlight)),
    };
  });

  const lines: Array<typeof wordTokens> = [];
  let currentLine: typeof wordTokens = [];
  let currentW = 0;

  for (const tok of wordTokens) {
    const nextW = currentLine.length === 0 ? tok.width : currentW + spaceW + tok.width;
    if (nextW > maxWidth && currentLine.length > 0) {
      lines.push(currentLine);
      currentLine = [tok];
      currentW = tok.width;
    } else {
      currentLine.push(tok);
      currentW = nextW;
    }
  }
  if (currentLine.length > 0) lines.push(currentLine);

  let cursorY = y;
  for (const line of lines.slice(0, 2)) {
    const totalLineW =
      line.reduce((acc, t) => acc + t.width, 0) + spaceW * Math.max(0, line.length - 1);
    let cursorX = center ? x + (maxWidth - totalLineW) / 2 : x;

    for (const tok of line) {
      const p = easeOutCubic((localFrame - tok.idx * 2) / (fps * 0.28));
      ctx.save();
      ctx.globalAlpha *= p;
      ctx.font = `800 ${fontSize}px ${FONT_STACK}`;
      ctx.fillStyle = tok.isHighlighted ? palette.highlightAccent : palette.textPrimary;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(tok.word, cursorX, cursorY + (1 - p) * 16);
      ctx.restore();
      cursorX += tok.width + spaceW;
    }
    cursorY += lineHeight;
  }

  return cursorY;
}

function drawSceneFrame(
  ctx: CanvasRenderingContext2D,
  storyboard: VideoStoryboard,
  scene: VideoScene,
  sceneIndex: number,
  localFrame: number,
  globalFrame: number,
  durationFrames: number,
  width: number,
  height: number
) {
  const fps = storyboard.fps || 30;
  const palette = resolveStoryboardPalette(storyboard);
  const isVertical = height > width;
  const pad = isVertical ? 40 : 72;
  const contentWidth = width - pad * 2;

  const enter = easeOutCubic(localFrame / (fps * 0.28));
  const exitFrames = Math.max(3, Math.round(fps * 0.16));
  const exitOpacity =
    localFrame > durationFrames - exitFrames
      ? Math.max(0.15, (durationFrames - localFrame) / exitFrames)
      : 1;
  const stageProg = easeOutCubic((localFrame - fps * 0.08) / (fps * 0.45));

  ctx.save();

  // Base gradient background
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, palette.bgStart);
  grad.addColorStop(1, palette.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Soft glowing ambient orbs
  const driftX = Math.sin(globalFrame * 0.03) * 28;
  const driftY = Math.cos(globalFrame * 0.025) * 22;

  const orb1X = width * 0.28 + driftX;
  const orb1Y = height * 0.2 + driftY;
  const g1 = ctx.createRadialGradient(orb1X, orb1Y, 20, orb1X, orb1Y, width * 0.42);
  g1.addColorStop(0, palette.orbA);
  g1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g1;
  ctx.beginPath();
  ctx.arc(orb1X, orb1Y, width * 0.42, 0, Math.PI * 2);
  ctx.fill();

  const orb2X = width * 0.72 - driftX * 0.8;
  const orb2Y = height * 0.76 - driftY * 0.8;
  const g2 = ctx.createRadialGradient(orb2X, orb2Y, 20, orb2X, orb2Y, width * 0.4);
  g2.addColorStop(0, palette.orbB);
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.beginPath();
  ctx.arc(orb2X, orb2Y, width * 0.4, 0, Math.PI * 2);
  ctx.fill();

  // Top 3px progress bar
  ctx.fillStyle = palette.border;
  ctx.fillRect(0, 0, width, 3);
  const progressRatio =
    (sceneIndex + localFrame / Math.max(1, durationFrames)) /
    Math.max(1, storyboard.scenes.length);
  ctx.fillStyle = palette.accent;
  ctx.fillRect(0, 0, width * progressRatio, 3);

  // Top-left subtle brand lockup
  const brandTitle = (storyboard.title || 'Konekt Studio').slice(0, 26);
  const brandX = isVertical ? 28 : 44;
  const brandY = isVertical ? 26 : 22;
  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = palette.surfaceSolid;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.2;
  drawRoundedRect(ctx, brandX, brandY, 32, 32, 9);
  ctx.fill();
  ctx.stroke();
  ctx.font = `800 16px ${FONT_STACK}`;
  ctx.fillStyle = palette.accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('K', brandX + 16, brandY + 17);

  ctx.font = `700 14px ${FONT_STACK}`;
  ctx.fillStyle = palette.textPrimary;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(brandTitle, brandX + 42, brandY + 2);
  ctx.font = `500 11px ${FONT_STACK}`;
  ctx.fillStyle = palette.textMuted;
  ctx.fillText(storyboard.customStyle?.brandSubtitle || 'Smart Motion Studio', brandX + 42, brandY + 18);
  ctx.restore();

  // Bottom-right circular animated audio equalizer indicator
  const eqCx = width - (isVertical ? 44 : 56);
  const eqCy = height - 46;
  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = palette.surfaceSolid;
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(eqCx, eqCy, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const h = 6 + Math.abs(Math.sin(globalFrame * 0.28 + i * 0.9)) * 15;
    ctx.fillStyle = palette.accent;
    drawRoundedRect(ctx, eqCx - 11 + i * 5, eqCy - h / 2, 2.8, h, 1.4);
    ctx.fill();
  }
  ctx.restore();

  ctx.globalAlpha = exitOpacity;

  // Centered Top Kicker Pill
  const kickerY = isVertical ? 88 : 60;
  let headStartY = isVertical ? 132 : 98;
  if (scene.kicker && scene.kicker.trim()) {
    ctx.font = `700 14px ${FONT_STACK}`;
    const kw = Math.min(contentWidth * 0.65, Math.max(120, ctx.measureText(scene.kicker).width + 38));
    const kx = (width - kw) / 2;
    ctx.save();
    ctx.globalAlpha = exitOpacity * enter;
    ctx.fillStyle = palette.accentSoft;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 1.2;
    drawRoundedRect(ctx, kx, kickerY, kw, 28, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = palette.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(scene.kicker.slice(0, 32), width / 2, kickerY + 15);
    ctx.restore();
    headStartY = kickerY + 42;
  }

  const headFontSize = isVertical ? 44 : 46;
  const headEnd = drawKineticHeadline(
    ctx,
    scene.headline,
    scene.highlightWord,
    pad,
    headStartY,
    contentWidth,
    headFontSize,
    true,
    localFrame,
    fps,
    palette
  );

  // Visual Stage Bounds
  const captionAreaH = scene.caption || scene.subtext ? (isVertical ? 116 : 96) : 44;
  const cardMaxW = isVertical ? contentWidth : Math.min(contentWidth, 780);
  const cardX = (width - cardMaxW) / 2;
  const bodyTop = Math.max(headEnd + 16, isVertical ? 268 : 204);
  const bodyBottom = height - captionAreaH - 18;
  const bodyH = Math.max(210, Math.min(isVertical ? 520 : 350, bodyBottom - bodyTop));
  const bodyY = bodyTop + Math.max(0, (bodyBottom - bodyTop - bodyH) / 2);

  if (scene.layout === 'title_hero' || scene.layout === 'ui_mockup') {
    if (storyboard.customStyle?.heroVariant === 'claude_device') {
      const orbitDeg = (localFrame / fps) * 0.84;
      const handDeg = (localFrame / fps) * Math.PI;
      const ringR = isVertical ? 82 : 94;
      const ringCx = isVertical ? width / 2 : cardX + ringR + 24;
      const ringCy = isVertical ? bodyY + ringR + 12 : bodyY + bodyH / 2;

      ctx.save();
      ctx.globalAlpha = exitOpacity * enter;

      // Dashed rotating orbit ring
      ctx.save();
      ctx.translate(ringCx, ringCy);
      ctx.rotate(orbitDeg);
      ctx.setLineDash([10, 8]);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha *= 0.55;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Stopwatch / badge circle
      ctx.fillStyle = palette.surfaceSolid;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(ringCx, ringCy, ringR - 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Rotating clock hand
      ctx.save();
      ctx.translate(ringCx, ringCy);
      ctx.rotate(handDeg);
      ctx.strokeStyle = palette.accentSecondary;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -(ringR - 36));
      ctx.stroke();
      ctx.restore();

      ctx.font = `800 30px ${FONT_STACK}`;
      ctx.fillStyle = palette.accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((scene.metricValue || '01:00').slice(0, 8), ringCx, ringCy - 6);
      ctx.font = `700 11px ${FONT_STACK}`;
      ctx.fillStyle = palette.textMuted;
      ctx.fillText((scene.metricLabel || 'MOTION').slice(0, 14), ringCx, ringCy + 20);

      // Floating device / bullet card
      const devX = isVertical ? cardX : ringCx + ringR + 34;
      const devW = isVertical ? cardMaxW : cardX + cardMaxW - devX;
      const devY = isVertical ? ringCy + ringR + 22 : bodyY + 12;
      const devH = isVertical ? 210 : bodyH - 24;
      drawGlassCard(ctx, devX, devY, devW, devH, 22, palette, true);

      ctx.font = `800 15px ${FONT_STACK}`;
      ctx.fillStyle = palette.textPrimary;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(brandTitle.slice(0, 22), devX + 24, devY + 26);

      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(devX + 18, devY + 46);
      ctx.lineTo(devX + devW - 18, devY + 46);
      ctx.stroke();

      const bullets =
        scene.bullets && scene.bullets.length > 0
          ? scene.bullets.slice(0, 3)
          : [scene.subtext || 'Animated Scenes', scene.badgeText || 'Kinetic Ready'].filter(Boolean);
      bullets.forEach((b, bi) => {
        const ry = devY + 62 + bi * 46;
        ctx.fillStyle = palette.accentSoft;
        drawRoundedRect(ctx, devX + 20, ry, devW - 40, 36, 10);
        ctx.fill();
        ctx.fillStyle = palette.accent;
        drawRoundedRect(ctx, devX + 30, ry + 8, 20, 20, 6);
        ctx.fill();
        ctx.font = `800 11px ${FONT_STACK}`;
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('✓', devX + 40, ry + 18);
        ctx.font = `700 15px ${FONT_STACK}`;
        ctx.fillStyle = palette.textPrimary;
        ctx.textAlign = 'left';
        ctx.fillText(b.slice(0, 34), devX + 60, ry + 18);
      });

      ctx.restore();
    } else {
      const winW = cardMaxW;
      const winH = Math.min(bodyH, isVertical ? 310 : 270);
      const winX = cardX;
      const winY = bodyY + (bodyH - winH) / 2;
      const clickFrame = durationFrames * 0.52;
      const clicked = localFrame >= clickFrame;
      const isClicking = localFrame >= clickFrame - 3 && localFrame <= clickFrame + 3;

      ctx.save();
      ctx.globalAlpha = exitOpacity * enter;
      drawGlassCard(ctx, winX, winY, winW, winH, 22, palette, clicked);

      // Window Chrome Line + Dots
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(winX, winY + 44);
      ctx.lineTo(winX + winW, winY + 44);
      ctx.stroke();

      [26, 46, 66].forEach((dx) => {
        ctx.fillStyle = '#64748B';
        ctx.beginPath();
        ctx.arc(winX + dx, winY + 22, 5.5, 0, Math.PI * 2);
        ctx.fill();
      });

      const btnW = isVertical ? 168 : 182;
      const btnH = 52;
      const btnX = winX + winW - btnW - 32;
      const btnY = isVertical ? winY + winH - btnH - 28 : winY + winH / 2 + 22 - btnH / 2;

      // K Brand Tile
      const infoY = isVertical ? winY + 74 : btnY - 6;
      ctx.fillStyle = palette.isLight ? '#0F172A' : '#09101D';
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.2;
      drawRoundedRect(ctx, winX + 32, infoY, 66, 66, 16);
      ctx.fill();
      ctx.stroke();
      ctx.font = `800 28px ${FONT_STACK}`;
      ctx.fillStyle = palette.accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('K', winX + 65, infoY + 34);

      ctx.font = `800 23px ${FONT_STACK}`;
      ctx.fillStyle = palette.textPrimary;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText((scene.metricValue || brandTitle).slice(0, 26), winX + 116, infoY + 8);

      ctx.font = `500 15px ${FONT_STACK}`;
      ctx.fillStyle = palette.textMuted;
      ctx.fillText((scene.metricLabel || scene.subtext || 'All about AI & Automation').slice(0, 38), winX + 116, infoY + 38);

      // Ripple ring on click
      if (clicked) {
        const rp = clamp01((localFrame - clickFrame) / (fps * 0.45));
        ctx.save();
        ctx.strokeStyle = '#22C55E';
        ctx.lineWidth = 2.5;
        ctx.globalAlpha = (1 - rp) * exitOpacity;
        ctx.beginPath();
        ctx.arc(btnX + btnW / 2, btnY + btnH / 2, 30 + rp * 52, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Follow Button
      const btnScale = isClicking ? 0.94 : 1;
      ctx.save();
      ctx.translate(btnX + btnW / 2, btnY + btnH / 2);
      ctx.scale(btnScale, btnScale);
      ctx.fillStyle = clicked ? '#22C55E' : '#34D399';
      drawRoundedRect(ctx, -btnW / 2, -btnH / 2, btnW, btnH, 14);
      ctx.fill();

      const btnText = clicked
        ? scene.badgeText?.includes('Follow')
          ? '✓ Following'
          : '✓ Activated'
        : scene.badgeText || '+ Follow';
      ctx.font = `800 19px ${FONT_STACK}`;
      ctx.fillStyle = '#06281E';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(btnText.slice(0, 18), 0, 1);
      ctx.restore();

      const curProg = easeOutCubic((localFrame - fps * 0.1) / Math.max(4, clickFrame - fps * 0.2));
      drawPointerCursor(
        ctx,
        winX + winW * 0.52 + (btnX + btnW * 0.52 - (winX + winW * 0.52)) * curProg,
        winY + winH + 18 + (btnY + btnH * 0.54 - (winY + winH + 18)) * curProg,
        isClicking,
        curProg
      );
      ctx.restore();
    }
  } else if (scene.layout === 'mystery_grid') {
    const count = Math.min(10, Math.max(4, scene.bullets?.length || Number(scene.metricValue) || 10));
    const cols = isVertical ? 2 : count > 6 ? 5 : count > 4 ? 4 : count;
    const rows = Math.ceil(count / cols);
    const gap = 14;
    const cardW = (cardMaxW - gap * (cols - 1)) / cols;
    const cardH = Math.min(104, (bodyH - 76 - gap * (rows - 1)) / rows);
    const tabsY = bodyY;
    const cardsTop = tabsY + 50;

    // 2 Pill Tabs
    const tabW = 190;
    const tabX1 = width / 2 - tabW - 9;
    const tabX2 = width / 2 + 9;
    [
      { x: tabX1, text: (scene.kicker || 'আমাদের টিম').slice(0, 18), color: palette.textPrimary, stroke: palette.accent },
      { x: tabX2, text: (scene.badgeText || 'আপনার জন্য').slice(0, 18), color: palette.accentSecondary, stroke: palette.accentSecondary },
    ].forEach((tab) => {
      ctx.fillStyle = palette.surfaceSolid;
      ctx.strokeStyle = tab.stroke;
      ctx.lineWidth = 1.3;
      drawRoundedRect(ctx, tab.x, tabsY, tabW, 36, 18);
      ctx.fill();
      ctx.stroke();
      ctx.font = `700 15px ${FONT_STACK}`;
      ctx.fillStyle = tab.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tab.text, tab.x + tabW / 2, tabsY + 19);
    });

    for (let i = 0; i < count; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const revealDelay = i * Math.max(1, Math.floor((durationFrames * 0.55) / count));
      const p = easeOutBack((localFrame - revealDelay) / Math.max(4, fps * 0.25));
      const tx = cardX + col * (cardW + gap);
      const ty = cardsTop + row * (cardH + gap) + (1 - clamp01(p)) * 18;
      const activeLit = localFrame >= revealDelay + 2;
      const lbl = scene.bullets?.[i] && scene.bullets[i].length <= 4 ? scene.bullets[i] : String(i + 1).padStart(2, '0');
      const colAccent = i % 2 === 0 ? palette.accent : palette.accentSecondary;

      ctx.save();
      ctx.globalAlpha = exitOpacity * clamp01(p);
      drawGlassCard(ctx, tx, ty, cardW, cardH, 16, palette, activeLit);
      ctx.fillStyle = colAccent;
      ctx.globalAlpha = exitOpacity * (activeLit ? 0.9 : 0.2);
      drawRoundedRect(ctx, tx + 14, ty + 1.5, cardW - 28, 3, 1.5);
      ctx.fill();
      ctx.globalAlpha = exitOpacity * clamp01(p);
      ctx.font = `800 30px ${FONT_STACK}`;
      ctx.fillStyle = colAccent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', tx + cardW / 2, ty + cardH * 0.44);
      ctx.font = `700 13px ${FONT_STACK}`;
      ctx.fillStyle = palette.textMuted;
      ctx.fillText(lbl, tx + cardW / 2, ty + cardH - 18);
      ctx.restore();
    }

    if (scene.subtext) {
      ctx.font = `600 16px ${FONT_STACK}`;
      ctx.fillStyle = palette.textMuted;
      ctx.textAlign = 'center';
      ctx.fillText(scene.subtext.slice(0, 42), width / 2, cardsTop + rows * (cardH + gap) + 12);
    }
  } else if (scene.layout === 'audio_pulse') {
    const cx = width / 2;
    const cy = bodyY + bodyH * 0.42;

    for (let rIdx = 0; rIdx < 3; rIdx++) {
      const phase = ((localFrame / fps) * 0.9 + rIdx * 0.33) % 1;
      const rad = 54 + phase * 120;
      ctx.save();
      ctx.globalAlpha = exitOpacity * (1 - phase) * 0.45;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = palette.surfaceSolid;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Speaker icon
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2.8;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy - 8);
    ctx.lineTo(cx - 4, cy - 8);
    ctx.lineTo(cx + 8, cy - 18);
    ctx.lineTo(cx + 8, cy + 18);
    ctx.lineTo(cx - 4, cy + 8);
    ctx.lineTo(cx - 14, cy + 8);
    ctx.closePath();
    ctx.stroke();

    ctx.strokeStyle = palette.accentSecondary;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx + 10, cy, 11, -0.7, 0.7);
    ctx.stroke();
    ctx.strokeStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(cx + 12, cy, 19, -0.75, 0.75);
    ctx.stroke();

    for (let bi = 0; bi < 13; bi++) {
      const dist = Math.abs(bi - 6) / 6;
      const bh = 10 + (1 - dist * 0.55) * (14 + Math.abs(Math.sin(localFrame * 0.42 + bi * 0.8)) * 28);
      const bx = cx - 98 + bi * 16;
      const by = cy + 78 - bh / 2;
      ctx.fillStyle = palette.accent;
      drawRoundedRect(ctx, bx, by, 7, bh, 3.5);
      ctx.fill();
    }
  } else if (scene.layout === 'free_unlock') {
    const winW = cardMaxW;
    const winH = Math.min(bodyH, 270);
    const winX = cardX;
    const winY = bodyY + (bodyH - winH) / 2;
    drawGlassCard(ctx, winX, winY, winW, winH, 22, palette, true);

    const leftCx = isVertical ? winX + winW / 2 : winX + winW * 0.26;
    const leftCy = isVertical ? winY + 84 : winY + winH / 2 + 6;
    // Padlock
    ctx.strokeStyle = palette.accentSecondary;
    ctx.lineWidth = 2.6;
    drawRoundedRect(ctx, leftCx - 72, leftCy - 58, 44, 32, 7);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(leftCx - 60, leftCy - 58);
    ctx.lineTo(leftCx - 60, leftCy - 70);
    ctx.arc(leftCx - 48, leftCy - 70, 12, Math.PI, 0);
    ctx.stroke();

    ctx.font = `800 58px ${FONT_STACK}`;
    ctx.fillStyle = palette.accentSecondary;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((scene.metricValue || 'FREE').slice(0, 12), leftCx, leftCy + 8);
    ctx.fillStyle = palette.accentSecondary;
    drawRoundedRect(ctx, leftCx - 72, leftCy + 34, 144, 4, 2);
    ctx.fill();

    const items = (scene.bullets && scene.bullets.length > 0 ? scene.bullets : [scene.subtext || 'সব টুল ফ্রি', scene.kicker || 'সম্পূর্ণ আনলক']).slice(0, 3);
    items.forEach((txt, idx) => {
      const rp = easeOutCubic((localFrame - (3 + idx * 4)) / (fps * 0.3));
      const rx = isVertical ? winX + 28 : winX + winW * 0.48;
      const rw = isVertical ? winW - 56 : winW * 0.46;
      const ry = (isVertical ? winY + 148 : winY + 52) + idx * 58 + (1 - rp) * 14;
      ctx.save();
      ctx.globalAlpha = exitOpacity * rp;
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.2;
      drawRoundedRect(ctx, rx, ry, rw, 46, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = palette.successSoft;
      drawRoundedRect(ctx, rx + 12, ry + 11, 24, 24, 7);
      ctx.fill();
      ctx.font = `800 14px ${FONT_STACK}`;
      ctx.fillStyle = palette.success;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✓', rx + 24, ry + 24);
      ctx.font = `600 17px ${FONT_STACK}`;
      ctx.fillStyle = palette.textPrimary;
      ctx.textAlign = 'left';
      ctx.fillText(txt.slice(0, 32), rx + 48, ry + 24);
      ctx.restore();
    });
  } else if (scene.layout === 'receipt_ticket') {
    const rw = Math.min(contentWidth, 380);
    const rh = Math.min(bodyH, 265);
    const rx = (width - rw) / 2;
    const ry = bodyY + (bodyH - rh) / 2 + (1 - enter) * 28;

    ctx.save();
    ctx.globalAlpha = exitOpacity * enter;
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.moveTo(rx, ry + 10);
    const tooth = 16;
    for (let x = rx; x < rx + rw; x += tooth) {
      ctx.lineTo(x + tooth / 2, ry);
      ctx.lineTo(Math.min(rx + rw, x + tooth), ry + 10);
    }
    ctx.lineTo(rx + rw, ry + rh - 10);
    for (let x = rx + rw; x > rx; x -= tooth) {
      ctx.lineTo(Math.max(rx, x - tooth / 2), ry + rh);
      ctx.lineTo(Math.max(rx, x - tooth), ry + rh - 10);
    }
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.arc(rx + 28, ry + 44, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `700 16px ${FONT_STACK}`;
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText((scene.metricLabel || scene.subtext || 'মোট খরচ').slice(0, 26), rx + 48, ry + 45);

    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(rx + 24, ry + 72);
    ctx.lineTo(rx + rw - 24, ry + 72);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = `800 68px ${FONT_STACK}`;
    ctx.fillStyle = '#0F172A';
    ctx.fillText((scene.metricValue || '৳০').slice(0, 14), rx + 30, ry + 140);

    ctx.font = `700 18px ${FONT_STACK}`;
    ctx.fillStyle = '#16A34A';
    ctx.fillText(`✓ ${(scene.bullets?.[0] || 'সম্পূর্ণ ফ্রি').slice(0, 28)}`, rx + 30, ry + 206);

    const stampP = easeOutCubic((localFrame - fps * 0.25) / (fps * 0.28));
    drawStampBadge(ctx, (scene.badgeText || 'FREE').slice(0, 14), rx + rw - 82, ry + 142, stampP, -0.2, palette);
    ctx.restore();
  } else if (scene.layout === 'comment_box') {
    const winW = cardMaxW;
    const winH = Math.min(bodyH, 230);
    const winX = cardX;
    const winY = bodyY + (bodyH - winH) / 2;
    drawGlassCard(ctx, winX, winY, winW, winH, 22, palette, true);

    ctx.font = `700 20px ${FONT_STACK}`;
    ctx.fillStyle = palette.textPrimary;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`💬 ${(scene.metricLabel || 'কমেন্ট').slice(0, 24)}`, winX + 36, winY + 42);

    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(winX + 26, winY + 68);
    ctx.lineTo(winX + winW - 26, winY + 68);
    ctx.stroke();

    ctx.fillStyle = palette.accentSoft;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(winX + 58, winY + 138, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#070C17';
    ctx.strokeStyle = palette.border;
    drawRoundedRect(ctx, winX + 100, winY + 106, winW - 208, 64, 18);
    ctx.fill();
    ctx.stroke();

    const keyword = scene.metricValue || scene.badgeText || 'টুলস';
    const typeProg = clamp01((localFrame - fps * 0.12) / (durationFrames * 0.48));
    const shownWord = keyword.slice(0, Math.max(1, Math.round(keyword.length * typeProg)));
    const showCursor = Math.floor(localFrame / 5) % 2 === 0;

    ctx.font = `700 24px ${FONT_STACK}`;
    ctx.fillStyle = palette.textPrimary;
    ctx.fillText(shownWord + (showCursor ? '|' : ''), winX + 124, winY + 139);

    ctx.fillStyle = typeProg >= 0.92 ? '#22C55E' : palette.accentSecondary;
    ctx.beginPath();
    ctx.arc(winX + winW - 62, winY + 138, 28, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#06281E';
    ctx.font = `800 20px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText('➤', winX + winW - 61, winY + 139);
  } else if (scene.layout === 'chat_delivery') {
    const winW = cardMaxW;
    const winH = Math.min(bodyH, 280);
    const winX = cardX;
    const winY = bodyY + (bodyH - winH) / 2;
    const bubbleP = easeOutCubic((localFrame - fps * 0.16) / (fps * 0.35));
    const deliveredP = easeOutCubic((localFrame - durationFrames * 0.55) / (fps * 0.25));

    drawGlassCard(ctx, winX, winY, winW, winH, 22, palette, true);

    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(winX + 46, winY + 42, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `800 16px ${FONT_STACK}`;
    ctx.fillStyle = '#061220';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚡', winX + 46, winY + 43);

    ctx.font = `800 20px ${FONT_STACK}`;
    ctx.fillStyle = palette.textPrimary;
    ctx.textAlign = 'left';
    ctx.fillText((scene.metricValue || 'Messenger').slice(0, 22), winX + 76, winY + 34);
    ctx.font = `600 12px ${FONT_STACK}`;
    ctx.fillStyle = palette.accentSecondary;
    ctx.fillText(`● ${(scene.subtext || 'নতুন মেসেজ').slice(0, 26)}`, winX + 76, winY + 54);

    ctx.strokeStyle = palette.border;
    ctx.beginPath();
    ctx.moveTo(winX + 24, winY + 74);
    ctx.lineTo(winX + winW - 24, winY + 74);
    ctx.stroke();

    ctx.font = `700 15px ${FONT_STACK}`;
    ctx.fillStyle = palette.accentSecondary;
    ctx.fillText(`● ${(scene.metricLabel || 'আমাদের টিম').slice(0, 24)}`, winX + 34, winY + 100);

    ctx.save();
    ctx.globalAlpha = exitOpacity * bubbleP;
    const by = winY + 122 + (1 - bubbleP) * 18;
    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.3;
    drawRoundedRect(ctx, winX + 34, by, winW - 68, 88, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.surfaceSolid;
    drawRoundedRect(ctx, winX + 52, by + 18, 52, 52, 12);
    ctx.fill();
    ctx.font = `800 22px ${FONT_STACK}`;
    ctx.fillStyle = palette.accentSecondary;
    ctx.textAlign = 'center';
    ctx.fillText('📄', winX + 78, by + 45);

    ctx.font = `800 21px ${FONT_STACK}`;
    ctx.fillStyle = palette.textPrimary;
    ctx.textAlign = 'left';
    ctx.fillText((scene.bullets?.[0] || scene.headline).slice(0, 32), winX + 122, by + 34);
    ctx.font = `600 14px ${FONT_STACK}`;
    ctx.fillStyle = palette.textMuted;
    ctx.fillText((scene.kicker || 'এক্সক্লুসিভ লিস্ট').slice(0, 32), winX + 122, by + 62);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = exitOpacity * deliveredP;
    ctx.font = `700 16px ${FONT_STACK}`;
    ctx.fillStyle = palette.success;
    ctx.textAlign = 'right';
    ctx.fillText((scene.badgeText || 'পাঠানো হয়েছে ✓').slice(0, 22), winX + winW - 38, winY + 240);
    ctx.restore();
  } else if (scene.layout === 'outro_heart' || scene.layout === 'closing_cta') {
    const cx = width / 2;
    const cy = bodyY + bodyH * 0.45;
    const pulse = 1 + Math.sin(localFrame * 0.22) * 0.04;
    const scale = easeOutBack(localFrame / (fps * 0.32)) * pulse;
    const boxSize = 138;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    ctx.strokeStyle = palette.accentSecondary;
    ctx.globalAlpha = exitOpacity * 0.28;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 105, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = exitOpacity;
    ctx.fillStyle = palette.isLight ? '#ECFDF5' : '#0B221D';
    ctx.strokeStyle = palette.accentSecondary;
    ctx.lineWidth = 2.4;
    drawRoundedRect(ctx, -boxSize / 2, -boxSize / 2, boxSize, boxSize, 32);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = palette.accentSecondary;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 22);
    ctx.bezierCurveTo(-30, -2, -35, -28, -16, -28);
    ctx.bezierCurveTo(-6, -28, 0, -16, 0, -16);
    ctx.bezierCurveTo(0, -16, 6, -28, 16, -28);
    ctx.bezierCurveTo(35, -28, 30, -2, 0, 22);
    ctx.stroke();
    ctx.restore();

    if (scene.badgeText) {
      drawStampBadge(ctx, scene.badgeText, cx + 115, cy - 58, stageProg, -0.1, palette);
    }
  } else if (scene.layout === 'chart_bar') {
    drawGlassCard(ctx, cardX, bodyY, cardMaxW, bodyH, 22, palette);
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
    const barW = Math.min(80, slotW * 0.56);

    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(barZoneX, barBaseY);
    ctx.lineTo(barZoneX + barZoneW, barBaseY);
    ctx.stroke();

    pts.forEach((item, idx) => {
      const bp = easeOutCubic((stageProg - idx * 0.08) / 0.7);
      const barH = Math.max(8, (Number(item.value) / maxVal) * barMaxH * bp);
      const bx = barZoneX + idx * slotW + (slotW - barW) / 2;
      const by = barBaseY - barH;
      ctx.fillStyle = idx === pts.length - 1 ? palette.accentSecondary : palette.accent;
      drawRoundedRect(ctx, bx, by, barW, barH, 10);
      ctx.fill();

      ctx.font = `800 18px ${FONT_STACK}`;
      ctx.fillStyle = palette.textPrimary;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${Math.round(Number(item.value) * bp)}${item.unit || ''}`, bx + barW / 2, by - 8);

      ctx.font = `600 15px ${FONT_STACK}`;
      ctx.fillStyle = palette.textMuted;
      ctx.textBaseline = 'top';
      ctx.fillText(item.label, bx + barW / 2, barBaseY + 12);
    });
  } else if (scene.layout === 'chart_trend') {
    const pts: ChartDataPoint[] =
      scene.chartData && scene.chartData.length >= 2
        ? scene.chartData.slice(0, 6)
        : [
            { label: 'M1', value: 24, unit: '%' },
            { label: 'M2', value: 42, unit: '%' },
            { label: 'M3', value: 66, unit: '%' },
            { label: 'M4', value: 94, unit: '%' },
          ];
    const maxVal = Math.max(10, ...pts.map((p) => Number(p.value) || 0));
    const lineCardW = isVertical ? cardMaxW : cardMaxW * 0.64;
    const lineCardH = isVertical ? bodyH * 0.56 : bodyH;
    drawGlassCard(ctx, cardX, bodyY, lineCardW, lineCardH, 22, palette);

    const pLeft = cardX + 40;
    const pRight = cardX + lineCardW - 40;
    const pTop = bodyY + 42;
    const pBottom = bodyY + lineCardH - 44;
    const mapped = pts.map((d, idx) => ({
      x: pLeft + (idx / Math.max(1, pts.length - 1)) * (pRight - pLeft),
      y: pBottom - ((Number(d.value) || 0) / maxVal) * (pBottom - pTop) * stageProg,
      ...d,
    }));

    ctx.beginPath();
    mapped.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    mapped.forEach((p) => {
      ctx.fillStyle = palette.surfaceSolid;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = `700 14px ${FONT_STACK}`;
      ctx.fillStyle = palette.textPrimary;
      ctx.textAlign = 'center';
      ctx.fillText(`${p.value}${p.unit || ''}`, p.x, p.y - 14);
      ctx.fillStyle = palette.textMuted;
      ctx.fillText(p.label, p.x, pBottom + 18);
    });

    const donutX = isVertical ? cardX : cardX + lineCardW + 18;
    const donutY = isVertical ? bodyY + lineCardH + 14 : bodyY;
    const donutW = isVertical ? cardMaxW : cardMaxW - lineCardW - 18;
    const donutH = isVertical ? bodyH - lineCardH - 14 : bodyH;
    drawGlassCard(ctx, donutX, donutY, donutW, donutH, 22, palette);

    const rcx = donutX + donutW / 2;
    const rcy = donutY + donutH * 0.44;
    const rad = Math.min(donutW, donutH) * 0.28;
    const peak = Math.min(100, Math.max(10, Number(pts[pts.length - 1].value) || 88));

    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(rcx, rcy, rad, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = palette.accentSecondary;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(rcx, rcy, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (peak / 100) * stageProg);
    ctx.stroke();

    ctx.font = `800 28px ${FONT_STACK}`;
    ctx.fillStyle = palette.textPrimary;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(peak * stageProg)}${pts[pts.length - 1].unit || '%'}`, rcx, rcy);
    ctx.font = `600 15px ${FONT_STACK}`;
    ctx.fillStyle = palette.textMuted;
    ctx.fillText(scene.metricLabel || pts[pts.length - 1].label, rcx, rcy + rad + 28);
  } else if (scene.layout === 'flow_diagram') {
    const nodes: FlowStepNode[] =
      scene.steps && scene.steps.length > 0
        ? scene.steps.slice(0, 4)
        : [
            { title: 'স্ক্রিপ্ট তৈরি', subtitle: 'AI রিসার্চ', status: 'done' },
            { title: 'ভয়েস ও ভিডিও', subtitle: 'অটো-রেন্ডার', status: 'active' },
            { title: 'পাবলিশ', subtitle: 'YouTube আপলোড', status: 'next' },
          ];
    const gap = 16;
    const cols = isVertical ? 1 : nodes.length;
    const boxW = (cardMaxW - gap * (cols - 1)) / cols;
    const boxH = isVertical ? Math.min(96, (bodyH - gap * (nodes.length - 1)) / nodes.length) : Math.min(220, bodyH * 0.78);
    const startY = isVertical ? bodyY : bodyY + (bodyH - boxH) / 2;

    nodes.forEach((n, idx) => {
      const p = easeOutCubic((localFrame - idx * 3) / (fps * 0.3));
      const bx = isVertical ? cardX : cardX + idx * (boxW + gap);
      const by = isVertical ? startY + idx * (boxH + gap) : startY + (1 - p) * 16;
      ctx.save();
      ctx.globalAlpha = exitOpacity * p;
      drawGlassCard(ctx, bx, by, boxW, boxH, 18, palette, n.status === 'active');
      const dotCol = n.status === 'done' ? palette.success : palette.accent;
      ctx.fillStyle = palette.accentSoft;
      drawRoundedRect(ctx, bx + 18, by + (isVertical ? boxH / 2 - 16 : 20), 34, 34, 10);
      ctx.fill();
      ctx.font = `800 14px ${FONT_STACK}`;
      ctx.fillStyle = dotCol;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`0${idx + 1}`, bx + 35, by + (isVertical ? boxH / 2 : 38));

      ctx.font = `700 18px ${FONT_STACK}`;
      ctx.fillStyle = palette.textPrimary;
      ctx.textAlign = 'left';
      ctx.fillText(n.title.slice(0, 22), bx + (isVertical ? 66 : 18), by + (isVertical ? boxH / 2 - 8 : 78));
      if (n.subtitle) {
        ctx.font = `500 14px ${FONT_STACK}`;
        ctx.fillStyle = palette.textMuted;
        ctx.fillText(n.subtitle.slice(0, 26), bx + (isVertical ? 66 : 18), by + (isVertical ? boxH / 2 + 16 : 108));
      }
      ctx.restore();
    });
  } else {
    // feature_cards / step_timeline / metric_highlight
    const items =
      scene.bullets && scene.bullets.length > 0
        ? scene.bullets.slice(0, 4)
        : [scene.subtext || scene.headline, scene.kicker || 'অটো-সিঙ্কড'].filter(Boolean);
    const cols = isVertical ? 1 : items.length > 2 ? 2 : items.length;
    const rowsCount = Math.ceil(items.length / cols);
    const gap = 16;
    const cw = (cardMaxW - gap * (cols - 1)) / cols;
    const ch = Math.min(125, (bodyH - gap * (rowsCount - 1)) / Math.max(1, rowsCount));

    items.forEach((txt, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const p = easeOutCubic((localFrame - idx * 3) / (fps * 0.28));
      const cx = cardX + col * (cw + gap);
      const cy = bodyY + row * (ch + gap) + (1 - p) * 14;
      ctx.save();
      ctx.globalAlpha = exitOpacity * p;
      drawGlassCard(ctx, cx, cy, cw, ch, 18, palette, idx === 0);
      ctx.fillStyle = palette.accentSoft;
      drawRoundedRect(ctx, cx + 18, cy + ch / 2 - 14, 28, 28, 8);
      ctx.fill();
      ctx.font = `800 14px ${FONT_STACK}`;
      ctx.fillStyle = palette.accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✓', cx + 32, cy + ch / 2 + 1);
      ctx.font = `700 19px ${FONT_STACK}`;
      ctx.fillStyle = palette.textPrimary;
      ctx.textAlign = 'left';
      ctx.fillText(txt.slice(0, 34), cx + 60, cy + ch / 2 + 1);
      ctx.restore();
    });
  }

  // Bottom Dark Glass Subtitle Capsule
  const capText = scene.caption || scene.subtext;
  if (capText) {
    ctx.save();
    ctx.globalAlpha = exitOpacity * enter;
    ctx.font = `600 ${isVertical ? 19 : 18}px ${FONT_STACK}`;
    const maxCapW = contentWidth * (isVertical ? 0.84 : 0.76);
    const capLines = wrapLines(ctx, capText, maxCapW - 48).slice(0, 2);
    const longestLineW = Math.max(...capLines.map((l) => ctx.measureText(l).width), 140);
    const pillW = Math.min(maxCapW, longestLineW + 52);
    const pillH = capLines.length === 1 ? 46 : 70;
    const pillX = (width - pillW) / 2;
    const pillY = height - pillH - 22;

    ctx.fillStyle = palette.capsuleBg;
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.2;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.capsuleText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    capLines.forEach((ln, idx) => {
      const ly = capLines.length === 1 ? pillY + pillH / 2 + 1 : pillY + 23 + idx * 24;
      ctx.fillText(ln, width / 2, ly);
    });
    ctx.restore();
  }

  ctx.restore();
}

interface KeyframePlan {
  scene: VideoScene;
  sceneIdx: number;
  localFrame: number;
  globalFrame: number;
  totalSceneFrames: number;
  durationSec: number;
}

export async function exportStoryboardToMp4(
  storyboard: VideoStoryboard,
  onProgress: (percent: number, stage: 'rendering' | 'encoding') => void
): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }

  const fps = storyboard.fps || 30;
  const { width, height } = VIDEO_DIMENSIONS[storyboard.aspectRatio];

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas for video export.');
  }

  const rawSceneDurations = storyboard.scenes.map((s) =>
    Math.max(1.0, Number(s.durationSec) || 2.2)
  );
  const rawSum = rawSceneDurations.reduce((a, b) => a + b, 0);
  const targetAudioSec =
    storyboard.audioDurationSec && storyboard.audioDurationSec > rawSum
      ? storyboard.audioDurationSec
      : rawSum;

  let runningStartFrame = 0;
  const sceneFrameSpans = storyboard.scenes.map((scene, idx) => {
    const isLast = idx === storyboard.scenes.length - 1;
    const durSec =
      isLast && targetAudioSec > rawSum
        ? rawSceneDurations[idx] + (targetAudioSec - rawSum)
        : rawSceneDurations[idx];
    const frames = Math.max(18, Math.round(durSec * fps));
    const startFrame = runningStartFrame;
    runningStartFrame += frames;
    return {
      scene,
      idx,
      startFrame,
      frames,
    };
  });

  // Render full 30fps during 3.0s so rapid 1.2s–2.8s scenes animate every frame smoothly!
  const plan: KeyframePlan[] = [];
  const frameStepSec = 1 / fps;

  for (const span of sceneFrameSpans) {
    const total = span.frames;
    const enterTarget = Math.round(fps * 3.0);
    if (total <= enterTarget + 10) {
      for (let f = 0; f < total; f++) {
        plan.push({
          scene: span.scene,
          sceneIdx: span.idx,
          localFrame: f,
          globalFrame: span.startFrame + f,
          totalSceneFrames: total,
          durationSec: frameStepSec,
        });
      }
      continue;
    }

    const enterCount = Math.round(fps * 1.8);
    const exitCount = 8;
    const holdCount = total - enterCount - exitCount;

    for (let f = 0; f < enterCount; f++) {
      plan.push({
        scene: span.scene,
        sceneIdx: span.idx,
        localFrame: f,
        globalFrame: span.startFrame + f,
        totalSceneFrames: total,
        durationSec: frameStepSec,
      });
    }

    const slices = Math.max(1, Math.min(10, Math.round(holdCount / (fps * 1.5))));
    const baseSliceFrames = Math.floor(holdCount / slices);
    let cursor = enterCount;
    for (let s = 0; s < slices; s++) {
      const sliceFrames =
        s === slices - 1 ? enterCount + holdCount - cursor : baseSliceFrames;
      if (sliceFrames > 0) {
        const lf = cursor + Math.floor(sliceFrames / 2);
        plan.push({
          scene: span.scene,
          sceneIdx: span.idx,
          localFrame: lf,
          globalFrame: span.startFrame + lf,
          totalSceneFrames: total,
          durationSec: sliceFrames / fps,
        });
        cursor += sliceFrames;
      }
    }

    for (let f = total - exitCount; f < total; f++) {
      plan.push({
        scene: span.scene,
        sceneIdx: span.idx,
        localFrame: f,
        globalFrame: span.startFrame + f,
        totalSceneFrames: total,
        durationSec: frameStepSec,
      });
    }
  }

  const startRes = await fetch('/api/video/mp4/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fps, title: storyboard.title }),
  });
  if (!startRes.ok) {
    const err = await startRes.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to start MP4 render job');
  }
  const { jobId } = (await startRes.json()) as { jobId: string };

  if (storyboard.audioUrl) {
    onProgress(4, 'rendering');
    const audioRes = await fetch(storyboard.audioUrl);
    const audioBuffer = await audioRes.arrayBuffer();
    const uploadAudioRes = await fetch('/api/video/mp4/audio', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Job-Id': jobId,
        'X-Audio-Mime': storyboard.audioMimeType || 'audio/webm',
      },
      body: audioBuffer,
    });
    if (!uploadAudioRes.ok) {
      const err = await uploadAudioRes.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to upload voice audio track');
    }
  }

  const totalKeyframes = Math.max(1, plan.length);
  const batchSize = 24;
  let frameBatch: Array<{ b64: string; durationSec: number }> = [];
  let renderedCount = 0;

  const flushBatch = async (startIndex: number) => {
    if (frameBatch.length === 0) return;
    const res = await fetch('/api/video/mp4/chunk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobId,
        startIndex,
        frames: frameBatch,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to upload video frames');
    }
    frameBatch = [];
  };

  for (const item of plan) {
    drawSceneFrame(
      ctx,
      storyboard,
      item.scene,
      item.sceneIdx,
      item.localFrame,
      item.globalFrame,
      item.totalSceneFrames,
      width,
      height
    );

    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    const base64 = dataUrl.split(',')[1] || '';
    frameBatch.push({ b64: base64, durationSec: item.durationSec });
    renderedCount++;

    if (frameBatch.length >= batchSize) {
      const batchStart = renderedCount - frameBatch.length;
      await flushBatch(batchStart);
      onProgress(5 + Math.round((renderedCount / totalKeyframes) * 80), 'rendering');
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  if (frameBatch.length > 0) {
    const batchStart = renderedCount - frameBatch.length;
    await flushBatch(batchStart);
  }

  onProgress(90, 'encoding');

  const finishRes = await fetch('/api/video/mp4/finish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jobId }),
  });

  if (!finishRes.ok) {
    const err = await finishRes.json().catch(() => ({}));
    throw new Error(err.error || 'FFmpeg MP4 encoding failed');
  }

  onProgress(100, 'encoding');
  return await finishRes.blob();
}
