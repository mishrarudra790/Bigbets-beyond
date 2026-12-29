import { useSyncExternalStore } from 'react';
import { post } from './api';

/** The questions sent from this browser. Only the id and secret key of each are kept here; the text comes from the server. */
export interface Question { id: string; subject: string; message: string; createdAt: string; reply: string; repliedAt: string | null }
interface Kept { id: string; key: string; seen?: string }

const STORE = 'contact-questions';
const kept = (): Kept[] => { try { return JSON.parse(localStorage.getItem(STORE) ?? '[]'); } catch { return []; } };
const keep = (list: Kept[]) => { try { localStorage.setItem(STORE, JSON.stringify(list.slice(0, 20))); } catch { /* storage blocked: replies are not remembered */ } };

let state: { list: Question[]; unseen: Question[] } = { list: [], unseen: [] };
const listeners = new Set<() => void>();
function publish(list: Question[]) {
  const seen = new Map(kept().map((k) => [k.id, k.seen]));
  state = { list, unseen: list.filter((q) => q.reply && seen.get(q.id) !== q.repliedAt) };
  listeners.forEach((l) => l());
}

export async function refreshQuestions() {
  const items = kept().map(({ id, key }) => ({ id, key }));
  if (!items.length) return;
  try { publish(await post<Question[]>('/contact/replies', { items })); } catch { /* tried again at the next check */ }
}
export function addQuestion(id: string, key: string) {
  keep([{ id, key }, ...kept()]);
  return refreshQuestions();
}
export function markSeen() {
  const at = new Map(state.unseen.map((q) => [q.id, q.repliedAt ?? '']));
  keep(kept().map((k) => (at.has(k.id) ? { ...k, seen: at.get(k.id) } : k)));
  publish(state.list);
}
export const useQuestions = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
