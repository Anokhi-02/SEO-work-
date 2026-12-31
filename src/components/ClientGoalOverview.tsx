import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Target,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Building2,
  ClipboardList,
  Lightbulb,
  Users,
  TrendingUp,
  Trophy,
  FileText,
  Download,
  ArrowRight,
  Globe,
  ExternalLink,
  MapPin,
  Search,
  Calendar,
  AlertCircle,
  Check,
  Pencil,
  Table2,
  Code2,
  Copy,
  ShieldCheck,
  Sparkles,
  Clock,
  MinusCircle,
  Save,
} from 'lucide-react';
import { formatRelativeTime } from '../lib/firebase';
import {
  ModuleStatus,
  ModuleWorkspaceData,
  Project,
  RequirementVerificationStatus,
  SeoModuleDefinition,
} from '../types/seo';

type ReportTab =
  | 'summary'
  | 'business'
  | 'audience'
  | 'goals'
  | 'insights'
  | 'missing';

interface ClientGoalOverviewProps {
  project: Project;
  moduleDef: SeoModuleDefinition;
  moduleData: ModuleWorkspaceData;
  detailsExpanded: boolean;
  onToggleDetails: () => void;
  onOpenEditProfile: () => void;
  onExportMarkdown: () => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  onCopySummary: () => void;
  onStatusChange: (status: ModuleStatus) => void;
  onSaveRequirementPatch?: (patch: Record<string, string>) => Promise<void>;
  nextModuleSlug: string | null;
}

const VERIFICATION_OPTIONS: RequirementVerificationStatus[] = [
  'AI Suggested',
  'Client Confirmed',
  'Worker Verified',
  'Awaiting Client Input',
  'Not Available',
];

const VERIFICATION_STYLES: Record<
  RequirementVerificationStatus,
  { badge: string; dot: string; border: string }
> = {
  'AI Suggested': {
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    dot: 'bg-indigo-500',
    border: 'border-indigo-200',
  },
  'Client Confirmed': {
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-emerald-500',
    border: 'border-emerald-200',
  },
  'Worker Verified': {
    badge: 'bg-sky-50 text-sky-700 border-sky-200',
    dot: 'bg-sky-500',
    border: 'border-sky-200',
  },
  'Awaiting Client Input': {
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
    border: 'border-amber-200',
  },
  'Not Available': {
    badge: 'bg-slate-100 text-slate-600 border-slate-200',
    dot: 'bg-slate-400',
    border: 'border-slate-200',
  },
};

function parseReqStatusMap(raw?: string): Record<string, RequirementVerificationStatus> {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, RequirementVerificationStatus> = {};
    Object.entries(parsed).forEach(([k, v]) => {
      if (typeof v === 'string' && VERIFICATION_OPTIONS.includes(v as RequirementVerificationStatus)) {
        out[k] = v as RequirementVerificationStatus;
      }
    });
    return out;
  } catch {
    return {};
  }
}

const REPORT_TABS: { id: ReportTab; label: string }[] = [
  { id: 'summary', label: 'Summary' },
  { id: 'business', label: 'Business Info' },
  { id: 'audience', label: 'Audience' },
  { id: 'goals', label: 'Goals' },
  { id: 'insights', label: 'Key Insights' },
  { id: 'missing', label: 'Missing Info' },
];

function splitLines(raw: string): string[] {
  return raw
    .split(/\r?\n|;|•/)
    .map((s) => s.replace(/^[-*\d.)\s]+/, '').trim())
    .filter((s) => s.length >= 3);
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return url.replace(/^https?:\/\//i, '').split('/')[0] || 'website';
  }
}

function inferBusinessType(project: Project, explicit?: string): string {
  if (explicit?.trim()) return explicit.trim();
  const hay = `${project.businessCategory} ${project.description} ${project.productsServices} ${project.websiteInfo || ''}`.toLowerCase();
  if (/e-commerce|ecommerce|online store|shop online|cart|checkout/.test(hay)) return 'E-commerce';
  if (/saas|software platform|cloud software|subscription/.test(hay)) return 'SaaS / Software';
  if (/clinic|dental|salon|plumber|roofing|local|near me|studio/.test(hay)) return 'Local Service';
  if (/agency|consulting|b2b|enterprise|implementation/.test(hay)) return 'B2B Services';
  return 'Not specified';
}

function inferSegmentBadge(project: Project, explicit?: string): string {
  if (explicit?.trim()) return explicit.trim();
  const hay = `${project.targetAudience} ${project.description} ${project.businessCategory}`.toLowerCase();
  const hasB2B = /\bb2b\b|enterprise|business owner|marketing team|founders|companies|agenc/.test(hay);
  const hasB2C = /\bb2c\b|homeowner|consumer|families|shopper|patient|customer|buyer/.test(hay);
  if (hasB2B && hasB2C) return 'Both';
  if (hasB2B) return 'B2B';
  if (hasB2C) return 'B2C';
  return 'M01';
}

function priorityRank(p: string): number {
  const low = (p || '').toLowerCase();
  if (low === 'high') return 0;
  if (low === 'medium') return 1;
  return 2;
}

export function ClientGoalOverview({
  project,
  moduleDef,
  moduleData,
  detailsExpanded,
  onToggleDetails,
  onOpenEditProfile,
  onExportMarkdown,
  onExportCsv,
  onExportJson,
  onCopySummary,
  onSaveRequirementPatch,
  nextModuleSlug,
}: ClientGoalOverviewProps) {
  const [activeTab, setActiveTab] = useState<ReportTab>('summary');
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [editingField, setEditingField] = useState<string | null>(null);
  const [draftFieldValue, setDraftFieldValue] = useState('');
  const [savingReq, setSavingReq] = useState<string | null>(null);
  const downloadRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (downloadRef.current && !downloadRef.current.contains(e.target as Node)) {
        setDownloadOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const inputs = moduleData.inputs || {};
  const entries = moduleData.entries || [];

  const goalLines = useMemo(() => splitLines(project.seoGoals || ''), [project.seoGoals]);

  const sortedObjectives = useMemo(() => {
    return [...entries]
      .filter((r) => (r.objective || '').trim().length > 0)
      .sort((a, b) => priorityRank(a.priority || '') - priorityRank(b.priority || ''));
  }, [entries]);

  const requirementItems = useMemo(() => {
    if (sortedObjectives.length > 0) {
      return sortedObjectives.slice(0, 4).map((o) => o.objective.trim());
    }
    if (goalLines.length > 0) {
      return goalLines.slice(0, 4);
    }
    return [];
  }, [sortedObjectives, goalLines]);

  const clientExpectation = inputs.clientExpectation?.trim() || '';

  const reqStatusMap = useMemo(() => parseReqStatusMap(inputs.reqStatusMap), [inputs.reqStatusMap]);

  const getReqStatus = (
    key: string,
    hasValue: boolean,
    defaultWhenPresent: RequirementVerificationStatus = 'AI Suggested',
    defaultWhenEmpty: RequirementVerificationStatus = 'Awaiting Client Input'
  ): RequirementVerificationStatus => {
    const saved = reqStatusMap[key];
    if (saved) return saved;
    return hasValue ? defaultWhenPresent : defaultWhenEmpty;
  };

  const handleUpdateReqStatus = async (key: string, nextStatus: RequirementVerificationStatus) => {
    if (!onSaveRequirementPatch) return;
    setSavingReq(key);
    try {
      const nextMap = { ...reqStatusMap, [key]: nextStatus };
      await onSaveRequirementPatch({ reqStatusMap: JSON.stringify(nextMap).slice(0, 1450) });
    } finally {
      setSavingReq(null);
    }
  };

  const handleSaveReqValue = async (inputKey: string, nextVal: string) => {
    if (!onSaveRequirementPatch) return;
    setSavingReq(inputKey);
    try {
      await onSaveRequirementPatch({ [inputKey]: nextVal });
      setEditingField(null);
    } finally {
      setSavingReq(null);
    }
  };

  const primaryGoal =
    sortedObjectives[0]?.objective?.trim() || goalLines[0] || 'Not confirmed yet';

  const secondaryGoals = useMemo(() => {
    const list =
      sortedObjectives.length > 1
        ? sortedObjectives.slice(1, 3).map((o) => o.objective.trim())
        : goalLines.slice(1, 3);
    return list.length > 0 ? list.join(', ') : 'Not specified';
  }, [sortedObjectives, goalLines]);

  const successMetrics = useMemo(() => {
    const kpis = Array.from(
      new Set(entries.map((r) => (r.kpi || '').trim()).filter(Boolean))
    );
    return kpis.length > 0 ? kpis.slice(0, 3).join(', ') : 'Define in Objectives table';
  }, [entries]);

  const priorityList = useMemo(() => {
    if (sortedObjectives.length > 0) {
      return sortedObjectives.slice(0, 3).map((o) => o.objective.trim());
    }
    if (goalLines.length > 0) {
      return goalLines.slice(0, 3);
    }
    return [];
  }, [sortedObjectives, goalLines]);

  const businessType = inferBusinessType(project, inputs.businessType);
  const segmentBadge = inferSegmentBadge(project, inputs.audienceSegment);
  const hostname = getHostname(project.websiteUrl);
  const websitePurpose = useMemo(() => {
    const desc = (project.description || '').trim();
    if (!desc) return 'Not specified';
    const firstSentence = desc.split(/(?<=[.!?])\s+/)[0] || desc;
    return firstSentence.length > 68 ? `${firstSentence.slice(0, 68)}…` : firstSentence;
  }, [project.description]);

  // Honest completion / readiness score computed solely from real saved fields & tasks
  const checklistStatus = useMemo(() => {
    const checks = [
      { label: 'Business Name', filled: Boolean(project.businessName?.trim()), area: 'Central Profile' },
      { label: 'Business Category', filled: Boolean(project.businessCategory?.trim()), area: 'Central Profile' },
      { label: 'Business Description', filled: Boolean(project.description?.trim()), area: 'Central Profile' },
      { label: 'Products & Services', filled: Boolean(project.productsServices?.trim()), area: 'Central Profile' },
      { label: 'Target Audience', filled: Boolean(project.targetAudience?.trim()), area: 'Central Profile' },
      { label: 'Target Locations', filled: Boolean(project.targetLocations?.trim()), area: 'Central Profile' },
      { label: 'SEO Goals', filled: Boolean(project.seoGoals?.trim()), area: 'Central Profile' },
      { label: 'Business Type', filled: businessType !== 'Not specified', area: 'Module 01 Inputs' },
      { label: 'Primary Stakeholder', filled: Boolean(inputs.primaryStakeholder?.trim()), area: 'Module 01 Inputs' },
      { label: 'Objectives Register', filled: sortedObjectives.length > 0, area: 'Module 01 Table' },
    ];
    const done = checks.filter((c) => c.filled).length;
    const pct = Math.round((done / checks.length) * 100);
    const missing = checks.filter((c) => !c.filled);
    return { checks, done, total: checks.length, pct, missing };
  }, [project, businessType, inputs.primaryStakeholder, sortedObjectives.length]);

  const completedTasksCount = moduleDef.tasks.filter((t) => moduleData.taskStates[t.id]).length;
  const hasCoreProfile = Boolean(project.businessName?.trim() && project.description?.trim());
  const isComplete = moduleData.status === 'Completed' || (checklistStatus.pct >= 80 && completedTasksCount >= 3);

  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (checklistStatus.pct / 100) * ringCircumference;

  const keyInsights = useMemo(() => {
    const items: string[] = [];
    if (project.businessCategory) {
      items.push(`Business operates in ${project.businessCategory}`);
    }
    if (project.targetAudience || project.targetLocations) {
      const parts = [project.targetAudience, project.targetLocations].filter(Boolean);
      items.push(`Target focus: ${parts.join(' · ').slice(0, 72)}`);
    }
    if (primaryGoal && primaryGoal !== 'Not confirmed yet') {
      items.push(`Primary focus: ${primaryGoal.slice(0, 72)}`);
    }
    if (items.length === 0) {
      items.push('Add confirmed business details to generate project insights.');
    }
    return items.slice(0, 3);
  }, [project.businessCategory, project.targetAudience, project.targetLocations, primaryGoal]);

  const lastUpdatedText = moduleData.updatedAt
    ? formatRelativeTime(moduleData.updatedAt)
    : project.updatedAt
    ? formatRelativeTime(project.updatedAt)
    : 'Not saved yet';

  return (
    <div className="space-y-4">
      {/* 1. Hero Header Card */}
      <section className="rounded-2xl bg-gradient-to-r from-[#E9ECFF] via-[#F4F5FF] to-[#EEF4FF] border border-[#DCE2FA] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-full bg-white/90 border border-[#D4DCFA] flex items-center justify-center shrink-0 shadow-xs">
            <Target className="w-7 h-7 text-[#4F46E5]" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#151B33] leading-tight">
              Client &amp; Goal Understanding
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Understand your client&apos;s business, audience and SEO goals
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-white/85 border border-emerald-200/80 shadow-xs">
            {hasCoreProfile ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-amber-500 shrink-0" />
            )}
            <div className="leading-tight">
              <p className={`text-xs font-semibold ${hasCoreProfile ? 'text-emerald-700' : 'text-amber-700'}`}>
                {moduleData.status === 'Completed'
                  ? 'Module Complete'
                  : hasCoreProfile
                  ? 'Auto Analysis Complete'
                  : 'Profile Needs Review'}
              </p>
              <p className="text-[11px] text-slate-500">
                Last updated: {lastUpdatedText}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleDetails}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#151B33] bg-white border border-slate-200/90 rounded-xl hover:bg-slate-50 shadow-xs transition-colors whitespace-nowrap"
          >
            <span>{detailsExpanded ? 'Hide Details' : 'View Details'}</span>
            {detailsExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </section>

      {/* 2. Extraction / Review Status Banner */}
      <div
        className={`rounded-xl px-4 py-2.5 border flex flex-wrap items-center justify-between gap-3 text-xs sm:text-[13px] font-medium ${
          hasCoreProfile
            ? 'bg-[#DCF7E9] border-[#B6EBD0] text-[#0D5B39]'
            : 'bg-amber-50 border-amber-200 text-amber-900'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {hasCoreProfile ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          )}
          <span>
            {hasCoreProfile
              ? 'Information connected from your central project profile. Please review and confirm the details below.'
              : 'Some client business details are still missing. Edit the central profile or open View Details to complete discovery.'}
          </span>
        </div>
        {!hasCoreProfile && (
          <button
            type="button"
            onClick={onOpenEditProfile}
            className="text-xs font-semibold underline hover:opacity-80 whitespace-nowrap"
          >
            Edit Profile
          </button>
        )}
      </div>

      {/* 3. Main 2x2 Bento Grid */}
      <div className="grid lg:grid-cols-2 gap-4">
        {/* Card A: Business Overview */}
        <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 shadow-[0_2px_10px_rgba(21,27,51,0.03)]">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2.5">
              <Building2 className="w-5 h-5 text-[#3B5BDB]" />
              <h2 className="font-display text-base font-bold text-[#151B33]">
                Business Overview
              </h2>
              <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-[#DCF7E9] text-[#0D7A4C]">
                {hasCoreProfile ? 'Auto-Detected' : 'Pending'}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenEditProfile}
              className="text-[11px] font-medium text-slate-400 hover:text-[#4F46E5] transition-colors"
              aria-label="Edit business overview"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 items-start">
            {/* Domain Preview Tile (real client domain, never fake stock photo) */}
            <a
              href={project.websiteUrl}
              target="_blank"
              rel="noreferrer"
              className="w-full sm:w-40 h-28 rounded-xl bg-gradient-to-br from-[#F1F4FD] to-[#E6ECFF] border border-[#DCE3F8] p-3 flex flex-col justify-between shrink-0 group hover:border-[#6366F1]/50 transition-colors"
            >
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200/80 flex items-center justify-center font-display text-sm font-bold text-[#4F46E5] shadow-2xs">
                  {(project.businessName || hostname || 'C').charAt(0).toUpperCase()}
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#4F46E5]" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#151B33] truncate">{hostname}</p>
                <p className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                  <Globe className="w-2.5 h-2.5" />
                  <span>Live Client Site</span>
                </p>
              </div>
            </a>

            <dl className="flex-1 min-w-0 space-y-2 text-[13px] w-full">
              <div className="grid grid-cols-[118px_12px_1fr] items-baseline">
                <dt className="text-slate-500 font-medium">Business Name</dt>
                <span className="text-slate-400">:</span>
                <dd className="text-[#151B33] font-medium truncate">
                  {project.businessName || '—'}
                </dd>
              </div>
              <div className="grid grid-cols-[118px_12px_1fr] items-baseline">
                <dt className="text-slate-500 font-medium">Industry</dt>
                <span className="text-slate-400">:</span>
                <dd className="text-[#151B33] truncate">
                  {project.businessCategory || 'Not specified'}
                </dd>
              </div>
              <div className="grid grid-cols-[118px_12px_1fr] items-baseline">
                <dt className="text-slate-500 font-medium">Website Purpose</dt>
                <span className="text-slate-400">:</span>
                <dd className="text-[#151B33] line-clamp-2">{websitePurpose}</dd>
              </div>
              <div className="grid grid-cols-[118px_12px_1fr] items-baseline">
                <dt className="text-slate-500 font-medium">Business Type</dt>
                <span className="text-slate-400">:</span>
                <dd className="text-[#151B33]">{businessType}</dd>
              </div>
            </dl>
          </div>
        </section>

        {/* Card B: Client Requirements */}
        <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 shadow-[0_2px_10px_rgba(21,27,51,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2.5">
              <ClipboardList className="w-5 h-5 text-[#3B5BDB]" />
              <h2 className="font-display text-base font-bold text-[#151B33]">
                Client Requirements
              </h2>
            </div>
            {(() => {
              const objStatus = getReqStatus(
                'primaryObjective',
                requirementItems.length > 0,
                'AI Suggested',
                'Awaiting Client Input'
              );
              return (
                <span
                  className={`px-2.5 py-0.5 text-[11px] font-semibold rounded-full border ${VERIFICATION_STYLES[objStatus].badge}`}
                >
                  {objStatus}
                </span>
              );
            })()}
          </div>

          <div className="grid sm:grid-cols-[1fr_195px] gap-4 items-stretch">
            <div className="space-y-2.5">
              {requirementItems.length > 0 ? (
                requirementItems.map((item, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 text-[13px] text-[#151B33]">
                    <span className="w-4 h-4 rounded-full bg-[#3B5BDB] text-white flex items-center justify-center shrink-0 mt-0.5">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                    <span className="leading-snug">{item}</span>
                  </div>
                ))
              ) : (
                <div className="text-xs text-slate-500 py-2 space-y-2">
                  <p>No structured requirements saved yet for this project.</p>
                  <button
                    type="button"
                    onClick={onToggleDetails}
                    className="text-[#4F46E5] font-semibold hover:underline"
                  >
                    Open workspace to draft with AI Assistant →
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-xl bg-[#EEF0FF] border border-[#DCE0FA] p-4 flex flex-col justify-center">
              <div className="flex items-center justify-between gap-1.5 text-[#3B4CE2] font-semibold text-xs mb-2">
                <span className="inline-flex items-center gap-1.5">
                  <Lightbulb className="w-4 h-4 shrink-0" />
                  <span>Client Expectation</span>
                </span>
              </div>
              <p className="text-[12.5px] text-[#283261] italic leading-relaxed line-clamp-4">
                {clientExpectation
                  ? `“${clientExpectation}”`
                  : 'Awaiting confirmed client expectation — never auto-invented.'}
              </p>
            </div>
          </div>
        </section>

        {/* Card C: Target Audience */}
        <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 shadow-[0_2px_10px_rgba(21,27,51,0.03)]">
          <div className="flex items-center gap-2.5 mb-4">
            <Users className="w-5 h-5 text-[#3B5BDB]" />
            <h2 className="font-display text-base font-bold text-[#151B33]">
              Target Audience
            </h2>
            <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-[#DCF7E9] text-[#0D7A4C]">
              {project.targetAudience ? 'Confirmed' : 'Auto-Suggested'}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <dl className="space-y-2.5 text-[13px] flex-1 min-w-0">
              <div className="grid grid-cols-[126px_10px_1fr] items-baseline">
                <dt className="flex items-center gap-2 text-slate-600 font-medium">
                  <Users className="w-3.5 h-3.5 text-[#3B5BDB] shrink-0" />
                  <span>Primary Audience</span>
                </dt>
                <span className="text-slate-400">:</span>
                <dd className="text-[#151B33] truncate">
                  {project.targetAudience || 'Not specified'}
                </dd>
              </div>
              <div className="grid grid-cols-[126px_10px_1fr] items-baseline">
                <dt className="flex items-center gap-2 text-slate-600 font-medium">
                  <Calendar className="w-3.5 h-3.5 text-[#3B5BDB] shrink-0" />
                  <span>Age Group</span>
                </dt>
                <span className="text-slate-400">:</span>
                <dd className="text-[#151B33]">{inputs.ageGroup || 'Not specified'}</dd>
              </div>
              <div className="grid grid-cols-[126px_10px_1fr] items-baseline">
                <dt className="flex items-center gap-2 text-slate-600 font-medium">
                  <MapPin className="w-3.5 h-3.5 text-[#3B5BDB] shrink-0" />
                  <span>Location</span>
                </dt>
                <span className="text-slate-400">:</span>
                <dd className="text-[#151B33] truncate">
                  {project.targetLocations || 'Not specified'}
                </dd>
              </div>
              <div className="grid grid-cols-[126px_10px_1fr] items-baseline">
                <dt className="flex items-center gap-2 text-slate-600 font-medium">
                  <Search className="w-3.5 h-3.5 text-[#3B5BDB] shrink-0" />
                  <span>Search Intent</span>
                </dt>
                <span className="text-slate-400">:</span>
                <dd className="text-[#151B33] truncate">
                  {inputs.searchIntent || 'Not specified'}
                </dd>
              </div>
            </dl>

            {/* Real readiness ring (never hardcoded 100%) */}
            <div className="flex flex-col items-center shrink-0 self-center">
              <div className="relative w-24 h-24">
                <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96">
                  <circle
                    cx="48"
                    cy="48"
                    r={ringRadius}
                    fill="none"
                    stroke="#E5E9F8"
                    strokeWidth="9"
                  />
                  <circle
                    cx="48"
                    cy="48"
                    r={ringRadius}
                    fill="none"
                    stroke="#3B5BDB"
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="transition-all duration-500"
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="font-display text-sm font-bold text-[#151B33]">
                    {segmentBadge}
                  </span>
                </div>
              </div>
              <span className="text-xs font-mono font-semibold text-[#151B33] tabular-nums mt-1">
                {checklistStatus.pct}% ready
              </span>
            </div>
          </div>
        </section>

        {/* Card D: SEO Goals */}
        <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 shadow-[0_2px_10px_rgba(21,27,51,0.03)]">
          <div className="flex items-center gap-2.5 mb-4">
            <TrendingUp className="w-5 h-5 text-[#3B5BDB]" />
            <h2 className="font-display text-base font-bold text-[#151B33]">
              SEO Goals
            </h2>
            <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-[#DCF7E9] text-[#0D7A4C]">
              {sortedObjectives.length > 0 ? 'Confirmed' : 'AI Suggested'}
            </span>
          </div>

          <div className="grid sm:grid-cols-[1fr_185px] gap-4 items-stretch">
            <dl className="space-y-3 text-[13px] min-w-0">
              <div className="grid grid-cols-[112px_10px_1fr] items-baseline">
                <dt className="flex items-center gap-1.5 text-slate-600 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#3B5BDB] shrink-0" />
                  <span>Primary Goal</span>
                </dt>
                <span className="text-slate-400">:</span>
                <dd className="text-[#151B33] font-medium leading-snug">{primaryGoal}</dd>
              </div>
              <div className="grid grid-cols-[112px_10px_1fr] items-baseline">
                <dt className="flex items-center gap-1.5 text-slate-600 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#3B5BDB] shrink-0" />
                  <span>Secondary</span>
                </dt>
                <span className="text-slate-400">:</span>
                <dd className="text-[#151B33] leading-snug">{secondaryGoals}</dd>
              </div>
              <div className="grid grid-cols-[112px_10px_1fr] items-baseline">
                <dt className="flex items-center gap-1.5 text-slate-600 font-medium">
                  <TrendingUp className="w-3.5 h-3.5 text-[#3B5BDB] shrink-0" />
                  <span>Success Metric</span>
                </dt>
                <span className="text-slate-400">:</span>
                <dd className="text-[#151B33] leading-snug">{successMetrics}</dd>
              </div>
            </dl>

            <div className="rounded-xl bg-[#E1F7EC] border border-[#BDEBD4] p-3.5 flex flex-col justify-center">
              <div className="flex items-center gap-1.5 text-[#0D5B39] font-bold text-xs mb-2">
                <Trophy className="w-4 h-4 text-amber-500 shrink-0" />
                <span>Goal Priority</span>
              </div>
              {priorityList.length > 0 ? (
                <ol className="space-y-1 text-xs font-medium text-[#153C2B] tabular-nums">
                  {priorityList.map((g, i) => (
                    <li key={i} className="truncate">
                      {i + 1}. {g}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-[11px] text-[#285E45]">
                  Add objectives to rank priorities.
                </p>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* 3b. Interactive Client Requirements & Verification Register */}
      {(() => {
        const rows: {
          key: string;
          label: string;
          value: string;
          defaultWhenPresent: RequirementVerificationStatus;
          defaultWhenEmpty: RequirementVerificationStatus;
          editableInputKey?: string;
          editHint?: string;
          sourceNote: string;
        }[] = [
          {
            key: 'primaryObjective',
            label: 'Primary SEO Objective',
            value: primaryGoal === 'Not confirmed yet' ? '' : primaryGoal,
            defaultWhenPresent: 'AI Suggested',
            defaultWhenEmpty: 'Awaiting Client Input',
            sourceNote: 'Derived from confirmed goals / objectives register',
          },
          {
            key: 'secondaryObjectives',
            label: 'Secondary Objectives',
            value: secondaryGoals === 'Not specified' ? '' : secondaryGoals,
            defaultWhenPresent: 'AI Suggested',
            defaultWhenEmpty: 'Awaiting Client Input',
            sourceNote: 'Supporting SEO goals from project brief',
          },
          {
            key: 'businessPriorities',
            label: 'Business Priorities',
            value: (inputs.businessPriorities || '').trim(),
            defaultWhenPresent: 'AI Suggested',
            defaultWhenEmpty: 'Awaiting Client Input',
            editableInputKey: 'businessPriorities',
            editHint: 'Enter key revenue, product, or market priorities...',
            sourceNote: 'Module 01 editable requirement',
          },
          {
            key: 'importantProducts',
            label: 'Important Products & Services',
            value: (project.productsServices || '').trim(),
            defaultWhenPresent: 'Worker Verified',
            defaultWhenEmpty: 'Not Available',
            sourceNote: 'Central project profile (edit via Edit Profile)',
          },
          {
            key: 'targetLocations',
            label: 'Target Locations',
            value: (project.targetLocations || '').trim(),
            defaultWhenPresent: 'Worker Verified',
            defaultWhenEmpty: 'Awaiting Client Input',
            sourceNote: 'Central project profile (edit via Edit Profile)',
          },
          {
            key: 'expectedTimeline',
            label: 'Expected Timeline',
            value: (inputs.engagementTimeline || '').trim(),
            defaultWhenPresent: 'Client Confirmed',
            defaultWhenEmpty: 'Awaiting Client Input',
            editableInputKey: 'engagementTimeline',
            editHint: 'e.g. 6-month retainer (Q1–Q2)',
            sourceNote: 'Never inferred without client agreement',
          },
          {
            key: 'clientBriefNotes',
            label: 'Available Client Brief Information',
            value: (inputs.clientBriefNotes || '').trim(),
            defaultWhenPresent: 'Client Confirmed',
            defaultWhenEmpty: 'Awaiting Client Input',
            editableInputKey: 'clientBriefNotes',
            editHint: 'Paste any onboarding brief or stakeholder notes...',
            sourceNote: 'Does not block downstream modules when empty',
          },
          {
            key: 'clientExpectation',
            label: 'Client Expectation Statement',
            value: clientExpectation,
            defaultWhenPresent: 'Client Confirmed',
            defaultWhenEmpty: 'Awaiting Client Input',
            editableInputKey: 'clientExpectation',
            editHint: "Capture the client's expectation in their own words...",
            sourceNote: 'Left blank until provided by the client',
          },
        ];

        const counts = rows.reduce(
          (acc, r) => {
            const st = getReqStatus(r.key, Boolean(r.value), r.defaultWhenPresent, r.defaultWhenEmpty);
            acc[st] = (acc[st] || 0) + 1;
            return acc;
          },
          {} as Record<RequirementVerificationStatus, number>
        );

        return (
          <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(21,27,51,0.03)]">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-100 mb-4">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#4F46E5]" />
                  <h2 className="font-display text-base font-bold text-[#151B33]">
                    Client Requirements &amp; Verification Status
                  </h2>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  AI suggestions are never marked as Client Confirmed automatically. Review, edit, and verify each requirement directly — missing client input will never block downstream modules.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium shrink-0">
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200">
                  <Sparkles className="w-3 h-3" />
                  <span>{counts['AI Suggested'] || 0} AI Suggested</span>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{(counts['Client Confirmed'] || 0) + (counts['Worker Verified'] || 0)} Verified</span>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                  <Clock className="w-3 h-3" />
                  <span>{counts['Awaiting Client Input'] || 0} Awaiting</span>
                </span>
                {(counts['Not Available'] || 0) > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 text-slate-600 border border-slate-200">
                    <MinusCircle className="w-3 h-3" />
                    <span>{counts['Not Available']} N/A</span>
                  </span>
                )}
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {rows.map((row) => {
                const status = getReqStatus(
                  row.key,
                  Boolean(row.value),
                  row.defaultWhenPresent,
                  row.defaultWhenEmpty
                );
                const isEditing = editingField === row.editableInputKey && Boolean(row.editableInputKey);
                const isSavingRow = savingReq === row.key || savingReq === row.editableInputKey;

                return (
                  <div
                    key={row.key}
                    className="py-3.5 grid md:grid-cols-[210px_1fr_205px] gap-3 items-start text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#151B33]">{row.label}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                        {row.sourceNote}
                      </p>
                    </div>

                    <div className="min-w-0">
                      {isEditing ? (
                        <div className="space-y-2">
                          <textarea
                            rows={2}
                            value={draftFieldValue}
                            onChange={(e) => setDraftFieldValue(e.target.value)}
                            placeholder={row.editHint}
                            className="w-full px-3 py-2 text-xs bg-white border border-indigo-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isSavingRow}
                              onClick={() => handleSaveReqValue(row.editableInputKey!, draftFieldValue)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#4F46E5] rounded-md hover:bg-[#4338CA] disabled:opacity-60"
                            >
                              <Save className="w-3 h-3" />
                              <span>{isSavingRow ? 'Saving...' : 'Save'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingField(null)}
                              className="px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 rounded-md hover:bg-slate-200"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <p
                            className={`whitespace-pre-line leading-relaxed ${
                              row.value ? 'text-slate-800' : 'text-slate-400 italic'
                            }`}
                          >
                            {row.value || 'No confirmed value recorded yet.'}
                          </p>
                          {row.editableInputKey && onSaveRequirementPatch ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingField(row.editableInputKey!);
                                setDraftFieldValue(row.value);
                              }}
                              className="shrink-0 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#4F46E5] hover:bg-indigo-50 rounded-md"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                          ) : row.key === 'importantProducts' || row.key === 'targetLocations' ? (
                            <button
                              type="button"
                              onClick={onOpenEditProfile}
                              className="shrink-0 text-[11px] font-medium text-[#4F46E5] hover:underline"
                            >
                              Edit Profile
                            </button>
                          ) : null}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 md:justify-end">
                      <select
                        aria-label={`Verification status for ${row.label}`}
                        value={status}
                        disabled={!onSaveRequirementPatch || isSavingRow}
                        onChange={(e) =>
                          handleUpdateReqStatus(row.key, e.target.value as RequirementVerificationStatus)
                        }
                        className={`w-full md:w-auto px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${VERIFICATION_STYLES[status].badge}`}
                      >
                        {VERIFICATION_OPTIONS.map((opt) => (
                          <option key={opt} value={opt} className="bg-white text-slate-900">
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })()}

      {/* 4. Detailed Client Understanding Report Card */}
      <section className="bg-white border border-[#E4E8F5] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(21,27,51,0.03)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-[#3B5BDB]" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#151B33]">
                Detailed Client Understanding Report
              </h2>
              <p className="text-xs text-slate-500">
                Complete summary of your client and SEO objectives
              </p>
            </div>
          </div>

          <div className="relative self-start sm:self-auto" ref={downloadRef}>
            <button
              type="button"
              onClick={() => setDownloadOpen((v) => !v)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#3B4CE2] bg-[#EEF2FF] border border-[#D4DCFA] rounded-xl hover:bg-[#E2E8FF] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Report</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {downloadOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-48 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 z-30 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setDownloadOpen(false);
                    onExportMarkdown();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-slate-700 hover:bg-slate-100"
                >
                  <FileText className="w-3.5 h-3.5 text-[#4F46E5]" />
                  <span>Markdown (.md)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDownloadOpen(false);
                    onExportCsv();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-slate-700 hover:bg-slate-100"
                >
                  <Table2 className="w-3.5 h-3.5 text-[#4F46E5]" />
                  <span>Objectives CSV (.csv)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDownloadOpen(false);
                    onExportJson();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-slate-700 hover:bg-slate-100"
                >
                  <Code2 className="w-3.5 h-3.5 text-[#4F46E5]" />
                  <span>JSON Export (.json)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDownloadOpen(false);
                    onCopySummary();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[#4F46E5] hover:bg-indigo-50 font-medium"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Summary</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Report Tabs */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1 mb-4"
          role="tablist"
          aria-label="Client understanding report tabs"
        >
          {REPORT_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-gradient-to-r from-[#4F46E5] to-[#6366F1] text-white shadow-xs'
                    : 'bg-[#F3F5FC] text-slate-600 hover:text-[#151B33] hover:bg-[#E9EDFA]'
                }`}
              >
                {tab.label}
                {tab.id === 'missing' && checklistStatus.missing.length > 0 && (
                  <span
                    className={`ml-1.5 font-mono tabular-nums ${
                      active ? 'text-indigo-100' : 'text-amber-600'
                    }`}
                  >
                    ({checklistStatus.missing.length})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        {activeTab === 'summary' && (
          <div className="grid lg:grid-cols-[1.15fr_1.15fr_0.9fr] gap-4">
            <div className="rounded-xl bg-[#F4F6FD] border border-[#E4E8F7] p-4 flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#5B5CE6] to-[#4F46E5] flex items-center justify-center text-white shrink-0">
                <Check className="w-6 h-6 stroke-[2.5]" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-[#151B33]">
                  {isComplete ? 'Client Understanding Complete!' : 'Discovery In Progress'}
                </p>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  {isComplete
                    ? "You're all set. This project is ready for the next SEO steps."
                    : `${checklistStatus.done} of ${checklistStatus.total} profile items ready · ${completedTasksCount}/${moduleDef.tasks.length} tasks done.`}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-white border border-slate-200/80 p-4">
              <div className="flex items-center gap-1.5 font-display text-xs font-bold text-[#151B33] mb-2.5">
                <Lightbulb className="w-4 h-4 text-amber-500" />
                <span>Key Insights</span>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-700">
                {keyInsights.map((line, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    <span className="leading-snug">{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl bg-[#EEF0FF] border border-[#DCE0FA] p-4 flex flex-col justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-full bg-[#4F46E5] text-white flex items-center justify-center shrink-0 mt-0.5">
                  <ArrowRight className="w-4 h-4" />
                </div>
                <div>
                  <p className="font-display text-xs font-bold text-[#151B33]">Next Step</p>
                  <p className="text-xs text-[#283261] mt-0.5 leading-snug">
                    Proceed to Business &amp; Website Research
                  </p>
                </div>
              </div>
              {nextModuleSlug && (
                <Link
                  to={`/projects/${project.id}/modules/${nextModuleSlug}`}
                  className="inline-flex items-center justify-center gap-1.5 w-full px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#4F46E5] to-[#6366F1] rounded-xl hover:from-[#4338CA] hover:to-[#4F46E5] transition-all"
                >
                  <span>Go to Next Module</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>
          </div>
        )}

        {activeTab === 'business' && (
          <dl className="grid sm:grid-cols-2 gap-x-8 gap-y-4 text-xs p-4 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5]">
            <div>
              <dt className="font-semibold text-slate-500 mb-1">Business Name</dt>
              <dd className="text-slate-900">{project.businessName || '—'}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500 mb-1">Website URL</dt>
              <dd className="font-mono text-[#4F46E5]">
                <a href={project.websiteUrl} target="_blank" rel="noreferrer" className="hover:underline">
                  {project.websiteUrl}
                </a>
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500 mb-1">Category</dt>
              <dd className="text-slate-900">{project.businessCategory || '—'}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500 mb-1">Business Type</dt>
              <dd className="text-slate-900">{businessType}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="font-semibold text-slate-500 mb-1">Description</dt>
              <dd className="text-slate-700 leading-relaxed">{project.description || '—'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="font-semibold text-slate-500 mb-1">Products &amp; Services</dt>
              <dd className="text-slate-700 leading-relaxed">{project.productsServices || '—'}</dd>
            </div>
            {project.websiteInfo && (
              <div className="sm:col-span-2">
                <dt className="font-semibold text-slate-500 mb-1">Website Information</dt>
                <dd className="text-slate-700 whitespace-pre-line leading-relaxed">
                  {project.websiteInfo}
                </dd>
              </div>
            )}
          </dl>
        )}

        {activeTab === 'audience' && (
          <dl className="grid sm:grid-cols-2 gap-x-8 gap-y-4 text-xs p-4 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5]">
            <div>
              <dt className="font-semibold text-slate-500 mb-1">Primary Audience</dt>
              <dd className="text-slate-900">{project.targetAudience || '—'}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500 mb-1">Audience Segment</dt>
              <dd className="text-slate-900">{segmentBadge}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500 mb-1">Age Group / Demographic</dt>
              <dd className="text-slate-900">{inputs.ageGroup || 'Not specified'}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500 mb-1">Target Locations</dt>
              <dd className="text-slate-900">{project.targetLocations || '—'}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500 mb-1">Primary Search Intent</dt>
              <dd className="text-slate-900">{inputs.searchIntent || 'Not specified'}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500 mb-1">Brand Voice Notes</dt>
              <dd className="text-slate-700">{inputs.brandVoiceNotes || 'Not specified'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="font-semibold text-slate-500 mb-1">Constraints &amp; Compliance Notes</dt>
              <dd className="text-slate-700">{inputs.constraints || 'None documented'}</dd>
            </div>
          </dl>
        )}

        {activeTab === 'goals' && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5]">
              <p className="font-semibold text-slate-500 mb-1">Confirmed Project SEO Goals</p>
              <p className="text-slate-800 whitespace-pre-line leading-relaxed">
                {project.seoGoals || 'No confirmed SEO goals yet.'}
              </p>
            </div>
            {entries.length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-3.5 py-2.5">Objective</th>
                      <th className="px-3.5 py-2.5">Success Metric</th>
                      <th className="px-3.5 py-2.5">Source</th>
                      <th className="px-3.5 py-2.5">Priority</th>
                      <th className="px-3.5 py-2.5">Alignment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {entries.map((row) => (
                      <tr key={row.id}>
                        <td className="px-3.5 py-2.5 text-slate-900 font-medium">{row.objective || '—'}</td>
                        <td className="px-3.5 py-2.5 text-slate-700">{row.kpi || '—'}</td>
                        <td className="px-3.5 py-2.5 text-slate-600">{row.source || '—'}</td>
                        <td className="px-3.5 py-2.5 text-slate-700">{row.priority || '—'}</td>
                        <td className="px-3.5 py-2.5 text-slate-700">{row.status || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-slate-500 px-1">
                No structured objective rows saved yet. Click View Details above to add objectives.
              </p>
            )}
          </div>
        )}

        {activeTab === 'insights' && (
          <div className="grid md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] space-y-2">
              <p className="font-semibold text-slate-700">Results Summary</p>
              <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                {moduleData.resultsSummary || 'No finalized discovery summary saved yet.'}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] space-y-2">
              <p className="font-semibold text-slate-700">Discovery Working Notes</p>
              <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                {moduleData.workingNotes || 'No meeting notes or stakeholder takeaways added yet.'}
              </p>
            </div>
          </div>
        )}

        {activeTab === 'missing' && (
          <div className="p-4 rounded-xl bg-[#F8F9FE] border border-[#E4E8F5] space-y-3 text-xs">
            {checklistStatus.missing.length === 0 ? (
              <div className="flex items-center gap-2 text-emerald-700 font-medium">
                <CheckCircle2 className="w-4 h-4" />
                <span>All core client profile and Module 01 discovery fields are populated.</span>
              </div>
            ) : (
              <>
                <p className="text-slate-600">
                  The following fields still need confirmation from your client or discovery notes:
                </p>
                <div className="grid sm:grid-cols-2 gap-2">
                  {checklistStatus.missing.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2"
                    >
                      <span className="font-medium text-slate-800">{item.label}</span>
                      <span className="text-[11px] text-slate-400">{item.area}</span>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onOpenEditProfile}
                    className="px-3 py-1.5 text-xs font-semibold text-[#4F46E5] bg-[#EEF2FF] rounded-lg hover:bg-[#E2E8FF]"
                  >
                    Edit Central Profile
                  </button>
                  <button
                    type="button"
                    onClick={onToggleDetails}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    Open Module Workspace
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
