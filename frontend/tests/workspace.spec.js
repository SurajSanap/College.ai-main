import { expect, test } from '@playwright/test';

test('dashboard filters tools, switches themes and supports keyboard navigation', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your next move starts here.' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'porcelain');
  await expect(page.locator('#startup')).toBeHidden();
  await expect(page.getByRole('link', { name: 'Built by Suraj Sanap' })).toBeVisible();
  await page.getByRole('button', { name: 'Study', exact: true }).click();
  await expect(page.locator('.tool-card')).toHaveCount(2);
  await page.locator('summary', { hasText: 'Porcelain' }).click();
  await page.getByRole('button', { name: 'Doomsday' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'doomsday');
  await page.keyboard.press('Control+k');
  await page.getByRole('searchbox', { name: 'Find a tool' }).fill('pdf');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Ask your PDF' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Built by Suraj Sanap' })).toBeVisible();
  await page.getByLabel('Model', { exact: true }).selectOption('demo');
  await page.getByLabel('Or paste document text').fill('The observatory opens on Thursdays. Telescopes are available from 7 p.m.');
  await page.getByLabel('Your question').fill('When are telescopes available?');
  await page.getByRole('button', { name: 'Ask document' }).click();
  await expect(page.getByText('Demo result')).toBeVisible();
  await expect(page.getByText('Telescopes are available from 7 p.m.', { exact: false }).first()).toBeVisible();
});

test('ATS and Japanese interviews work without provider keys', async ({ page }) => {
  await page.goto('/#ats');
  await page.getByLabel('Or paste your resume').fill('Built a Python application');
  await page.getByLabel('Job description').fill('Python SQL');
  await page.getByRole('button', { name: 'Check match' }).click();
  await expect(page.getByText('50%', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'AI Interview' }).click();
  await page.getByLabel('Model', { exact: true }).selectOption('demo');
  await page.getByLabel('Role').fill('Software engineering intern');
  await page.getByLabel('Language').selectOption('ja-JP');
  await page.getByRole('button', { name: 'Start interview' }).click();
  await expect(page.getByText('面接を始めましょう。', { exact: false })).toBeVisible();
  await page.getByLabel('Your answer').fill('授業でアプリを作りました。');
  await page.getByRole('button', { name: 'Send answer' }).click();
  await expect(page.getByText('あなた自身の役割は何でしたか？', { exact: false })).toBeVisible();
});

test('career tools produce evidence from a PDF without loading a model', async ({ page }) => {
  const unexpected = [];
  await page.route(/\/api\/run|\/assets\/browser-ai\.worker-.*\.js/, (route) => {
    unexpected.push(route.request().url());
    return route.abort();
  });
  const project = 'Developed a real-time industrial safety monitoring system using Python and Streamlit.';
  const operators = `BT /F1 12 Tf 35 750 Td (EXPERIENCE) Tj 0 -24 Td (${project}) Tj 0 -24 Td (Designed LLM evals for a student research project.) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${operators.length} >>\nstream\n${operators}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return String(offset).padStart(10, '0');
  });
  const xref = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.map((value) => value + ' 00000 n ').join('\n')}\ntrailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const resume = { name: 'test-resume.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) };
  await page.goto('/#resume');
  await expect(page.getByLabel('Review method')).toHaveValue('review');
  await page.locator('input[type=file]').setInputFiles(resume);
  await page.getByLabel('Review focus').fill('Python engineer');
  await page.getByRole('button', { name: 'Review resume' }).click();
  const results = page.getByRole('region', { name: 'Results' });
  await expect(results.getByText(project, { exact: true })).toBeVisible();
  await expect(results.getByText(/Built a real-time industrial safety monitoring system.*Add one verified result/)).toBeVisible();
  await expect(results.getByText(/look for alerts evaluated, sites covered, or detection time/)).toBeVisible();
  await expect(results.getByRole('heading', { name: 'Connect a listed skill to a project' })).toBeVisible();

  await page.getByRole('link', { name: 'ATS Match' }).click();
  await expect(page.getByRole('heading', { name: 'ATS Match', exact: true })).toBeVisible();
  await page.locator('input[type=file]').setInputFiles(resume);
  await expect(page.getByText(resume.name, { exact: true })).toBeVisible();
  await page.getByLabel('Job description').fill([
    'About the team', 'We build applied AI. We use AWS across all our teams.',
    'Required qualifications', 'Python, model evaluation, and production deployments.',
    'Preferred qualifications', 'K8s.', 'Benefits', 'An Excel workshop.',
  ].join('\n'));
  await page.getByRole('button', { name: 'Check match' }).click();
  await expect(results.getByText('50%', { exact: true })).toBeVisible();
  await expect(results.getByText('2 of 4 detected job skills appear in your resume.')).toBeVisible();
  await results.getByText('Model evaluation', { exact: true }).click();
  await expect(results.getByText('Designed LLM evals for a student research project.')).toBeVisible();
  await expect(results.getByText('Production deployment', { exact: true })).toBeVisible();
  await expect(results.getByText('Kubernetes', { exact: true })).toBeVisible();
  await expect(results.getByText(/^(?:AWS|Excel|we|about)$/i)).toHaveCount(0);
  expect(unexpected).toEqual([]);
});

test('career coaching requires readable advice grounded in the current resume', async ({ page }) => {
  const resume = 'Built an incident dashboard in Python.';
  await page.route('**/api/models', (route) => route.fulfill({
    json: [{ id: 'openai', name: 'Configured model', model: 'test', provider: 'Test provider', available: true }],
  }));
  let answer = '{"work":"AWS","experience":["AWS","AWS","AWS","AWS","AWS"]';
  await page.route('**/api/run', (route) => route.fulfill({ json: { answer, model: 'test' } }));
  await page.goto('/#resume');
  await page.getByLabel('Review method').selectOption('openai');
  await page.getByLabel('Or paste your resume').fill(resume);
  const submit = page.getByRole('button', { name: 'Review resume' });
  const results = page.getByRole('region', { name: 'Results' });
  await submit.click();
  await expect(results.getByRole('status')).toContainText('Your browser completed the review.');
  await expect(results.getByText(resume, { exact: true })).toBeVisible();
  await expect(results.getByText('AWS', { exact: false })).toHaveCount(0);

  answer = `> ${resume}\n\nAdd who used the dashboard and the incident response time it improved, if measured.`;
  await submit.click();
  await expect(results.getByRole('heading', { name: 'Model coaching' })).toBeVisible();
  await expect(results.getByText('Add who used the dashboard', { exact: false })).toBeVisible();
});

test('mobile navigation and the local job tracker preserve status after reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: 'Job Tracker' }).click();
  await page.getByLabel('Company').fill('Orbital Labs');
  await page.getByLabel('Role').fill('Engineering intern');
  await page.getByRole('button', { name: 'Add application' }).click();
  await page.getByLabel('Status for Orbital Labs').selectOption('interviewed');
  await page.reload();
  await expect(page.getByLabel('Status for Orbital Labs')).toHaveValue('interviewed');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test('prompt templates can open directly in AI Lens', async ({ page }) => {
  await page.goto('/#prompts');
  await page.getByRole('link', { name: 'Open in AI Lens' }).first().click();
  await expect(page.getByLabel('Your question')).toHaveValue(/Summarize \[text\]/);
});

test('on-device mode is the default and sends the prompt to a browser worker', async ({ page }) => {
  await page.route('**/assets/browser-ai.worker-*.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `self.onmessage = ({ data }) => {
      if (data.type === 'prepare') return self.postMessage({ type: 'ready' });
      self.postMessage({ type: 'answer', answer: 'Browser reply to: ' + data.messages.at(-1).content });
    };`,
  }));
  await page.route('**/api/run', () => { throw new Error('On-device prompts must stay in the browser'); });
  await page.goto('/#lens');
  await expect(page.getByLabel('Model', { exact: true })).toHaveValue('browser');
  await page.getByLabel('Your question').fill('Why does the Moon change shape?');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Browser reply to: Why does the Moon change shape?')).toBeVisible();
});

test('model setup and its pending answer survive switching tools', async ({ page }) => {
  let complete;
  const release = new Promise((resolve) => { complete = resolve; });
  await page.route('**/test-setup', async (route) => { await release; await route.fulfill({ body: 'ready' }); });
  await page.route('**/assets/browser-ai.worker-*.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `self.onmessage = async ({ data }) => {
      if (data.type === 'prepare') {
        self.postMessage({ type: 'progress', value: 42 });
        await fetch('/test-setup');
        self.postMessage({ type: 'ready' });
      } else {
        self.postMessage({ type: 'answer', answer: 'The model is ready.' });
      }
    };`,
  }));
  const warnsBeforeLeaving = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  try {
    await page.goto('/#lens');
    await page.getByLabel('Your question').fill('Explain gravity.');
    await page.getByRole('button', { name: 'Send message' }).click();
    const progress = page.getByRole('progressbar', { name: 'Model download progress' });
    await expect(progress).toHaveAttribute('value', '42');
    expect(await warnsBeforeLeaving()).toBe(true);

    await page.getByRole('link', { name: 'Job Tracker' }).click();
    await expect(page.getByRole('heading', { name: 'Job Tracker' })).toBeVisible();
    await expect(progress).toHaveAttribute('value', '42');
    complete();
    await expect(progress).toBeHidden();
    expect(await warnsBeforeLeaving()).toBe(false);
    await page.getByRole('link', { name: 'AI Lens' }).click();
    await expect(page.getByText('The model is ready.')).toBeVisible();
  } finally {
    complete();
  }
});

test('interview streams a partial reply, supports interruption and exports feedback', async ({ page }) => {
  await page.route('**/assets/browser-ai.worker-*.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `let turn = 0;
    self.onmessage = ({ data }) => {
      if (data.type === 'prepare') return self.postMessage({ type: 'ready' });
      if (data.type === 'interrupt') return self.postMessage({ type: 'answer', answer: 'Canceled' });
      turn++;
      if (turn === 1) return self.postMessage({ type: 'chunk', text: 'Partial question…' });
      self.postMessage({ type: 'answer', answer: 'Describe your contribution to a project.' });
    };`,
  }));
  await page.goto('/#interview');
  await page.getByLabel('Role').fill('Software engineer');
  await page.getByRole('button', { name: 'Start interview' }).click();
  await expect(page.getByText('Partial question…')).toBeVisible();
  await page.getByRole('button', { name: 'Stop reply' }).click();
  await expect(page.getByText('Partial question…')).toBeHidden();
  await page.getByRole('button', { name: 'Start interview' }).click();
  await expect(page.getByText('Describe your contribution to a project.')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Feedback report' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('college-ai-interview.md');
  const stream = await file.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const report = Buffer.concat(chunks).toString('utf8');
  expect(report).toContain('Software engineer');
  expect(report).toContain('Describe your contribution to a project.');
  expect(report).not.toContain('Partial question');
});

test('hybrid PDF search displays the selected passage with a citation', async ({ page }) => {
  await page.route('**/assets/semantic.worker-*.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `self.onmessage = ({ data }) => self.postMessage({ type: 'result', vectors: data.texts.map((text, index) => index === 0 || text.includes('Saturn') ? [1, 0] : [0, 1]) });`,
  }));
  await page.goto('/#pdf');
  await page.getByLabel('Model', { exact: true }).selectOption('demo');
  await page.getByLabel('Passage search').selectOption('hybrid');
  await page.getByLabel('Or paste document text').fill('Botany notes. '.repeat(95) + ' Saturn has prominent rings.');
  await page.getByLabel('Your question').fill('Which world has bands?');
  await page.getByRole('button', { name: 'Ask document' }).click();
  await expect(page.getByText('Demo result')).toBeVisible();
  await expect(page.getByRole('log').locator('.markdown')).toContainText('[Pasted text]');
  await expect(page.getByRole('log').locator('.markdown')).toContainText('Saturn has prominent rings.');
});

test('AI Lens keeps the composer in place when a conversation scrolls', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/assets/browser-ai.worker-*.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `self.onmessage = ({ data }) => {
      if (data.type === 'prepare') return self.postMessage({ type: 'ready' });
      const answer = Array.from({ length: 45 }, (_, index) => 'Study example ' + (index + 1) + '.').join('\\n\\n');
      self.postMessage({ type: 'answer', answer });
    };`,
  }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#lens');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const composer = page.getByLabel('Your question');
  await composer.fill('Show me worked examples.');
  const start = await composer.boundingBox();
  await composer.press('Enter');
  const log = page.getByRole('log', { name: 'Message history' });
  await expect(log.getByText('Study example 45.')).toBeVisible();
  await expect.poll(() => log.evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop)).toBeLessThan(5);
  const after = await composer.boundingBox();
  expect(Math.abs(after.y - start.y)).toBeLessThan(5);
  const send = await page.getByRole('button', { name: 'Send message' }).boundingBox();
  const credit = await page.getByRole('link', { name: 'Built by Suraj Sanap' }).boundingBox();
  expect(send.y + send.height).toBeLessThan(credit.y);
  await log.evaluate((node) => { node.scrollTop = 0; });
  const latest = page.getByRole('button', { name: 'Latest message' });
  await expect(latest).toBeVisible();
  await latest.click();
  await expect(latest).toBeHidden();
  await expect.poll(() => log.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
});

test('memory and opt-in chat history survive reload, and a forgotten note is excluded', async ({ page }) => {
  await page.route('**/assets/browser-ai.worker-*.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `self.onmessage = ({ data }) => {
      if (data.type === 'prepare') return self.postMessage({ type: 'ready' });
      const raw = data.messages.at(-1).content;
      const notes = raw.startsWith('{') ? JSON.parse(raw).saved_notes : [];
      const answer = notes?.length ? 'Context used: ' + notes.join(', ') : 'No notes included.';
      self.postMessage({ type: 'answer', answer });
    };`,
  }));
  await page.goto('/#lens');
  const memory = page.locator('.memory-menu summary');
  const composer = page.getByLabel('Your question');
  const send = page.getByRole('button', { name: 'Send message' });
  await memory.click();
  await page.getByLabel('Keep this chat after reload').check();
  await memory.click();
  await composer.fill('Remember that I prefer worked examples');
  await send.click();
  await expect(page.getByText('Saved. You can review or forget the note under Memory.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Remember that I prefer worked examples')).toBeVisible();
  await composer.fill('Explain calculus.');
  await send.click();
  await expect(page.getByText('Context used: I prefer worked examples')).toBeVisible();
  await memory.click();
  await page.getByRole('button', { name: 'Forget note: I prefer worked examples' }).click();
  await memory.click();
  await composer.fill('Explain integration.');
  await send.click();
  await expect(page.getByText('No notes included.')).toBeVisible();
  await page.getByRole('button', { name: 'New chat' }).click();
  await page.reload();
  await expect(page.getByText('Start a conversation.')).toBeVisible();
});

test('saved notes reach an optional cloud model only after consent', async ({ page }) => {
  await page.route('**/assets/browser-ai.worker-*.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `self.onmessage = ({ data }) => {
      if (data.type === 'prepare') return self.postMessage({ type: 'ready' });
      const note = JSON.parse(data.messages.at(-1).content).saved_notes[0];
      self.postMessage({ type: 'answer', answer: 'On-device used: ' + note });
    };`,
  }));
  await page.route('**/api/models', (route) => route.fulfill({ json: [
    { id: 'openai', name: 'Cloud test model', model: 'test-model', provider: 'Test', available: true },
  ] }));
  const payloads = [];
  await page.route('**/api/run', (route) => {
    payloads.push(route.request().postData());
    return route.fulfill({ json: { answer: 'Cloud answer ' + payloads.length, model: 'test-model', sources: [] } });
  });
  await page.goto('/#lens');
  const memory = page.locator('.memory-menu summary');
  await memory.click();
  await page.getByLabel('Memory note').fill('Use Rust examples');
  await page.getByRole('button', { name: 'Save note' }).click();
  await memory.click();
  const composer = page.getByLabel('Your question');
  await composer.fill('What is a closure?');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('On-device used: Use Rust examples')).toBeVisible();
  await page.getByLabel('Model', { exact: true }).selectOption('openai');
  await composer.fill('What is a closure?');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Cloud answer 1')).toBeVisible();
  expect(payloads[0]).not.toContain('Use Rust examples');
  await memory.click();
  await page.getByLabel('Include saved notes with cloud models').check();
  await memory.click();
  await composer.fill('Can you give an example?');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Cloud answer 2')).toBeVisible();
  expect(payloads[1]).toContain('Use Rust examples');
});
