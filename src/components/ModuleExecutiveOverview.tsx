import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileBarChart2,
  FileEdit,
  FileText,
  Globe,
  Lightbulb,
  Link2,
  MapPin,
  Search,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
  AlertTriangle,
  AlertCircle,
  ClipboardCheck,
  Calendar,
} from 'lucide-react';
import { formatRelativeTime } from '../lib/firebase';
import { SEO_MODULES } from '../config/modules';
import {
  ModuleId,
  ModuleWorkspaceData,
  Project,
  SeoModuleDefinition,
} from '../types/seo';

interface ModuleExecutiveOverviewProps {
  project: Project;
  moduleDef: SeoModuleDefinition;
  moduleData: ModuleWorkspaceData;
  detailsExpanded: boolean;
  onToggleDetails: () => void;
  onOpenEditProfile: () => void;
  onOpenEditableWorkspace?: () => void;
  onExportMarkdown: () => void;
  nextModuleSlug: string | null;
  nextModuleTitle: string | null;
  m03Live?: {
    progressPercent: number;
    completedSteps: number;
    totalSteps: number;
    overallStatus: string;
    lastAnalysisIso: string;
    outdatedOrThin: number;
    needsRefresh: number;
    strongPages: number;
    totalPages: number;
    summaryLine: string;
  };
}

function getModuleIcon(id: ModuleId) {
  switch (id) {
    case '02':
      return Building2;
    case '03':
      return ClipboardCheck;
    case '04':
      return Search;
    case '05':
      return Users;
    case '06':
      return TrendingUp;
    case '07':
      return Calendar;
    case '08':
      return FileEdit;
    case '09':
      return Sparkles;
    case '10':
      return Link2;
    case '11':
      return MapPin;
    case '12':
      return FileBarChart2;
    default:
      return FileText;
  }
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return url.replace(/^https?:\/\//i, '').split('/')[0] || 'website';
  }
}

export function ModuleExecutiveOverview({
  project,
  moduleDef,
  moduleData,
  detailsExpanded,
  onToggleDetails,
  onOpenEditProfile,
  onOpenEditableWorkspace,
  onExportMarkdown,
  nextModuleSlug,
  nextModuleTitle,
  m03Live,
}: ModuleExecutiveOverviewProps) {
  const [kwSearch, setKwSearch] = useState('');
  const [compTab, setCompTab] = useState<'competitors' | 'strategies' | 'insights'>('competitors');

  const Icon = getModuleIcon(moduleDef.id);
  const inputs = moduleData.inputs || {};
  const entries = moduleData.entries || [];
  const hostname = getHostname(project.websiteUrl);
  const completedTasks = moduleDef.tasks.filter((t) => moduleData.taskStates[t.id]).length;
  const totalTasks = moduleDef.tasks.length;
  const lastUpdatedText = moduleData.updatedAt ? formatRelativeTime(moduleData.updatedAt) : 'Not saved yet';

  const statusPillClass =
    moduleData.status === 'Completed'
      ? 'bg-[#DCF7E9] text-[#0D7A4C] border-[#B6EBD0]'
      : moduleData.status === 'In Progress'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-slate-100 text-slate-600 border-slate-200';

  const isLiveM03 = moduleDef.id === '03' && Boolean(m03Live);
  const displayStatusText = isLiveM03
    ? m03Live!.overallStatus === 'Idle'
      ? 'Not Started'
      : m03Live!.overallStatus
    : moduleData.status;
  const displayCompleted = isLiveM03 ? m03Live!.completedSteps : completedTasks;
  const displayTotal = isLiveM03 ? m03Live!.totalSteps : totalTasks;
  const displayUpdatedText =
    isLiveM03 && m03Live!.lastAnalysisIso
      ? formatRelativeTime(new Date(m03Live!.lastAnalysisIso))
      : lastUpdatedText;

  // Module 03 real content review breakdown (prefers live Module 3 state over fallback entries)
  const m03Stats = useMemo(() => {
    if (m03Live && m03Live.totalPages > 0) {
      const strongRate = Math.round((m03Live.strongPages / m03Live.totalPages) * 100);
      return {
        strong: m03Live.strongPages,
        warnings: m03Live.needsRefresh,
        issues: m03Live.outdatedOrThin,
        progressPct: m03Live.progressPercent,
        strongRate,
        totalPages: m03Live.totalPages,
      };
    }
    const strong = entries.filter((r) => r.state === 'Strong').length;
    const warnings = entries.filter((r) => r.state === 'Needs Refresh' || r.state === 'Overlapping').length;
    const issues = entries.filter((r) => r.state === 'Outdated' || r.state === 'Thin').length;
    const strongRate = entries.length > 0 ? Math.round((strong / entries.length) * 100) : null;
    return {
      strong,
      warnings,
      issues,
      progressPct: m03Live ? m03Live.progressPercent : strongRate ?? 0,
      strongRate,
      totalPages: entries.length,
    };
  }, [entries, m03Live]);

  // Module 04 filtered keyword rows
  const filteredKeywords = useMemo(() => {
    const q = kwSearch.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((r) =>
      `${r.keyword || ''} ${r.cluster || ''} ${r.intent || ''}`.toLowerCase().includes(q)
    );
  }, [entries, kwSearch]);

  // Module 06 real opportunity breakdown
  const m06Stats = useMemo(() => {
    const keywordGaps = entries.filter((r) => r.gapType === 'Keyword Gap').length;
    const contentGaps = entries.filter((r) => r.gapType === 'New Content' || r.gapType === 'Content Refresh').length;
    const otherGaps = entries.filter((r) => r.gapType === 'Local Gap' || r.gapType === 'Linkable Asset').length;
    const topOpp =
      entries.find((r) => r.impact === 'High' && r.opportunity?.trim()) ||
      entries.find((r) => r.opportunity?.trim());
    return { keywordGaps, contentGaps, otherGaps, topOpp };
  }, [entries]);

  // Module 08 real word count
  const m08WordCount = useMemo(() => {
    const txt = (moduleData.workingNotes || '').trim();
    return txt ? txt.split(/\s+/).length : 0;
  }, [moduleData.workingNotes]);

  // Module 09 real on-page checklist score
  const m09Checks = useMemo(() => {
    const titleLen = (inputs.titleTag || '').trim().length;
    const metaLen = (inputs.metaDescription || '').trim().length;
    const list = [
      { label: 'Title Tag & Length (≤60)', done: titleLen > 0 && titleLen <= 60 },
      { label: 'Meta Description (≤160)', done: metaLen > 0 && metaLen <= 160 },
      { label: 'H1 & Heading Structure', done: Boolean(inputs.h1Heading?.trim()) },
      { label: 'Internal Linking Targets', done: Boolean(inputs.internalLinks?.trim()) },
    ];
    const doneCount = list.filter((c) => c.done).length;
    return { list, doneCount, pct: Math.round((doneCount / list.length) * 100), titleLen, metaLen };
  }, [inputs]);

  // Module 10 real outreach counts
  const m10Stats = useMemo(() => {
    const identified = entries.filter((r) => r.stage === 'Identified' || r.stage === 'Vetted' || !r.stage).length;
    const outreach = entries.filter((r) => r.stage === 'Contacted' || r.stage === 'Follow-Up').length;
    const placed = entries.filter((r) => r.stage === 'Placed').length;
    return { identified, outreach, placed };
  }, [entries]);

  // Module 11 real local counts
  const m11Stats = useMemo(() => {
    const consistent = entries.filter((r) => r.napMatch === 'Consistent').length;
    const verified = entries.filter((r) => r.status === 'Verified').length;
    return { consistent, verified };
  }, [entries]);

  // SVG Ring helper
  const renderRing = (pct: number | null, centerLabel: string, caption: string, strokeColor = '#3B5BDB') => {
    const r = 44;
    const circ = 2 * Math.PI * r;
    const offset = pct !== null ? circ - (pct / 100) * circ : circ;
    return (
      <div className="flex flex-col items-center shrink-0">
        <div className="relative w-28 h-28">
          <svg className="w-28 h-28 -rotate-90" viewBox="0 0 108 108">
            <circle cx="54" cy="54" r={r} fill="none" stroke="#E5E9F8" strokeWidth="10" />
            {pct !== null && (
              <circle
                cx="54"
                cy="54"
                r={r}
                fill="none"
                stroke={strokeColor}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circ}
                strokeDashoffset={offset}
                className="transition-all duration-500"
              />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-display text-xl font-bold text-[#151B33] tabular-nums">
              {centerLabel}
            </span>
          </div>
        </div>
        <span className="text-xs font-semibold text-slate-600 mt-1.5">{caption}</span>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Shared Hero Header Card matching the visual system */}
      <section className="rounded-2xl bg-gradient-to-r from-[#E9ECFF] via-[#F4F5FF] to-[#EEF4FF] border border-[#DCE2FA] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-full bg-white/90 border border-[#D4DCFA] flex items-center justify-center shrink-0 shadow-xs">
            <Icon className="w-7 h-7 text-[#4F46E5]" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-mono font-semibold text-[#4F46E5] tabular-nums">
              Module {moduleDef.id} · {moduleDef.phase}
            </p>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#151B33] leading-tight">
              {moduleDef.title}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5 line-clamp-1">
              {moduleDef.deliverableSummary}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div
            className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              displayStatusText === 'Completed'
                ? 'bg-[#DCF7E9] text-[#0D7A4C] border-[#B6EBD0]'
                : displayStatusText === 'Failed'
                ? 'bg-rose-50 text-rose-800 border-rose-200'
                : displayStatusText === 'In Progress' ||
                  displayStatusText === 'Partially Completed' ||
                  displayStatusText === 'Running'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : statusPillClass
            }`}
          >
            {displayStatusText === 'Completed' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <span className="font-mono tabular-nums">
                {displayCompleted}/{displayTotal}
              </span>
            )}
            <div className="leading-tight">
              <p>{displayStatusText}</p>
              <p className="text-[10px] font-normal opacity-80">Updated: {displayUpdatedText}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleDetails}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#151B33] bg-white border border-slate-200/90 rounded-xl hover:bg-slate-50 shadow-xs transition-colors whitespace-nowrap"
          >
            <span>{detailsExpanded ? 'Hide Details' : 'View Details'}</span>
            {detailsExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </section>

      {/* Tailor-made Visual Centerpiece per Module (02–12) */}
      <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(21,27,51,0.03)] space-y-5">
        {/* MODULE 02: Business & Website Research */}
        {moduleDef.id === '02' && (
          <>
            <div className="grid lg:grid-cols-[220px_1fr] gap-5 items-center">
              <a
                href={project.websiteUrl}
                target="_blank"
                rel="noreferrer"
                className="h-36 rounded-xl bg-gradient-to-br from-[#F1F4FD] to-[#E6ECFF] border border-[#DCE3F8] p-4 flex flex-col justify-between group hover:border-[#6366F1]/60 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center font-display text-base font-bold text-[#4F46E5]">
                    {(project.businessName || hostname).charAt(0).toUpperCase()}
                  </div>
                  <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-[#4F46E5]" />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#151B33] truncate">{hostname}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1">
                    <Globe className="w-3 h-3" />
                    <span>{inputs.marketScope || 'Market scope unset'}</span>
                  </p>
                </div>
              </a>

              <div className="grid sm:grid-cols-2 gap-3 text-[13px]">
                {[
                  { label: 'Business Overview', value: Boolean(project.description?.trim()) },
                  { label: 'Value Proposition', value: Boolean(inputs.valueProposition?.trim()) },
                  { label: 'Revenue Streams', value: Boolean(inputs.revenueStreams?.trim()) },
                  { label: `Offerings Logged (${entries.length})`, value: entries.length > 0 },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center gap-2.5 p-3 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5]"
                  >
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                        item.value ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-400'
                      }`}
                    >
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                    <span className="font-medium text-[#151B33]">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-[#EEF0FF] border border-[#DCE0FA] p-4 flex items-start gap-3">
              <Lightbulb className="w-4 h-4 text-[#4F46E5] shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-bold text-[#151B33] mb-0.5">Key Insight</p>
                <p className="text-[#283261] leading-relaxed">
                  {moduleData.resultsSummary?.trim() ||
                    inputs.valueProposition?.trim() ||
                    project.description?.trim() ||
                    'Open View Details and run the AI Work Assistant to organize offerings and site structure.'}
                </p>
              </div>
            </div>
          </>
        )}

        {/* MODULE 03: Current SEO & Content Review */}
        {moduleDef.id === '03' && (
          <div className="grid md:grid-cols-[auto_1fr] gap-6 items-center">
            <div className="px-4 py-2 flex justify-center">
              {renderRing(
                m03Stats.progressPct,
                `${m03Stats.progressPct}%`,
                m03Live
                  ? `${m03Live.completedSteps}/${m03Live.totalSteps} Analysis Steps`
                  : m03Stats.totalPages > 0
                  ? `${m03Stats.strongRate ?? 0}% Strong Pages`
                  : '0/4 Analysis Steps',
                m03Live?.overallStatus === 'Failed'
                  ? '#F43F5E'
                  : m03Live?.overallStatus === 'Completed'
                  ? '#10B981'
                  : '#4F46E5'
              )}
            </div>

            <div className="space-y-3">
              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200/70 flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <div>
                    <p className="font-mono text-base font-bold text-rose-900 tabular-nums">
                      {m03Stats.issues}
                    </p>
                    <p className="text-rose-700 font-medium">Outdated / Thin</p>
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/70 flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <div>
                    <p className="font-mono text-base font-bold text-amber-900 tabular-nums">
                      {m03Stats.warnings}
                    </p>
                    <p className="text-amber-700 font-medium">Needs Refresh</p>
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#E1F7EC] border border-[#B6EBD0] flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div>
                    <p className="font-mono text-base font-bold text-emerald-900 tabular-nums">
                      {m03Stats.strong}
                    </p>
                    <p className="text-emerald-700 font-medium">Strong Pages</p>
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {m03Live?.summaryLine ||
                  moduleData.resultsSummary?.trim() ||
                  (m03Stats.totalPages > 0
                    ? `Reviewed ${m03Stats.totalPages} live website ${m03Stats.totalPages === 1 ? 'page' : 'pages'}. Open View Details to inspect every URL and finding.`
                    : 'No pages reviewed yet. Open View Details to crawl real pages and run a factual content & on-page SEO audit.')}
              </p>
            </div>
          </div>
        )}

        {/* MODULE 04: Keyword Research */}
        {moduleDef.id === '04' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={kwSearch}
                  onChange={(e) => setKwSearch(e.target.value)}
                  placeholder="Filter saved keywords, clusters, or intent..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8F9FE] border border-[#DCE2FA] rounded-xl text-[#151B33] placeholder:text-slate-400 focus:bg-white"
                />
              </div>
              <button
                type="button"
                onClick={onToggleDetails}
                className="px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#4F46E5] to-[#6366F1] rounded-xl hover:from-[#4338CA] hover:to-[#4F46E5] whitespace-nowrap"
              >
                Add / Draft Keywords
              </button>
            </div>

            {filteredKeywords.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center rounded-xl bg-[#F8F9FE] border border-[#E4E8F5]">
                {entries.length === 0
                  ? 'No researched keywords saved yet. Use View Details to generate seed clusters or import verified queries.'
                  : 'No keywords match your filter.'}
              </p>
            ) : (
              <div className="overflow-x-auto border border-[#E4E8F5] rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#F4F6FD] text-[11px] font-semibold text-slate-500 border-b border-[#E4E8F5]">
                    <tr>
                      <th className="px-4 py-2.5">Keyword</th>
                      <th className="px-4 py-2.5">Verified Vol.</th>
                      <th className="px-4 py-2.5">Cluster</th>
                      <th className="px-4 py-2.5">Priority</th>
                      <th className="px-4 py-2.5">Intent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredKeywords.slice(0, 6).map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-medium text-[#151B33]">{row.keyword || '—'}</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-slate-600">{row.volume || '—'}</td>
                        <td className="px-4 py-2.5 text-slate-600">{row.cluster || '—'}</td>
                        <td className="px-4 py-2.5 text-slate-700">{row.priority || '—'}</td>
                        <td className="px-4 py-2.5 text-slate-700">{row.intent || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* MODULE 05: Competitor Research */}
        {moduleDef.id === '05' && (
          <div className="space-y-4">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {[
                { id: 'competitors', label: 'Top Competitors' },
                { id: 'strategies', label: 'Key Strategies' },
                { id: 'insights', label: 'Insights' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCompTab(t.id as typeof compTab)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap ${
                    compTab === t.id
                      ? 'bg-[#EEF2FF] text-[#4F46E5] border border-[#D4DCFA]'
                      : 'bg-[#F8F9FE] text-slate-600 border border-transparent hover:text-[#151B33]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {compTab === 'competitors' && (
              entries.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center rounded-xl bg-[#F8F9FE] border border-[#E4E8F5]">
                  No competitors logged yet. Open View Details to add verified competitors and factual comparisons.
                </p>
              ) : (
                <div className="overflow-x-auto border border-[#E4E8F5] rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-[#F4F6FD] text-[11px] font-semibold text-slate-500 border-b border-[#E4E8F5]">
                      <tr>
                        <th className="px-4 py-2.5">Competitor</th>
                        <th className="px-4 py-2.5">Observed Strengths</th>
                        <th className="px-4 py-2.5">Observed Gaps</th>
                        <th className="px-4 py-2.5">Type</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {entries.slice(0, 6).map((row) => (
                        <tr key={row.id}>
                          <td className="px-4 py-2.5 font-medium text-[#151B33]">{row.name || '—'}</td>
                          <td className="px-4 py-2.5 text-slate-700">{row.strengths || '—'}</td>
                          <td className="px-4 py-2.5 text-slate-700">{row.gaps || '—'}</td>
                          <td className="px-4 py-2.5 text-slate-600">{row.type || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {compTab === 'strategies' && (
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div className="p-4 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5]">
                  <p className="font-semibold text-slate-700 mb-1">Comparison Criteria</p>
                  <p className="text-slate-600 whitespace-pre-line">{inputs.comparisonCriteria || 'Not specified yet.'}</p>
                </div>
                <div className="p-4 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5]">
                  <p className="font-semibold text-slate-700 mb-1">Observed Content Formats</p>
                  <p className="text-slate-600">{inputs.benchmarkFormats || 'Not specified yet.'}</p>
                </div>
              </div>
            )}

            {compTab === 'insights' && (
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div className="p-4 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5]">
                  <p className="font-semibold text-slate-700 mb-1">SERP Observations</p>
                  <p className="text-slate-600 whitespace-pre-line">{inputs.serpObservations || 'Not recorded yet.'}</p>
                </div>
                <div className="p-4 rounded-xl bg-[#EEF0FF] border border-[#DCE0FA]">
                  <p className="font-semibold text-[#3B4CE2] mb-1">Client Differentiation Angles</p>
                  <p className="text-[#283261] whitespace-pre-line">{inputs.differentiators || moduleData.resultsSummary || 'Not recorded yet.'}</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* MODULE 06: Opportunity Analysis */}
        {moduleDef.id === '06' && (
          <div className="space-y-4">
            <div className="grid md:grid-cols-[180px_1fr] gap-5 items-center">
              <div className="h-28 rounded-xl bg-gradient-to-br from-[#ECFDF5] to-[#E0F2FE] border border-[#D1FAE5] flex flex-col items-center justify-center">
                <TrendingUp className="w-9 h-9 text-emerald-600" />
                <span className="font-mono text-lg font-bold text-[#151B33] tabular-nums mt-1">
                  {entries.length}
                </span>
                <span className="text-[11px] text-slate-600">Total Opportunities</span>
              </div>

              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5]">
                  <p className="font-mono text-base font-bold text-[#4F46E5] tabular-nums">{m06Stats.keywordGaps}</p>
                  <p className="font-medium text-slate-700 mt-0.5">Untapped Keywords</p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5]">
                  <p className="font-mono text-base font-bold text-[#4F46E5] tabular-nums">{m06Stats.contentGaps}</p>
                  <p className="font-medium text-slate-700 mt-0.5">Content Gaps &amp; Refreshes</p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5]">
                  <p className="font-mono text-base font-bold text-[#4F46E5] tabular-nums">{m06Stats.otherGaps}</p>
                  <p className="font-medium text-slate-700 mt-0.5">Local &amp; Link Opportunities</p>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[#E1F7EC] border border-[#BDEBD4] p-4 flex items-start gap-3">
              <Trophy className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-bold text-[#0D5B39] mb-0.5">Top Opportunity</p>
                <p className="text-[#153C2B]">
                  {m06Stats.topOpp
                    ? `${m06Stats.topOpp.opportunity}${m06Stats.topOpp.nextStep ? ` — ${m06Stats.topOpp.nextStep}` : ''}`
                    : 'No prioritized opportunities logged yet. Open View Details to synthesize gaps from Modules 03–05.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* MODULE 07: Content Strategy */}
        {moduleDef.id === '07' && (
          <div className="grid lg:grid-cols-[1.3fr_0.9fr] gap-4">
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] flex items-start gap-3">
                <CheckCircle2 className="w-4 h-4 text-[#4F46E5] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-[#151B33]">Content Pillars</p>
                  <p className="text-slate-600 mt-0.5 line-clamp-2">{inputs.contentPillars || 'Define 3–5 core pillars in View Details.'}</p>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] flex items-start gap-3">
                <CheckCircle2 className="w-4 h-4 text-[#4F46E5] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-[#151B33]">Publishing Cadence</p>
                  <p className="text-slate-600 mt-0.5">{inputs.editorialCadence || 'Not set yet'}</p>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] flex items-start gap-3">
                <CheckCircle2 className="w-4 h-4 text-[#4F46E5] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-[#151B33]">Content Plan</p>
                  <p className="text-slate-600 mt-0.5 font-mono tabular-nums">
                    {entries.length} scheduled {entries.length === 1 ? 'item' : 'items'}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[#EEF0FF] border border-[#DCE0FA] p-4 flex flex-col justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#151B33]">
                <FileText className="w-4 h-4 text-[#4F46E5]" />
                <span>Upcoming Calendar Items</span>
              </div>
              {entries.length > 0 ? (
                <ul className="space-y-1.5 text-xs text-[#283261]">
                  {entries.slice(0, 4).map((item) => (
                    <li key={item.id} className="truncate">
                      • <span className="font-medium">{item.topic || 'Untitled'}</span>
                      {item.targetMonth ? ` (${item.targetMonth})` : ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[#283261]/80">
                  Use View Details to build pillars and a publishing roadmap.
                </p>
              )}
            </div>
          </div>
        )}

        {/* MODULE 08: Content Creation */}
        {moduleDef.id === '08' && (
          <div className="grid md:grid-cols-[200px_1fr] gap-5 items-center">
            <div className="h-32 rounded-xl bg-gradient-to-br from-[#EEF0FF] to-[#E6ECFF] border border-[#DCE3F8] p-4 flex flex-col justify-between">
              <FileEdit className="w-7 h-7 text-[#4F46E5]" />
              <div>
                <p className="font-mono text-lg font-bold text-[#151B33] tabular-nums">
                  {m08WordCount.toLocaleString()}
                </p>
                <p className="text-[11px] text-slate-600">Draft Words Written</p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#151B33]">
                  {inputs.workingTitle || 'No active draft title yet'}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {inputs.contentType || 'Format unset'}
                  {inputs.primaryKeyword ? ` · Target keyword: ${inputs.primaryKeyword}` : ''}
                  {` · ${entries.length} briefs in queue`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onToggleDetails}
                  className="px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#4F46E5] to-[#6366F1] rounded-xl hover:from-[#4338CA] hover:to-[#4F46E5]"
                >
                  {detailsExpanded ? 'Editing Draft Below' : 'Edit Draft & Outline'}
                </button>
                <button
                  type="button"
                  onClick={onExportMarkdown}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50"
                >
                  Export Draft (.md)
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODULE 09: On-Page SEO */}
        {moduleDef.id === '09' && (
          <div className="space-y-4">
            <div className="grid md:grid-cols-[1fr_auto] gap-6 items-center">
              <div className="space-y-2.5">
                {m09Checks.list.map((chk) => (
                  <div key={chk.label} className="flex items-center gap-2.5 text-sm">
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                        chk.done ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-400'
                      }`}
                    >
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                    <span className={chk.done ? 'text-[#151B33] font-medium' : 'text-slate-500'}>
                      {chk.label}
                    </span>
                  </div>
                ))}
              </div>

              {renderRing(
                m09Checks.pct,
                `${m09Checks.pct}%`,
                'Checklist Ready',
                m09Checks.pct === 100 ? '#10B981' : '#3B5BDB'
              )}
            </div>

            <div className="rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] p-4 max-w-2xl">
              <p className="text-[11px] font-semibold text-slate-500 mb-1.5">Search Snippet Preview</p>
              <p className="text-xs font-mono text-slate-600 truncate">
                {inputs.targetUrl || project.websiteUrl}
              </p>
              <p className="text-base font-semibold text-[#1a0dab] leading-snug mt-0.5 line-clamp-1">
                {inputs.titleTag || `${project.businessName} — Add Title Tag in View Details`}
              </p>
              <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                {inputs.metaDescription || 'Draft a concise meta description inside View Details to preview it here.'}
              </p>
            </div>
          </div>
        )}

        {/* MODULE 10: Off-Page SEO */}
        {moduleDef.id === '10' && (
          <div className="grid md:grid-cols-[1fr_180px] gap-5 items-center">
            <div className="space-y-2.5 text-sm">
              {[
                { label: `Backlink Prospects (${m10Stats.identified})`, done: m10Stats.identified > 0 },
                { label: `Active Outreach (${m10Stats.outreach})`, done: m10Stats.outreach > 0 },
                { label: `Earned Placements (${m10Stats.placed})`, done: m10Stats.placed > 0 },
              ].map((item) => (
                <div key={item.label} className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5]">
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                      item.done ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-400'
                    }`}
                  >
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                  <span className="font-medium text-[#151B33] text-xs sm:text-sm">{item.label}</span>
                </div>
              ))}
              {inputs.linkStrategy && (
                <p className="text-xs text-slate-600 pt-1 line-clamp-2">{inputs.linkStrategy}</p>
              )}
            </div>

            <div className="h-32 rounded-xl bg-[#EEF0FF] border border-[#DCE0FA] flex flex-col items-center justify-center gap-2 p-4">
              <Link2 className="w-9 h-9 text-[#4F46E5]" />
              <button
                type="button"
                onClick={onToggleDetails}
                className="text-xs font-semibold text-[#4F46E5] hover:underline"
              >
                View Strategy →
              </button>
            </div>
          </div>
        )}

        {/* MODULE 11: Local SEO */}
        {moduleDef.id === '11' && (
          <div className="grid md:grid-cols-[1.1fr_1fr] gap-5 items-center">
            <div className="rounded-xl bg-gradient-to-br from-[#F1F4FD] to-[#E9F5EE] border border-[#DCE3F8] p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-display font-bold text-[#151B33]">
                  <MapPin className="w-4 h-4 text-rose-500 shrink-0" />
                  <span>{inputs.napName || project.businessName}</span>
                </div>
                {inputs.gbpUrl && (
                  <a
                    href={inputs.gbpUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#4F46E5] font-semibold inline-flex items-center gap-1 hover:underline"
                  >
                    <span>Map Profile</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <p className="text-slate-700">{inputs.napAddress || 'Address not entered yet'}</p>
              <p className="text-slate-600 font-mono">{inputs.napPhone || 'Phone not entered yet'}</p>
              <p className="text-slate-500 pt-1 border-t border-slate-200/70">
                Areas: {inputs.serviceAreas || project.targetLocations || 'Not specified'}
              </p>
            </div>

            <div className="space-y-2.5 text-xs sm:text-sm">
              {[
                { label: 'Google Business Profile URL', done: Boolean(inputs.gbpUrl?.trim()) },
                { label: `Local Citations Logged (${entries.length})`, done: entries.length > 0 },
                { label: `NAP Consistent Listings (${m11Stats.consistent})`, done: m11Stats.consistent > 0 },
              ].map((item) => (
                <div key={item.label} className="flex items-center gap-2.5">
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                      item.done ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-400'
                    }`}
                  >
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                  <span className="font-medium text-[#151B33]">{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* MODULE 12: Performance & Reporting */}
        {moduleDef.id === '12' && (
          <div className="grid lg:grid-cols-[1.2fr_0.9fr] gap-5 items-stretch">
            <div className="rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-display font-bold text-[#151B33]">
                  Overall 12-Module Completion
                </span>
                <span className="font-mono font-bold text-[#4F46E5] tabular-nums">
                  {project.completedModulesCount || 0} / 12 Done
                </span>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                {SEO_MODULES.map((m) => {
                  const st = project.moduleStatuses?.[m.id] || 'Not Started';
                  return (
                    <Link
                      key={m.id}
                      to={`/projects/${project.id}/modules/${m.slug}`}
                      title={`${m.id}. ${m.title} — ${st}`}
                      className={`px-2 py-2 rounded-lg text-center border text-[11px] font-mono font-semibold tabular-nums transition-colors ${
                        st === 'Completed'
                          ? 'bg-[#DCF7E9] border-[#B6EBD0] text-[#0D7A4C]'
                          : st === 'In Progress'
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300'
                      }`}
                    >
                      M{m.id}
                    </Link>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500">
                Metrics logged: {entries.length} verified records. No unverified or estimated traffic charts are displayed.
              </p>
            </div>

            <div className="rounded-xl bg-[#EEF0FF] border border-[#DCE0FA] p-4 flex flex-col justify-between gap-3">
              <div className="space-y-1.5 text-xs">
                <p className="font-display font-bold text-[#151B33]">Final Report Summary</p>
                <p className="text-[#283261] line-clamp-3">
                  {inputs.executiveSummary ||
                    moduleData.resultsSummary ||
                    'Open View Details to draft an executive report narrative from your saved modules.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onExportMarkdown}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#4F46E5] to-[#6366F1] rounded-xl hover:from-[#4338CA] hover:to-[#4F46E5]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Report</span>
                </button>
                <Link
                  to="/reports"
                  className="px-3.5 py-2 text-xs font-semibold text-[#4F46E5] bg-white border border-[#D4DCFA] rounded-xl hover:bg-indigo-50"
                >
                  Full Report
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* Footer Action Strip across all modules */}
        <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
            <button
              type="button"
              onClick={onOpenEditProfile}
              className="text-[#4F46E5] font-medium hover:underline"
            >
              Edit Central Profile
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onOpenEditableWorkspace || onToggleDetails}
              className="font-medium text-slate-700 hover:text-[#151B33]"
            >
              {onOpenEditableWorkspace
                ? 'Open Editable Workspace & AI Assistant'
                : detailsExpanded
                ? 'Hide Editable Workspace'
                : 'Open Editable Workspace & AI Assistant'}
            </button>
          </div>

          {nextModuleSlug && (
            <Link
              to={`/projects/${project.id}/modules/${nextModuleSlug}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#4F46E5] to-[#6366F1] rounded-xl hover:from-[#4338CA] hover:to-[#4F46E5] transition-all whitespace-nowrap"
            >
              <span>Next: {nextModuleTitle}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
