import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  resolveStoryboardPalette,
  type ChartDataPoint,
  type FlowStepNode,
  type ThemePalette,
  type VideoScene,
  type VideoStoryboard,
  type VideoStyleSpec,
} from '../lib/videoStoryboard.ts';

interface SceneViewProps {
  scene: VideoScene;
  brandTitle: string;
  sceneIndex: number;
  totalScenes: number;
  globalStartFrame: number;
  theme: VideoStoryboard['theme'];
  customStyle?: VideoStyleSpec;
  isVertical: boolean;
}

const FONT_STACK = '"Plus Jakarta Sans", "Noto Sans Bengali", system-ui, sans-serif';

function glassSurfaceStyle(
  palette: ThemePalette,
  accentGlow = false,
  hasCustomPalette = false
): React.CSSProperties {
  if (palette.isLight) {
    return {
      background: palette.surfaceSolid,
      border: `1.5px solid ${accentGlow ? palette.accent : palette.border}`,
      boxShadow: '0 20px 44px rgba(15, 23, 42, 0.10)',
    };
  }
  return {
    background: hasCustomPalette
      ? `linear-gradient(180deg, ${palette.surface} 0%, ${palette.surfaceSolid} 100%)`
      : 'linear-gradient(180deg, rgba(23, 37, 61, 0.88) 0%, rgba(11, 21, 38, 0.94) 100%)',
    border: `1.5px solid ${accentGlow ? palette.accent : palette.border}`,
    boxShadow: accentGlow
      ? '0 22px 48px rgba(0, 0, 0, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.22)'
      : '0 20px 44px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.16)',
    backdropFilter: 'blur(12px)',
  };
}

function renderKineticHeadline(
  headline: string,
  highlightWord: string | undefined,
  frame: number,
  fps: number,
  palette: ThemePalette,
  fontSize: number,
  center = true
) {
  const words = (headline || '').split(/\s+/).filter(Boolean);
  const cleanHighlight = (highlightWord || '').trim().toLowerCase();

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: center ? 'center' : 'flex-start',
        gap: `${Math.round(fontSize * 0.22)}px ${Math.round(fontSize * 0.28)}px`,
        fontSize,
        fontWeight: 800,
        lineHeight: 1.18,
        letterSpacing: '-0.02em',
        textAlign: center ? 'center' : 'left',
      }}
    >
      {words.map((word, idx) => {
        const wordSpring = spring({
          frame: Math.max(0, frame - idx * 2),
          fps,
          config: { damping: 14, stiffness: 180, mass: 0.65 },
        });
        const y = interpolate(wordSpring, [0, 1], [18, 0]);
        const cleanW = word.toLowerCase().replace(/[,.!?।]+$/g, '');
        const isHighlighted =
          cleanHighlight.length > 0 &&
          (cleanHighlight.includes(cleanW) || cleanW.includes(cleanHighlight));

        return (
          <span
            key={`${idx}-${word}`}
            style={{
              display: 'inline-block',
              opacity: wordSpring,
              transform: `translateY(${y}px) scale(${interpolate(wordSpring, [0, 1], [0.92, 1])})`,
              color: isHighlighted ? palette.highlightAccent : palette.textPrimary,
            }}
          >
            {word}
          </span>
        );
      })}
    </div>
  );
}

const StampBadge: React.FC<{
  text: string;
  frame: number;
  fps: number;
  palette: ThemePalette;
  delayFrames?: number;
  rotateDeg?: number;
}> = ({ text, frame, fps, palette, delayFrames = 10, rotateDeg = -6 }) => {
  const pop = spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: { damping: 11, stiffness: 185, mass: 0.7 },
  });
  if (!text) return null;
  const scale = interpolate(pop, [0, 1], [0.6, 1]);
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: '9px 18px',
        borderRadius: 12,
        border: `2.4px solid ${palette.success}`,
        background: palette.isLight ? 'rgba(240, 253, 244, 0.96)' : '#09241D',
        color: palette.success,
        fontWeight: 800,
        fontSize: 18,
        boxShadow: '0 10px 26px rgba(0, 0, 0, 0.25)',
        transform: `rotate(${rotateDeg}deg) scale(${scale})`,
        opacity: pop,
        whiteSpace: 'nowrap',
      }}
    >
      <span>{text}</span>
    </div>
  );
};

const PointerCursor: React.FC<{
  x: number;
  y: number;
  clicking?: boolean;
  opacity?: number;
}> = ({ x, y, clicking = false, opacity = 1 }) => (
  <div
    style={{
      position: 'absolute',
      left: x,
      top: y,
      opacity,
      transform: `scale(${clicking ? 0.86 : 1})`,
      pointerEvents: 'none',
      filter: 'drop-shadow(0 6px 10px rgba(0,0,0,0.4))',
      zIndex: 25,
    }}
  >
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
      <path
        d="M5 3L19 12.5L12.5 14L9.5 20.5L5 3Z"
        fill="#0F172A"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </svg>
  </div>
);

/**
 * Title Hero Follow Browser Card — sleek dark glass window with brand badge + Follow button clicked by gliding cursor!
 */
const TitleFollowVisual: React.FC<{
  scene: VideoScene;
  brandTitle: string;
  frame: number;
  durationInFrames: number;
  fps: number;
  palette: ThemePalette;
  isVertical: boolean;
}> = ({ scene, brandTitle, frame, durationInFrames, fps, palette, isVertical }) => {
  const cardSpring = spring({
    frame: Math.max(0, frame - 2),
    fps,
    config: { damping: 14, stiffness: 140 },
  });

  const clickFrame = Math.round(durationInFrames * 0.52);
  const clicked = frame >= clickFrame;
  const isClicking = frame >= clickFrame - 3 && frame <= clickFrame + 3;

  const cursorMove = spring({
    frame: Math.max(0, frame - 4),
    fps,
    config: { damping: 16, stiffness: 115 },
  });

  const rippleProg = clicked
    ? clampVal((frame - clickFrame) / (fps * 0.45), 0, 1)
    : 0;

  const cardTitle = scene.metricValue || brandTitle || 'Konekt Studio';
  const cardSub = scene.metricLabel || scene.subtext || 'All about AI & Automation';
  const btnText = clicked
    ? scene.badgeText?.includes('Follow')
      ? '✓ Following'
      : '✓ Activated'
    : scene.badgeText || '+ Follow';

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        maxWidth: isVertical ? '100%' : 780,
        margin: '0 auto',
        borderRadius: 22,
        overflow: 'visible',
        transform: `translateY(${interpolate(cardSpring, [0, 1], [24, 0])}px) scale(${interpolate(cardSpring, [0, 1], [0.95, 1])})`,
        opacity: cardSpring,
        ...glassSurfaceStyle(palette, clicked),
      }}
    >
      {/* Window Header Dots */}
      <div
        style={{
          padding: '13px 20px',
          borderBottom: `1px solid ${palette.border}`,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <span style={{ width: 11, height: 11, borderRadius: 99, background: '#64748B', opacity: 0.65 }} />
        <span style={{ width: 11, height: 11, borderRadius: 99, background: '#64748B', opacity: 0.65 }} />
        <span style={{ width: 11, height: 11, borderRadius: 99, background: '#64748B', opacity: 0.65 }} />
      </div>

      {/* Main Content Row */}
      <div
        style={{
          padding: isVertical ? '28px 22px' : '38px 34px',
          display: 'flex',
          flexDirection: isVertical ? 'column' : 'row',
          alignItems: isVertical ? 'flex-start' : 'center',
          justifyContent: 'space-between',
          gap: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div
            style={{
              width: 68,
              height: 68,
              borderRadius: 16,
              background: palette.isLight ? '#0F172A' : '#09101D',
              border: `1.4px solid ${palette.border}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 30,
              fontWeight: 800,
              color: palette.accent,
              flexShrink: 0,
            }}
          >
            K
          </div>
          <div>
            <div
              style={{
                fontSize: isVertical ? 22 : 24,
                fontWeight: 800,
                color: palette.textPrimary,
                lineHeight: 1.2,
              }}
            >
              {cardTitle.slice(0, 28)}
            </div>
            <div
              style={{
                fontSize: 15,
                fontWeight: 500,
                color: palette.textMuted,
                marginTop: 5,
              }}
            >
              {cardSub.slice(0, 42)}
            </div>
          </div>
        </div>

        {/* Interactive Follow / CTA Button */}
        <div style={{ position: 'relative', alignSelf: isVertical ? 'flex-end' : 'center' }}>
          {clicked && rippleProg < 1 && (
            <div
              style={{
                position: 'absolute',
                inset: -(rippleProg * 28),
                borderRadius: 99,
                border: '2.5px solid #22C55E',
                opacity: 1 - rippleProg,
                pointerEvents: 'none',
              }}
            />
          )}
          <div
            style={{
              minWidth: 176,
              padding: '14px 26px',
              borderRadius: 14,
              background: clicked ? '#22C55E' : '#34D399',
              color: '#06281E',
              fontSize: 19,
              fontWeight: 800,
              textAlign: 'center',
              transform: `scale(${isClicking ? 0.94 : 1})`,
              boxShadow: clicked
                ? '0 10px 26px rgba(34, 197, 94, 0.35)'
                : '0 8px 20px rgba(52, 211, 153, 0.25)',
            }}
          >
            {btnText.slice(0, 20)}
          </div>
        </div>
      </div>

      {/* Gliding Mouse Cursor */}
      <PointerCursor
        x={interpolate(
          cursorMove,
          [0, 1],
          [isVertical ? 140 : 410, isVertical ? 470 : 650]
        )}
        y={interpolate(
          cursorMove,
          [0, 1],
          [isVertical ? 250 : 210, isVertical ? 185 : 112]
        )}
        clicking={isClicking}
        opacity={cursorMove}
      />
    </div>
  );
};

function clampVal(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

/**
 * Claude Motion Geometric Device + Orbital Stopwatch + Floating Feature Card Visual
 */
const ClaudeDeviceHeroVisual: React.FC<{
  scene: VideoScene;
  brandTitle: string;
  frame: number;
  fps: number;
  palette: ThemePalette;
  isVertical: boolean;
}> = ({ scene, brandTitle, frame, fps, palette, isVertical }) => {
  const enter = spring({
    frame: Math.max(0, frame - 2),
    fps,
    config: { damping: 14, stiffness: 150 },
  });
  const orbitDeg = (frame / fps) * 48;
  const handDeg = (frame / fps) * 180;
  const timerLabel = scene.metricValue || '01:00';
  const bullets =
    scene.bullets && scene.bullets.length > 0
      ? scene.bullets.slice(0, 3)
      : [scene.subtext || 'Animated Scenes', scene.badgeText || 'Kinetic Ready'].filter(Boolean);

  return (
    <div
      style={{
        width: '100%',
        maxWidth: isVertical ? '100%' : 780,
        margin: '0 auto',
        display: 'flex',
        flexDirection: isVertical ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: isVertical ? 22 : 34,
        opacity: enter,
        transform: `translateY(${interpolate(enter, [0, 1], [18, 0])}px)`,
      }}
    >
      {/* Orbital Stopwatch / Geometric Shape Emblems */}
      <div
        style={{
          position: 'relative',
          width: isVertical ? 176 : 210,
          height: isVertical ? 176 : 210,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 200 200"
          style={{ position: 'absolute', inset: 0, transform: `rotate(${orbitDeg}deg)` }}
        >
          <circle
            cx="100"
            cy="100"
            r="88"
            fill="none"
            stroke={palette.accent}
            strokeOpacity="0.45"
            strokeWidth="2.5"
            strokeDasharray="10 8"
          />
        </svg>
        <div
          style={{
            width: isVertical ? 132 : 152,
            height: isVertical ? 132 : 152,
            borderRadius: '50%',
            background: palette.surfaceSolid,
            border: `2.5px solid ${palette.accent}`,
            boxShadow: `0 18px 40px ${palette.accentSoft}`,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: 14,
              width: 3,
              height: 40,
              borderRadius: 2,
              background: palette.accentSecondary,
              transformOrigin: '50% 100%',
              transform: `rotate(${handDeg}deg)`,
              opacity: 0.7,
            }}
          />
          <div
            style={{
              fontSize: 32,
              fontWeight: 800,
              color: palette.accent,
              lineHeight: 1,
              zIndex: 2,
            }}
          >
            {timerLabel.slice(0, 8)}
          </div>
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: palette.textMuted,
              marginTop: 6,
              zIndex: 2,
            }}
          >
            {(scene.metricLabel || 'MOTION').slice(0, 16)}
          </div>
        </div>
      </div>

      {/* Crisp Device / Browser Card */}
      <div
        style={{
          flex: 1,
          width: isVertical ? '100%' : 'auto',
          borderRadius: 22,
          padding: isVertical ? '20px 20px' : '24px 26px',
          ...glassSurfaceStyle(palette, true, true),
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingBottom: 14,
            marginBottom: 14,
            borderBottom: `1px solid ${palette.border}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 9, height: 9, borderRadius: 99, background: palette.accent }} />
            <span style={{ fontSize: 15, fontWeight: 800, color: palette.textPrimary }}>
              {brandTitle.slice(0, 24)}
            </span>
          </div>
          <span
            style={{
              padding: '4px 10px',
              borderRadius: 8,
              background: palette.successSoft,
              color: palette.success,
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            {scene.badgeText || 'LIVE ✓'}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {bullets.map((b, i) => {
            const rowSpring = spring({
              frame: Math.max(0, frame - 4 - i * 3),
              fps,
              config: { damping: 14, stiffness: 165 },
            });
            return (
              <div
                key={i}
                style={{
                  opacity: rowSpring,
                  transform: `translateX(${interpolate(rowSpring, [0, 1], [14, 0])}px)`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '9px 12px',
                  borderRadius: 12,
                  background: palette.accentSoft,
                }}
              >
                <span
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 6,
                    background: palette.accent,
                    color: '#FFFFFF',
                    fontSize: 12,
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  ✓
                </span>
                <span style={{ fontSize: 16, fontWeight: 700, color: palette.textPrimary }}>
                  {b.slice(0, 38)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/**
 * Mystery Grid: Staggered 5x2 (or 2x5 vertical) glowing "?" cards lighting up left-to-right!
 */
const MysteryGridVisual: React.FC<{
  scene: VideoScene;
  frame: number;
  durationInFrames: number;
  fps: number;
  palette: ThemePalette;
  isVertical: boolean;
}> = ({ scene, frame, durationInFrames, fps, palette, isVertical }) => {
  const count = Math.min(10, Math.max(4, scene.bullets?.length || Number(scene.metricValue) || 10));
  const cols = isVertical ? 2 : count > 6 ? 5 : count > 4 ? 4 : count;

  return (
    <div
      style={{
        width: '100%',
        maxWidth: isVertical ? '100%' : 780,
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 18,
      }}
    >
      {/* Top 2 Pill Tabs */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', justifyContent: 'center' }}>
        <div
          style={{
            padding: '8px 22px',
            borderRadius: 99,
            background: palette.surfaceSolid,
            border: `1.3px solid ${palette.accent}`,
            fontSize: 15,
            fontWeight: 700,
            color: palette.textPrimary,
          }}
        >
          {(scene.kicker || 'আমাদের টিম').slice(0, 20)}
        </div>
        <div
          style={{
            padding: '8px 22px',
            borderRadius: 99,
            background: palette.surfaceSolid,
            border: `1.3px solid ${palette.accentSecondary}`,
            fontSize: 15,
            fontWeight: 700,
            color: palette.accentSecondary,
          }}
        >
          {(scene.badgeText || 'আপনার জন্য').slice(0, 20)}
        </div>
      </div>

      {/* Staggered "?" Mystery Boxes */}
      <div
        style={{
          width: '100%',
          display: 'grid',
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          gap: 14,
        }}
      >
        {Array.from({ length: count }).map((_, i) => {
          const revealDelay = i * Math.max(1, Math.floor((durationInFrames * 0.55) / count));
          const p = spring({
            frame: Math.max(0, frame - revealDelay),
            fps,
            config: { damping: 12, stiffness: 175, mass: 0.65 },
          });
          const activeLit = frame >= revealDelay + 2;
          const lbl =
            scene.bullets?.[i] && scene.bullets[i].length <= 4
              ? scene.bullets[i]
              : String(i + 1).padStart(2, '0');
          const colAccent = i % 2 === 0 ? palette.accent : palette.accentSecondary;

          return (
            <div
              key={i}
              style={{
                height: isVertical ? 88 : 104,
                borderRadius: 16,
                opacity: p,
                transform: `translateY(${interpolate(p, [0, 1], [18, 0])}px) scale(${interpolate(p, [0, 1], [0.85, 1])})`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
                overflow: 'hidden',
                ...glassSurfaceStyle(palette, activeLit),
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 14,
                  right: 14,
                  height: 3,
                  borderRadius: 2,
                  background: colAccent,
                  opacity: activeLit ? 0.92 : 0.2,
                }}
              />
              <div style={{ fontSize: 30, fontWeight: 800, color: colAccent, lineHeight: 1 }}>
                ?
              </div>
              <div style={{ fontSize: 13, fontWeight: 700, color: palette.textMuted, marginTop: 6 }}>
                {lbl}
              </div>
            </div>
          );
        })}
      </div>

      {scene.subtext && (
        <div style={{ fontSize: 16, fontWeight: 600, color: palette.textMuted }}>
          {scene.subtext.slice(0, 48)}
        </div>
      )}
    </div>
  );
};

/**
 * Audio Pulse: Concentric pulsing sonar rings + central speaker icon + 13-bar animated equalizer
 */
const AudioPulseVisual: React.FC<{
  frame: number;
  fps: number;
  palette: ThemePalette;
}> = ({ frame, fps, palette }) => {
  const enter = spring({ frame, fps, config: { damping: 14, stiffness: 150 } });
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 24,
        opacity: enter,
        transform: `scale(${interpolate(enter, [0, 1], [0.9, 1])})`,
      }}
    >
      <div
        style={{
          position: 'relative',
          width: 220,
          height: 180,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {[0, 1, 2].map((rIdx) => {
          const phase = ((frame / fps) * 0.9 + rIdx * 0.33) % 1;
          const size = 108 + phase * 185;
          return (
            <div
              key={rIdx}
              style={{
                position: 'absolute',
                width: size,
                height: size,
                borderRadius: '50%',
                border: `1.8px solid ${palette.accent}`,
                opacity: (1 - phase) * 0.45,
                pointerEvents: 'none',
              }}
            />
          );
        })}

        <div
          style={{
            width: 108,
            height: 108,
            borderRadius: '50%',
            background: palette.surfaceSolid,
            border: `2px solid ${palette.accent}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: `0 0 38px ${palette.accentSoft}`,
          }}
        >
          <svg width="46" height="46" viewBox="0 0 48 48" fill="none">
            <path
              d="M10 18H18L29 9V39L18 30H10V18Z"
              stroke={palette.accent}
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <path
              d="M34 16C37.5 19.5 37.5 28.5 34 32"
              stroke={palette.accentSecondary}
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path
              d="M39 11C44.5 17 44.5 31 39 37"
              stroke={palette.accent}
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>

      {/* 13-bar animated equalizer */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, height: 48 }}>
        {Array.from({ length: 13 }).map((_, bi) => {
          const dist = Math.abs(bi - 6) / 6;
          const h =
            10 +
            (1 - dist * 0.55) *
              (14 + Math.abs(Math.sin(frame * 0.42 + bi * 0.8)) * 28);
          return (
            <div
              key={bi}
              style={{
                width: 7,
                height: h,
                borderRadius: 4,
                background: palette.accent,
                opacity: 0.9,
              }}
            />
          );
        })}
      </div>
    </div>
  );
};

/**
 * Free Unlock: Split Dark Glass card with open padlock + giant emerald "FREE" on left & sliding check rows on right
 */
const FreeUnlockVisual: React.FC<{
  scene: VideoScene;
  frame: number;
  fps: number;
  palette: ThemePalette;
  isVertical: boolean;
}> = ({ scene, frame, fps, palette, isVertical }) => {
  const enter = spring({ frame, fps, config: { damping: 14, stiffness: 140 } });
  const items = (
    scene.bullets && scene.bullets.length > 0
      ? scene.bullets
      : [scene.subtext || 'সব টুল ফ্রি ব্যবহার করুন', scene.kicker || 'সম্পূর্ণ আনলক']
  ).slice(0, 3);
  const freeWord = (scene.metricValue || 'FREE').slice(0, 12);

  return (
    <div
      style={{
        width: '100%',
        maxWidth: isVertical ? '100%' : 780,
        margin: '0 auto',
        padding: isVertical ? 24 : 32,
        borderRadius: 22,
        display: 'grid',
        gridTemplateColumns: isVertical ? '1fr' : '0.9fr 1.1fr',
        gap: 24,
        alignItems: 'center',
        opacity: enter,
        transform: `translateY(${interpolate(enter, [0, 1], [18, 0])}px)`,
        ...glassSurfaceStyle(palette, true),
      }}
    >
      {/* Left Unlocked Padlock + FREE */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
        <svg width="56" height="56" viewBox="0 0 56 56" fill="none">
          <rect
            x="10"
            y="24"
            width="36"
            height="24"
            rx="6"
            stroke={palette.accentSecondary}
            strokeWidth="2.8"
          />
          <path
            d="M18 24V15C18 10 22 6 27 6C31.5 6 35 9 36 13"
            stroke={palette.accentSecondary}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </svg>
        <div
          style={{
            fontSize: 56,
            fontWeight: 800,
            color: palette.accentSecondary,
            lineHeight: 1,
            letterSpacing: '0.02em',
          }}
        >
          {freeWord}
        </div>
        <div
          style={{
            width: 140,
            height: 4,
            borderRadius: 2,
            background: palette.accentSecondary,
            marginTop: 4,
          }}
        />
      </div>

      {/* Right Staggered Emerald Checkmark Rows */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {items.map((txt, idx) => {
          const rp = spring({
            frame: Math.max(0, frame - (3 + idx * 4)),
            fps,
            config: { damping: 14, stiffness: 150 },
          });
          return (
            <div
              key={idx}
              style={{
                opacity: rp,
                transform: `translateY(${interpolate(rp, [0, 1], [14, 0])}px)`,
                padding: '12px 16px',
                borderRadius: 12,
                background: palette.isLight ? '#F8FAFC' : 'rgba(255,255,255,0.05)',
                border: `1.2px solid ${palette.border}`,
                display: 'flex',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <span
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 7,
                  background: palette.successSoft,
                  color: palette.success,
                  fontSize: 14,
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                ✓
              </span>
              <span style={{ fontSize: 17, fontWeight: 600, color: palette.textPrimary }}>
                {txt.slice(0, 36)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/**
 * Receipt Ticket: Crisp white serrated receipt sliding up with big cost figure (৳০ / $0) + green tilted FREE stamp!
 */
const ReceiptTicketVisual: React.FC<{
  scene: VideoScene;
  frame: number;
  fps: number;
  palette: ThemePalette;
}> = ({ scene, frame, fps, palette }) => {
  const slideP = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 145 },
  });
  const stampP = spring({
    frame: Math.max(0, frame - 7),
    fps,
    config: { damping: 10, stiffness: 185 },
  });

  const priceText = (scene.metricValue || '৳০').slice(0, 14);
  const labelText = (scene.metricLabel || scene.subtext || 'মোট খরচ').slice(0, 26);
  const stampText = (scene.badgeText || 'FREE').slice(0, 14);

  return (
    <div
      style={{
        position: 'relative',
        width: 370,
        margin: '0 auto',
        background: '#F8FAFC',
        borderRadius: 12,
        padding: '26px 28px',
        boxShadow: '0 24px 48px rgba(0, 0, 0, 0.38)',
        opacity: slideP,
        transform: `translateY(${interpolate(slideP, [0, 1], [32, 0])}px)`,
        borderTop: '5px dashed #0F1C30',
        borderBottom: '5px dashed #0F1C30',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingBottom: 14, borderBottom: '1.8px dashed #CBD5E1' }}>
        <span style={{ width: 18, height: 18, borderRadius: '50%', background: '#E2E8F0', display: 'inline-block' }} />
        <span style={{ fontSize: 16, fontWeight: 700, color: '#475569' }}>{labelText}</span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 0' }}>
        <div style={{ fontSize: 68, fontWeight: 800, color: '#0F172A', lineHeight: 1 }}>
          {priceText}
        </div>
        <div
          style={{
            padding: '8px 18px',
            borderRadius: 10,
            border: '2.5px solid #16A34A',
            background: '#ECFDF5',
            color: '#16A34A',
            fontSize: 20,
            fontWeight: 800,
            transform: `rotate(-12deg) scale(${interpolate(stampP, [0, 1], [0.65, 1])})`,
            opacity: stampP,
          }}
        >
          {stampText}
        </div>
      </div>

      <div style={{ fontSize: 17, fontWeight: 700, color: '#16A34A' }}>
        {`✓ ${(scene.bullets?.[0] || 'সম্পূর্ণ ফ্রি').slice(0, 30)}`}
      </div>
    </div>
  );
};

/**
 * Comment Box: Dark glass comment composer typing target keyword character-by-character with blinking cursor + send button
 */
const CommentBoxVisual: React.FC<{
  scene: VideoScene;
  frame: number;
  durationInFrames: number;
  fps: number;
  palette: ThemePalette;
  isVertical: boolean;
}> = ({ scene, frame, durationInFrames, fps, palette, isVertical }) => {
  const enter = spring({ frame, fps, config: { damping: 14, stiffness: 150 } });
  const keyword = scene.metricValue || scene.badgeText || 'টুলস';
  const typeProg = clampVal((frame - 3) / Math.max(8, durationInFrames * 0.48), 0, 1);
  const typedLen = Math.max(1, Math.round(keyword.length * typeProg));
  const shownWord = keyword.slice(0, typedLen);
  const showCursor = Math.floor(frame / 5) % 2 === 0;
  const sentReady = typeProg >= 0.92;

  return (
    <div
      style={{
        width: '100%',
        maxWidth: isVertical ? '100%' : 760,
        margin: '0 auto',
        borderRadius: 22,
        padding: '22px 28px 28px',
        opacity: enter,
        transform: `translateY(${interpolate(enter, [0, 1], [20, 0])}px)`,
        ...glassSurfaceStyle(palette, true),
      }}
    >
      <div
        style={{
          fontSize: 19,
          fontWeight: 700,
          color: palette.textPrimary,
          paddingBottom: 14,
          borderBottom: `1px solid ${palette.border}`,
          marginBottom: 20,
        }}
      >
        {`💬 ${(scene.metricLabel || 'কমেন্ট').slice(0, 24)}`}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div
          style={{
            width: 50,
            height: 50,
            borderRadius: '50%',
            background: palette.accentSoft,
            border: `1.5px solid ${palette.accent}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 19,
            flexShrink: 0,
          }}
        >
          👤
        </div>

        <div
          style={{
            flex: 1,
            height: 62,
            borderRadius: 18,
            background: palette.isLight ? '#F8FAFC' : '#070C17',
            border: `1.5px solid ${palette.border}`,
            display: 'flex',
            alignItems: 'center',
            padding: '0 22px',
            fontSize: 24,
            fontWeight: 700,
            color: palette.textPrimary,
          }}
        >
          {shownWord}
          {showCursor && (
            <span style={{ color: palette.accent, marginLeft: 2 }}>|</span>
          )}
        </div>

        <div
          style={{
            width: 54,
            height: 54,
            borderRadius: '50%',
            background: sentReady ? '#22C55E' : palette.accentSecondary,
            color: '#06281E',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 22,
            fontWeight: 800,
            flexShrink: 0,
            boxShadow: sentReady ? '0 0 24px rgba(34, 197, 94, 0.45)' : 'none',
          }}
        >
          ➤
        </div>
      </div>
    </div>
  );
};

/**
 * Chat Delivery: Dark frosted Messenger/Inbox card with sender badge + incoming attachment + "পাঠানো হয়েছে ✓"
 */
const ChatDeliveryVisual: React.FC<{
  scene: VideoScene;
  frame: number;
  durationInFrames: number;
  fps: number;
  palette: ThemePalette;
  isVertical: boolean;
}> = ({ scene, frame, durationInFrames, fps, palette, isVertical }) => {
  const enter = spring({ frame, fps, config: { damping: 14, stiffness: 150 } });
  const bubbleP = spring({ frame: Math.max(0, frame - 4), fps, config: { damping: 14, stiffness: 145 } });
  const deliveredP = clampVal((frame - durationInFrames * 0.55) / (fps * 0.25), 0, 1);

  const headerTitle = (scene.metricValue || 'Messenger').slice(0, 22);
  const senderName = (scene.metricLabel || 'আমাদের টিম').slice(0, 24);
  const attachTitle = (scene.bullets?.[0] || scene.headline).slice(0, 34);
  const sentStatus = (scene.badgeText || 'পাঠানো হয়েছে ✓').slice(0, 22);

  return (
    <div
      style={{
        width: '100%',
        maxWidth: isVertical ? '100%' : 760,
        margin: '0 auto',
        borderRadius: 22,
        padding: '20px 28px 22px',
        opacity: enter,
        transform: `translateY(${interpolate(enter, [0, 1], [18, 0])}px)`,
        ...glassSurfaceStyle(palette, true),
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          paddingBottom: 14,
          borderBottom: `1px solid ${palette.border}`,
        }}
      >
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: '50%',
            background: palette.accent,
            color: '#061220',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: 16,
          }}
        >
          ⚡
        </div>
        <div>
          <div style={{ fontSize: 19, fontWeight: 800, color: palette.textPrimary }}>{headerTitle}</div>
          <div style={{ fontSize: 12, fontWeight: 600, color: palette.accentSecondary }}>
            {`● ${(scene.subtext || 'নতুন মেসেজ').slice(0, 26)}`}
          </div>
        </div>
      </div>

      {/* Sender Line */}
      <div style={{ fontSize: 15, fontWeight: 700, color: palette.accentSecondary, marginTop: 14 }}>
        {`● ${senderName}`}
      </div>

      {/* Attachment Card */}
      <div
        style={{
          marginTop: 10,
          padding: '16px 20px',
          borderRadius: 16,
          background: 'rgba(56, 189, 248, 0.08)',
          border: `1.3px solid rgba(56, 189, 248, 0.35)`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          opacity: bubbleP,
          transform: `translateY(${interpolate(bubbleP, [0, 1], [16, 0])}px)`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              width: 50,
              height: 50,
              borderRadius: 12,
              background: palette.surfaceSolid,
              border: `1.2px solid ${palette.border}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 22,
              flexShrink: 0,
            }}
          >
            📄
          </div>
          <div>
            <div style={{ fontSize: 20, fontWeight: 800, color: palette.textPrimary }}>
              {attachTitle}
            </div>
            <div style={{ fontSize: 14, fontWeight: 600, color: palette.textMuted }}>
              {(scene.kicker || 'এক্সক্লুসিভ লিস্ট').slice(0, 32)}
            </div>
          </div>
        </div>

        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: '50%',
            background: deliveredP > 0.3 ? 'rgba(34, 197, 94, 0.22)' : palette.accentSoft,
            color: deliveredP > 0.3 ? '#22C55E' : palette.accent,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 18,
            fontWeight: 800,
            flexShrink: 0,
          }}
        >
          ➤
        </div>
      </div>

      {/* Sent Confirmation */}
      <div
        style={{
          marginTop: 12,
          textAlign: 'right',
          fontSize: 16,
          fontWeight: 700,
          color: palette.success,
          opacity: deliveredP,
        }}
      >
        {sentStatus}
      </div>
    </div>
  );
};

/**
 * Outro Heart: Glowing emerald rounded square with heart icon + aura ring
 */
const OutroHeartVisual: React.FC<{
  scene: VideoScene;
  frame: number;
  fps: number;
  palette: ThemePalette;
}> = ({ scene, frame, fps, palette }) => {
  const pop = spring({ frame, fps, config: { damping: 11, stiffness: 160 } });
  const pulse = 1 + Math.sin(frame * 0.22) * 0.04;
  const scale = pop * pulse;

  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', height: 220 }}>
      <div
        style={{
          position: 'absolute',
          width: 210 * scale,
          height: 210 * scale,
          borderRadius: '50%',
          border: `2px solid ${palette.accentSecondary}`,
          opacity: 0.28,
        }}
      />
      <div
        style={{
          width: 138,
          height: 138,
          borderRadius: 32,
          background: palette.isLight ? '#ECFDF5' : '#0B221D',
          border: `2.4px solid ${palette.accentSecondary}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transform: `scale(${scale})`,
          boxShadow: `0 0 42px rgba(16, 185, 129, 0.32)`,
        }}
      >
        <svg width="64" height="64" viewBox="-32 -32 64 64" fill="none">
          <path
            d="M 0 18 C -26 -2 -30 -24 -14 -24 C -5 -24 0 -14 0 -14 C 0 -14 5 -24 14 -24 C 30 -24 26 -2 0 18 Z"
            stroke={palette.accentSecondary}
            strokeWidth="4"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      {scene.badgeText && (
        <div style={{ position: 'absolute', right: '26%', top: 12 }}>
          <StampBadge text={scene.badgeText} frame={frame} fps={fps} palette={palette} delayFrames={8} rotateDeg={-6} />
        </div>
      )}
    </div>
  );
};

const BarChartVisual: React.FC<{
  scene: VideoScene;
  frame: number;
  fps: number;
  palette: ThemePalette;
  isVertical: boolean;
}> = ({ scene, frame, fps, palette, isVertical }) => {
  const data: ChartDataPoint[] =
    scene.chartData && scene.chartData.length > 0
      ? scene.chartData.slice(0, 6)
      : [
          { label: 'Q1', value: 34, unit: '%' },
          { label: 'Q2', value: 58, unit: '%' },
          { label: 'Q3', value: 79, unit: '%' },
          { label: 'Q4', value: 96, unit: '%' },
        ];
  const maxVal = Math.max(10, ...data.map((d) => Number(d.value) || 0));

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        maxWidth: isVertical ? '100%' : 780,
        margin: '0 auto',
        padding: isVertical ? 22 : 26,
        borderRadius: 24,
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        ...glassSurfaceStyle(palette),
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <span style={{ fontSize: 16, fontWeight: 700, color: palette.textMuted }}>
          {scene.metricLabel || scene.kicker}
        </span>
        {scene.badgeText && (
          <StampBadge text={scene.badgeText} frame={frame} fps={fps} palette={palette} delayFrames={10} rotateDeg={0} />
        )}
      </div>

      <div
        style={{
          position: 'relative',
          height: isVertical ? 240 : 210,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-around',
          gap: isVertical ? 14 : 22,
          paddingTop: 28,
          borderBottom: `2px solid ${palette.border}`,
        }}
      >
        {[0.25, 0.5, 0.75, 1].map((ratio) => (
          <div
            key={ratio}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: `${ratio * 84}%`,
              borderTop: `1px dashed ${palette.border}`,
              pointerEvents: 'none',
            }}
          />
        ))}

        {data.map((item, idx) => {
          const barSpring = spring({
            frame: Math.max(0, frame - (3 + idx * 3)),
            fps,
            config: { damping: 14, stiffness: 135, mass: 0.75 },
          });
          const pct = Math.max(0.08, (Number(item.value) || 0) / maxVal);
          const heightPx = Math.round(pct * (isVertical ? 185 : 160) * barSpring);
          const shownVal = Math.round((Number(item.value) || 0) * barSpring);
          const barColor =
            item.color ||
            (idx === data.length - 1 ? palette.accentSecondary : palette.accent);

          return (
            <div
              key={`${item.label}-${idx}`}
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'flex-end',
                height: '100%',
                zIndex: 2,
              }}
            >
              <div
                style={{
                  fontSize: isVertical ? 18 : 17,
                  fontWeight: 800,
                  color: palette.textPrimary,
                  fontVariantNumeric: 'tabular-nums',
                  marginBottom: 6,
                  opacity: barSpring,
                }}
              >
                {`${shownVal}${item.unit || ''}`}
              </div>
              <div
                style={{
                  width: '70%',
                  maxWidth: 72,
                  height: Math.max(8, heightPx),
                  borderRadius: '10px 10px 4px 4px',
                  background: `linear-gradient(180deg, ${barColor} 0%, ${palette.accentSoft} 140%)`,
                }}
              />
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-around', gap: isVertical ? 14 : 22 }}>
        {data.map((item, idx) => (
          <div
            key={`lbl-${idx}`}
            style={{
              flex: 1,
              textAlign: 'center',
              fontSize: 15,
              fontWeight: 600,
              color: palette.textMuted,
            }}
          >
            {item.label}
          </div>
        ))}
      </div>
    </div>
  );
};

const TrendChartVisual: React.FC<{
  scene: VideoScene;
  frame: number;
  fps: number;
  palette: ThemePalette;
  isVertical: boolean;
}> = ({ scene, frame, fps, palette, isVertical }) => {
  const data: ChartDataPoint[] =
    scene.chartData && scene.chartData.length >= 2
      ? scene.chartData.slice(0, 6)
      : [
          { label: 'M1', value: 24, unit: '%' },
          { label: 'M2', value: 42, unit: '%' },
          { label: 'M3', value: 66, unit: '%' },
          { label: 'M4', value: 94, unit: '%' },
        ];

  const maxVal = Math.max(10, ...data.map((d) => Number(d.value) || 0));
  const minVal = Math.min(0, ...data.map((d) => Number(d.value) || 0));
  const range = Math.max(1, maxVal - minVal);

  const svgW = 540;
  const svgH = 210;
  const padX = 28;
  const padY = 26;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;

  const points = data.map((d, idx) => {
    const x = padX + (idx / Math.max(1, data.length - 1)) * plotW;
    const y = padY + (1 - ((Number(d.value) || 0) - minVal) / range) * plotH;
    return { x, y, ...d };
  });

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${svgH - padY} L ${points[0].x.toFixed(1)} ${svgH - padY} Z`;

  const drawProgress = spring({
    frame: Math.max(0, frame - 2),
    fps,
    config: { damping: 16, stiffness: 100, mass: 0.85 },
  });
  const totalLen = 900;
  const dashOffset = totalLen * (1 - drawProgress);

  const peakPct = Math.min(100, Math.max(10, Number(data[data.length - 1].value) || 88));
  const ringR = 54;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - (peakPct / 100) * drawProgress);

  return (
    <div
      style={{
        width: '100%',
        maxWidth: isVertical ? '100%' : 780,
        margin: '0 auto',
        display: 'grid',
        gridTemplateColumns: isVertical ? '1fr' : '1.45fr 0.75fr',
        gap: 18,
      }}
    >
      <div style={{ padding: 20, borderRadius: 24, ...glassSurfaceStyle(palette) }}>
        <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: '100%', height: isVertical ? 190 : 200 }}>
          <defs>
            <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={palette.accent} stopOpacity="0.34" />
              <stop offset="100%" stopColor={palette.accent} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {[0.25, 0.5, 0.75, 1].map((r) => (
            <line
              key={r}
              x1={padX}
              x2={svgW - padX}
              y1={padY + plotH * (1 - r)}
              y2={padY + plotH * (1 - r)}
              stroke={palette.border}
              strokeDasharray="6 6"
            />
          ))}

          <path d={areaPath} fill="url(#trendGrad)" opacity={drawProgress} />
          <path
            d={linePath}
            fill="none"
            stroke={palette.accent}
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={totalLen}
            strokeDashoffset={dashOffset}
          />

          {points.map((p, idx) => {
            const threshold = idx / Math.max(1, points.length - 1);
            const ptVisible = drawProgress >= threshold * 0.8 ? 1 : 0;
            return (
              <g key={idx} opacity={ptVisible}>
                <circle cx={p.x} cy={p.y} r="8" fill={palette.surfaceSolid} stroke={palette.accent} strokeWidth="4" />
                <text
                  x={p.x}
                  y={p.y - 16}
                  textAnchor="middle"
                  fill={palette.textPrimary}
                  fontSize="15"
                  fontWeight="700"
                  fontFamily={FONT_STACK}
                >
                  {`${p.value}${p.unit || ''}`}
                </text>
                <text
                  x={p.x}
                  y={svgH - 4}
                  textAnchor="middle"
                  fill={palette.textMuted}
                  fontSize="14"
                  fontWeight="600"
                  fontFamily={FONT_STACK}
                >
                  {p.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div
        style={{
          padding: 20,
          borderRadius: 24,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          ...glassSurfaceStyle(palette),
        }}
      >
        <svg width="136" height="136" viewBox="0 0 144 144">
          <circle cx="72" cy="72" r={ringR} fill="none" stroke={palette.accentSoft} strokeWidth="14" />
          <circle
            cx="72"
            cy="72"
            r={ringR}
            fill="none"
            stroke={palette.accentSecondary}
            strokeWidth="14"
            strokeLinecap="round"
            strokeDasharray={ringC}
            strokeDashoffset={ringOffset}
            transform="rotate(-90 72 72)"
          />
          <text
            x="72"
            y="78"
            textAnchor="middle"
            fill={palette.textPrimary}
            fontSize="28"
            fontWeight="800"
            fontFamily={FONT_STACK}
          >
            {`${Math.round(peakPct * drawProgress)}${data[data.length - 1].unit || '%'}`}
          </text>
        </svg>
        <div style={{ fontSize: 15, fontWeight: 700, color: palette.textMuted, textAlign: 'center' }}>
          {scene.metricLabel || data[data.length - 1].label}
        </div>
      </div>
    </div>
  );
};

const FlowDiagramVisual: React.FC<{
  scene: VideoScene;
  frame: number;
  fps: number;
  palette: ThemePalette;
  isVertical: boolean;
}> = ({ scene, frame, fps, palette, isVertical }) => {
  const nodes: FlowStepNode[] =
    scene.steps && scene.steps.length > 0
      ? scene.steps.slice(0, 4)
      : (scene.bullets || []).slice(0, 4).map((b, i) => ({
          title: b,
          status: i < 2 ? 'done' : 'active',
        }));

  const safeNodes: FlowStepNode[] =
    nodes.length > 0
      ? nodes
      : [
          { title: 'স্ক্রিপ্ট তৈরি', subtitle: 'AI রিসার্চ', status: 'done' },
          { title: 'ভয়েস ও ভিডিও', subtitle: 'অটো-রেন্ডার', status: 'active' },
          { title: 'পাবলিশ', subtitle: 'YouTube আপলোড', status: 'next' },
        ];

  const dotOffset = (frame * 3) % 40;

  return (
    <div
      style={{
        width: '100%',
        maxWidth: isVertical ? '100%' : 780,
        margin: '0 auto',
        display: 'grid',
        gridTemplateColumns: isVertical ? '1fr' : `repeat(${Math.min(4, safeNodes.length)}, minmax(0, 1fr))`,
        gap: 16,
        alignItems: 'stretch',
      }}
    >
      {safeNodes.map((node, idx) => {
        const cardSpring = spring({
          frame: Math.max(0, frame - idx * 3),
          fps,
          config: { damping: 14, stiffness: 150 },
        });
        const isActive = node.status === 'active';
        const dotCol = node.status === 'done' ? palette.success : palette.accent;

        return (
          <div
            key={`node-${idx}`}
            style={{
              position: 'relative',
              opacity: cardSpring,
              transform: `translateY(${interpolate(cardSpring, [0, 1], [18, 0])}px)`,
              padding: isVertical ? '16px 20px' : '22px 18px',
              borderRadius: 18,
              display: 'flex',
              flexDirection: isVertical ? 'row' : 'column',
              alignItems: isVertical ? 'center' : 'flex-start',
              gap: 12,
              ...glassSurfaceStyle(palette, isActive),
            }}
          >
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 12,
                background: palette.accentSoft,
                color: dotCol,
                fontSize: 15,
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {`0${idx + 1}`}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 18, fontWeight: 700, color: palette.textPrimary }}>
                {node.title}
              </div>
              {node.subtitle && (
                <div style={{ fontSize: 14, color: palette.textMuted, marginTop: 3 }}>
                  {node.subtitle}
                </div>
              )}
            </div>

            {!isVertical && idx < safeNodes.length - 1 && (
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                style={{
                  position: 'absolute',
                  right: -18,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  zIndex: 5,
                }}
              >
                <line
                  x1="0"
                  y1="12"
                  x2="24"
                  y2="12"
                  stroke={palette.accent}
                  strokeWidth="2.5"
                  strokeDasharray="4 4"
                  strokeDashoffset={-dotOffset}
                />
              </svg>
            )}
          </div>
        );
      })}
    </div>
  );
};

const SceneView: React.FC<SceneViewProps> = ({
  scene,
  brandTitle,
  sceneIndex,
  totalScenes,
  globalStartFrame,
  theme,
  customStyle,
  isVertical,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const palette = resolveStoryboardPalette({ theme, customStyle });
  const hasCustomPalette = Boolean(customStyle?.palette);
  const globalFrame = globalStartFrame + frame;

  const enter = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 155, mass: 0.7 },
  });

  const exitFrames = Math.max(3, Math.round(fps * 0.16));
  const exitOpacity = interpolate(
    frame,
    [Math.max(0, durationInFrames - exitFrames), durationInFrames],
    [1, 0.15],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const driftX = Math.sin(globalFrame / 28) * 24;
  const driftY = Math.cos(globalFrame / 34) * 18;
  const pad = isVertical ? 40 : 60;

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(145deg, ${palette.bgStart} 0%, ${palette.bgEnd} 100%)`,
        color: palette.textPrimary,
        fontFamily: FONT_STACK,
        overflow: 'hidden',
      }}
    >
      {/* Glowing Emerald & Sky Ambient Orbs */}
      <div
        style={{
          position: 'absolute',
          left: '14%',
          top: '6%',
          width: isVertical ? 520 : 620,
          height: isVertical ? 520 : 620,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${palette.orbA} 0%, transparent 70%)`,
          transform: `translate(${driftX}px, ${driftY}px)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          right: '8%',
          bottom: '4%',
          width: isVertical ? 500 : 580,
          height: isVertical ? 500 : 580,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${palette.orbB} 0%, transparent 70%)`,
          transform: `translate(${-driftX * 0.8}px, ${-driftY * 0.8}px)`,
        }}
      />

      {/* Top 3px Progress Bar */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 3,
          background: palette.border,
          zIndex: 12,
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${((sceneIndex + frame / Math.max(1, durationInFrames)) / Math.max(1, totalScenes)) * 100}%`,
            background: palette.accent,
          }}
        />
      </div>

      {/* Top-Left Brand Header Lockup */}
      <div
        style={{
          position: 'absolute',
          left: isVertical ? 28 : 44,
          top: isVertical ? 26 : 22,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          zIndex: 10,
          opacity: 0.92,
        }}
      >
        <div
          style={{
            width: 32,
            height: 32,
            borderRadius: 9,
            background: palette.surfaceSolid,
            border: `1.2px solid ${palette.border}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: 16,
            color: palette.accent,
          }}
        >
          K
        </div>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: palette.textPrimary, lineHeight: 1.15 }}>
            {brandTitle.slice(0, 26)}
          </div>
          <div style={{ fontSize: 11, fontWeight: 500, color: palette.textMuted }}>
            {customStyle?.brandSubtitle || 'Smart Motion Studio'}
          </div>
        </div>
      </div>

      {/* Bottom-Right Live Audio Equalizer Indicator */}
      <div
        style={{
          position: 'absolute',
          right: isVertical ? 26 : 36,
          bottom: isVertical ? 24 : 24,
          width: 44,
          height: 44,
          borderRadius: '50%',
          background: palette.surfaceSolid,
          border: `1.4px solid ${palette.accent}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 3,
          zIndex: 10,
          opacity: 0.92,
        }}
      >
        {Array.from({ length: 5 }).map((_, i) => {
          const h = 6 + Math.abs(Math.sin(globalFrame * 0.28 + i * 0.9)) * 15;
          return (
            <div
              key={i}
              style={{
                width: 3,
                height: h,
                borderRadius: 2,
                background: palette.accent,
              }}
            />
          );
        })}
      </div>

      {/* Main Content Stage */}
      <div
        style={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          height: '100%',
          padding: `${isVertical ? 82 : 58}px ${pad}px 22px`,
          opacity: exitOpacity,
          zIndex: 2,
        }}
      >
        {/* Top Centered Kicker + Headline */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          {scene.kicker && (
            <div
              style={{
                opacity: enter,
                transform: `translateY(${interpolate(enter, [0, 1], [-10, 0])}px)`,
                padding: '5px 18px',
                borderRadius: 99,
                background: palette.accentSoft,
                border: `1.2px solid rgba(56, 189, 248, 0.35)`,
                color: palette.accent,
                fontSize: 14,
                fontWeight: 700,
              }}
            >
              {scene.kicker.slice(0, 32)}
            </div>
          )}

          {renderKineticHeadline(
            scene.headline,
            scene.highlightWord,
            frame,
            fps,
            palette,
            isVertical ? 42 : 46,
            true
          )}
        </div>

        {/* Semantic Motion Body */}
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '10px 0' }}>
          {scene.layout === 'title_hero' || scene.layout === 'ui_mockup' ? (
            customStyle?.heroVariant === 'claude_device' ? (
              <ClaudeDeviceHeroVisual
                scene={scene}
                brandTitle={brandTitle}
                frame={frame}
                fps={fps}
                palette={palette}
                isVertical={isVertical}
              />
            ) : (
              <TitleFollowVisual
                scene={scene}
                brandTitle={brandTitle}
                frame={frame}
                durationInFrames={durationInFrames}
                fps={fps}
                palette={palette}
                isVertical={isVertical}
              />
            )
          ) : scene.layout === 'mystery_grid' ? (
            <MysteryGridVisual
              scene={scene}
              frame={frame}
              durationInFrames={durationInFrames}
              fps={fps}
              palette={palette}
              isVertical={isVertical}
            />
          ) : scene.layout === 'audio_pulse' ? (
            <AudioPulseVisual frame={frame} fps={fps} palette={palette} />
          ) : scene.layout === 'free_unlock' ? (
            <FreeUnlockVisual
              scene={scene}
              frame={frame}
              fps={fps}
              palette={palette}
              isVertical={isVertical}
            />
          ) : scene.layout === 'receipt_ticket' ? (
            <ReceiptTicketVisual scene={scene} frame={frame} fps={fps} palette={palette} />
          ) : scene.layout === 'comment_box' ? (
            <CommentBoxVisual
              scene={scene}
              frame={frame}
              durationInFrames={durationInFrames}
              fps={fps}
              palette={palette}
              isVertical={isVertical}
            />
          ) : scene.layout === 'chat_delivery' ? (
            <ChatDeliveryVisual
              scene={scene}
              frame={frame}
              durationInFrames={durationInFrames}
              fps={fps}
              palette={palette}
              isVertical={isVertical}
            />
          ) : scene.layout === 'outro_heart' || scene.layout === 'closing_cta' ? (
            <OutroHeartVisual scene={scene} frame={frame} fps={fps} palette={palette} />
          ) : scene.layout === 'chart_bar' ? (
            <BarChartVisual
              scene={scene}
              frame={frame}
              fps={fps}
              palette={palette}
              isVertical={isVertical}
            />
          ) : scene.layout === 'chart_trend' ? (
            <TrendChartVisual
              scene={scene}
              frame={frame}
              fps={fps}
              palette={palette}
              isVertical={isVertical}
            />
          ) : scene.layout === 'flow_diagram' ? (
            <FlowDiagramVisual
              scene={scene}
              frame={frame}
              fps={fps}
              palette={palette}
              isVertical={isVertical}
            />
          ) : scene.layout === 'metric_highlight' ? (
            <div
              style={{
                width: '100%',
                maxWidth: isVertical ? '100%' : 760,
                padding: '28px 36px',
                borderRadius: 22,
                display: 'flex',
                flexDirection: isVertical ? 'column' : 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 24,
                opacity: enter,
                ...glassSurfaceStyle(palette, true),
              }}
            >
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 72, fontWeight: 800, color: palette.accent, lineHeight: 1 }}>
                  {scene.metricValue || '10x'}
                </div>
                {scene.metricLabel && (
                  <div style={{ fontSize: 16, fontWeight: 600, color: palette.textMuted, marginTop: 8 }}>
                    {scene.metricLabel}
                  </div>
                )}
              </div>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
                {(scene.bullets && scene.bullets.length > 0
                  ? scene.bullets
                  : [scene.subtext || scene.headline]
                )
                  .slice(0, 3)
                  .map((b, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '10px 16px',
                        borderRadius: 12,
                        background: 'rgba(255,255,255,0.05)',
                        border: `1px solid ${palette.border}`,
                        fontSize: 17,
                        fontWeight: 600,
                        color: palette.textPrimary,
                      }}
                    >
                      {`✓ ${b}`}
                    </div>
                  ))}
              </div>
            </div>
          ) : (
            /* feature_cards & step_timeline with dark glass check cards */
            <div
              style={{
                width: '100%',
                maxWidth: isVertical ? '100%' : 780,
                display: 'grid',
                gridTemplateColumns:
                  !isVertical && (scene.bullets || []).length > 1 ? 'repeat(2, minmax(0, 1fr))' : '1fr',
                gap: 14,
              }}
            >
              {(scene.bullets && scene.bullets.length > 0
                ? scene.bullets
                : [scene.subtext || scene.headline, scene.kicker || 'অটো-সিঙ্কড'].filter(Boolean)
              )
                .slice(0, 4)
                .map((bullet, idx) => {
                  const cardSpring = spring({
                    frame: Math.max(0, frame - idx * 3),
                    fps,
                    config: { damping: 14, stiffness: 150 },
                  });
                  return (
                    <div
                      key={`${scene.id}-b-${idx}`}
                      style={{
                        opacity: cardSpring,
                        transform: `translateY(${interpolate(cardSpring, [0, 1], [16, 0])}px)`,
                        padding: '18px 20px',
                        borderRadius: 18,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 14,
                        ...glassSurfaceStyle(palette, idx === 0),
                      }}
                    >
                      <span
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 8,
                          background: palette.accentSoft,
                          color: palette.accent,
                          fontSize: 15,
                          fontWeight: 800,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        ✓
                      </span>
                      <span style={{ fontSize: 18, fontWeight: 700, color: palette.textPrimary }}>
                        {bullet.slice(0, 42)}
                      </span>
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        {/* Bottom Dark Glass Subtitle Capsule */}
        <div style={{ display: 'flex', justifyContent: 'center', paddingBottom: 4 }}>
          {(scene.caption || scene.subtext) && (
            <div
              style={{
                opacity: enter,
                padding: isVertical ? '11px 22px' : '10px 26px',
                borderRadius: 14,
                background: palette.capsuleBg,
                border: `1.2px solid ${palette.border}`,
                color: palette.capsuleText,
                fontSize: isVertical ? 19 : 18,
                fontWeight: 600,
                lineHeight: 1.35,
                textAlign: 'center',
                maxWidth: isVertical ? '84%' : '76%',
                boxShadow: '0 10px 26px rgba(0, 0, 0, 0.35)',
              }}
            >
              {scene.caption || scene.subtext}
            </div>
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const MotionComposition: React.FC<{ storyboard: VideoStoryboard }> = ({
  storyboard,
}) => {
  const { fps, width, height, durationInFrames: totalCompFrames } = useVideoConfig();
  const isVertical = height > width;

  let currentStart = 0;
  const totalScenes = storyboard.scenes.length;

  return (
    <AbsoluteFill>
      {storyboard.audioUrl && <Audio src={storyboard.audioUrl} />}
      {storyboard.scenes.map((scene, idx) => {
        const isLast = idx === totalScenes - 1;
        const baseFrames = Math.max(18, Math.round(Math.max(1.0, scene.durationSec || 2.2) * fps));
        const remainingFrames = Math.max(baseFrames, totalCompFrames - currentStart);
        const durationInFrames = isLast ? remainingFrames : baseFrames;
        const from = currentStart;
        currentStart += durationInFrames;

        return (
          <Sequence key={scene.id} from={from} durationInFrames={durationInFrames}>
            <SceneView
              scene={scene}
              brandTitle={storyboard.title || 'Konekt Studio'}
              sceneIndex={idx}
              totalScenes={totalScenes}
              globalStartFrame={from}
              theme={storyboard.theme}
              customStyle={storyboard.customStyle}
              isVertical={isVertical}
            />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
