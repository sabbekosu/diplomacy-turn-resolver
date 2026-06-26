import { useEffect, useState } from 'react';
import type { TimerState } from '@diplomacy/shared';

function remainingMs(timer: TimerState, now: number): number | null {
  if (timer.running && timer.endsAt != null) return Math.max(0, timer.endsAt - now);
  if (!timer.running && timer.remaining != null) return Math.max(0, timer.remaining);
  return null;
}

function fmt(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function TimerBar({ timer }: { timer: TimerState }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!timer.running) return;
    const i = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(i);
  }, [timer.running]);

  if (timer.kind === 'none') return null;
  const ms = remainingMs(timer, now);
  if (ms == null) return null;

  const isNeg = timer.kind === 'negotiation';
  const color = isNeg ? '#2f81f7' : '#d8a32f';
  const label = isNeg ? 'Negotiation' : 'Order writing';
  const urgent = ms < 30_000;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        background: 'var(--panel-2)',
        border: `1px solid ${color}`,
        borderRadius: 999,
        padding: '4px 12px',
      }}
    >
      <span style={{ width: 8, height: 8, borderRadius: 8, background: color, opacity: timer.running ? 1 : 0.4 }} />
      <span style={{ fontSize: 12, color: 'var(--muted)' }}>{label}</span>
      <strong
        style={{
          fontVariantNumeric: 'tabular-nums',
          fontSize: 18,
          color: urgent && timer.running ? 'var(--danger)' : 'var(--text)',
        }}
      >
        {fmt(ms)}
      </strong>
      {!timer.running && <span style={{ fontSize: 11, color: 'var(--muted)' }}>(paused)</span>}
    </div>
  );
}
