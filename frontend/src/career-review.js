import catalog from './career-skills.json';
import { tokens } from './pdf-retrieval';

function normalize(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ').replace(/\.(?= |$)/g, ' ').trim().replace(/ +/g, ' ');
}

const names = new Map(Object.keys(catalog.skills).map((name) => [name.toLowerCase(), name]));
const phrases = Object.entries(catalog.skills).map(([label, aliases]) => [
  label.toLowerCase(), [...new Set([label, ...aliases].map((alias) => ' ' + normalize(alias) + ' '))],
]);
const priorities = new Map(Object.entries(catalog.headings).flatMap(([category, headings]) =>
  headings.map((heading) => [normalize(heading), ['skip', 'role', 'preferred', 'required'].indexOf(category)])));
const action = /^(?:built|created|developed|designed|implemented|deployed|improved|reduced|increased|delivered|led|managed|launched|automated|analy[sz]ed|tested|wrote|maintained|organized|coordinated|researched|collaborated|contributed|worked on|helped|assisted|responsible for)\b/i;
const weakLead = /^(?:responsible for|worked on|helped(?: with| to)?|assisted(?: with)?|contributed to)\s+/i;
const measurement = /(?:[$€£]\s*\d|\d[\d,.]*\s*(?:%|percent\b|x\b|users?\b|clients?\b|records?\b|requests?\b|seconds?\b|minutes?\b|hours?\b|ms\b|sites?\b|projects?\b|tests?\b|students?\b|customers?\b|teams?\b|transactions?\b))/i;

export function skillLabel(name) {
  return names.get(name) ?? name;
}

function skillsIn(text) {
  const canonical = ' ' + normalize(text) + ' ';
  return phrases.map(([name, aliases]) => {
    const indexes = aliases.map((alias) => canonical.indexOf(alias)).filter((index) => index >= 0);
    return { name, index: indexes.length ? Math.min(...indexes) : -1 };
  }).filter(({ name, index }) => index >= 0 && (name !== 'go' || /\b(?:Go|GO|[Gg]olang)\b/.test(text)))
    .sort((left, right) => left.index - right.index).map(({ name }) => name);
}

function evidenceLines(text) {
  return text.split(/\r?\n|[•●▪]|(?<=[.!?])\s+(?=[A-Z])/)
    .map((line) => line.trim().replace(/^(?:[-*–—]|\d+\.)\s+/, ''))
    .filter(Boolean);
}

export function matchResume(resume, description) {
  let priority = 1;
  const selected = new Map();
  for (const line of description.split(/\r?\n/)) {
    const colon = line.indexOf(':');
    const heading = normalize(colon === -1 ? line : line.slice(0, colon));
    const section = priorities.get(heading);
    if (section !== undefined) priority = section;
    if (!priority) continue;
    const text = section === undefined ? line : colon === -1 ? '' : line.slice(colon + 1);
    for (const skill of skillsIn(text)) {
      selected.set(skill, Math.max(selected.get(skill) ?? 0, priority));
    }
  }
  const wanted = [...selected].sort((left, right) => right[1] - left[1]).slice(0, 30).map(([skill]) => skill);
  const actual = new Set(skillsIn(resume));
  const matched = wanted.filter((skill) => actual.has(skill));
  const lines = evidenceLines(resume);
  const evidence = {};
  for (const line of [...lines.filter((line) => action.test(line)), ...lines]) {
    if (matched.every((skill) => evidence[skill])) break;
    if (line.length > 270) continue;
    for (const skill of skillsIn(line)) {
      if (matched.includes(skill) && !evidence[skill]) evidence[skill] = line;
    }
  }
  return {
    score: wanted.length ? Math.round(100 * matched.length / wanted.length) : null,
    matched,
    missing: wanted.filter((skill) => !actual.has(skill)),
    evidence,
  };
}

function outcomePrompt(line) {
  if (/\b(?:monitoring|detection|alerts?|safety)\b/i.test(line)) return 'alerts evaluated, sites covered, or detection time';
  if (/\b(?:model|classifier|prediction|training)\b/i.test(line)) return 'evaluation metric, baseline, or test-set size';
  if (/\b(?:automated|report|dashboard|pipeline)\b/i.test(line)) return 'time saved, reports delivered, or records processed';
  if (/\b(?:site|app|application|api|service)\b/i.test(line)) return 'users served, requests handled, or response time';
  return 'scope, audience, or verified result';
}

export function reviewResume(content, focus) {
  const relevance = new Set(tokens(focus));
  const lines = [...new Set(evidenceLines(content))];
  const bullets = lines.filter((line) => line.length >= 24 && line.length <= 265 && action.test(line));
  const ranked = bullets.map((line) => ({
    line, score: [...new Set(tokens(line))].filter((word) => relevance.has(word)).length,
  })).sort((left, right) => right.score - left.score).map(({ line }) => line);
  const lead = ranked[0];
  const unmeasured = ranked.find((line) => !measurement.test(line));
  const weak = ranked.find((line) => weakLead.test(line));
  const signals = skillsIn(content).slice(0, 10);
  const edits = [];

  if (lead) {
    edits.push({
      title: focus ? 'Lead with evidence for the target role' : 'Put a concrete contribution near the top',
      excerpt: lead,
      advice: focus
        ? 'If this is relevant to the role, place it near the top of its section and explain how it addresses a requirement.'
        : 'Keep this contribution above general duties or a list of tools. Make your own role easy to spot.',
    });
  } else {
    edits.push({
      title: 'Turn a project or duty into an evidence bullet',
      advice: 'Choose one project or duty you can explain in an interview. Name the deliverable, your part in it, and the result you observed.',
      rewrite: 'Built [deliverable] for [audience] using [tools]. [Verified outcome or scope].',
    });
  }
  if (unmeasured) {
    const details = outcomePrompt(unmeasured);
    const wording = unmeasured.replace(/^Developed\s+/i, 'Built ').replace(/[.;:]+$/, '');
    edits.push({
      title: 'Add a result you can verify',
      excerpt: unmeasured === lead ? undefined : unmeasured,
      advice: `For this contribution, look for ${details}. Add one detail you can back up.`,
      rewrite: `${wording}. [Add one verified result or measure of scope.]`,
    });
  }
  if (weak) {
    edits.push({
      title: 'Name what you did yourself',
      excerpt: weak === lead || weak === unmeasured ? undefined : weak,
      advice: `Replace “${weak.match(weakLead)[0].trim()}” with the action you actually owned. Name the part you built, tested, changed, or delivered.`,
    });
  } else if (signals.length) {
    const skill = lead ? (skillsIn(lead)[0] ?? signals[0]) : signals[0];
    edits.push({
      title: 'Connect a listed skill to a project',
      advice: `When ${skillLabel(skill)} is relevant to the role, show where you used it and what it helped you deliver.`,
    });
  }
  return { edits, signals };
}

export function careerReport(task, content) {
  return {
    answer: '',
    demo: false,
    model: 'Local evidence review',
    sources: [],
    match: task.tool === 'ats' ? matchResume(content, task.job_description) : null,
    review: task.tool === 'resume' ? reviewResume(content, task.prompt) : null,
  };
}

export function usableCareerAdvice(answer, resume) {
  if (typeof answer !== 'string') return false;
  const text = answer.trim().replace(/^\x60{3}(?:json)?\s*/i, '');
  if (/^(?:\{\s*"|\[\s*(?:\{|"|]))/.test(text)) return false;
  const repeated = /(?:^|[\s"'])([\p{L}\p{N}.+#-]{2,})(?:[\s"',.;:]+\1){4,}(?:$|[\s"',.;:])/iu;
  if (repeated.test(text)) return false;
  const source = resume.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
  return [...text.matchAll(/^>\s*(.+)$/gm)].some(([, quote]) => {
    const evidence = quote.trim().normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
    return evidence.length >= 14 && source.includes(evidence);
  });
}
