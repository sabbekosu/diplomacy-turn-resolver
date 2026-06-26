import { useState } from 'react';
import { useGame } from '../net/game';
import { Button, Card, Centered, TextInput } from '../ui/kit';

const URL_CODE = new URLSearchParams(location.search).get('code')?.toUpperCase().slice(0, 4) ?? '';

export function Home() {
  const { send, connected, error, clearError } = useGame();
  const [name, setName] = useState('');
  const [code, setCode] = useState(URL_CODE);
  const [mode, setMode] = useState<'menu' | 'join'>(URL_CODE ? 'join' : 'menu');

  return (
    <Centered>
      <Card>
        <h1 style={{ margin: '0 0 4px' }}>Diplomacy</h1>
        <p style={{ color: 'var(--muted)', marginTop: 0 }}>Online turn resolver</p>

        <label style={{ fontSize: 13, color: 'var(--muted)' }}>Your name</label>
        <TextInput value={name} onChange={setName} placeholder="e.g. Talleyrand" maxLength={20} style={{ marginTop: 4 }} />

        {mode === 'menu' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16 }}>
            <Button onClick={() => name.trim() && send({ t: 'create', name })} disabled={!connected || !name.trim()}>
              Create a game (you are the game master)
            </Button>
            <Button variant="ghost" onClick={() => setMode('join')}>
              Join a game with a code
            </Button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16 }}>
            <TextInput
              value={code}
              onChange={(v) => setCode(v.toUpperCase())}
              placeholder="Game code (e.g. K7QF)"
              maxLength={4}
              autoCapitalize="characters"
              style={{ letterSpacing: 4, textTransform: 'uppercase', fontWeight: 700 }}
              onEnter={() => send({ t: 'join', code, name })}
            />
            <Button
              onClick={() => name.trim() && code.trim() && send({ t: 'join', code, name })}
              disabled={!connected || !name.trim() || code.length < 4}
            >
              Join game
            </Button>
            <Button variant="ghost" onClick={() => setMode('menu')}>
              Back
            </Button>
          </div>
        )}

        {!connected && (
          <p style={{ color: 'var(--muted)', marginTop: 14, fontSize: 13 }}>Connecting to server…</p>
        )}
        {error && (
          <p
            onClick={clearError}
            style={{ color: 'var(--danger)', marginTop: 14, fontSize: 13, cursor: 'pointer' }}
          >
            {error} (tap to dismiss)
          </p>
        )}
      </Card>
    </Centered>
  );
}
