import { useEffect, useMemo, useState } from 'react';
import {
  UserCheck, Search, CheckSquare, Square, X, AlertCircle, ChevronDown, ChevronUp, Users,
} from 'lucide-react';
import { api } from '../services/api.js';
import { Avatar, Badge, Spinner, cx } from './ui.jsx';

/**
 * Reusable student-selection panel used consistently across all Trainer modules:
 * Video Upload, Video Quiz, Weekly Quiz, Assignments, Study Materials, and Live Classes.
 *
 * Each caller manages its own independent `selectedIds` state; changing `courseId`
 * automatically loads only active students assigned to the logged-in trainer for that course.
 */
export default function CommonStudentSelector({
  courseId,
  selectedIds = [],
  onChange,
  disabled = false,
  title = 'Assign to Students',
  subtitle = 'Select which students can access this content.',
  required = true,
  initialStudents = null,
}) {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(true);

  useEffect(() => {
    if (!courseId) {
      setStudents([]);
      onChange([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    api.get('/trainer/videos/trainer-students', { courseId })
      .then((res) => {
        if (cancelled) return;
        const list = res?.items || [];
        setStudents(list);
        const validSet = new Set(list.map((s) => String(s._id)));
        onChange((prev) => [...new Set((prev || []).map(String).filter((id) => validSet.has(id)))]);
      })
      .catch((e) => {
        if (cancelled) return;
        if (Array.isArray(initialStudents) && initialStudents.length) {
          setStudents(initialStudents);
        } else {
          setStudents([]);
        }
        setError(e.message || 'Could not load assigned students');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [courseId]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) =>
      (s.name || '').toLowerCase().includes(q) ||
      (s.email || '').toLowerCase().includes(q) ||
      String(s._id || '').toLowerCase().includes(q) ||
      (s.teamName || '').toLowerCase().includes(q)
    );
  }, [students, search]);

  const uniqueSelectedIds = useMemo(
    () => [...new Set((selectedIds || []).map(String).filter(Boolean))],
    [selectedIds]
  );
  const selectedSet = useMemo(() => new Set(uniqueSelectedIds), [uniqueSelectedIds]);
  const selectedStudentsList = useMemo(
    () => students.filter((s) => selectedSet.has(String(s._id))),
    [students, selectedSet]
  );

  const toggleStudent = (id) => {
    if (disabled) return;
    const sid = String(id);
    onChange((prev) => {
      const cur = [...new Set((prev || []).map(String).filter(Boolean))];
      return cur.includes(sid) ? cur.filter((x) => x !== sid) : [...cur, sid];
    });
  };

  const selectAll = () => {
    if (disabled) return;
    onChange(students.map((s) => String(s._id)));
  };

  const clearAll = () => {
    if (disabled) return;
    onChange([]);
  };

  const allSelected = students.length > 0 && uniqueSelectedIds.length === students.length;

  return (
    <section className="rounded-2xl border border-[#C7E6E5] bg-[#F7FCFC] p-4 shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-bold text-[#142C3A] flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-[#078F91] shrink-0" />
              <span>{title}</span>
            </h3>
            <Badge tone="teal">
              <Users className="h-3 w-3" /> {students.length} available
            </Badge>
          </div>
          <p className="text-xs text-[#647681] mt-0.5">{subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="btn-ghost btn-sm !text-xs !py-1 !px-2 shrink-0"
          aria-expanded={expanded}
        >
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          {expanded ? 'Collapse' : 'Expand'}
        </button>
      </div>

      {/* Selection Controls & Counter */}
      <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pb-2.5 border-b border-[#DCEBEA]">
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#142C3A] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={allSelected}
            disabled={disabled || !students.length}
            onChange={(e) => (e.target.checked ? selectAll() : clearAll())}
            className="h-4 w-4 rounded border-[#9AD3D4] text-[#078F91] focus:ring-[#078F91]"
          />
          <span>Select All</span>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[#078F91]">
            Selected: {uniqueSelectedIds.length} of {students.length} student{students.length === 1 ? '' : 's'}
          </span>
          {uniqueSelectedIds.length > 0 && (
            <button
              type="button"
              onClick={clearAll}
              disabled={disabled}
              className="btn-ghost btn-sm !text-xs !py-1 !px-2 text-rose-600 hover:!bg-rose-50 disabled:opacity-40"
            >
              <Square className="h-3 w-3" /> Clear Selection
            </button>
          )}
        </div>
      </div>

      {/* Selected Students Chips */}
      {selectedStudentsList.length > 0 && (
        <div className="mt-2.5">
          <p className="text-[11px] font-semibold text-[#647681] mb-1.5">
            Selected Students ({selectedStudentsList.length}):
          </p>
          <div className="flex flex-wrap gap-1.5">
            {selectedStudentsList.map((s) => (
              <span
                key={s._id}
                className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-full text-xs font-medium bg-white border border-[#9AD3D4] text-[#142C3A] shadow-xs"
              >
                <Avatar user={s} size={18} />
                <span className="max-w-[150px] truncate">{s.name}</span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleStudent(s._id)}
                  className="p-0.5 rounded-full text-[#647681] hover:text-rose-600 hover:bg-rose-50 transition"
                  aria-label={`Remove ${s.name}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {expanded && (
        <div className="mt-3">
          {/* Search Input */}
          <div className="relative mb-3">
            <Search className="h-4 w-4 text-[#647681] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              className="input !pl-9 !bg-white"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              disabled={disabled}
              placeholder="Search students by name, email, or ID…"
            />
          </div>

          {/* Student List */}
          {loading ? (
            <div className="py-6 text-center text-xs text-[#647681] flex items-center justify-center gap-2">
              <Spinner className="h-4 w-4" /> Loading assigned students…
            </div>
          ) : error && !students.length ? (
            <p className="text-xs text-rose-600 py-3">{error}</p>
          ) : filteredStudents.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#647681] bg-white rounded-xl border border-dashed border-[#DCEBEA]">
              {students.length === 0
                ? 'No active students are assigned to your team for this course yet.'
                : 'No students match your search.'}
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto scroll-thin grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
              {filteredStudents.map((s) => {
                const checked = selectedSet.has(String(s._id));
                const shortId = String(s._id || '').slice(-6).toUpperCase();
                return (
                  <label
                    key={s._id}
                    className={cx(
                      'flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer transition-all select-none min-w-0',
                      checked
                        ? 'border-[#078F91] bg-white ring-1 ring-[#078F91]/30 shadow-xs'
                        : 'border-[#DCEBEA] bg-white/80 hover:bg-white hover:border-[#9AD3D4]'
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleStudent(s._id)}
                      className="h-4 w-4 rounded border-[#9AD3D4] text-[#078F91] focus:ring-[#078F91] shrink-0"
                    />
                    <Avatar user={s} size={32} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <p className="text-xs font-bold text-[#142C3A] truncate">{s.name}</p>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                          Active
                        </span>
                      </div>
                      <p className="text-[11px] text-[#647681] truncate">{s.email}</p>
                      <p className="text-[10px] text-[#647681] font-mono truncate">
                        ID: {shortId}{s.teamName ? ` · ${s.teamName}` : ''}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}

      {required && !loading && !error && uniqueSelectedIds.length === 0 && (
        <p className="text-xs font-medium text-rose-600 mt-2.5 flex items-center gap-1.5">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          Select at least one student before saving or publishing.
        </p>
      )}
    </section>
  );
}
