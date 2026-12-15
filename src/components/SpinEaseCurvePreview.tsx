import React, { useMemo } from 'react';
import { computeSpinVelocityProfile, type MagicSpinSettings } from '../studio/magicSpin';

interface SpinEaseCurvePreviewProps {
  settings: MagicSpinSettings;
  appearSec: number;
  disabled?: boolean;
}

const W = 240;
const H = 72;
const PAD_X = 4;
const PAD_TOP = 8;
const PAD_BOTTOM = 14;

/**
 * Small live graph of the spin's angular velocity over the appear: shows the ease-in and
 * ease-out shapes, the set speed, and (in 'stop' mode) the appear completion and total turn.
 */
export const SpinEaseCurvePreview: React.FC<SpinEaseCurvePreviewProps> = ({
  settings,
  appearSec,
  disabled = false,
}) => {
  const profile = useMemo(
    () => computeSpinVelocityProfile(settings, appearSec),
    [settings, appearSec],
  );
  const stop = settings.spinAfterAppear === 'stop';
  const vMax = Math.max(profile.peakDegPerSec, profile.setDegPerSec, 1e-6) * 1.08;
  const x = (t: number) => PAD_X + (t / profile.spanSec) * (W - PAD_X * 2);
  const y = (v: number) => PAD_TOP + (1 - v / vMax) * (H - PAD_TOP - PAD_BOTTOM);
  const baseY = y(0);

  const line = profile.samples
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.t).toFixed(1)},${y(p.degPerSec).toFixed(1)}`)
    .join(' ');
  const area = `${line} L${x(profile.spanSec).toFixed(1)},${baseY.toFixed(1)} L${x(0).toFixed(1)},${baseY.toFixed(1)} Z`;

  const easeInEnd = x(profile.easeInSec);
  const easeOutStart = x(profile.appearSec - profile.easeOutSec);
  const appearX = x(profile.appearSec);

  return (
    <div className={disabled ? 'opacity-45' : ''}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto rounded-md bg-[#11141b] border border-white/10"
        role="img"
        aria-label="回転速度の変化"
        data-testid="spin-ease-curve"
      >
        {/* Ease regions */}
        {profile.easeInSec > 0 && (
          <rect x={x(0)} y={PAD_TOP} width={easeInEnd - x(0)} height={baseY - PAD_TOP} fill="#38bdf8" opacity={0.1} />
        )}
        {stop && profile.easeOutSec > 0 && (
          <rect x={easeOutStart} y={PAD_TOP} width={appearX - easeOutStart} height={baseY - PAD_TOP} fill="#f472b6" opacity={0.1} />
        )}
        {/* Set speed */}
        <line x1={x(0)} x2={x(profile.spanSec)} y1={y(profile.setDegPerSec)} y2={y(profile.setDegPerSec)} stroke="#a1a1aa" strokeWidth={0.6} strokeDasharray="3 3" opacity={0.7} />
        {/* Velocity curve */}
        <path d={area} fill="#e5a93c" opacity={0.18} />
        <path d={line} fill="none" stroke="#e5a93c" strokeWidth={1.6} strokeLinejoin="round" />
        {/* Baseline + appear completion */}
        <line x1={x(0)} x2={x(profile.spanSec)} y1={baseY} y2={baseY} stroke="#52525b" strokeWidth={0.6} />
        {stop && (
          <line x1={appearX} x2={appearX} y1={PAD_TOP - 4} y2={baseY} stroke="#f4f4f5" strokeWidth={0.6} strokeDasharray="2 2" opacity={0.6} />
        )}
        <text x={x(0) + 1} y={H - 3} fontSize={7.5} fill="#38bdf8">開始</text>
        {stop ? (
          <text x={Math.min(appearX, W - 30) } y={H - 3} fontSize={7.5} fill="#f4f4f5" textAnchor="end">出現完了</text>
        ) : (
          <text x={W - PAD_X} y={H - 3} fontSize={7.5} fill="#a1a1aa" textAnchor="end">回り続ける →</text>
        )}
      </svg>
      <p className="mt-1 text-[10px] text-zinc-400 font-mono-tabular leading-relaxed">
        {stop && profile.totalDeg !== null
          ? `総回転 ${Math.round(profile.totalDeg)}°（速度×出現${profile.appearSec.toFixed(1)}秒）· 最高 ${Math.round(profile.peakDegPerSec)}°/秒`
          : `一定速度 ${Math.round(profile.setDegPerSec)}°/秒 · 点線＝設定速度`}
      </p>
    </div>
  );
};
