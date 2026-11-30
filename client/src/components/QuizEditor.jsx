import { useState } from 'react';
import { Plus, Trash2, CheckCircle2, Circle, CheckSquare, Square, ChevronUp, ChevronDown } from 'lucide-react';
import { cx } from './ui.jsx';

export const blankQuestion = (type = 'single') => ({
  type,
  text: '',
  options: type === 'boolean' ? ['True', 'False'] : type === 'text' ? [] : ['', '', '', ''],
  correctIndex: 0,
  correctIndices: type === 'multiple' ? [0] : [],
  correctText: '',
  marks: 1,
  negativeMarks: 0,
  difficulty: 'medium',
  explanation: '',
});

export function validateQuestions(qs, requiredCount) {
  if (requiredCount && qs.length !== requiredCount) {
    return `A video quiz needs exactly ${requiredCount} questions (currently ${qs.length}).`;
  }
  if (!qs.length) return 'Add at least one question.';
  for (let i = 0; i < qs.length; i++) {
    const q = qs[i];
    const type = q.type || 'single';
    if ((q.text || '').trim().length < 3) return `Question ${i + 1}: enter the question text.`;
    if (type === 'text') {
      if (!(q.correctText || '').trim()) return `Question ${i + 1}: enter the expected short answer.`;
      continue;
    }
    const opts = q.options || [];
    if (opts.length < 2 || opts.some((o) => !String(o).trim())) {
      return `Question ${i + 1}: fill in all answer options.`;
    }
    if (new Set(opts.map((o) => String(o).trim().toLowerCase())).size !== opts.length) {
      return `Question ${i + 1}: options must be different.`;
    }
    if (type === 'multiple') {
      const valid = (q.correctIndices || []).filter((idx) => idx >= 0 && idx < opts.length);
      if (!valid.length) return `Question ${i + 1}: select at least one correct answer.`;
    } else if (q.correctIndex == null || q.correctIndex < 0 || q.correctIndex >= opts.length) {
      return `Question ${i + 1}: select the correct answer.`;
    }
  }
  return '';
}

export const cleanQuestions = (qs, includeMeta = false) =>
  qs.map((q) => {
    const type = q.type || 'single';
    const base = {
      type: type === 'boolean' ? 'boolean' : 'single',
      text: (q.text || '').trim(),
      options: type === 'text' ? [] : (q.options || []).map((o) => String(o).trim()),
      correctIndex: q.correctIndex ?? 0,
      explanation: (q.explanation || '').trim(),
    };
    if (!includeMeta) return base;
    return {
      ...base,
      type,
      correctIndices: type === 'multiple' ? [...new Set(q.correctIndices || [])] : [],
      correctText: type === 'text' ? (q.correctText || '').trim() : '',
      marks: Number(q.marks) > 0 ? Number(q.marks) : 1,
      negativeMarks: Number(q.negativeMarks) >= 0 ? Number(q.negativeMarks) : 0,
      difficulty: q.difficulty || 'medium',
    };
  });

const TYPE_LABEL = { single: 'MCQ (Single)', multiple: 'Multiple Choice', boolean: 'True / False', text: 'Short Answer' };

/** Editable list of questions: supports MCQ (single), Multiple Choice (multi-select), and True/False, with marks & difficulty. */
export function QuestionsEditor({ questions, onChange, readOnly, fixedCount, flexible = false }) {
  const upd = (i, patch) => onChange(questions.map((q, k) => (k === i ? { ...q, ...patch } : q)));
  const opt = (i, j, v) => upd(i, { options: questions[i].options.map((o, k) => (k === j ? v : o)) });
  const move = (i, d) => {
    const a = [...questions];
    const t = a[i];
    a[i] = a[i + d];
    a[i + d] = t;
    onChange(a);
  };

  const switchType = (i, nextType) => {
    const q = questions[i];
    if (nextType === 'boolean') {
      upd(i, { type: 'boolean', options: ['True', 'False'], correctIndex: 0, correctIndices: [], correctText: '' });
    } else if (nextType === 'text') {
      upd(i, { type: 'text', options: [], correctIndex: 0, correctIndices: [], correctText: q.correctText || '' });
    } else if (nextType === 'multiple') {
      const opts = q.options.length >= 4 ? q.options : [q.options[0] || '', q.options[1] || '', '', ''];
      upd(i, { type: 'multiple', options: opts, correctIndices: q.correctIndices?.length ? q.correctIndices : [q.correctIndex ?? 0], correctText: '' });
    } else {
      const opts = q.options.length >= 4 ? q.options : [q.options[0] || '', q.options[1] || '', '', ''];
      upd(i, { type: 'single', options: opts, correctIndex: q.correctIndex ?? 0, correctIndices: [], correctText: '' });
    }
  };

  const toggleMultiCorrect = (i, j) => {
    const cur = new Set(questions[i].correctIndices || []);
    if (cur.has(j)) cur.delete(j);
    else cur.add(j);
    upd(i, { correctIndices: [...cur].sort((a, b) => a - b) });
  };

  return (
    <div className="space-y-4">
      {questions.map((q, i) => {
        const qType = q.type || 'single';
        return (
          <div key={q._id || i} className="rounded-2xl border border-[#DFECEB] bg-white p-4 shadow-xs">
            <div className="flex items-start gap-3">
              <span className="h-7 w-7 rounded-lg bg-[#E9F7F6] text-[#078F91] border border-[#078F91]/25 grid place-items-center text-xs font-bold shrink-0 mt-1">
                {i + 1}
              </span>
              <textarea
                className="input min-h-[60px] flex-1"
                value={q.text}
                disabled={readOnly}
                onChange={(e) => upd(i, { text: e.target.value })}
                placeholder="Question text"
                aria-label={`Question ${i + 1}`}
              />
              {!readOnly && (
                <div className="flex flex-col gap-1">
                  <button type="button" className="btn-ghost btn-sm !px-1.5" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" className="btn-ghost btn-sm !px-1.5" disabled={i === questions.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              {!readOnly && (
                <button type="button" className="btn-danger btn-sm !px-2 mt-1" onClick={() => onChange(questions.filter((_, k) => k !== i))} aria-label={`Delete question ${i + 1}`}>
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>

            {flexible && (
              <div className="sm:pl-10 mt-3 flex flex-wrap items-center gap-3 text-xs">
                <label className="flex items-center gap-1.5">
                  <span className="font-semibold text-[#667984]">Type</span>
                  <select
                    className="input !py-1 !px-2.5 !min-h-[32px] !w-auto text-xs"
                    value={qType}
                    disabled={readOnly}
                    onChange={(e) => switchType(i, e.target.value)}
                  >
                    <option value="single">MCQ (Single)</option>
                    <option value="multiple">Multiple Choice</option>
                    <option value="boolean">True / False</option>
                    <option value="text">Short Answer</option>
                  </select>
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="font-semibold text-[#667984]">Marks</span>
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    className="input !py-1 !px-2 !min-h-[32px] !w-16 text-xs"
                    value={q.marks ?? 1}
                    disabled={readOnly}
                    onChange={(e) => upd(i, { marks: Number(e.target.value) })}
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="font-semibold text-[#667984]">Neg. Marks</span>
                  <input
                    type="number"
                    min="0"
                    step="0.25"
                    className="input !py-1 !px-2 !min-h-[32px] !w-16 text-xs"
                    value={q.negativeMarks ?? 0}
                    disabled={readOnly}
                    onChange={(e) => upd(i, { negativeMarks: Number(e.target.value) })}
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="font-semibold text-[#667984]">Difficulty</span>
                  <select
                    className="input !py-1 !px-2.5 !min-h-[32px] !w-auto text-xs"
                    value={q.difficulty || 'medium'}
                    disabled={readOnly}
                    onChange={(e) => upd(i, { difficulty: e.target.value })}
                  >
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </label>
              </div>
            )}

            {qType === 'text' ? (
              <div className="sm:pl-10 mt-3">
                <input
                  className="input text-sm border-emerald-300 bg-emerald-50 text-emerald-800"
                  value={q.correctText || ''}
                  disabled={readOnly}
                  onChange={(e) => upd(i, { correctText: e.target.value })}
                  placeholder="Expected short answer (e.g. React Hooks)"
                  aria-label={`Question ${i + 1} expected answer`}
                />
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-2.5 mt-3 sm:pl-10">
                {q.options.map((o, j) => {
                  const isCorrect = qType === 'multiple' ? (q.correctIndices || []).includes(j) : q.correctIndex === j;
                  return (
                    <div
                      key={j}
                      className={cx(
                        'flex items-center gap-2 rounded-xl border px-2.5 transition',
                        isCorrect ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-[#DFECEB] bg-[#F1FAF9] text-[#142B38]'
                      )}
                    >
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => (qType === 'multiple' ? toggleMultiCorrect(i, j) : upd(i, { correctIndex: j }))}
                        className="shrink-0 cursor-pointer"
                        aria-label={`Mark option ${'ABCDEFGH'[j]} correct`}
                        title={qType === 'multiple' ? 'Toggle correct answer' : 'Mark as correct answer'}
                      >
                        {qType === 'multiple' ? (
                          isCorrect ? <CheckSquare className="h-5 w-5 text-emerald-600" /> : <Square className="h-5 w-5 text-[#667984]" />
                        ) : isCorrect ? (
                          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                        ) : (
                          <Circle className="h-5 w-5 text-[#667984]" />
                        )}
                      </button>
                      <span className="text-xs font-bold text-[#667984]">{'ABCDEFGH'[j]}</span>
                      <input
                        className="flex-1 bg-transparent py-2.5 text-sm outline-none min-w-0 text-[#142B38] placeholder:text-[#667984]"
                        value={o}
                        disabled={readOnly || qType === 'boolean'}
                        onChange={(e) => opt(i, j, e.target.value)}
                        placeholder={`Option ${'ABCDEFGH'[j]}`}
                        aria-label={`Question ${i + 1} option ${'ABCDEFGH'[j]}`}
                      />
                    </div>
                  );
                })}
              </div>
            )}

            <div className="sm:pl-10 mt-2.5">
              <input
                className="input !py-2 text-xs"
                value={q.explanation || ''}
                disabled={readOnly}
                onChange={(e) => upd(i, { explanation: e.target.value })}
                placeholder="Explanation shown to students after submission"
                aria-label={`Question ${i + 1} explanation`}
              />
            </div>
          </div>
        );
      })}
      {!readOnly && (!fixedCount || questions.length < fixedCount) && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-soft flex-1" onClick={() => onChange([...questions, blankQuestion('single')])}>
            <Plus className="h-4 w-4" />Add MCQ Question
          </button>
          <button type="button" className="btn-ghost" onClick={() => onChange([...questions, blankQuestion('boolean')])}>
            <Plus className="h-4 w-4" />Add True / False
          </button>
          {flexible && (
            <>
              <button type="button" className="btn-ghost" onClick={() => onChange([...questions, blankQuestion('multiple')])}>
                <Plus className="h-4 w-4" />Multiple Choice
              </button>
              <button type="button" className="btn-ghost" onClick={() => onChange([...questions, blankQuestion('text')])}>
                <Plus className="h-4 w-4" />Short Answer
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Student-style preview (answers highlighted for the trainer) with Previous/Next navigation & summary. */
export function QuizPreview({ questions, title = '', passingScore = 4 }) {
  const [idx, setIdx] = useState(0);
  if (!questions?.length) return null;
  const safeIdx = Math.min(idx, questions.length - 1);
  const q = questions[safeIdx];
  const qType = q.type || 'single';

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#F1FAF9] border border-[#DFECEB] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#142B38]">
        <div>
          {title && <span className="font-bold mr-2">{title}</span>}
          <span className="text-[#667984]">
            {questions.length} Questions · {questions.length} Marks · Passing Score: <b>{passingScore}/{questions.length}</b>
          </span>
        </div>
        <span className="font-bold text-[#078F91]">Question {safeIdx + 1}/{questions.length}</span>
      </div>

      <div className="flex gap-1.5">
        {questions.map((_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => setIdx(i)}
            className={cx('h-2 flex-1 rounded-full transition cursor-pointer', i === safeIdx ? 'bg-[#078F91]' : 'bg-[#DFECEB] hover:bg-[#078F91]/40')}
            aria-label={`Preview question ${i + 1}`}
          />
        ))}
      </div>

      <div className="rounded-2xl border border-[#DFECEB] bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold text-[#142B38]">
            <span className="text-[#078F91] mr-1.5">Q{safeIdx + 1}.</span>
            {q.text}
          </p>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#667984]">
            <span className="rounded-full bg-[#E9F7F6] px-2 py-0.5 text-[#078F91]">{TYPE_LABEL[qType] || 'MCQ'}</span>
            <span className="rounded-full bg-[#F1FAF9] px-2 py-0.5 border border-[#DFECEB]">{q.marks ?? 1}m</span>
          </div>
        </div>
        {qType === 'text' ? (
          <div className="mt-3 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 font-medium">
            Expected Answer: {q.correctText}
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-2 mt-3">
            {q.options.map((o, j) => {
              const ok = qType === 'multiple' ? (q.correctIndices || []).includes(j) : j === q.correctIndex;
              return (
                <div
                  key={j}
                  className={cx(
                    'rounded-xl border px-3.5 py-2.5 text-sm flex gap-2.5',
                    ok ? 'border-emerald-300 bg-emerald-50 text-emerald-800 font-medium' : 'border-[#DFECEB] text-[#142B38]'
                  )}
                >
                  <b className="text-[#667984]">{'ABCDEFGH'[j]}</b>
                  {o}
                </div>
              );
            })}
          </div>
        )}
        {q.explanation && (
          <p className="text-xs text-[#667984] mt-2.5 bg-[#F1FAF9] border border-[#DFECEB] rounded-lg px-3 py-2">
            <b className="text-[#142B38]">Explanation:</b> {q.explanation}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between gap-2">
        <button type="button" className="btn-ghost btn-sm" disabled={safeIdx === 0} onClick={() => setIdx((i) => Math.max(0, i - 1))}>
          Previous
        </button>
        <p className="text-xs text-[#667984] text-center">
          Students see options in a random order and never see answers before submitting.
        </p>
        <button type="button" className="btn-soft btn-sm" disabled={safeIdx >= questions.length - 1} onClick={() => setIdx((i) => Math.min(questions.length - 1, i + 1))}>
          Next
        </button>
      </div>
    </div>
  );
}
