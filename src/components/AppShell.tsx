import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderKanban,
  Layers,
  FileBarChart2,
  Settings,
  Plus,
  LogOut,
  Menu,
  X,
  Home,
  ChevronDown,
  ChevronUp,
  TrendingUp,
  Pencil,
  ExternalLink,
  Trash2,
  Loader2,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { SEO_MODULES } from '../config/modules';

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    user,
    profile,
    projects,
    activeProject,
    setActiveProjectId,
    openCreateProjectModal,
    openEditProjectModal,
    requestDeleteProject,
    runningProjectIds,
    workflowRuns,
    runningModule1Ids,
    module1States,
    signOut,
    toast,
    dismissToast,
  } = useWorkspace();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();

  const isOnModuleRoute = /\/projects\/[^/]+\/modules\//.test(location.pathname);
  const activeModMatch = location.pathname.match(/\/projects\/([^/]+)\/modules\/([^/]+)/);
  const activeModSlug = activeModMatch ? activeModMatch[2] : null;
  const activeRouteProjectId = activeModMatch ? activeModMatch[1] : activeProject?.id;

  const [modulesExpanded, setModulesExpanded] = useState(isOnModuleRoute);

  useEffect(() => {
    if (isOnModuleRoute) {
      setModulesExpanded(true);
    }
  }, [isOnModuleRoute]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (actionsRef.current && !actionsRef.current.contains(e.target as Node)) {
        setActionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleProjectSwitch = (newProjectId: string) => {
    setActiveProjectId(newProjectId);
    setActionsOpen(false);
    const modMatch = location.pathname.match(/\/projects\/[^/]+\/modules\/([^/]+)/);
    if (modMatch) {
      navigate(`/projects/${newProjectId}/modules/${modMatch[1]}`);
    } else if (location.pathname.startsWith('/projects/') && location.pathname !== '/projects') {
      navigate(`/projects/${newProjectId}`);
    }
  };

  // Compute breadcrumb labels from route
  const breadcrumb = (() => {
    const p = location.pathname;
    if (p === '/') return ['Dashboard'];
    if (p === '/projects') return ['Projects'];
    if (p === '/modules') return ['SEO Modules'];
    if (p === '/reports') return ['Reports'];
    if (p === '/settings') return ['Settings'];
    const modProjectMatch = p.match(/^\/projects\/([^/]+)\/modules\/([^/]+)$/);
    if (modProjectMatch) {
      const mod = SEO_MODULES.find((m) => m.slug === modProjectMatch[2] || m.id === modProjectMatch[2]);
      return ['SEO Modules', mod ? mod.title : 'Module'];
    }
    const projMatch = p.match(/^\/projects\/([^/]+)$/);
    if (projMatch) {
      const proj = projects.find((item) => item.id === projMatch[1]);
      return ['Projects', proj?.name || 'Client Project'];
    }
    return ['Workspace'];
  })();

  const userName = profile?.displayName || user?.displayName || 'Workspace User';
  const userInitial = (userName.trim().charAt(0) || 'M').toUpperCase();

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#151B33] text-slate-200 select-none">
      {/* Brand header */}
      <div className="px-5 py-5 flex items-center justify-between shrink-0">
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-3 min-w-0"
        >
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#6366F1] to-[#4F46E5] flex items-center justify-center shadow-sm shrink-0">
            <TrendingUp className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-[17px] font-bold tracking-tight text-white leading-tight truncate">
              Meridian SEO
            </p>
            <p className="text-[11px] text-slate-400 leading-tight truncate">
              Plan. Optimize. Grow.
            </p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Navigation */}
      <nav
        className="px-3 pb-4 flex-1 overflow-y-auto space-y-1"
        aria-label="Primary navigation"
      >
        <NavLink
          to="/"
          end
          onClick={() => setMobileOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-xl transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-gradient-to-r from-[#5B5CE6] to-[#6366F1] text-white shadow-sm'
                : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`
          }
        >
          <LayoutDashboard className="w-4 h-4 shrink-0" />
          <span>Dashboard</span>
        </NavLink>

        {/* Collapsible SEO Modules menu with 1–12 list */}
        <div>
          <div className="flex items-center gap-1">
            <NavLink
              to="/modules"
              end
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex-1 flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-xl transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-white/10 text-white'
                    : isOnModuleRoute
                    ? 'text-white hover:bg-white/5'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`
              }
            >
              <Layers className="w-4 h-4 shrink-0" />
              <span>SEO Modules</span>
            </NavLink>
            <button
              type="button"
              onClick={() => setModulesExpanded((prev) => !prev)}
              aria-label={modulesExpanded ? 'Collapse SEO modules' : 'Expand SEO modules'}
              className="p-2 text-slate-400 hover:text-white rounded-lg transition-colors"
            >
              {modulesExpanded ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
          </div>

          {modulesExpanded && (
            <div className="mt-1 space-y-0.5 pl-1">
              {SEO_MODULES.map((mod) => {
                const isActiveMod =
                  isOnModuleRoute && (activeModSlug === mod.slug || activeModSlug === mod.id);
                const targetTo = activeRouteProjectId
                  ? `/projects/${activeRouteProjectId}/modules/${mod.slug}`
                  : '/modules';
                return (
                  <Link
                    key={mod.id}
                    to={targetTo}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors ${
                      isActiveMod
                        ? 'bg-gradient-to-r from-[#5B5CE6] to-[#6B6BF7] text-white font-medium shadow-sm'
                        : 'text-slate-300/90 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full text-[10px] font-mono tabular-nums flex items-center justify-center shrink-0 border ${
                        isActiveMod
                          ? 'bg-white/15 border-white/30 text-white'
                          : 'bg-white/5 border-white/10 text-slate-400'
                      }`}
                    >
                      {Number(mod.id)}
                    </span>
                    <span className="truncate">{mod.title}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <NavLink
          to="/projects"
          onClick={() => setMobileOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-xl transition-colors whitespace-nowrap ${
              isActive && !isOnModuleRoute
                ? 'bg-gradient-to-r from-[#5B5CE6] to-[#6366F1] text-white shadow-sm'
                : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`
          }
        >
          <FolderKanban className="w-4 h-4 shrink-0" />
          <span>Projects</span>
        </NavLink>

        <NavLink
          to="/reports"
          onClick={() => setMobileOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-xl transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-gradient-to-r from-[#5B5CE6] to-[#6366F1] text-white shadow-sm'
                : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`
          }
        >
          <FileBarChart2 className="w-4 h-4 shrink-0" />
          <span>Reports</span>
        </NavLink>

        <NavLink
          to="/settings"
          onClick={() => setMobileOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-xl transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-gradient-to-r from-[#5B5CE6] to-[#6366F1] text-white shadow-sm'
                : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`
          }
        >
          <Settings className="w-4 h-4 shrink-0" />
          <span>Settings</span>
        </NavLink>
      </nav>

      {/* User account footer */}
      <div className="px-4 py-3.5 border-t border-white/10 shrink-0 relative">
        <button
          type="button"
          onClick={() => setProfileMenuOpen((v) => !v)}
          className="w-full flex items-center justify-between gap-2.5 text-left rounded-xl hover:bg-white/5 p-1.5 -m-1.5 transition-colors"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#6366F1] to-[#4F46E5] flex items-center justify-center text-white font-semibold text-sm shrink-0">
              {userInitial}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{userName}</p>
              <p className="text-[11px] text-slate-400 truncate">
                {profile?.agencyName || 'SEO Professional'}
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
              profileMenuOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {profileMenuOpen && (
          <div className="absolute bottom-full left-3 right-3 mb-2 bg-[#1E2647] border border-white/10 rounded-xl shadow-lg p-1.5 space-y-0.5 text-xs">
            <Link
              to="/settings"
              onClick={() => {
                setProfileMenuOpen(false);
                setMobileOpen(false);
              }}
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-slate-200 hover:bg-white/10"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Workspace Settings</span>
            </Link>
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                signOut();
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-rose-300 hover:bg-white/10 text-left"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F3F5FC] flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen print:hidden">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex print:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-64 max-w-[82vw] h-full z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="h-16 sticky top-0 z-30 bg-[#F3F5FC]/95 backdrop-blur-sm border-b border-slate-200/70 px-4 sm:px-7 flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-white/90 border border-slate-200/80 rounded-xl text-xs sm:text-sm min-w-0">
              <Link
                to="/"
                className="text-slate-500 hover:text-[#4F46E5] transition-colors shrink-0"
                aria-label="Home"
              >
                <Home className="w-4 h-4" />
              </Link>
              {breadcrumb.map((crumb, idx) => (
                <React.Fragment key={`${crumb}-${idx}`}>
                  <span className="text-slate-300 shrink-0">/</span>
                  <span
                    className={`truncate ${
                      idx === breadcrumb.length - 1
                        ? 'font-semibold text-[#151B33]'
                        : 'text-slate-500 hidden sm:inline'
                    }`}
                  >
                    {crumb}
                  </span>
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 relative" ref={actionsRef}>
            <button
              type="button"
              onClick={() => setActionsOpen((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-[13px] font-semibold text-white bg-gradient-to-r from-[#4F46E5] to-[#6366F1] rounded-xl hover:from-[#4338CA] hover:to-[#4F46E5] shadow-sm transition-all whitespace-nowrap shrink-0"
            >
              <span>Project Actions</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {actionsOpen && (
              <div className="absolute right-0 top-full mt-2 w-64 bg-white border border-slate-200 rounded-2xl shadow-xl p-2 z-50 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setActionsOpen(false);
                    openCreateProjectModal();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl font-medium text-[#4F46E5] hover:bg-indigo-50 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Client Project</span>
                </button>

                {activeProject && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setActionsOpen(false);
                        openEditProjectModal(activeProject);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5 text-slate-500" />
                      <span>Edit Central Profile</span>
                    </button>
                    <Link
                      to={`/projects/${activeProject.id}`}
                      onClick={() => setActionsOpen(false)}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      <FolderKanban className="w-3.5 h-3.5 text-slate-500" />
                      <span>Open Project Overview</span>
                    </Link>
                    <a
                      href={activeProject.websiteUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => setActionsOpen(false)}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                      <span>Visit Live Website</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setActionsOpen(false);
                        requestDeleteProject(activeProject);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-rose-700 hover:bg-rose-50 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Project</span>
                    </button>
                  </>
                )}

                {projects.length > 0 && (
                  <div className="mt-1.5 pt-2 border-t border-slate-100 px-2 pb-1">
                    <label
                      htmlFor="header-project-select"
                      className="block text-[11px] font-medium text-slate-400 mb-1"
                    >
                      Switch Active Project
                    </label>
                    <select
                      id="header-project-select"
                      value={activeProject?.id || ''}
                      onChange={(e) => handleProjectSwitch(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 truncate"
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Live Background Workflow Banner */}
        {runningProjectIds.length > 0 && (() => {
          const runProjId = runningProjectIds[0];
          const runProj = projects.find((p) => p.id === runProjId);
          const runState = workflowRuns[runProjId];
          const pct = runState
            ? Math.min(100, Math.round((runState.completedCount / (runState.totalSteps || 13)) * 100))
            : 0;
          return (
            <div className="bg-indigo-600 text-white px-4 sm:px-7 py-2 text-xs flex flex-wrap items-center justify-between gap-2 print:hidden">
              <div className="flex items-center gap-2 min-w-0">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="font-semibold truncate">
                  Auto-workflow running for {runProj?.name || 'project'}
                </span>
                <span className="hidden sm:inline text-indigo-100 truncate">
                  · {runState?.currentTask || 'Processing...'}
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="font-mono tabular-nums font-semibold">{pct}%</span>
                <Link
                  to={`/projects/${runProjId}`}
                  className="underline font-semibold hover:text-indigo-100 whitespace-nowrap"
                >
                  View Progress
                </Link>
              </div>
            </div>
          );
        })()}

        {/* Live Background Module 1 Banner */}
        {runningProjectIds.length === 0 && runningModule1Ids.length > 0 && (() => {
          const m1ProjId = runningModule1Ids[0];
          const m1Proj = projects.find((p) => p.id === m1ProjId);
          const m1State = module1States[m1ProjId];
          const pct = m1State?.progressPercent || 0;
          return (
            <div className="bg-indigo-600 text-white px-4 sm:px-7 py-2 text-xs flex flex-wrap items-center justify-between gap-2 print:hidden">
              <div className="flex items-center gap-2 min-w-0">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="font-semibold truncate">
                  Module 1 analyzing {m1Proj?.name || 'project'}
                </span>
                <span className="hidden sm:inline text-indigo-100 truncate">
                  · {m1State?.currentTaskLabel || 'Processing...'}
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="font-mono tabular-nums font-semibold">{pct}%</span>
                <Link
                  to={`/projects/${m1ProjId}/modules/client-goal-understanding`}
                  className="underline font-semibold hover:text-indigo-100 whitespace-nowrap"
                >
                  View Module 1
                </Link>
              </div>
            </div>
          );
        })()}

        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-7 py-6 print:p-0 print:max-w-none">
          {children}
        </main>
      </div>

      {/* Subtle toast notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg border text-sm font-medium flex items-center gap-3 max-w-sm print:hidden ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : toast.tone === 'success'
              ? 'bg-white border-emerald-200 text-slate-900'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={dismissToast}
            className="text-slate-400 hover:text-slate-700"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
