import { useState } from 'react';
import { Download, Eye, Award } from 'lucide-react';
import { api, mediaUrl, download } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, PageLoader, ErrorState, EmptyState, Badge, Select, Chip, Modal, cx } from '../../components/ui.jsx';
import CertificateTemplate from '../../components/CertificateTemplate.jsx';
import { MaterialIcon } from '../trainer/Materials.jsx';
import { bytes, fmtDate } from '../../utils/format.js';

export function StudentMaterials() {
  const [course, setCourse] = useState('');
  const [type, setType] = useState('');
  const { data, error, reload } = useApi(() => api.get('/materials', { course }), [course], { events: ['material:new', 'assignment:changed'] });
  const courses = useApi(() => api.get('/student/courses'), []);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  const items = (data?.items || []).filter((m) => !type || m.type === type);
  const byCourse = items.reduce((m, x) => { const k = x.course?.title || 'Course'; (m[k] ||= {}); const ch = x.video?.chapterTitle || x.chapterTitle || 'General'; (m[k][ch] ||= []).push(x); return m; }, {});
  return (
    <>
      <PageHeader title="Study materials" subtitle="Files shared by your trainer, organised by course and chapter." actions={<Select className="w-52" value={course} onChange={(e) => setCourse(e.target.value)}><option value="">All courses</option>{(courses.data?.items || []).map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}</Select>} />
      <div className="flex flex-wrap gap-2 mb-5">{[['', 'All types'], ['pdf', 'PDF'], ['document', 'Documents'], ['presentation', 'Presentations'], ['other', 'Other']].map(([v, l]) => <Chip key={v} active={type === v} onClick={() => setType(v)}>{l}</Chip>)}</div>
      {!items.length ? <div className="card"><EmptyState title="No study materials yet" text="Materials uploaded by your trainer will appear here." /></div> : Object.entries(byCourse).map(([c, chs]) => (
        <section key={c} className="mb-7"><h2 className="font-bold text-lg text-[#142B38] mb-3">{c}</h2>
          {Object.entries(chs).map(([ch, list]) => <div key={ch} className="mb-6"><p className="text-xs font-bold uppercase tracking-wider text-[#078F91] mb-3 flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-[#078F91]" />{ch}</p>
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">{list.map((m, idx) => (
              <article key={m._id} className={cx('card card-hover p-4 flex gap-3.5 min-h-[148px] bg-white rounded-[14px] border border-[#DFECEB] shadow-xs text-[#142B38]', ['card-accent-navy', 'card-accent-teal', 'card-accent-coral', 'card-accent-purple'][idx % 4])}>
                <span className="h-11 w-11 rounded-xl bg-[#E9F7F6] text-[#078F91] grid place-items-center shrink-0 border border-[#078F91]/25 mt-0.5"><MaterialIcon type={m.type} className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="font-bold text-[14.5px] text-[#142B38] leading-snug truncate" title={m.title}>{m.title}</h3>
                    <p className="text-xs text-[#667984] mt-0.5 truncate">{m.description || m.video?.title || fmtDate(m.createdAt)}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F1FAF9] border border-[#DFECEB] text-[#142B38] uppercase">{m.type}</span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F1FAF9] border border-[#DFECEB] text-[#667984]">{bytes(m.file?.size)}</span>
                    </div>
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-[#DFECEB] flex items-center gap-2">
                    <a className="btn-quick btn-sm !py-1 !px-3 font-semibold inline-flex items-center gap-1.5 text-xs" href={mediaUrl(m.url)} target="_blank" rel="noreferrer"><Eye className="h-3.5 w-3.5" />Preview</a>
                    <a className="btn-ghost btn-sm !py-1 !px-3 inline-flex items-center gap-1.5 text-xs text-[#667984] hover:text-[#142B38]" href={mediaUrl(m.url, '&download=1')}><Download className="h-3.5 w-3.5" />Download</a>
                  </div>
                </div>
              </article>))}</div></div>)}</section>))}
    </>
  );
}

export { default as Performance } from './Performance.jsx';

export function StudentCertificates() {
  const toast = useToast();
  const [preview, setPreview] = useState(null);
  const { data, error, reload } = useApi(() => api.get('/certificates/mine'), [], { events: ['certificate:issued', 'certificate:revoked'] });
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  return (
    <>
      <PageHeader title="My certificates" subtitle="Certificates appear here automatically after the administrator approves and sends them." />
      {!(data?.items?.length) ? (
        <div className="card">
          <EmptyState title="No certificates yet" text="Complete all lessons and quizzes in a course. The administrator will review and send your official certificate." />
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {(data?.items || []).map((c) => (
            <article key={c._id} className="card card-hover flex flex-col overflow-hidden border border-[#DFECEB] bg-white shadow-xs">
              <div className="bg-[#F1FAF9] p-3 border-b border-[#DFECEB]">
                <CertificateTemplate
                  studentName={c.studentName}
                  courseName={c.courseName || c.course?.title}
                  trainingStartDate={c.trainingStartDate}
                  completionDate={c.completionDate}
                  issueDate={c.issuedAt}
                  certificateNo={c.number}
                />
              </div>
              <div className="flex flex-1 flex-col p-4">
                <h3 className="font-bold text-[#142C3A] line-clamp-2">{c.courseName || c.course?.title}</h3>
                <p className="mt-1 text-xs text-[#667984]">Issued {fmtDate(c.issuedAt)}</p>
                <p className="mt-0.5 font-mono text-[11px] font-semibold text-[#078F91]">{c.number}</p>
                <div className="mt-auto flex items-center gap-2 pt-4">
                  <button type="button" className="btn-soft btn-sm flex-1" onClick={() => setPreview(c)}>
                    <Eye className="h-4 w-4" />Preview
                  </button>
                  <button
                    type="button"
                    className="btn-primary btn-sm flex-1"
                    onClick={() => download(`/certificates/${c._id}/download`, null, `${c.number}.pdf`).catch((e) => toast.error(e.message))}
                  >
                    <Download className="h-4 w-4" />Download
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        size="xl"
        title={preview ? `${preview.courseName || preview.course?.title} · ${preview.number}` : 'Certificate Preview'}
        subtitle={preview ? `Issued on ${fmtDate(preview.issuedAt)}` : ''}
        footer={preview && (
          <div className="flex w-full items-center justify-between gap-2">
            <span className="font-mono text-xs text-[#078F91]">{preview.number}</span>
            <div className="flex items-center gap-2">
              <button type="button" className="btn-ghost" onClick={() => setPreview(null)}>Close</button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => download(`/certificates/${preview._id}/download`, null, `${preview.number}.pdf`).catch((e) => toast.error(e.message))}
              >
                <Download className="h-4 w-4" />Download PDF
              </button>
            </div>
          </div>
        )}
      >
        {preview && (
          <CertificateTemplate
            studentName={preview.studentName}
            courseName={preview.courseName || preview.course?.title}
            trainingStartDate={preview.trainingStartDate}
            completionDate={preview.completionDate}
            issueDate={preview.issuedAt}
            certificateNo={preview.number}
          />
        )}
      </Modal>
    </>
  );
}
