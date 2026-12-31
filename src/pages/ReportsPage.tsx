import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Copy,
  Download,
  Printer,
  Plus,
  FileText,
  Code2,
  Info,
  CheckSquare,
  Square,
} from 'lucide-react';
import {
  collection,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import { useWorkspace } from '../context/WorkspaceContext';
import { SEO_MODULES } from '../config/modules';
import {
  db,
  formatFirestoreDate,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  buildFullClientReportMarkdown,
  exportFullClientReportJson,
  exportFullClientReportMarkdown,
} from '../lib/exportUtils';
import { ModuleId, ModuleWorkspaceData } from '../types/seo';

export function ReportsPage() {
  const {
    user,
    projects,
    activeProject,
    setActiveProjectId,
    loadingData,
    openCreateProjectModal,
    showToast,
  } = useWorkspace();

  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    activeProject?.id || ''
  );
  const [moduleDocs, setModuleDocs] = useState<Partial<Record<ModuleId, ModuleWorkspaceData>>>({});
  const [loadingReport, setLoadingReport] = useState(false);
  const [showPendingTasks, setShowPendingTasks] = useState(false);

  useEffect(() => {
    if (!selectedProjectId && activeProject?.id) {
      setSelectedProjectId(activeProject.id);
    } else if (
      selectedProjectId &&
      projects.length > 0 &&
      !projects.some((p) => p.id === selectedProjectId)
    ) {
      setSelectedProjectId(projects[0].id);
    }
  }, [activeProject?.id, projects, selectedProjectId]);

  const project = projects.find((p) => p.id === selectedProjectId) || null;

  // Fetch all saved module documents for the selected project (1 single scoped list query)
  useEffect(() => {
    if (!user || !project) {
      setModuleDocs({});
      return;
    }
    let active = true;
    setLoadingReport(true);

    const loadModules = async () => {
      try {
        const q = query(
          collection(db, 'projects', project.id, 'modules'),
          where('ownerId', '==', user.uid),
          limit(20)
        );
        const snap = await getDocs(q);
        if (!active) return;
        const map: Partial<Record<ModuleId, ModuleWorkspaceData>> = {};
        snap.docs.forEach((docSnap) => {
          const data = docSnap.data() as ModuleWorkspaceData;
          map[data.moduleId] = data;
        });
        setModuleDocs(map);
      } catch (error) {
        if (!active) return;
        handleFirestoreError(error, OperationType.LIST, `projects/${project.id}/modules`);
      } finally {
        if (active) setLoadingReport(false);
      }
    };

    loadModules();
    return () => {
      active = false;
    };
  }, [user, project?.id]);

  // Compute real aggregated stats strictly from saved project + module data
  const reportStats = useMemo(() => {
    const completedModules = project
      ? SEO_MODULES.filter((m) => project.moduleStatuses?.[m.id] === 'Completed').length
      : 0;
    const inProgressModules = project
      ? SEO_MODULES.filter((m) => project.moduleStatuses?.[m.id] === 'In Progress').length
      : 0;
    const notStartedModules = 12 - completedModules - inProgressModules;

    let completedTasks = 0;
    let totalTasksInSaved = 0;
    const pendingTaskItems: Array<{ moduleId: ModuleId; moduleSlug: string; moduleTitle: string; label: string }> = [];
    const completedTaskItems: Array<{ moduleId: ModuleId; moduleTitle: string; label: string }> = [];

    SEO_MODULES.forEach((mod) => {
      const d = moduleDocs[mod.id];
      if (!d) return;
      mod.tasks.forEach((t) => {
        totalTasksInSaved += 1;
        if (d.taskStates?.[t.id]) {
          completedTasks += 1;
          completedTaskItems.push({ moduleId: mod.id, moduleTitle: mod.shortTitle, label: t.label });
        } else {
          pendingTaskItems.push({
            moduleId: mod.id,
            moduleSlug: mod.slug,
            moduleTitle: mod.shortTitle,
            label: t.label,
          });
        }
      });
    });

    const totalPossibleTasks = SEO_MODULES.reduce((acc, m) => acc + m.tasks.length, 0);
    const pendingTasksTotal = totalPossibleTasks - completedTasks;

    return {
      completedModules,
      inProgressModules,
      notStartedModules,
      progressPct: Math.round((completedModules / 12) * 100),
      completedTasks,
      totalTasksInSaved,
      pendingTasksTotal,
      pendingTaskItems,
      completedTaskItems,
    };
  }, [project, moduleDocs]);

  const handleProjectChange = (id: string) => {
    setSelectedProjectId(id);
    setActiveProjectId(id);
  };

  if (loadingData) {
    return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  if (projects.length === 0 || !project) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            Reports
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Structured client reporting workspace combining module outputs and verified performance records.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <h2 className="font-display text-base font-semibold text-slate-900 mb-1">
            No client projects available
          </h2>
          <p className="text-sm text-slate-500 mb-5">
            Create a client project to generate structured reports across all 12 SEO modules.
          </p>
          <button
            type="button"
            onClick={openCreateProjectModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F5C5C] rounded-lg hover:bg-[#0B4848]"
          >
            <Plus className="w-4 h-4" />
            Create First Project
          </button>
        </div>
      </div>
    );
  }

  const m03 = moduleDocs['03'];
  const m04 = moduleDocs['04'];
  const m05 = moduleDocs['05'];
  const m06 = moduleDocs['06'];
  const m07 = moduleDocs['07'];
  const m08 = moduleDocs['08'];
  const m09 = moduleDocs['09'];
  const m12 = moduleDocs['12'];

  const fullPayload = {
    project,
    moduleDocs,
    totalTasksCompleted: reportStats.completedTasks,
    totalTasksPending: reportStats.pendingTasksTotal,
    moduleDefinitions: SEO_MODULES,
  };

  // Keyword intent breakdown (real count from Module 04 rows)
  const intentCounts: Record<string, number> = {};
  (m04?.entries || []).forEach((row) => {
    const intent = row.intent || 'Unclassified';
    intentCounts[intent] = (intentCounts[intent] || 0) + 1;
  });

  // Content stage breakdown (real count from Module 07 & 08)
  const calendarStages: Record<string, number> = {};
  (m07?.entries || []).forEach((row) => {
    const st = row.stage || 'Planned';
    calendarStages[st] = (calendarStages[st] || 0) + 1;
  });

  // Review action breakdown (real count from Module 03)
  const reviewActions: Record<string, number> = {};
  (m03?.entries || []).forEach((row) => {
    const act = row.action || 'Unassigned';
    reviewActions[act] = (reviewActions[act] || 0) + 1;
  });

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(buildFullClientReportMarkdown(fullPayload));
      showToast('Copied full client report to clipboard', 'success');
    } catch {
      showToast('Clipboard access unavailable in this browser', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Project Selector + Downloads */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            Reports
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Structured client report aggregating real saved work across all 12 SEO modules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 print:hidden">
          <select
            aria-label="Select client project for report"
            value={project.id}
            onChange={(e) => handleProjectChange(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-900 max-w-[220px]"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              exportFullClientReportMarkdown(fullPayload);
              showToast('Downloaded client report (.md)', 'success');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#0F5C5C] rounded-lg hover:bg-[#0B4848] whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            Download Report (.md)
          </button>

          <button
            type="button"
            onClick={() => {
              exportFullClientReportJson(fullPayload);
              showToast('Downloaded structured report (.json)', 'success');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Code2 className="w-3.5 h-3.5" />
            JSON
          </button>

          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / PDF
          </button>
        </div>
      </div>

      {/* Honest data transparency note */}
      <div className="px-4 py-3 bg-white border border-slate-200 rounded-xl flex items-start gap-2.5 text-xs text-slate-600">
        <Info className="w-4 h-4 text-[#0F5C5C] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="font-medium text-slate-800">Verified data policy:</strong> Google Search Console and GA4 are not connected yet. This report displays only real work saved across the 12 modules and manually verified metrics entered in Module 12—unavailable performance metrics are clearly labeled rather than estimated.
        </p>
      </div>

      {loadingReport ? (
        <div className="space-y-4 animate-pulse">
          <div className="h-28 bg-white border border-slate-200 rounded-xl" />
          <div className="h-64 bg-white border border-slate-200 rounded-xl" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. Overall Project Progress */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100 mb-5">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  {project.name}
                </h2>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  {project.businessName} · {project.websiteUrl.replace(/^https?:\/\//, '')}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-600">
                Overall progress: {reportStats.progressPct}%
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 mb-5">
              <div>
                <p className="text-xs text-slate-500">Modules Completed</p>
                <p className="font-display text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                  {reportStats.completedModules}
                  <span className="text-sm font-normal text-slate-400"> / 12</span>
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">In Progress</p>
                <p className="font-display text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                  {reportStats.inProgressModules}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Not Started</p>
                <p className="font-display text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                  {reportStats.notStartedModules}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Completed Tasks</p>
                <p className="font-display text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                  {reportStats.completedTasks}
                  <span className="text-sm font-normal text-slate-400">
                    {' '}
                    / {reportStats.totalTasksInSaved || 0} saved
                  </span>
                </p>
              </div>
            </div>

            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0F5C5C] rounded-full"
                style={{ width: `${reportStats.progressPct}%` }}
              />
            </div>

            {project.seoGoals && (
              <div className="mt-4 pt-4 border-t border-slate-100 text-xs">
                <span className="font-medium text-slate-700">Confirmed SEO Goals: </span>
                <span className="text-slate-600">{project.seoGoals}</span>
              </div>
            )}
          </section>

          {/* 2. Verified Performance Metrics (Module 12) */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Verified Performance Metrics
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Source: Module 12 manual log · Connected analytics: Not connected
                </p>
              </div>
              <Link
                to={`/projects/${project.id}/modules/performance-reporting`}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5C5C] hover:underline whitespace-nowrap print:hidden"
              >
                Log metrics in Module 12
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            {m12?.entries?.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] font-medium text-slate-500">
                      <th className="px-6 py-2.5">Metric</th>
                      <th className="px-4 py-2.5">Period</th>
                      <th className="px-4 py-2.5">Source</th>
                      <th className="px-4 py-2.5 text-right">Baseline</th>
                      <th className="px-6 py-2.5 text-right">Current</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {m12.entries.map((row) => (
                      <tr key={row.id}>
                        <td className="px-6 py-3 font-medium text-slate-900">{row.metric || '—'}</td>
                        <td className="px-4 py-3 text-slate-600">{row.period || '—'}</td>
                        <td className="px-4 py-3 text-slate-600">{row.source || 'Manual'}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                          {row.baseline || '—'}
                        </td>
                        <td className="px-6 py-3 text-right font-mono tabular-nums font-medium text-slate-900">
                          {row.current || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="px-6 py-7 text-sm text-slate-500">
                <p className="font-medium text-slate-700 mb-1">
                  Performance metrics unavailable
                </p>
                <p className="text-xs leading-relaxed">
                  No verified metrics have been logged in Module 12 yet, and Google Search Console / GA4 are not connected. Once real analytics exports are available, log them in Module 12 to display them here.
                </p>
              </div>
            )}
          </section>

          {/* 3. Research & Strategy Summaries Grid */}
          <div className="grid lg:grid-cols-2 gap-6">
            {/* Keyword Research Summary (Module 04) */}
            <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 mb-4">
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Keyword Research Summary
                  </h2>
                  <Link
                    to={`/projects/${project.id}/modules/keyword-research`}
                    className="text-xs font-medium text-[#0F5C5C] hover:underline print:hidden"
                  >
                    Module 04
                  </Link>
                </div>

                {m04 && (m04.entries.length > 0 || m04.resultsSummary) ? (
                  <div className="space-y-3 text-xs">
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
                      <span>
                        <strong className="text-slate-900 font-mono tabular-nums">{m04.entries.length}</strong>{' '}
                        logged queries
                      </span>
                      {m04.inputs.dataSource && <span>Source: {m04.inputs.dataSource}</span>}
                    </div>
                    {Object.keys(intentCounts).length > 0 && (
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-slate-600">
                        {Object.entries(intentCounts).map(([intent, count]) => (
                          <span key={intent} className="tabular-nums">
                            {intent}: <strong className="text-slate-800">{count}</strong>
                          </span>
                        ))}
                      </div>
                    )}
                    {m04.resultsSummary && (
                      <p className="text-slate-600 leading-relaxed pt-1">{m04.resultsSummary}</p>
                    )}
                    {m04.entries.length > 0 && (
                      <ul className="pt-2 border-t border-slate-100 space-y-1.5">
                        {m04.entries.slice(0, 5).map((kw) => (
                          <li key={kw.id} className="flex items-center justify-between gap-3">
                            <span className="text-slate-800 truncate">{kw.keyword || '—'}</span>
                            <span className="text-slate-500 font-mono tabular-nums shrink-0">
                              {kw.intent || '—'} · Vol: {kw.volume || '—'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Unavailable — no keyword research entries saved in Module 04 yet.
                  </p>
                )}
              </div>
            </section>

            {/* Competitor Research Summary (Module 05) */}
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 mb-4">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Competitor Research Summary
                </h2>
                <Link
                  to={`/projects/${project.id}/modules/competitor-research`}
                  className="text-xs font-medium text-[#0F5C5C] hover:underline print:hidden"
                >
                  Module 05
                </Link>
              </div>

              {m05 && (m05.entries.length > 0 || m05.resultsSummary) ? (
                <div className="space-y-3 text-xs">
                  <p className="text-slate-600">
                    <strong className="text-slate-900 font-mono tabular-nums">{m05.entries.length}</strong>{' '}
                    competitors documented
                  </p>
                  {m05.resultsSummary && (
                    <p className="text-slate-600 leading-relaxed">{m05.resultsSummary}</p>
                  )}
                  {m05.entries.length > 0 && (
                    <ul className="pt-2 border-t border-slate-100 space-y-2">
                      {m05.entries.slice(0, 4).map((comp) => (
                        <li key={comp.id}>
                          <p className="font-medium text-slate-800">
                            {comp.name || 'Unnamed'}{' '}
                            <span className="font-normal text-slate-500">· {comp.type || 'Direct'}</span>
                          </p>
                          {(comp.strengths || comp.gaps) && (
                            <p className="text-slate-600 mt-0.5">
                              {comp.gaps ? `Gap: ${comp.gaps}` : `Strength: ${comp.strengths}`}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Unavailable — no competitor research entries saved in Module 05 yet.
                </p>
              )}
            </section>

            {/* Content Strategy & Activity (Modules 07 & 08) */}
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 mb-4">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Content Strategy & Activity
                </h2>
                <div className="flex items-center gap-2 text-xs font-medium text-[#0F5C5C] print:hidden">
                  <Link to={`/projects/${project.id}/modules/content-strategy`} className="hover:underline">
                    M07
                  </Link>
                  <span className="text-slate-300">·</span>
                  <Link to={`/projects/${project.id}/modules/content-creation`} className="hover:underline">
                    M08
                  </Link>
                </div>
              </div>

              {(m07?.entries?.length || m08?.entries?.length || m07?.resultsSummary || m08?.resultsSummary) ? (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-slate-500">Planned Topics (M07)</p>
                      <p className="font-display text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
                        {m07?.entries?.length || 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Briefs & Drafts (M08)</p>
                      <p className="font-display text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
                        {m08?.entries?.length || 0}
                      </p>
                    </div>
                  </div>
                  {Object.keys(calendarStages).length > 0 && (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-slate-600 pt-1">
                      {Object.entries(calendarStages).map(([stage, count]) => (
                        <span key={stage} className="tabular-nums">
                          {stage}: <strong className="text-slate-800">{count}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                  {m07?.resultsSummary && (
                    <p className="text-slate-600 leading-relaxed pt-1 border-t border-slate-100">
                      <strong className="text-slate-700">Strategy:</strong> {m07.resultsSummary}
                    </p>
                  )}
                  {m08?.resultsSummary && (
                    <p className="text-slate-600 leading-relaxed">
                      <strong className="text-slate-700">Creation:</strong> {m08.resultsSummary}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Unavailable — no content plans or drafts saved in Modules 07–08 yet.
                </p>
              )}
            </section>

            {/* SEO Review Findings (Modules 03 & 09) */}
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 mb-4">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  SEO Review Findings
                </h2>
                <div className="flex items-center gap-2 text-xs font-medium text-[#0F5C5C] print:hidden">
                  <Link to={`/projects/${project.id}/modules/current-seo-content-review`} className="hover:underline">
                    M03
                  </Link>
                  <span className="text-slate-300">·</span>
                  <Link to={`/projects/${project.id}/modules/on-page-seo`} className="hover:underline">
                    M09
                  </Link>
                </div>
              </div>

              {(m03?.entries?.length || m09?.entries?.length || m03?.resultsSummary || m09?.resultsSummary) ? (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-slate-500">Pages Reviewed (M03)</p>
                      <p className="font-display text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
                        {m03?.entries?.length || 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">On-Page Specs (M09)</p>
                      <p className="font-display text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
                        {m09?.entries?.length || 0}
                      </p>
                    </div>
                  </div>
                  {Object.keys(reviewActions).length > 0 && (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-slate-600 pt-1">
                      {Object.entries(reviewActions).map(([action, count]) => (
                        <span key={action} className="tabular-nums">
                          {action}: <strong className="text-slate-800">{count}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                  {m03?.resultsSummary && (
                    <p className="text-slate-600 leading-relaxed pt-1 border-t border-slate-100">
                      <strong className="text-slate-700">Content Review:</strong> {m03.resultsSummary}
                    </p>
                  )}
                  {m09?.resultsSummary && (
                    <p className="text-slate-600 leading-relaxed">
                      <strong className="text-slate-700">On-Page SEO:</strong> {m09.resultsSummary}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Unavailable — no review findings or on-page specs saved in Modules 03 or 09 yet.
                </p>
              )}
            </section>
          </div>

          {/* 4. Important Findings & Recommendations (Modules 06 & 12) */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 mb-4">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Important Findings & Recommendations
              </h2>
              <Link
                to={`/projects/${project.id}/modules/opportunity-analysis`}
                className="text-xs font-medium text-[#0F5C5C] hover:underline print:hidden"
              >
                Module 06
              </Link>
            </div>

            {(m06?.entries?.length || m12?.inputs?.executiveSummary || m12?.inputs?.nextPriorities) ? (
              <div className="space-y-4 text-sm">
                {m12?.inputs?.executiveSummary && (
                  <div>
                    <p className="text-xs font-medium text-slate-500 mb-1">Executive Summary</p>
                    <p className="text-slate-700 leading-relaxed">{m12.inputs.executiveSummary}</p>
                  </div>
                )}
                {m12?.inputs?.nextPriorities && (
                  <div>
                    <p className="text-xs font-medium text-slate-500 mb-1">Next Period Priorities</p>
                    <p className="text-slate-700 leading-relaxed">{m12.inputs.nextPriorities}</p>
                  </div>
                )}
                {m06?.entries && m06.entries.length > 0 && (
                  <div className="pt-2 border-t border-slate-100">
                    <p className="text-xs font-medium text-slate-500 mb-2">
                      Prioritized Opportunities (Module 06)
                    </p>
                    <ul className="divide-y divide-slate-100 text-xs">
                      {m06.entries.slice(0, 6).map((op) => (
                        <li key={op.id} className="py-2 flex items-center justify-between gap-4">
                          <span className="font-medium text-slate-800">{op.opportunity || '—'}</span>
                          <span className="text-slate-500 shrink-0">
                            Impact: {op.impact || '—'} · Effort: {op.effort || '—'} · {op.status || 'Proposed'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Unavailable — add prioritized opportunities in Module 06 or an executive summary in Module 12.
              </p>
            )}
          </section>

          {/* 5. Completed & Pending Tasks */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 mb-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Completed & Pending Tasks
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {reportStats.completedTasks} completed · {reportStats.pendingTasksTotal} remaining across all 12 modules
                </p>
              </div>
              {reportStats.pendingTaskItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPendingTasks((v) => !v)}
                  className="text-xs font-medium text-[#0F5C5C] hover:underline self-start sm:self-auto print:hidden"
                >
                  {showPendingTasks ? 'Hide pending task list' : 'View pending tasks'}
                </button>
              )}
            </div>

            {reportStats.completedTaskItems.length === 0 && reportStats.pendingTaskItems.length === 0 ? (
              <p className="text-xs text-slate-500">
                No module checklists have been saved yet for this project.
              </p>
            ) : (
              <div className="grid md:grid-cols-2 gap-6 text-xs">
                <div>
                  <p className="font-medium text-slate-700 mb-2">
                    Recently Completed Tasks ({reportStats.completedTaskItems.length})
                  </p>
                  {reportStats.completedTaskItems.length === 0 ? (
                    <p className="text-slate-500">No tasks checked off yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {reportStats.completedTaskItems.slice(0, 6).map((t, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-slate-700">
                          <CheckSquare className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                          <span>
                            <span className="font-mono text-slate-400 mr-1">M{t.moduleId}</span>
                            {t.label}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <p className="font-medium text-slate-700 mb-2">
                    Pending in Active Modules ({reportStats.pendingTaskItems.length})
                  </p>
                  {reportStats.pendingTaskItems.length === 0 ? (
                    <p className="text-slate-500">All tasks in saved modules are complete.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {(showPendingTasks
                        ? reportStats.pendingTaskItems
                        : reportStats.pendingTaskItems.slice(0, 6)
                      ).map((t, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-slate-600">
                          <Square className="w-3.5 h-3.5 text-slate-300 shrink-0 mt-0.5" />
                          <Link
                            to={`/projects/${project.id}/modules/${t.moduleSlug}`}
                            className="hover:text-[#0F5C5C]"
                          >
                            <span className="font-mono text-slate-400 mr-1">M{t.moduleId}</span>
                            {t.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* 6. Module Completion Status Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Module Completion Status
              </h2>
              <button
                type="button"
                onClick={() => {
                  exportFullClientReportMarkdown(fullPayload);
                  showToast('Downloaded full report (.md)', 'success');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F5C5C] hover:underline print:hidden"
              >
                <Download className="w-3.5 h-3.5" />
                Download full report
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                    <th className="px-6 py-2.5">Module</th>
                    <th className="px-4 py-2.5">Phase</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Entries</th>
                    <th className="px-4 py-2.5">Updated</th>
                    <th className="px-6 py-2.5 text-right print:hidden">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {SEO_MODULES.map((mod) => {
                    const st = project.moduleStatuses?.[mod.id] || 'Not Started';
                    const docData = moduleDocs[mod.id];
                    return (
                      <tr key={mod.id} className="hover:bg-slate-50/60">
                        <td className="px-6 py-3">
                          <span className="font-mono text-slate-400 mr-2">{mod.id}</span>
                          <span className="font-medium text-slate-900">{mod.title}</span>
                        </td>
                        <td className="px-4 py-3 text-slate-500">{mod.phase}</td>
                        <td className="px-4 py-3 font-medium">
                          <span
                            className={
                              st === 'Completed'
                                ? 'text-emerald-700'
                                : st === 'In Progress'
                                ? 'text-amber-700'
                                : 'text-slate-400'
                            }
                          >
                            {st}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                          {docData ? docData.entries.length : '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-500 tabular-nums whitespace-nowrap">
                          {docData?.updatedAt ? formatFirestoreDate(docData.updatedAt) : '—'}
                        </td>
                        <td className="px-6 py-3 text-right print:hidden">
                          <Link
                            to={`/projects/${project.id}/modules/${mod.slug}`}
                            className="text-[#0F5C5C] font-medium hover:underline whitespace-nowrap"
                          >
                            Open
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
