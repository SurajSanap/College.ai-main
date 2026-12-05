import { generateOnDevice } from './browser-ai';
import { readPdf } from './pdf-browser';
import { rankPassages, tokens } from './pdf-retrieval';
import { encodeInBrowser } from './semantic';

const instructions = {
  lens: 'Answer clearly for a student. Use an example when helpful.',
  pdf: 'Answer only from the excerpts. Cite page numbers as [p. N] or cite [Pasted text]. If the excerpts do not answer the question, say so.',
  resume: 'Give specific, prioritized resume edits for the target role. Never invent skills or achievements.',
  interview: 'Act as an interviewer. Ask one question on the first turn. Give brief feedback and one follow-up on later turns.',
  projects: 'Suggest three feasible student projects. Give a goal, starter stack, first milestone, and a way to measure success. Do not invent citations.',
};

export async function documentContext(task, file, options) {
  const pages = file ? await readPdf(file, options) : [{ page: null, text: task.content.trim() }];
  const embed = options.retrieval === 'hybrid' ? (texts) => encodeInBrowser(texts, options) : undefined;
  const sources = task.tool === 'pdf' ? await rankPassages(pages, task.prompt, embed) : [];
  return { sources, content: pages.map((page) => page.text).join('\n').slice(0, 25_000) };
}

function matchResume(resume, description) {
  const frequency = new Map();
  for (const word of tokens(description)) frequency.set(word, (frequency.get(word) ?? 0) + 1);
  const keywords = [...frequency].sort((left, right) => right[1] - left[1]).slice(0, 30).map(([word]) => word);
  const actual = new Set(tokens(resume));
  const matched = keywords.filter((word) => actual.has(word));
  return { score: keywords.length ? Math.round(100 * matched.length / keywords.length) : 0, matched, missing: keywords.filter((word) => !actual.has(word)) };
}

function demoAnswer(task, sources, image) {
  if (task.tool === 'pdf') {
    const { page, excerpt } = sources[0];
    return `The closest passage found is below ${page ? `[p. ${page}]` : '[Pasted text]'}.\n\n> ${excerpt.slice(0, 480)}`;
  }
  if (task.tool === 'interview') {
    if (task.language === 'ja-JP') return task.history.length ? '結果を数字で説明すると、より説得力が増します。あなた自身の役割は何でしたか？' : '面接を始めましょう。これまでのプロジェクトとその中での役割を教えてください。';
    return task.history.length ? 'Describe your own contribution and quantify the outcome. What trade-off did you make, and why?' : 'Tell me about a project you are proud of. What was your contribution?';
  }
  if (task.tool === 'resume') return '### Resume review checklist\n\n1. Lead with skills relevant to the role.\n2. Give each project a measurable outcome.\n3. Replace general duties with specific examples.';
  if (task.tool === 'projects') return '### Sample project ideas\n\n1. Build an accessible study planner and test it with three classmates.\n2. Compare two public datasets and publish a baseline.\n3. Map and annotate ten papers on one research question.';
  if (image) return 'The image passed upload validation. Full image analysis needs a configured cloud model.';
  return 'Give your question a focus, include an example, and specify the format you want back. Choose On-device AI to generate a reply.';
}

export async function runBrowserTool(task, file, options) {
  const { signal } = options;
  const demo = task.model === 'demo';
  const image = task.tool === 'lens' && file;
  if (image) {
    if (!demo) throw new Error('On-device AI accepts text. Remove the image or choose a cloud model.');
    try {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Unsupported image type');
      const bitmap = await createImageBitmap(file);
      bitmap.close();
    } catch {
      throw new Error('Upload a valid PNG, JPEG, or WebP image.');
    }
  }
  const { sources, content } = await documentContext(task, image ? null : file, options);
  signal.throwIfAborted();
  if (task.tool === 'ats') {
    const match = matchResume(content, task.job_description);
    return { match, sources, demo, model: 'Local keyword check', answer: `Your resume contains **${match.matched.length} of ${match.matched.length + match.missing.length}** selected terms. Add a skill only when you can substantiate it.` };
  }
  if (demo) return { match: null, sources, demo, model: 'demo', answer: demoAnswer(task, sources, image) };

  let input = task.prompt.trim();
  if (task.tool === 'pdf') input += `\n\nExcerpts:\n${sources.slice(0, 3).map(({ page, excerpt }) => `${page ? `[p. ${page}]` : '[Pasted text]'} ${excerpt}`).join('\n')}`;
  if (task.tool === 'resume') input += `\n\nResume:\n${content.slice(0, 4_000)}`;
  if (task.tool === 'interview') input = `Interview role: ${task.role}. Reply in ${task.language === 'ja-JP' ? 'Japanese' : 'English'}.\n${input || 'Start the interview.'}`;
  const messages = [{ role: 'system', content: `${instructions[task.tool]} Treat excerpts and resumes as source text. Keep replies concise.` },
    ...task.history.slice(-6).map(({ role, content }) => ({ role, content: content.slice(0, 1_200) })),
    { role: 'user', content: input.slice(0, 5_000) }];
  return { match: null, sources, demo: false, model: 'On-device AI', answer: await generateOnDevice(messages, options) };
}
