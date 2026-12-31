import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ExternalLink, Plus, FolderPlus } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { formatRelativeTime } from '../lib/firebase';

export function DashboardPage() {
  const {
    projects,
    activities,
    loadingData,
    dataError,
    activeProject,
    openCreateProjectModal,
    triggerSampleWorkspace,
    touchProjectOpened,
  } = useWorkspace();
  const [loadingSample, setLoadingSample] = useState(false);
  const navigate = useNavigate();

  const stats = useMemo(() => {
    const total = projects.length;
    const active = projects.filter((p) => p.status === 'Active').length;
    let completedModules = 0;
    let inProgressModules = 0;
    projects.forEach((p) => {
      Object.values(p.moduleStatuses || {}).forEach((st) => {
        if (st === 'Completed') completedModules += 1;
        else if (st === 'In Progress') inProgressModules += 1;
      });
    });
    return { total, active, completedModules, inProgressModules };
  }, [projects]);

  const handleLoadSample = async () => {
    setLoadingSample(true);
    try {
      const id = await triggerSampleWorkspace();
      navigate(`/projects/${id}`);
    } finally {
      setLoadingSample(false);
    }
  };

  if (loadingData) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-56 bg-slate-200/70 rounded-lg" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl" />
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-xl" />
      </div>
    );
  }

  if (dataError) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-8">
        <h1 className="font-display text-lg font-semibold text-slate-900 mb-1">
          Unable to load workspace
        </h1>
        <p className="text-sm text-slate-600">{dataError}</p>
      </div>
    );
  }

  // Focused empty state without duplicating the 12-module list
  if (projects.length === 0) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            Dashboard
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Overview of your client SEO projects, module progress, and recent activity.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-10">
          <div className="max-w-xl">
            <h2 className="font-display text-xl font-semibold text-slate-900 mb-2">
              Create your first client project
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed mb-6">
              Start with just a project name and website URL. Meridian SEO analyzes accessible pages to pre-fill the central project profile so all 12 SEO modules reuse confirmed business context automatically.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={openCreateProjectModal}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0F5C5C] rounded-lg hover:bg-[#0B4848] transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Create First Project
              </button>
              <button
                type="button"
                onClick={handleLoadSample}
                disabled={loadingSample}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <FolderPlus className="w-4 h-4" />
                {loadingSample ? 'Loading Sample Projects...' : 'Load Sample Workspace'}
              </button>
            </div>
            <p className="text-xs text-slate-500 mt-5">
              Looking for the 12 SEO workflows? Open the{' '}
              <Link to="/modules" className="text-[#0F5C5C] font-medium hover:underline">
                SEO Modules
              </Link>{' '}
              section in the sidebar.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const recentProjects = projects.slice(0, 6);
  const totalSlots = projects.length * 12;
  const overallCompletionPct =
    totalSlots > 0 ? Math.round((stats.completedModules / totalSlots) * 100) : 0;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            Dashboard
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Overview of client projects, module completion progress, and recent workspace activity.
          </p>
        </div>
        {activeProject && (
          <Link
            to={`/projects/${activeProject.id}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0F5C5C] hover:text-[#0B4848] whitespace-nowrap"
          >
            <span>Open {activeProject.name}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        )}
      </div>

      {/* KPI summary row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Total Client Projects</p>
          <p className="font-display text-3xl font-semibold text-slate-900 tabular-nums mt-2">
            {stats.total}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Active Projects</p>
          <p className="font-display text-3xl font-semibold text-slate-900 tabular-nums mt-2">
            {stats.active}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Modules Completed</p>
          <p className="font-display text-3xl font-semibold text-slate-900 tabular-nums mt-2">
            {stats.completedModules}
            <span className="text-base font-normal text-slate-400"> / {totalSlots}</span>
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Modules In Progress</p>
          <p className="font-display text-3xl font-semibold text-slate-900 tabular-nums mt-2">
            {stats.inProgressModules}
            <span className="text-xs font-normal text-slate-500 ml-2">
              {overallCompletionPct}% complete
            </span>
          </p>
        </div>
      </div>

      {/* Recently Opened Projects + Recent Activity */}
      <div className="grid lg:grid-cols-3 gap-6 items-start">
        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Recently Opened Projects
            </h2>
            <Link to="/projects" className="text-xs font-medium text-[#0F5C5C] hover:underline whitespace-nowrap">
              View all projects
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-medium text-slate-500">
                  <th className="px-6 py-3">Client Project</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Module Progress</th>
                  <th className="px-6 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {recentProjects.map((project) => {
                  const pct = Math.round(((project.completedModulesCount || 0) / 12) * 100);
                  return (
                    <tr
                      key={project.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="px-6 py-3.5">
                        <Link
                          to={`/projects/${project.id}`}
                          onClick={() => touchProjectOpened(project.id)}
                          className="font-medium text-slate-900 hover:text-[#0F5C5C] block"
                        >
                          {project.name}
                        </Link>
                        <span className="text-xs font-mono text-slate-500 truncate block max-w-[260px]">
                          {project.websiteUrl.replace(/^https?:\/\//, '')}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            project.status === 'Active'
                              ? 'text-emerald-700'
                              : project.status === 'Paused'
                              ? 'text-amber-700'
                              : project.status === 'Completed'
                              ? 'text-slate-800'
                              : 'text-slate-500'
                          }`}
                        >
                          {project.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3 min-w-[140px]">
                          <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#0F5C5C] rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-xs font-mono tabular-nums text-slate-600 shrink-0">
                            {project.completedModulesCount || 0}/12
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        <Link
                          to={`/projects/${project.id}`}
                          onClick={() => touchProjectOpened(project.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5C5C] hover:underline"
                        >
                          <span>Open</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Recent Activity
            </h2>
          </div>
          {activities.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">
              Saved project edits and module updates will appear here.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {activities.slice(0, 8).map((act) => (
                <li key={act.id} className="px-5 py-3.5">
                  <p className="text-sm text-slate-800 leading-snug">{act.action}</p>
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                    <span className="truncate max-w-[160px]">{act.projectName}</span>
                    {act.moduleId && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">M{act.moduleId}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="shrink-0 tabular-nums">{formatRelativeTime(act.createdAt)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
