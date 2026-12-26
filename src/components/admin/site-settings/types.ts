import type { ActionModalDetailItem } from '../../forms/ActionModal.tsx';

export type SettingsTabId = 'policy' | 'charter' | 'faqs' | 'email' | 'integrations' | 'ventures';

export type PolicyAnchorId = 'identity' | 'contributions' | 'lending' | 'central';

export type SettingsModalState =
  | {
      mode: 'confirm';
      tone: 'emerald' | 'amber' | 'red';
      title: string;
      description: string;
      details?: ActionModalDetailItem[];
      confirmLabel: string;
      run: () => Promise<void>;
    }
  | {
      mode: 'notice';
      tone: 'emerald' | 'amber' | 'red';
      title: string;
      description: string;
      details?: ActionModalDetailItem[];
    };

export const settingsInputCls =
  'w-full px-3.5 py-2.5 sm:py-2 text-sm rounded-xl border border-slate-200/90 dark:border-[#1c4456] bg-white/95 dark:bg-[#001A24]/95 text-slate-900 dark:text-white placeholder:text-slate-400 shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)] focus:outline-none focus:border-emerald-600 dark:focus:border-[#00ED64]/70 focus:ring-2 focus:ring-emerald-600/20 dark:focus:ring-[#00ED64]/20 transition-colors';

export const settingsInputMonoCls = `${settingsInputCls} font-mono tabular-nums`;

export const settingsLabelCls =
  'block text-[12.5px] sm:text-[13px] font-semibold text-slate-700 dark:text-slate-200 mb-1.5';

export const settingsGlassCardBase =
  'backdrop-blur-xl border ring-1 ring-inset ring-white/80 dark:ring-white/[0.06] rounded-2xl shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]';

export const settingsInsetPanelCls =
  'rounded-xl bg-white/75 dark:bg-[#001821]/65 border border-slate-200/75 dark:border-[#163948] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-none';
