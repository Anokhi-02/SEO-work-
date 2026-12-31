import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  FileSearch,
  Globe,
  Info,
  LayoutList,
  Loader2,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Table2,
  Wrench,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  computeModule3CardCounts,
  exportModule3Csv,
  exportModule3Markdown,
  MODULE3_STEPS_META,
} from '../lib/module3Engine';
import {
  Module3AnalysisState,
  Module3InventoryItem,
  Module3OnPageElement,
  Module3PageAction,
  Module3PageState,
  Module3QualityCategory,
  Module3Severity,
  Module3StepStatus,
  Project,
} from '../types/seo';

interface Module3ContentReviewProps {
  project: Project;
  state: Module3AnalysisState;
  isRunning: boolean;
  loadingInitial?: boolean;
  onOpenEditProfile: () => void;
  onOpenEditableWorkspace: () => void;
}

type SectionId = 'inventory' | 'quality' | 'onpage' | 'summary';

function shortPath(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname === '/' ? u.hostname : u.pathname;
  } catch {
    return url;
  }
}

function formatDateTime(iso?: string): string {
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

function SeverityBadge({ severity }: { severity: Module3Severity }) {
  const styles: Record<Module3Severity, string> = {
    Critical: 'bg-rose-50 text-rose-700 border-rose-200',
    Warning: 'bg-amber-50 text-amber-800 border-amber-200',
    Info: 'bg-sky-50 text-sky-700 border-sky-200',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-full border whitespace-nowrap ${styles[severity]}`}
    >
      {severity === 'Critical' && <AlertCircle className="w-3 h-3" />}
      {severity === 'Warning' && <AlertTriangle className="w-3 h-3" />}
      {severity === 'Info' && <Info className="w-3 h-3" />}
      <span>{severity}</span>
    </span>
  );
}

function StepBadge({ status }: { status: Module3StepStatus }) {
  const map: Record<Module3StepStatus, string> = {
    Pending: 'bg-slate-100 text-slate-600 border-slate-200',
    Running: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'Partially Completed': 'bg-amber-50 text-amber-800 border-amber-200',
    Failed: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-full border whitespace-nowrap ${map[status]}`}
    >
      {status === 'Running' && <Loader2 className="w-3 h-3 animate-spin" />}
      {status === 'Completed' && <CheckCircle2 className="w-3 h-3" />}
      {(status === 'Failed' || status === 'Partially Completed') && (
        <AlertCircle className="w-3 h-3" />
      )}
      {status === 'Pending' && <Clock className="w-3 h-3" />}
      <span>{status}</span>
    </span>
  );
}

function PageStateSelect({
  value,
  onChange,
  disabled,
}: {
  value: Module3PageState;
  onChange: (next: Module3PageState) => void;
  disabled?: boolean;
}) {
  const color =
    value === 'Strong'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : value === 'Outdated' || value === 'Thin'
      ? 'bg-rose-50 text-rose-800 border-rose-200'
      : 'bg-amber-50 text-amber-800 border-amber-200';
  return (
    <select
      aria-label="Page content status"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as Module3PageState)}
      className={`px-2 py-1 text-[11px] font-semibold rounded-lg border cursor-pointer disabled:opacity-60 ${color}`}
    >
      <option value="Strong">Strong</option>
      <option value="Needs Refresh">Needs Refresh</option>
      <option value="Thin">Thin</option>
      <option value="Outdated">Outdated</option>
      <option value="Overlapping">Overlapping</option>
    </select>
  );
}

const QUALITY_CATEGORIES: Array<'All' | Module3QualityCategory> = [
  'All',
  'Thin Content',
  'Duplicate Content',
  'Missing Information',
  'Outdated Information',
  'Search-Intent Relevance',
];

const ONPAGE_ELEMENTS: Array<'All' | Module3OnPageElement> = [
  'All',
  'Title Tag',
  'Meta Description',
  'Headings',
  'Image Alt Text',
  'Internal Links',
  'Canonical Tag',
];

export function Module3ContentReview({
  project,
  state,
  isRunning,
  loadingInitial = false,
  onOpenEditProfile,
  onOpenEditableWorkspace,
}: Module3ContentReviewProps) {
  const { runModule3Workflow, updateModule3InventoryItem, showToast } = useWorkspace();

  const [activeSection, setActiveSection] = useState<SectionId>('inventory');
  const [invSearch, setInvSearch] = useState('');
  const [invStateFilter, setInvStateFilter] = useState<'All' | Module3PageState>('All');
  const [invTypeFilter, setInvTypeFilter] = useState<string>('All');
  const [expandedInvId, setExpandedInvId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingItemId, setSavingItemId] = useState<string | null>(null);

  const [qualityCatFilter, setQualityCatFilter] = useState<'All' | Module3QualityCategory>('All');
  const [qualitySevFilter, setQualitySevFilter] = useState<'All' | Module3Severity>('All');
  const [qualitySearch, setQualitySearch] = useState('');

  const [onPageElFilter, setOnPageElFilter] = useState<'All' | Module3OnPageElement>('All');
  const [onPageSevFilter, setOnPageSevFilter] = useState<'All' | Module3Severity>('All');
  const [onPageSearch, setOnPageSearch] = useState('');

  const cardCounts = useMemo(() => computeModule3CardCounts(state.inventory), [state.inventory]);
  const pageTypes = useMemo(() => {
    const set = new Set<string>(state.inventory.map((i) => i.pageType));
    return ['All', ...Array.from(set)];
  }, [state.inventory]);

  const filteredInventory = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return state.inventory.filter((item) => {
      if (invStateFilter !== 'All' && item.state !== invStateFilter) return false;
      if (invTypeFilter !== 'All' && item.pageType !== invTypeFilter) return false;
      if (q && !`${item.url} ${item.title} ${item.pageType}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [state.inventory, invSearch, invStateFilter, invTypeFilter]);

  const filteredQuality = useMemo(() => {
    const q = qualitySearch.trim().toLowerCase();
    return state.qualityFindings.filter((f) => {
      if (qualityCatFilter !== 'All' && f.category !== qualityCatFilter) return false;
      if (qualitySevFilter !== 'All' && f.severity !== qualitySevFilter) return false;
      if (q && !`${f.url} ${f.title} ${f.evidence} ${f.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [state.qualityFindings, qualityCatFilter, qualitySevFilter, qualitySearch]);

  const filteredOnPage = useMemo(() => {
    const q = onPageSearch.trim().toLowerCase();
    return state.onPageFindings.filter((f) => {
      if (onPageElFilter !== 'All' && f.element !== onPageElFilter) return false;
      if (onPageSevFilter !== 'All' && f.severity !== onPageSevFilter) return false;
      if (q && !`${f.url} ${f.title} ${f.evidence} ${f.element}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [state.onPageFindings, onPageElFilter, onPageSevFilter, onPageSearch]);

  const hasIncompleteSteps = MODULE3_STEPS_META.some(
    (m) => state.steps[m.stepId]?.status !== 'Completed'
  );
  const websiteUrl = (project.websiteUrl || state.websiteUrl || '').trim();
  const groqNotice =
    state.steps.intent_summary?.status === 'Partially Completed' &&
    state.steps.intent_summary?.error;

  const handleUpdateItem = async (
    item: Module3InventoryItem,
    patch: Partial<Pick<Module3InventoryItem, 'state' | 'action' | 'notes'>>
  ) => {
    setSavingItemId(item.id);
    try {
      await updateModule3InventoryItem(project.id, item.id, patch);
      showToast('Saved page review update', 'success');
    } catch {
      showToast('Could not save page review update', 'error');
    } finally {
      setSavingItemId(null);
    }
  };

  const sectionTabs: Array<{ id: SectionId; label: string; count: number; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'inventory', label: '1. Website Content Inventory', count: state.inventory.length, icon: LayoutList },
    { id: 'quality', label: '2. Content Quality Review', count: state.qualityFindings.length, icon: FileSearch },
    { id: 'onpage', label: '3. On-Page SEO Review', count: state.onPageFindings.length, icon: Wrench },
    { id: 'summary', label: '4. Content Review Summary', count: state.summary?.criticalCount ?? 0, icon: Table2 },
  ];

  const sortedCategoryEntries = useMemo(() => {
    if (!state.summary?.categoryCounts) return [];
    return Object.entries(state.summary.categoryCounts).sort((a, b) => b[1] - a[1]);
  }, [state.summary]);

  const maxCategoryCount = sortedCategoryEntries[0]?.[1] || 1;

  return (
    <div id="module3-workspace" className="scroll-mt-16 space-y-4">
      {/* Control & Real Pipeline Progress Card */}
      <section className="bg-white border border-[#DCE2FA] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(21,27,51,0.03)] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-mono text-[#4F46E5] font-semibold">
                <Globe className="w-3.5 h-3.5" />
                {websiteUrl ? (
                  <a
                    href={websiteUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:underline inline-flex items-center gap-1"
                  >
                    <span>{websiteUrl}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span className="text-rose-600">No URL in Central Project Profile</span>
                )}
              </span>
              <span className="text-slate-300">|</span>
              <span className="text-slate-500">
                Last analyzed: {formatDateTime(state.lastAnalysisIso)}
              </span>
            </div>
            <p className="text-xs text-slate-600">{state.currentTaskLabel}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!websiteUrl ? (
              <button
                type="button"
                onClick={onOpenEditProfile}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4F46E5] rounded-xl hover:bg-[#4338CA]"
              >
                Add Website URL in Central Profile
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => runModule3Workflow(project.id, { initialProject: project })}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#4F46E5] to-[#6366F1] rounded-xl hover:from-[#4338CA] hover:to-[#4F46E5] disabled:opacity-60 whitespace-nowrap"
                >
                  {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                  <span>
                    {isRunning
                      ? 'Auditing Live Site...'
                      : state.overallStatus === 'Idle'
                      ? 'Start Content & SEO Audit'
                      : 'Re-Run Full Audit'}
                  </span>
                </button>
                {hasIncompleteSteps && state.overallStatus !== 'Idle' && (
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() =>
                      runModule3Workflow(project.id, {
                        onlyIncomplete: true,
                        initialProject: project,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#4F46E5] bg-[#EEF2FF] border border-[#D4DCFA] rounded-xl hover:bg-indigo-100/70 disabled:opacity-60 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Resume Incomplete</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Real Step Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold">
            <span className="text-slate-600">
              Analysis Progress ({state.completedSteps}/{state.totalSteps} steps completed)
            </span>
            <span className="font-mono text-[#4F46E5] tabular-nums">{state.progressPercent}%</span>
          </div>
          <div className="h-2 rounded-full bg-[#E8ECFA] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                state.overallStatus === 'Failed'
                  ? 'bg-rose-500'
                  : state.overallStatus === 'Completed'
                  ? 'bg-emerald-500'
                  : 'bg-[#4F46E5]'
              }`}
              style={{ width: `${state.progressPercent}%` }}
            />
          </div>
        </div>

        {/* 4 Step Cards with Per-Step Retry */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {MODULE3_STEPS_META.map((meta) => {
            const st = state.steps[meta.stepId];
            const canRetry =
              !isRunning &&
              (st.status === 'Failed' || st.status === 'Partially Completed') &&
              (meta.stepId === 'crawl' || state.crawledPages.length > 0);
            return (
              <div
                key={meta.stepId}
                className={`p-3 rounded-xl border text-xs flex flex-col justify-between gap-2 ${
                  st.status === 'Failed'
                    ? 'bg-rose-50/60 border-rose-200'
                    : st.status === 'Partially Completed'
                    ? 'bg-amber-50/60 border-amber-200'
                    : st.status === 'Completed'
                    ? 'bg-emerald-50/40 border-emerald-200/80'
                    : 'bg-[#F8F9FE] border-[#E4E8F5]'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-mono text-[10px] font-bold text-slate-400">
                      Step {meta.order}/4
                    </span>
                    <StepBadge status={st.status} />
                  </div>
                  <p className="font-semibold text-[#151B33] leading-snug">{meta.label}</p>
                  {st.summary && <p className="text-[11px] text-slate-600 leading-snug">{st.summary}</p>}
                  {st.error && <p className="text-[11px] text-rose-700 leading-snug">{st.error}</p>}
                </div>
                {canRetry && (
                  <button
                    type="button"
                    onClick={() =>
                      runModule3Workflow(project.id, {
                        retryStepId: meta.stepId,
                        initialProject: project,
                      })
                    }
                    className="self-start inline-flex items-center gap-1 text-[11px] font-semibold text-[#4F46E5] hover:underline"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Retry step</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Honest Groq / Crawl Warnings */}
        {(groqNotice || state.crawlWarnings.length > 0 || state.robotsInfo?.found) && (
          <div className="space-y-2 pt-1">
            {groqNotice && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p>
                  <strong>AI Search-Intent Review Pending:</strong> {state.steps.intent_summary.error}
                </p>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
              {state.robotsInfo?.found && (
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  robots.txt respected ({state.robotsInfo.disallowedPaths.length} rule(s))
                </span>
              )}
              {state.duplicatePagesSkipped > 0 && (
                <span>{state.duplicatePagesSkipped} duplicate link(s) consolidated</span>
              )}
              <span>Read-only audit — never modifies or publishes website changes</span>
            </div>
            {state.crawlWarnings.length > 0 && (
              <ul className="text-[11px] text-amber-800 space-y-0.5 list-disc list-inside">
                {state.crawlWarnings.slice(0, 5).map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Four Functional Section Tabs */}
      <nav
        aria-label="Module 3 sections"
        className="flex items-center gap-2 overflow-x-auto pb-1"
      >
        {sectionTabs.map((tab) => {
          const TabIcon = tab.icon;
          const active = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSection(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl border whitespace-nowrap transition-all shrink-0 ${
                active
                  ? 'bg-[#151B33] text-white border-[#151B33] shadow-xs'
                  : 'bg-white text-slate-700 border-[#E4E8F5] hover:border-[#C7D2FE] hover:text-[#151B33]'
              }`}
            >
              <TabIcon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 text-[10px] font-mono rounded-full tabular-nums ${
                  active ? 'bg-white/20 text-white' : 'bg-[#EEF2FF] text-[#4F46E5]'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Loading state while checking saved Firestore audit */}
      {state.inventory.length === 0 && loadingInitial && !isRunning ? (
        <section className="bg-white border border-[#E4E8F5] rounded-2xl p-10 text-center space-y-2">
          <Loader2 className="w-7 h-7 text-[#4F46E5] mx-auto animate-spin" />
          <p className="text-xs font-medium text-slate-600">Loading saved website audit…</p>
        </section>
      ) : state.inventory.length === 0 && !isRunning ? (
        <section className="bg-white border border-[#E4E8F5] rounded-2xl p-10 text-center space-y-3">
          <FileSearch className="w-9 h-9 text-[#4F46E5] mx-auto" />
          <h3 className="font-display text-base font-bold text-[#151B33]">
            No Live Website Audit Saved Yet
          </h3>
          <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
            Run the audit to crawl real pages from{' '}
            <strong className="font-mono text-[#151B33]">{websiteUrl || 'your Central Project Profile'}</strong>,
            inspect content quality and all six on-page SEO checks, and save findings to the database.
          </p>
          {websiteUrl && (
            <button
              type="button"
              onClick={() => runModule3Workflow(project.id, { initialProject: project })}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-gradient-to-r from-[#4F46E5] to-[#6366F1] rounded-xl hover:from-[#4338CA] hover:to-[#4F46E5]"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Start Content & SEO Audit</span>
            </button>
          )}
        </section>
      ) : (
        <>
          {/* SECTION 1: WEBSITE CONTENT INVENTORY */}
          {activeSection === 'inventory' && (
            <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-[#151B33]">
                    Website Content Inventory
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Real discovered URLs with word counts, issue counts, and editable editorial status/action.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={invSearch}
                      onChange={(e) => setInvSearch(e.target.value)}
                      placeholder="Filter URL or title..."
                      className="pl-8 pr-3 py-1.5 text-xs bg-[#F8F9FE] border border-[#DCE2FA] rounded-lg text-[#151B33]"
                    />
                  </div>
                  <select
                    aria-label="Filter by status"
                    value={invStateFilter}
                    onChange={(e) => setInvStateFilter(e.target.value as 'All' | Module3PageState)}
                    className="px-2.5 py-1.5 text-xs bg-[#F8F9FE] border border-[#DCE2FA] rounded-lg text-[#151B33]"
                  >
                    <option value="All">All Statuses</option>
                    <option value="Strong">Strong</option>
                    <option value="Needs Refresh">Needs Refresh</option>
                    <option value="Thin">Thin</option>
                    <option value="Outdated">Outdated</option>
                    <option value="Overlapping">Overlapping</option>
                  </select>
                  <select
                    aria-label="Filter by page type"
                    value={invTypeFilter}
                    onChange={(e) => setInvTypeFilter(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-[#F8F9FE] border border-[#DCE2FA] rounded-lg text-[#151B33]"
                  >
                    {pageTypes.map((pt) => (
                      <option key={pt} value={pt}>
                        {pt === 'All' ? 'All Page Types' : pt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto border border-[#E4E8F5] rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#F4F6FD] text-[11px] font-semibold text-slate-600 border-b border-[#E4E8F5]">
                    <tr>
                      <th className="px-3.5 py-2.5">Page URL & Title</th>
                      <th className="px-3 py-2.5">Type</th>
                      <th className="px-3 py-2.5 text-right">Words</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Action</th>
                      <th className="px-3 py-2.5 text-right">Findings</th>
                      <th className="px-3 py-2.5">Intent</th>
                      <th className="px-3 py-2.5 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredInventory.map((item) => {
                      const crawled = state.crawledPages.find((p) => p.url === item.url);
                      const isExpanded = expandedInvId === item.id;
                      const isEditingNote = editingNoteId === item.id;
                      return (
                        <React.Fragment key={item.id}>
                          <tr className="hover:bg-slate-50/70">
                            <td className="px-3.5 py-3 max-w-[280px]">
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noreferrer"
                                className="font-mono text-[11px] font-semibold text-[#4F46E5] hover:underline inline-flex items-center gap-1 max-w-full"
                              >
                                <span className="truncate">{shortPath(item.url)}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                              <p className="text-[11px] text-slate-600 truncate mt-0.5">
                                {item.title}
                              </p>
                              {item.workerEdited && (
                                <span className="inline-block mt-0.5 text-[10px] font-semibold text-violet-700">
                                  Worker Edited
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap text-slate-700">
                              {item.pageType}
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">
                              {item.wordCount.toLocaleString()}
                            </td>
                            <td className="px-3 py-3">
                              <PageStateSelect
                                value={item.state}
                                disabled={savingItemId === item.id}
                                onChange={(next) => handleUpdateItem(item, { state: next })}
                              />
                            </td>
                            <td className="px-3 py-3">
                              <select
                                aria-label="Recommended editorial action"
                                value={item.action}
                                disabled={savingItemId === item.id}
                                onChange={(e) =>
                                  handleUpdateItem(item, {
                                    action: e.target.value as Module3PageAction,
                                  })
                                }
                                className="px-2 py-1 text-[11px] font-medium bg-white border border-slate-200 rounded-lg text-slate-700 disabled:opacity-60"
                              >
                                <option value="Keep">Keep</option>
                                <option value="Update">Update</option>
                                <option value="Expand">Expand</option>
                                <option value="Consolidate">Consolidate</option>
                                <option value="Retire">Retire</option>
                              </select>
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                              <span className="text-slate-700">{item.qualityIssuesCount}Q</span>
                              <span className="text-slate-300 mx-1">/</span>
                              <span className="text-slate-700">{item.onPageIssuesCount}O</span>
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {item.intentAlignment === 'Unchecked' ? (
                                <span className="text-[10px] text-slate-400">Unchecked</span>
                              ) : (
                                <span
                                  className={`px-2 py-0.5 text-[10px] font-semibold rounded-full border ${
                                    item.intentAlignment === 'Aligned'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : item.intentAlignment === 'Partial'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-rose-50 text-rose-700 border-rose-200'
                                  }`}
                                >
                                  {item.searchIntent || item.intentAlignment}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => setExpandedInvId(isExpanded ? null : item.id)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4F46E5] hover:underline"
                              >
                                <span>{isExpanded ? 'Hide' : 'Inspect'}</span>
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr className="bg-[#F8F9FE]">
                              <td colSpan={8} className="px-5 py-4 space-y-3 text-xs">
                                <div className="grid md:grid-cols-3 gap-4">
                                  <div>
                                    <p className="text-[11px] font-semibold text-slate-500">
                                      Title ({item.titleLength} chars)
                                    </p>
                                    <p className="text-slate-800 mt-0.5">
                                      {crawled?.title || 'Missing'}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-[11px] font-semibold text-slate-500">
                                      Meta Description ({item.metaLength} chars)
                                    </p>
                                    <p className="text-slate-800 mt-0.5">
                                      {crawled?.metaDescription || 'Missing'}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-[11px] font-semibold text-slate-500">
                                      Canonical ({item.canonicalStatus})
                                    </p>
                                    <p className="font-mono text-[11px] text-slate-700 mt-0.5 break-all">
                                      {crawled?.declaredCanonical || 'Missing'}
                                    </p>
                                  </div>
                                </div>
                                <div className="grid sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200/70 text-[11px]">
                                  <div>
                                    <strong className="text-slate-500">HTTP Status:</strong>{' '}
                                    <span className="font-mono text-slate-800">{item.httpStatus}</span>
                                  </div>
                                  <div>
                                    <strong className="text-slate-500">H1 Count:</strong>{' '}
                                    <span className="font-mono text-slate-800">{item.h1Count}</span>
                                  </div>
                                  <div>
                                    <strong className="text-slate-500">Images Missing Alt:</strong>{' '}
                                    <span className="font-mono text-slate-800">
                                      {item.imgMissingAlt} / {item.imgTotal}
                                    </span>
                                  </div>
                                  <div>
                                    <strong className="text-slate-500">Internal Links:</strong>{' '}
                                    <span className="font-mono text-slate-800">
                                      {item.internalLinksCount}
                                    </span>
                                  </div>
                                </div>

                                {/* Editable worker notes */}
                                <div className="pt-2 border-t border-slate-200/70">
                                  <div className="flex items-center justify-between mb-1">
                                    <p className="text-[11px] font-semibold text-slate-600">
                                      Reviewer Notes
                                    </p>
                                    {!isEditingNote && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingNoteId(item.id);
                                          setNoteDraft(item.notes || '');
                                        }}
                                        className="text-[11px] font-semibold text-[#4F46E5] hover:underline"
                                      >
                                        Edit Note
                                      </button>
                                    )}
                                  </div>
                                  {isEditingNote ? (
                                    <div className="flex flex-col sm:flex-row gap-2">
                                      <input
                                        type="text"
                                        value={noteDraft}
                                        onChange={(e) => setNoteDraft(e.target.value)}
                                        placeholder="Add editorial note for this URL..."
                                        className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                                      />
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          await handleUpdateItem(item, { notes: noteDraft.slice(0, 280) });
                                          setEditingNoteId(null);
                                        }}
                                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#4F46E5] rounded-lg"
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingNoteId(null)}
                                        className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <p className="text-slate-600">
                                      {item.notes || 'No custom note saved yet.'}
                                    </p>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {filteredInventory.length === 0 && (
                <p className="text-xs text-slate-500 text-center py-4">
                  No pages match your current filter.
                </p>
              )}
            </section>
          )}

          {/* SECTION 2: CONTENT QUALITY REVIEW */}
          {activeSection === 'quality' && (
            <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-[#151B33]">
                    Content Quality Review
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Checks thin content, duplicate copy, missing info, outdated years, and search-intent relevance.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 self-start">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={qualitySearch}
                      onChange={(e) => setQualitySearch(e.target.value)}
                      placeholder="Filter URL or issue..."
                      className="pl-8 pr-3 py-1.5 text-xs bg-[#F8F9FE] border border-[#DCE2FA] rounded-lg text-[#151B33] placeholder:text-slate-400 w-44"
                    />
                  </div>
                  <select
                    aria-label="Filter quality findings by severity"
                    value={qualitySevFilter}
                    onChange={(e) => setQualitySevFilter(e.target.value as 'All' | Module3Severity)}
                    className="px-2.5 py-1.5 text-xs bg-[#F8F9FE] border border-[#DCE2FA] rounded-lg text-[#151B33]"
                  >
                    <option value="All">All Severities</option>
                    <option value="Critical">Critical</option>
                    <option value="Warning">Warning</option>
                    <option value="Info">Info</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {QUALITY_CATEGORIES.map((cat) => {
                  const count =
                    cat === 'All'
                      ? state.qualityFindings.length
                      : state.qualityFindings.filter((f) => f.category === cat).length;
                  const active = qualityCatFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setQualityCatFilter(cat)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                        active
                          ? 'bg-[#4F46E5] text-white border-[#4F46E5]'
                          : 'bg-[#F8F9FE] text-slate-600 border-[#E4E8F5] hover:text-[#151B33]'
                      }`}
                    >
                      {cat} ({count})
                    </button>
                  );
                })}
              </div>

              {filteredQuality.length === 0 ? (
                <div className="rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] p-8 text-center text-xs text-slate-600">
                  {qualityCatFilter === 'Search-Intent Relevance' &&
                  !state.summary?.aiIntentChecked
                    ? 'Search-intent relevance has not been evaluated yet because GROQ_API_KEY is not configured or the AI step has not completed.'
                    : 'No content quality findings match your current filters.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredQuality.map((f) => (
                    <div
                      key={f.id}
                      className="p-4 rounded-xl border border-[#E4E8F5] bg-[#FCFDFE] space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <SeverityBadge severity={f.severity} />
                          <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-[#EEF2FF] text-[#4F46E5]">
                            {f.category}
                          </span>
                          <span className="font-bold text-[#151B33]">{f.title}</span>
                        </div>
                        <span className="text-[10px] font-semibold text-slate-400">
                          {f.source}
                        </span>
                      </div>
                      <a
                        href={f.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-[#4F46E5] hover:underline break-all"
                      >
                        <span>{f.url}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                      <div className="grid md:grid-cols-2 gap-3 pt-1.5 border-t border-slate-100">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-0.5">
                            Supporting Evidence
                          </p>
                          <p className="text-slate-700 leading-relaxed">{f.evidence}</p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-0.5">
                            Recommended Action
                          </p>
                          <p className="text-slate-800 leading-relaxed">{f.recommendedAction}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* SECTION 3: ON-PAGE SEO REVIEW */}
          {activeSection === 'onpage' && (
            <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-[#151B33]">
                    On-Page SEO Review
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Measured audit of title tags, meta descriptions, headings, image alt text, internal links, and canonical tags.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 self-start">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={onPageSearch}
                      onChange={(e) => setOnPageSearch(e.target.value)}
                      placeholder="Filter URL or issue..."
                      className="pl-8 pr-3 py-1.5 text-xs bg-[#F8F9FE] border border-[#DCE2FA] rounded-lg text-[#151B33] placeholder:text-slate-400 w-44"
                    />
                  </div>
                  <select
                    aria-label="Filter on-page findings by severity"
                    value={onPageSevFilter}
                    onChange={(e) => setOnPageSevFilter(e.target.value as 'All' | Module3Severity)}
                    className="px-2.5 py-1.5 text-xs bg-[#F8F9FE] border border-[#DCE2FA] rounded-lg text-[#151B33]"
                  >
                    <option value="All">All Severities</option>
                    <option value="Critical">Critical</option>
                    <option value="Warning">Warning</option>
                    <option value="Info">Info</option>
                  </select>
                </div>
              </div>

              {/* Compact On-Page Matrix Table */}
              <div className="overflow-x-auto border border-[#E4E8F5] rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#F4F6FD] text-[11px] font-semibold text-slate-600 border-b border-[#E4E8F5]">
                    <tr>
                      <th className="px-3.5 py-2">Page URL</th>
                      <th className="px-3 py-2 text-right">Title Len</th>
                      <th className="px-3 py-2 text-right">Meta Len</th>
                      <th className="px-3 py-2 text-right">H1s</th>
                      <th className="px-3 py-2 text-right">Imgs Missing Alt</th>
                      <th className="px-3 py-2 text-right">Internal Links</th>
                      <th className="px-3 py-2">Canonical</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                    {state.inventory.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="px-3.5 py-2 max-w-[240px]">
                          <a
                            href={p.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#4F46E5] hover:underline truncate block"
                          >
                            {shortPath(p.url)}
                          </a>
                        </td>
                        <td
                          className={`px-3 py-2 text-right tabular-nums ${
                            p.titleLength === 0 || p.titleLength > 60 || p.titleLength < 30
                              ? 'text-amber-700 font-semibold'
                              : 'text-emerald-700'
                          }`}
                        >
                          {p.titleLength}
                        </td>
                        <td
                          className={`px-3 py-2 text-right tabular-nums ${
                            p.metaLength === 0
                              ? 'text-rose-700 font-semibold'
                              : p.metaLength > 160 || p.metaLength < 70
                              ? 'text-amber-700 font-semibold'
                              : 'text-emerald-700'
                          }`}
                        >
                          {p.metaLength === 0 ? 'Missing' : p.metaLength}
                        </td>
                        <td
                          className={`px-3 py-2 text-right tabular-nums ${
                            p.h1Count === 1 ? 'text-emerald-700' : 'text-rose-700 font-semibold'
                          }`}
                        >
                          {p.h1Count}
                        </td>
                        <td
                          className={`px-3 py-2 text-right tabular-nums ${
                            p.imgMissingAlt > 0 ? 'text-amber-700 font-semibold' : 'text-emerald-700'
                          }`}
                        >
                          {p.imgMissingAlt}/{p.imgTotal}
                        </td>
                        <td
                          className={`px-3 py-2 text-right tabular-nums ${
                            p.internalLinksCount === 0
                              ? 'text-rose-700 font-semibold'
                              : p.internalLinksCount < 2
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {p.internalLinksCount}
                        </td>
                        <td className="px-3 py-2 font-sans">
                          <span
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded-full border ${
                              p.canonicalStatus === 'Valid Self'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : p.canonicalStatus === 'Invalid'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {p.canonicalStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {ONPAGE_ELEMENTS.map((el) => {
                  const count =
                    el === 'All'
                      ? state.onPageFindings.length
                      : state.onPageFindings.filter((f) => f.element === el).length;
                  const active = onPageElFilter === el;
                  return (
                    <button
                      key={el}
                      type="button"
                      onClick={() => setOnPageElFilter(el)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                        active
                          ? 'bg-[#4F46E5] text-white border-[#4F46E5]'
                          : 'bg-[#F8F9FE] text-slate-600 border-[#E4E8F5] hover:text-[#151B33]'
                      }`}
                    >
                      {el} ({count})
                    </button>
                  );
                })}
              </div>

              {filteredOnPage.length === 0 ? (
                <div className="rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] p-8 text-center text-xs text-slate-600">
                  No on-page SEO findings match your current filters.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredOnPage.map((f) => (
                    <div
                      key={f.id}
                      className="p-4 rounded-xl border border-[#E4E8F5] bg-[#FCFDFE] space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <SeverityBadge severity={f.severity} />
                          <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-indigo-50 text-indigo-700">
                            {f.element}
                          </span>
                          <span className="font-bold text-[#151B33]">{f.title}</span>
                        </div>
                      </div>
                      <a
                        href={f.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-[#4F46E5] hover:underline break-all"
                      >
                        <span>{f.url}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                      <div className="grid md:grid-cols-2 gap-3 pt-1.5 border-t border-slate-100">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-0.5">
                            Supporting Evidence
                          </p>
                          <p className="text-slate-700 leading-relaxed">{f.evidence}</p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-0.5">
                            Recommended Action
                          </p>
                          <p className="text-slate-800 leading-relaxed">{f.recommendedAction}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* SECTION 4: CONTENT REVIEW SUMMARY */}
          {activeSection === 'summary' && (
            <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-[#151B33]">
                    Content Review Summary
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Real rollup of audited pages, severity breakdown, top priority fixes, and exportable client report.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      exportModule3Markdown(project.name, state);
                      showToast('Downloaded Content Review Markdown report', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#151B33] bg-white border border-slate-200 rounded-xl hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5 text-[#4F46E5]" />
                    <span>Export .md</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportModule3Csv(project.name, state);
                      showToast('Downloaded all findings as CSV', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#151B33] bg-white border border-slate-200 rounded-xl hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5 text-[#4F46E5]" />
                    <span>Export CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenEditableWorkspace}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#4F46E5] bg-[#EEF2FF] border border-[#D4DCFA] rounded-xl hover:bg-indigo-100/70"
                  >
                    <span>Open Editable Workspace</span>
                  </button>
                </div>
              </div>

              {/* KPI Rollup */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-center">
                {[
                  { label: 'Pages Audited', value: state.inventory.length, tone: 'text-[#151B33] bg-[#F8F9FE] border-[#E4E8F5]' },
                  { label: 'Strong Pages', value: cardCounts.strongPages, tone: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
                  { label: 'Needs Refresh', value: cardCounts.needsRefresh, tone: 'text-amber-800 bg-amber-50 border-amber-200' },
                  { label: 'Outdated / Thin', value: cardCounts.outdatedOrThin, tone: 'text-rose-800 bg-rose-50 border-rose-200' },
                  { label: 'Critical', value: state.summary?.criticalCount ?? 0, tone: 'text-rose-900 bg-rose-50/60 border-rose-200' },
                  { label: 'Warning', value: state.summary?.warningCount ?? 0, tone: 'text-amber-900 bg-amber-50/60 border-amber-200' },
                  { label: 'Info', value: state.summary?.infoCount ?? 0, tone: 'text-sky-900 bg-sky-50/60 border-sky-200' },
                ].map((tile) => (
                  <div key={tile.label} className={`p-3 rounded-xl border ${tile.tone}`}>
                    <p className="font-mono text-lg font-bold tabular-nums">{tile.value}</p>
                    <p className="text-[10px] font-semibold mt-0.5">{tile.label}</p>
                  </div>
                ))}
              </div>

              {/* Executive Summary Narrative */}
              <div className="rounded-xl bg-[#EEF0FF] border border-[#DCE0FA] p-4 space-y-1.5 text-xs">
                <p className="font-bold text-[#151B33] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#4F46E5]" />
                  <span>
                    {state.summary?.aiExecutiveSummary
                      ? 'AI Executive Content Summary'
                      : 'Audit Summary Status'}
                  </span>
                </p>
                <p className="text-[#283261] leading-relaxed">
                  {state.summary?.aiExecutiveSummary ||
                    state.summary?.aiNote ||
                    `Audited ${state.inventory.length} live page(s) with ${state.qualityFindings.length} content quality finding(s) and ${state.onPageFindings.length} on-page SEO finding(s).`}
                </p>
              </div>

              <div className="grid lg:grid-cols-2 gap-5">
                {/* Findings Breakdown */}
                <div className="border border-[#E4E8F5] rounded-xl p-4 space-y-3">
                  <h3 className="font-display text-sm font-bold text-[#151B33]">
                    Findings Breakdown by Check
                  </h3>
                  {sortedCategoryEntries.length === 0 ? (
                    <p className="text-xs text-slate-500">No findings recorded yet.</p>
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      {sortedCategoryEntries.map(([name, count]) => (
                        <div key={name} className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-slate-700">{name}</span>
                            <span className="font-mono font-bold text-[#151B33] tabular-nums">
                              {count}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#4F46E5]"
                              style={{ width: `${Math.max(8, Math.round((count / maxCategoryCount) * 100))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Top Priority Fixes */}
                <div className="border border-[#E4E8F5] rounded-xl p-4 space-y-3">
                  <h3 className="font-display text-sm font-bold text-[#151B33]">
                    Top Priority Actions
                  </h3>
                  {(state.summary?.topPriorities || []).length === 0 ? (
                    <p className="text-xs text-slate-500">No priority actions pending.</p>
                  ) : (
                    <ul className="space-y-2.5 text-xs">
                      {(state.summary?.topPriorities || []).map((p, idx) => (
                        <li
                          key={idx}
                          className="p-2.5 rounded-lg bg-[#F8F9FE] border border-[#E4E8F5] space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#151B33]">{p.issue}</span>
                            <SeverityBadge severity={p.severity} />
                          </div>
                          <p className="font-mono text-[10px] text-[#4F46E5] truncate">
                            {p.url}
                          </p>
                          <p className="text-slate-600 leading-snug">{p.action}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
