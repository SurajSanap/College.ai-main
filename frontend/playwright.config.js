import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  use: {
    baseURL: 'http://127.0.0.1:8000',
    launchOptions: process.env.BROWSER_BIN ? { executablePath: process.env.BROWSER_BIN } : {},
  },
  webServer: {
    command: `"${process.env.PYTHON_BIN || 'python'}" -m uvicorn backend.main:app --port 8000`,
    cwd: '..',
    url: 'http://127.0.0.1:8000/api/health',
    reuseExistingServer: !process.env.CI,
  },
});
