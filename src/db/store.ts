import { Database } from 'bun:sqlite';
import type { Message, Session } from '../types.ts';

const DB_PATH = process.env.KINAGENT_DB || process.env.SKILLS_AGENT_DB || `${process.env.HOME}/.kinagent/db.sqlite`;

let db: Database;

export function initDB(): Database {
  if (db) return db;
  
  // Ensure directory exists
  const dir = DB_PATH.replace(/\/[^/]+$/, '');
  Bun.write(`${dir}/.keep`, '').catch(() => {});
  
  db = new Database(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
  
  db.exec(`
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      tool_calls TEXT,
      tool_call_id TEXT,
      is_error INTEGER DEFAULT 0,
      timestamp INTEGER NOT NULL,
      FOREIGN KEY (session_id) REFERENCES sessions(id)
    );
  `);
  
  db.exec(`
    CREATE TABLE IF NOT EXISTS permissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      tool_key TEXT NOT NULL,
      granted_at INTEGER NOT NULL,
      UNIQUE(session_id, tool_key)
    );
  `);
  
  return db;
}

export function createSession(name: string): Session {
  const db = initDB();
  const id = crypto.randomUUID();
  const now = Date.now();
  db.prepare('INSERT INTO sessions (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
    .run(id, name, now, now);
  return { id, name, createdAt: now, updatedAt: now };
}

export function getSessions(): Session[] {
  const db = initDB();
  const rows = db.query('SELECT * FROM sessions ORDER BY updated_at DESC').all() as any[];
  return rows.map(r => ({
    id: r.id,
    name: r.name,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export function getSession(id: string): Session | null {
  const db = initDB();
  const row = db.query('SELECT * FROM sessions WHERE id = ?').get(id) as any;
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function saveMessage(sessionId: string, msg: Message): void {
  const db = initDB();
  db.prepare(`
    INSERT INTO messages (id, session_id, role, content, tool_calls, tool_call_id, is_error, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    msg.id,
    sessionId,
    msg.role,
    msg.content,
    msg.toolCalls ? JSON.stringify(msg.toolCalls) : null,
    msg.toolCallId || null,
    msg.isError ? 1 : 0,
    msg.timestamp
  );
  
  db.prepare('UPDATE sessions SET updated_at = ? WHERE id = ?').run(Date.now(), sessionId);
}

export function loadMessages(sessionId: string): Message[] {
  const db = initDB();
  const rows = db.query('SELECT * FROM messages WHERE session_id = ? ORDER BY timestamp ASC').all(sessionId) as any[];
  return rows.map(r => ({
    id: r.id,
    role: r.role as Message['role'],
    content: r.content,
    toolCalls: r.tool_calls ? JSON.parse(r.tool_calls) : undefined,
    toolCallId: r.tool_call_id || undefined,
    isError: !!r.is_error,
    timestamp: r.timestamp,
  }));
}

export function grantPermission(sessionId: string, toolKey: string): void {
  const db = initDB();
  db.prepare(`
    INSERT OR REPLACE INTO permissions (session_id, tool_key, granted_at)
    VALUES (?, ?, ?)
  `).run(sessionId, toolKey, Date.now());
}

export function loadPermissions(sessionId: string): Set<string> {
  const db = initDB();
  const rows = db.query('SELECT tool_key FROM permissions WHERE session_id = ?').all(sessionId) as any[];
  return new Set(rows.map(r => r.tool_key));
}
