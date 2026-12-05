import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, BriefcaseBusiness, CalendarDays, Check, Copy, Download, Plus, Trash2, Upload } from 'lucide-react';
import { readLocal, request, stagePrompt, writeLocal } from './workspace';

const stages = {
  saved: 'Saved', applied: 'Applied', testlink_received: 'Assessment', interviewed: 'Interview',
  offered: 'Offer', rejected: 'Rejected', accepted: 'Accepted',
};
const initialJob = { company: '', title: '', url: '', status: 'saved' };

function normalizeJob(value) {
  const company = typeof value?.company === 'string' ? value.company.trim().slice(0, 120) : '';
  const title = typeof value?.title === 'string' ? value.title.trim().slice(0, 120) : '';
  const url = String(value?.url ?? '').trim();
  if (!company || !title || !Object.hasOwn(stages, value.status) || url.length > 1000) return null;
  if (url && !/^https?:\/\//i.test(url)) return null;
  try {
    return { company, title, url: url ? new URL(url).href : '', status: value.status };
  } catch {
    return null;
  }
}

export function JobTracker() {
  const [jobs, setJobs] = useState(() => {
    const stored = readLocal('jobs', []);
    return Array.isArray(stored) ? stored.filter((job) => normalizeJob(job) && typeof job.id === 'string') : [];
  });
  const [draft, setDraft] = useState(initialJob);
  const [filter, setFilter] = useState('all');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const importer = useRef(null);
  const visible = jobs.filter((job) => filter === 'all' || job.status === filter);

  function save(next) {
    if (!writeLocal('jobs', next)) {
      setError('Browser storage is unavailable. Export your current list before leaving.');
      return false;
    }
    setJobs(next);
    setError('');
    return true;
  }

  function add(event) {
    event.preventDefault();
    setMessage('');
    const job = normalizeJob(draft);
    if (!job) {
      setError('Enter a company, a role, and an HTTP or HTTPS link if using one.');
      return;
    }
    if (job.url && jobs.some((entry) => entry.url === job.url)) {
      setError('An application already uses this link.');
      return;
    }
    if (save([{ ...job, id: crypto.randomUUID() }, ...jobs])) {
      setDraft(initialJob);
      setFilter('all');
      setMessage('Application added.');
    }
  }

  function exportJobs() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(jobs.map(({ id, ...job }) => job), null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'college-ai-applications.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importJobs(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setMessage('');
    try {
      if (file.size > 1_000_000) throw new Error('Import limit reached');
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) throw new Error('Expected a list');
      const entries = parsed.map(normalizeJob);
      if (entries.some((job) => !job)) throw new Error('Invalid application');
      const links = new Set(jobs.map((job) => job.url).filter(Boolean));
      const additions = [];
      for (const job of entries) {
        if (job.url && links.has(job.url)) continue;
        if (job.url) links.add(job.url);
        additions.push({ ...job, id: crypto.randomUUID() });
      }
      if (save([...additions, ...jobs])) {
        setFilter('all');
        setMessage(`Imported ${additions.length} application${additions.length === 1 ? '' : 's'}.`);
      }
    } catch {
      setError('Choose a valid College.ai applications JSON file under 1 MB.');
    }
  }

  return <div className="tool-layout job-layout">
    <form className="panel tool-form" onSubmit={add}>
      <div className="panel-heading"><h2>Add an application</h2></div>
      <label className="field">Company<input required maxLength={120} value={draft.company} onChange={(event) => setDraft({ ...draft, company: event.target.value })} /></label>
      <label className="field">Role<input required maxLength={120} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
      <label className="field">Job link (optional)<input type="url" maxLength={1000} value={draft.url} onChange={(event) => setDraft({ ...draft, url: event.target.value })} /></label>
      <label className="field">Status<select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })}>{Object.entries(stages).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <button className="button primary"><Plus size={17} /> Add application</button>
    </form>
    <section className="panel result-panel" aria-labelledby="applications-heading">
      <div className="panel-heading"><h2 id="applications-heading">Applications <span className="status-pill">{jobs.length}</span></h2><div className="form-actions"><button type="button" className="icon-button" title="Import applications" aria-label="Import applications" onClick={() => importer.current.click()}><Upload size={17} /></button><button type="button" className="icon-button" title="Export applications" aria-label="Export applications" onClick={exportJobs} disabled={!jobs.length}><Download size={17} /></button><input type="file" hidden accept=".json,application/json" aria-label="Applications JSON" ref={importer} onChange={importJobs} /></div></div>
      <p className="field-note">Saved in this browser. Export a copy to keep it or move to another device.</p>
      <label className="field">Filter by status<select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All statuses</option>{Object.entries(stages).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      {error && <p role="alert" className="form-error">{error}</p>}
      {message && <p className="field-note" role="status">{message}</p>}
      {visible.length ? <div className="job-list">{visible.map((job) => <article className="job-row" key={job.id}><div><h3>{job.title}</h3><p>{job.company} {job.url && <a href={job.url} target="_blank" rel="noreferrer" aria-label={`Open job listing for ${job.company}`}><ArrowUpRight size={15} /></a>}</p></div><select aria-label={`Status for ${job.company}`} value={job.status} onChange={(event) => {
        const status = event.target.value;
        if (save(jobs.map((entry) => entry.id === job.id ? { ...entry, status } : entry))) setMessage('Application updated.');
      }}>{Object.entries(stages).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select><button type="button" className="icon-button" aria-label={`Remove application for ${job.company}`} onClick={() => {
        if (window.confirm(`Remove the application for ${job.company}?`) && save(jobs.filter((entry) => entry.id !== job.id))) setMessage('Application removed.');
      }}><Trash2 size={16} /></button></article>)}</div> : <div className="empty-state"><span className="empty-icon"><BriefcaseBusiness size={25} /></span><p>{jobs.length ? 'No applications match this filter.' : 'Add your first application to start tracking.'}</p></div>}
    </section>
  </div>;
}

const contestSites = [
  { name: 'Codeforces', url: 'https://codeforces.com/contests' },
  { name: 'LeetCode', url: 'https://leetcode.com/contest/' },
  { name: 'CodeChef', url: 'https://www.codechef.com/contests' },
  { name: 'GeeksforGeeks', url: 'https://www.geeksforgeeks.org/events/' },
];

async function getContestFeed(backend, signal) {
  if (backend) return request('/api/contests', { signal });
  const data = await request('https://codeforces.com/api/contest.list?gym=false', { signal });
  if (data.status !== 'OK') throw new Error('Contest feed unavailable');
  const events = data.result.filter((item) => item.phase === 'BEFORE' && Number.isFinite(item.startTimeSeconds))
    .sort((first, second) => first.startTimeSeconds - second.startTimeSeconds).slice(0, 12)
    .map((item) => ({ name: item.name, starts: item.startTimeSeconds * 1000, duration: Math.round(item.durationSeconds / 60), url: `https://codeforces.com/contest/${Number(item.id)}` }));
  return { events, live: true };
}

export function ContestCalendar({ backend }) {
  const [feed, setFeed] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]);
    getContestFeed(backend, signal).then(setFeed).catch(() => {
      if (!controller.signal.aborted) setFeed({ live: false, events: [] });
    });
    return () => controller.abort();
  }, [backend, refresh]);
  return <div className="tool-layout">
    <section className="panel result-panel" aria-labelledby="contests-heading"><div className="panel-heading"><h2 id="contests-heading"><CalendarDays size={20} /> Upcoming on Codeforces</h2><span className="status-pill">{!feed ? 'Loading' : feed.live ? 'Live feed' : 'Feed unavailable'}</span></div>
      {!feed ? <p role="status">Fetching upcoming contests…</p> : !feed.live ? <div className="field"><p>The feed could not be reached. Check the platform directly or try again.</p><button className="button ghost" onClick={() => { setFeed(null); setRefresh(refresh + 1); }}>Retry feed</button></div> : feed.events.length ? <div className="result-list">{feed.events.map((event) => <a href={event.url} key={event.url} target="_blank" rel="noreferrer"><span><strong>{event.name}</strong><small>{dateFormat.format(new Date(event.starts))} · {event.duration} min</small></span><ArrowUpRight size={17} /></a>)}</div> : <p>No upcoming contests are listed yet.</p>}
    </section>
    <section className="panel result-panel" aria-labelledby="platforms-heading"><div className="panel-heading"><h2 id="platforms-heading">Contest platforms</h2></div><div className="result-list">{(feed?.platforms ?? contestSites).map((site) => <a key={site.name} href={site.url} target="_blank" rel="noreferrer"><strong>{site.name}</strong><ArrowUpRight size={17} /></a>)}</div></section>
  </div>;
}

const prompts = [
  ['Summarize a reading', 'Summarize [text] in five bullets. Separate the main claim from its supporting evidence and flag one uncertainty.'],
  ['Learn a concept', 'Explain [concept] for someone new to the subject. Give one worked example and a short self-check question.'],
  ['Create a practice quiz', 'Create six progressively harder questions about [topic]. Put the answer key after the questions and explain common mistakes.'],
  ['Critique an argument', 'Identify assumptions and missing evidence in [argument]. Give the strongest counterargument and suggest a revision.'],
  ['Plan a project', 'Turn [idea] into a one-week student project. Define a small deliverable, prerequisites, milestones, and success criteria.'],
  ['Improve a resume bullet', 'Rewrite [resume bullet] for [role]. Keep every claim factual and show where a measurable result would help.'],
];

export function PromptLibrary() {
  const [copied, setCopied] = useState('');
  const [error, setError] = useState('');
  return <>{error && <p role="alert" className="form-error">{error}</p>}<div className="prompt-grid">{prompts.map(([title, prompt]) => <section key={title} className="panel prompt-card"><h2>{title}</h2><p>{prompt}</p><div className="form-actions"><button type="button" className="button ghost" onClick={async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(title);
      setError('');
    } catch {
      setError('Clipboard access is unavailable. You can select and copy the prompt text.');
    }
  }}>{copied === title ? <Check size={15} /> : <Copy size={15} />}{copied === title ? 'Copied' : 'Copy'}</button><a className="button ghost" href="#lens" onClick={() => stagePrompt(prompt)}>Open in AI Lens <ArrowUpRight size={15} /></a></div></section>)}</div></>;
}
