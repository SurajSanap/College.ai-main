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
