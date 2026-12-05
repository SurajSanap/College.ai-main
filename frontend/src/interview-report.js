export function interviewReport({ role, language, history }) {
  const japanese = language === 'ja-JP';
  const labels = japanese
    ? { title: '模擬面接レポート', role: '職種', date: '日時', feedback: 'フィードバックと質問', transcript: '回答', none: 'まだ回答がありません。' }
    : { title: 'Interview practice report', role: 'Role', date: 'Date', feedback: 'Coaching notes and questions', transcript: 'Your answers', none: 'No answers recorded yet.' };
  const quote = ({ text }, index) => `### ${index + 1}\n\n${text.split('\n').map((line) => `> ${line}`).join('\n')}`;
  const coaching = history.filter((message) => message.role === 'assistant').map(quote).join('\n\n');
  const answers = history.filter((message) => message.role === 'user').slice(1).map(quote).join('\n\n');
  return `# ${labels.title}\n\n${labels.role} — ${role}\n\n${labels.date} — ${new Intl.DateTimeFormat(language, { dateStyle: 'long' }).format(new Date())}\n\n## ${labels.feedback}\n\n${coaching}\n\n## ${labels.transcript}\n\n${answers || labels.none}\n`;
}

export function downloadInterviewReport(session) {
  const file = new Blob([interviewReport(session)], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'college-ai-interview.md';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
