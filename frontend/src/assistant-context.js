import { tokens } from './pdf-retrieval.js';

export function relevantHistory(messages, query, { includeMemory = true } = {}) {
  const limit = 5;
  const transcript = messages.filter((message) => message.kind !== 'memory');
  const turns = [];
  for (let index = 0; index < transcript.length - 1; index++) {
    const question = transcript[index];
    const answer = transcript[index + 1];
    if (question.role === 'user' && answer.role === 'assistant') {
      if (includeMemory || !answer.usedMemory) turns.push([question, answer]);
      index++;
    }
  }
  const terms = new Set(tokens(query));
  const recent = turns.slice(-Math.min(limit, 3));
  const earlier = turns.slice(0, turns.length - recent.length)
    .map((turn, index) => ({
      turn, index, score: [...new Set(tokens(turn[0].text))].filter((word) => terms.has(word)).length,
    }))
    .sort((left, right) => right.score - left.score || right.index - left.index)
    .slice(0, limit - recent.length)
    .sort((left, right) => left.index - right.index);

  return [...earlier.map(({ turn }) => turn), ...recent].flat()
    .map(({ role, text }) => ({ role, content: text.slice(0, 1_600) }));
}

export function retrievalQuery(question, history) {
  const previous = history.findLast((message) => message.role === 'user');
  const refersBack = /\b(it|its|they|their|them|those|there|that)\b/i.test(question)
    || /^(and\b|what about\b|how about\b|tell me more\b|why[?.!\s]*$)/i.test(question.trim());
  return previous && refersBack ? `${question} ${previous.content.slice(0, 400)}` : question;
}

export function relevantNotes(notes, query) {
  const terms = new Set(tokens(query));
  return notes.map((note, index) => ({
    note, index, rank: [...new Set(tokens(note))].filter((word) => terms.has(word)).length,
  })).sort((left, right) => right.rank - left.rank || right.index - left.index)
    .slice(0, 5).map(({ note }) => note);
}
