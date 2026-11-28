import { useMemo, useState } from 'react';
import { Award, Ban, CheckCircle2, Download, Eye, Pencil, Send, ShieldCheck } from 'lucide-react';
import { api, download } from '../../services/api.js';
import { useApi, useDebounce } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import {
  Avatar, Badge, DataTable, EmptyState, ErrorState, Field, Modal, PageHeader,
  SearchInput, SectionCard, Select, Spinner, useAction, useConfirm,
} from '../../components/ui.jsx';
import CertificateTemplate from '../../components/CertificateTemplate.jsx';
import { fmtDate } from '../../utils/format.js';

const toInputDate = (d) => {
  if (!d) return '';
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? '' : dt.toISOString().slice(0, 10);
};

function CertStatusPill({ status }) {
  if (status === 'issued') return <Badge tone="green">Sent</Badge>;
  if (status === 'approved') return <Badge tone="teal">Approved</Badge>;
  if (status === 'revoked') return <Badge tone="red">Revoked</Badge>;
  return <Badge tone="amber">Pending</Badge>;
}

export default function Certificates() {
  const toast = useToast();
  const confirm = useConfirm();
  const [f, setF] = useState({ q: '', course: '', status: '', from: '', to: '' });
  const dq = useDebounce(f.q);
  const [active, setActive] = useState(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ studentName: '', courseName: '', trainingStartDate: '', completionDate: '', issueDate: '' });
  const [verifyId, setVerifyId] = useState('');
  const [verifyResult, setVerifyResult] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [busy, run] = useAction(toast);

  const params = useMemo(() => ({
    q: dq,
    course: f.course,
    status: f.status,
    from: f.from,
    to: f.to,
  }), [dq, f.course, f.status, f.from, f.to]);

  const { data, error, reload } = useApi(
    () => api.get('/certificates/eligible', params),
    [JSON.stringify(params)],
    { events: ['progress:update', 'quiz:submitted', 'certificate:eligible', 'certificate:issued', 'certificate:revoked'] }
  );
  const courses = useApi(() => api.get('/admin/courses'), []);

  const openModal = (cert, editMode = false) => {
    setActive(cert);
    setEditing(editMode);
    setForm({
      studentName: cert.studentName || cert.student?.name || '',
      courseName: cert.courseName || cert.course?.title || '',
      trainingStartDate: toInputDate(cert.trainingStartDate || cert.student?.firstLoginAt),
      completionDate: toInputDate(cert.completionDate || new Date()),
      issueDate: toInputDate(cert.issuedAt || new Date()),
    });
  };

  const saveEdits = async () => {
    if (!form.studentName.trim() || !form.courseName.trim() || !form.completionDate) {
      return toast.error('Student name, course name, and completion date are required');
    }
    if (form.trainingStartDate && form.trainingStartDate > form.completionDate) {
      return toast.error('Training starting date cannot be after completion date');
    }
    const r = await run(
      () => api.patch(`/certificates/${active._id}`, {
        studentName: form.studentName.trim(),
        courseName: form.courseName.trim(),
        trainingStartDate: form.trainingStartDate || null,
        completionDate: form.completionDate,
        issueDate: form.issueDate || undefined,
        approve: true,
      }),
      'Certificate details saved'
    );
    if (r?.certificate) {
      setActive((prev) => ({ ...prev, ...r.certificate }));
      setEditing(false);
      reload();
    }
  };

  const sendCertificate = async () => {
    if (!form.studentName.trim() || !form.courseName.trim() || !form.completionDate) {
      return toast.error('Fill in all required certificate details before sending');
    }
    if (!form.trainingStartDate) {
      setEditing(true);
      return toast.error('Training starting date is missing (no recorded first login). Please enter a verified starting date before sending.');
    }
    if (form.trainingStartDate > form.completionDate) {
      setEditing(true);
      return toast.error('Training starting date cannot be after completion date');
    }
    const isResend = active.status === 'issued';
    if (isResend && !(await confirm({
      title: 'Resend updated certificate?',
      message: `This will create version ${(active.version || 1) + 1} of ${active.number} and notify ${form.studentName}.`,
      confirmLabel: 'Resend certificate',
    }))) return;

    const r = await run(
      () => api.post('/certificates/issue', {
        studentId: active.student?._id || active.student,
        courseId: active.course?._id || active.course,
        studentName: form.studentName.trim(),
        courseName: form.courseName.trim(),
        trainingStartDate: form.trainingStartDate,
        completionDate: form.completionDate,
        issueDate: form.issueDate || toInputDate(new Date()),
        resend: isResend,
      }),
      isResend ? 'Updated certificate sent to student' : 'Certificate generated and sent to student'
    );
    if (r?.certificate) {
      setActive((prev) => ({ ...prev, ...r.certificate }));
      setEditing(false);
      reload();
    }
  };

  const revoke = async (c) => {
    if (!(await confirm({
      title: 'Revoke certificate?',
      message: `${c.studentName} will no longer see or download ${c.number}.`,
      confirmLabel: 'Revoke',
    }))) return;
    try {
      await api.post(`/certificates/${c._id}/revoke`);
      toast.success('Certificate revoked');
      reload();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const dl = (c) => download(`/certificates/${c._id}/download`, null, `${c.number || 'certificate'}.pdf`).catch((e) => toast.error(e.message));

  const verifyCode = async (e) => {
    e.preventDefault();
    if (!verifyId.trim()) return;
    setVerifying(true);
    try {
      const r = await api.get(`/certificates/verify/${encodeURIComponent(verifyId.trim())}`);
      setVerifyResult(r);
    } catch (err) {
      setVerifyResult({ valid: false, message: err.message });
    } finally {
      setVerifying(false);
    }
  };

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  const items = data?.items || [];

  return (
    <>
      <PageHeader
        title="Certificates"
        subtitle="Students who completed their courses appear here for preview, editing, and official certificate delivery."
        actions={(
          <form onSubmit={verifyCode} className="flex w-full sm:w-auto items-center gap-2">
            <input
              className="input h-10 !py-0 flex-1 sm:w-48 font-mono text-xs"
              value={verifyId}
              onChange={(e) => { setVerifyId(e.target.value); setVerifyResult(null); }}
              placeholder="Verify ID (ECO-…)"
              aria-label="Verify Certificate ID"
            />
            <button type="submit" className="btn-soft h-10 px-3.5 text-xs shrink-0" disabled={verifying}>
              {verifying ? <Spinner className="h-3.5 w-3.5" /> : <ShieldCheck className="h-4 w-4" />}
              Verify
            </button>
          </form>
        )}
      />

      {verifyResult && (
        <div className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${verifyResult.valid ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
          <div className="flex items-center gap-2.5">
            {verifyResult.valid ? <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" /> : <Ban className="h-5 w-5 text-rose-600 shrink-0" />}
            {verifyResult.valid ? (
              <span>
                <strong>Valid Certificate ({verifyResult.certificateId})</strong> — {verifyResult.studentName} · {verifyResult.courseName} · Issued {fmtDate(verifyResult.issuedAt)}
              </span>
            ) : (
              <span>{verifyResult.message || 'Invalid certificate ID'}</span>
            )}
          </div>
          <button type="button" className="text-xs font-semibold underline" onClick={() => setVerifyResult(null)}>Dismiss</button>
        </div>
      )}

      <div className="card mb-5 rounded-2xl border border-[#DFECEB] bg-white p-4 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5 items-end">
          <div className="sm:col-span-2 lg:col-span-4 min-w-0">
            <label className="label mb-1.5 block">Search student</label>
            <SearchInput
              className="w-full [&>input]:h-10 [&>input]:py-0"
              value={f.q}
              onChange={(v) => setF((s) => ({ ...s, q: v }))}
              placeholder="Student, ID, or course"
            />
          </div>
          <div className="lg:col-span-2 min-w-0">
            <label className="label mb-1.5 block">Course</label>
            <Select
              className="h-10 !py-0 w-full"
              value={f.course}
              onChange={(e) => setF((s) => ({ ...s, course: e.target.value }))}
            >
              <option value="">All courses</option>
              {(courses.data?.items || []).map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}
            </Select>
          </div>
          <div className="lg:col-span-2 min-w-0">
            <label className="label mb-1.5 block">Status</label>
            <Select
              className="h-10 !py-0 w-full"
              value={f.status}
              onChange={(e) => setF((s) => ({ ...s, status: e.target.value }))}
            >
              <option value="">All status</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="issued">Sent</option>
              <option value="revoked">Revoked</option>
            </Select>
          </div>
          <div className="lg:col-span-2 min-w-0">
            <label className="label mb-1.5 block">Completed from</label>
            <input
              type="date"
              className="input h-10 !py-0 w-full"
              value={f.from}
              onChange={(e) => setF((s) => ({ ...s, from: e.target.value }))}
            />
          </div>
          <div className="lg:col-span-2 min-w-0">
            <label className="label mb-1.5 block">Completed to</label>
            <input
              type="date"
              className="input h-10 !py-0 w-full"
              value={f.to}
              onChange={(e) => setF((s) => ({ ...s, to: e.target.value }))}
            />
          </div>
        </div>
      </div>

      {/* Desktop & tablet aligned table */}
      <SectionCard className="hidden md:block card-accent-teal" bodyClass="p-0 overflow-hidden">
        <div className="overflow-x-auto scroll-thin">
          <DataTable
            loading={!data}
            rows={items}
            columns={[
              {
                key: 's',
                label: 'Student Name',
                className: 'min-w-[210px] align-middle py-3.5',
                render: (c) => (
                  <button type="button" onClick={() => openModal(c, false)} className="flex items-center gap-3 text-left group min-w-0 max-w-[250px] cursor-pointer">
                    <Avatar user={c.student} size={36} className="shrink-0" />
                    <div className="min-w-0">
                      <p className="font-semibold text-[#142C3A] group-hover:text-[#078F91] truncate">{c.studentName}</p>
                      <p className="text-xs text-[#647681] truncate">{c.student?.email}</p>
                    </div>
                  </button>
                ),
              },
              {
                key: 'sid',
                label: 'Student ID',
                className: 'w-[115px] whitespace-nowrap align-middle py-3.5',
                render: (c) => (
                  <span className="inline-block rounded-md bg-[#F1FAF9] border border-[#DCEBEA] px-2 py-0.5 font-mono text-xs font-semibold text-[#526B78]">
                    {String(c.student?._id || c.student || '').slice(-8).toUpperCase()}
                  </span>
                ),
              },
              {
                key: 'c',
                label: 'Course Name',
                className: 'min-w-[165px] align-middle py-3.5',
                render: (c) => <span className="font-semibold text-[#142C3A] leading-snug block">{c.courseName}</span>,
              },
              {
                key: 'tr',
                label: 'Assigned Trainer',
                className: 'min-w-[130px] align-middle py-3.5',
                render: (c) => <span className="text-sm text-[#526B78]">{c.trainerName || '—'}</span>,
              },
              {
                key: 'cd',
                label: 'Completion Date',
                className: 'w-[135px] whitespace-nowrap align-middle py-3.5',
                render: (c) => <span className="text-xs font-medium text-[#526B78]">{fmtDate(c.completionDate)}</span>,
              },
              {
                key: 'st',
                label: 'Certificate Status',
                className: 'w-[140px] text-center align-middle py-3.5',
                render: (c) => (
                  <div className="inline-flex items-center justify-center gap-1.5">
                    <CertStatusPill status={c.status} />
                    {c.version > 1 && <Badge tone="slate">v{c.version}</Badge>}
                  </div>
                ),
              },
              {
                key: 'x',
                label: 'Action',
                className: 'w-[136px] text-right align-middle py-3.5 pr-4',
                render: (c) => (
                  <div className="flex flex-col gap-1.5 w-[112px] ml-auto">
                    <button type="button" className="btn-soft btn-sm w-full h-8 !px-2.5 justify-center cursor-pointer" onClick={() => openModal(c, false)}>
                      <Eye className="h-3.5 w-3.5 shrink-0" />Preview
                    </button>
                    <button type="button" className="btn-ghost btn-sm w-full h-8 !px-2.5 justify-center cursor-pointer" onClick={() => openModal(c, true)}>
                      <Pencil className="h-3.5 w-3.5 shrink-0" />Edit
                    </button>
                    <button type="button" className="btn-ghost btn-sm w-full h-8 !px-2.5 justify-center cursor-pointer" onClick={() => dl(c)}>
                      <Download className="h-3.5 w-3.5 shrink-0" />PDF
                    </button>
                    {c.status !== 'issued' ? (
                      <button type="button" className="btn-primary btn-sm w-full h-8 !px-2.5 justify-center cursor-pointer" onClick={() => openModal(c, false)}>
                        <Send className="h-3.5 w-3.5 shrink-0" />Send
                      </button>
                    ) : (
                      <button type="button" className="btn-danger btn-sm w-full h-8 !px-2.5 justify-center cursor-pointer" onClick={() => revoke(c)} title="Revoke certificate" aria-label="Revoke certificate">
                        <Ban className="h-3.5 w-3.5 shrink-0" />Revoke
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
            empty={<EmptyState title="No eligible students yet" text="Students appear automatically once they complete all lessons and quizzes in a course." />}
          />
        </div>
      </SectionCard>

      {/* Mobile card layout (320px–767px) */}
      <div className="md:hidden space-y-3">
        {!data ? (
          <div className="card p-8 flex justify-center"><Spinner /></div>
        ) : !items.length ? (
          <div className="card"><EmptyState title="No eligible students yet" text="Students appear automatically once they complete all lessons and quizzes in a course." /></div>
        ) : (
          items.map((c) => (
            <article key={c._id} className="rounded-2xl border border-[#DFECEB] bg-white p-4 shadow-xs space-y-3">
              <div className="flex items-start justify-between gap-3">
                <button type="button" onClick={() => openModal(c, false)} className="flex items-center gap-3 text-left min-w-0 flex-1">
                  <Avatar user={c.student} size={38} className="shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold text-[#142C3A] truncate">{c.studentName}</p>
                    <p className="text-xs text-[#647681] truncate">{c.student?.email}</p>
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <CertStatusPill status={c.status} />
                  {c.version > 1 && <Badge tone="slate">v{c.version}</Badge>}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-[#F7FCFC] border border-[#E6F2F1] p-3 text-xs">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wide text-[#647681]">Student ID</p>
                  <p className="font-mono font-semibold text-[#142C3A] mt-0.5 truncate">
                    {String(c.student?._id || c.student || '').slice(-8).toUpperCase()}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wide text-[#647681]">Completed</p>
                  <p className="font-medium text-[#142C3A] mt-0.5 truncate">{fmtDate(c.completionDate)}</p>
                </div>
                <div className="col-span-2 min-w-0">
                  <p className="text-[10px] uppercase tracking-wide text-[#647681]">Course</p>
                  <p className="font-semibold text-[#142C3A] mt-0.5 break-words">{c.courseName}</p>
                </div>
                <div className="col-span-2 min-w-0">
                  <p className="text-[10px] uppercase tracking-wide text-[#647681]">Assigned Trainer</p>
                  <p className="font-medium text-[#526B78] mt-0.5 truncate">{c.trainerName || '—'}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button type="button" className="btn-soft btn-sm h-9 w-full justify-center" onClick={() => openModal(c, false)}>
                  <Eye className="h-3.5 w-3.5" />Preview
                </button>
                <button type="button" className="btn-ghost btn-sm h-9 w-full justify-center" onClick={() => openModal(c, true)}>
                  <Pencil className="h-3.5 w-3.5" />Edit
                </button>
                <button type="button" className="btn-ghost btn-sm h-9 w-full justify-center" onClick={() => dl(c)}>
                  <Download className="h-3.5 w-3.5" />PDF
                </button>
                {c.status !== 'issued' ? (
                  <button type="button" className="btn-primary btn-sm h-9 w-full justify-center" onClick={() => openModal(c, false)}>
                    <Send className="h-3.5 w-3.5" />Send
                  </button>
                ) : (
                  <button type="button" className="btn-danger btn-sm h-9 w-full justify-center" onClick={() => revoke(c)}>
                    <Ban className="h-3.5 w-3.5" />Revoke
                  </button>
                )}
              </div>
            </article>
          ))
        )}
      </div>

      <Modal
        open={Boolean(active)}
        onClose={() => { setActive(null); setEditing(false); }}
        size="xl"
        title={active ? `Certificate Preview · ${active.number}` : 'Certificate Preview'}
        subtitle={active ? `${form.studentName} · ${form.courseName}` : ''}
        footer={active && (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CertStatusPill status={active.status} />
              {active.version > 1 && <Badge tone="slate">Version {active.version}</Badge>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn-ghost" onClick={() => { setActive(null); setEditing(false); }}>Cancel</button>
              <button type="button" className="btn-ghost" onClick={() => dl(active)}>
                <Download className="h-4 w-4" />Download PDF
              </button>
              {editing ? (
                <button type="button" className="btn-soft" disabled={busy} onClick={saveEdits}>
                  <CheckCircle2 className="h-4 w-4" />Save Changes
                </button>
              ) : (
                <button type="button" className="btn-soft" onClick={() => setEditing(true)}>
                  <Pencil className="h-4 w-4" />Edit Details
                </button>
              )}
              <button type="button" className="btn-primary" disabled={busy} onClick={sendCertificate}>
                <Send className="h-4 w-4" />{active.status === 'issued' ? 'Resend Certificate' : 'Send Certificate'}
              </button>
            </div>
          </div>
        )}
      >
        {active && (
          <div className="space-y-5">
            <CertificateTemplate
              studentName={form.studentName}
              courseName={form.courseName}
              trainingStartDate={form.trainingStartDate}
              completionDate={form.completionDate}
              issueDate={form.issueDate}
              certificateNo={active.number}
            />

            {!form.trainingStartDate && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>No recorded first-login date</strong> for this student yet. Click <strong>Edit Details</strong> to enter a verified Training Starting Date before sending.
                </span>
                {!editing && (
                  <button type="button" className="font-semibold underline text-amber-950" onClick={() => setEditing(true)}>
                    Set starting date
                  </button>
                )}
              </div>
            )}

            {editing && (
              <div className="space-y-3 rounded-2xl border border-[#DFECEB] bg-[#F5F9F8] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#526B78] border-b border-[#DFECEB] pb-2.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>Student ID: <strong className="font-mono text-[#142C3A]">{String(active.student?._id || active.student || '').slice(-8).toUpperCase()}</strong></span>
                    <span>Certificate ID: <strong className="font-mono text-[#078F91]">{active.number}</strong></span>
                  </div>
                  {active.lastEditedAt && (
                    <span>Last edited {fmtDate(active.lastEditedAt)}{active.editedByName ? ` by ${active.editedByName}` : ''}</span>
                  )}
                </div>
                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
                  <Field label="Student Name">
                    <input className="input h-10 !py-0" value={form.studentName} onChange={(e) => setForm((s) => ({ ...s, studentName: e.target.value }))} />
                  </Field>
                  <Field label="Course Name">
                    <input className="input h-10 !py-0" value={form.courseName} onChange={(e) => setForm((s) => ({ ...s, courseName: e.target.value }))} />
                  </Field>
                  <Field label="Training Starting Date" hint={active.hasFirstLogin ? 'Captured from first login' : 'Not yet recorded'}>
                    <input type="date" className="input h-10 !py-0" value={form.trainingStartDate} onChange={(e) => setForm((s) => ({ ...s, trainingStartDate: e.target.value }))} />
                  </Field>
                  <Field label="Completion Date">
                    <input type="date" className="input h-10 !py-0" value={form.completionDate} onChange={(e) => setForm((s) => ({ ...s, completionDate: e.target.value }))} />
                  </Field>
                  <Field label="Certificate Issue Date">
                    <input type="date" className="input h-10 !py-0" value={form.issueDate} onChange={(e) => setForm((s) => ({ ...s, issueDate: e.target.value }))} />
                  </Field>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
