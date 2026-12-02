// In-memory Store: used on platforms without IndexedDB (native until the SQLite adapter lands).
import { zeroCost } from '../../../shared/cost';
import { emptyProgress, type Progress } from '../../../shared/progress';
import { DEFAULT_SETTINGS, type SessionRecord, type Settings, type Store, type TurnRecord, type UsageRecord } from './types';

export function createMemoryStore(): Store {
  let settings: Settings = DEFAULT_SETTINGS;
  let progress: Progress = emptyProgress();
  const sessions = new Map<string, SessionRecord>();
  const turns = new Map<string, TurnRecord>();
  const usage = new Map<string, UsageRecord>();
  return {
    async getSettings() {
      return settings;
    },
    async saveSettings(s) {
      settings = s;
    },
    async getProgress() {
      return progress;
    },
    async saveProgress(p) {
      progress = p;
    },
    async saveSession(s) {
      sessions.set(s.id, s);
    },
    async getSession(id) {
      return sessions.get(id);
    },
    async listSessions() {
      return [...sessions.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    },
    async deleteSession(id) {
      sessions.delete(id);
      for (const [k, t] of turns) if (t.sessionId === id) turns.delete(k);
    },
    async saveTurn(t) {
      turns.set(t.id, t);
    },
    async listTurns(sessionId) {
      return [...turns.values()].filter((t) => t.sessionId === sessionId).sort((a, b) => a.idx - b.idx);
    },
    async listAllTurns() {
      return [...turns.values()];
    },
    async getUsage(day) {
      return usage.get(day) ?? { day, cost: zeroCost() };
    },
    async saveUsage(u) {
      usage.set(u.day, u);
    },
    async listUsage() {
      return [...usage.values()].sort((a, b) => b.day.localeCompare(a.day));
    },
  };
}
