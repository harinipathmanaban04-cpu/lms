import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, FileDown, FileSpreadsheet, Printer } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import logoImg from '../assets/logo.png';
import { Badge, Modal, Spinner } from './ui.jsx';
import { fmtDateTime } from '../utils/format.js';

const PAGE_SIZE = 15;

export default function ReportPreviewModal({
  open,
  onClose,
  report,
  summaryCards,
  chartData,
  filters,
  onExport,
  busy,
}) {
  const [page, setPage] = useState(1);

  const rows = report?.rows || [];
  const columns = report?.columns || [];
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const pageRows = useMemo(
    () => rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [rows, safePage]
  );

  const appliedFilters = useMemo(() => {
    const out = [];
    if (filters?.from || filters?.to) out.push(`Date: ${filters.from || 'Start'} to ${filters.to || 'Today'}`);
    if (filters?.role) out.push(`Role: ${filters.role}`);
    if (filters?.action) out.push(`Action: ${filters.action}`);
    if (filters?.status) out.push(`Status: ${filters.status}`);
    if (filters?.q) out.push(`Search: "${filters.q}"`);
    return out;
  }, [filters]);

  const generatedAt = useMemo(() => fmtDateTime(new Date()), [open, report?.title]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title="Report preview"
      subtitle="Inspect formatted summary, charts, and records before downloading"
      footer={(
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-[#667984]">
            Eco Friendly Tech Solutions · Page {safePage} of {totalPages}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-ghost btn-sm" disabled={!!busy} onClick={() => onExport('csv')}>
              {busy === 'csv' ? <Spinner className="h-3.5 w-3.5" /> : <FileSpreadsheet className="h-3.5 w-3.5" />}
              CSV
            </button>
            <button type="button" className="btn-ghost btn-sm" disabled={!!busy} onClick={() => onExport('xlsx')}>
              {busy === 'xlsx' ? <Spinner className="h-3.5 w-3.5" /> : <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />}
              Excel (XLSX)
            </button>
            <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={() => onExport('pdf')}>
              {busy === 'pdf' ? <Spinner className="h-3.5 w-3.5 !text-white" /> : <FileDown className="h-3.5 w-3.5" />}
              Download PDF
            </button>
            <button type="button" className="btn-soft btn-sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
          </div>
        </div>
      )}
    >
      <div className="space-y-5 rounded-2xl border border-[#DFECEB] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DFECEB] pb-4">
          <div className="flex items-center gap-3">
            <img src={logoImg} alt="Eco Friendly Tech Solutions" className="h-10 w-auto object-contain" />
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#078F91]">Eco Friendly Tech Solutions</p>
              <h3 className="font-display text-xl font-extrabold text-[#103D4B]">{report?.title || 'LMS Report'}</h3>
            </div>
          </div>
          <div className="text-right text-xs text-[#667984]">
            <p className="font-semibold text-[#142B38]">Generated: {generatedAt}</p>
            <p className="mt-0.5">{report?.total ?? rows.length} total record{(report?.total ?? rows.length) === 1 ? '' : 's'}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[#667984]">Applied filters:</span>
          {appliedFilters.length ? appliedFilters.map((f) => <Badge key={f} tone="teal">{f}</Badge>) : <Badge tone="slate">All dates &amp; all records</Badge>}
        </div>

        {summaryCards && (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {[
              ['Total Users', summaryCards.totalUsers],
              ['Courses', summaryCards.totalCourses],
              ['Videos', summaryCards.totalVideos],
              ['Live Classes', summaryCards.totalLiveClasses],
              ['Certificates', summaryCards.totalCertificatesIssued],
            ].map(([label, val]) => (
              <div key={label} className="rounded-xl border border-[#DFECEB] bg-[#F5F9F8] px-3 py-2.5">
                <p className="text-[11px] font-medium text-[#667984]">{label}</p>
                <p className="font-display text-lg font-extrabold text-[#103D4B]">{val ?? 0}</p>
              </div>
            ))}
          </div>
        )}

        {chartData?.length > 0 && (
          <div className="rounded-xl border border-[#DFECEB] bg-[#F9FCFC] p-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#667984]">Activity distribution by role</p>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis dataKey="role" tick={{ fontSize: 11, fill: 'var(--chart-text)' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--chart-text)' }} />
                  <Tooltip contentStyle={{ backgroundColor: 'var(--chart-tooltip-bg)', borderColor: 'var(--chart-tooltip-border)', color: 'var(--text-primary)', borderRadius: 12 }} />
                  <Bar dataKey="count" fill="#078F91" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        <div className="overflow-x-auto rounded-xl border border-[#DFECEB]">
          <table className="w-full min-w-[680px] text-left">
            <thead className="bg-[#E6F5F4]">
              <tr>
                {columns.map((c) => <th key={c.key} className="th">{c.label}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFECEB]">
              {pageRows.length ? pageRows.map((r, idx) => (
                <tr key={idx} className="hover:bg-[#F5F9F8]">
                  {columns.map((c) => (
                    <td key={c.key} className="td whitespace-nowrap text-xs text-[#142B38]">
                      {r[c.key] === '' || r[c.key] == null ? '—' : String(r[c.key])}
                    </td>
                  ))}
                </tr>
              )) : (
                <tr>
                  <td colSpan={Math.max(1, columns.length)} className="px-4 py-8 text-center text-sm text-[#667984]">
                    No records match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DFECEB] pt-3 text-xs text-[#667984]">
          <span>Eco Friendly Tech Solutions · LearningHub Admin Report</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn-ghost btn-sm !px-2"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous preview page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-semibold text-[#142B38]">Page {safePage} of {totalPages}</span>
            <button
              type="button"
              className="btn-ghost btn-sm !px-2"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next preview page"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
