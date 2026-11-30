import { useRef, useState } from 'react';
import { Award, Upload, Download, Ban, Search } from 'lucide-react';
import { api, download } from '../../services/api.js';
import { useApi, useDebounce } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, SectionCard, DataTable, Tabs, SearchInput, Avatar, StatusBadge, Badge, EmptyState, Modal, Field, useConfirm, useAction, ProgressBar } from '../../components/ui.jsx';
import { fmtDate } from '../../utils/format.js';

export default function Certificates() {
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState('eligible');
  const [q, setQ] = useState('');
  const dq = useDebounce(q);
  const [issue, setIssue] = useState(null);
  const [file, setFile] = useState(null);
  const [busy, run] = useAction(toast);
  const el = useApi(() => api.get('/certificates/eligible', { q: dq }), [dq], { events: ['progress:update', 'quiz:submitted'] });
  const all = useApi(() => api.get('/certificates', { q: dq }), [dq]);
  const doIssue = async () => {
    const fd = new FormData(); fd.append('studentId', issue.student._id); fd.append('courseId', issue.courseId); if (file) fd.append('file', file);
    const r = await run(() => api.form('/certificates/issue', fd), 'Certificate issued and student notified');
    if (r) { setIssue(null); setFile(null); el.reload(); all.reload(); }
  };
  const revoke = async (c) => { if (!(await confirm({ title: 'Revoke certificate?', message: `${c.student?.name} will no longer see or download ${c.number}.`, confirmLabel: 'Revoke' }))) return; try { await api.post(`/certificates/${c._id}/revoke`); toast.success('Certificate revoked'); el.reload(); all.reload(); } catch (e) { toast.error(e.message); } };
  const dl = (c) => download(`/certificates/${c._id}/download`, null, `${c.number}.pdf`).catch((e) => toast.error(e.message));
  const issued = (all.data?.items || []);
  return (
    <>
      <PageHeader title="Certificates" subtitle="Certificates are only visible to students after you issue them." actions={<SearchInput className="w-60" value={q} onChange={setQ} placeholder="Search student or course" />} />
      <Tabs variant="capsule" value={tab} onChange={setTab} tabs={[{ id: 'eligible', label: 'Eligible students', count: el.data?.items.length }, { id: 'issued', label: 'Issued & revoked', count: issued.length }]} />
      {tab === 'eligible' ? <SectionCard className="card-accent-teal" bodyClass="overflow-hidden"><DataTable loading={el.loading} rows={(el.data?.items || []).map((r) => ({ ...r, _id: `${r.student._id}-${r.courseId}` }))} columns={[
        { key: 's', label: 'Student', render: (r) => <div className="flex items-center gap-3"><Avatar user={r.student} size={34} /><div><p className="font-semibold text-[#142C3A]">{r.student.name}</p><p className="text-xs text-[#647681]">{r.student.email}</p></div></div> },
        { key: 'c', label: 'Completed course', render: (r) => <span className="font-semibold text-[#142C3A]">{r.courseTitle}</span> }, { key: 'p', label: 'Progress', render: (r) => <div className="w-28"><ProgressBar value={r.progressPct} showLabel /></div> }, { key: 'a', label: 'Avg score', render: (r) => <span className="font-bold text-[#142C3A]">{r.avgPct}%</span> },
        { key: 'x', label: '', render: (r) => <button className="btn-primary btn-sm" onClick={() => setIssue(r)}><Award className="h-4 w-4" />Issue certificate</button> },
      ]} empty={<EmptyState title="No eligible students" text="Students become eligible when they pass every quiz in a course." />} /></SectionCard>
        : <SectionCard className="card-accent-teal" bodyClass="overflow-hidden"><DataTable loading={all.loading} rows={issued} columns={[
          { key: 'n', label: 'Certificate', render: (c) => <span className="font-mono text-xs font-bold text-[#078F91]">{c.number}</span> }, { key: 's', label: 'Student', render: (c) => <div><p className="font-semibold text-[#142C3A]">{c.student?.name}</p><p className="text-xs text-[#647681]">{c.student?.email}</p></div> },
          { key: 'c', label: 'Course', render: (c) => <span className="font-medium text-[#142C3A]">{c.course?.title}</span> }, { key: 'd', label: 'Issued', render: (c) => <span className="text-[#526B78] text-xs font-medium">{fmtDate(c.issuedAt)}</span> }, { key: 'b', label: 'Issued by', render: (c) => <span className="text-[#526B78] text-xs font-medium">{c.issuedBy?.name}</span> }, { key: 'f', label: 'Type', render: (c) => <Badge>{c.hasFile ? 'Uploaded file' : 'Generated PDF'}</Badge> }, { key: 'st', label: 'Status', render: (c) => <StatusBadge status={c.status} /> },
          { key: 'x', label: '', render: (c) => <div className="flex gap-1.5"><button className="btn-ghost btn-sm" onClick={() => dl(c)}><Download className="h-3.5 w-3.5" />Download</button>{c.status === 'issued' && <button className="btn-danger btn-sm" onClick={() => revoke(c)}><Ban className="h-3.5 w-3.5" />Revoke</button>}</div> },
        ]} empty={<EmptyState title="No certificates yet" />} /></SectionCard>}
      <Modal open={Boolean(issue)} onClose={() => setIssue(null)} title="Issue certificate" subtitle={issue && `${issue.student.name} · ${issue.courseTitle}`} footer={<><button className="btn-ghost" onClick={() => setIssue(null)}>Cancel</button><button className="btn-primary" disabled={busy} onClick={doIssue}><Award className="h-4 w-4" />Issue now</button></>}>
        <Field label="Certificate file (optional)" hint="Upload your own PDF or image. If you skip this, a branded PDF is generated automatically."><label className="btn-ghost w-full cursor-pointer"><Upload className="h-4 w-4" /><span className="truncate">{file ? file.name : 'Choose file (PDF, PNG, JPG)'}</span><input type="file" accept=".pdf,image/png,image/jpeg" className="sr-only" onChange={(e) => setFile(e.target.files[0] || null)} /></label></Field>
        <p className="text-sm text-[#647681] mt-4">The student is notified instantly and can download the certificate from their portal.</p>
      </Modal>
    </>
  );
}
