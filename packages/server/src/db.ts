import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { GameState } from '@diplomacy/shared';

const DB_PATH = process.env.DB_PATH ?? './data/diplomacy.sqlite';
mkdirSync(dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.exec(`
  CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    code TEXT,
    state TEXT,
    updated INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_games_code ON games(code);
  CREATE TABLE IF NOT EXISTS tokens (
    token TEXT PRIMARY KEY,
    game_id TEXT,
    player_id TEXT
  );
`);

const upsertGame = db.prepare(
  `INSERT INTO games (id, code, state, updated) VALUES (@id, @code, @state, @updated)
   ON CONFLICT(id) DO UPDATE SET state=@state, code=@code, updated=@updated`,
);
const selectGames = db.prepare(`SELECT state FROM games ORDER BY updated DESC`);
const insertToken = db.prepare(`INSERT OR REPLACE INTO tokens (token, game_id, player_id) VALUES (?, ?, ?)`);
const selectToken = db.prepare(`SELECT game_id, player_id FROM tokens WHERE token = ?`);
const deleteGameStmt = db.prepare(`DELETE FROM games WHERE id = ?`);
const deleteTokensStmt = db.prepare(`DELETE FROM tokens WHERE game_id = ?`);

export function persistGame(state: GameState): void {
  upsertGame.run({ id: state.id, code: state.code, state: JSON.stringify(state), updated: Date.now() });
}

export function loadAllGames(): GameState[] {
  return selectGames.all().map((r) => JSON.parse((r as { state: string }).state) as GameState);
}

export function persistToken(token: string, gameId: string, playerId: string): void {
  insertToken.run(token, gameId, playerId);
}

export function lookupToken(token: string): { gameId: string; playerId: string } | null {
  const row = selectToken.get(token) as { game_id: string; player_id: string } | undefined;
  return row ? { gameId: row.game_id, playerId: row.player_id } : null;
}

export function deleteGame(gameId: string): void {
  deleteGameStmt.run(gameId);
  deleteTokensStmt.run(gameId);
}
