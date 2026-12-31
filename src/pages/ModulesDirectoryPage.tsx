import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Plus } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { SEO_MODULES } from '../config/modules';
import { ModulePhase } from '../types/seo';

const PHASE_FILTERS: ('All' | ModulePhase)[] = [
  'All',
  'Foundation',
  'Research',
  'Planning',
  'Execution',
  'Measurement',
];

export function ModulesDirectoryPage() {
  const { projects, activeProject, setActiveProjectId, openCreateProjectModal } = useWorkspace();
  const [phaseFilter, setPhaseFilter] = useState<'All' | ModulePhase>('All');

  const visibleModules = SEO_MODULES.filter(
    (m) => phaseFilter === 'All' || m.phase === phaseFilter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            SEO Modules
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Twelve independent workspaces designed around established agency SEO workflows.
          </p>
        </div>

        {projects.length > 0 ? (
          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="modules-project-picker" className="text-xs text-slate-500 whitespace-nowrap">
              Working Project:
            </label>
            <select
              id="modules-project-picker"
              value={activeProject?.id || ''}
              onChange={(e) => setActiveProjectId(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-900 max-w-[220px]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <button
            type="button"
            onClick={openCreateProjectModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0F5C5C] rounded-lg hover:bg-[#0B4848] whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Create Project to Start
          </button>
        )}
      </div>

      {/* Phase filter bar */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/60 rounded-lg w-fit overflow-x-auto max-w-full">
        {PHASE_FILTERS.map((phase) => (
          <button
            key={phase}
            type="button"
            onClick={() => setPhaseFilter(phase)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              phaseFilter === phase
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {phase}
          </button>
        ))}
      </div>

      {/* Module cards matching the 12-module storyboard */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {visibleModules.map((mod) => {
          const status = activeProject?.moduleStatuses?.[mod.id] || 'Not Started';
          const target = activeProject
            ? `/projects/${activeProject.id}/modules/${mod.slug}`
            : null;
          return (
            <div
              key={mod.id}
              className="bg-white border border-[#E4E8F5] rounded-2xl p-4 flex flex-col justify-between shadow-[0_2px_10px_rgba(21,27,51,0.03)] hover:border-[#C5CEF6] transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gradient-to-r from-[#3B4CE2] to-[#5B5CE6] text-white text-[11px] font-bold font-display truncate">
                    <span className="font-mono">{Number(mod.id)}.</span>
                    <span className="truncate">{mod.shortTitle}</span>
                  </span>
                  {activeProject && (
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        status === 'Completed'
                          ? 'bg-[#DCF7E9] text-[#0D7A4C]'
                          : status === 'In Progress'
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {status === 'Completed' ? 'Complete' : status}
                    </span>
                  )}
                </div>

                <h2 className="font-display text-sm font-bold text-[#151B33] mb-1">
                  {mod.title}
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed mb-3 line-clamp-2">
                  {mod.deliverableSummary}
                </p>

                <div className="pt-2.5 border-t border-slate-100 text-[11px] text-slate-500 space-y-0.5">
                  <p className="text-slate-600 font-medium">{mod.phase} Phase</p>
                  {mod.upstreamModules.length > 0 && (
                    <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                      Uses: {mod.upstreamModules.map((id) => `M${id}`).join(', ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-4">
                {target ? (
                  <Link
                    to={target}
                    className="inline-flex items-center justify-between w-full px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#4F46E5] to-[#6366F1] rounded-xl hover:from-[#4338CA] hover:to-[#4F46E5] transition-all"
                  >
                    <span>Open Module</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={openCreateProjectModal}
                    className="inline-flex items-center justify-between w-full px-3.5 py-2 text-xs font-semibold text-[#4F46E5] bg-[#EEF2FF] rounded-xl hover:bg-[#E2E8FF] transition-colors"
                  >
                    <span>Create project first</span>
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
