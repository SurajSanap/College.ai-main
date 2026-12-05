import { generateOnDevice } from './browser-ai';

const instructions = {
  lens: 'Answer clearly for a student. Use an example when helpful.',
  pdf: 'Answer only from the excerpts. Cite page numbers as [p. N] or cite [Pasted text]. If the excerpts do not answer the question, say so.',
  resume: 'Give specific, prioritized resume edits for the target role. Never invent skills or achievements.',
  interview: 'Act as an interviewer. Ask one question on the first turn. Give brief feedback and one follow-up on later turns.',
  projects: 'Suggest three feasible student projects. Give a goal, starter stack, first milestone, and a way to measure success. Do not invent citations.',
};

const stop = new Set('a an and are as at be by can do for from how i in is it of on or the to was were what when where which who why with you'.split(' '));

function tokens(text) {
  return (text.toLowerCase().match(/[\p{L}\p{N}_]+(?:\+\+|#|\.[\p{L}\p{N}_]+)?/gu) ?? [])
    .filter((term) => (term.length > 1 || term === 'r' || term === 'c') && !stop.has(term));
}

let pdfLibrary;
async function readPdf(file, signal) {
  const { getDocument, GlobalWorkerOptions } = await (pdfLibrary ??= import('pdfjs-dist'));
  const { default: workerSrc } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  GlobalWorkerOptions.workerSrc = workerSrc;
  signal.throwIfAborted();
  const task = getDocument({ data: await file.arrayBuffer(), isEvalSupported: false, stopAtErrors: true });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 60) throw new Error('Upload a PDF with 60 pages or fewer.');
    const pages = [];
    for (let page = 1; page <= pdf.numPages; page++) {
      signal.throwIfAborted();
      const contents = await (await pdf.getPage(page)).getTextContent();
      const text = contents.items.map((item) => item.str ?? '').join(' ').replace(/\s+/g, ' ').trim().slice(0, 24_000);
      if (text) pages.push({ page, text });
    }
    if (!pages.length) throw new Error('This PDF has no searchable text. Use a text-based PDF or paste the content.');
    return pages;
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    if (error.name === 'PasswordException') throw new Error('Unlock the PDF before uploading it.');
    if (error.name === 'InvalidPDFException') throw new Error('The PDF could not be read. Try another PDF or paste its text.');
    throw error;
  } finally {
    await task.destroy();
  }
}

function passages(pages, prompt) {
  const query = new Set(tokens(prompt));
  const ranked = [];
  for (const { page, text } of pages) {
    const words = text.split(/\s+/);
    for (let start = 0; start < words.length; start += 130) {
      const excerpt = words.slice(start, start + 170).join(' ').slice(0, 1_400);
      const found = new Set(tokens(excerpt));
      const score = [...query].filter((term) => found.has(term)).length;
      ranked.push({ page, excerpt, score });
      if (start + 170 >= words.length) break;
    }
  }
  return ranked.sort((left, right) => right.score - left.score).slice(0, 4).map(({ page, excerpt }) => ({ page, excerpt }));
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
  const pages = file && !image ? await readPdf(file, signal) : [{ page: null, text: task.content.trim() }];
  const sources = task.tool === 'pdf' ? passages(pages, task.prompt) : [];
  const content = pages.map((page) => page.text).join('\n');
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
