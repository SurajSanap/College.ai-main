# College.ai

College.ai is an open-source workspace for studying, research, interview practice, and job applications. The Command Center has three cinematic themes: **Endgame**, **Infinity War**, and **Doomsday**. Press **Ctrl+K** or **⌘K** to open any tool.

| Tool | What you can do |
| --- | --- |
| AI Lens | Ask a question or attach a PNG, JPEG, or WebP image. |
| Ask your PDF | Ask questions about a searchable PDF or pasted text and inspect the retrieved passages. |
| Resume Analyzer and ATS Match | Get edit suggestions and compare a resume with up to 30 frequent terms from a job description. |
| AI Interview | Practice in English or Japanese. Compatible browsers support dictation and reading replies aloud. |
| Job Tracker | Save applications and update their status in your browser. Export or import a JSON backup. |
| Contest Calendar | See upcoming Codeforces contests and open the contest pages for LeetCode, CodeChef, and GeeksforGeeks. |
| Project & Paper Lab | Generate project plans and search Crossref for real papers by DOI. |
| Prompt Library | Copy a sample prompt or open it directly in AI Lens. |

## Quick start

You need Python 3.12 and Node.js 22.12 or later on a supported LTS release.

```sh
git clone https://github.com/SurajSanap/College.ai-main.git
cd College.ai-main
python -m venv .venv
```

Activate the environment with `.venv\Scripts\Activate.ps1` on Windows PowerShell or `source .venv/bin/activate` on macOS and Linux. Then run:

```sh
python -m pip install -r requirements.txt
cd frontend
npm ci
npm run build
cd ..
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open [College.ai](http://127.0.0.1:8000). Demo mode works without keys and labels its sample replies. ATS overlap and PDF passage ranking run locally. The contest feed and paper lookup require internet access.

## Live AI models

Copy [`.env.example`](.env.example) to `.env` at the repository root and set `GEMINI_API_KEY`, `OPENAI_API_KEY`, or both. Restart FastAPI and choose a model in a tool.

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
