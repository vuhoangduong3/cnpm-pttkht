export const keyOf = (subject, question) => `${subject}:${question}`;
export const dayKey = (date = new Date()) => {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};
export function grade(q, selected) {
  if (!q.gradable || !q.correctAnswers?.length) return null;
  return selected.length === q.correctAnswers.length && new Set(selected).size === selected.length && selected.every(id => q.correctAnswers.includes(id));
}
export function progress(state) {
  const result = {};
  for (const s of state.sessions) {
    // An unfinished exam must not expose answers or affect learning statistics.
    if (s.mode === 'exam' && !s.finishedAt) continue;
    for (const [id, answer] of Object.entries(s.results)) {
      const key = keyOf(s.subject, id), previous = result[key];
      result[key] = {
        attempts: (previous?.attempts || 0) + 1,
        correct: !previous || answer.at >= previous.at ? answer.correct : previous.correct,
        at: !previous || answer.at >= previous.at ? answer.at : previous.at,
      };
    }
  }
  return result;
}
export function filterQuestions(subject, state, options = {}) {
  const p = progress(state), saved = new Set(state.bookmarks);
  const term = (options.search || '').toLocaleLowerCase('vi');
  return subject.questions.filter(q => {
    const key = keyOf(subject.id, q.id), r = p[key];
    if (options.chapter && q.chapterId !== options.chapter) return false;
    if (options.mode === 'exam' && (!q.gradable || !q.correctAnswers?.length)) return false;
    if (options.mode === 'wrong' && r?.correct !== false) return false;
    if (options.mode === 'unseen' && r) return false;
    if (options.mode === 'bookmarked' && !saved.has(key)) return false;
    if (options.status === 'correct' && r?.correct !== true) return false;
    if (options.status === 'wrong' && r?.correct !== false) return false;
    if (options.status === 'unseen' && r) return false;
    return !term || [q.prompt, q.id, ...q.options.map(o => o.text)].join(' ').toLocaleLowerCase('vi').includes(term);
  });
}
export function shuffle(values, random = Math.random) {
  const a = [...values];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export function sessionScore(session) {
  const answers = Object.values(session.results);
  const graded = answers.filter(a => a.correct !== null);
  const correct = graded.filter(a => a.correct).length;
  return {answered: answers.length, graded: graded.length, correct, percent: graded.length ? Math.round(correct / graded.length * 100) : null};
}
export function activity(state) {
  const days = {};
  for (const s of state.sessions) {
    if (s.mode === 'exam' && !s.finishedAt) continue;
    for (const a of Object.values(s.results)) { const d = dayKey(a.at); days[d] = (days[d] || 0) + 1; }
  }
  return days;
}
