import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Target,
  Building2,
  Compass,
  Users,
  TrendingUp,
  FileText,
  Download,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Clock,
  RotateCcw,
  Play,
  Upload,
  ChevronDown,
  ChevronUp,
  Pencil,
  Check,
  X,
  ArrowRight,
  History,
  Info,
  Sparkles,
  ShieldAlert,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { formatRelativeTime } from '../lib/firebase';
import {
  computeModule1Progress,
  exportModule1ReportMarkdown,
  exportModule1ReportPdf,
  makeInitialModule1State,
  MODULE1_STEPS_META,
} from '../lib/module1Engine';
import {
  Module1FinalReport,
  Module1GoalStatus,
  Module1Provenance,
  Module1ReportHistoryItem,
  Module1SeoGoal,
  Module1StepId,
  Module1StepStatus,
  Project,
} from '../types/seo';

interface Module1WorkspaceProps {
  project: Project;
  nextModuleSlug: string | null;
}

function ProvenanceTag({ value }: { value: Module1Provenance | string }) {
  const styles: Record<string, string> = {
    Extracted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Observed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'Client Provided': 'bg-sky-50 text-sky-700 border-sky-200',
    'Client Confirmed': 'bg-emerald-100 text-emerald-800 border-emerald-300',
    'Worker Approved': 'bg-sky-50 text-sky-700 border-sky-200',
    'Worker Edited': 'bg-amber-50 text-amber-800 border-amber-200',
    'AI Inferred': 'bg-indigo-50 text-indigo-700 border-indigo-200',
    'AI Recommended': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[10.5px] font-semibold rounded-full border whitespace-nowrap ${
        styles[value] || 'bg-slate-100 text-slate-600 border-slate-200'
      }`}
    >
      {value}
    </span>
  );
}

function StepStatusBadge({ status }: { status: Module1StepStatus }) {
  const map: Record<Module1StepStatus, string> = {
    Pending: 'bg-slate-100 text-slate-600 border-slate-200',
    Running: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'Partially Completed': 'bg-amber-50 text-amber-800 border-amber-200',
    Failed: 'bg-red-50 text-red-700 border-red-200',
    'Awaiting External Data': 'bg-violet-50 text-violet-700 border-violet-200',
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

function SourceLink({ url }: { url?: string }) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  let display = url;
  try {
    const u = new URL(url);
    display = u.pathname && u.pathname !== '/' ? `${u.hostname}${u.pathname}` : u.hostname;
  } catch {
    display = url;
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 text-[11px] font-mono text-[#4F46E5] hover:underline truncate max-w-[260px]"
      title={url}
    >
      <span className="truncate">{display}</span>
      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
    </a>
  );
}

function PriorityBadge({ priority }: { priority: 'High' | 'Medium' | 'Low' }) {
  const cls =
    priority === 'High'
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : priority === 'Medium'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-slate-100 text-slate-600 border-slate-200';
  return (
    <span className={`px-2 py-0.5 text-[10.5px] font-semibold rounded-full border ${cls}`}>
      {priority} Priority
    </span>
  );
}

export function Module1Workspace({ project, nextModuleSlug }: Module1WorkspaceProps) {
  const {
    user,
    module1States,
    runningModule1Ids,
    loadModule1State,
    loadModule1ReportHistory,
    updateModule1StatePatch,
    saveModule1ReportSnapshot,
    runModule1Workflow,
    showToast,
  } = useWorkspace();

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [showPipelineDetails, setShowPipelineDetails] = useState(true);
  const [showBriefPanel, setShowBriefPanel] = useState(false);
  const [briefDraft, setBriefDraft] = useState('');
  const [briefFileName, setBriefFileName] = useState('');
  const [showCrawledPages, setShowCrawledPages] = useState(false);
  const [showOverviewMore, setShowOverviewMore] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [reportHistory, setReportHistory] = useState<Module1ReportHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [selectedHistoryReport, setSelectedHistoryReport] = useState<Module1FinalReport | null>(null);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [goalDraft, setGoalDraft] = useState<{
    title: string;
    priority: 'High' | 'Medium' | 'Low';
    reasoning: string;
    proposedMetrics: string;
    status: Module1GoalStatus;
  } | null>(null);

  const autoStartedRef = useRef<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isRunning = runningModule1Ids.includes(project.id);
  const state =
    module1States[project.id] ||
    makeInitialModule1State(user?.uid || '', project.id, project.websiteUrl);

  // Load saved Module 1 state on mount / project switch & auto-start if never run
  useEffect(() => {
    let active = true;
    setLoadingInitial(true);
    setSelectedHistoryReport(null);

    loadModule1State(project.id).then((loaded) => {
      if (!active) return;
      setLoadingInitial(false);
      if (loaded) {
        setBriefDraft(loaded.clientBriefText || '');
        setBriefFileName(loaded.clientBriefFileName || '');
      } else if (project.websiteUrl && !autoStartedRef.current.has(project.id)) {
        autoStartedRef.current.add(project.id);
        void runModule1Workflow(project.id, { initialProject: project });
      }
    });

    return () => {
      active = false;
    };
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const progress = useMemo(() => computeModule1Progress(state.steps), [state.steps]);
  const hasIncompleteOrFailed = progress.failed > 0 || (progress.completed > 0 && progress.pending > 0);
  const activeReport = selectedHistoryReport || state.finalReport;

  const handleUploadBriefFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 300_000) {
      showToast('Please upload a text-based brief under 300 KB (.txt, .md, .csv, .json).', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '').slice(0, 6000);
      setBriefDraft(content);
      setBriefFileName(file.name);
      showToast(`Loaded "${file.name}" — click Apply & Re-Analyze to include it`, 'success');
    };
    reader.onerror = () => {
      showToast('Could not read this file. Try .txt or .md format.', 'error');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleApplyBriefAndAnalyze = async () => {
    await updateModule1StatePatch(project.id, {
      clientBriefText: briefDraft.slice(0, 6000),
      clientBriefFileName: briefFileName,
    });
    setShowBriefPanel(false);
    void runModule1Workflow(project.id, {
      initialProject: project,
      clientBriefText: briefDraft.slice(0, 6000),
      clientBriefFileName: briefFileName,
      onlyIncomplete: false,
    });
  };

  const handleToggleHistory = async () => {
    const next = !showHistory;
    setShowHistory(next);
    if (next) {
      setLoadingHistory(true);
      const list = await loadModule1ReportHistory(project.id);
      setReportHistory(list);
      setLoadingHistory(false);
    }
  };

  const handleSaveReportSnapshot = async () => {
    const saved = await saveModule1ReportSnapshot(project.id);
    if (saved) {
      setReportHistory((prev) => [saved, ...prev]);
      showToast('Saved snapshot to report history', 'success');
    } else {
      showToast('Run analysis first to generate a final report', 'error');
    }
  };

  const startEditGoal = (goal: Module1SeoGoal) => {
    setEditingGoalId(goal.id);
    setGoalDraft({
      title: goal.title,
      priority: goal.priority,
      reasoning: goal.reasoning,
      proposedMetrics: (goal.proposedMetrics || []).join(', '),
      status: goal.status,
    });
  };

  const saveGoalEdit = async (isPrimary: boolean, goalId: string) => {
    if (!state.seoGoals || !goalDraft) return;
    const cleanMetrics = goalDraft.proposedMetrics
      .split(/,|;|\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    const applyUpdate = (g: Module1SeoGoal): Module1SeoGoal => ({
      ...g,
      title: goalDraft.title.trim() || g.title,
      priority: goalDraft.priority,
      reasoning: goalDraft.reasoning.trim() || g.reasoning,
      proposedMetrics: cleanMetrics.length ? cleanMetrics : g.proposedMetrics,
      status:
        goalDraft.status === 'AI Recommended' ? 'Worker Edited' : goalDraft.status,
      provenance:
        goalDraft.status === 'Client Confirmed' ? 'Client Confirmed' : 'Worker Approved',
    });

    const nextSeoGoals = isPrimary
      ? {
          ...state.seoGoals,
          primaryGoal: applyUpdate(state.seoGoals.primaryGoal),
          updatedAtIso: new Date().toISOString(),
        }
      : {
          ...state.seoGoals,
          secondaryGoals: state.seoGoals.secondaryGoals.map((g) =>
            g.id === goalId ? applyUpdate(g) : g
          ),
          updatedAtIso: new Date().toISOString(),
        };

    await updateModule1StatePatch(project.id, { seoGoals: nextSeoGoals });
    setEditingGoalId(null);
    setGoalDraft(null);
    showToast('SEO goal updated and synced', 'success');
  };

  const quickUpdateGoalStatus = async (
    isPrimary: boolean,
    goalId: string,
    nextStatus: Module1GoalStatus
  ) => {
    if (!state.seoGoals) return;
    const apply = (g: Module1SeoGoal): Module1SeoGoal => ({
      ...g,
      status: nextStatus,
      provenance:
        nextStatus === 'Client Confirmed'
          ? 'Client Confirmed'
          : nextStatus === 'Worker Approved'
          ? 'Worker Approved'
          : g.provenance,
    });
    const nextSeoGoals = isPrimary
      ? {
          ...state.seoGoals,
          primaryGoal: apply(state.seoGoals.primaryGoal),
          updatedAtIso: new Date().toISOString(),
        }
      : {
          ...state.seoGoals,
          secondaryGoals: state.seoGoals.secondaryGoals.map((g) =>
            g.id === goalId ? apply(g) : g
          ),
          updatedAtIso: new Date().toISOString(),
        };
    await updateModule1StatePatch(project.id, { seoGoals: nextSeoGoals });
    showToast(`Goal marked "${nextStatus}"`, 'success');
  };

  if (loadingInitial) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-28 bg-white border border-[#E4E8F5] rounded-2xl" />
        <div className="h-44 bg-white border border-[#E4E8F5] rounded-2xl" />
        <div className="h-64 bg-white border border-[#E4E8F5] rounded-2xl" />
      </div>
    );
  }

  const bo = state.businessOverview;
  const bn = state.businessNeeds;
  const ta = state.targetAudience;
  const sg = state.seoGoals;

  return (
    <div className="space-y-5">
      {/* 1. Hero Header */}
      <section className="rounded-2xl bg-gradient-to-r from-[#E9ECFF] via-[#F4F5FF] to-[#EEF4FF] border border-[#DCE2FA] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-full bg-white border border-[#D4DCFA] flex items-center justify-center shrink-0 shadow-xs">
            <Target className="w-7 h-7 text-[#4F46E5]" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#151B33] leading-tight">
              Client &amp; Goal Understanding
            </h1>
            <p className="text-sm text-slate-600 mt-0.5 truncate">
              Automated website analysis for{' '}
              <a
                href={project.websiteUrl}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-[#4F46E5] hover:underline"
              >
                {project.websiteUrl}
              </a>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowBriefPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#151B33] bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 text-[#4F46E5]" />
            <span>{state.clientBriefText ? 'Update Client Brief' : 'Optional Client Brief'}</span>
          </button>

          {hasIncompleteOrFailed && !isRunning && (
            <button
              type="button"
              onClick={() => void runModule1Workflow(project.id, { onlyIncomplete: true })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl hover:bg-amber-100 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Resume Incomplete</span>
            </button>
          )}

          <button
            type="button"
            disabled={isRunning}
            onClick={() => void runModule1Workflow(project.id, { onlyIncomplete: false })}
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

      {/* Optional Client Brief Collapsible Drawer (never an empty required form) */}
      {showBriefPanel && (
        <section className="bg-white border border-[#DCE2FA] rounded-2xl p-5 space-y-3 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-bold text-[#151B33]">
                Optional Client Brief or Additional Business Context
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Completely optional. If no client brief exists, Module 1 runs automatically from live website content alone.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowBriefPanel(false)}
              className="text-slate-400 hover:text-slate-700"
              aria-label="Close optional brief panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.csv,.json"
              onChange={handleUploadBriefFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#4F46E5] bg-[#EEF2FF] border border-[#D4DCFA] rounded-lg hover:bg-[#E2E8FF]"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Brief (.txt / .md / .csv / .json)</span>
            </button>
            {briefFileName && (
              <span className="text-xs font-mono text-slate-600">{briefFileName}</span>
            )}
          </div>
          <textarea
            rows={4}
            maxLength={6000}
            value={briefDraft}
            onChange={(e) => setBriefDraft(e.target.value)}
            placeholder="Optional: paste any onboarding notes, service priorities, or client brief details..."
            className="w-full px-3.5 py-2.5 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 focus:border-[#4F46E5] focus:outline-none"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBriefPanel(false)}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => void handleApplyBriefAndAnalyze()}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-[#4F46E5] rounded-lg hover:bg-[#4338CA] disabled:opacity-60"
            >
              Apply Brief &amp; Run Analysis
            </button>
          </div>
        </section>
      )}

      {/* 2. Live Execution Interface (real progress from 6 backend steps) */}
      <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 shadow-[0_2px_10px_rgba(21,27,51,0.03)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-sm font-bold text-[#151B33]">
                Live Execution Progress
              </h2>
              <span
                className={`px-2.5 py-0.5 text-[11px] font-semibold rounded-full border ${
                  state.overallStatus === 'Completed'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : state.overallStatus === 'Running'
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : state.overallStatus === 'Failed'
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : state.overallStatus === 'Partially Completed'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {state.overallStatus}
              </span>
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
              onClick={() => setShowPipelineDetails((v) => !v)}
              className="inline-flex items-center gap-1 font-sans font-semibold text-[#4F46E5] hover:underline"
            >
              <span>{showPipelineDetails ? 'Hide Steps' : 'Show Steps'}</span>
              {showPipelineDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Real Progress Bar */}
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

        {/* Actionable Groq Configuration Notice */}
        {Object.values(state.steps).some((s) =>
          /missing GROQ_API_KEY|Groq API is not configured|Groq API key was rejected|Groq model is unavailable/i.test(
            s.error || ''
          )
        ) && (
          <div className="mt-3.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 space-y-0.5">
                <p className="font-semibold">
                  AI analysis paused — Groq API configuration required
                </p>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  Module 1 runs AI extraction, objectives, audience, and goal steps on Groq. Create or verify your key at{' '}
                  <a
                    href="https://console.groq.com/keys"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-semibold underline hover:text-amber-950"
                  >
                    Groq Console
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  , add <span className="font-mono font-semibold">GROQ_API_KEY</span> in{' '}
                  <span className="font-semibold">Settings &gt; Secrets</span>, then click Resume Incomplete.
                </p>
              </div>
            </div>
            {!isRunning && (
              <button
                type="button"
                onClick={() => void runModule1Workflow(project.id, { onlyIncomplete: true })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-white border border-amber-300 rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Resume Incomplete</span>
              </button>
            )}
          </div>
        )}

        {/* Step-by-Step Pipeline */}
        {showPipelineDetails && (
          <div className="mt-4 pt-3 border-t border-slate-100 grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {MODULE1_STEPS_META.map((meta) => {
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
                          void runModule1Workflow(project.id, {
                            retryStepId: meta.stepId,
                          })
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

        {/* Crawl Warnings & Robots Info */}
        {(state.crawlWarnings.length > 0 || state.robotsInfo) && (
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
            <div className="flex flex-wrap items-center gap-2">
              {state.robotsInfo && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                  <Info className="w-3 h-3" />
                  <span>{state.robotsInfo.note}</span>
                </span>
              )}
              {state.duplicatePagesSkipped > 0 && (
                <span className="text-slate-500">
                  {state.duplicatePagesSkipped} duplicate link(s) consolidated
                </span>
              )}
            </div>
            {state.crawledPages.length > 0 && (
              <button
                type="button"
                onClick={() => setShowCrawledPages((v) => !v)}
                className="font-semibold text-[#4F46E5] hover:underline"
              >
                {showCrawledPages
                  ? 'Hide Crawled Pages'
                  : `Inspect ${state.crawledPages.length} Crawled Pages`}
              </button>
            )}
          </div>
        )}

        {showCrawledPages && state.crawledPages.length > 0 && (
          <div className="mt-3 divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs">
            {state.crawledPages.map((p) => (
              <div key={p.url} className="px-3.5 py-2.5 bg-white flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-semibold text-[#151B33] mr-2">{p.pageType}</span>
                  <span className="text-slate-600">{p.title || 'Untitled page'}</span>
                  <div className="mt-0.5">
                    <SourceLink url={p.url} />
                  </div>
                </div>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                  HTTP {p.httpStatus} · {p.wordCount} words
                </span>
              </div>
            ))}
          </div>
        )}

        {state.crawlWarnings.length > 0 && (
          <div className="mt-3 space-y-1">
            {state.crawlWarnings.map((w, i) => (
              <div
                key={i}
                className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ================================================================ */}
      {/* SECTION 1: BUSINESS OVERVIEW                                     */}
      {/* ================================================================ */}
      <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(21,27,51,0.03)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5 text-[#3B5BDB]" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#151B33]">
                1. Business Overview
              </h2>
              <p className="text-xs text-slate-500">
                Automatically extracted from real crawled website pages with source URLs
              </p>
            </div>
          </div>
          <StepStatusBadge status={state.steps.extract_business.status} />
        </div>

        {!bo ? (
          <p className="text-xs text-slate-500 py-4">
            {isRunning
              ? 'Waiting for business information extraction to finish...'
              : 'No business overview extracted yet. Run or retry Step 2 above to analyze the website.'}
          </p>
        ) : (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                { label: 'Business Name', field: bo.businessName },
                { label: 'Industry', field: bo.industry },
                { label: 'Business Category', field: bo.businessCategory },
                {
                  label: 'Business Model',
                  field: {
                    value: bo.businessModel.value,
                    sourceUrl: bo.businessModel.sourceUrl,
                    provenance: bo.businessModel.provenance,
                  },
                  extra: bo.businessModel.evidence,
                },
                { label: 'Location', field: bo.location },
                { label: 'Website Purpose', field: bo.websitePurpose },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-500">
                      {item.label}
                    </span>
                    <ProvenanceTag value={item.field.provenance} />
                  </div>
                  <p
                    className={`text-sm font-semibold leading-snug ${
                      /^(not found|unable to verify)$/i.test(item.field.value)
                        ? 'text-slate-400 italic font-medium'
                        : 'text-[#151B33]'
                    }`}
                  >
                    {item.field.value || 'Not Found'}
                  </p>
                  {item.extra && (
                    <p className="text-[11px] text-slate-600 leading-snug">{item.extra}</p>
                  )}
                  <SourceLink url={item.field.sourceUrl} />
                </div>
              ))}
            </div>

            {/* Products & Services */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-bold text-[#151B33]">
                  Products &amp; Services ({bo.productsServices.length})
                </h3>
                {bo.importantPages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowOverviewMore((v) => !v)}
                    className="text-[11px] font-semibold text-[#4F46E5] hover:underline"
                  >
                    {showOverviewMore ? 'Hide Pages & Categories' : 'View Important Pages & Categories'}
                  </button>
                )}
              </div>
              {bo.productsServices.length > 0 ? (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {bo.productsServices.map((ps, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-[#151B33]">{ps.name}</span>
                        <ProvenanceTag value={ps.provenance} />
                      </div>
                      {ps.description && (
                        <p className="text-[11px] text-slate-600 leading-snug">{ps.description}</p>
                      )}
                      <SourceLink url={ps.sourceUrl} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">
                  Unable to verify specific product or service listings from accessible pages.
                </p>
              )}
            </div>

            {/* Expandable Important Pages & Categories */}
            {showOverviewMore && (
              <div className="pt-3 border-t border-slate-100 grid md:grid-cols-[240px_1fr] gap-4 text-xs">
                <div>
                  <h4 className="font-bold text-[#151B33] mb-2">Main Website Categories</h4>
                  {bo.mainCategories.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {bo.mainCategories.map((c, i) => (
                        <span
                          key={i}
                          className="px-2.5 py-1 rounded-lg bg-[#EEF2FF] text-[#3B4CE2] font-medium text-[11px]"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-slate-400 italic">None clearly detected</p>
                  )}
                </div>
                <div>
                  <h4 className="font-bold text-[#151B33] mb-2">Important Pages Discovered</h4>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {bo.importantPages.map((pg, idx) => (
                      <div key={idx} className="p-2.5 bg-white space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#151B33]">{pg.title}</span>
                          <span className="text-[10.5px] font-medium text-slate-500">{pg.pageType}</span>
                        </div>
                        <p className="text-[11px] text-slate-600">{pg.summary}</p>
                        <SourceLink url={pg.url} />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {bo.missingDetails.length > 0 && (
              <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 text-xs text-amber-900">
                <p className="font-semibold mb-1">Not Found / Unable to Verify</p>
                <p className="text-[11px] leading-relaxed">{bo.missingDetails.join(' · ')}</p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* ================================================================ */}
      {/* SECTION 2: BUSINESS NEEDS & OBJECTIVES                           */}
      {/* ================================================================ */}
      <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(21,27,51,0.03)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5 text-[#3B5BDB]" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#151B33]">
                2. Business Needs &amp; Objectives
              </h2>
              <p className="text-xs text-slate-500">
                AI analysis of website purpose, objectives, conversion paths, and growth opportunities — clearly distinguished from confirmed client instructions
              </p>
            </div>
          </div>
          <StepStatusBadge status={state.steps.analyze_objectives.status} />
        </div>

        {!bn ? (
          <p className="text-xs text-slate-500 py-4">
            {isRunning
              ? 'Waiting for business needs & objectives analysis...'
              : 'No business needs analysis yet. Run or retry Step 3 above.'}
          </p>
        ) : (
          <div className="space-y-4">
            {/* Primary Business Purpose */}
            <div className="rounded-xl bg-gradient-to-r from-[#EEF0FF] to-[#F5F7FF] border border-[#DCE0FA] p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#3B4CE2] uppercase tracking-wide">
                  Primary Business Purpose
                </span>
                <ProvenanceTag value={bn.primaryBusinessPurpose.provenance} />
              </div>
              <p className="text-sm font-semibold text-[#151B33]">
                {bn.primaryBusinessPurpose.statement}
              </p>
              <p className="text-xs text-slate-600">{bn.primaryBusinessPurpose.evidence}</p>
              <SourceLink url={bn.primaryBusinessPurpose.sourceUrl} />
            </div>

            {/* Potential Business Objectives */}
            <div>
              <h3 className="text-xs font-bold text-[#151B33] mb-2.5">
                Potential Business Objectives ({bn.potentialObjectives.length})
              </h3>
              <div className="grid md:grid-cols-2 gap-3">
                {bn.potentialObjectives.map((obj) => (
                  <div key={obj.id} className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-[#151B33]">{obj.title}</span>
                      <ProvenanceTag value={obj.provenance} />
                    </div>
                    <p className="text-slate-700 leading-relaxed">{obj.description}</p>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      <strong className="text-slate-700">Why identified:</strong> {obj.whyIdentified}
                    </p>
                    <SourceLink url={obj.sourceUrl} />
                  </div>
                ))}
              </div>
            </div>

            {/* Conversion & Growth Opportunities */}
            <div className="grid md:grid-cols-2 gap-4">
              <div className="rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] p-4 space-y-2.5">
                <h3 className="text-xs font-bold text-[#151B33]">
                  Conversion Opportunities ({bn.conversionOpportunities.length})
                </h3>
                {bn.conversionOpportunities.length > 0 ? (
                  <ul className="space-y-2 text-xs">
                    {bn.conversionOpportunities.map((co, i) => (
                      <li key={i} className="bg-white border border-slate-200/80 rounded-lg p-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#151B33]">{co.opportunity}</span>
                          <ProvenanceTag value={co.provenance} />
                        </div>
                        <p className="text-[11px] text-slate-600">{co.whyItMatters}</p>
                        <SourceLink url={co.pageUrl} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-400 italic">No explicit conversion flows detected.</p>
                )}
              </div>

              <div className="rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] p-4 space-y-2.5">
                <h3 className="text-xs font-bold text-[#151B33]">
                  Business Growth Opportunities ({bn.growthOpportunities.length})
                </h3>
                {bn.growthOpportunities.length > 0 ? (
                  <ul className="space-y-2 text-xs">
                    {bn.growthOpportunities.map((go, i) => (
                      <li key={i} className="bg-white border border-slate-200/80 rounded-lg p-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#151B33]">{go.opportunity}</span>
                          <ProvenanceTag value={go.provenance} />
                        </div>
                        <p className="text-[11px] text-slate-600">{go.reasoning}</p>
                        <SourceLink url={go.sourceUrl} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-400 italic">Insufficient evidence for growth opportunities.</p>
                )}
              </div>
            </div>

            {bn.limitations.length > 0 && (
              <p className="text-[11px] text-slate-500 flex items-start gap-1.5">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                <span>{bn.limitations.join(' · ')}</span>
              </p>
            )}
          </div>
        )}
      </section>

      {/* ================================================================ */}
      {/* SECTION 3: TARGET AUDIENCE                                       */}
      {/* ================================================================ */}
      <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(21,27,51,0.03)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5 text-[#3B5BDB]" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#151B33]">
                3. Target Audience
              </h2>
              <p className="text-xs text-slate-500">
                Evidence-backed segments, B2B/B2C classification, and search intent signals — no fabricated demographics
              </p>
            </div>
          </div>
          <StepStatusBadge status={state.steps.analyze_audience.status} />
        </div>

        {!ta ? (
          <p className="text-xs text-slate-500 py-4">
            {isRunning
              ? 'Waiting for target audience analysis...'
              : 'No target audience analysis yet. Run or retry Step 4 above.'}
          </p>
        ) : (
          <div className="space-y-4">
            {/* Classification Summary */}
            <div className="rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-500">
                  Audience Classification
                </span>
                <p className="text-sm font-bold text-[#151B33]">{ta.classification}</p>
                <p className="text-xs text-slate-600">{ta.classificationEvidence}</p>
              </div>
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#4F46E5] to-[#6366F1] text-white flex items-center justify-center font-display text-sm font-bold shrink-0">
                {ta.classification === 'Unable to Verify' ? '?' : ta.classification}
              </div>
            </div>

            {/* Customer Segments */}
            {ta.segments.length > 0 && (
              <div className="grid md:grid-cols-2 gap-3">
                {ta.segments.map((seg) => (
                  <div key={seg.id} className="rounded-xl border border-slate-200 p-4 text-xs space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm text-[#151B33]">{seg.name}</p>
                        <span className="text-[11px] text-slate-500">{seg.type}</span>
                      </div>
                      <ProvenanceTag value={seg.provenance} />
                    </div>
                    <p className="text-slate-700 leading-relaxed">{seg.description}</p>
                    {seg.needs.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {seg.needs.map((n, i) => (
                          <span
                            key={i}
                            className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px]"
                          >
                            {n}
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="text-[11px] text-slate-500">
                      <strong className="text-slate-700">Evidence:</strong> {seg.evidence}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {seg.sourceUrls.slice(0, 2).map((u) => (
                        <SourceLink key={u} url={u} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Search Intent Signals */}
            <div className="grid md:grid-cols-3 gap-3">
              {[
                { key: 'informational' as const, label: 'Informational Intent', color: 'text-sky-700 bg-sky-50 border-sky-200' },
                { key: 'commercial' as const, label: 'Commercial Intent', color: 'text-indigo-700 bg-indigo-50 border-indigo-200' },
                { key: 'transactional' as const, label: 'Transactional Intent', color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
              ].map((bucket) => {
                const items = ta.searchIntentSignals?.[bucket.key] || [];
                return (
                  <div key={bucket.key} className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-2">
                    <span className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded-md border ${bucket.color}`}>
                      {bucket.label}
                    </span>
                    {items.length > 0 ? (
                      <ul className="space-y-2">
                        {items.map((sig, i) => (
                          <li key={i} className="space-y-0.5">
                            <p className="font-medium text-[#151B33]">{sig.queryOrTopic}</p>
                            <p className="text-[11px] text-slate-500">{sig.evidence}</p>
                            <SourceLink url={sig.sourceUrl} />
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[11px] text-slate-400 italic">Insufficient evidence found.</p>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Evidence-based Locations & Honest Demographics Notice */}
            <div className="grid md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] p-3.5 space-y-1.5">
                <p className="font-bold text-[#151B33]">Potential Customer Locations</p>
                {ta.potentialLocations.length > 0 ? (
                  <ul className="space-y-1.5">
                    {ta.potentialLocations.map((loc, i) => (
                      <li key={i} className="flex flex-col gap-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#151B33]">{loc.location}</span>
                          <ProvenanceTag value={loc.provenance} />
                        </div>
                        <span className="text-[11px] text-slate-500">{loc.basis}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11px] text-slate-500 italic">
                    Unable to verify target geography from accessible website content.
                  </p>
                )}
              </div>

              <div className="rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] p-3.5 space-y-1.5">
                <p className="font-bold text-[#151B33]">Demographics Transparency</p>
                {ta.evidenceBasedDemographics.length > 0 ? (
                  <ul className="space-y-1">
                    {ta.evidenceBasedDemographics.map((d, i) => (
                      <li key={i} className="text-[11px] text-slate-700">
                        <strong>{d.label}:</strong> {d.value}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {ta.omittedDemographicsNote ||
                      'Age groups, income levels, and personal demographics were intentionally omitted because no reliable evidence was found on the website.'}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* ================================================================ */}
      {/* SECTION 4: SEO GOALS (AI-GENERATED RECOMMENDATIONS)              */}
      {/* ================================================================ */}
      <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(21,27,51,0.03)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5 text-[#3B5BDB]" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#151B33]">
                4. SEO Goals (AI Recommendations)
              </h2>
              <p className="text-xs text-slate-500">
                Generated automatically from actual business &amp; audience evidence — approve, edit, or confirm separately from AI drafts
              </p>
            </div>
          </div>
          <StepStatusBadge status={state.steps.generate_goals.status} />
        </div>

        {!sg ? (
          <p className="text-xs text-slate-500 py-4">
            {isRunning
              ? 'Waiting for SEO goal recommendations...'
              : 'No SEO goals generated yet. Run or retry Step 5 above.'}
          </p>
        ) : (
          <div className="space-y-4">
            {/* External Data Honesty Banner */}
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>{sg.externalDataNotice}</span>
            </div>

            {/* Goal Card Renderer */}
            {[
              { goal: sg.primaryGoal, isPrimary: true },
              ...sg.secondaryGoals.map((g) => ({ goal: g, isPrimary: false })),
            ].map(({ goal, isPrimary }) => {
              const isEditing = editingGoalId === goal.id;
              return (
                <div
                  key={goal.id}
                  className={`rounded-2xl border p-4 sm:p-5 space-y-2.5 ${
                    isPrimary
                      ? 'bg-gradient-to-r from-[#EEF0FF] via-[#F7F8FF] to-white border-[#C7D2FE]'
                      : 'bg-white border-slate-200'
                  } ${goal.status === 'Dismissed' ? 'opacity-55' : ''}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[10.5px] font-bold uppercase tracking-wide ${
                            isPrimary ? 'text-[#4F46E5]' : 'text-slate-500'
                          }`}
                        >
                          {isPrimary ? 'Primary SEO Goal' : 'Secondary SEO Goal'}
                        </span>
                        <PriorityBadge priority={goal.priority} />
                        <ProvenanceTag value={goal.status} />
                      </div>
                      {!isEditing && (
                        <h3 className="font-display text-sm sm:text-base font-bold text-[#151B33]">
                          {goal.title}
                        </h3>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => quickUpdateGoalStatus(isPrimary, goal.id, 'Worker Approved')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                        >
                          <Check className="w-3 h-3" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => quickUpdateGoalStatus(isPrimary, goal.id, 'Client Confirmed')}
                          className="px-2.5 py-1 text-[11px] font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100"
                        >
                          Client Confirmed
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditGoal(goal)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {isEditing && goalDraft ? (
                    <div className="space-y-3 pt-2 text-xs">
                      <div className="grid sm:grid-cols-[1fr_160px_180px] gap-2.5">
                        <input
                          type="text"
                          value={goalDraft.title}
                          onChange={(e) => setGoalDraft({ ...goalDraft, title: e.target.value })}
                          className="px-3 py-2 border border-indigo-300 rounded-lg text-slate-900 bg-white"
                          placeholder="Goal title"
                        />
                        <select
                          value={goalDraft.priority}
                          onChange={(e) =>
                            setGoalDraft({
                              ...goalDraft,
                              priority: e.target.value as 'High' | 'Medium' | 'Low',
                            })
                          }
                          className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="High">High Priority</option>
                          <option value="Medium">Medium Priority</option>
                          <option value="Low">Low Priority</option>
                        </select>
                        <select
                          value={goalDraft.status}
                          onChange={(e) =>
                            setGoalDraft({
                              ...goalDraft,
                              status: e.target.value as Module1GoalStatus,
                            })
                          }
                          className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="Worker Edited">Worker Edited</option>
                          <option value="Worker Approved">Worker Approved</option>
                          <option value="Client Confirmed">Client Confirmed</option>
                          <option value="Dismissed">Dismissed</option>
                        </select>
                      </div>
                      <textarea
                        rows={2}
                        value={goalDraft.reasoning}
                        onChange={(e) => setGoalDraft({ ...goalDraft, reasoning: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        placeholder="Reasoning"
                      />
                      <input
                        type="text"
                        value={goalDraft.proposedMetrics}
                        onChange={(e) =>
                          setGoalDraft({ ...goalDraft, proposedMetrics: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        placeholder="Proposed success metrics (comma separated)"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingGoalId(null);
                            setGoalDraft(null);
                          }}
                          className="px-3 py-1.5 bg-slate-100 text-slate-600 rounded-lg hover:bg-slate-200"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveGoalEdit(isPrimary, goal.id)}
                          className="px-3.5 py-1.5 bg-[#4F46E5] text-white font-semibold rounded-lg hover:bg-[#4338CA]"
                        >
                          Save Goal Changes
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        <strong className="text-[#151B33]">Reasoning:</strong> {goal.reasoning}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        <strong className="text-slate-700">Evidence:</strong> {goal.evidence}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[10.5px] font-semibold text-slate-500 mr-1">
                          Proposed Metrics (not current data):
                        </span>
                        {(goal.proposedMetrics || []).map((m, i) => (
                          <span
                            key={i}
                            className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] text-slate-700"
                          >
                            {m}
                          </span>
                        ))}
                      </div>
                      {goal.sourceUrls?.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-0.5">
                          {goal.sourceUrls.slice(0, 2).map((u) => (
                            <SourceLink key={u} url={u} />
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ================================================================ */}
      {/* FINAL: CLIENT & GOAL UNDERSTANDING REPORT                        */}
      {/* ================================================================ */}
      <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(21,27,51,0.03)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#DCF7E9] flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-[#0D7A4C]" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#151B33]">
                Final Client &amp; Goal Understanding Report
              </h2>
              <p className="text-xs text-slate-500">
                {selectedHistoryReport
                  ? `Viewing historical snapshot from ${new Date(selectedHistoryReport.generatedAtIso).toLocaleString()}`
                  : 'Compiled automatically from saved Module 1 database results'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleToggleHistory()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50"
            >
              <History className="w-3.5 h-3.5" />
              <span>Report History</span>
            </button>

            {state.finalReport && (
              <>
                <button
                  type="button"
                  onClick={() => void handleSaveReportSnapshot()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#4F46E5] bg-[#EEF2FF] border border-[#D4DCFA] rounded-xl hover:bg-[#E2E8FF]"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Save Snapshot</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportModule1ReportMarkdown(project, state, activeReport || undefined);
                    showToast('Downloaded Markdown report', 'success');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Markdown</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportModule1ReportPdf(project, state, activeReport || undefined);
                    showToast('Downloaded PDF report', 'success');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#151B33] rounded-xl hover:bg-[#232C52]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Saved Report History Panel */}
        {showHistory && (
          <div className="rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <p className="font-bold text-[#151B33]">Saved Report History</p>
              {selectedHistoryReport && (
                <button
                  type="button"
                  onClick={() => setSelectedHistoryReport(null)}
                  className="text-[#4F46E5] font-semibold hover:underline"
                >
                  Back to Latest
                </button>
              )}
            </div>
            {loadingHistory ? (
              <p className="text-slate-500 py-2">Loading saved reports...</p>
            ) : reportHistory.length === 0 ? (
              <p className="text-slate-500 py-1">No historical reports saved yet.</p>
            ) : (
              <div className="divide-y divide-slate-200/70">
                {reportHistory.map((item) => (
                  <div key={item.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#151B33]">{item.label}</p>
                      <p className="text-[11px] text-slate-500">
                        {new Date(item.generatedAtIso).toLocaleString()} · {item.businessName}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedHistoryReport(item.report)}
                        className="px-2.5 py-1 text-[11px] font-semibold text-[#4F46E5] bg-white border border-indigo-200 rounded-lg hover:bg-indigo-50"
                      >
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => exportModule1ReportPdf(project, state, item.report)}
                        className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                      >
                        PDF
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {!activeReport ? (
          <p className="text-xs text-slate-500 py-4">
            {isRunning
              ? 'Final report will compile automatically once analysis steps finish...'
              : 'No final report generated yet. Complete or retry the Module 1 workflow steps above.'}
          </p>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl bg-[#F4F6FD] border border-[#E4E8F7] p-4 space-y-1">
              <p className="font-bold text-[#151B33]">Executive Summary</p>
              <p className="text-slate-700 leading-relaxed">{activeReport.executiveSummary}</p>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <p className="font-bold text-[#151B33]">Key Business Insights</p>
                <ul className="space-y-1.5 text-slate-700">
                  {activeReport.keyInsights.map((ins, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{ins}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <p className="font-bold text-[#151B33]">Missing Information &amp; Limitations</p>
                <ul className="space-y-1.5 text-slate-600">
                  {activeReport.missingInformation.map((m, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                      <span>{m}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {activeReport.sourceUrls.length > 0 && (
              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <p className="font-bold text-[#151B33]">
                  Source URLs &amp; Evidence ({activeReport.sourceUrls.length})
                </p>
                <div className="grid sm:grid-cols-2 gap-2">
                  {activeReport.sourceUrls.map((s) => (
                    <div key={s.url} className="flex items-center justify-between gap-2 text-[11px] bg-slate-50 rounded-lg px-3 py-1.5">
                      <span className="font-semibold text-slate-700 shrink-0">{s.pageType}</span>
                      <SourceLink url={s.url} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {nextModuleSlug && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <p className="text-xs text-slate-500">
                  Findings are saved to the centralized Project Profile and synced for Module 2.
                </p>
                <Link
                  to={`/projects/${project.id}/modules/${nextModuleSlug}`}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-gradient-to-r from-[#4F46E5] to-[#6366F1] rounded-xl hover:from-[#4338CA] hover:to-[#4F46E5] transition-all whitespace-nowrap"
                >
                  <span>Proceed to Module 2: Business &amp; Website Research</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
