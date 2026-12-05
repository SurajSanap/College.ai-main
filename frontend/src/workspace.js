import {
  Aperture, BookOpen, BriefcaseBusiness, CalendarDays, FileSearch, FileText,
  LayoutGrid, Lightbulb, Mic, ScanLine,
} from 'lucide-react';

export const themes = [
  { id: 'porcelain', name: 'Porcelain', color: '#b6a9fc', mood: 'Pearl and periwinkle' },
  { id: 'endgame', name: 'Endgame', color: '#a080ff', mood: 'Violet rift' },
  { id: 'infinity-war', name: 'Infinity War', color: '#f6ad50', mood: 'Golden horizon' },
  { id: 'doomsday', name: 'Doomsday', color: '#5fe7b0', mood: 'Emerald eclipse' },
];

export const tools = [
  { id: 'lens', title: 'AI Lens', icon: Aperture, color: 'iris', category: 'Study', description: 'Ask a question or get help making sense of an image.', action: 'Send message', placeholder: 'Explain this concept, diagram, or screenshot…' },
  { id: 'pdf', title: 'Ask your PDF', icon: FileText, color: 'blue', category: 'Study', description: 'Find answers in your documents with page references.', action: 'Ask document', placeholder: 'What are the main takeaways on this topic?' },
  { id: 'resume', title: 'Resume Analyzer', icon: FileSearch, color: 'green', category: 'Career', description: 'Get specific edits to sharpen your next application.', action: 'Review resume', placeholder: 'Which role are you targeting? (optional)' },
  { id: 'ats', title: 'ATS Match', icon: ScanLine, color: 'peach', category: 'Career', description: 'Compare your resume with a job description and spot gaps.', action: 'Check match' },
  { id: 'interview', title: 'AI Interview', icon: Mic, color: 'pink', category: 'Career', description: 'Rehearse interview questions in English or Japanese.', action: 'Start interview' },
  { id: 'jobs', title: 'Job Tracker', icon: BriefcaseBusiness, color: 'sky', category: 'Career', description: 'Keep applications and their next steps in one place.' },
  { id: 'contests', title: 'Contest Calendar', icon: CalendarDays, color: 'peach', category: 'Explore', description: 'Find upcoming coding contests and registration pages.' },
  { id: 'projects', title: 'Project & Paper Lab', icon: Lightbulb, color: 'iris', category: 'Explore', description: 'Find research papers and plan your next build.', action: 'Generate ideas', placeholder: 'e.g. Accessible public transit for small cities' },
  { id: 'prompts', title: 'Prompt Library', icon: BookOpen, color: 'green', category: 'Explore', description: 'Start with ready-to-use prompts for everyday study tasks.' },
];

export const destinations = [{ id: 'home', title: 'Command Center', icon: LayoutGrid }, ...tools];
export const categories = ['Study', 'Career', 'Explore'];
export const demoModel = { id: 'demo', name: 'Demo mode', available: true };
export const browserModel = { id: 'browser', name: 'On-device AI', model: 'Qwen 2.5', available: typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined' };
let nextPrompt = '';

export function stagePrompt(prompt) {
  nextPrompt = prompt;
}

export function consumePrompt() {
  const prompt = nextPrompt;
  nextPrompt = '';
  return prompt;
}

export function readLocal(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(`college-ai:${key}`)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeLocal(key, value) {
  try {
    localStorage.setItem(`college-ai:${key}`, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new Error(typeof data?.detail === 'string' ? data.detail : 'The workspace API is unavailable. Check that the server is running.');
  }
  return data;
}
