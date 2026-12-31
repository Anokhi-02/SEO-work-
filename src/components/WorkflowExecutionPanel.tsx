import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Play,
  Pause,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Clock,
  Loader2,
  ArrowRight,
  Lock,
  ChevronDown,
  ChevronUp,
  Globe,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { SEO_MODULES_BY_ID } from '../config/modules';
import {
  WORKFLOW_STEP_IDS,
  makeInitialWorkflowState,
} from '../lib/workflowEngine';
import {
  ModuleId,
  Project,
  WorkflowStepStatus,
} from '../types/seo';

interface WorkflowExecutionPanelProps {
  project: Project;
}

function stepBadgeStyle(status: WorkflowStepStatus): string {
  switch (status) {
    case 'Completed':
      return 'bg-[#DCF7E9] text-[#0D7A4C] border-[#B6EBD0]';
    case 'Running':
      return 'bg-indigo-50 text-[#4F46E5] border-indigo-200';
    case 'Partially Completed':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Awaiting External Access':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'Failed':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-500 border-slate-200';
  }
}

function renderStepIcon(status: WorkflowStepStatus) {
  switch (status) {
    case 'Completed':
      return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />;
    case 'Running':
      return <Loader2 className="w-4 h-4 text-[#4F46E5] animate-spin shrink-0" />;
    case 'Partially Completed':
      return <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />;
    case 'Awaiting External Access':
      return <Lock className="w-4 h-4 text-sky-600 shrink-0" />;
    case 'Failed':
      return <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />;
    default:
      return <Clock className="w-4 h-4 text-slate-400 shrink-0" />;
  }
}

export function WorkflowExecutionPanel({ project }: WorkflowExecutionPanelProps) {
  const {
    user,
    workflowRuns,
    runningProjectIds,
    loadWorkflowRun,
    startAutoWorkflow,
    pauseAutoWorkflow,
  } = useWorkspace();

  const [showLogs, setShowLogs] = useState(false);
  const [loadingRun, setLoadingRun] = useState(true);

  useEffect(() => {
    let active = true;
    setLoadingRun(true);
    loadWorkflowRun(project.id).finally(() => {
      if (active) setLoadingRun(false);
    });
    return () => {
      active = false;
    };
  }, [project.id, loadWorkflowRun]);

  const isRunning = runningProjectIds.includes(project.id);
  const run =
    workflowRuns[project.id] ||
    makeInitialWorkflowState(user?.uid || '', project.id);

  const stepsList = WORKFLOW_STEP_IDS.map((id) => run.steps[id]).filter(Boolean);
  const failedCount = stepsList.filter((s) => s.status === 'Failed').length;
  const pendingCount = stepsList.filter((s) => s.status === 'Pending').length;
  const partialCount = stepsList.filter((s) => s.status === 'Partially Completed').length;
  const awaitingCount = stepsList.filter((s) => s.status === 'Awaiting External Access').length;
  const completedCount = stepsList.filter((s) => s.status === 'Completed').length;

  const totalSteps = WORKFLOW_STEP_IDS.length;
  const finishedSteps = run.completedCount || completedCount + partialCount + awaitingCount;
  const pct = Math.min(100, Math.round((finishedSteps / totalSteps) * 100));

  const hasStarted = run.overallStatus !== 'Idle' || finishedSteps > 0 || failedCount > 0;
  const canResume = !isRunning && hasStarted && (pendingCount > 0 || failedCount > 0 || run.overallStatus === 'Paused');

  return (
    <section className="bg-white border border-[#E4E8F5] rounded-2xl shadow-[0_2px_10px_rgba(21,27,51,0.03)] overflow-hidden">
      {/* Header */}
      <div className="p-5 sm:p-6 bg-gradient-to-r from-[#EEF0FF] via-[#F7F8FF] to-[#EEF4FF] border-b border-[#DCE2FA]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5 mb-1">
              <h2 className="font-display text-lg font-bold text-[#151B33]">
                Automatic SEO Workflow Engine
              </h2>
              <span
                className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${
                  isRunning
                    ? 'bg-indigo-100 text-[#4338CA] border-indigo-200'
                    : run.overallStatus === 'Completed'
                    ? 'bg-[#DCF7E9] text-[#0D7A4C] border-[#B6EBD0]'
                    : run.overallStatus === 'Completed With Warnings'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : run.overallStatus === 'Failed'
                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                {isRunning ? 'Running in Background' : run.overallStatus}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
              {loadingRun
                ? 'Loading saved execution state...'
                : isRunning
                ? run.currentTask
                : run.currentTask ||
                  'Automatically crawls the live website and runs Modules 01–12 in sequence without requiring manual navigation.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isRunning ? (
              <button
                type="button"
                onClick={() => pauseAutoWorkflow(project.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl hover:bg-amber-100 transition-colors"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>Pause After Step</span>
              </button>
            ) : (
              <>
                {canResume && (
                  <button
                    type="button"
                    onClick={() => startAutoWorkflow(project.id, { onlyIncomplete: true })}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#4F46E5] to-[#6366F1] rounded-xl hover:from-[#4338CA] hover:to-[#4F46E5] transition-all"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{failedCount > 0 ? 'Retry / Resume' : 'Resume Workflow'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => startAutoWorkflow(project.id, { onlyIncomplete: false })}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl transition-all ${
                    canResume
                      ? 'text-slate-700 bg-white border border-slate-300 hover:bg-slate-50'
                      : 'text-white bg-gradient-to-r from-[#4F46E5] to-[#6366F1] hover:from-[#4338CA] hover:to-[#4F46E5]'
                  }`}
                >
                  {canResume ? (
                    <>
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Re-Run All</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Start Automatic Workflow</span>
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Overall Progress Bar + Honest Counters */}
        <div className="mt-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#151B33] tabular-nums">
              Overall Progress: {finishedSteps} / {totalSteps} steps ({pct}%)
            </span>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium tabular-nums">
              <span className="text-emerald-700">{completedCount} completed</span>
              {partialCount > 0 && <span className="text-amber-700">{partialCount} partial</span>}
              {awaitingCount > 0 && <span className="text-sky-700">{awaitingCount} awaiting access</span>}
              {failedCount > 0 && <span className="text-rose-700">{failedCount} failed</span>}
              <span className="text-slate-500">{pendingCount} pending</span>
            </div>
          </div>
          <div className="h-2 bg-white/90 border border-[#DCE2FA] rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#4F46E5] to-emerald-500 rounded-full transition-all duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
          {run.pagesCrawled && run.pagesCrawled.length > 0 && (
            <p className="text-[11px] font-mono text-slate-500 flex items-center gap-1.5 pt-0.5 truncate">
              <Globe className="w-3 h-3 text-[#4F46E5] shrink-0" />
              <span className="truncate">
                Crawled {run.pagesCrawled.length} live {run.pagesCrawled.length === 1 ? 'page' : 'pages'}:{' '}
                {run.pagesCrawled
                  .slice(0, 4)
                  .map((u) => {
                    try {
                      return new URL(u).pathname || '/';
                    } catch {
                      return u;
                    }
                  })
                  .join(', ')}
              </span>
            </p>
          )}
        </div>
      </div>

      {/* Step-by-step live execution matrix */}
      <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
        {stepsList.map((step) => {
          const isModule = step.stepId !== 'crawl';
          const modDef = isModule ? SEO_MODULES_BY_ID[step.stepId as ModuleId] : null;
          return (
            <div
              key={step.stepId}
              className="px-5 py-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5 hover:bg-slate-50/70 transition-colors"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="mt-0.5">{renderStepIcon(step.status)}</div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {modDef ? (
                      <Link
                        to={`/projects/${project.id}/modules/${modDef.slug}`}
                        className="text-xs sm:text-[13px] font-semibold text-[#151B33] hover:text-[#4F46E5] truncate"
                      >
                        {step.label}
                      </Link>
                    ) : (
                      <span className="text-xs sm:text-[13px] font-semibold text-[#151B33]">
                        {step.label}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold whitespace-nowrap ${stepBadgeStyle(
                        step.status
                      )}`}
                    >
                      {step.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                    {step.error ? (
                      <span className="text-rose-700 font-medium">{step.error}</span>
                    ) : step.summary ? (
                      step.summary
                    ) : (
                      step.task
                    )}
                  </p>
                  {step.evidence && !step.error && (
                    <p className="text-[10.5px] text-slate-400 mt-0.5">{step.evidence}</p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 pl-7 md:pl-0 shrink-0">
                {!isRunning && (step.status === 'Failed' || step.status === 'Partially Completed' || step.status === 'Pending') && (
                  <button
                    type="button"
                    onClick={() => startAutoWorkflow(project.id, { retryStepId: step.stepId })}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{step.status === 'Failed' ? 'Retry' : 'Run'}</span>
                  </button>
                )}
                {modDef && (
                  <Link
                    to={`/projects/${project.id}/modules/${modDef.slug}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#4F46E5] bg-[#EEF2FF] rounded-lg hover:bg-[#E2E8FF] transition-colors whitespace-nowrap"
                  >
                    <span>Results</span>
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Collapsible Execution Log History */}
      <div className="border-t border-slate-100 bg-slate-50/50">
        <button
          type="button"
          onClick={() => setShowLogs((v) => !v)}
          className="w-full px-5 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-600 hover:text-[#151B33]"
        >
          <span>Execution History ({run.logs?.length || 0} events)</span>
          {showLogs ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showLogs && (
          <div className="px-5 pb-4 max-h-48 overflow-y-auto space-y-1.5 text-[11px] font-mono">
            {(!run.logs || run.logs.length === 0) ? (
              <p className="text-slate-400">No workflow execution logs recorded yet.</p>
            ) : (
              run.logs.map((entry) => (
                <div key={entry.id} className="flex items-start gap-2 text-slate-600">
                  <span className="text-slate-400 shrink-0 tabular-nums">
                    {new Date(entry.timestampIso).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                  <span
                    className={
                      entry.level === 'error'
                        ? 'text-rose-700'
                        : entry.level === 'success'
                        ? 'text-emerald-700'
                        : entry.level === 'warning'
                        ? 'text-amber-700'
                        : 'text-slate-700'
                    }
                  >
                    {entry.message}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </section>
  );
}
