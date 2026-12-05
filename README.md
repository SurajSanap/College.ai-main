# College.ai

College.ai is an open-source workspace for studying, research, interview practice, and job applications. It starts in **Porcelain**, a light theme, with **Endgame**, **Infinity War**, and **Doomsday** available in the theme picker. Press **Ctrl+K** or **⌘K** to open any tool.

[**Open College.ai on GitHub Pages**](https://surajsanap.github.io/College.ai-main/). The public app runs on-device tools in your browser without an API key. Use the FastAPI setup below for optional cloud models.

| Tool | What you can do |
| --- | --- |
| AI Lens | Chat in a scrollable conversation, save learning preferences, or attach an image with a configured cloud model. |
| Ask your PDF | Ask questions about a text PDF, an English or Japanese scan, or pasted text. Inspect page citations and try optional hybrid search for English text. |
| Resume Analyzer and ATS Match | Get edits tied to resume evidence and compare up to 30 recognized skills from a job posting. |
| AI Interview | Practice in English or Japanese with streaming on-device replies, interruptible speech controls, and a downloadable coaching report. |
| Job Tracker | Save applications and update their status in your browser. Export or import a JSON backup. |
| Contest Calendar | See upcoming Codeforces contests and open the contest pages for LeetCode, CodeChef, and GeeksforGeeks. |
| Project & Paper Lab | Generate project plans and search Crossref for real papers by DOI. |
| Prompt Library | Copy a sample prompt or open it directly in AI Lens. |

## Quick start

You need Python 3.12 and Node.js 22.12 or later on a supported LTS release.

If you already have a local checkout, run the setup commands from the repository root. For a fresh checkout, start here.

```sh
git clone https://github.com/SurajSanap/College.ai-main.git
cd College.ai-main
```

### Windows PowerShell

Run this once to install the dependencies, build the frontend, and start College.ai.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Push-Location frontend
npm.cmd ci
npm.cmd run build
Pop-Location
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

After setup, use just the last command from the repository root to start the app again. Press **Ctrl+C** in the terminal to stop it.

### macOS and Linux

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
cd frontend
npm ci
npm run build
cd ..
.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open [College.ai at localhost:8000](http://127.0.0.1:8000). If port 8000 is busy, change `--port 8000` to `--port 8001` and open [localhost:8001](http://127.0.0.1:8001).

## AI without an API key

**On-device AI** generates text with [Qwen 2.5 0.5B Instruct](https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct) in a browser worker. Your first request downloads about 520 MB of model files. You can switch tools while the download runs and return to your answer. Keep the browser tab open. The browser may warn you before closing or reloading it. Your browser can cache the model for later visits. Prompts and uploaded documents stay on the device in this mode. A small model is best for short questions and may miss details. Full image analysis uses a configured cloud model.

**Resume Analyzer** and **ATS Match** default to **Local evidence review**. The browser highlights resume evidence and suggests edits without a generative model download or API key. ATS Match recognizes common skill names and aliases, prioritizes explicit requirements, and lets you inspect resume excerpts for matched skills. The percentage is coverage of the recognized skills in the posting. If none are recognized, the tool asks you to review the requirements manually. A configured cloud model can provide additional coaching.

Choose **Demo mode** in the other AI tools to use sample replies. Research paper searches send the search text to Crossref and the contest calendar fetches Codeforces data.

## Chat and memory

Open **Memory** in AI Lens to add or forget a study preference or goal. You can also send a message like `Remember that I prefer worked examples`. Model-generated replies can use a small selection of your saved notes for context. Enable **Keep this chat after reload** to keep the latest 60 messages in this browser. **New chat** clears the transcript. You can remove saved notes separately in the memory menu.

Saved notes reach a configured cloud model only when you enable **Include saved notes with cloud models**. Choosing a cloud model sends the current request and selected turns from the open conversation. PDF follow-ups reuse context for the current document in the open tab.

## Live AI models

Cloud models are optional. The server owner can copy [`.env.example`](.env.example) to `.env` and set `GEMINI_API_KEY`, `OPENAI_API_KEY`, or both once. Restart FastAPI and the configured models appear in the picker for visitors. Gemini offers a free API tier subject to provider limits. ChatGPT and OpenAI API usage are billed separately. [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) · [OpenAI billing](https://help.openai.com/en/articles/8156167-invoice-dates-for-chatgpt-and-api-billing)

| Provider | Default model | Override |
| --- | --- | --- |
| Google | [Gemini 3.8 Flash](https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash) | `GEMINI_MODEL` |
| OpenAI | [GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol) | `OPENAI_MODEL` |
| OpenAI | [GPT-6.2 Astra](https://developers.openai.com/api/docs/models/gpt-6.2-astra) | `OPENAI_REASONING_MODEL` |

Keys stay on the server. Live requests send the task inputs to the selected provider. PDF files are processed for the current request and are never written to a shared index. The app is designed for local or trusted private use with provider keys. Public hosting with paid keys requires authenticated access and provider budgets. [Cloud Workspace milestone](https://github.com/SurajSanap/College.ai-main/milestone/4)

## Migrate from Streamlit

Job Tracker stores data per browser now. To migrate applications from a local Streamlit `jobs.db`, export your rows and import the JSON from the Job Tracker toolbar:

```sh
python scripts/export_legacy_jobs.py --database jobs.db --email you@example.com
```

Legacy accounts do not migrate. If you need the former source or demos, see the [Streamlit snapshot](https://github.com/SurajSanap/College.ai-main/tree/5cc9b1ef1894df526b50e11f8ed7cda713ba3f01) and [original interview demo](https://youtu.be/K2QHmboTf8o).

## Development and roadmap

See [Learn.md](Learn.md) for local development, test commands, upload limits, and artwork credits. Track upcoming work in [GitHub milestones](https://github.com/SurajSanap/College.ai-main/milestones) and see [CONTRIBUTION.md](CONTRIBUTION.md) to contribute.

College.ai participated in **GirlScript Summer of Code Ext 2024**. Thanks to the [contributors](https://github.com/SurajSanap/College.ai-main/graphs/contributors) who built it. [MIT License](LICENSE)
