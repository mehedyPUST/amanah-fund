'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Code2,
  Download,
  FileJson,
  FileText,
  Landmark,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import type { LoanRequest, SignedLoanApplicationDocument } from '../types/coop.ts';
import { api } from '../utils/api.ts';
import { formatDateOnly, formatDateTime, formatMoney } from '../utils/format.ts';
import {
  downloadLoanSignedDossierPdf,
  downloadLoanSignedJson,
} from '../utils/loanDossierPdf.ts';
import { isTopModal, registerTopModal, useBodyScrollLock } from '../utils/modalLock.ts';

interface SignedLoanDossierModalProps {
  open: boolean;
  onClose: () => void;
  loan: LoanRequest | null;
  fundName?: string;
}

export function SignedLoanDossierModal({
  open,
  onClose,
  loan,
  fundName,
}: SignedLoanDossierModalProps) {
  const t = useTranslations('Loans.dossier');
  const [mounted, setMounted] = useState(false);
  const [tab, setTab] = useState<'preview' | 'json'>('preview');
  const [fetchedDoc, setFetchedDoc] = useState<SignedLoanApplicationDocument | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const modalTokenRef = useRef<symbol | null>(null);
  if (!modalTokenRef.current) {
    modalTokenRef.current = Symbol('SignedLoanDossierModal');
  }

  useEffect(() => {
    setMounted(true);
  }, []);

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open || !loan) {
      setFetchedDoc(null);
      setLoading(false);
      return;
    }
    setTab('preview');
    if (loan.signedApplicationJson) {
      setFetchedDoc(loan.signedApplicationJson);
      setLoading(false);
      return;
    }
    setFetchedDoc(null);
    let cancelled = false;
    setLoading(true);
    api
      .getSignedLoanDocument(loan.id)
      .then((res) => {
        if (!cancelled) setFetchedDoc(res.document);
      })
      .catch(() => {
        if (!cancelled) setFetchedDoc(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, loan]);

  useEffect(() => {
    if (!open || !modalTokenRef.current) return;
    const token = modalTokenRef.current;
    const unregister = registerTopModal(token);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopModal(token)) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      unregister();
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, onClose]);

  if (!mounted || !loan) return null;

  const docData = fetchedDoc || loan.signedApplicationJson || null;
  const ccy = docData?.request.currency || 'BDT';

  const handleDownloadPdf = async () => {
    if (!docData) return;
    setDownloadingPdf(true);
    try {
      await downloadLoanSignedDossierPdf({ loan, docData, fundName });
    } finally {
      setDownloadingPdf(false);
    }
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[75] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="signed-dossier-title"
            className="w-full max-w-3xl bg-white dark:bg-[#041A24] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-auto"
          >
            {/* Header */}
            <div className="bg-[#021923] px-5 py-4 flex items-start justify-between gap-3 border-b border-slate-800">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold uppercase tracking-wider">
                  <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t('kicker')}</span>
                </div>
                <h2
                  id="signed-dossier-title"
                  className="text-white font-semibold text-base sm:text-lg mt-0.5 truncate"
                >
                  {docData?.applicationId || loan.applicationId || loan.id} · {loan.borrowerName}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('close')}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Action & Tab Strip */}
            <div className="px-5 py-3 bg-slate-50 dark:bg-[#02141C] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-900 p-1">
                <button
                  type="button"
                  onClick={() => setTab('preview')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    tab === 'preview'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('previewTab')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('json')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    tab === 'json'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('jsonTab')}</span>
                </button>
              </div>

              {docData && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => downloadLoanSignedJson(loan, docData)}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer min-h-[38px]"
                  >
                    <FileJson className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{t('downloadJson')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={downloadingPdf}
                    onClick={() => void handleDownloadPdf()}
                    className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 min-h-[38px]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{downloadingPdf ? t('preparingPdf') : t('downloadPdf')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Body */}
            <div className="p-5 max-h-[70vh] overflow-y-auto space-y-4">
              {loading && (
                <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  {t('loading')}
                </div>
              )}

              {!loading && !docData && (
                <div className="py-10 text-center text-sm text-rose-600 dark:text-rose-400">
                  {t('unavailable')}
                </div>
              )}

              {!loading && docData && tab === 'json' && (
                <div className="space-y-2">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('shaLabel')}: <span className="font-mono break-all">{docData.documentSha256}</span>
                  </p>
                  <pre className="p-4 rounded-xl bg-slate-950 text-emerald-200 text-xs font-mono overflow-x-auto leading-relaxed border border-slate-800">
                    {JSON.stringify(docData, null, 2)}
                  </pre>
                </div>
              )}

              {!loading && docData && tab === 'preview' && (
                <div className="space-y-4">
                  {/* Application & Eligibility Snapshot */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{t('appIdLabel')}</div>
                      <div className="text-sm font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                        {docData.applicationId}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {docData.applicant.name} ({docData.applicant.memberCode})
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{t('amountSchedule')}</div>
                      <div className="text-sm font-mono font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
                        {formatMoney(docData.request.amount, ccy)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {docData.request.installmentMonths} mo × {formatMoney(docData.request.monthlyInstallment, ccy)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{t('firstDueLabel')}</div>
                      <div className="text-sm font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                        {docData.request.firstInstallmentDueDate
                          ? formatDateOnly(docData.request.firstInstallmentDueDate)
                          : '—'}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {t('capSummary', {
                          cap: formatMoney(docData.eligibilitySnapshot.effectiveMaxLoanAmount, ccy),
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Applicant Signature */}
                  <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider">
                        {t('applicantSigTitle')}
                      </span>
                      <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                        {docData.applicantSignature.authMethod.toUpperCase()} · {formatDateTime(docData.applicantSignature.signedAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {docData.applicantSignature.statement}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        SHA-256: {docData.applicantSignature.signatureHash.slice(0, 22)}...
                      </span>
                      {docData.applicantSignature.signatureImageUrl && (
                        <img
                          src={docData.applicantSignature.signatureImageUrl}
                          alt={docData.applicant.name}
                          className="h-9 max-w-[140px] object-contain rounded border border-slate-200 dark:border-slate-700 bg-white px-2"
                        />
                      )}
                    </div>
                  </div>

                  {/* Shura Committee Signatures */}
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                        {t('shuraSigTitle')}
                      </span>
                      <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                        {docData.shuraReviews.filter((r) => r.decision === 'approve').length} /{' '}
                        {docData.shuraRequiredSignatures}
                      </span>
                    </div>
                    {docData.shuraReviews.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t('shuraPending')}</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {docData.shuraReviews.map((rev, idx) => (
                          <div
                            key={`${rev.memberId}-${rev.round}-${idx}`}
                            className={`p-3 rounded-xl border text-xs ${
                              rev.decision === 'approve'
                                ? 'border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/30 dark:bg-emerald-950/15'
                                : 'border-rose-200 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 dark:text-white truncate">
                                {rev.memberName} ({rev.memberCode})
                              </span>
                              {rev.decision === 'approve' ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              ) : (
                                <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                              {formatDateTime(rev.reviewedAt)} · R{rev.round}
                            </div>
                            {rev.reason && (
                              <p className="text-[11px] text-rose-700 dark:text-rose-300 mt-1">
                                “{rev.reason}”
                              </p>
                            )}
                            <div className="text-[10px] font-mono text-slate-400 mt-1 truncate">
                              {rev.signatureHash}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Accounts Committee Disbursement */}
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40">
                    <div className="flex items-center gap-2 mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                      <Landmark className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>{t('accountsSigTitle')}</span>
                    </div>
                    {!docData.accountsDisbursement ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t('accountsPending')}</p>
                    ) : (
                      <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
                        <div className="flex flex-wrap justify-between gap-2">
                          <span>
                            {t('disbursedBy')}: <strong>{docData.accountsDisbursement.disbursedByName}</strong>
                          </span>
                          <span className="font-mono">
                            {docData.accountsDisbursement.channel.toUpperCase()} · {docData.accountsDisbursement.provider}
                          </span>
                        </div>
                        <div className="flex flex-wrap justify-between gap-2 text-slate-500 dark:text-slate-400">
                          <span>TrxID: <span className="font-mono text-slate-800 dark:text-slate-200">{docData.accountsDisbursement.transactionNumber}</span></span>
                          <span>{formatDateTime(docData.accountsDisbursement.disbursedAt)}</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 truncate">
                          {docData.accountsDisbursement.signatureHash}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                    {t('shaLabel')}: {docData.documentSha256}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
