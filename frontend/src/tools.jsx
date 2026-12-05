import React, { useEffect, useId, useRef, useState } from 'react';
import { BookOpen, Cpu, Download, FileUp, LoaderCircle, Mic, RotateCcw, Sparkles, Volume2, X } from 'lucide-react';
import Markdown from 'react-markdown';
import { consumePrompt, readLocal, request, writeLocal } from './workspace';
import { documentContext, runBrowserTool } from './browser-tools';
import { downloadInterviewReport } from './interview-report';

const documentTools = ['pdf', 'resume', 'ats'];
const conversationTools = ['lens', 'interview'];
const maxFile = 8 * 1024 * 1024;

export function AiTool({ tool, models, backend, active }) {
  const [preferred, setPreferred] = useState(() => readLocal('engine', 'browser'));
  const [prompt, setPrompt] = useState('');
  const [content, setContent] = useState('');
  const [description, setDescription] = useState('');
  const [role, setRole] = useState('');
  const [language, setLanguage] = useState('en-US');
  const [file, setFile] = useState(null);
  const [history, setHistory] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [listening, setListening] = useState(false);
  const [dictationDraft, setDictationDraft] = useState('');
  const [spokenReplies, setSpokenReplies] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [streamed, setStreamed] = useState('');
  const [retrieval, setRetrieval] = useState('keyword');
  const [ocrLanguage, setOcrLanguage] = useState('eng');
  const speech = useRef(null);
  const playback = useRef(null);
  const isActive = useRef(active);
  const pending = useRef(null);
  const input = useRef(null);
  const attachmentId = useId();
  const model = models.find((item) => item.id === preferred && item.available) ?? models.find((item) => item.available);
  const local = model.id === 'browser' || model.id === 'demo';
  const isDocument = documentTools.includes(tool.id);
  const isConversation = conversationTools.includes(tool.id);
  const interview = tool.id === 'interview';
  const started = interview && history.length > 0;
  const vision = tool.id === 'lens';
  const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;

  useEffect(() => {
    return () => {
      pending.current?.abort();
      speech.current?.abort();
      if (interview) window.speechSynthesis?.cancel();
    };
  }, [interview]);

  useEffect(() => {
    isActive.current = active;
    if (active && tool.id === 'lens') {
      const staged = consumePrompt();
      if (staged) setPrompt(staged);
    }
    if (!active && interview) {
      speech.current?.abort();
      stopPlayback();
    }
  }, [active, interview, tool.id]);

  async function submit(event) {
    event.preventDefault();
    setError('');
    if ((vision || tool.id === 'pdf' || tool.id === 'projects' || started) && !prompt.trim()) {
      setError('Enter a question or topic to continue.');
      return;
    }
    if (isDocument && !file && !content.trim()) {
      setError('Upload a PDF or paste your text.');
      return;
    }
    if (vision && file && model.id === 'browser') {
      setError('On-device AI accepts text. Remove the image or choose a cloud model.');
      return;
    }
    if (interview && !role.trim()) {
      setError('Enter an interview role.');
      return;
    }
    if (tool.id === 'ats' && !description.trim()) {
      setError('Paste the job description to calculate a match.');
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setProgress(null);
    setStreamed('');
    if (interview) stopPlayback();
    const messages = history.slice(-12).map(({ role: messageRole, text }) => ({ role: messageRole, content: text.slice(0, 4000) }));
    const task = {
      tool: tool.id, model: model.id, prompt, content, job_description: description, role, language, history: messages,
    };
    try {
      const options = { signal: controller.signal, onProgress: setProgress, retrieval, ocrLanguage };
      if (interview) options.onChunk = (text) => setStreamed((received) => received + text);
      let reply;
      if (local) {
        reply = await runBrowserTool(task, file, options);
      } else {
        const form = new FormData();
        if (isDocument) {
          const extracted = await documentContext(task, file, options);
          task.content = tool.id === 'pdf' ? '' : extracted.content;
          task.retrieved_sources = extracted.sources;
        } else if (file) {
          form.set('file', file);
        }
        controller.signal.throwIfAborted();
        form.set('payload', JSON.stringify(task));
        reply = await request('/api/run', { method: 'POST', body: form, signal: controller.signal });
      }
      if (isConversation) {
        setHistory((previous) => [...previous, { role: 'user', text: prompt.trim() || `Start an interview for ${role.trim()}` }, { role: 'assistant', text: reply.answer, model: reply.model, demo: reply.demo }]);
        setPrompt('');
        if (interview && spokenReplies && isActive.current) speak(reply.answer);
      } else {
        setResult(reply);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message);
    } finally {
      if (!controller.signal.aborted) { setBusy(false); setProgress(null); setStreamed(''); pending.current = null; }
    }
  }

  function dictate() {
    if (listening) {
      speech.current?.stop();
      return;
    }
    if (busy) cancelTurn();
    stopPlayback();
    setError('');
    const recognition = new Recognition();
    recognition.lang = language;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      const final = [];
      const interim = [];
      for (let index = event.resultIndex; index < event.results.length; index++) {
        const result = event.results[index];
        (result.isFinal ? final : interim).push(result[0].transcript);
      }
      if (final.length) setPrompt((current) => `${current} ${final.join(' ')}`.trim().slice(0, 4000));
      setDictationDraft(interim.join(' '));
    };
    recognition.onend = () => { setListening(false); setDictationDraft(''); };
    recognition.onerror = (event) => {
      setListening(false);
      if (event.error !== 'aborted') setError('Speech recognition could not start. Check microphone permissions or type your response.');
    };
    speech.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      setError('Speech recognition is unavailable in this browser session. You can type your response.');
    }
  }

  function speak(text) {
    if (!window.speechSynthesis) return;
    stopPlayback();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language;
    playback.current = utterance;
    setSpeaking(true);
    utterance.onend = utterance.onerror = () => {
      if (playback.current === utterance) { playback.current = null; setSpeaking(false); }
    };
    window.speechSynthesis.speak(utterance);
  }

  function stopPlayback() {
    if (!playback.current) return;
    playback.current = null;
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }

  function cancelTurn() {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setProgress(null);
    setStreamed('');
  }

  function resetConversation() {
    speech.current?.abort();
    if (interview) stopPlayback();
    setPrompt('');
    setHistory([]);
    setError('');
  }

  if (!active) return null;

  return <>
    <div className="tool-layout">
      <form className="panel tool-form" onSubmit={submit}>
        <div className="panel-heading"><h2>{interview ? 'Interview setup' : 'Your input'}</h2>{isConversation && history.length > 0 && <button className="button small ghost" type="button" onClick={resetConversation} disabled={busy}><RotateCcw size={15} /> Reset</button>}</div>
        <label className="field">Model<select aria-label="Model" value={model.id} onChange={(event) => { setPreferred(event.target.value); writeLocal('engine', event.target.value); }} disabled={busy}>
          {models.map((item) => <option key={item.id} value={item.id} disabled={!item.available}>{item.name}{item.model && item.id !== 'demo' ? ` · ${item.model}` : ''}{!item.available ? ' (unsupported here)' : ''}</option>)}
        </select></label>
        {model.id === 'browser' ? <p className="engine-note"><Cpu size={16} aria-hidden="true" /><span>{tool.id === 'ats' ? 'This keyword check runs instantly in your browser.' : <>No account or key. The first run downloads about 520 MB. Prompts and documents stay on this device.{vision && ' On-device AI accepts text.'}</>}</span></p> : model.id === 'demo' ? <p className="field-note">Demo mode uses local checks and sample replies with no model download.</p> : <p className="field-note">Inputs for this run go to {model.provider} for processing.</p>}
        {(isDocument || (vision && (model.id !== 'browser' || file))) && <div className="upload-field">
          <input className="visually-hidden" type="file" id={attachmentId} ref={input} accept={vision ? 'image/png,image/jpeg,image/webp' : 'application/pdf,.pdf'} onChange={(event) => {
            const selected = event.target.files[0];
            if (!selected) return;
            if (selected.size > maxFile) {
              setError('The file limit is 8 MB.');
              event.target.value = '';
              setFile(null);
              return;
            }
            setFile(selected);
            setError('');
          }} disabled={busy} />
          <label htmlFor={attachmentId} className="drop-label"><FileUp size={21} /><span><strong>{file?.name ?? (vision ? 'Attach an image (optional)' : 'Upload a PDF')}</strong><small>{vision ? 'PNG, JPEG, or WebP' : 'PDF, up to 60 pages or 12 scanned pages'} · 8 MB max</small></span></label>
          {file && <button type="button" className="icon-button clear-file" aria-label="Remove attachment" disabled={busy} onClick={() => { input.current.value = ''; setFile(null); }}><X size={16} /></button>}
        </div>}
        {isDocument && file && <label className="field">Scanned text language<select value={ocrLanguage} onChange={(event) => setOcrLanguage(event.target.value)} disabled={busy}><option value="eng">English</option><option value="jpn">Japanese</option></select></label>}
        {tool.id === 'pdf' && <label className="field">Passage search<select value={retrieval} onChange={(event) => setRetrieval(event.target.value)} disabled={busy}><option value="keyword">Keyword search</option><option value="hybrid">Hybrid search (English, downloads a model)</option></select></label>}
        {isDocument && !file && <label className="field">{tool.id === 'pdf' ? 'Or paste document text' : 'Or paste your resume'}<textarea rows={4} maxLength={25_000} value={content} onChange={(event) => setContent(event.target.value)} placeholder="Paste your text here…" /></label>}
        {tool.id === 'ats' && <label className="field">Job description<textarea rows={5} required maxLength={10_000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Paste the full job description…" /></label>}
        {interview && <><label className="field">Role<input required maxLength={140} value={role} onChange={(event) => setRole(event.target.value)} disabled={busy || started} placeholder="e.g. Frontend engineering intern" /></label><label className="field">Language<select value={language} onChange={(event) => setLanguage(event.target.value)} disabled={busy || started}><option value="en-US">English</option><option value="ja-JP">Japanese</option></select></label></>}
        {tool.id !== 'ats' && (!interview || started) && <label className="field">{started ? 'Your answer' : tool.id === 'projects' ? 'Research topic' : tool.id === 'resume' ? 'Review focus' : 'Your question'}<textarea rows={started ? 5 : 4} maxLength={4000} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder={started ? 'Type or dictate your response…' : tool.placeholder} /></label>}
        {started && !Recognition && <p className="field-note">Voice input is unavailable in this browser. You can type your reply.</p>}
        {interview && window.speechSynthesis && <label className="interview-option"><input type="checkbox" checked={spokenReplies} onChange={(event) => { setSpokenReplies(event.target.checked); if (!event.target.checked) stopPlayback(); }} /> Read replies aloud</label>}
        {started && Recognition && <p className="field-note">Dictation uses your browser’s speech service. Review the text before sending it.</p>}
        {dictationDraft && <p aria-hidden="true" className="field-note">{dictationDraft}</p>}
        <div className="form-actions"><button type="submit" className="button primary" disabled={busy || listening}>{busy ? <LoaderCircle className="spin" size={17} /> : <Sparkles size={17} />}{busy ? 'Working…' : started ? 'Send answer' : tool.action}</button>{busy && <button type="button" className="button ghost" onClick={cancelTurn}>{interview ? 'Stop reply' : 'Cancel'}</button>}{started && Recognition && <button type="button" className="button ghost" onClick={dictate}><Mic size={16} />{listening ? 'Stop listening' : busy || speaking ? 'Interrupt and dictate' : 'Dictate'}</button>}{speaking && <button type="button" className="button ghost" onClick={stopPlayback}>Stop audio</button>}</div>
        {progress && <p role="status" className="field-note">{progress.message}</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
      </form>
      <section className="panel result-panel" aria-label={isConversation ? 'Conversation' : 'Results'} aria-busy={busy}>
        <div className="panel-heading"><h2>{isConversation ? 'Conversation' : 'Results'}</h2>{result && <span className="status-pill">{result.demo ? 'Demo result' : result.model}</span>}{started && <button type="button" className="button small ghost" onClick={() => downloadInterviewReport({ role, language, history })}><Download size={15} /> Feedback report</button>}</div>
        <div role="log" aria-live="polite" className="output-area">
          {history.length > 0 ? history.map((message, index) => <article className={`message message-${message.role}`} key={index}>
            <div className="message-meta"><strong>{message.role === 'user' ? 'You' : message.demo ? 'Demo reply' : message.model}</strong>{interview && message.role === 'assistant' && window.speechSynthesis && <button type="button" className="icon-button" aria-label="Read response out loud" onClick={() => speak(message.text)}><Volume2 size={16} /></button>}</div>
            {message.role === 'user' ? <p className="user-message">{message.text}</p> : <Answer text={message.text} />}
          </article>) : result ? <Results result={result} /> : !streamed && <div className="empty-state"><span className="empty-icon"><tool.icon size={27} /></span><p>{busy ? 'Working on your request…' : isConversation ? 'Your conversation will appear here.' : 'Your results will appear here.'}</p></div>}
          {streamed && <article className="message message-assistant" aria-live="off"><div className="message-meta"><strong>On-device AI</strong></div><p className="user-message">{streamed}</p></article>}
        </div>
      </section>
    </div>
    {tool.id === 'projects' && <PaperSearch topic={prompt} backend={backend} />}
  </>;
}

function Answer({ text }) {
  return <div className="markdown"><Markdown skipHtml disallowedElements={['img']}>{text}</Markdown></div>;
}

function Results({ result }) {
  return <>
    {result.match && <div className="match-score"><strong>{result.match.score}%</strong><div><b>Keyword overlap</b><p>Up to 30 frequent job-description terms.</p></div></div>}
    <Answer text={result.answer} />
    {result.match && <div className="keyword-groups">{[['Matched terms', result.match.matched], ['Missing terms', result.match.missing]].map(([title, words]) => <div key={title}><h3>{title}</h3><div className="chips">{words.length ? words.map((word) => <span className="status-pill" key={word}>{word}</span>) : <span>None</span>}</div></div>)}</div>}
    {result.sources.length > 0 && <section className="source-list"><h3>Retrieved passages</h3>{result.sources.map((source, index) => <details key={index}><summary>{source.page ? `Page ${source.page}` : 'Pasted text'} <span>· Passage {index + 1}</span></summary><p>{source.excerpt}</p></details>)}</section>}
  </>;
}

function PaperSearch({ topic, backend }) {
  const [query, setQuery] = useState(null);
  const [papers, setPapers] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function search(event) {
    event.preventDefault();
    const text = (query ?? topic).trim();
    if (text.length < 2) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    setPapers(null);
    try {
      const query = text.slice(0, 160);
      if (backend) {
        setPapers(await request(`/api/papers?q=${encodeURIComponent(query)}`, { signal: controller.signal }));
      } else {
        const params = new URLSearchParams({ 'query.bibliographic': query, rows: '6', select: 'DOI,title,published,container-title' });
        const { message } = await request(`https://api.crossref.org/works?${params}`, { signal: controller.signal });
        setPapers(message.items.filter((item) => item.title?.[0] && item.DOI?.startsWith('10.')).map((item) => ({
          title: item.title[0], doi: item.DOI, venue: item['container-title']?.[0], year: item.published?.['date-parts']?.[0]?.[0],
        })));
      }
    } catch {
      if (!controller.signal.aborted) setError('Paper search is temporarily unavailable. Try again in a moment.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <section className="panel paper-panel" aria-labelledby="papers-heading"><div className="panel-heading"><h2 id="papers-heading"><BookOpen size={19} /> Research papers</h2><span className="status-pill">Crossref</span></div>
    <form className="inline-form" onSubmit={search}><label className="field">Search by title or topic<input value={query ?? topic.slice(0, 160)} onChange={(event) => setQuery(event.target.value)} minLength={2} maxLength={160} required /></label><button className="button primary" disabled={busy}>{busy ? 'Searching…' : 'Find papers'}</button></form>
    {error && <p role="alert" className="form-error">{error}</p>}
    {papers && <div className="result-list" aria-live="polite">{papers.length ? papers.map((paper) => <a key={paper.doi} href={`https://doi.org/${encodeURI(paper.doi)}`} target="_blank" rel="noreferrer"><span><strong>{paper.title}</strong><small>{[paper.venue, paper.year].filter(Boolean).join(' · ') || paper.doi}</small></span></a>) : <p>No papers found for that search.</p>}</div>}
  </section>;
}
