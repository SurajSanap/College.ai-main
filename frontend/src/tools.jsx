import React, { useEffect, useId, useRef, useState } from 'react';
import { BookOpen, Cpu, Download, FileUp, LoaderCircle, Mic, RotateCcw, Sparkles, Volume2, X } from 'lucide-react';
import { consumePrompt, readLocal, request, writeLocal } from './workspace';
import { documentContext, runBrowserTool } from './browser-tools';
import { downloadInterviewReport } from './interview-report';
import { relevantHistory, relevantNotes } from './assistant-context';
import { readMemory, readSavedChat, rememberNote, saveLensChat, updateMemory } from './assistant-memory';
import { Answer, Conversation, MemoryMenu } from './conversation';
import { careerReport, skillLabel, usableCareerAdvice } from './career-review';

const documentTools = ['pdf', 'resume', 'ats'];
const conversationTools = ['lens', 'interview'];
const localReview = { id: 'review', name: 'Local evidence review', available: true };
const maxFile = 8 * 1024 * 1024;

export function AiTool({ tool, models, backend, active }) {
  const vision = tool.id === 'lens';
  const career = tool.id === 'resume' || tool.id === 'ats';
  const preferenceKey = career ? 'career-engine' : 'engine';
  const [preferred, setPreferred] = useState(() => readLocal(preferenceKey, career ? 'review' : 'browser'));
  const [prompt, setPrompt] = useState('');
  const [content, setContent] = useState('');
  const [description, setDescription] = useState('');
  const [role, setRole] = useState('');
  const [language, setLanguage] = useState('en-US');
  const [file, setFile] = useState(null);
  const [history, setHistory] = useState(() => vision ? readSavedChat() : []);
  const [memory, setMemory] = useState(readMemory);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [listening, setListening] = useState(false);
  const [dictationDraft, setDictationDraft] = useState('');
  const [spokenReplies, setSpokenReplies] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [streamed, setStreamed] = useState('');
  const [pendingText, setPendingText] = useState('');
  const [retrieval, setRetrieval] = useState('keyword');
  const [ocrLanguage, setOcrLanguage] = useState('eng');
  const speech = useRef(null);
  const playback = useRef(null);
  const isActive = useRef(active);
  const pending = useRef(null);
  const pdfHistory = useRef(null);
  const documentCache = useRef(null);
  const input = useRef(null);
  const attachmentId = useId();
  const choices = career ? [localReview, ...models.filter((item) => item.provider)] : models;
  const model = choices.find((item) => item.id === preferred && item.available) ?? choices.find((item) => item.available);
  const local = ['browser', 'demo', 'review'].includes(model.id);
  const isDocument = documentTools.includes(tool.id);
  const isConversation = conversationTools.includes(tool.id);
  const interview = tool.id === 'interview';
  const started = interview && history.length > 0;
  const pdf = tool.id === 'pdf';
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

  useEffect(() => {
    if (vision && readMemory().saveChat && !saveLensChat(history)) {
      setError('This browser could not save the conversation.');
    }
  }, [history, vision]);

  function changeMemory(changes) {
    const previous = readMemory();
    const next = updateMemory(changes);
    if ('saveChat' in changes && !saveLensChat(next.saveChat ? history : [])) {
      setMemory(updateMemory({ saveChat: previous.saveChat }));
      throw new Error('This browser could not change saved chat storage.');
    }
    setMemory(next);
  }

  function addNote(note) {
    setMemory(rememberNote(note));
  }

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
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
    const question = prompt.trim();
    const noteCommand = vision && /^remember that (.+)$/i.exec(question);
    if (noteCommand) {
      try {
        addNote(noteCommand[1]);
        setHistory((turns) => [...turns,
          { role: 'user', text: question, kind: 'memory' },
          { role: 'assistant', text: 'Saved. You can review or forget the note under Memory.', model: 'Memory', kind: 'memory' },
        ]);
        setPrompt('');
      } catch (failure) {
        setError(failure.message);
      }
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setProgress(null);
    setStreamed('');
    setPendingText(isConversation ? question || `Start an interview for ${role.trim()}` : '');
    if (interview) stopPlayback();
    const documentKey = file ?? content.trim();
    const earlier = pdf && pdfHistory.current?.source === documentKey && pdfHistory.current.language === ocrLanguage
      ? pdfHistory.current.turns : [];
    const saved = readMemory();
    const includeMemory = local || saved.shareWithCloud;
    const messages = relevantHistory(pdf ? earlier : history, question || role, { includeMemory });
    const notes = model.id !== 'demo' && includeMemory ? relevantNotes(saved.notes, question || role || description) : [];
    const task = {
      tool: tool.id, model: model.id, prompt, content, job_description: description, role, language,
      history: messages, memory: notes,
    };
    try {
      const options = { signal: controller.signal, onProgress: setProgress, retrieval, ocrLanguage, documentCache };
      if (isConversation) options.onChunk = (text) => setStreamed((received) => received + text);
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
        const baseline = career ? careerReport(task, task.content) : null;
        try {
          reply = await request('/api/run', { method: 'POST', body: form, signal: controller.signal });
          if (baseline) {
            reply = usableCareerAdvice(reply.answer, task.content) ? { ...baseline, answer: reply.answer, model: reply.model }
              : { ...baseline, notice: 'The selected model returned unusable coaching. Your browser completed the review.' };
          }
        } catch (failure) {
          if (!baseline || controller.signal.aborted) throw failure;
          reply = { ...baseline, notice: 'Cloud coaching was unavailable. Your browser completed the review.' };
        }
      }
      controller.signal.throwIfAborted();
      const turn = [
        { role: 'user', text: question || `Start an interview for ${role.trim()}` },
        { role: 'assistant', text: reply.answer, model: reply.model, demo: reply.demo, usedMemory: notes.length > 0 },
      ];
      if (isConversation) {
        setHistory((previous) => [...previous, ...turn]);
        setPrompt((draft) => draft === prompt ? '' : draft);
        if (interview && spokenReplies && isActive.current) speak(reply.answer);
      } else {
        if (pdf) pdfHistory.current = { source: documentKey, language: ocrLanguage, turns: [...earlier, ...turn].slice(-24) };
        setResult(reply);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message);
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false); setProgress(null); setStreamed(''); setPendingText(''); pending.current = null;
      }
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
    setPendingText('');
  }

  function resetConversation() {
    speech.current?.abort();
    if (interview) stopPlayback();
    setPrompt('');
    setHistory([]);
    setError('');
    if (vision) {
      setFile(null);
      if (input.current) input.current.value = '';
    }
  }

  if (!active) return null;

  const modelLabel = career ? 'Review method' : 'Model';
  const modelPicker = <label className="field model-field">{modelLabel}
    <select aria-label={modelLabel} value={model.id} onChange={(event) => {
      setPreferred(event.target.value);
      writeLocal(preferenceKey, event.target.value);
    }} disabled={busy}>
      {choices.map((item) => <option key={item.id} value={item.id} disabled={!item.available}>{item.name}{item.model && item.id !== 'demo' ? ` · ${item.model}` : ''}{!item.available ? ' (unsupported here)' : ''}</option>)}
    </select>
  </label>;
  const engineNote = model.id === 'browser'
    ? 'On-device AI runs in your browser. The first run downloads about 520 MB.'
    : model.id === 'review' ? 'The review runs in your browser without an API key or a generative model download.'
      : model.id === 'demo' ? 'Demo mode uses sample replies.'
        : career ? `Your resume, inputs, and selected context go to ${model.provider}.`
          : `This request and selected context go to ${model.provider}.`;

  function selectAttachment(event) {
    const selected = event.target.files[0];
    if (!selected) return;
    documentCache.current = null;
    if (selected.size > maxFile) {
      setError('The file limit is 8 MB.');
      event.target.value = '';
      setFile(null);
      return;
    }
    setFile(selected);
    setError('');
  }

  function removeAttachment() {
    if (input.current) input.current.value = '';
    documentCache.current = null;
    setFile(null);
  }

  if (vision) return <section className="panel lens-chat" aria-label="Conversation">
    <header className="lens-toolbar">
      {modelPicker}
      <div className="lens-toolbar-actions">
        <MemoryMenu memory={memory} onChange={changeMemory} onRemember={addNote} />
        <button type="button" className="button small ghost" onClick={resetConversation} disabled={!history.length || busy}><RotateCcw size={15} /> New chat</button>
      </div>
    </header>
    <Conversation messages={history} pendingText={pendingText} streamed={streamed} busy={busy} icon={tool.icon} />
    <form className="chat-composer" onSubmit={submit}>
      {error && <p role="alert" className="form-error">{error}</p>}
      <label className="visually-hidden" htmlFor="lens-message">Your question</label>
      <textarea id="lens-message" rows={2} value={prompt} maxLength={4_000} onChange={(event) => setPrompt(event.target.value)} placeholder="Ask a question or try ‘Remember that I prefer worked examples’" onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229 && !busy && prompt.trim()) {
          event.preventDefault();
          event.currentTarget.form.requestSubmit();
        }
      }} />
      <div className="composer-actions">
        <div className="composer-options">
          {(model.id !== 'browser' || file) && <div className="chat-attachment">
            <input className="visually-hidden" type="file" id={attachmentId} accept="image/png,image/jpeg,image/webp" ref={input} onChange={selectAttachment} disabled={busy} />
            <label htmlFor={attachmentId} className="button small ghost"><FileUp size={15} /><span>{file?.name || 'Attach image'}</span></label>
            {file && <button type="button" className="icon-button" aria-label="Remove attachment" onClick={removeAttachment} disabled={busy}><X size={15} /></button>}
          </div>}
          <p className="field-note" role={progress ? 'status' : undefined}>{progress?.message || engineNote}</p>
        </div>
        {busy ? <button type="button" className="button ghost" onClick={cancelTurn}>Stop reply</button>
          : <button type="submit" className="button primary" disabled={!prompt.trim()}><Sparkles size={17} /> Send message</button>}
      </div>
    </form>
  </section>;

  return <>
    <div className="tool-layout">
      <form className="panel tool-form" onSubmit={submit}>
        <div className="panel-heading"><h2>{interview ? 'Interview setup' : 'Your input'}</h2>{isConversation && history.length > 0 && <button className="button small ghost" type="button" onClick={resetConversation} disabled={busy}><RotateCcw size={15} /> Reset</button>}</div>
        {modelPicker}
        <p className={model.id === 'browser' ? 'engine-note' : 'field-note'}>{model.id === 'browser' && <Cpu size={16} aria-hidden="true" />}{engineNote}</p>
        {isDocument && <div className="upload-field">
          <input className="visually-hidden" type="file" id={attachmentId} ref={input} accept="application/pdf,.pdf" onChange={selectAttachment} disabled={busy} />
          <label htmlFor={attachmentId} className="drop-label"><FileUp size={21} /><span><strong>{file?.name ?? 'Upload a PDF'}</strong><small>PDF, up to 60 pages or 12 scanned pages · 8 MB max</small></span></label>
          {file && <button type="button" className="icon-button clear-file" aria-label="Remove attachment" disabled={busy} onClick={removeAttachment}><X size={16} /></button>}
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
        {interview ? <div className="interview-conversation"><Conversation messages={history} pendingText={pendingText} streamed={streamed} busy={busy} icon={tool.icon} onSpeak={window.speechSynthesis ? speak : undefined} /></div>
          : <div role="log" aria-live="polite" className="output-area">
            {result ? <Results result={result} /> : <div className="empty-state"><span className="empty-icon"><tool.icon size={27} /></span><p>{busy ? 'Working on your request…' : 'Your results will appear here.'}</p></div>}
          </div>}
      </section>
    </div>
    {tool.id === 'projects' && <PaperSearch topic={prompt} backend={backend} />}
  </>;
}

function Results({ result }) {
  const { match, review } = result;
  return <>
    {match && <MatchReview match={match} />}
    {review && <div className="resume-review">
      {review.edits.map(({ title, excerpt, advice, rewrite }) => <article className="resume-edit" key={title}>
        <h3>{title}</h3>
        {excerpt && <blockquote>{excerpt}</blockquote>}
        <p>{advice}</p>
        {rewrite && <div className="resume-rewrite"><strong>Suggested wording</strong><p>{rewrite}</p></div>}
      </article>)}
      {review.signals.length > 0 && <div className="keyword-groups"><h3>Skills mentioned</h3><SkillChips skills={review.signals} /></div>}
    </div>}
    {result.notice && <p className="field-note" role="status">{result.notice}</p>}
    {result.answer && <section className={match || review ? 'career-coaching' : undefined}>
      {(match || review) && <h3>Model coaching</h3>}
      <Answer text={result.answer} />
    </section>}
    {result.sources.length > 0 && <section className="source-list"><h3>Retrieved passages</h3>{result.sources.map((source, index) => <details key={index}><summary>{source.page ? `Page ${source.page}` : 'Pasted text'} <span>· Passage {index + 1}</span></summary><p>{source.excerpt}</p></details>)}</section>}
  </>;
}

function SkillChips({ skills }) {
  return <div className="chips">{skills.map((skill) => <span className="status-pill" key={skill}>{skillLabel(skill)}</span>)}</div>;
}

function MatchReview({ match }) {
  const { score, matched, missing, evidence } = match;
  if (score === null) return <p className="field-note">This posting did not contain skills the checker recognizes. Try pasting the qualifications section or compare the requirements manually.</p>;
  return <>
    <div className="match-score"><strong>{score}%</strong><div><b>Recognized skill coverage</b><p>{matched.length} of {matched.length + missing.length} detected job skills appear in your resume.</p></div></div>
    <div className="keyword-groups">
      <section>
        <h3>Found in your resume</h3>
        {matched.length ? <ul className="skill-evidence">{matched.map((skill) => <li key={skill}>
          {evidence[skill]
            ? <details><summary>{skillLabel(skill)}</summary><blockquote>{evidence[skill]}</blockquote></details>
            : <span className="status-pill">{skillLabel(skill)}</span>}
        </li>)}</ul> : <p className="field-note">No recognized job skills were found in the resume.</p>}
      </section>
      {missing.length ? <section>
        <h3>Skills to verify</h3>
        <SkillChips skills={missing} />
        <p className="field-note">If you have used one of these skills, add a bullet with the project, your contribution, and a result you can explain.</p>
      </section> : <p className="field-note">Open each skill to check the evidence. If a skill only appears in a list, add an example of what you delivered with it.</p>}
    </div>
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
