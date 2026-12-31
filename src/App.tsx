import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { SignInScreen } from './components/SignInScreen';
import { AppShell } from './components/AppShell';
import { ProjectFormModal } from './components/ProjectFormModal';
import { DeleteProjectModal } from './components/DeleteProjectModal';
import { DashboardPage } from './pages/DashboardPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { ProjectDetailPage } from './pages/ProjectDetailPage';
import { ModulesDirectoryPage } from './pages/ModulesDirectoryPage';
import { ModuleWorkspacePage } from './pages/ModuleWorkspacePage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';

function ModuleRedirect() {
  const { moduleSlug } = useParams<{ moduleSlug: string }>();
  const { activeProject } = useWorkspace();
  if (activeProject && moduleSlug) {
    return <Navigate to={`/projects/${activeProject.id}/modules/${moduleSlug}`} replace />;
  }
  return <Navigate to="/modules" replace />;
}

function WorkspaceRoutes() {
  const {
    user,
    authReady,
    projectToDelete,
    cancelDeleteProject,
    deleteProject,
  } = useWorkspace();
  const navigate = useNavigate();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center">
        <div className="text-center">
          <p className="font-display text-lg font-semibold text-slate-900 mb-1">
            Meridian SEO
          </p>
          <p className="text-xs text-slate-500">Preparing workspace...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <SignInScreen />;
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/projects/:projectId" element={<ProjectDetailPage />} />
        <Route
          path="/projects/:projectId/modules/:moduleSlug"
          element={<ModuleWorkspacePage />}
        />
        <Route path="/modules" element={<ModulesDirectoryPage />} />
        <Route path="/modules/:moduleSlug" element={<ModuleRedirect />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <ProjectFormModal />
      <DeleteProjectModal
        project={projectToDelete}
        onClose={cancelDeleteProject}
        onConfirmDelete={async (deletedId) => {
          await deleteProject(deletedId);
          navigate('/projects');
        }}
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <WorkspaceProvider>
          <WorkspaceRoutes />
        </WorkspaceProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
