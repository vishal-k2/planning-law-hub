// Revision plan: spread the topics over N days, unit by unit, with an answer-writing day after each unit
// (mini-mock at 5 pm) and full mocks on the last days. Same shape as the hand-made plans on the other sites.
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
export const roman = n => ROMAN[n] || String(n);

export function daysUntil(dateStr, from = new Date()) {
  if (!dateStr) return 0;
  const t = Date.parse(dateStr + 'T00:00:00');
  if (isNaN(t)) return 0;
  const f = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  return Math.round((t - f) / 864e5);
}
export function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// topics: [{id, u, short, hot}], units: [{n, short}], answersByUnit: {n: [anchor...]} ordered by importance
export function makePlan({ topics, units, answersByUnit, nDays, mockNames }) {
  nDays = Math.max(3, Math.min(60, nDays | 0 || 14));
  const mocks = nDays >= 8 ? 2 : nDays >= 5 ? 1 : 0;
  const D = nDays - mocks;
  const nU = units.length;
  const withAnswerDays = D >= nU * 2 + 1;
  const studyDays = withAnswerDays ? D - nU : D;
  const days = [];
  const push = (title, tps, answers, extra, kind) => days.push({ day: days.length + 1, title, topics: tps, answers, extra, kind });
  const shortList = tps => tps.map(t => t.short).join(', ');

  if (studyDays >= nU) {
    // share study days between units by topic count (at least one each)
    const counts = units.map(u => topics.filter(t => t.u === u.n).length);
    const total = counts.reduce((a, b) => a + b, 0) || 1;
    let alloc = counts.map(c => Math.max(1, Math.floor(studyDays * c / total)));
    let left = studyDays - alloc.reduce((a, b) => a + b, 0);
    while (left > 0) { // give spare days to the units with most topics per day
      let best = 0; for (let i = 1; i < nU; i++) if (counts[i] / alloc[i] > counts[best] / alloc[best]) best = i;
      alloc[best]++; left--;
    }
    while (left < 0) { let best = alloc.indexOf(Math.max(...alloc)); alloc[best]--; left++; }
    units.forEach((u, i) => {
      const ut = topics.filter(t => t.u === u.n);
      const k = Math.min(alloc[i], Math.max(1, ut.length));
      for (let j = 0; j < k; j++) {
        const part = ut.slice(Math.round(j * ut.length / k), Math.round((j + 1) * ut.length / k));
        const title = `${u.short}${k > 1 ? ` part ${j + 1}` : ''}: ${shortList(part)}`;
        push(title, part.map(t => t.id), [], j === 0 && i === 0 ? 'Read Start here in the study guide first (paper pattern and answer frame).' : 'Draw each topic\'s diagram once from memory.', '');
      }
      for (let j = k; j < alloc[i]; j++) push(`${u.short}: revise and fill gaps`, [], (answersByUnit[u.n] || []).slice(0, 3), 'Re-read the Hot topics of this unit and redo their flashcards.', '');
      if (withAnswerDays) {
        const ans = (answersByUnit[u.n] || []).slice(0, 6);
        push(`${u.short} answers`, [], ans, `5:00 pm mini-mock (55 min): write one ${u.short} long answer from memory, then check it against the model answer and tick the rubric.`, 'mini');
      }
    });
  } else {
    // few days: chunk all topics evenly
    const k = Math.max(1, studyDays);
    for (let j = 0; j < k; j++) {
      const part = topics.slice(Math.round(j * topics.length / k), Math.round((j + 1) * topics.length / k));
      push(`Topics ${part.length ? part[0].id + ' to ' + part[part.length - 1].id : ''}`, part.map(t => t.id), [], 'Skim, then make one page of key points per unit.', '');
    }
  }
  const m = mockNames || [];
  if (mocks >= 1) push('Full mock', [], [], `10:00 am full mock: ${m[0] || 'the mock paper'} in the trainer, timed, by hand; then tick the rubric.`, 'full');
  if (mocks >= 2) push('Hot list and second mock', [], [], `10:00 am second full mock: ${m[1] || 'the latest past paper'} in the trainer. Evening: redo every Hot topic you marked weak.`, 'full');
  return days.slice(0, nDays);
}
