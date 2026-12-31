import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Pencil,
  Download,
  RefreshCw,
  Loader2,
  AlertCircle,
  Check,
  X,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { SEO_MODULES } from '../config/modules';
import { auth } from '../lib/firebase';
import { exportProjectReportMarkdown } from '../lib/exportUtils';
import { WorkflowExecutionPanel } from '../components/WorkflowExecutionPanel';
import {
  ModulePhase,
  ModuleStatus,
  ProjectFormData,
  WebsiteAnalysisResponse,
} from '../types/seo';

const PHASES: ModulePhase[] = [
  'Foundation',
  'Research',
  'Planning',
  'Execution',
  'Measurement',
];

type RefreshFieldKey =
  | 'businessName'
  | 'businessCategory'
  | 'description'
  | 'websiteInfo'
  | 'productsServices'
  | 'targetLocations';

const REFRESH_FIELD_META: {
  key: RefreshFieldKey;
  label: string;
  extractKey: keyof NonNullable<WebsiteAnalysisResponse['extracted']>;
}[] = [
  { key: 'businessName', label: 'Business Name', extractKey: 'businessName' },
  { key: 'businessCategory', label: 'Business Category', extractKey: 'businessCategory' },
  { key: 'description', label: 'Business Description', extractKey: 'businessDescription' },
  { key: 'websiteInfo', label: 'Website Information', extractKey: 'websiteInfo' },
  { key: 'productsServices', label: 'Products & Services', extractKey: 'productsServices' },
  { key: 'targetLocations', label: 'Target Locations', extractKey: 'availableLocations' },
];

export function ProjectDetailPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const {
    projects,
    loadingData,
    setActiveProjectId,
    openEditProjectModal,
    updateProject,
    updateModuleStatusQuick,
    requestDeleteProject,
    showToast,
  } = useWorkspace();

  const project = projects.find((p) => p.id === projectId);

  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [refreshResult, setRefreshResult] = useState<WebsiteAnalysisResponse | null>(null);
  const [selectedFields, setSelectedFields] = useState<Record<RefreshFieldKey, boolean>>({
    businessName: false,
    businessCategory: false,
    description: false,
    websiteInfo: false,
    productsServices: false,
    targetLocations: false,
  });
  const [applyingRefresh, setApplyingRefresh] = useState(false);

  useEffect(() => {
    if (projectId && project) {
      setActiveProjectId(projectId);
    }
  }, [projectId, project, setActiveProjectId]);

  useEffect(() => {
    setRefreshError(null);
    setRefreshResult(null);
  }, [projectId]);

  if (loadingData) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-64 bg-slate-200/70 rounded-lg" />
        <div className="h-44 bg-white border border-slate-200 rounded-xl" />
        <div className="h-96 bg-white border border-slate-200 rounded-xl" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10">
        <h1 className="font-display text-lg font-semibold text-slate-900 mb-2">
          Project not found
        </h1>
        <p className="text-sm text-slate-600 mb-5">
          This client project may have been removed or belongs to another workspace.
        </p>
        <Link
          to="/projects"
          className="inline-flex items-center gap-2 text-sm font-medium text-[#0F5C5C] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Projects
        </Link>
      </div>
    );
  }

  const handleExportOverview = () => {
    const lines = SEO_MODULES.map((m) => {
      const status = project.moduleStatuses?.[m.id] || 'Not Started';
      return `- **Module ${m.id}: ${m.title}** (${m.phase}) — ${status}`;
    });
    exportProjectReportMarkdown(project, lines);
    showToast('Exported project overview Markdown', 'success');
  };

  const handleRefreshFromWebsite = async () => {
    setRefreshing(true);
    setRefreshError(null);
    setRefreshResult(null);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const resp = await fetch('/api/analyze-website', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          projectName: project.name,
          websiteUrl: project.websiteUrl,
        }),
      });
      const data = (await resp.json()) as WebsiteAnalysisResponse;
      if (!resp.ok || data.analysisStatus === 'failed' || !data.extracted) {
        setRefreshError(
          data.error || data.warning || 'Could not retrieve updated information from this website.'
        );
        return;
      }

      // Default selection only checks fields that are currently empty in the profile
      // so confirmed values are never silently overwritten.
      const defaults: Record<RefreshFieldKey, boolean> = {
        businessName: false,
        businessCategory: false,
        description: false,
        websiteInfo: false,
        productsServices: false,
        targetLocations: false,
      };
      REFRESH_FIELD_META.forEach(({ key, extractKey }) => {
        const currentVal = (key === 'websiteInfo' ? project.websiteInfo : project[key]) || '';
        const newVal = (data.extracted?.[extractKey] || '').trim();
        if (!currentVal.trim() && newVal) {
          defaults[key] = true;
        }
      });
      setSelectedFields(defaults);
      setRefreshResult(data);
    } catch {
      setRefreshError('Could not connect to website refresh service. Please try again.');
    } finally {
      setRefreshing(false);
    }
  };

  const diffRows = refreshResult?.extracted
    ? REFRESH_FIELD_META.map(({ key, label, extractKey }) => {
        const currentVal = ((key === 'websiteInfo' ? project.websiteInfo : project[key]) || '').trim();
        const extractedVal = (refreshResult.extracted?.[extractKey] || '').trim();
        return {
          key,
          label,
          currentVal,
          extractedVal,
          changed: Boolean(extractedVal) && extractedVal !== currentVal,
        };
      }).filter((r) => r.changed)
    : [];

  const selectedCount = diffRows.filter((r) => selectedFields[r.key]).length;

  const handleApplySelectedRefresh = async () => {
    if (!refreshResult?.extracted || selectedCount === 0) return;
    setApplyingRefresh(true);
    try {
      const merged: ProjectFormData = {
        name: project.name,
        websiteUrl: project.websiteUrl,
        businessName: project.businessName,
        description: project.description,
        websiteInfo: project.websiteInfo || '',
        productsServices: project.productsServices,
        targetAudience: project.targetAudience,
        targetLocations: project.targetLocations,
        businessCategory: project.businessCategory,
        seoGoals: project.seoGoals,
        status: project.status,
      };
      REFRESH_FIELD_META.forEach(({ key, extractKey }) => {
        if (selectedFields[key]) {
          const val = (refreshResult.extracted?.[extractKey] || '').trim();
          if (val) merged[key] = val;
        }
      });
      await updateProject(project.id, merged);
      setRefreshResult(null);
      showToast(
        `Updated ${selectedCount} central profile ${selectedCount === 1 ? 'field' : 'fields'}`,
        'success'
      );
    } finally {
      setApplyingRefresh(false);
    }
  };

  const completionPct = Math.round(((project.completedModulesCount || 0) / 12) * 100);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="min-w-0">
          <Link
            to="/projects"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Projects
          </Link>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            {project.name}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1.5">
            <a
              href={project.websiteUrl}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-[#0F5C5C] hover:underline inline-flex items-center gap-1"
            >
              <span>{project.websiteUrl}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <span aria-hidden="true">·</span>
            <span>{project.businessCategory || 'General'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-slate-700">{project.status}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleRefreshFromWebsite}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {refreshing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{refreshing ? 'Scanning...' : 'Refresh from Website'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportOverview}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Overview
          </button>
          <button
            type="button"
            onClick={() => openEditProjectModal(project)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F5C5C] rounded-lg hover:bg-[#0B4848] transition-colors whitespace-nowrap"
          >
            <Pencil className="w-3.5 h-3.5" />
            Edit Central Profile
          </button>
          <button
            type="button"
            onClick={() => requestDeleteProject(project)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap"
            title="Delete project permanently"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete Project
          </button>
        </div>
      </div>

      {/* Refresh Error Banner */}
      {refreshError && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{refreshError}</span>
          </div>
          <button
            type="button"
            onClick={() => setRefreshError(null)}
            className="text-red-700 hover:text-red-900"
            aria-label="Dismiss refresh error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Non-destructive Website Refresh Review Card */}
      {refreshResult && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Review Website Updates
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Compare newly extracted details with your confirmed central profile. Only checked fields will be updated—existing audience and SEO goals are never overwritten here.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRefreshResult(null)}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800"
            >
              <X className="w-3.5 h-3.5" />
              Close
            </button>
          </div>

          {diffRows.length === 0 ? (
            <p className="text-xs text-slate-600 py-3 border-t border-slate-100">
              No new or changed business details were found on the accessible pages. Your confirmed central profile is up to date.
            </p>
          ) : (
            <>
              <div className="divide-y divide-slate-100 border-t border-slate-200">
                {diffRows.map((row) => (
                  <label
                    key={row.key}
                    className="py-3.5 flex items-start gap-3 cursor-pointer hover:bg-slate-50/60 -mx-2 px-2 rounded-lg"
                  >
                    <input
                      type="checkbox"
                      checked={selectedFields[row.key]}
                      onChange={(e) =>
                        setSelectedFields((prev) => ({
                          ...prev,
                          [row.key]: e.target.checked,
                        }))
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0F5C5C] focus:ring-[#0F5C5C]"
                    />
                    <div className="min-w-0 flex-1 grid md:grid-cols-2 gap-3 text-xs">
                      <div>
                        <p className="font-medium text-slate-900 mb-1">
                          {row.label} <span className="text-slate-400 font-normal">· Current</span>
                        </p>
                        <p className="text-slate-500 whitespace-pre-line">
                          {row.currentVal || 'Empty'}
                        </p>
                      </div>
                      <div>
                        <p className="font-medium text-[#0F5C5C] mb-1">
                          Extracted from Website
                        </p>
                        <p className="text-slate-800 whitespace-pre-line">{row.extractedVal}</p>
                      </div>
                    </div>
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                <p className="text-[11px] text-slate-500">
                  {refreshResult.pagesAnalyzed?.length
                    ? `Checked ${refreshResult.pagesAnalyzed.length} live ${refreshResult.pagesAnalyzed.length === 1 ? 'page' : 'pages'}.`
                    : 'Only verified page content is shown.'}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRefreshResult(null)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleApplySelectedRefresh}
                    disabled={selectedCount === 0 || applyingRefresh}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5C5C] rounded-lg hover:bg-[#0B4848] disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {applyingRefresh
                        ? 'Applying...'
                        : `Apply ${selectedCount} Selected ${selectedCount === 1 ? 'Update' : 'Updates'}`}
                    </span>
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {/* Automatic SEO Workflow Execution Engine */}
      <WorkflowExecutionPanel project={project} />

      {/* Shared Project Information Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100 mb-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Shared Project Information
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Automatically reused across all 12 SEO modules so details are only entered once.
            </p>
          </div>
          <div className="flex items-center gap-3 min-w-[160px]">
            <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0F5C5C] rounded-full"
                style={{ width: `${completionPct}%` }}
              />
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap">
              {project.completedModulesCount || 0}/12 done
            </span>
          </div>
        </div>

        <dl className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-5 text-sm">
          <div>
            <dt className="text-xs font-medium text-slate-500 mb-1">Business Name</dt>
            <dd className="text-slate-900">{project.businessName}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 mb-1">Target Locations</dt>
            <dd className="text-slate-900">{project.targetLocations || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 mb-1">Business Category</dt>
            <dd className="text-slate-900">{project.businessCategory || '—'}</dd>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <dt className="text-xs font-medium text-slate-500 mb-1">Business Description</dt>
            <dd className="text-slate-700 leading-relaxed max-w-4xl">
              {project.description || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 mb-1">Products or Services</dt>
            <dd className="text-slate-700 leading-relaxed">{project.productsServices || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 mb-1">Target Audience</dt>
            <dd className="text-slate-700 leading-relaxed">{project.targetAudience || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 mb-1">SEO Goals</dt>
            <dd className="text-slate-700 leading-relaxed">{project.seoGoals || '—'}</dd>
          </div>
          {project.websiteInfo && (
            <div className="sm:col-span-2 lg:col-span-3 pt-2 border-t border-slate-100">
              <dt className="text-xs font-medium text-slate-500 mb-1">Website Information</dt>
              <dd className="text-slate-700 leading-relaxed whitespace-pre-line max-w-4xl">
                {project.websiteInfo}
              </dd>
            </div>
          )}
        </dl>
      </section>

      {/* 12 Separate SEO Modules grouped by workflow phase */}
      <section className="space-y-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            12 Independent SEO Modules
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Each module opens its own separate page, task workspace, results section, and saved history.
          </p>
        </div>

        <div className="space-y-6">
          {PHASES.map((phase) => {
            const mods = SEO_MODULES.filter((m) => m.phase === phase);
            return (
              <div key={phase} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-6 py-3 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-700">{phase} Phase</h3>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    {mods.filter((m) => project.moduleStatuses?.[m.id] === 'Completed').length} / {mods.length} completed
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {mods.map((mod) => {
                    const status: ModuleStatus = project.moduleStatuses?.[mod.id] || 'Not Started';
                    return (
                      <div
                        key={mod.id}
                        className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/50 transition-colors"
                      >
                        <div className="flex items-start gap-4 min-w-0">
                          <span className="font-mono text-xs font-medium text-slate-400 tabular-nums pt-0.5 shrink-0">
                            {mod.id}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                              <Link
                                to={`/projects/${project.id}/modules/${mod.slug}`}
                                className="font-display text-sm font-semibold text-slate-900 hover:text-[#0F5C5C] transition-colors"
                              >
                                {mod.title}
                              </Link>
                              {mod.upstreamModules.length > 0 && (
                                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                                  Uses {mod.upstreamModules.map((id) => `M${id}`).join(', ')}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5 max-w-2xl leading-relaxed">
                              {mod.overview}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 pl-8 md:pl-0 shrink-0">
                          <select
                            aria-label={`Status for Module ${mod.id}: ${mod.title}`}
                            value={status}
                            onChange={(e) =>
                              updateModuleStatusQuick(
                                project.id,
                                mod.id,
                                e.target.value as ModuleStatus
                              )
                            }
                            className={`px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-md bg-white ${
                              status === 'Completed'
                                ? 'text-emerald-700'
                                : status === 'In Progress'
                                ? 'text-amber-700'
                                : 'text-slate-600'
                            }`}
                          >
                            <option value="Not Started">Not Started</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Completed">Completed</option>
                          </select>

                          <Link
                            to={`/projects/${project.id}/modules/${mod.slug}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F5C5C] bg-[#EFF6F6] rounded-md hover:bg-[#E0F0F0] transition-colors whitespace-nowrap"
                          >
                            <span>Open Module</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
