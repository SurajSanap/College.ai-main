# Developing College.ai

Follow the [quick start](README.md#quick-start) to install dependencies. For frontend hot reload, run `python -m uvicorn backend.main:app --reload` from the repository root and `npm run dev` from `frontend` in a second terminal. Vite proxies `/api` to FastAPI. FastAPI serves the frontend from `frontend/dist` when a production build is present.

| Path | Responsibility |
| --- | --- |
| `frontend/src` | React workspace, theme tokens, tool forms, and browser-local application storage |
| `frontend/src/browser-tools.js` | Browser-only PDF parsing, passage retrieval, and tool dispatch |
| `frontend/src/career-review.js` | Local resume edits, ATS skill coverage, and resume excerpts |
| `frontend/src/browser-ai.worker.js` | Lazy Transformers.js inference with a pinned open model |
| `backend/main.py` | Input validation, routing, and demo responses |
| `backend/documents.py` | Image and PDF validation and page-aware retrieval |
| `backend/career.py` | Server-side ATS scoring using the shared catalog |
| `backend/providers.py` | Server-side Gemini and OpenAI adapters |
| `backend/catalog.py` | Codeforces and Crossref API adapters |

PDF and image uploads accept up to 8 MB. PDF uploads support up to 60 total pages and up to 12 scanned pages per request. Choose English or Japanese for scanned text. The browser downloads the selected OCR language on first use and runs recognition locally. Page citations use the page's position in the uploaded document. For cloud PDF Q&A, the browser sends the retrieved excerpts and their page labels to the selected provider.

### PDF retrieval evaluation

The [citation set](frontend/evaluation/citation-examples.json) contains 15 questions over three short, synthetic English documents. A hit means a result points to a labeled source page. Run `npm run eval:retrieval` from `frontend` to reproduce the comparison with the pinned MiniLM encoder.

| Search | Top result | First three results | Mean reciprocal rank at 4 |
| --- | ---: | ---: | ---: |
| Keyword overlap | 8/15 | 12/15 | 0.678 |
| Keyword and MiniLM hybrid | 13/15 | 15/15 | 0.933 |

Hybrid search combines keyword and semantic ranks. It scores at most 160 candidate passages and downloads English embedding weights on first use. Keyword search remains the default because the evaluation covers a small English sample and keyword search has no model loading delay. This test measures retrieval and page labels. Answer accuracy and OCR quality are outside its measurements.

### Interview voice evaluation

The interview uses browser dictation, on-device text streaming, and optional read-aloud. English and Japanese use the selected browser speech locale. Press **Stop reply** to interrupt generation, or start dictation to stop active playback. The report download contains completed coaching turns and the user's answers. Browser dictation may use a speech service from the browser vendor.

[OpenAI Realtime](https://developers.openai.com/api/docs/guides/realtime-conversations) offers full-duplex audio over WebRTC, with voice-activity detection and support for interrupting playback. It would require provider credentials, send audio to the provider, and incur usage charges. The shipped turn-based approach keeps generated text on-device, works without credentials, and lets users review the dictation before submitting. The hosted voice provider comparison is based on published capabilities. Browser microphone behavior varies by platform.

### Coaching profiles

The browser and FastAPI share [six coaching profiles](frontend/src/coach-profiles.json). Each profile gives the selected model task-specific guidance and a worked example. AI Lens, PDF Q&A, and interviews can include relevant earlier turns. PDF follow-ups reuse the current document's extracted pages. Resume Analyzer and ATS Match use a browser-local review by default. The browser and API use the same [skill catalog](frontend/src/career-skills.json) for matching. A configured cloud model can add coaching to the local results.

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
