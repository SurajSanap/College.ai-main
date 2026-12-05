# Developing College.ai

Follow the [quick start](README.md#quick-start) to install dependencies. For frontend hot reload, run `python -m uvicorn backend.main:app --reload` from the repository root and `npm run dev` from `frontend` in a second terminal. Vite proxies `/api` to FastAPI. FastAPI serves the frontend from `frontend/dist` when a production build is present.

| Path | Responsibility |
| --- | --- |
| `frontend/src` | React workspace, theme tokens, tool forms, and browser-local application storage |
| `frontend/src/browser-tools.js` | Browser-only PDF parsing, passage retrieval, and ATS checks |
| `frontend/src/browser-ai.worker.js` | Lazy Transformers.js inference with a pinned open model |
| `backend/main.py` | Input validation, routing, and demo responses |
| `backend/documents.py` | Image and PDF validation, page-aware retrieval, and ATS scoring |
| `backend/providers.py` | Server-side Gemini and OpenAI adapters |
| `backend/catalog.py` | Codeforces and Crossref API adapters |

PDF and image uploads accept up to 8 MB. PDFs must have searchable text and at most 60 pages. Ask your PDF ranks excerpts by query term relevance and returns their source pages. ATS Match reports keyword overlap for editing purposes. For interviews, typed questions and answers work across supported browsers. Dictation and read-aloud depend on browser support and microphone permissions.

## Run the checks

With the Python environment active, run:

```sh
python -m unittest discover -s tests -v
cd frontend
npm ci
npm run build
npx playwright install chromium
npm test
```

The end-to-end suite starts FastAPI on port 8000 and uses the built frontend. Stop other services on that port, or keep the local College.ai server running to reuse it. Live AI calls require your own keys. The automated checks use demo mode and mock the provider and catalog responses.

For static hosting, run `npm run build:hosted` from `frontend` and serve `frontend/dist`. This build runs on-device AI, PDF tools, ATS, and the job tracker in the browser. It fetches the model and inference runtime from their package hosts and calls Crossref and Codeforces directly. Select the standard build with FastAPI for optional provider-backed image analysis.

## Theme art

The built-in ImageGen tool generated the original art in [frontend/public/themes](frontend/public/themes). The web assets are resized WebP versions.

- **Porcelain** — A sculptural ribbon of frosted opalescent glass and pearl ceramic on the right of a pale lavender studio. Periwinkle, lilac, and peach refract through the ribbon. Keep the left 43 percent near-white for navy text.
- **Endgame** — Photoreal widescreen alien terrain under a dark rocky planet and a radiant ultraviolet and magenta accretion ring. Keep the left 45 percent nearly black for UI copy. Use controlled highlights, dim haze, and subtle film grain.
- **Infinity War** — A wide golden and burnt amber spiral galaxy around a copper gas giant rising over a desert horizon. Keep the left 48 percent almost black and add fine glowing dust, warm haze, and film grain.
- **Doomsday** — A rocky moon over a jade and teal alien landscape with an emerald eclipse corona, meteor fragments, and fog. Keep the left 48 percent nearly black for white copy.

Each prompt requested an asymmetrical 21:9 hero with no text, watermarks, recognizable franchise imagery, characters, or logos.
