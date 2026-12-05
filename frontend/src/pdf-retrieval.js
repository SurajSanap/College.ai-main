const stop = new Set('a an and are as at be by can do for from how i in is it of on or the to was were what when where which who why with you'.split(' '));
const japanese = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;

export function tokens(text) {
  const words = text.toLowerCase().match(/[\p{L}\p{N}_]+(?:\+\+|#|\.[\p{L}\p{N}_]+)?/gu) ?? [];
  return words.flatMap((word) => segmenter && japanese.test(word)
    ? Array.from(segmenter.segment(word)).filter((part) => part.isWordLike).map((part) => part.segment)
    : [word]).filter((term) => (term.length > 1 || term === 'r' || term === 'c' || japanese.test(term)) && !stop.has(term));
}

function excerpts(pages) {
  const items = [];
  for (const { page, text } of pages) {
    const words = text.trim().split(/\s+/);
    let excerpt = '';
    for (const word of words) {
      if (excerpt && excerpt.length + word.length >= 1_250) {
        items.push({ page, excerpt });
        const overlap = excerpt.slice(-180);
        excerpt = overlap.slice(overlap.indexOf(' ') + 1);
      }
      if (word.length > 1_250) {
        for (let start = 0; start < word.length; start += 1_050) items.push({ page, excerpt: word.slice(start, start + 1_250) });
      } else {
        excerpt = excerpt ? `${excerpt} ${word}` : word;
      }
    }
    if (excerpt) items.push({ page, excerpt });
  }
  return items;
}

export async function rankPassages(pages, question, embed) {
  const query = new Set(tokens(question));
  const ranked = excerpts(pages).map((item) => {
    const found = new Set(tokens(item.excerpt));
    return { ...item, lexical: [...query].filter((term) => found.has(term)).length };
  }).sort((left, right) => right.lexical - left.lexical);

  if (embed && ranked.length > 1) {
    // Keep strong keyword hits and sample the remaining document evenly.
    const candidates = ranked.length <= 160 ? ranked : [
      ...ranked.slice(0, 64),
      ...Array.from({ length: 96 }, (_, index) => ranked[64 + Math.floor(index * (ranked.length - 64) / 96)]),
    ];
    const [queryVector, ...vectors] = await embed([question, ...candidates.map((item) => item.excerpt)]);
    const semantic = candidates.map((item, index) => ({
      ...item,
      lexicalRank: item.lexical ? index + 1 : Infinity,
      similarity: vectors[index].reduce((sum, coordinate, dimension) => sum + coordinate * queryVector[dimension], 0),
    })).sort((left, right) => right.similarity - left.similarity);
    const fused = semantic.map((item, index) => ({ ...item, score: 0.55 / (10 + index + 1) + 0.45 / (10 + item.lexicalRank) }));
    return fused.sort((left, right) => right.score - left.score).slice(0, 4).map(({ page, excerpt }) => ({ page, excerpt }));
  }

  return ranked.slice(0, 4).map(({ page, excerpt }) => ({ page, excerpt }));
}
