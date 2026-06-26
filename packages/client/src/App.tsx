import { useEffect } from 'react';
import { useGame } from './net/game';
import { Home } from './screens/Home';
import { Lobby } from './screens/Lobby';
import { GameScreen } from './screens/GameScreen';

export function App() {
  const { identity, state, error, clearError } = useGame();

  // auto-dismiss transient errors while in a game
  useEffect(() => {
    if (error && identity) {
      const t = setTimeout(clearError, 3500);
      return () => clearTimeout(t);
    }
  }, [error, identity, clearError]);

  let screen;
  if (!identity || !state) screen = <Home />;
  else if (state.status === 'lobby') screen = <Lobby state={state} identity={identity} />;
  else screen = <GameScreen state={state} identity={identity} />;

  return (
    <>
      {screen}
      {error && identity && (
        <div
          onClick={clearError}
          style={{
            position: 'fixed',
            bottom: 16,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'var(--danger)',
            color: '#fff',
            padding: '10px 16px',
            borderRadius: 10,
            fontWeight: 600,
            zIndex: 50,
            boxShadow: '0 6px 24px rgba(0,0,0,0.4)',
          }}
        >
          {error}
        </div>
      )}
    </>
  );
}
