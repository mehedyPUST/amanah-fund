'use client';

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileDown,
  Loader2,
  Printer,
  Search,
} from 'lucide-react';
import Skeleton from 'react-loading-skeleton';
import type { MemberSummary } from '../../types/cooperative.ts';
import {
  generateAndDownloadSignatureSheetDocx,
  toBengaliDigits,
} from '../../utils/signatureSheetDocx.ts';

interface SignatureMemberRow {
  id: string;
  memberCode: string;
  memberCodeNum: number;
  name: string;
  nid: string;
  mobile: string;
  status: MemberSummary['status'];
  signatureUrl?: string;
}

interface AdminSignatureSheetViewProps {
  members: MemberSummary[];
  loading: boolean;
  isBengali?: boolean;
}

const DEFAULT_TITLE = 'সদস্য তালিকা ও স্বাক্ষর';
const DEFAULT_SUBTITLE = 'আমরা নিম্নস্বাক্ষরকারী সদস্যগণ উপরোক্ত সিদ্ধান্তসমূহে সম্মতি প্রদান করছি।';

function parseMemberCodeNumber(code: string): number {
  const match = code.match(/(\d+)\s*$/);
  if (match) {
    const n = Number(match[1]);
    if (Number.isFinite(n)) return n;
  }
  return Number.MAX_SAFE_INTEGER;
}

export function AdminSignatureSheetView({
  members,
  loading,
  isBengali = true,
}: AdminSignatureSheetViewProps) {
  const [title, setTitle] = useState(DEFAULT_TITLE);
  const [subtitle, setSubtitle] = useState(DEFAULT_SUBTITLE);
  const [statusScope, setStatusScope] = useState<'active' | 'all'>('active');
  const [search, setSearch] = useState('');
  const [includeSignatures, setIncludeSignatures] = useState(true);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());
  const [brokenPreviewIds, setBrokenPreviewIds] = useState<Set<string>>(() => new Set());
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    tone: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);

  const normalizedRows = useMemo<SignatureMemberRow[]>(() => {
    return members
      .map((m) => {
        const reg = m.registrationDetails;
        const memberCode = (m.activationCredentials?.memberCode || m.memberCode || '').trim();
        return {
          id: m.id,
          memberCode,
          memberCodeNum: parseMemberCodeNumber(memberCode),
          name: (m.name || '').trim(),
          nid: (reg?.nid || '').trim(),
          mobile: (reg?.mobile || '').trim(),
          status: m.status,
          signatureUrl: reg?.signatureUrl?.trim() || undefined,
        };
      })
      .sort((a, b) => {
        if (a.memberCodeNum !== b.memberCodeNum) return a.memberCodeNum - b.memberCodeNum;
        return a.memberCode.localeCompare(b.memberCode);
      });
  }, [members]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return normalizedRows.filter((row) => {
      if (statusScope === 'active' && row.status !== 'active') return false;
      if (!q) return true;
      return (
        row.memberCode.toLowerCase().includes(q) ||
        row.name.toLowerCase().includes(q) ||
        row.nid.toLowerCase().includes(q) ||
        row.mobile.toLowerCase().includes(q)
      );
    });
  }, [normalizedRows, statusScope, search]);

  const selectedRows = useMemo(
    () => filteredRows.filter((row) => !excludedIds.has(row.id)),
    [filteredRows, excludedIds]
  );

  const selectedWithSigCount = useMemo(
    () => selectedRows.filter((row) => Boolean(row.signatureUrl)).length,
    [selectedRows]
  );

  const allFilteredSelected =
    filteredRows.length > 0 && filteredRows.every((row) => !excludedIds.has(row.id));

  const toggleRowSelection = (id: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredRows.forEach((row) => next.add(row.id));
      } else {
        filteredRows.forEach((row) => next.delete(row.id));
      }
      return next;
    });
  };

  const handleDownloadDocx = async () => {
    if (selectedRows.length === 0 || exporting) return;
    setExporting(true);
    setExportFeedback(null);
    setProgress({ done: 0, total: selectedRows.length });

    try {
      const result = await generateAndDownloadSignatureSheetDocx({
        title,
        subtitle,
        includeSignatures,
        rows: selectedRows.map((row) => ({
          memberCode: row.memberCode,
          name: row.name,
          nid: row.nid,
          mobile: row.mobile,
          signatureUrl: row.signatureUrl,
        })),
        onProgress: (done, total) => setProgress({ done, total }),
      });

      if (result.failedSignatures > 0) {
        setExportFeedback({
          tone: 'warning',
          message: isBengali
            ? `.docx ডাউনলোড হয়েছে (${toBengaliDigits(result.totalRows)} জন)। ${toBengaliDigits(result.mappedSignatures)}টি স্বাক্ষর যুক্ত হয়েছে, ${toBengaliDigits(result.failedSignatures)}টি লোড হয়নি।`
            : `Downloaded .docx (${result.totalRows} members). ${result.mappedSignatures} signatures embedded, ${result.failedSignatures} could not be loaded.`,
        });
      } else {
        setExportFeedback({
          tone: 'success',
          message: isBengali
            ? `.docx ফাইল ডাউনলোড হয়েছে — ${toBengaliDigits(result.totalRows)} জন সদস্য, ${toBengaliDigits(result.mappedSignatures)}টি স্বাক্ষর যুক্ত।`
            : `Downloaded .docx — ${result.totalRows} members, ${result.mappedSignatures} signatures embedded.`,
        });
      }
    } catch (err) {
      setExportFeedback({
        tone: 'error',
        message:
          err instanceof Error
            ? err.message
            : isBengali
              ? '.docx ফাইল তৈরি করতে সমস্যা হয়েছে।'
              : 'Failed to generate .docx file.',
      });
    } finally {
      setExporting(false);
      setProgress(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Controls panel */}
      <section className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white/90 dark:bg-slate-900/80 backdrop-blur-xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.08)] print-hidden">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
                {isBengali ? 'সদস্য তালিকা ও স্বাক্ষর (.docx)' : 'Member Signature Sheet (.docx)'}
              </h3>
              <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/70">
                Temporary
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {isBengali
                ? 'সদস্যদের প্রোফাইলের স্বাক্ষর স্বয়ংক্রিয়ভাবে ম্যাপ হয়ে Word (.docx) টেবিলে বসবে।'
                : 'Maps each member’s uploaded signature directly into an editable A4 Word (.docx) table.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              disabled={selectedRows.length === 0}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isBengali ? 'প্রিন্ট' : 'Print'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadDocx}
              disabled={loading || exporting || selectedRows.length === 0}
              className="h-9 px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold shadow-2xs disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              {exporting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>
                    {progress
                      ? `${isBengali ? 'তৈরি হচ্ছে' : 'Building'} (${progress.done}/${progress.total})`
                      : isBengali
                        ? 'তৈরি হচ্ছে...'
                        : 'Building...'}
                  </span>
                </>
              ) : (
                <>
                  <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isBengali ? '.docx ডাউনলোড' : 'Download .docx'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Editable header lines for the document */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
              {isBengali ? 'শিরোনাম' : 'Document Heading'}
            </span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
              {isBengali ? 'সম্মতি বাক্য' : 'Consent Statement'}
            </span>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
            />
          </label>
        </div>

        {/* Filter & toggle row */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setStatusScope('active')}
                className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  statusScope === 'active'
                    ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {isBengali ? 'সক্রিয় সদস্য' : 'Active only'}
              </button>
              <button
                type="button"
                onClick={() => setStatusScope('all')}
                className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  statusScope === 'all'
                    ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {isBengali ? 'সকল সদস্য' : 'All members'}
              </button>
            </div>

            <div className="relative min-w-[180px] flex-1 sm:flex-initial">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isBengali ? 'নাম, আইডি, মোবাইল...' : 'Search name, ID, mobile...'}
                className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none px-1">
              <input
                type="checkbox"
                checked={includeSignatures}
                onChange={(e) => setIncludeSignatures(e.target.checked)}
                className="w-4 h-4 rounded accent-emerald-700 cursor-pointer"
              />
              <span>{isBengali ? 'স্বাক্ষর ছবি যুক্ত করুন' : 'Map signature images'}</span>
            </label>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
            <span>
              {isBengali
                ? `নির্বাচিত: ${toBengaliDigits(selectedRows.length)} জন`
                : `Selected: ${selectedRows.length}`}
            </span>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <span className="font-medium text-emerald-700 dark:text-emerald-400">
              {isBengali
                ? `স্বাক্ষর আছে: ${toBengaliDigits(selectedWithSigCount)}/${toBengaliDigits(selectedRows.length)}`
                : `Signatures: ${selectedWithSigCount}/${selectedRows.length}`}
            </span>
          </div>
        </div>

        {exportFeedback && (
          <div
            className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
              exportFeedback.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50/90 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300'
                : exportFeedback.tone === 'warning'
                  ? 'border-amber-200 bg-amber-50/90 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-300'
                  : 'border-rose-200 bg-rose-50/90 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300'
            }`}
          >
            {exportFeedback.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span>{exportFeedback.message}</span>
          </div>
        )}
      </section>

      {/* A4 Paper Preview matching the target document */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white text-black shadow-sm overflow-hidden print:border-0 print:shadow-none print:rounded-none">
        <div className="p-4 sm:p-8 space-y-4 overflow-x-auto print:p-0">
          <div className="min-w-[680px] space-y-3">
            <div className="space-y-1">
              <h4 className="text-lg font-bold text-black leading-snug">
                {title.trim() || DEFAULT_TITLE}
              </h4>
              {subtitle.trim() && (
                <p className="text-sm text-black leading-relaxed">{subtitle.trim()}</p>
              )}
            </div>

            {loading && members.length === 0 ? (
              <div className="space-y-2 py-2">
                <Skeleton height={34} count={6} />
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="border border-black/30 rounded-lg py-10 text-center text-sm text-slate-600">
                {isBengali ? 'কোনো সদস্য পাওয়া যায়নি।' : 'No matching members found.'}
              </div>
            ) : (
              <table className="w-full border-collapse text-black text-[13px] sm:text-sm">
                <thead>
                  <tr className="bg-[#eaeaea]">
                    <th className="w-8 border border-black px-2 py-2 text-center print:hidden">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        aria-label={isBengali ? 'সব নির্বাচন করুন' : 'Select all rows'}
                        className="w-3.5 h-3.5 accent-emerald-700 cursor-pointer"
                      />
                    </th>
                    <th className="w-12 border border-black px-2 py-2 font-bold text-center">
                      ক্রম
                    </th>
                    <th className="w-24 border border-black px-2.5 py-2 font-bold text-center">
                      আইডি
                    </th>
                    <th className="border border-black px-3 py-2 font-bold text-center">নাম</th>
                    <th className="w-36 border border-black px-2.5 py-2 font-bold text-center">
                      NID নম্বর
                    </th>
                    <th className="w-32 border border-black px-2.5 py-2 font-bold text-center">
                      মোবাইল
                    </th>
                    <th className="w-44 border border-black px-2.5 py-2 font-bold text-center">
                      স্বাক্ষর
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((row) => {
                    const isSelected = !excludedIds.has(row.id);
                    const serialIndex = isSelected
                      ? selectedRows.findIndex((r) => r.id === row.id) + 1
                      : null;
                    const showImg =
                      includeSignatures && row.signatureUrl && !brokenPreviewIds.has(row.id);

                    return (
                      <tr
                        key={row.id}
                        className={isSelected ? 'bg-white' : 'bg-slate-50 opacity-45 print:hidden'}
                      >
                        <td className="border border-black px-2 py-2 text-center print:hidden">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleRowSelection(row.id)}
                            aria-label={`Include ${row.name}`}
                            className="w-3.5 h-3.5 accent-emerald-700 cursor-pointer"
                          />
                        </td>
                        <td className="border border-black px-2 py-2 text-center align-middle font-serif">
                          {serialIndex ? toBengaliDigits(serialIndex) : '—'}
                        </td>
                        <td className="border border-black px-2.5 py-2 align-middle font-serif whitespace-nowrap">
                          {row.memberCode || '—'}
                        </td>
                        <td className="border border-black px-3 py-2 align-middle font-serif">
                          {row.name || '—'}
                        </td>
                        <td className="border border-black px-2.5 py-2 align-middle font-serif whitespace-nowrap">
                          {row.nid || '—'}
                        </td>
                        <td className="border border-black px-2.5 py-2 align-middle font-serif whitespace-nowrap">
                          {row.mobile || '—'}
                        </td>
                        <td className="border border-black px-2 py-1 align-middle text-center h-[48px]">
                          {showImg ? (
                            <img
                              src={row.signatureUrl}
                              alt={`${row.name} signature`}
                              loading="lazy"
                              className="max-h-10 max-w-[140px] w-auto h-auto mx-auto object-contain mix-blend-multiply"
                              onError={() => {
                                setBrokenPreviewIds((prev) => {
                                  const next = new Set(prev);
                                  next.add(row.id);
                                  return next;
                                });
                              }}
                            />
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
