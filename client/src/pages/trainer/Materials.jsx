import { useEffect, useRef, useState } from 'react';
import { Upload, FileText, Presentation, File, Trash2, Pencil, Download, Eye, Users } from 'lucide-react';
import { api, mediaUrl } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { PageHeader, Modal, Field, Select, PageLoader, EmptyState, ErrorState, Badge, useConfirm, useAction, Spinner, cx } from '../../components/ui.jsx';
import CommonStudentSelector from '../../components/CommonStudentSelector.jsx';
import { bytes, fmtDate } from '../../utils/format.js';

export const MaterialIcon = ({ type, className = 'h-5 w-5' }) => (type === 'presentation' ? <Presentation className={className} /> : type === 'pdf' || type === 'document' ? <FileText className={className} /> : <File className={className} />);

function MaterialForm({ courses, initial, onClose, onSaved }) {
  const toast = useToast();
  const [courseId, setCourseId] = useState(initial?.course?._id || courses[0]?._id || '');
  const [videoId, setVideoId] = useState(initial?.video?._id || '');
  const [title, setTitle] = useState(initial?.title || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [assignedStudentIds, setAssignedStudentIds] = useState(() =>
    Array.isArray(initial?.assignedStudents) ? initial.assignedStudents.map((s) => String(s._id || s)) : []
  );
  const [file, setFile] = useState(null);
  const [busy, run] = useAction(toast);
  const vids = useApi(() => (courseId ? api.get('/trainer/videos', { course: courseId }) : Promise.resolve({ items: [] })), [courseId]);
  useEffect(() => {
    if (!initial && !courseId && courses.length) setCourseId(String(courses[0]._id));
  }, [courseId, courses, initial]);
  const save = async () => {
    if (title.trim().length < 2) return toast.error('Enter a title');
    if (!initial && !file) return toast.error('Choose a file to upload');
    if (!initial && !courses.some((course) => String(course._id) === String(courseId))) return toast.error('Select a course from the course list');
    if (assignedStudentIds.length === 0) return toast.error('Select at least one student for this study material');
    const r = await run(async () => {
      if (initial) return api.patch(`/materials/${initial._id}`, { title, description, videoId, assignedStudents: assignedStudentIds });
      const fd = new FormData();
      fd.append('courseId', courseId);
      fd.append('videoId', videoId);
      fd.append('title', title);
      fd.append('description', description);
      fd.append('assignedStudents', JSON.stringify(assignedStudentIds));
      fd.append('file', file);
      return api.form('/materials', fd);
    }, initial ? 'Material updated' : 'Material uploaded: selected students notified');
    if (r) { onSaved(); onClose(); }
  };
  return (
    <Modal open onClose={onClose} size="lg" title={initial ? 'Edit material' : 'Upload study material'} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || assignedStudentIds.length === 0} onClick={save}>{busy && <Spinner className="h-4 w-4 !text-white" />}{initial ? 'Save' : 'Upload'}</button></>}>
      <div className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Course"><Select value={courseId} onChange={(e) => { setCourseId(e.target.value); setVideoId(''); }} disabled={Boolean(initial)}>{(initial ? [initial.course] : courses).map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}</Select></Field>
          <Field label="Chapter / video (optional)"><Select value={videoId} onChange={(e) => setVideoId(e.target.value)}><option value="">Whole course</option>{(vids.data?.items || []).map((v) => <option key={v._id} value={v._id}>{v.chapterTitle} — {v.title}</option>)}</Select></Field>
          <Field label="Title" className="sm:col-span-2"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Chapter 1 slides" /></Field>
          <Field label="Description" className="sm:col-span-2"><textarea className="input min-h-[70px]" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
          {!initial && <Field label="File" className="sm:col-span-2" hint="PDF, Word, PowerPoint, Excel, ZIP, TXT or CSV · max 25 MB"><label className="btn-ghost w-full cursor-pointer"><Upload className="h-4 w-4" /><span className="truncate">{file ? `${file.name} (${bytes(file.size)})` : 'Choose file'}</span><input type="file" className="sr-only" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.md,.zip" onChange={(e) => setFile(e.target.files[0] || null)} /></label></Field>}
        </div>
        <CommonStudentSelector
          courseId={courseId}
          selectedIds={assignedStudentIds}
          onChange={setAssignedStudentIds}
          disabled={busy}
          title="Assign Study Material To Students"
          subtitle="Only selected students can view and download this file."
        />
      </div>
    </Modal>
  );
}

export default function Materials() {
  const toast = useToast();
  const confirm = useConfirm();
  const { user } = useAuth();
  const [form, setForm] = useState(null);
  const [course, setCourse] = useState('');
  const courses = useApi(() => api.get('/trainer/courses'), []);
  const { data, loading, error, reload } = useApi(() => api.get('/materials', { course }), [course]);
  const cl = courses.data?.items || [];
  const canUpload = cl.length > 0 || Boolean(user?.canUploadWithoutTeam);
  const del = async (m) => { if (!(await confirm({ title: `Delete “${m.title}”?`, message: 'Students will no longer be able to open this file.', confirmLabel: 'Delete' }))) return; try { await api.del(`/materials/${m._id}`); toast.success('Material deleted'); reload(); } catch (e) { toast.error(e.message); } };
  const items = data?.items || [];
  return (
    <>
      <PageHeader title="Study materials" subtitle="Files you upload are available only to the students assigned to the selected course." actions={<><Select className="w-48" value={course} onChange={(e) => setCourse(e.target.value)}><option value="">All courses</option>{cl.map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}</Select><button className="btn-primary" disabled={!canUpload} onClick={() => setForm({})}><Upload className="h-4 w-4" />Upload material</button></>} />
      {error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading && !data ? (
        <PageLoader />
      ) : !items.length ? (
        <div className="card"><EmptyState title="No materials yet" text="Upload PDFs, documents or presentations for your students." /></div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 w-full min-w-0">{items.map((m, idx) => (
          <article key={m._id} className={cx('card card-hover p-4 flex gap-3.5 min-h-[148px] min-w-0 bg-white rounded-[14px] border border-[#DFECEB] shadow-xs text-[#142B38]', ['card-accent-navy', 'card-accent-teal', 'card-accent-coral', 'card-accent-purple'][idx % 4])}>
            <span className="h-11 w-11 rounded-xl bg-[#E9F7F6] text-[#078F91] grid place-items-center shrink-0 border border-[#078F91]/25 mt-0.5"><MaterialIcon type={m.type} className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1 flex flex-col justify-between">
              <div>
                <h3 className="font-bold text-[14.5px] text-[#142B38] leading-snug truncate" title={m.title}>{m.title}</h3>
                <p className="text-xs text-[#667984] mt-0.5 truncate">{m.course?.title}{m.video ? ` · ${m.video.title}` : ''}</p>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F1FAF9] border border-[#DFECEB] text-[#142B38] uppercase">{m.type}</span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F1FAF9] border border-[#DFECEB] text-[#667984]">{bytes(m.file?.size)}</span>
                  <Badge tone="teal">
                    <Users className="h-3 w-3" />
                    {Array.isArray(m.assignedStudents)
                      ? `${m.assignedStudents.length} student${m.assignedStudents.length === 1 ? '' : 's'}`
                      : 'All enrolled'}
                  </Badge>
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-[#DFECEB] flex items-center gap-1.5">
                <a className="btn-quick btn-sm !py-1 !px-3 inline-flex items-center gap-1.5 text-xs" href={mediaUrl(m.url)} target="_blank" rel="noreferrer"><Eye className="h-3.5 w-3.5" />Preview</a>
                <a className="btn-ghost btn-sm !py-1 !px-2.5 inline-flex items-center text-xs" href={mediaUrl(m.url, '&download=1')} aria-label="Download"><Download className="h-3.5 w-3.5" /></a>
                <button className="btn-ghost btn-sm !py-1 !px-2.5 inline-flex items-center text-xs" onClick={() => setForm(m)} aria-label="Edit"><Pencil className="h-3.5 w-3.5 text-[#078F91]" /></button>
                <button className="btn-danger btn-sm !py-1 !px-2.5 inline-flex items-center text-xs" onClick={() => del(m)} aria-label="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          </article>))}</div>)}
      {form && <MaterialForm courses={cl} initial={form._id ? form : null} onClose={() => setForm(null)} onSaved={reload} />}
    </>
  );
}
