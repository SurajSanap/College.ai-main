import { readLocal, writeLocal } from './workspace.js';

export const maxNoteLength = 240;
export const maxNotes = 12;
const historyKey = 'lens-history';
const memoryKey = 'assistant-memory';

export function readMemory() {
  const value = readLocal(memoryKey, {});
  return {
    notes: Array.isArray(value.notes)
      ? value.notes.filter((note) => typeof note === 'string' && note.trim() && note.length <= maxNoteLength).slice(-maxNotes)
      : [],
    shareWithCloud: value.shareWithCloud === true,
    saveChat: value.saveChat === true,
  };
}

export function updateMemory(changes) {
  const next = { ...readMemory(), ...changes };
  if (!writeLocal(memoryKey, next)) throw new Error('Browser storage is unavailable.');
  return next;
}

export function rememberNote(text) {
  const note = text.replace(/\s+/g, ' ').trim();
  const memory = readMemory();
  if (!note || note.length > maxNoteLength) throw new Error(`Enter a note of at most ${maxNoteLength} characters.`);
  if (memory.notes.some((existing) => existing.toLowerCase() === note.toLowerCase())) return memory;
  if (memory.notes.length >= maxNotes) throw new Error('Memory is full. Remove a note to add another.');
  return updateMemory({ notes: [...memory.notes, note] });
}

export function readSavedChat() {
  const saved = readLocal(historyKey, []);
  if (!readMemory().saveChat || !Array.isArray(saved)) return [];
  return saved.filter((entry) => ['user', 'assistant'].includes(entry?.role) && typeof entry.text === 'string')
    .slice(-60).map(({ role, text, model, demo, kind, usedMemory }) => ({
      role, text: text.slice(0, 6_000), model: typeof model === 'string' ? model.slice(0, 60) : '',
      demo: demo === true, kind: kind === 'memory' ? kind : undefined, usedMemory: usedMemory === true,
    }));
}

export function saveLensChat(messages) {
  return writeLocal(historyKey, messages.slice(-60).map(({ role, text, model, demo, kind, usedMemory }) => ({
    role, text: text.slice(0, 6_000), model, demo, kind, usedMemory,
  })));
}
