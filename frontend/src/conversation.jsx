import React, { useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, Brain, Volume2, X } from 'lucide-react';
import Markdown from 'react-markdown';
import { maxNoteLength } from './assistant-memory';

export function Answer({ text }) {
  return <div className="markdown"><Markdown skipHtml disallowedElements={['img']}>{text}</Markdown></div>;
}

export function Conversation({ messages, pendingText, streamed, busy, icon: Icon, onSpeak }) {
  const log = useRef(null);
  const follow = useRef(true);
  const previousPending = useRef('');
  const [showLatest, setShowLatest] = useState(false);

  function jumpToLatest() {
    follow.current = true;
    log.current.scrollTop = log.current.scrollHeight;
    setShowLatest(false);
  }

  function trackScroll() {
    const { scrollHeight, clientHeight, scrollTop } = log.current;
    follow.current = scrollHeight - clientHeight - scrollTop < 55;
    setShowLatest(!follow.current);
  }

  useLayoutEffect(() => {
    if (pendingText && pendingText !== previousPending.current) follow.current = true;
    previousPending.current = pendingText;
    if (follow.current) jumpToLatest();
  }, [messages, pendingText, streamed, busy]);

  return <div className="chat-scroll-frame">
    <div className="chat-log output-area" role="log" aria-label="Message history" aria-live="polite" tabIndex={0} ref={log} onScroll={trackScroll}>
      {messages.map((message, index) => <article className={`message message-${message.role}`} key={index}>
        <div className="message-meta">
          <strong>{message.role === 'user' ? 'You' : message.demo ? 'Demo reply' : message.model}</strong>
          {message.role === 'assistant' && onSpeak && <button type="button" className="icon-button" aria-label="Read response out loud" onClick={() => onSpeak(message.text)}><Volume2 size={16} /></button>}
        </div>
        {message.role === 'user' ? <p className="user-message">{message.text}</p> : <Answer text={message.text} />}
      </article>)}
      {pendingText && <article className="message message-user" aria-live="off"><div className="message-meta"><strong>You</strong></div><p className="user-message">{pendingText}</p></article>}
      {streamed && <article className="message message-assistant" aria-live="off"><div className="message-meta"><strong>On-device AI</strong></div><p className="user-message">{streamed}</p></article>}
      {busy && !streamed && <p className="chat-waiting" role="status">Preparing a reply…</p>}
      {!messages.length && !busy && <div className="chat-empty"><span className="empty-icon"><Icon size={25} /></span><p>Start a conversation.</p></div>}
    </div>
    {showLatest && <button type="button" className="button small ghost chat-latest" onClick={jumpToLatest}><ArrowDown size={15} /> Latest message</button>}
  </div>;
}

export function MemoryMenu({ memory, onChange, onRemember }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  function update(action) {
    try {
      action();
      setError('');
      return true;
    } catch (failure) {
      setError(failure.message);
      return false;
    }
  }

  return <details className="memory-menu">
    <summary className="button small ghost"><Brain size={16} /> Memory{memory.notes.length > 0 && <span className="status-pill">{memory.notes.length}</span>}</summary>
    <div className="memory-popover panel">
      <h3>What should College.ai remember?</h3>
      <p className="field-note">Save learning preferences or goals for the AI tools. Notes stay in this browser.</p>
      <form className="memory-form" onSubmit={(event) => {
        event.preventDefault();
        if (update(() => onRemember(note))) setNote('');
      }}>
        <label className="field">Memory note<input required maxLength={maxNoteLength} value={note} onChange={(event) => setNote(event.target.value)} placeholder="I prefer simple examples in Python" /></label>
        <button className="button small primary" type="submit">Save note</button>
      </form>
      {memory.notes.length > 0 && <ul className="memory-notes">
        {memory.notes.map((text) => <li key={text}>
          <span>{text}</span><button type="button" aria-label={`Forget note: ${text}`} className="icon-button" onClick={() => update(() => onChange({ notes: memory.notes.filter((saved) => saved !== text) }))}><X size={15} /></button>
        </li>)}
      </ul>}
      <label className="interview-option"><input type="checkbox" checked={memory.saveChat} onChange={(event) => update(() => onChange({ saveChat: event.target.checked }))} /> Keep this chat after reload</label>
      <label className="interview-option"><input type="checkbox" checked={memory.shareWithCloud} onChange={(event) => update(() => onChange({ shareWithCloud: event.target.checked }))} /> Include saved notes with cloud models</label>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  </details>;
}
