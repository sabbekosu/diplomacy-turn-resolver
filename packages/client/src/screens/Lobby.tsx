import { useEffect, useMemo, useState } from 'react';
import { POWERS, POWER_COLORS, POWER_LABEL, type GameState, type Power } from '@diplomacy/shared';
import { useGame, type Identity } from '../net/game';
import { Button, Card, TextInput } from '../ui/kit';
import { Qr } from '../ui/Qr';

const PUBLIC_ORIGIN_KEY = 'diplomacy.publicOrigin';
const BUILD_PUBLIC_ORIGIN = (import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined) ?? '';

export function Lobby({ state, identity }: { state: GameState; identity: Identity }) {
  const { send, leave } = useGame();
  const me = state.players.find((p) => p.id === identity.playerId);
  const isGM = !!me?.isGM;
  const claimedBy = (nation: Power) => state.players.find((p) => p.nation === nation);
  const [publicOriginInput, setPublicOriginInput] = useState(() => {
    const fromQuery = new URLSearchParams(location.search).get('publicOrigin') ?? '';
    return fromQuery || localStorage.getItem(PUBLIC_ORIGIN_KEY) || BUILD_PUBLIC_ORIGIN;
  });
  const originOverride = useMemo(() => normalizeOrigin(publicOriginInput), [publicOriginInput]);
  const needsPublicOrigin = isLocalOrigin(location.origin);
  const shareOrigin = originOverride || location.origin;
  const joinUrl = `${shareOrigin}/?code=${state.code}`;

  useEffect(() => {
    if (originOverride) localStorage.setItem(PUBLIC_ORIGIN_KEY, originOverride);
    else if (!publicOriginInput.trim()) localStorage.removeItem(PUBLIC_ORIGIN_KEY);
  }, [originOverride, publicOriginInput]);

  return (
    <div style={{ minHeight: '100%', padding: 16, maxWidth: 720, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <h1 style={{ margin: 0 }}>Lobby</h1>
        <div style={{ flex: 1 }} />
        <Button variant="ghost" onClick={leave}>
          Leave
        </Button>
      </div>

      <Card style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <div style={{ color: 'var(--muted)', fontSize: 12 }}>Game code</div>
          <div style={{ fontSize: 40, fontWeight: 800, letterSpacing: 6 }}>{state.code}</div>
        </div>
        <div style={{ flex: 1, minWidth: 160 }}>
          <div style={{ color: 'var(--muted)', fontSize: 12 }}>Share link</div>
          <code style={{ wordBreak: 'break-all', fontSize: 13 }}>{joinUrl}</code>
          <div style={{ color: 'var(--muted)', fontSize: 12, marginTop: 6 }}>Players: open the link or scan to join →</div>
          {needsPublicOrigin && isGM && (
            <div style={{ marginTop: 10 }}>
              <div style={{ color: 'var(--muted)', fontSize: 12, marginBottom: 4 }}>Public tunnel URL</div>
              <TextInput
                value={publicOriginInput}
                onChange={setPublicOriginInput}
                placeholder="https://your-tunnel.trycloudflare.com"
                style={{ fontSize: 13, padding: '8px 10px' }}
              />
              <div style={{ color: originOverride ? 'var(--muted)' : 'var(--danger)', fontSize: 12, marginTop: 4 }}>
                {originOverride
                  ? 'QR code is using this public URL.'
                  : 'Paste your Cloudflare Tunnel URL so phones do not scan localhost.'}
              </div>
            </div>
          )}
        </div>
        <Qr text={joinUrl} />
      </Card>

      <h3 style={{ marginBottom: 6 }}>Nations</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
        {POWERS.map((nation) => {
          const holder = claimedBy(nation);
          const mine = holder?.id === identity.playerId;
          const c = POWER_COLORS[nation];
          return (
            <div
              key={nation}
              style={{
                border: `2px solid ${c.main}`,
                background: mine ? c.main : 'var(--panel)',
                color: mine ? '#fff' : 'var(--text)',
                borderRadius: 12,
                padding: 12,
              }}
            >
              <div style={{ fontWeight: 700 }}>{POWER_LABEL[nation]}</div>
              <div style={{ fontSize: 13, color: mine ? 'rgba(255,255,255,0.85)' : 'var(--muted)', minHeight: 18 }}>
                {holder ? holder.name : 'Unclaimed'}
              </div>
              {!isGM && (
                <div style={{ marginTop: 8 }}>
                  {mine ? (
                    <Button variant="ghost" onClick={() => send({ t: 'release' })} style={{ padding: '6px 10px', minHeight: 0 }}>
                      Release
                    </Button>
                  ) : (
                    <Button
                      onClick={() => send({ t: 'claim', nation })}
                      disabled={!!holder}
                      style={{ padding: '6px 10px', minHeight: 0 }}
                    >
                      Claim
                    </Button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <h3 style={{ marginBottom: 6, marginTop: 18 }}>Players ({state.players.length})</h3>
      <Card style={{ padding: 12 }}>
        {state.players.map((p) => (
          <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0' }}>
            <span style={{ width: 8, height: 8, borderRadius: 8, background: p.connected ? 'var(--ok)' : 'var(--muted)' }} />
            <span style={{ fontWeight: 600 }}>{p.name}</span>
            {p.isGM && <span style={{ fontSize: 11, color: 'var(--accent)' }}>GM</span>}
            <div style={{ flex: 1 }} />
            {isGM ? (
              <select
                value={p.nation ?? ''}
                onChange={(e) => send({ t: 'assign', playerId: p.id, nation: (e.target.value || null) as Power | null })}
                disabled={p.isGM}
                style={{ background: 'var(--panel-2)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 8, padding: 6 }}
              >
                <option value="">— none —</option>
                {POWERS.map((n) => (
                  <option key={n} value={n}>
                    {POWER_LABEL[n]}
                  </option>
                ))}
              </select>
            ) : (
              <span style={{ color: 'var(--muted)' }}>{p.nation ? POWER_LABEL[p.nation] : 'spectator'}</span>
            )}
          </div>
        ))}
      </Card>

      {isGM ? (
        <div style={{ marginTop: 16 }}>
          <Button variant="ok" onClick={() => send({ t: 'startGame' })} style={{ width: '100%' }}>
            Start game
          </Button>
        </div>
      ) : (
        <p style={{ color: 'var(--muted)', marginTop: 16, textAlign: 'center' }}>
          Waiting for the game master to start…
        </p>
      )}
    </div>
  );
}

function normalizeOrigin(value: string): string {
  const raw = value.trim();
  if (!raw) return '';
  try {
    const url = new URL(raw.includes('://') ? raw : `https://${raw}`);
    return `${url.protocol}//${url.host}`;
  } catch {
    return '';
  }
}

function isLocalOrigin(origin: string): boolean {
  try {
    const host = new URL(origin).hostname;
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    );
  } catch {
    return false;
  }
}
