import { Plus, Trash2, CheckCircle2, Circle, ChevronUp, ChevronDown } from 'lucide-react';
import { cx } from './ui.jsx';

export const blankQuestion = () => ({ text: '', options: ['', '', '', ''], correctIndex: 0, explanation: '' });

export function validateQuestions(qs, requiredCount) {
  if (requiredCount && qs.length !== requiredCount) return `A video quiz needs exactly ${requiredCount} questions (currently ${qs.length}).`;
  if (!qs.length) return 'Add at least one question.';
  for (let i = 0; i < qs.length; i++) {
    const q = qs[i];
    if (q.text.trim().length < 5) return `Question ${i + 1}: enter the question text.`;
    if (q.options.some((o) => !o.trim())) return `Question ${i + 1}: fill in all four options.`;
    if (new Set(q.options.map((o) => o.trim().toLowerCase())).size !== 4) return `Question ${i + 1}: options must be different.`;
  }
  return '';
}

export const cleanQuestions = (qs) => qs.map((q) => ({ text: q.text.trim(), options: q.options.map((o) => o.trim()), correctIndex: q.correctIndex, explanation: (q.explanation || '').trim() }));

/** Editable list of MCQs: text, four options, correct answer radio, explanation. */
export function QuestionsEditor({ questions, onChange, readOnly, fixedCount }) {
  const upd = (i, patch) => onChange(questions.map((q, k) => (k === i ? { ...q, ...patch } : q)));
  const opt = (i, j, v) => upd(i, { options: questions[i].options.map((o, k) => (k === j ? v : o)) });
  const move = (i, d) => { const a = [...questions]; const t = a[i]; a[i] = a[i + d]; a[i + d] = t; onChange(a); };
  return (
    <div className="space-y-4">
      {questions.map((q, i) => (
        <div key={q._id || i} className="rounded-2xl border border-[#DFECEB] bg-white p-4 shadow-xs">
          <div className="flex items-start gap-3">
            <span className="h-7 w-7 rounded-lg bg-[#E9F7F6] text-[#078F91] border border-[#078F91]/25 grid place-items-center text-xs font-bold shrink-0 mt-1">{i + 1}</span>
            <textarea className="input min-h-[60px] flex-1" value={q.text} disabled={readOnly} onChange={(e) => upd(i, { text: e.target.value })} placeholder="Question text" aria-label={`Question ${i + 1}`} />
            {!readOnly && <div className="flex flex-col gap-1"><button className="btn-ghost btn-sm !px-1.5" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ChevronUp className="h-3.5 w-3.5" /></button><button className="btn-ghost btn-sm !px-1.5" disabled={i === questions.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ChevronDown className="h-3.5 w-3.5" /></button></div>}
            {!readOnly && !fixedCount && <button className="btn-danger btn-sm !px-2 mt-1" onClick={() => onChange(questions.filter((_, k) => k !== i))} aria-label={`Delete question ${i + 1}`}><Trash2 className="h-4 w-4" /></button>}
            {!readOnly && fixedCount && <button className="btn-danger btn-sm !px-2 mt-1" onClick={() => onChange(questions.filter((_, k) => k !== i))} aria-label={`Delete question ${i + 1}`}><Trash2 className="h-4 w-4" /></button>}
          </div>
          <div className="grid sm:grid-cols-2 gap-2.5 mt-3 sm:pl-10">
            {q.options.map((o, j) => (
              <div key={j} className={cx('flex items-center gap-2 rounded-xl border px-2.5 transition', q.correctIndex === j ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-[#DFECEB] bg-[#F1FAF9] text-[#142B38]')}>
                <button type="button" disabled={readOnly} onClick={() => upd(i, { correctIndex: j })} className="shrink-0 cursor-pointer" aria-label={`Mark option ${'ABCD'[j]} correct`} title="Mark as correct answer">{q.correctIndex === j ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <Circle className="h-5 w-5 text-[#667984]" />}</button>
                <span className="text-xs font-bold text-[#667984]">{'ABCD'[j]}</span>
                <input className="flex-1 bg-transparent py-2.5 text-sm outline-none min-w-0 text-[#142B38] placeholder:text-[#667984]" value={o} disabled={readOnly} onChange={(e) => opt(i, j, e.target.value)} placeholder={`Option ${'ABCD'[j]}`} aria-label={`Question ${i + 1} option ${'ABCD'[j]}`} />
              </div>))}
          </div>
          <div className="sm:pl-10 mt-2.5"><input className="input !py-2 text-xs" value={q.explanation || ''} disabled={readOnly} onChange={(e) => upd(i, { explanation: e.target.value })} placeholder="Explanation shown to students after submission" aria-label={`Question ${i + 1} explanation`} /></div>
        </div>))}
      {!readOnly && (!fixedCount || questions.length < fixedCount) && <button className="btn-soft w-full" onClick={() => onChange([...questions, blankQuestion()])}><Plus className="h-4 w-4" />Add question</button>}
    </div>
  );
}

/** Student-style preview (answers highlighted for the trainer). */
export function QuizPreview({ questions }) {
  return (
    <div className="space-y-4">
      {questions.map((q, i) => (
        <div key={i} className="rounded-2xl border border-[#DFECEB] bg-white p-4 shadow-xs">
          <p className="font-semibold text-[#142B38]"><span className="text-[#078F91] mr-1.5">Q{i + 1}.</span>{q.text}</p>
          <div className="grid sm:grid-cols-2 gap-2 mt-3">{q.options.map((o, j) => <div key={j} className={cx('rounded-xl border px-3.5 py-2.5 text-sm flex gap-2.5', j === q.correctIndex ? 'border-emerald-300 bg-emerald-50 text-emerald-800 font-medium' : 'border-[#DFECEB] text-[#142B38]')}><b className="text-[#667984]">{'ABCD'[j]}</b>{o}</div>)}</div>
          {q.explanation && <p className="text-xs text-[#667984] mt-2.5 bg-[#F1FAF9] border border-[#DFECEB] rounded-lg px-3 py-2"><b className="text-[#142B38]">Explanation:</b> {q.explanation}</p>}
        </div>))}
      <p className="text-xs text-[#667984] text-center">Students see options in a different random order on every attempt and never see the answers before submitting.</p>
    </div>
  );
}
