import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Pencil, Trash2, ArrowRight, Archive } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { formatFirestoreDate } from '../lib/firebase';
import { Project, ProjectStatus } from '../types/seo';

const STATUS_FILTERS: ('All' | ProjectStatus)[] = [
  'All',
  'Active',
  'Paused',
  'Completed',
  'Archived',
];

export function ProjectsPage() {
  const {
    projects,
    loadingData,
    openCreateProjectModal,
    openEditProjectModal,
    updateProjectStatus,
    requestDeleteProject,
    runningProjectIds,
    touchProjectOpened,
  } = useWorkspace();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ProjectStatus>('All');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== 'All' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.businessName.toLowerCase().includes(q) ||
        p.websiteUrl.toLowerCase().includes(q) ||
        p.businessCategory.toLowerCase().includes(q) ||
        p.targetLocations.toLowerCase().includes(q)
      );
    });
  }, [projects, search, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            Client Projects
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Central registry of client briefs shared across all 12 independent SEO modules.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateProjectModal}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F5C5C] rounded-lg hover:bg-[#0B4848] transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Client Project
        </button>
      </div>

      {/* Filters toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/60 rounded-lg overflow-x-auto">
          {STATUS_FILTERS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects, URLs, locations..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-[#0F5C5C]"
          />
        </div>
      </div>

      {/* Projects Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loadingData ? (
          <div className="p-8 space-y-3 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-lg" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <h2 className="font-display text-base font-semibold text-slate-900 mb-1">
              {projects.length === 0 ? 'No client projects yet' : 'No matching projects'}
            </h2>
            <p className="text-sm text-slate-500 mb-5">
              {projects.length === 0
                ? 'Create your first client project to unlock all 12 SEO module workspaces.'
                : 'Try adjusting your search query or status filter.'}
            </p>
            {projects.length === 0 && (
              <button
                type="button"
                onClick={openCreateProjectModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F5C5C] rounded-lg hover:bg-[#0B4848] transition-colors"
              >
                <Plus className="w-4 h-4" />
                Create Project
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="px-6 py-3">Project & Website</th>
                  <th className="px-4 py-3">Category · Location</th>
                  <th className="px-4 py-3">Modules</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Last Opened</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((project) => (
                  <tr key={project.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-6 py-4">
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
                    <td className="px-4 py-4">
                      <p className="text-xs text-slate-800">
                        {project.businessCategory || 'Uncategorized'}
                      </p>
                      <p className="text-xs text-slate-500 truncate max-w-[200px]">
                        {project.targetLocations || 'Location not specified'}
                      </p>
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      <span className="text-xs font-mono tabular-nums text-slate-700">
                        {project.completedModulesCount || 0} / 12 completed
                      </span>
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          project.status === 'Active'
                            ? 'text-emerald-700'
                            : project.status === 'Paused'
                            ? 'text-amber-700'
                            : project.status === 'Completed'
                            ? 'text-slate-900'
                            : 'text-slate-500'
                        }`}
                      >
                        {project.status}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatFirestoreDate(project.lastOpenedAt)}
                    </td>
                    <td className="px-6 py-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {runningProjectIds.includes(project.id) && (
                          <span className="text-[11px] font-semibold text-[#4F46E5] mr-1">
                            Running...
                          </span>
                        )}
                        <Link
                          to={`/projects/${project.id}`}
                          onClick={() => touchProjectOpened(project.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#4F46E5] bg-[#EEF2FF] rounded-md hover:bg-[#E2E8FF] transition-colors"
                        >
                          <span>Open</span>
                          <ArrowRight className="w-3 h-3" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => openEditProjectModal(project)}
                          className="p-1.5 text-slate-400 hover:text-slate-800 rounded-md"
                          title="Edit project brief"
                          aria-label={`Edit ${project.name}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateProjectStatus(
                              project.id,
                              project.status === 'Archived' ? 'Active' : 'Archived'
                            )
                          }
                          className="p-1.5 text-slate-400 hover:text-slate-800 rounded-md"
                          title={project.status === 'Archived' ? 'Restore project' : 'Archive project'}
                          aria-label={project.status === 'Archived' ? `Restore ${project.name}` : `Archive ${project.name}`}
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => requestDeleteProject(project)}
                          className="p-1.5 text-slate-400 hover:text-rose-700 rounded-md"
                          title="Delete project"
                          aria-label={`Delete ${project.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
