import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowLeft, ChevronDown, CircleHelp, Cpu, GitFork, Menu, Palette, Search, Sparkles, X,
} from 'lucide-react';
import '@fontsource-variable/manrope/wght.css';
import '@fontsource-variable/space-grotesk/wght.css';
import { browserModel, categories, demoModel, destinations, readLocal, request, themes, tools, writeLocal } from './workspace';
import { AiTool } from './tools';
import { cancelModelSetup, modelSetupSnapshot, subscribeModelSetup } from './browser-ai';
import { ContestCalendar, JobTracker, PromptLibrary } from './utilities';
import './styles.css';

const repo = 'https://github.com/SurajSanap/College.ai-main';
const utilityPages = new Set(['home', 'jobs', 'contests', 'prompts']);

function activePage() {
  const id = window.location.hash.slice(1);
  return destinations.find((item) => item.id === id) ?? destinations[0];
}

function Brand() {
  return <a className="brand" href="#home" aria-label="College.ai home">
    <span className="brand-icon"><Sparkles size={20} aria-hidden="true" /></span>
    <span>College<span className="brand-ai">.ai</span><small>STUDENT WORKSPACE</small></span>
  </a>;
}

function Sidebar({ page, open, dismiss }) {
  const link = ({ id, title, icon: Icon }) => <a key={id} href={`#${id}`} onClick={dismiss} aria-current={page.id === id ? 'page' : undefined}><Icon size={17} aria-hidden="true" />{title}</a>;
  return <>
    {open && <button className="nav-overlay" onClick={dismiss} aria-label="Close navigation" />}
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
      <Brand />
      <nav aria-label="Workspace" id="workspace-nav">
        <div className="nav-group"><p>Workspace</p>{link(destinations[0])}</div>
        {categories.map((category) => <div className="nav-group" key={category}><p>{category}</p>{tools.filter((tool) => tool.category === category).map(link)}</div>)}
      </nav>
      <div className="sidebar-bottom">
        <a href={`${repo}#quick-start`} target="_blank" rel="noreferrer"><CircleHelp size={17} /> Help &amp; setup</a>
        <a href={repo} target="_blank" rel="noreferrer"><GitFork size={17} /> GitHub</a>
      </div>
    </aside>
  </>;
}

function ThemePicker({ current, onChange }) {
  const picker = useRef(null);
  useEffect(() => {
    function closeOutside(event) {
      if (picker.current && !picker.current.contains(event.target)) picker.current.open = false;
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);
  return <details className="theme-picker" ref={picker} onKeyDown={(event) => {
    if (event.key === 'Escape') {
      picker.current.open = false;
      picker.current.querySelector('summary').focus();
    }
  }}>
    <summary title="Change theme"><Palette size={16} aria-hidden="true" /><span>{current.name}</span><ChevronDown size={14} aria-hidden="true" /></summary>
    <div className="theme-options">
      <p>Choose a theme</p>
      {themes.map((theme) => <button type="button" key={theme.id} aria-pressed={theme.id === current.id} onClick={() => {
        onChange(theme.id);
        picker.current.open = false;
        picker.current.querySelector('summary').focus();
      }}><span className="theme-swatch" style={{ '--swatch': theme.color }} /><span>{theme.name}<small>{theme.mood}</small></span>{theme.id === current.id && <span className="theme-check" aria-hidden="true">✓</span>}</button>)}
    </div>
  </details>;
}

function ToolSearch({ dialog }) {
  const [query, setQuery] = useState('');
  const matches = destinations.filter((entry) => `${entry.title} ${entry.category ?? ''} ${entry.description ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <dialog ref={dialog} className="search-dialog" aria-label="Search workspace tools" onClose={() => setQuery('')} onClick={(event) => {
    if (event.target === dialog.current) dialog.current.close();
  }}>
    <div className="search-dialog-inner">
      <div className="search-field"><Search size={20} aria-hidden="true" /><input type="search" autoFocus placeholder="Find a tool…" aria-label="Find a tool" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => {
        if (event.key === 'Enter' && matches.length) {
          window.location.hash = matches[0].id;
          dialog.current.close();
        }
      }} /><button className="icon-button" aria-label="Close search" onClick={() => dialog.current.close()}><X size={17} /></button></div>
      <div className="search-results">{matches.length ? matches.map(({ id, title, icon: Icon }) => <a key={id} href={`#${id}`} onClick={() => dialog.current.close()}><Icon size={18} />{title}</a>) : <p>No tools match your search.</p>}</div>
    </div>
  </dialog>;
}

function Dashboard({ models }) {
  const [category, setCategory] = useState('All tools');
  const grid = useRef(null);
  const available = models.filter((model) => !['demo', 'browser'].includes(model.id) && model.available);
  const filtered = category === 'All tools' ? tools : tools.filter((tool) => tool.category === category);
  useEffect(() => {
    if (!window.IntersectionObserver || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        target.classList.add('card-arrived');
        observer.unobserve(target);
      }
    }, { threshold: 0.18 });
    grid.current.querySelectorAll('.tool-card').forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [category]);
  return <>
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-content">
        <p className="eyebrow">THE STUDENT WORKSPACE</p>
        <h1 id="hero-title">Your next move<br /> <em>starts here.</em></h1>
        <p className="hero-copy">Go from class notes to your next interview. Study, research, and practice with AI that can run on your device.</p>
        <div className="hero-actions"><a className="button primary" href="#lens"><Sparkles size={17} /> Try AI Lens</a><button className="button ghost" onClick={() => document.getElementById('tool-grid').scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })}>Browse tools</button></div>
      </div>
    </section>

    <section id="tool-grid" className="tool-section" aria-labelledby="tools-heading">
      <div className="section-top">
        <h2 id="tools-heading">Workspace tools</h2>
        <div className="filter-group" aria-label="Filter tools">{['All tools', ...categories].map((item) => <button type="button" key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>)}</div>
      </div>
      <div className="tool-grid" ref={grid}>
        {filtered.map(({ id, title, description, icon: Icon, color, category: group }) => <a className={`tool-card color-${color}`} key={id} href={`#${id}`}>
          <div className="card-top"><span className="tool-icon"><Icon size={21} strokeWidth={1.8} aria-hidden="true" /></span></div>
          <h3>{title}</h3><p>{description}</p><span className="tool-category">{group}</span>
        </a>)}
      </div>
    </section>
    <footer className="dashboard-footer"><span><Cpu size={16} /> {browserModel.available ? 'On-device AI ready to set up' : 'Demo mode available'}{available.length ? ` · ${available.length} cloud models` : ''}</span><a href={`${repo}/milestones`} target="_blank" rel="noreferrer">Project roadmap</a></footer>
  </>;
}

function ModelSetup() {
  const setup = useSyncExternalStore(subscribeModelSetup, modelSetupSnapshot);
  const running = setup.phase === 'preparing' || setup.phase === 'downloading';
  useEffect(() => {
    if (!running) return;
    function warn(event) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [running]);

  if (!running) return null;
  const downloading = setup.phase === 'downloading';
  return <aside className="model-setup" aria-label="On-device model setup">
    <Cpu size={19} aria-hidden="true" />
    <div className="model-setup-status">
      <strong role="status">{downloading ? `Downloading model · ${setup.value}%` : 'Preparing the on-device model…'}</strong>
      {downloading && <progress aria-label="Model download progress" value={setup.value} max={100} />}
      <p>Switch tools while it downloads. Keep this browser tab open.</p>
    </div>
    <button type="button" className="button small ghost" onClick={cancelModelSetup}>Cancel setup</button>
  </aside>;
}

function ToolPage({ tool, active = true, children }) {
  return <div className="tool-page" hidden={!active}>
    <a className="back-link" href="#home"><ArrowLeft size={15} /> Command Center</a>
    <header className={`tool-header color-${tool.color}`}><span className="tool-icon"><tool.icon size={25} /></span><div><h1>{tool.title}</h1><p>{tool.description}</p></div></header>
    {children}
  </div>;
}

function App() {
  const [page, setPage] = useState(activePage);
  const [openedAiTools, setOpenedAiTools] = useState(() => utilityPages.has(page.id) ? [] : [page]);
  const [themeId, setThemeId] = useState(() => readLocal('appearance', 'porcelain'));
  const [models, setModels] = useState([browserModel, demoModel]);
  const [backend, setBackend] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const dialog = useRef(null);
  const main = useRef(null);
  const theme = themes.find((item) => item.id === themeId) ?? themes[0];
  useEffect(() => {
    document.documentElement.dataset.theme = theme.id;
    document.querySelector('meta[name="theme-color"]').content = theme.id === 'porcelain' ? '#f6f7fc' : '#10121e';
    writeLocal('appearance', theme.id);
  }, [theme.id]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => { document.documentElement.dataset.ready = ''; });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (import.meta.env.MODE === 'hosted') return;
    const controller = new AbortController();
    request('/api/models', { signal: controller.signal }).then((list) => {
      setModels([browserModel, demoModel, ...list.filter((model) => model.id !== 'demo' && model.available)]);
      setBackend(true);
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    function navigate() {
      const next = activePage();
      setPage(next);
      if (!utilityPages.has(next.id)) {
        setOpenedAiTools((opened) => opened.includes(next) ? opened : [...opened, next]);
      }
      setNavOpen(false);
      window.scrollTo(0, 0);
      main.current.focus({ preventScroll: true });
    }
    function keyboard(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (!dialog.current.open) dialog.current.showModal();
      }
      if (event.key === 'Escape') setNavOpen(false);
    }
    window.addEventListener('hashchange', navigate);
    window.addEventListener('keydown', keyboard);
    return () => {
      window.removeEventListener('hashchange', navigate);
      window.removeEventListener('keydown', keyboard);
    };
  }, []);
  useEffect(() => { document.title = `${page.title} | College.ai`; }, [page.title]);

  return <div className="app-shell" data-page={page.id}>
    <a className="skip-link" href="#workspace-main" onClick={(event) => { event.preventDefault(); main.current.focus(); }}>Skip to content</a>
    <Sidebar page={page} open={navOpen} dismiss={() => setNavOpen(false)} />
    <div className="workspace">
      <header className="workspace-header">
        <div className="topbar">
          <div className="breadcrumbs"><button type="button" className="icon-button mobile-menu" aria-label={navOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={navOpen} aria-controls="workspace-nav" onClick={() => setNavOpen(!navOpen)}>{navOpen ? <X size={21} /> : <Menu size={21} />}</button><span>Workspace</span><b>/</b><strong>{page.title}</strong></div>
          <div className="topbar-actions"><button type="button" className="search-trigger" aria-label="Search tools" onClick={() => dialog.current.showModal()}><Search size={16} /><span>Search tools</span><kbd>Ctrl K</kbd></button><ThemePicker current={theme} onChange={setThemeId} /></div>
        </div>
        <ModelSetup />
      </header>
      <main className="main" id="workspace-main" ref={main} tabIndex={-1}>
        {page.id === 'home' && <Dashboard models={models} />}
        {page.id === 'jobs' && <ToolPage tool={page}><JobTracker /></ToolPage>}
        {page.id === 'contests' && <ToolPage tool={page}><ContestCalendar backend={backend} /></ToolPage>}
        {page.id === 'prompts' && <ToolPage tool={page}><PromptLibrary /></ToolPage>}
        {openedAiTools.map((tool) => <ToolPage key={tool.id} tool={tool} active={page === tool}>
          <AiTool tool={tool} models={models} backend={backend} active={page === tool} />
        </ToolPage>)}
      </main>
      <a className="creator-credit" href="https://github.com/SurajSanap" target="_blank" rel="noreferrer">Built by <strong>Suraj Sanap</strong></a>
    </div>
    <ToolSearch dialog={dialog} />
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
