import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Briefcase,
  Compass,
  Package,
  FolderTree,
  Globe,
  MapPin,
  Link2,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Clock,
  Play,
  RotateCcw,
  Pencil,
  Check,
  X,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  Info,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { formatRelativeTime, generateSafeId } from '../lib/firebase';
import {
  computeModule2Progress,
  isOverviewFieldUnavailable,
  makeInitialModule2State,
  MODULE2_STEPS_META,
} from '../lib/module2Engine';
import {
  Module2BusinessOverviewData,
  Module2CategoryItem,
  Module2EvidenceField,
  Module2ImportantInfoItem,
  Module2LocationItem,
  Module2OverallStatus,
  Module2ProductServiceItem,
  Module2Provenance,
  Module2StepStatus,
  Project,
} from '../types/seo';

interface Module2BusinessOverviewProps {
  project: Project;
  nextModuleSlug: string | null;
  nextModuleTitle: string | null;
}

type EditableCoreKey =
  | 'businessName'
  | 'industry'
  | 'businessCategory'
  | 'businessModel'
  | 'businessPurpose'
  | 'targetMarket';

function ProvenanceBadge({ provenance }: { provenance: Module2Provenance }) {
  const styles: Record<Module2Provenance, string> = {
    Extracted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'From Module 1': 'bg-sky-50 text-sky-700 border-sky-200',
    'AI Inferred': 'bg-indigo-50 text-indigo-700 border-indigo-200',
    'Worker Edited': 'bg-violet-50 text-violet-700 border-violet-200',
    Unavailable: 'bg-slate-100 text-slate-500 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[10px] font-semibold rounded-full border whitespace-nowrap ${styles[provenance]}`}
    >
      {provenance}
    </span>
  );
}

function StepStatusBadge({ status }: { status: Module2StepStatus }) {
  const map: Record<Module2StepStatus, string> = {
    Pending: 'bg-slate-100 text-slate-600 border-slate-200',
    Running: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'Partially Completed': 'bg-amber-50 text-amber-800 border-amber-200',
    Failed: 'bg-red-50 text-red-700 border-red-200',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-full border whitespace-nowrap ${map[status]}`}
    >
      {status === 'Running' && <Loader2 className="w-3 h-3 animate-spin" />}
      {status === 'Completed' && <CheckCircle2 className="w-3 h-3" />}
      {status === 'Partially Completed' && <AlertCircle className="w-3 h-3" />}
      {status === 'Failed' && <AlertCircle className="w-3 h-3" />}
      {status === 'Pending' && <Clock className="w-3 h-3" />}
      <span>{status}</span>
    </span>
  );
}

function OverallStatusBadge({ status }: { status: Module2OverallStatus }) {
  const map: Record<Module2OverallStatus, string> = {
    Idle: 'bg-slate-100 text-slate-600 border-slate-200',
    Running: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'Partially Completed': 'bg-amber-50 text-amber-800 border-amber-200',
    Failed: 'bg-red-50 text-red-700 border-red-200',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold rounded-full border whitespace-nowrap ${map[status]}`}
    >
      {status === 'Running' && <Loader2 className="w-3 h-3 animate-spin" />}
      {status === 'Completed' && <CheckCircle2 className="w-3 h-3" />}
      {(status === 'Partially Completed' || status === 'Failed') && (
        <AlertCircle className="w-3 h-3" />
      )}
      {status === 'Idle' && <Clock className="w-3 h-3" />}
      <span>{status}</span>
    </span>
  );
}

function SourceLink({ url }: { url?: string }) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  let label = url;
  try {
    const u = new URL(url);
    label = u.pathname === '/' ? u.hostname : `${u.hostname}${u.pathname}`;
  } catch {
    label = url;
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 text-[11px] font-mono text-[#4F46E5] hover:underline break-all"
    >
      <span className="truncate max-w-[260px]">{label}</span>
      <ExternalLink className="w-3 h-3 shrink-0" />
    </a>
  );
}

function formatAnalysisDate(iso?: string): string {
  if (!iso) return 'Not analyzed yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not analyzed yet';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function emptyOverview(): Module2BusinessOverviewData {
  const unavail: Module2EvidenceField = {
    value: 'Unavailable',
    sourceUrl: '',
    evidence: 'Run analysis or add manually.',
    provenance: 'Unavailable',
  };
  return {
    businessName: { ...unavail },
    industry: { ...unavail },
    businessCategory: { ...unavail },
    businessModel: { ...unavail },
    businessPurpose: { ...unavail },
    targetMarket: { ...unavail },
    operatingLocations: [],
    productsServices: [],
    categories: [],
    importantInfo: [],
    unavailableDetails: [],
    updatedAtIso: new Date().toISOString(),
  };
}

export function Module2BusinessOverview({
  project,
  nextModuleSlug,
  nextModuleTitle,
}: Module2BusinessOverviewProps) {
  const {
    user,
    module1States,
    module2States,
    runningModule2Ids,
    loadModule1State,
    loadModule2State,
    updateModule2Overview,
    runModule2Workflow,
    showToast,
  } = useWorkspace();

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [showPipeline, setShowPipeline] = useState(true);
  const [expandedSourceUrl, setExpandedSourceUrl] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Inline editor state for core evidence fields
  const [editingCoreKey, setEditingCoreKey] = useState<EditableCoreKey | null>(null);
  const [coreDraft, setCoreDraft] = useState('');

  // Inline add/edit forms for lists
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [prodDraft, setProdDraft] = useState<Partial<Module2ProductServiceItem>>({});
  const [addingProd, setAddingProd] = useState(false);

  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catDraft, setCatDraft] = useState<Partial<Module2CategoryItem>>({});
  const [addingCat, setAddingCat] = useState(false);

  const [editingLocId, setEditingLocId] = useState<string | null>(null);
  const [locDraft, setLocDraft] = useState<Partial<Module2LocationItem>>({});
  const [addingLoc, setAddingLoc] = useState(false);

  const [addingInfo, setAddingInfo] = useState(false);
  const [infoDraft, setInfoDraft] = useState<Partial<Module2ImportantInfoItem>>({});

  const autoStartedRef = useRef<Set<string>>(new Set());

  const isRunning = runningModule2Ids.includes(project.id);
  const state =
    module2States[project.id] ||
    makeInitialModule2State(user?.uid || '', project.id, project.websiteUrl);
  const m1State = module1States[project.id] || null;
  const ov = state.overview;

  // Load saved Module 2 state + Module 1 state on mount; auto-start if never analyzed
  useEffect(() => {
    let active = true;
    setLoadingInitial(true);
    setEditingCoreKey(null);
    setExpandedSourceUrl(null);

    Promise.all([loadModule1State(project.id), loadModule2State(project.id)]).then(
      ([, loadedM2]) => {
        if (!active) return;
        setLoadingInitial(false);
        if (!loadedM2 && project.websiteUrl && !autoStartedRef.current.has(project.id)) {
          autoStartedRef.current.add(project.id);
          void runModule2Workflow(project.id, { initialProject: project });
        }
      }
    );

    return () => {
      active = false;
    };
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const progress = useMemo(() => computeModule2Progress(state.steps), [state.steps]);
  const hasIncompleteOrFailed =
    state.overallStatus === 'Failed' ||
    state.overallStatus === 'Partially Completed' ||
    progress.failed > 0 ||
    (progress.completed > 0 && progress.pending > 0);

  const groqConfigError = useMemo(
    () =>
      Object.values(state.steps).some((s) =>
        /missing GROQ_API_KEY|Groq API is not configured|Groq API key was rejected|Groq model is unavailable/i.test(
          s.error || ''
        )
      ),
    [state.steps]
  );

  const persistOverview = async (nextOv: Module2BusinessOverviewData, toastMsg: string) => {
    setSavingEdit(true);
    try {
      await updateModule2Overview(project.id, nextOv);
      showToast(toastMsg, 'success');
    } finally {
      setSavingEdit(false);
    }
  };

  const startCoreEdit = (key: EditableCoreKey, field?: Module2EvidenceField) => {
    setEditingCoreKey(key);
    setCoreDraft(
      field && !isOverviewFieldUnavailable(field.value) ? field.value : ''
    );
  };

  const saveCoreEdit = async (key: EditableCoreKey) => {
    const base = ov || emptyOverview();
    const trimmed = coreDraft.trim();
    const current = base[key];
    const nextField: Module2EvidenceField = trimmed
      ? {
          value: trimmed,
          sourceUrl: current.sourceUrl || project.websiteUrl,
          evidence: current.evidence
            ? `Manually corrected (original evidence: ${current.evidence.slice(0, 140)})`
            : 'Manually entered by SEO worker.',
          provenance: 'Worker Edited',
        }
      : {
          value: 'Unavailable',
          sourceUrl: '',
          evidence: 'Cleared by SEO worker.',
          provenance: 'Unavailable',
        };
    await persistOverview(
      { ...base, [key]: nextField },
      'Saved correction to Business Overview'
    );
    setEditingCoreKey(null);
    setCoreDraft('');
  };

  const renderCoreField = (
    key: EditableCoreKey,
    label: string,
    field: Module2EvidenceField | undefined,
    multiline = false
  ) => {
    const effective = field || {
      value: 'Unavailable',
      sourceUrl: '',
      evidence: 'Not analyzed yet.',
      provenance: 'Unavailable' as Module2Provenance,
    };
    const isUnavail = isOverviewFieldUnavailable(effective.value);
    const isEditing = editingCoreKey === key;

    return (
      <div className="rounded-xl border border-[#E4E8F5] bg-[#F8F9FE] p-3.5 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {label}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <ProvenanceBadge provenance={effective.provenance} />
            {!isEditing && (
              <button
                type="button"
                aria-label={`Edit ${label}`}
                onClick={() => startCoreEdit(key, effective)}
                className="p-1 text-slate-400 hover:text-[#4F46E5] hover:bg-white rounded-md transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {isEditing ? (
          <div className="space-y-2">
            {multiline ? (
              <textarea
                rows={3}
                value={coreDraft}
                onChange={(e) => setCoreDraft(e.target.value)}
                placeholder={`Enter verified ${label.toLowerCase()}...`}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#4F46E5] focus:outline-none"
              />
            ) : (
              <input
                type="text"
                value={coreDraft}
                onChange={(e) => setCoreDraft(e.target.value)}
                placeholder={`Enter verified ${label.toLowerCase()}...`}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#4F46E5] focus:outline-none"
              />
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingCoreKey(null);
                  setCoreDraft('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <X className="w-3 h-3" />
                <span>Cancel</span>
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => void saveCoreEdit(key)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#4F46E5] rounded-lg hover:bg-[#4338CA] disabled:opacity-60"
              >
                <Check className="w-3 h-3" />
                <span>Save</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <p
              className={`text-sm leading-relaxed ${
                isUnavail ? 'text-slate-400 italic' : 'text-[#151B33] font-medium'
              }`}
            >
              {isUnavail ? 'Unavailable' : effective.value}
            </p>
            {(effective.evidence || effective.sourceUrl) && (
              <div className="pt-1.5 border-t border-slate-200/70 space-y-1">
                {effective.evidence && (
                  <p className="text-[11px] text-slate-500 leading-snug">
                    <span className="font-semibold text-slate-600">Evidence:</span>{' '}
                    {effective.evidence}
                  </p>
                )}
                <SourceLink url={effective.sourceUrl} />
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  if (loadingInitial) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-28 bg-white border border-[#E4E8F5] rounded-2xl" />
        <div className="h-36 bg-white border border-[#E4E8F5] rounded-2xl" />
        <div className="h-64 bg-white border border-[#E4E8F5] rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Hero Header */}
      <section className="rounded-2xl bg-gradient-to-r from-[#E9ECFF] via-[#F4F5FF] to-[#EEF4FF] border border-[#DCE2FA] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-full bg-white border border-[#D4DCFA] flex items-center justify-center shrink-0 shadow-xs">
            <Building2 className="w-7 h-7 text-[#4F46E5]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#151B33] leading-tight">
                Module 2: Business Overview
              </h1>
              <OverallStatusBadge status={state.overallStatus} />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 mt-1">
              <a
                href={project.websiteUrl}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-[#4F46E5] hover:underline truncate max-w-[320px]"
              >
                {project.websiteUrl}
              </a>
              <span className="text-slate-300">·</span>
              <span>
                Last analyzed:{' '}
                <strong className="font-semibold text-[#151B33]">
                  {formatAnalysisDate(state.lastAnalysisIso)}
                </strong>
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {hasIncompleteOrFailed && !isRunning && (
            <button
              type="button"
              onClick={() => void runModule2Workflow(project.id, { onlyIncomplete: true })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl hover:bg-amber-100 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Resume Incomplete</span>
            </button>
          )}
          <button
            type="button"
            disabled={isRunning}
            onClick={() => void runModule2Workflow(project.id, { onlyIncomplete: false })}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#4F46E5] to-[#6366F1] rounded-xl hover:from-[#4338CA] hover:to-[#4F46E5] disabled:opacity-60 transition-all whitespace-nowrap"
          >
            {isRunning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Analyzing...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>{state.overallStatus === 'Idle' ? 'Start Analysis' : 'Re-Run Analysis'}</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Module 1 Linked Context Strip */}
      <div className="rounded-xl border border-[#E4E8F5] bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-700 min-w-0">
          <Info className="w-4 h-4 text-[#4F46E5] shrink-0" />
          {state.module1Used || m1State?.businessOverview ? (
            <span>
              Using saved business information from <strong>Module 1</strong>
              {(state.module1BusinessName || m1State?.businessOverview?.businessName?.value) &&
              !isOverviewFieldUnavailable(
                state.module1BusinessName || m1State?.businessOverview?.businessName?.value
              ) ? (
                <>
                  {' '}
                  (
                  <strong>
                    {state.module1BusinessName || m1State?.businessOverview?.businessName?.value}
                  </strong>
                  )
                </>
              ) : null}
              .
            </span>
          ) : (
            <span>
              No saved Module 1 findings found yet — analyzing directly from{' '}
              <span className="font-mono text-[#151B33]">{project.websiteUrl}</span>.
            </span>
          )}
        </div>
        <Link
          to={`/projects/${project.id}/modules/client-goal-understanding`}
          className="text-[11px] font-semibold text-[#4F46E5] hover:underline whitespace-nowrap"
        >
          View Module 1
        </Link>
      </div>

      {/* Live Processing Status & Progress */}
      <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 shadow-[0_2px_10px_rgba(21,27,51,0.03)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-sm font-bold text-[#151B33]">
                Analysis Progress
              </h2>
              <OverallStatusBadge status={state.overallStatus} />
              <span className="text-xs font-mono font-semibold text-[#4F46E5] tabular-nums">
                {progress.percent}%
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1 truncate">
              {state.currentTaskLabel}
              {state.lastUpdatedIso ? (
                <span className="text-slate-400">
                  {' '}
                  · Updated {formatRelativeTime(new Date(state.lastUpdatedIso))}
                </span>
              ) : null}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums shrink-0">
            <span className="text-emerald-700">{progress.completed} completed</span>
            <span className="text-slate-500">{progress.pending} pending</span>
            <span className={progress.failed > 0 ? 'text-red-700 font-semibold' : 'text-slate-400'}>
              {progress.failed} failed
            </span>
            <button
              type="button"
              onClick={() => setShowPipeline((v) => !v)}
              className="inline-flex items-center gap-1 font-sans font-semibold text-[#4F46E5] hover:underline"
            >
              <span>{showPipeline ? 'Hide Steps' : 'Show Steps'}</span>
              {showPipeline ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        <div className="h-2 bg-slate-100 rounded-full overflow-hidden mt-3">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              state.overallStatus === 'Failed'
                ? 'bg-red-500'
                : state.overallStatus === 'Partially Completed'
                ? 'bg-amber-500'
                : 'bg-gradient-to-r from-[#4F46E5] to-[#10B981]'
            }`}
            style={{ width: `${progress.percent}%` }}
          />
        </div>

        {/* Actionable Groq API Notice */}
        {groqConfigError && (
          <div className="mt-3.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 space-y-0.5">
                <p className="font-semibold">
                  AI synthesis paused — Groq API configuration required
                </p>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  Real crawled pages and literal extracted facts are saved below. To complete AI classification for Industry, Business Model, and Purpose, add{' '}
                  <span className="font-mono font-semibold">GROQ_API_KEY</span> from{' '}
                  <a
                    href="https://console.groq.com/keys"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-semibold underline hover:text-amber-950"
                  >
                    Groq Console
                    <ExternalLink className="w-3 h-3" />
                  </a>{' '}
                  in <span className="font-semibold">Settings &gt; Secrets</span>, then click Resume Incomplete.
                </p>
              </div>
            </div>
            {!isRunning && (
              <button
                type="button"
                onClick={() => void runModule2Workflow(project.id, { onlyIncomplete: true })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-white border border-amber-300 rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Resume Incomplete</span>
              </button>
            )}
          </div>
        )}

        {/* 4-Step Pipeline */}
        {showPipeline && (
          <div className="mt-4 pt-3 border-t border-slate-100 grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {MODULE2_STEPS_META.map((meta) => {
              const step = state.steps[meta.stepId];
              return (
                <div
                  key={meta.stepId}
                  className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                    step.status === 'Failed'
                      ? 'bg-red-50/50 border-red-200'
                      : step.status === 'Running'
                      ? 'bg-indigo-50/50 border-indigo-200'
                      : 'bg-slate-50/60 border-slate-200/80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-[#151B33] leading-snug">
                      {meta.order}. {meta.label}
                    </span>
                    <StepStatusBadge status={step.status} />
                  </div>
                  {step.summary && (
                    <p className="text-[11px] text-slate-600 leading-snug">{step.summary}</p>
                  )}
                  {step.error && (
                    <div className="text-[11px] text-red-700 space-y-1">
                      <p>{step.error}</p>
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() =>
                          void runModule2Workflow(project.id, { retryStepId: meta.stepId })
                        }
                        className="inline-flex items-center gap-1 font-semibold underline hover:opacity-80 disabled:opacity-50"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Retry Step</span>
                      </button>
                    </div>
                  )}
                  {!step.summary && !step.error && (
                    <p className="text-[11px] text-slate-400 leading-snug">{meta.description}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Crawl Warnings & robots.txt */}
        {(state.robotsInfo || state.crawlWarnings.length > 0 || state.duplicatePagesSkipped > 0) && (
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500">
            {state.robotsInfo && (
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                {state.robotsInfo.note}
              </span>
            )}
            {state.duplicatePagesSkipped > 0 && (
              <span className="font-mono tabular-nums">
                {state.duplicatePagesSkipped} duplicate link(s) skipped
              </span>
            )}
            {state.crawlWarnings.map((w, i) => (
              <span key={i} className="text-amber-700">
                ⚠ {w}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Unavailable Information Transparency Notice */}
      {ov && ov.unavailableDetails && ov.unavailableDetails.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs text-slate-600">
          <strong className="font-semibold text-slate-800">Unavailable / Pending Verification:</strong>{' '}
          {ov.unavailableDetails.join(' · ')}
        </div>
      )}

      {/* SECTION 1: Business Information */}
      <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(21,27,51,0.03)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-[#4F46E5]" />
            <h2 className="font-display text-base font-bold text-[#151B33]">
              1. Business Information
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setAddingInfo(true);
              setInfoDraft({ label: '', value: '' });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#4F46E5] bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100"
          >
            <Plus className="w-3 h-3" />
            <span>Add Detail</span>
          </button>
        </div>

        <div className="grid md:grid-cols-2 gap-3.5">
          {renderCoreField('businessName', 'Business Name', ov?.businessName)}

          <div className="rounded-xl border border-[#E4E8F5] bg-[#F8F9FE] p-3.5 space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Website URL
            </span>
            <div>
              <a
                href={state.websiteUrl || project.websiteUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-mono font-medium text-[#4F46E5] hover:underline break-all"
              >
                <span>{state.websiteUrl || project.websiteUrl}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>
            <p className="text-[11px] text-slate-500">
              {state.crawledPages.length} unique page(s) discovered &amp; crawled
            </p>
          </div>
        </div>

        {/* Important Business Information Items */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold text-slate-600">Important Business Details</h3>
          {addingInfo && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 grid sm:grid-cols-[180px_1fr_auto] gap-2 items-center">
              <input
                type="text"
                placeholder="Label (e.g. Support Hours)"
                value={infoDraft.label || ''}
                onChange={(e) => setInfoDraft((p) => ({ ...p, label: e.target.value }))}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                placeholder="Verified value..."
                value={infoDraft.value || ''}
                onChange={(e) => setInfoDraft((p) => ({ ...p, value: e.target.value }))}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAddingInfo(false)}
                  className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!infoDraft.label?.trim() || !infoDraft.value?.trim()) return;
                    const base = ov || emptyOverview();
                    const nextInfo: Module2ImportantInfoItem = {
                      id: generateSafeId('info'),
                      label: infoDraft.label.trim(),
                      value: infoDraft.value.trim(),
                      sourceUrl: project.websiteUrl,
                      evidence: 'Manually added by SEO worker.',
                      provenance: 'Worker Edited',
                    };
                    await persistOverview(
                      { ...base, importantInfo: [...base.importantInfo, nextInfo] },
                      'Added business detail'
                    );
                    setAddingInfo(false);
                    setInfoDraft({});
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#4F46E5] rounded-lg"
                >
                  Add
                </button>
              </div>
            </div>
          )}

          {ov?.importantInfo && ov.importantInfo.length > 0 ? (
            <div className="grid sm:grid-cols-2 gap-3">
              {ov.importantInfo.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-500">{item.label}</span>
                    <div className="flex items-center gap-1.5">
                      <ProvenanceBadge provenance={item.provenance} />
                      <button
                        type="button"
                        aria-label={`Remove ${item.label}`}
                        onClick={() =>
                          void persistOverview(
                            {
                              ...ov,
                              importantInfo: ov.importantInfo.filter((x) => x.id !== item.id),
                            },
                            'Removed business detail'
                          )
                        }
                        className="p-0.5 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs font-medium text-[#151B33] break-words">{item.value}</p>
                  <div className="space-y-0.5">
                    {item.evidence && (
                      <p className="text-[11px] text-slate-500">{item.evidence}</p>
                    )}
                    <SourceLink url={item.sourceUrl} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400 italic">
              No additional contact emails, phone numbers, founding dates, or official profile links found yet.
            </p>
          )}
        </div>
      </section>

      {/* SECTION 2: Industry & Business Model */}
      <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(21,27,51,0.03)] space-y-4">
        <div className="flex items-center gap-2.5">
          <Briefcase className="w-5 h-5 text-[#4F46E5]" />
          <h2 className="font-display text-base font-bold text-[#151B33]">
            2. Industry &amp; Business Model
          </h2>
        </div>
        <div className="grid md:grid-cols-3 gap-3.5">
          {renderCoreField('industry', 'Industry', ov?.industry)}
          {renderCoreField('businessCategory', 'Business Category', ov?.businessCategory)}
          {renderCoreField('businessModel', 'Business Model', ov?.businessModel)}
        </div>
      </section>

      {/* SECTION 3: Business Purpose */}
      <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(21,27,51,0.03)] space-y-4">
        <div className="flex items-center gap-2.5">
          <Compass className="w-5 h-5 text-[#4F46E5]" />
          <h2 className="font-display text-base font-bold text-[#151B33]">
            3. Business Purpose
          </h2>
        </div>
        {renderCoreField('businessPurpose', 'Main Business Purpose', ov?.businessPurpose, true)}
      </section>

      {/* SECTION 4: Products & Services Overview */}
      <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(21,27,51,0.03)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Package className="w-5 h-5 text-[#4F46E5]" />
            <h2 className="font-display text-base font-bold text-[#151B33]">
              4. Products &amp; Services Overview
            </h2>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {ov?.productsServices.length || 0}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setAddingProd(true);
              setProdDraft({ name: '', description: '', category: '', itemType: 'Offering' });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#4F46E5] bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100"
          >
            <Plus className="w-3 h-3" />
            <span>Add Item</span>
          </button>
        </div>

        {addingProd && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-2">
            <div className="grid sm:grid-cols-3 gap-2">
              <input
                type="text"
                placeholder="Product or service name"
                value={prodDraft.name || ''}
                onChange={(e) => setProdDraft((p) => ({ ...p, name: e.target.value }))}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                placeholder="Category"
                value={prodDraft.category || ''}
                onChange={(e) => setProdDraft((p) => ({ ...p, category: e.target.value }))}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <select
                value={prodDraft.itemType || 'Offering'}
                onChange={(e) =>
                  setProdDraft((p) => ({
                    ...p,
                    itemType: e.target.value as Module2ProductServiceItem['itemType'],
                  }))
                }
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="Product">Product</option>
                <option value="Service">Service</option>
                <option value="Category">Category</option>
                <option value="Offering">Offering</option>
              </select>
            </div>
            <textarea
              rows={2}
              placeholder="Brief factual description..."
              value={prodDraft.description || ''}
              onChange={(e) => setProdDraft((p) => ({ ...p, description: e.target.value }))}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddingProd(false)}
                className="px-3 py-1 text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!prodDraft.name?.trim()) return;
                  const base = ov || emptyOverview();
                  const nextItem: Module2ProductServiceItem = {
                    id: generateSafeId('ps'),
                    name: prodDraft.name.trim(),
                    description: prodDraft.description?.trim() || 'Added by SEO worker.',
                    category: prodDraft.category?.trim() || 'General',
                    itemType: prodDraft.itemType || 'Offering',
                    sourceUrl: project.websiteUrl,
                    evidence: 'Manually added by SEO worker.',
                    provenance: 'Worker Edited',
                  };
                  await persistOverview(
                    { ...base, productsServices: [...base.productsServices, nextItem] },
                    'Added product/service'
                  );
                  setAddingProd(false);
                }}
                className="px-3 py-1 text-[11px] font-semibold text-white bg-[#4F46E5] rounded-lg"
              >
                Save Item
              </button>
            </div>
          </div>
        )}

        {ov?.productsServices && ov.productsServices.length > 0 ? (
          <div className="grid md:grid-cols-2 gap-3">
            {ov.productsServices.map((item) => {
              const isEd = editingProdId === item.id;
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#E4E8F5] bg-[#F8F9FE] p-3.5 space-y-2"
                >
                  {isEd ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={prodDraft.name ?? item.name}
                        onChange={(e) => setProdDraft((p) => ({ ...p, name: e.target.value }))}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                      <input
                        type="text"
                        value={prodDraft.category ?? item.category}
                        onChange={(e) => setProdDraft((p) => ({ ...p, category: e.target.value }))}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                      <textarea
                        rows={2}
                        value={prodDraft.description ?? item.description}
                        onChange={(e) =>
                          setProdDraft((p) => ({ ...p, description: e.target.value }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingProdId(null)}
                          className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-slate-200 rounded-lg"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const updatedList = ov.productsServices.map((x) =>
                              x.id === item.id
                                ? {
                                    ...x,
                                    name: (prodDraft.name ?? x.name).trim() || x.name,
                                    category: (prodDraft.category ?? x.category).trim() || x.category,
                                    description: (prodDraft.description ?? x.description).trim(),
                                    provenance: 'Worker Edited' as Module2Provenance,
                                  }
                                : x
                            );
                            await persistOverview(
                              { ...ov, productsServices: updatedList },
                              'Updated product/service'
                            );
                            setEditingProdId(null);
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#4F46E5] rounded-lg"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-[#151B33]">{item.name}</h3>
                          <p className="text-[11px] text-slate-500">
                            {item.itemType} · {item.category}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <ProvenanceBadge provenance={item.provenance} />
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProdId(item.id);
                              setProdDraft(item);
                            }}
                            className="p-1 text-slate-400 hover:text-[#4F46E5]"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void persistOverview(
                                {
                                  ...ov,
                                  productsServices: ov.productsServices.filter(
                                    (x) => x.id !== item.id
                                  ),
                                },
                                'Removed item'
                              )
                            }
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">{item.description}</p>
                      <div className="pt-1.5 border-t border-slate-200/70 space-y-1">
                        {item.evidence && (
                          <p className="text-[11px] text-slate-500">
                            <span className="font-semibold text-slate-600">Evidence:</span>{' '}
                            {item.evidence}
                          </p>
                        )}
                        <SourceLink url={item.sourceUrl} />
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-slate-400 italic">
            Unavailable — no specific products or services were verified on the crawled pages yet.
          </p>
        )}
      </section>

      {/* SECTION 5: Categories */}
      <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(21,27,51,0.03)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <FolderTree className="w-5 h-5 text-[#4F46E5]" />
            <h2 className="font-display text-base font-bold text-[#151B33]">
              5. Categories
            </h2>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {ov?.categories.length || 0}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setAddingCat(true);
              setCatDraft({ name: '', description: '' });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#4F46E5] bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100"
          >
            <Plus className="w-3 h-3" />
            <span>Add Category</span>
          </button>
        </div>

        {addingCat && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 grid sm:grid-cols-[200px_1fr_auto] gap-2 items-center">
            <input
              type="text"
              placeholder="Category name"
              value={catDraft.name || ''}
              onChange={(e) => setCatDraft((p) => ({ ...p, name: e.target.value }))}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              placeholder="Description..."
              value={catDraft.description || ''}
              onChange={(e) => setCatDraft((p) => ({ ...p, description: e.target.value }))}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setAddingCat(false)}
                className="px-2.5 py-1.5 text-[11px] font-semibold bg-white border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!catDraft.name?.trim()) return;
                  const base = ov || emptyOverview();
                  const nextCat: Module2CategoryItem = {
                    id: generateSafeId('cat'),
                    name: catDraft.name.trim(),
                    description: catDraft.description?.trim() || 'Added by SEO worker.',
                    sourceUrl: project.websiteUrl,
                    evidence: 'Manually added by SEO worker.',
                    provenance: 'Worker Edited',
                  };
                  await persistOverview(
                    { ...base, categories: [...base.categories, nextCat] },
                    'Added category'
                  );
                  setAddingCat(false);
                }}
                className="px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#4F46E5] rounded-lg"
              >
                Add
              </button>
            </div>
          </div>
        )}

        {ov?.categories && ov.categories.length > 0 ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {ov.categories.map((cat) => {
              const isEd = editingCatId === cat.id;
              return (
                <div
                  key={cat.id}
                  className="rounded-xl border border-[#E4E8F5] bg-[#F8F9FE] p-3 space-y-1.5"
                >
                  {isEd ? (
                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={catDraft.name ?? cat.name}
                        onChange={(e) => setCatDraft((p) => ({ ...p, name: e.target.value }))}
                        className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                      <input
                        type="text"
                        value={catDraft.description ?? cat.description}
                        onChange={(e) =>
                          setCatDraft((p) => ({ ...p, description: e.target.value }))
                        }
                        className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingCatId(null)}
                          className="px-2 py-0.5 text-[11px] bg-white border border-slate-200 rounded"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const updatedList = ov.categories.map((x) =>
                              x.id === cat.id
                                ? {
                                    ...x,
                                    name: (catDraft.name ?? x.name).trim() || x.name,
                                    description: (catDraft.description ?? x.description).trim(),
                                    provenance: 'Worker Edited' as Module2Provenance,
                                  }
                                : x
                            );
                            await persistOverview(
                              { ...ov, categories: updatedList },
                              'Updated category'
                            );
                            setEditingCatId(null);
                          }}
                          className="px-2 py-0.5 text-[11px] font-semibold text-white bg-[#4F46E5] rounded"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-xs font-bold text-[#151B33]">{cat.name}</h3>
                        <div className="flex items-center gap-1 shrink-0">
                          <ProvenanceBadge provenance={cat.provenance} />
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCatId(cat.id);
                              setCatDraft(cat);
                            }}
                            className="p-0.5 text-slate-400 hover:text-[#4F46E5]"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void persistOverview(
                                {
                                  ...ov,
                                  categories: ov.categories.filter((x) => x.id !== cat.id),
                                },
                                'Removed category'
                              )
                            }
                            className="p-0.5 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      {cat.description && (
                        <p className="text-[11px] text-slate-600 leading-snug">
                          {cat.description}
                        </p>
                      )}
                      {cat.evidence && (
                        <p className="text-[10px] text-slate-500">{cat.evidence}</p>
                      )}
                      <SourceLink url={cat.sourceUrl} />
                    </>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-slate-400 italic">
            Unavailable — no clear product or service categories were discovered yet.
          </p>
        )}
      </section>

      {/* SECTION 6: Target Market & Locations */}
      <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(21,27,51,0.03)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Globe className="w-5 h-5 text-[#4F46E5]" />
            <h2 className="font-display text-base font-bold text-[#151B33]">
              6. Target Market &amp; Locations
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setAddingLoc(true);
              setLocDraft({ location: '', role: 'Operating Location' });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#4F46E5] bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100"
          >
            <Plus className="w-3 h-3" />
            <span>Add Location</span>
          </button>
        </div>

        {renderCoreField('targetMarket', 'Target Market (Evidence-Supported Only)', ov?.targetMarket, true)}

        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#4F46E5]" />
            <span>Operating Locations</span>
          </h3>

          {addingLoc && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 grid sm:grid-cols-[1fr_180px_auto] gap-2 items-center">
              <input
                type="text"
                placeholder="City, region, country, or full address"
                value={locDraft.location || ''}
                onChange={(e) => setLocDraft((p) => ({ ...p, location: e.target.value }))}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                placeholder="Role (e.g. Headquarters)"
                value={locDraft.role || ''}
                onChange={(e) => setLocDraft((p) => ({ ...p, role: e.target.value }))}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setAddingLoc(false)}
                  className="px-2.5 py-1.5 text-[11px] font-semibold bg-white border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!locDraft.location?.trim()) return;
                    const base = ov || emptyOverview();
                    const nextLoc: Module2LocationItem = {
                      id: generateSafeId('loc'),
                      location: locDraft.location.trim(),
                      role: locDraft.role?.trim() || 'Operating Location',
                      sourceUrl: project.websiteUrl,
                      evidence: 'Manually added by SEO worker.',
                      provenance: 'Worker Edited',
                    };
                    await persistOverview(
                      { ...base, operatingLocations: [...base.operatingLocations, nextLoc] },
                      'Added operating location'
                    );
                    setAddingLoc(false);
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#4F46E5] rounded-lg"
                >
                  Add
                </button>
              </div>
            </div>
          )}

          {ov?.operatingLocations && ov.operatingLocations.length > 0 ? (
            <div className="grid sm:grid-cols-2 gap-3">
              {ov.operatingLocations.map((loc) => {
                const isEd = editingLocId === loc.id;
                return (
                  <div
                    key={loc.id}
                    className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5"
                  >
                    {isEd ? (
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          value={locDraft.location ?? loc.location}
                          onChange={(e) => setLocDraft((p) => ({ ...p, location: e.target.value }))}
                          className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                        <input
                          type="text"
                          value={locDraft.role ?? loc.role}
                          onChange={(e) => setLocDraft((p) => ({ ...p, role: e.target.value }))}
                          className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingLocId(null)}
                            className="px-2 py-0.5 text-[11px] bg-white border border-slate-200 rounded"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const updatedList = ov.operatingLocations.map((x) =>
                                x.id === loc.id
                                  ? {
                                      ...x,
                                      location: (locDraft.location ?? x.location).trim() || x.location,
                                      role: (locDraft.role ?? x.role).trim() || x.role,
                                      provenance: 'Worker Edited' as Module2Provenance,
                                    }
                                  : x
                              );
                              await persistOverview(
                                { ...ov, operatingLocations: updatedList },
                                'Updated operating location'
                              );
                              setEditingLocId(null);
                            }}
                            className="px-2 py-0.5 text-[11px] font-semibold text-white bg-[#4F46E5] rounded"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-[#151B33]">{loc.location}</p>
                            <p className="text-[11px] text-slate-500">{loc.role}</p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <ProvenanceBadge provenance={loc.provenance} />
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLocId(loc.id);
                                setLocDraft(loc);
                              }}
                              className="p-0.5 text-slate-400 hover:text-[#4F46E5]"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void persistOverview(
                                  {
                                    ...ov,
                                    operatingLocations: ov.operatingLocations.filter(
                                      (x) => x.id !== loc.id
                                    ),
                                  },
                                  'Removed location'
                                )
                              }
                              className="p-0.5 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        {loc.evidence && (
                          <p className="text-[11px] text-slate-500">{loc.evidence}</p>
                        )}
                        <SourceLink url={loc.sourceUrl} />
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-400 italic">
              Unavailable — no operating locations were supported by evidence on the crawled pages.
            </p>
          )}
        </div>
      </section>

      {/* SECTION 7: Source URLs & Evidence */}
      <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(21,27,51,0.03)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Link2 className="w-5 h-5 text-[#4F46E5]" />
            <h2 className="font-display text-base font-bold text-[#151B33]">
              7. Source URLs &amp; Evidence
            </h2>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {state.crawledPages.length} page(s)
            </span>
          </div>
          {nextModuleSlug && (
            <Link
              to={`/projects/${project.id}/modules/${nextModuleSlug}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F46E5] hover:underline"
            >
              <span>Next: {nextModuleTitle || 'Next Module'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>

        {state.crawledPages.length > 0 ? (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Page Type</th>
                  <th className="py-2.5 px-3 font-semibold">Source URL &amp; Title</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Words</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.crawledPages.map((page) => {
                  const srcMeta = state.sources.find((s) => s.url === page.url);
                  const isOpen = expandedSourceUrl === page.url;
                  return (
                    <React.Fragment key={page.url}>
                      <tr className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="inline-flex px-2 py-0.5 text-[10px] font-semibold rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {page.pageType}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 min-w-[240px]">
                          <p className="font-medium text-[#151B33] line-clamp-1">
                            {page.title || 'Untitled page'}
                          </p>
                          <SourceLink url={page.url} />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                          {page.httpStatus}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                          {page.wordCount}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setExpandedSourceUrl(isOpen ? null : page.url)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4F46E5] hover:underline"
                          >
                            <span>
                              {srcMeta ? `${srcMeta.citationCount} cited` : 'Inspect'}
                            </span>
                            {isOpen ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={5} className="p-3.5 space-y-2 text-[11px] text-slate-600">
                            {page.metaDescription && (
                              <p>
                                <strong className="text-slate-700">Meta Description:</strong>{' '}
                                {page.metaDescription}
                              </p>
                            )}
                            {page.ogSiteName && (
                              <p>
                                <strong className="text-slate-700">og:site_name:</strong>{' '}
                                {page.ogSiteName}
                              </p>
                            )}
                            {page.headings.length > 0 && (
                              <p>
                                <strong className="text-slate-700">Headings:</strong>{' '}
                                {page.headings.slice(0, 8).join(' · ')}
                              </p>
                            )}
                            {page.contactHints.length > 0 && (
                              <p>
                                <strong className="text-slate-700">Contact / Location Hints:</strong>{' '}
                                {page.contactHints.join(' · ')}
                              </p>
                            )}
                            {page.textExcerpt && (
                              <p className="text-slate-500 leading-relaxed line-clamp-4">
                                <strong className="text-slate-700">Text Excerpt:</strong>{' '}
                                {page.textExcerpt}
                              </p>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-slate-400 italic">
            No pages crawled yet. Start or retry analysis to inspect source URLs and supporting evidence.
          </p>
        )}
      </section>
    </div>
  );
}
