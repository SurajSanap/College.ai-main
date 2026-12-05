import { readFile } from 'node:fs/promises';
import { createEncoder } from '../src/semantic-model.js';
import { rankPassages } from '../src/pdf-retrieval.js';

const data = JSON.parse(await readFile(new URL('./citation-examples.json', import.meta.url), 'utf8'));
const embed = await createEncoder();
const totals = { keyword: { hits1: 0, hits3: 0, reciprocal: 0 }, hybrid: { hits1: 0, hits3: 0, reciprocal: 0 } };
let count = 0;

for (const document of data) {
  const pages = document.pages.map((text, index) => ({ page: index + 1, text }));
  for (const example of document.questions) {
    count++;
    for (const [mode, model] of [['keyword', undefined], ['hybrid', embed]]) {
      const ranked = await rankPassages(pages, example.question, model);
      const first = ranked.findIndex(({ page }) => example.pages.includes(page));
      totals[mode].hits1 += Number(first === 0);
      totals[mode].hits3 += Number(first >= 0 && first < 3);
      totals[mode].reciprocal += first < 0 ? 0 : 1 / (first + 1);
    }
  }
}

const metrics = Object.fromEntries(Object.entries(totals).map(([mode, total]) => [mode, {
  'Hit@1': `${total.hits1}/${count}`,
  'Hit@3': `${total.hits3}/${count}`,
  'MRR@4': (total.reciprocal / count).toFixed(3),
}]));
console.table(metrics);
