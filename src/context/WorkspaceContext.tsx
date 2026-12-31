import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  generateSafeId,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from '../lib/firebase';
import {
  DEFAULT_MODULE_STATUSES,
  MODULE_IDS,
  SEO_MODULES,
  SEO_MODULES_BY_ID,
} from '../config/modules';
import { loadSampleWorkspace } from '../lib/sampleData';
import {
  appendWorkflowLog,
  countFinishedSteps,
  makeInitialWorkflowState,
  resolveHonestModuleStepStatus,
  WORKFLOW_STEP_IDS,
} from '../lib/workflowEngine';
import {
  computeModule1Progress,
  makeInitialModule1State,
  MODULE1_STEP_IDS,
  MODULE1_STEPS_META,
} from '../lib/module1Engine';
import {
  computeModule2Progress,
  isOverviewFieldUnavailable,
  makeInitialModule2State,
  MODULE2_STEP_IDS,
  MODULE2_STEPS_META,
  summarizeModule2ForProfile,
} from '../lib/module2Engine';
import {
  buildModule3SummaryText,
  computeModule3Progress,
  recomputeModule3Summary,
  makeInitialModule3State,
  MODULE3_STEP_IDS,
  MODULE3_STEPS_META,
} from '../lib/module3Engine';
import {
  ActivityLog,
  ExportFormat,
  Module1AnalysisState,
  Module1BusinessNeeds,
  Module1BusinessOverview,
  Module1CrawledPage,
  Module1FinalReport,
  Module1ReportHistoryItem,
  Module1RobotsInfo,
  Module1SeoGoalsResult,
  Module1StepId,
  Module1StepStatus,
  Module1TargetAudience,
  Module2AnalysisState,
  Module2BusinessOverviewData,
  Module2SourceRecord,
  Module2StepId,
  Module2StepStatus,
  Module3AnalysisState,
  Module3CrawledPage,
  Module3InventoryItem,
  Module3OnPageFinding,
  Module3QualityFinding,
  Module3StepId,
  Module3StepStatus,
  Module3SummaryData,
  ModuleAssistResponse,
  ModuleEntry,
  ModuleId,
  ModuleStatus,
  ModuleWorkspaceData,
  Project,
  ProjectFormData,
  ProjectStatus,
  UserProfile,
  WebsiteAnalysisResponse,
  WorkflowRunState,
} from '../types/seo';

interface ToastMessage {
  id: string;
  text: string;
  tone: 'neutral' | 'success' | 'error';
}

interface WorkspaceContextValue {
  user: User | null;
  authReady: boolean;
  profile: UserProfile | null;
  projects: Project[];
  activities: ActivityLog[];
  loadingData: boolean;
  dataError: string | null;
  activeProjectId: string | null;
  activeProject: Project | null;
  setActiveProjectId: (projectId: string | null) => void;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  createProject: (data: ProjectFormData) => Promise<string>;
  updateProject: (projectId: string, data: ProjectFormData) => Promise<void>;
  updateProjectStatus: (projectId: string, status: ProjectStatus) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  touchProjectOpened: (projectId: string) => Promise<void>;
  updateModuleStatusQuick: (
    projectId: string,
    moduleId: ModuleId,
    status: ModuleStatus
  ) => Promise<void>;
  updateUserPreferences: (updates: {
    agencyName: string;
    displayName: string;
    defaultLocation: string;
    defaultExportFormat: ExportFormat;
  }) => Promise<void>;
  triggerSampleWorkspace: () => Promise<string>;
  showToast: (text: string, tone?: 'neutral' | 'success' | 'error') => void;
  toast: ToastMessage | null;
  dismissToast: () => void;
  projectModalOpen: boolean;
  editingProject: Project | null;
  openCreateProjectModal: () => void;
  openEditProjectModal: (project: Project) => void;
  closeProjectModal: () => void;
  projectToDelete: Project | null;
  requestDeleteProject: (project: Project) => void;
  cancelDeleteProject: () => void;
  workflowRuns: Record<string, WorkflowRunState>;
  runningProjectIds: string[];
  loadWorkflowRun: (projectId: string) => Promise<WorkflowRunState | null>;
  startAutoWorkflow: (
    projectId: string,
    options?: {
      onlyIncomplete?: boolean;
      retryStepId?: 'crawl' | ModuleId;
      initialProject?: Project;
    }
  ) => Promise<void>;
  pauseAutoWorkflow: (projectId: string) => void;
  module1States: Record<string, Module1AnalysisState>;
  runningModule1Ids: string[];
  loadModule1State: (projectId: string) => Promise<Module1AnalysisState | null>;
  loadModule1ReportHistory: (projectId: string) => Promise<Module1ReportHistoryItem[]>;
  updateModule1StatePatch: (
    projectId: string,
    patch: Partial<Module1AnalysisState>
  ) => Promise<void>;
  saveModule1ReportSnapshot: (
    projectId: string,
    label?: string
  ) => Promise<Module1ReportHistoryItem | null>;
  runModule1Workflow: (
    projectId: string,
    options?: {
      onlyIncomplete?: boolean;
      retryStepId?: Module1StepId;
      initialProject?: Project;
      clientBriefText?: string;
      clientBriefFileName?: string;
    }
  ) => Promise<void>;
  module2States: Record<string, Module2AnalysisState>;
  runningModule2Ids: string[];
  loadModule2State: (projectId: string) => Promise<Module2AnalysisState | null>;
  updateModule2Overview: (
    projectId: string,
    overview: Module2BusinessOverviewData
  ) => Promise<void>;
  runModule2Workflow: (
    projectId: string,
    options?: {
      onlyIncomplete?: boolean;
      retryStepId?: Module2StepId;
      initialProject?: Project;
    }
  ) => Promise<void>;
  module3States: Record<string, Module3AnalysisState>;
  runningModule3Ids: string[];
  loadModule3State: (projectId: string) => Promise<Module3AnalysisState | null>;
  updateModule3InventoryItem: (
    projectId: string,
    itemId: string,
    patch: Partial<Pick<Module3InventoryItem, 'state' | 'action' | 'notes'>>
  ) => Promise<void>;
  runModule3Workflow: (
    projectId: string,
    options?: {
      onlyIncomplete?: boolean;
      retryStepId?: Module3StepId;
      initialProject?: Project;
    }
  ) => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | undefined>(undefined);

const ACTIVE_PROJECT_KEY = 'meridian_seo_active_project';

function timestampToMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (val instanceof Date) return val.getTime();
  return 0;
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectIdState] = useState<string | null>(() => {
    try {
      return localStorage.getItem(ACTIVE_PROJECT_KEY);
    } catch {
      return null;
    }
  });
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);

  // Persistent background workflow execution state & duplicate-run locks
  const [workflowRuns, setWorkflowRuns] = useState<Record<string, WorkflowRunState>>({});
  const [runningProjectIds, setRunningProjectIds] = useState<string[]>([]);
  const activeRunsRef = useRef<Set<string>>(new Set());
  const pauseRequestedRef = useRef<Set<string>>(new Set());

  // Persistent Module 1 automated analysis state & duplicate-run lock
  const [module1States, setModule1States] = useState<Record<string, Module1AnalysisState>>({});
  const [runningModule1Ids, setRunningModule1Ids] = useState<string[]>([]);
  const activeM1RunsRef = useRef<Set<string>>(new Set());

  // Persistent Module 2 Business Overview state & duplicate-run lock
  const [module2States, setModule2States] = useState<Record<string, Module2AnalysisState>>({});
  const [runningModule2Ids, setRunningModule2Ids] = useState<string[]>([]);
  const activeM2RunsRef = useRef<Set<string>>(new Set());

  // Persistent Module 3 Content Review & On-Page Audit state & duplicate-run lock
  const [module3States, setModule3States] = useState<Record<string, Module3AnalysisState>>({});
  const [runningModule3Ids, setRunningModule3Ids] = useState<string[]>([]);
  const activeM3RunsRef = useRef<Set<string>>(new Set());

  const showToast = useCallback(
    (text: string, tone: 'neutral' | 'success' | 'error' = 'neutral') => {
      const id = generateSafeId('toast');
      setToast({ id, text, tone });
      window.setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
      }, 3600);
    },
    []
  );

  const dismissToast = useCallback(() => setToast(null), []);

  const setActiveProjectId = useCallback((projectId: string | null) => {
    setActiveProjectIdState(projectId);
    try {
      if (projectId) localStorage.setItem(ACTIVE_PROJECT_KEY, projectId);
      else localStorage.removeItem(ACTIVE_PROJECT_KEY);
    } catch {
      // Ignore storage failures
    }
  }, []);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setProjects([]);
        setActivities([]);
        setDataError(null);
      }
    });
    return unsub;
  }, []);

  // Ensure user profile exists and subscribe to projects + activities
  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;
    let active = true;
    setLoadingData(true);
    setDataError(null);

    const ensureProfile = async () => {
      const userRef = doc(db, 'users', uid);
      try {
        const snap = await getDoc(userRef);
        if (!active) return;
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        } else {
          const initialProfile: UserProfile = {
            userId: uid,
            agencyName: '',
            displayName: (user.displayName || '').slice(0, 120),
            email: (user.email || '').slice(0, 160),
            defaultLocation: '',
            defaultExportFormat: 'markdown',
            sampleLoaded: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, initialProfile);
          if (active) {
            setProfile({
              ...initialProfile,
              createdAt: new Date(),
              updatedAt: new Date(),
            });
          }
        }
      } catch (error) {
        if (!active) return;
        setDataError('Could not load workspace profile.');
        handleFirestoreError(error, OperationType.GET, `users/${uid}`);
      }
    };

    ensureProfile();

    const projectsQuery = query(
      collection(db, 'projects'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const unsubProjects = onSnapshot(
      projectsQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Project, 'id'>),
        }));
        list.sort((a, b) => timestampToMs(b.lastOpenedAt) - timestampToMs(a.lastOpenedAt));
        setProjects(list);
        setLoadingData(false);
        setActiveProjectIdState((prev) => {
          if (prev && list.some((p) => p.id === prev)) return prev;
          return list[0]?.id || null;
        });
      },
      (error) => {
        setLoadingData(false);
        setDataError('Could not load client projects.');
        handleFirestoreError(error, OperationType.LIST, 'projects');
      }
    );

    const activitiesQuery = query(
      collection(db, 'activities'),
      where('ownerId', '==', uid),
      limit(40)
    );
    const unsubActivities = onSnapshot(
      activitiesQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ActivityLog, 'id'>),
        }));
        list.sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
        setActivities(list.slice(0, 20));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'activities');
      }
    );

    return () => {
      active = false;
      unsubProjects();
      unsubActivities();
    };
  }, [authReady, user]);

  const activeProject = useMemo(() => {
    if (!projects.length) return null;
    return projects.find((p) => p.id === activeProjectId) || projects[0] || null;
  }, [projects, activeProjectId]);

  const signIn = useCallback(async () => {
    await signInWithGoogle();
  }, []);

  const signOut = useCallback(async () => {
    await signOutUser();
    setActiveProjectId(null);
  }, [setActiveProjectId]);

  const createProject = useCallback(
    async (data: ProjectFormData): Promise<string> => {
      if (!user) throw new Error('Please sign in first.');
      const projectId = generateSafeId('proj');
      const projectRef = doc(db, 'projects', projectId);
      const payload = {
        ownerId: user.uid,
        name: data.name.trim().slice(0, 120),
        websiteUrl: data.websiteUrl.trim().slice(0, 300),
        businessName: data.businessName.trim().slice(0, 140),
        description: data.description.trim().slice(0, 1500),
        websiteInfo: (data.websiteInfo || '').trim().slice(0, 1500),
        productsServices: data.productsServices.trim().slice(0, 1500),
        targetAudience: data.targetAudience.trim().slice(0, 1000),
        targetLocations: data.targetLocations.trim().slice(0, 500),
        businessCategory: data.businessCategory.trim().slice(0, 120),
        seoGoals: data.seoGoals.trim().slice(0, 1500),
        status: data.status,
        moduleStatuses: { ...DEFAULT_MODULE_STATUSES },
        completedModulesCount: 0,
        lastOpenedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(projectRef, payload);
        await setDoc(doc(db, 'activities', generateSafeId('act')), {
          ownerId: user.uid,
          projectId,
          projectName: payload.name,
          moduleId: '',
          moduleName: 'Project Management',
          action: 'Created new client project',
          createdAt: serverTimestamp(),
        });
        setActiveProjectId(projectId);
        showToast(`Created project "${payload.name}"`, 'success');
        return projectId;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `projects/${projectId}`);
      }
    },
    [user, setActiveProjectId, showToast]
  );

  const updateProject = useCallback(
    async (projectId: string, data: ProjectFormData): Promise<void> => {
      if (!user) throw new Error('Please sign in first.');
      const projectRef = doc(db, 'projects', projectId);
      const cleanName = data.name.trim().slice(0, 120);
      try {
        await updateDoc(projectRef, {
          name: cleanName,
          websiteUrl: data.websiteUrl.trim().slice(0, 300),
          businessName: data.businessName.trim().slice(0, 140),
          description: data.description.trim().slice(0, 1500),
          websiteInfo: (data.websiteInfo || '').trim().slice(0, 1500),
          productsServices: data.productsServices.trim().slice(0, 1500),
          targetAudience: data.targetAudience.trim().slice(0, 1000),
          targetLocations: data.targetLocations.trim().slice(0, 500),
          businessCategory: data.businessCategory.trim().slice(0, 120),
          seoGoals: data.seoGoals.trim().slice(0, 1500),
          status: data.status,
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'activities', generateSafeId('act')), {
          ownerId: user.uid,
          projectId,
          projectName: cleanName,
          moduleId: '',
          moduleName: 'Project Management',
          action: 'Updated shared project brief',
          createdAt: serverTimestamp(),
        });
        showToast(`Saved changes to "${cleanName}"`, 'success');
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `projects/${projectId}`);
      }
    },
    [user, showToast]
  );

  const updateProjectStatus = useCallback(
    async (projectId: string, status: ProjectStatus): Promise<void> => {
      if (!user) return;
      const target = projects.find((p) => p.id === projectId);
      try {
        await updateDoc(doc(db, 'projects', projectId), {
          status,
          updatedAt: serverTimestamp(),
        });
        if (target) {
          await setDoc(doc(db, 'activities', generateSafeId('act')), {
            ownerId: user.uid,
            projectId,
            projectName: target.name.slice(0, 120),
            moduleId: '',
            moduleName: 'Project Management',
            action: `Changed project status to ${status}`,
            createdAt: serverTimestamp(),
          });
        }
        showToast(`Project status updated to ${status}`, 'success');
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `projects/${projectId}`);
      }
    },
    [user, projects, showToast]
  );

  const deleteProject = useCallback(
    async (projectId: string): Promise<void> => {
      if (!user) return;
      // Stop any running workflow for this project immediately
      pauseRequestedRef.current.add(projectId);
      activeRunsRef.current.delete(projectId);
      setRunningProjectIds((prev) => prev.filter((id) => id !== projectId));

      try {
        // 1. Delete snapshots and module documents across all 12 modules for THIS project only
        const deleteRefs: ReturnType<typeof doc>[] = [];
        for (const mId of MODULE_IDS) {
          try {
            const snapDocs = await getDocs(
              query(
                collection(db, 'projects', projectId, 'modules', mId, 'snapshots'),
                where('ownerId', '==', user.uid)
              )
            );
            snapDocs.forEach((d) => deleteRefs.push(d.ref));
          } catch {
            // Subcollection may not exist or be empty
          }
          deleteRefs.push(doc(db, 'projects', projectId, 'modules', mId));
        }

        // 2. Delete workflow execution docs and Module 1/2 analysis docs for THIS project only
        for (const subCol of ['workflow', 'module1', 'module1_reports', 'module2', 'module3']) {
          try {
            const docsSnap = await getDocs(
              query(
                collection(db, 'projects', projectId, subCol),
                where('ownerId', '==', user.uid)
              )
            );
            docsSnap.forEach((d) => deleteRefs.push(d.ref));
          } catch {
            // Subcollection may be empty
          }
        }

        // 3. Delete activity logs strictly matching BOTH ownerId and this projectId
        try {
          const actDocs = await getDocs(
            query(
              collection(db, 'activities'),
              where('ownerId', '==', user.uid),
              limit(200)
            )
          );
          actDocs.forEach((d) => {
            if ((d.data() as { projectId?: string }).projectId === projectId) {
              deleteRefs.push(d.ref);
            }
          });
        } catch {
          // Non-blocking
        }

        // Commit sub-deletions in safe batches under Firestore's 500-op limit
        for (let i = 0; i < deleteRefs.length; i += 400) {
          const batch = writeBatch(db);
          deleteRefs.slice(i, i + 400).forEach((r) => batch.delete(r));
          await batch.commit();
        }

        // 4. Delete the parent project document itself
        const finalBatch = writeBatch(db);
        finalBatch.delete(doc(db, 'projects', projectId));
        await finalBatch.commit();

        setWorkflowRuns((prev) => {
          const next = { ...prev };
          delete next[projectId];
          return next;
        });
        setModule1States((prev) => {
          const next = { ...prev };
          delete next[projectId];
          return next;
        });

        if (activeProjectId === projectId) {
          setActiveProjectId(null);
        }
        showToast('Project and all related data permanently deleted', 'neutral');
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `projects/${projectId}`);
        throw error;
      }
    },
    [user, activeProjectId, setActiveProjectId, showToast]
  );

  const loadWorkflowRun = useCallback(
    async (projectId: string): Promise<WorkflowRunState | null> => {
      if (!user) return null;
      try {
        const wfSnap = await getDoc(doc(db, 'projects', projectId, 'workflow', 'current'));
        if (wfSnap.exists()) {
          const data = wfSnap.data() as WorkflowRunState;
          setWorkflowRuns((prev) => ({ ...prev, [projectId]: data }));
          return data;
        }
        return null;
      } catch {
        return null;
      }
    },
    [user]
  );

  const persistWorkflowState = useCallback(
    async (state: WorkflowRunState) => {
      setWorkflowRuns((prev) => ({ ...prev, [state.projectId]: state }));
      try {
        await setDoc(doc(db, 'projects', state.projectId, 'workflow', 'current'), {
          ownerId: state.ownerId,
          projectId: state.projectId,
          overallStatus: state.overallStatus,
          currentStepId: state.currentStepId,
          currentTask: state.currentTask.slice(0, 240),
          completedCount: state.completedCount,
          totalSteps: state.totalSteps,
          steps: state.steps,
          logs: state.logs.slice(0, 50),
          pagesCrawled: state.pagesCrawled.slice(0, 15),
          startedAt: state.startedAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Keep in-memory state responsive even if transient network glitch occurs
      }
    },
    []
  );

  const pauseAutoWorkflow = useCallback((projectId: string) => {
    pauseRequestedRef.current.add(projectId);
    showToast('Pausing workflow after current step finishes...', 'neutral');
  }, [showToast]);

  // ---- Module 1 Dedicated Backend Workflow Orchestrator ----

  const loadModule1State = useCallback(
    async (projectId: string): Promise<Module1AnalysisState | null> => {
      if (!user) return null;
      try {
        const snap = await getDoc(doc(db, 'projects', projectId, 'module1', 'current'));
        if (snap.exists()) {
          const data = snap.data() as Module1AnalysisState;
          setModule1States((prev) => ({ ...prev, [projectId]: data }));
          return data;
        }
        return null;
      } catch {
        return null;
      }
    },
    [user]
  );

  const loadModule1ReportHistory = useCallback(
    async (projectId: string): Promise<Module1ReportHistoryItem[]> => {
      if (!user) return [];
      try {
        const q = query(
          collection(db, 'projects', projectId, 'module1_reports'),
          where('ownerId', '==', user.uid),
          limit(20)
        );
        const snap = await getDocs(q);
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Module1ReportHistoryItem, 'id'>),
        }));
        list.sort((a, b) => (b.generatedAtIso || '').localeCompare(a.generatedAtIso || ''));
        return list;
      } catch {
        return [];
      }
    },
    [user]
  );

  const persistModule1State = useCallback(async (state: Module1AnalysisState) => {
    const cleanState: Module1AnalysisState = {
      ...state,
      crawledPages: (state.crawledPages || []).slice(0, 10),
      lastUpdatedIso: new Date().toISOString(),
    };
    setModule1States((prev) => ({ ...prev, [state.projectId]: cleanState }));
    try {
      await setDoc(doc(db, 'projects', state.projectId, 'module1', 'current'), {
        ...cleanState,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.error('Failed to persist Module 1 state:', err);
    }
  }, []);

  const updateModule1StatePatch = useCallback(
    async (projectId: string, patch: Partial<Module1AnalysisState>) => {
      if (!user) return;
      let existing = module1States[projectId];
      if (!existing) {
        const proj = projects.find((p) => p.id === projectId);
        existing =
          (await loadModule1State(projectId)) ||
          makeInitialModule1State(user.uid, projectId, proj?.websiteUrl || '');
      }
      const next: Module1AnalysisState = {
        ...existing,
        ...patch,
        ownerId: user.uid,
        projectId,
        lastUpdatedIso: new Date().toISOString(),
      };
      await persistModule1State(next);

      // Sync edited SEO goals / primary goal back to Module 01 doc so Module 2 & Reports stay current
      if (patch.seoGoals) {
        const sg = patch.seoGoals;
        const goalEntries: ModuleEntry[] = [sg.primaryGoal, ...(sg.secondaryGoals || [])]
          .filter((g) => g && g.status !== 'Dismissed')
          .map((g, idx) => ({
            id: g.id || `goal_${idx}`,
            objective: (g.title || '').slice(0, 300),
            kpi: (g.proposedMetrics || []).join(', ').slice(0, 300),
            source: 'Proposed (Connect GSC/GA4)',
            priority: g.priority || 'Medium',
            status:
              g.status === 'Client Confirmed' || g.status === 'Worker Approved'
                ? 'Confirmed'
                : 'Pending Review',
          }));
        try {
          const modRef = doc(db, 'projects', projectId, 'modules', '01');
          const modSnap = await getDoc(modRef);
          if (modSnap.exists()) {
            await updateDoc(modRef, {
              entries: goalEntries.slice(0, 40),
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // Non-blocking sync
        }
      }
    },
    [user, module1States, projects, loadModule1State, persistModule1State]
  );

  const saveModule1ReportSnapshot = useCallback(
    async (projectId: string, label?: string): Promise<Module1ReportHistoryItem | null> => {
      if (!user) return null;
      const state = module1States[projectId] || (await loadModule1State(projectId));
      if (!state?.finalReport) return null;
      const reportId = generateSafeId('m1rep');
      const finalLabel = (
        label?.trim() ||
        `Report — ${new Date(state.finalReport.generatedAtIso).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })}`
      ).slice(0, 160);
      const record: Omit<Module1ReportHistoryItem, 'id'> = {
        ownerId: user.uid,
        projectId,
        label: finalLabel,
        websiteUrl: state.finalReport.websiteUrl,
        businessName: state.finalReport.businessName,
        generatedAtIso: state.finalReport.generatedAtIso,
        report: state.finalReport,
        createdAt: serverTimestamp(),
      };
      try {
        await setDoc(doc(db, 'projects', projectId, 'module1_reports', reportId), record);
        return { id: reportId, ...record };
      } catch {
        return null;
      }
    },
    [user, module1States, loadModule1State]
  );

  const syncModule1ToCentralProfile = useCallback(
    async (proj: Project, state: Module1AnalysisState) => {
      if (!user) return;
      const projectPatch: Record<string, unknown> = {};
      const bo = state.businessOverview;
      if (bo) {
        if (
          bo.businessName?.value &&
          bo.businessName.value !== 'Not Found' &&
          (!proj.businessName?.trim() || proj.businessName.trim() === proj.name.trim())
        ) {
          projectPatch.businessName = bo.businessName.value.slice(0, 140);
        }
        if (
          bo.businessCategory?.value &&
          bo.businessCategory.value !== 'Not Found' &&
          !proj.businessCategory?.trim()
        ) {
          projectPatch.businessCategory = bo.businessCategory.value.slice(0, 120);
        }
        if (
          bo.websitePurpose?.value &&
          bo.websitePurpose.value !== 'Not Found' &&
          !proj.description?.trim()
        ) {
          projectPatch.description = bo.websitePurpose.value.slice(0, 1500);
        }
        if (bo.productsServices?.length && !proj.productsServices?.trim()) {
          projectPatch.productsServices = bo.productsServices
            .map((p) => p.name)
            .filter(Boolean)
            .join(', ')
            .slice(0, 1500);
        }
        if (
          bo.location?.value &&
          bo.location.value !== 'Not Found' &&
          !proj.targetLocations?.trim()
        ) {
          projectPatch.targetLocations = bo.location.value.slice(0, 500);
        }
        if (bo.importantPages?.length && !proj.websiteInfo?.trim()) {
          projectPatch.websiteInfo = bo.importantPages
            .slice(0, 6)
            .map((p) => `${p.pageType}: ${p.title} (${p.url})`)
            .join('\n')
            .slice(0, 1500);
        }
      }

      if (state.targetAudience?.segments?.length && !proj.targetAudience?.trim()) {
        projectPatch.targetAudience = state.targetAudience.segments
          .map((s) => `${s.name} (${s.type})`)
          .join(', ')
          .slice(0, 1000);
      }

      if (state.seoGoals?.primaryGoal?.title && !proj.seoGoals?.trim()) {
        const goalLines = [
          state.seoGoals.primaryGoal.title,
          ...state.seoGoals.secondaryGoals.slice(0, 3).map((g) => g.title),
        ].filter(Boolean);
        projectPatch.seoGoals = goalLines.join('\n').slice(0, 1500);
      }

      // Update projects/{projectId}/modules/01 so Module 2 & Reports page receive real structured outputs
      const nextModuleStatus: ModuleStatus =
        state.overallStatus === 'Completed'
          ? 'Completed'
          : state.overallStatus === 'Failed'
          ? 'Not Started'
          : 'In Progress';

      const goalEntries: ModuleEntry[] = state.seoGoals
        ? [state.seoGoals.primaryGoal, ...state.seoGoals.secondaryGoals]
            .filter((g) => g && g.status !== 'Dismissed')
            .slice(0, 40)
            .map((g, idx) => ({
              id: g.id || `goal_${idx}`,
              objective: (g.title || '').slice(0, 300),
              kpi: (g.proposedMetrics || []).join(', ').slice(0, 300),
              source: 'Proposed (GSC/GA4 not connected)',
              priority: g.priority || 'Medium',
              status:
                g.status === 'Client Confirmed' || g.status === 'Worker Approved'
                  ? 'Confirmed'
                  : 'Pending Review',
            }))
        : [];

      const summaryText = (
        state.finalReport?.executiveSummary ||
        state.businessOverview?.summary ||
        ''
      ).slice(0, 4000);

      const notesParts: string[] = [];
      if (state.businessNeeds?.primaryBusinessPurpose?.statement) {
        notesParts.push(`Business Purpose: ${state.businessNeeds.primaryBusinessPurpose.statement}`);
      }
      if (state.targetAudience?.classification) {
        notesParts.push(
          `Audience Classification: ${state.targetAudience.classification} — ${state.targetAudience.classificationEvidence}`
        );
      }
      if (state.crawledPages?.length) {
        notesParts.push(`Source URLs:\n${state.crawledPages.map((p) => `- ${p.url}`).join('\n')}`);
      }

      const nextStatuses = {
        ...DEFAULT_MODULE_STATUSES,
        ...proj.moduleStatuses,
        '01': nextModuleStatus,
      };
      const completedCount = Object.values(nextStatuses).filter((s) => s === 'Completed').length;

      try {
        const modRef = doc(db, 'projects', proj.id, 'modules', '01');
        const modSnap = await getDoc(modRef);
        const existingInputs = modSnap.exists()
          ? ((modSnap.data() as ModuleWorkspaceData).inputs || {})
          : {};
        const mergedInputs: Record<string, string> = {
          ...existingInputs,
          businessType:
            existingInputs.businessType ||
            (state.businessOverview?.businessModel?.value || '').slice(0, 120),
          audienceSegment:
            existingInputs.audienceSegment ||
            (state.targetAudience?.classification || '').slice(0, 60),
          clientBriefNotes: (state.clientBriefText || existingInputs.clientBriefNotes || '').slice(0, 1200),
        };
        const batch = writeBatch(db);
        if (modSnap.exists()) {
          batch.update(modRef, {
            status: nextModuleStatus,
            inputs: mergedInputs,
            workingNotes: notesParts.join('\n\n').slice(0, 8000),
            resultsSummary: summaryText,
            entries: goalEntries,
            revisionCount: ((modSnap.data() as ModuleWorkspaceData).revisionCount || 0) + 1,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(modRef, {
            ownerId: user.uid,
            projectId: proj.id,
            moduleId: '01',
            status: nextModuleStatus,
            inputs: mergedInputs,
            taskStates: {},
            workingNotes: notesParts.join('\n\n').slice(0, 8000),
            resultsSummary: summaryText,
            entries: goalEntries,
            revisionCount: 1,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        batch.update(doc(db, 'projects', proj.id), {
          ...projectPatch,
          moduleStatuses: nextStatuses,
          completedModulesCount: completedCount,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        console.error('Module 1 central sync error:', err);
      }
    },
    [user]
  );

  const runModule1Workflow = useCallback(
    async (
      projectId: string,
      options?: {
        onlyIncomplete?: boolean;
        retryStepId?: Module1StepId;
        initialProject?: Project;
        clientBriefText?: string;
        clientBriefFileName?: string;
      }
    ) => {
      if (!user) return;
      if (activeM1RunsRef.current.has(projectId)) {
        showToast('Module 1 analysis is already running for this project.', 'neutral');
        return;
      }

      let targetProject = options?.initialProject || projects.find((p) => p.id === projectId) || null;
      if (!targetProject) {
        try {
          const pSnap = await getDoc(doc(db, 'projects', projectId));
          if (pSnap.exists()) {
            targetProject = { id: pSnap.id, ...(pSnap.data() as Omit<Project, 'id'>) };
          }
        } catch {
          return;
        }
      }
      if (!targetProject?.websiteUrl) return;

      activeM1RunsRef.current.add(projectId);
      setRunningModule1Ids((prev) => (prev.includes(projectId) ? prev : [...prev, projectId]));

      let existingState = module1States[projectId] || (await loadModule1State(projectId));
      const freshBase = makeInitialModule1State(user.uid, projectId, targetProject.websiteUrl);

      let state: Module1AnalysisState =
        existingState && (options?.onlyIncomplete || options?.retryStepId)
          ? {
              ...freshBase,
              ...existingState,
              websiteUrl: targetProject.websiteUrl,
              steps: { ...freshBase.steps, ...(existingState.steps || {}) },
            }
          : {
              ...freshBase,
              clientBriefText:
                options?.clientBriefText !== undefined
                  ? options.clientBriefText
                  : existingState?.clientBriefText || '',
              clientBriefFileName:
                options?.clientBriefFileName !== undefined
                  ? options.clientBriefFileName
                  : existingState?.clientBriefFileName || '',
            };

      if (options?.clientBriefText !== undefined) {
        state.clientBriefText = options.clientBriefText.slice(0, 6000);
      }
      if (options?.clientBriefFileName !== undefined) {
        state.clientBriefFileName = options.clientBriefFileName.slice(0, 120);
      }

      const stepQueue: Module1StepId[] = options?.retryStepId
        ? [options.retryStepId]
        : MODULE1_STEP_IDS.filter((id) => {
            if (!options?.onlyIncomplete) return true;
            const st = state.steps[id]?.status;
            return st === 'Pending' || st === 'Failed' || st === 'Running';
          });

      if (stepQueue.length === 0) {
        activeM1RunsRef.current.delete(projectId);
        setRunningModule1Ids((prev) => prev.filter((id) => id !== projectId));
        return;
      }

      state.overallStatus = 'Running';
      state.currentStepId = stepQueue[0];
      state.currentTaskLabel = MODULE1_STEPS_META.find((s) => s.stepId === stepQueue[0])?.label || 'Running analysis...';
      await persistModule1State(state);

      let anyFailed = false;
      let anyPartial = false;

      try {
        for (const stepId of stepQueue) {
          const meta = MODULE1_STEPS_META.find((s) => s.stepId === stepId)!;
          state = {
            ...state,
            currentStepId: stepId,
            currentTaskLabel: meta.label,
            steps: {
              ...state.steps,
              [stepId]: {
                ...state.steps[stepId],
                status: 'Running',
                error: '',
                attempts: (state.steps[stepId]?.attempts || 0) + 1,
                updatedAtIso: new Date().toISOString(),
              },
            },
          };
          await persistModule1State(state);

          try {
            const idToken = await auth.currentUser?.getIdToken().catch(() => undefined);
            const resp = await fetch('/api/module1/run-step', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
              },
              body: JSON.stringify({
                stepId,
                websiteUrl: state.websiteUrl,
                clientBriefText: state.clientBriefText,
                crawledPages: state.crawledPages,
                businessOverview: state.businessOverview,
                businessNeeds: state.businessNeeds,
                targetAudience: state.targetAudience,
                seoGoals: state.seoGoals,
              }),
            });

            const data = (await resp.json()) as {
              status: Module1StepStatus;
              summary?: string;
              error?: string;
              errorCode?: string;
              normalizedUrl?: string;
              robotsInfo?: Module1RobotsInfo;
              crawledPages?: Module1CrawledPage[];
              duplicatePagesSkipped?: number;
              warnings?: string[];
              businessOverview?: Module1BusinessOverview;
              businessNeeds?: Module1BusinessNeeds;
              targetAudience?: Module1TargetAudience;
              seoGoals?: Module1SeoGoalsResult;
              finalReport?: Module1FinalReport;
            };

            if (!resp.ok || data.status === 'Failed') {
              const err = new Error(data.error || `${meta.label} failed.`) as Error & {
                errorCode?: string;
              };
              err.errorCode = data.errorCode;
              throw err;
            }

            if (stepId === 'crawl') {
              state.crawledPages = data.crawledPages || [];
              state.robotsInfo = data.robotsInfo || null;
              state.duplicatePagesSkipped = data.duplicatePagesSkipped || 0;
              state.crawlWarnings = data.warnings || [];
              if (data.normalizedUrl) state.websiteUrl = data.normalizedUrl;
            } else if (stepId === 'extract_business' && data.businessOverview) {
              state.businessOverview = data.businessOverview;
            } else if (stepId === 'analyze_objectives' && data.businessNeeds) {
              state.businessNeeds = data.businessNeeds;
            } else if (stepId === 'analyze_audience' && data.targetAudience) {
              state.targetAudience = data.targetAudience;
            } else if (stepId === 'generate_goals' && data.seoGoals) {
              state.seoGoals = data.seoGoals;
            } else if (stepId === 'build_report' && data.finalReport) {
              state.finalReport = data.finalReport;
            }

            if (data.status === 'Partially Completed') anyPartial = true;

            state.steps = {
              ...state.steps,
              [stepId]: {
                ...state.steps[stepId],
                status: data.status,
                summary: data.summary || 'Completed',
                error: '',
                updatedAtIso: new Date().toISOString(),
              },
            };
            state.progressPercent = computeModule1Progress(state.steps).percent;
            await persistModule1State(state);

            // Auto-save final report snapshot to history once built
            if (stepId === 'build_report' && data.finalReport) {
              const repId = generateSafeId('m1rep');
              try {
                await setDoc(doc(db, 'projects', projectId, 'module1_reports', repId), {
                  ownerId: user.uid,
                  projectId,
                  label: `Auto Report — ${new Date(data.finalReport.generatedAtIso).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}`,
                  websiteUrl: data.finalReport.websiteUrl,
                  businessName: data.finalReport.businessName,
                  generatedAtIso: data.finalReport.generatedAtIso,
                  report: data.finalReport,
                  createdAt: serverTimestamp(),
                });
              } catch {
                // Non-blocking history write
              }
            }
          } catch (stepErr) {
            anyFailed = true;
            const errCode =
              stepErr && typeof stepErr === 'object' && 'errorCode' in stepErr
                ? String((stepErr as { errorCode?: unknown }).errorCode || '')
                : '';
            const errMsg = stepErr instanceof Error ? stepErr.message : `${meta.label} failed.`;
            state.steps = {
              ...state.steps,
              [stepId]: {
                ...state.steps[stepId],
                status: 'Failed',
                summary: '',
                error: errMsg,
                updatedAtIso: new Date().toISOString(),
              },
            };
            state.progressPercent = computeModule1Progress(state.steps).percent;
            await persistModule1State(state);

            const isGroqBlocked =
              errCode === 'GROQ_MISSING_KEY' ||
              errCode === 'GROQ_AUTH_ERROR' ||
              errCode === 'GROQ_MODEL_ERROR' ||
              /missing GROQ_API_KEY|Groq API is not configured|Groq API key was rejected|Groq model is unavailable/i.test(
                errMsg
              );

            // Stop remaining AI calls immediately if Groq key/model config blocks execution
            if (isGroqBlocked) {
              break;
            }

            // If crawl fails AND no brief was provided, stop downstream AI steps honestly
            if (stepId === 'crawl' && !state.clientBriefText.trim()) {
              break;
            }
          }
        }

        const prog = computeModule1Progress(state.steps);
        const groqConfigBlocked = Object.values(state.steps).some((s) =>
          /missing GROQ_API_KEY|Groq API is not configured|Groq API key was rejected|Groq model is unavailable/i.test(
            s.error || ''
          )
        );
        state.currentStepId = '';
        state.progressPercent = prog.percent;
        if (groqConfigBlocked) {
          state.overallStatus = 'Partially Completed';
          state.currentTaskLabel =
            'AI analysis paused — configure GROQ_API_KEY in Settings > Secrets and resume';
        } else if (anyFailed && prog.completed === 0) {
          state.overallStatus = 'Failed';
          state.currentTaskLabel = 'Analysis could not start — review crawl error or upload a client brief';
        } else if (anyFailed || anyPartial || prog.failed > 0) {
          state.overallStatus = 'Partially Completed';
          state.currentTaskLabel = 'Analysis finished with warnings — retry failed tasks or inspect results';
        } else {
          state.overallStatus = 'Completed';
          state.currentTaskLabel = 'All Module 1 analysis tasks completed';
        }
        await persistModule1State(state);
        await syncModule1ToCentralProfile(targetProject, state);
      } finally {
        activeM1RunsRef.current.delete(projectId);
        setRunningModule1Ids((prev) => prev.filter((id) => id !== projectId));
      }
    },
    [
      user,
      projects,
      module1States,
      loadModule1State,
      persistModule1State,
      syncModule1ToCentralProfile,
      showToast,
    ]
  );

  // ---- Module 2: Dedicated Business Overview Workflow Orchestrator ----

  const loadModule2State = useCallback(
    async (projectId: string): Promise<Module2AnalysisState | null> => {
      if (!user) return null;
      try {
        const snap = await getDoc(doc(db, 'projects', projectId, 'module2', 'current'));
        if (snap.exists()) {
          const data = snap.data() as Module2AnalysisState;
          setModule2States((prev) => ({ ...prev, [projectId]: data }));
          return data;
        }
        return null;
      } catch {
        return null;
      }
    },
    [user]
  );

  const persistModule2State = useCallback(
    async (state: Module2AnalysisState) => {
      if (!user) return;
      const cleanState: Module2AnalysisState = {
        ...state,
        ownerId: user.uid,
        lastUpdatedIso: new Date().toISOString(),
        crawledPages: (state.crawledPages || []).slice(0, 12).map((p) => ({
          ...p,
          textExcerpt: (p.textExcerpt || '').slice(0, 3200),
          jsonLd: (p.jsonLd || []).slice(0, 3).map((j) => j.slice(0, 2000)),
        })),
      };
      setModule2States((prev) => ({ ...prev, [state.projectId]: cleanState }));
      try {
        await setDoc(doc(db, 'projects', state.projectId, 'module2', 'current'), {
          ...cleanState,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Could not persist Module 2 state:', err);
      }
    },
    [user]
  );

  const syncModule2ToWorkspace = useCallback(
    async (project: Project, state: Module2AnalysisState) => {
      if (!user) return;
      const ov = state.overview;
      const nextModuleStatus: ModuleStatus =
        state.overallStatus === 'Completed'
          ? 'Completed'
          : state.overallStatus === 'Failed' || state.overallStatus === 'Idle'
          ? 'Not Started'
          : 'In Progress';

      // Non-destructively fill empty central project profile fields from verified Module 2 facts
      const projectPatch: Record<string, unknown> = {
        moduleStatuses: {
          ...DEFAULT_MODULE_STATUSES,
          ...project.moduleStatuses,
          '02': nextModuleStatus,
        },
        updatedAt: serverTimestamp(),
      };
      if (ov) {
        const bareHost = (() => {
          try {
            return new URL(project.websiteUrl).hostname.replace(/^www\./i, '').split('.')[0].toLowerCase();
          } catch {
            return '';
          }
        })();
        if (
          !isOverviewFieldUnavailable(ov.businessName.value) &&
          (!project.businessName?.trim() || project.businessName.trim().toLowerCase() === bareHost)
        ) {
          projectPatch.businessName = ov.businessName.value.slice(0, 140);
        }
        if (!isOverviewFieldUnavailable(ov.industry.value) && !project.businessCategory?.trim()) {
          projectPatch.businessCategory = ov.industry.value.slice(0, 120);
        }
        if (!isOverviewFieldUnavailable(ov.businessPurpose.value) && !project.description?.trim()) {
          projectPatch.description = ov.businessPurpose.value.slice(0, 1500);
        }
        if (ov.productsServices.length > 0 && !project.productsServices?.trim()) {
          projectPatch.productsServices = ov.productsServices
            .map((p) => p.name)
            .filter(Boolean)
            .join(', ')
            .slice(0, 1500);
        }
        if (ov.operatingLocations.length > 0 && !project.targetLocations?.trim()) {
          projectPatch.targetLocations = ov.operatingLocations
            .map((l) => l.location)
            .filter(Boolean)
            .join('; ')
            .slice(0, 500);
        }
      }

      const nextStatuses = projectPatch.moduleStatuses as Record<ModuleId, ModuleStatus>;
      projectPatch.completedModulesCount = Object.values(nextStatuses).filter(
        (s) => s === 'Completed'
      ).length;

      try {
        await updateDoc(doc(db, 'projects', project.id), projectPatch);
      } catch {
        // Non-blocking project profile sync
      }

      // Sync concise Business Overview summary to projects/{projectId}/modules/02 for Reports & downstream modules
      try {
        const modRef = doc(db, 'projects', project.id, 'modules', '02');
        const existingSnap = await getDoc(modRef);
        const resultsSummary = ov ? summarizeModule2ForProfile(ov) : '';
        if (existingSnap.exists()) {
          const prevData = existingSnap.data() as ModuleWorkspaceData;
          await updateDoc(modRef, {
            status: nextModuleStatus,
            resultsSummary,
            revisionCount: (prevData.revisionCount || 0) + 1,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(modRef, {
            ownerId: user.uid,
            projectId: project.id,
            moduleId: '02',
            status: nextModuleStatus,
            inputs: {},
            taskStates: {},
            workingNotes: '',
            resultsSummary,
            entries: [],
            revisionCount: 1,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking module summary sync
      }
    },
    [user]
  );

  const updateModule2Overview = useCallback(
    async (projectId: string, overview: Module2BusinessOverviewData) => {
      if (!user) return;
      const proj = projects.find((p) => p.id === projectId);
      const existing =
        module2States[projectId] ||
        (await loadModule2State(projectId)) ||
        makeInitialModule2State(user.uid, projectId, proj?.websiteUrl || '');
      const updated: Module2AnalysisState = {
        ...existing,
        overview: {
          ...overview,
          updatedAtIso: new Date().toISOString(),
        },
        lastUpdatedIso: new Date().toISOString(),
      };
      await persistModule2State(updated);
      if (proj) {
        await syncModule2ToWorkspace(proj, updated);
      }
    },
    [user, projects, module2States, loadModule2State, persistModule2State, syncModule2ToWorkspace]
  );

  const runModule2Workflow = useCallback(
    async (
      projectId: string,
      options?: {
        onlyIncomplete?: boolean;
        retryStepId?: Module2StepId;
        initialProject?: Project;
      }
    ) => {
      if (!user) {
        showToast('Please sign in first to run Module 2 analysis.', 'error');
        return;
      }
      if (activeM2RunsRef.current.has(projectId)) {
        showToast('Module 2 analysis is already running for this project.', 'neutral');
        return;
      }
      const targetProject =
        options?.initialProject || projects.find((p) => p.id === projectId);
      if (!targetProject?.websiteUrl?.trim()) {
        showToast('This project needs a valid website URL before crawling.', 'error');
        return;
      }

      activeM2RunsRef.current.add(projectId);
      setRunningModule2Ids((prev) => (prev.includes(projectId) ? prev : [...prev, projectId]));

      try {
        // Load existing Module 2 state and saved Module 1 business overview automatically
        const existingM2 = module2States[projectId] || (await loadModule2State(projectId));
        let m1State: Module1AnalysisState | null = module1States[projectId] || null;
        if (!m1State) {
          m1State = await loadModule1State(projectId);
        }
        const m1Overview = m1State?.businessOverview || null;
        const m1Name =
          m1Overview?.businessName?.value && !isOverviewFieldUnavailable(m1Overview.businessName.value)
            ? m1Overview.businessName.value
            : '';

        const state: Module2AnalysisState = existingM2
          ? {
              ...existingM2,
              websiteUrl: targetProject.websiteUrl,
              steps: { ...existingM2.steps },
              module1Used: Boolean(m1Overview),
              module1BusinessName: m1Name,
            }
          : {
              ...makeInitialModule2State(user.uid, projectId, targetProject.websiteUrl),
              module1Used: Boolean(m1Overview),
              module1BusinessName: m1Name,
            };

        const stepsToRun: Module2StepId[] = options?.retryStepId
          ? [options.retryStepId]
          : options?.onlyIncomplete
          ? MODULE2_STEP_IDS.filter(
              (id) =>
                state.steps[id].status !== 'Completed' &&
                state.steps[id].status !== 'Partially Completed'
            )
          : [...MODULE2_STEP_IDS];

        if (stepsToRun.length === 0) {
          stepsToRun.push(...MODULE2_STEP_IDS);
        }

        // If running a full re-run, reset steps & progress cleanly
        if (!options?.onlyIncomplete && !options?.retryStepId) {
          MODULE2_STEP_IDS.forEach((id) => {
            state.steps[id] = {
              ...state.steps[id],
              status: 'Pending',
              summary: '',
              error: '',
              updatedAtIso: new Date().toISOString(),
            };
          });
          state.overview = null;
          state.sources = [];
          state.crawledPages = [];
          state.crawlWarnings = [];
          state.duplicatePagesSkipped = 0;
          state.robotsInfo = null;
        }

        state.overallStatus = 'Running';
        state.currentTaskLabel = 'Starting Business Overview analysis...';
        state.progressPercent = computeModule2Progress(state.steps).percent;
        await persistModule2State(state);

        let anyFailed = false;
        let anyPartial = false;
        let aiSucceeded = state.steps.ai_analyze.status === 'Completed' || state.steps.ai_analyze.status === 'Partially Completed';
        if (!options?.onlyIncomplete && !options?.retryStepId) {
          aiSucceeded = false;
        }

        const runSingleStep = async (stepId: Module2StepId) => {
          const meta = MODULE2_STEPS_META.find((m) => m.stepId === stepId)!;
          state.currentStepId = stepId;
          state.currentTaskLabel = `${meta.label}...`;
          state.steps = {
            ...state.steps,
            [stepId]: {
              ...state.steps[stepId],
              status: 'Running',
              error: '',
              attempts: (state.steps[stepId]?.attempts || 0) + 1,
              updatedAtIso: new Date().toISOString(),
            },
          };
          state.progressPercent = computeModule2Progress(state.steps).percent;
          await persistModule2State(state);

          try {
            const idToken = await auth.currentUser?.getIdToken().catch(() => undefined);
            const resp = await fetch('/api/module2/run-step', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
              },
              body: JSON.stringify({
                stepId,
                websiteUrl: state.websiteUrl,
                crawledPages: state.crawledPages,
                module1Overview: m1Overview,
                extractedOverview: state.overview,
                aiSucceeded,
                warnings: state.crawlWarnings,
              }),
            });

            const data = (await resp.json()) as {
              status: Module2StepStatus;
              summary?: string;
              error?: string;
              errorCode?: string;
              normalizedUrl?: string;
              robotsInfo?: Module1RobotsInfo;
              crawledPages?: Module1CrawledPage[];
              duplicatePagesSkipped?: number;
              warnings?: string[];
              overview?: Module2BusinessOverviewData;
              sources?: Module2SourceRecord[];
              unavailableDetails?: string[];
            };

            if (!resp.ok || data.status === 'Failed') {
              const err = new Error(data.error || `${meta.label} failed.`) as Error & {
                errorCode?: string;
              };
              err.errorCode = data.errorCode;
              throw err;
            }

            if (stepId === 'crawl') {
              state.crawledPages = data.crawledPages || [];
              state.robotsInfo = data.robotsInfo || null;
              state.duplicatePagesSkipped = data.duplicatePagesSkipped || 0;
              state.crawlWarnings = data.warnings || [];
              if (data.normalizedUrl) state.websiteUrl = data.normalizedUrl;
            } else if (stepId === 'extract_facts' && data.overview) {
              state.overview = data.overview;
            } else if (stepId === 'ai_analyze' && data.overview) {
              state.overview = data.overview;
              aiSucceeded = true;
            } else if (stepId === 'finalize') {
              state.sources = data.sources || [];
              if (state.overview && Array.isArray(data.unavailableDetails)) {
                state.overview = {
                  ...state.overview,
                  unavailableDetails: data.unavailableDetails,
                };
              }
            }

            if (data.status === 'Partially Completed') anyPartial = true;

            state.steps = {
              ...state.steps,
              [stepId]: {
                ...state.steps[stepId],
                status: data.status,
                summary: data.summary || 'Completed',
                error: '',
                updatedAtIso: new Date().toISOString(),
              },
            };
            state.progressPercent = computeModule2Progress(state.steps).percent;
            await persistModule2State(state);
            return { ok: true, groqBlocked: false };
          } catch (stepErr) {
            anyFailed = true;
            if (stepId === 'ai_analyze') aiSucceeded = false;
            const errCode =
              stepErr && typeof stepErr === 'object' && 'errorCode' in stepErr
                ? String((stepErr as { errorCode?: unknown }).errorCode || '')
                : '';
            const errMsg = stepErr instanceof Error ? stepErr.message : `${meta.label} failed.`;
            state.steps = {
              ...state.steps,
              [stepId]: {
                ...state.steps[stepId],
                status: 'Failed',
                summary: '',
                error: errMsg,
                updatedAtIso: new Date().toISOString(),
              },
            };
            state.progressPercent = computeModule2Progress(state.steps).percent;
            await persistModule2State(state);

            const groqBlocked =
              errCode === 'GROQ_MISSING_KEY' ||
              errCode === 'GROQ_AUTH_ERROR' ||
              errCode === 'GROQ_MODEL_ERROR' ||
              /missing GROQ_API_KEY|Groq API is not configured|Groq API key was rejected|Groq model is unavailable/i.test(
                errMsg
              );
            return { ok: false, groqBlocked };
          }
        };

        let ranFinalize = false;
        for (const stepId of stepsToRun) {
          const outcome = await runSingleStep(stepId);
          if (stepId === 'finalize') ranFinalize = true;
          if (!outcome.ok && stepId === 'crawl') {
            break; // Cannot extract or analyze without crawled HTML
          }
          if (!outcome.ok && stepId === 'ai_analyze' && outcome.groqBlocked) {
            // Still finalize source citation index & honest Partially Completed status (no fake AI data!)
            if (!ranFinalize && state.crawledPages.length > 0 && state.overview) {
              await runSingleStep('finalize');
              ranFinalize = true;
            }
            break;
          }
        }

        const prog = computeModule2Progress(state.steps);
        const groqConfigBlocked = /missing GROQ_API_KEY|Groq API is not configured|Groq API key was rejected|Groq model is unavailable/i.test(
          state.steps.ai_analyze.error || ''
        );
        state.currentStepId = '';
        state.lastAnalysisIso = new Date().toISOString();
        state.progressPercent = prog.percent;

        if (state.steps.crawl.status === 'Failed' || (anyFailed && state.crawledPages.length === 0)) {
          state.overallStatus = 'Failed';
          state.currentTaskLabel = 'Analysis failed — website could not be crawled';
        } else if (groqConfigBlocked) {
          state.overallStatus = 'Partially Completed';
          state.currentTaskLabel =
            'Crawled facts saved — configure GROQ_API_KEY in Settings > Secrets to finish AI analysis';
        } else if (anyFailed || anyPartial || prog.failed > 0 || state.steps.ai_analyze.status !== 'Completed') {
          state.overallStatus = 'Partially Completed';
          state.currentTaskLabel =
            'Analysis partially completed — review findings or retry incomplete steps';
        } else {
          state.overallStatus = 'Completed';
          state.currentTaskLabel = 'Business Overview analysis completed and verified';
        }

        await persistModule2State(state);
        await syncModule2ToWorkspace(targetProject, state);
      } finally {
        activeM2RunsRef.current.delete(projectId);
        setRunningModule2Ids((prev) => prev.filter((id) => id !== projectId));
      }
    },
    [
      user,
      projects,
      module1States,
      module2States,
      loadModule1State,
      loadModule2State,
      persistModule2State,
      syncModule2ToWorkspace,
      showToast,
    ]
  );

  // ---- Module 3: Dedicated Content Review & On-Page SEO Audit Orchestrator ----

  const loadModule3State = useCallback(
    async (projectId: string): Promise<Module3AnalysisState | null> => {
      if (!user) return null;
      try {
        const snap = await getDoc(doc(db, 'projects', projectId, 'module3', 'current'));
        if (snap.exists()) {
          const data = snap.data() as Module3AnalysisState;
          setModule3States((prev) => ({ ...prev, [projectId]: data }));
          return data;
        }
        return null;
      } catch {
        return null;
      }
    },
    [user]
  );

  const persistModule3State = useCallback(
    async (state: Module3AnalysisState) => {
      if (!user) return;
      const cleanState: Module3AnalysisState = {
        ...state,
        ownerId: user.uid,
        lastUpdatedIso: new Date().toISOString(),
        crawledPages: (state.crawledPages || []).slice(0, 12).map((p) => ({
          ...p,
          textExcerpt: (p.textExcerpt || '').slice(0, 2000),
        })),
        inventory: (state.inventory || []).slice(0, 20),
        qualityFindings: (state.qualityFindings || []).slice(0, 120),
        onPageFindings: (state.onPageFindings || []).slice(0, 140),
      };
      setModule3States((prev) => ({ ...prev, [state.projectId]: cleanState }));
      try {
        await setDoc(doc(db, 'projects', state.projectId, 'module3', 'current'), {
          ...cleanState,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Could not persist Module 3 state:', err);
      }
    },
    [user]
  );

  const syncModule3ToWorkspace = useCallback(
    async (project: Project, state: Module3AnalysisState) => {
      if (!user) return;
      const nextModuleStatus: ModuleStatus =
        state.overallStatus === 'Completed'
          ? 'Completed'
          : state.overallStatus === 'Failed' || state.overallStatus === 'Idle'
          ? 'Not Started'
          : 'In Progress';

      const nextStatuses = {
        ...DEFAULT_MODULE_STATUSES,
        ...project.moduleStatuses,
        '03': nextModuleStatus,
      };
      try {
        await updateDoc(doc(db, 'projects', project.id), {
          moduleStatuses: nextStatuses,
          completedModulesCount: Object.values(nextStatuses).filter((s) => s === 'Completed').length,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking project status sync
      }

      // Sync real reviewed URLs into projects/{projectId}/modules/03 so Reports & Editable Workspace stay aligned
      try {
        const modRef = doc(db, 'projects', project.id, 'modules', '03');
        const existingSnap = await getDoc(modRef);
        const resultsSummary = buildModule3SummaryText(state.summary);
        const syncedEntries: ModuleEntry[] = state.inventory.slice(0, 40).map((item) => ({
          id: item.id,
          page: item.url.slice(0, 280),
          pageType: (item.pageType === 'Homepage'
            ? 'Home'
            : item.pageType === 'Product' || item.pageType === 'Service'
            ? 'Service / Product'
            : item.pageType === 'Blog'
            ? 'Blog / Guide'
            : item.pageType === 'Location'
            ? 'Location Page'
            : 'Other'
          ).slice(0, 60),
          state: item.state,
          action: item.action,
          notes: (
            item.notes ||
            `${item.wordCount} words · ${item.qualityIssuesCount} quality, ${item.onPageIssuesCount} on-page findings`
          ).slice(0, 280),
        }));

        if (existingSnap.exists()) {
          const prevData = existingSnap.data() as ModuleWorkspaceData;
          await updateDoc(modRef, {
            status: nextModuleStatus,
            resultsSummary,
            entries: syncedEntries,
            revisionCount: (prevData.revisionCount || 0) + 1,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(modRef, {
            ownerId: user.uid,
            projectId: project.id,
            moduleId: '03',
            status: nextModuleStatus,
            inputs: {},
            taskStates: {},
            workingNotes: '',
            resultsSummary,
            entries: syncedEntries,
            revisionCount: 1,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking module summary sync
      }
    },
    [user]
  );

  const updateModule3InventoryItem = useCallback(
    async (
      projectId: string,
      itemId: string,
      patch: Partial<Pick<Module3InventoryItem, 'state' | 'action' | 'notes'>>
    ) => {
      if (!user) return;
      const proj = projects.find((p) => p.id === projectId);
      const existing = module3States[projectId] || (await loadModule3State(projectId));
      if (!existing) return;

      const nextInventory = existing.inventory.map((item) =>
        item.id === itemId
          ? {
              ...item,
              ...patch,
              workerEdited: true,
            }
          : item
      );

      const nextSummary: Module3SummaryData | null = existing.summary
        ? recomputeModule3Summary({
            inventory: nextInventory,
            qualityFindings: existing.qualityFindings,
            onPageFindings: existing.onPageFindings,
            summary: existing.summary,
          })
        : null;

      const updated: Module3AnalysisState = {
        ...existing,
        inventory: nextInventory,
        summary: nextSummary,
        lastUpdatedIso: new Date().toISOString(),
      };
      await persistModule3State(updated);
      if (proj) {
        await syncModule3ToWorkspace(proj, updated);
      }
    },
    [user, projects, module3States, loadModule3State, persistModule3State, syncModule3ToWorkspace]
  );

  const runModule3Workflow = useCallback(
    async (
      projectId: string,
      options?: {
        onlyIncomplete?: boolean;
        retryStepId?: Module3StepId;
        initialProject?: Project;
      }
    ) => {
      if (!user) {
        showToast('Please sign in first to run Module 3 content review.', 'error');
        return;
      }
      if (activeM3RunsRef.current.has(projectId)) {
        showToast('Module 3 audit is already running for this project.', 'neutral');
        return;
      }
      const targetProject = options?.initialProject || projects.find((p) => p.id === projectId);
      if (!targetProject?.websiteUrl?.trim()) {
        showToast('Add a website URL in Edit Central Profile before running the audit.', 'error');
        return;
      }

      activeM3RunsRef.current.add(projectId);
      setRunningModule3Ids((prev) => (prev.includes(projectId) ? prev : [...prev, projectId]));

      try {
        const existingM3 = module3States[projectId] || (await loadModule3State(projectId));
        const state: Module3AnalysisState = existingM3
          ? {
              ...existingM3,
              websiteUrl: targetProject.websiteUrl,
              steps: { ...existingM3.steps },
            }
          : makeInitialModule3State(user.uid, projectId, targetProject.websiteUrl);

        const stepsToRun: Module3StepId[] = options?.retryStepId
          ? [options.retryStepId]
          : options?.onlyIncomplete
          ? MODULE3_STEP_IDS.filter((id) => state.steps[id].status !== 'Completed')
          : [...MODULE3_STEP_IDS];

        if (stepsToRun.length === 0) {
          stepsToRun.push(...MODULE3_STEP_IDS);
        }

        if (!options?.onlyIncomplete && !options?.retryStepId) {
          MODULE3_STEP_IDS.forEach((id) => {
            state.steps[id] = {
              ...state.steps[id],
              status: 'Pending',
              summary: '',
              error: '',
              updatedAtIso: new Date().toISOString(),
            };
          });
          state.crawledPages = [];
          state.inventory = [];
          state.qualityFindings = [];
          state.onPageFindings = [];
          state.summary = null;
          state.crawlWarnings = [];
          state.duplicatePagesSkipped = 0;
          state.robotsInfo = null;
        }

        const initProg = computeModule3Progress(state.steps);
        state.overallStatus = 'Running';
        state.progressPercent = initProg.percent;
        state.completedSteps = initProg.completed;
        state.totalSteps = initProg.total;
        state.currentTaskLabel = 'Starting website content & on-page SEO review...';
        await persistModule3State(state);

        const projectProfile: Record<string, string> = {
          businessName: targetProject.businessName || '',
          businessCategory: targetProject.businessCategory || '',
          productsServices: targetProject.productsServices || '',
          targetAudience: targetProject.targetAudience || '',
          targetLocations: targetProject.targetLocations || '',
          seoGoals: targetProject.seoGoals || '',
          description: (targetProject.description || '').slice(0, 600),
        };

        let anyFailed = false;
        let anyPartial = false;

        for (const stepId of stepsToRun) {
          const meta = MODULE3_STEPS_META.find((m) => m.stepId === stepId)!;
          state.currentStepId = stepId;
          state.currentTaskLabel = `${meta.label}...`;
          state.steps = {
            ...state.steps,
            [stepId]: {
              ...state.steps[stepId],
              status: 'Running',
              error: '',
              attempts: (state.steps[stepId]?.attempts || 0) + 1,
              updatedAtIso: new Date().toISOString(),
            },
          };
          const runningProg = computeModule3Progress(state.steps);
          state.progressPercent = runningProg.percent;
          state.completedSteps = runningProg.completed;
          await persistModule3State(state);

          try {
            const idToken = await auth.currentUser?.getIdToken().catch(() => undefined);
            const resp = await fetch('/api/module3/run-step', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
              },
              body: JSON.stringify({
                stepId,
                websiteUrl: state.websiteUrl,
                projectProfile,
                crawledPages: state.crawledPages,
                inventory: state.inventory,
                qualityFindings: state.qualityFindings,
                onPageFindings: state.onPageFindings,
              }),
            });

            const data = (await resp.json()) as {
              status: Module3StepStatus;
              summary?: string | Module3SummaryData;
              summaryText?: string;
              error?: string;
              aiError?: string;
              normalizedUrl?: string;
              robotsInfo?: Module1RobotsInfo;
              crawledPages?: Module3CrawledPage[];
              inventory?: Module3InventoryItem[];
              qualityFindings?: Module3QualityFinding[];
              onPageFindings?: Module3OnPageFinding[];
              duplicatePagesSkipped?: number;
              warnings?: string[];
            };

            if (!resp.ok || data.status === 'Failed') {
              throw new Error(data.error || `${meta.label} failed.`);
            }

            if (stepId === 'crawl') {
              state.crawledPages = data.crawledPages || [];
              state.inventory = data.inventory || [];
              state.robotsInfo = data.robotsInfo || null;
              state.duplicatePagesSkipped = data.duplicatePagesSkipped || 0;
              state.crawlWarnings = data.warnings || [];
              if (data.normalizedUrl) state.websiteUrl = data.normalizedUrl;
            } else if (stepId === 'content_quality') {
              state.qualityFindings = data.qualityFindings || [];
              if (data.inventory) state.inventory = data.inventory;
              if (state.summary) {
                state.summary = recomputeModule3Summary(state);
              }
            } else if (stepId === 'onpage_seo') {
              state.onPageFindings = data.onPageFindings || [];
              if (data.inventory) state.inventory = data.inventory;
              if (state.summary) {
                state.summary = recomputeModule3Summary(state);
              }
            } else if (stepId === 'intent_summary') {
              if (data.inventory) state.inventory = data.inventory;
              if (data.qualityFindings) state.qualityFindings = data.qualityFindings;
              if (data.summary && typeof data.summary === 'object') {
                state.summary = data.summary as Module3SummaryData;
              }
            }

            if (data.status === 'Partially Completed') anyPartial = true;

            const stepSummaryText =
              stepId === 'intent_summary'
                ? data.summaryText || 'Summary saved'
                : typeof data.summary === 'string'
                ? data.summary
                : 'Completed';

            state.steps = {
              ...state.steps,
              [stepId]: {
                ...state.steps[stepId],
                status: data.status,
                summary: stepSummaryText,
                error: data.aiError || '',
                updatedAtIso: new Date().toISOString(),
              },
            };
            const doneProg = computeModule3Progress(state.steps);
            state.progressPercent = doneProg.percent;
            state.completedSteps = doneProg.completed;
            await persistModule3State(state);
          } catch (stepErr) {
            anyFailed = true;
            const errMsg = stepErr instanceof Error ? stepErr.message : `${meta.label} failed.`;
            state.steps = {
              ...state.steps,
              [stepId]: {
                ...state.steps[stepId],
                status: 'Failed',
                summary: '',
                error: errMsg,
                updatedAtIso: new Date().toISOString(),
              },
            };
            const failProg = computeModule3Progress(state.steps);
            state.progressPercent = failProg.percent;
            state.completedSteps = failProg.completed;
            await persistModule3State(state);

            if (stepId === 'crawl') {
              break;
            }
          }
        }

        const finalProg = computeModule3Progress(state.steps);
        state.currentStepId = '';
        state.lastAnalysisIso = new Date().toISOString();
        state.progressPercent = finalProg.percent;
        state.completedSteps = finalProg.completed;
        state.totalSteps = finalProg.total;

        if (state.steps.crawl.status === 'Failed' || (anyFailed && state.crawledPages.length === 0)) {
          state.overallStatus = 'Failed';
          state.currentTaskLabel = 'Audit failed — website could not be crawled';
        } else if (anyFailed || anyPartial || finalProg.completed < finalProg.total) {
          state.overallStatus = 'Partially Completed';
          state.currentTaskLabel = state.steps.intent_summary.error
            ? 'Core content & on-page audits saved — AI search-intent review pending'
            : 'Audit partially completed — review findings or retry incomplete steps';
        } else {
          state.overallStatus = 'Completed';
          state.currentTaskLabel = 'Full Content & On-Page SEO Review completed';
        }

        await persistModule3State(state);
        await syncModule3ToWorkspace(targetProject, state);
      } finally {
        activeM3RunsRef.current.delete(projectId);
        setRunningModule3Ids((prev) => prev.filter((id) => id !== projectId));
      }
    },
    [user, projects, module3States, loadModule3State, persistModule3State, syncModule3ToWorkspace, showToast]
  );

  const startAutoWorkflow = useCallback(
    async (
      projectId: string,
      options?: {
        onlyIncomplete?: boolean;
        retryStepId?: 'crawl' | ModuleId;
        initialProject?: Project;
      }
    ) => {
      if (!user) return;
      if (activeRunsRef.current.has(projectId)) {
        showToast('Automatic workflow is already running for this project.', 'neutral');
        return;
      }

      const targetProjSnap = options?.initialProject || projects.find((p) => p.id === projectId);
      let workingProject: Project | null = targetProjSnap ? { ...targetProjSnap } : null;
      if (!workingProject) {
        try {
          const pSnap = await getDoc(doc(db, 'projects', projectId));
          if (pSnap.exists()) {
            workingProject = { id: pSnap.id, ...(pSnap.data() as Omit<Project, 'id'>) };
          }
        } catch {
          return;
        }
      }
      if (!workingProject) return;

      activeRunsRef.current.add(projectId);
      pauseRequestedRef.current.delete(projectId);
      setRunningProjectIds((prev) => (prev.includes(projectId) ? prev : [...prev, projectId]));

      // Load existing persisted run state if resuming or retrying
      let existingRun: WorkflowRunState | null = workflowRuns[projectId] || null;
      if (!existingRun) {
        existingRun = await loadWorkflowRun(projectId);
      }

      let state: WorkflowRunState =
        existingRun && (options?.onlyIncomplete || options?.retryStepId)
          ? {
              ...existingRun,
              steps: { ...existingRun.steps },
              logs: [...(existingRun.logs || [])],
              pagesCrawled: [...(existingRun.pagesCrawled || [])],
            }
          : makeInitialWorkflowState(user.uid, projectId);

      // Ensure all 13 step keys exist
      const base = makeInitialWorkflowState(user.uid, projectId);
      WORKFLOW_STEP_IDS.forEach((id) => {
        if (!state.steps[id]) state.steps[id] = base.steps[id];
      });

      const stepQueue: Array<'crawl' | ModuleId> = options?.retryStepId
        ? [options.retryStepId]
        : WORKFLOW_STEP_IDS.filter((id) => {
            if (!options?.onlyIncomplete) return true;
            const st = state.steps[id]?.status;
            return st === 'Pending' || st === 'Failed' || st === 'Running';
          });

      state = {
        ...state,
        overallStatus: 'Running',
        currentStepId: stepQueue[0] || '',
        currentTask: 'Initializing automatic SEO workflow...',
        logs: appendWorkflowLog(
          state.logs,
          'system',
          'info',
          options?.retryStepId
            ? `Retrying step: ${options.retryStepId}`
            : options?.onlyIncomplete
            ? `Resuming automatic workflow (${stepQueue.length} remaining steps)`
            : 'Started full automatic SEO workflow'
        ),
      };
      await persistWorkflowState(state);

      // Build upstream summary cache from saved Firestore modules
      const upstreamSummaries: Record<
        string,
        {
          moduleId: string;
          title: string;
          status: string;
          resultsSummary: string;
          entryCount: number;
          sampleEntries: string[];
        }
      > = {};

      for (const mId of MODULE_IDS) {
        try {
          const mSnap = await getDoc(doc(db, 'projects', projectId, 'modules', mId));
          if (mSnap.exists()) {
            const md = mSnap.data() as ModuleWorkspaceData;
            const mDef = SEO_MODULES_BY_ID[mId];
            const rawEntries = Array.isArray(md.entries) ? md.entries : [];
            upstreamSummaries[mId] = {
              moduleId: mId,
              title: mDef.title,
              status: md.status || 'Not Started',
              resultsSummary: (md.resultsSummary || '').slice(0, 600),
              entryCount: rawEntries.length,
              sampleEntries: rawEntries
                .slice(0, 3)
                .map((row) =>
                  mDef.columns
                    .map((c) => row[c.key])
                    .filter(Boolean)
                    .slice(0, 3)
                    .join(' · ')
                )
                .filter(Boolean),
            };
          }
        } catch {
          // Ignore unreadable module docs
        }
      }

      let failedSteps = 0;
      let partialSteps = 0;
      let pausedEarly = false;

      const updatedModuleStatuses: Record<ModuleId, ModuleStatus> = {
        ...DEFAULT_MODULE_STATUSES,
        ...workingProject.moduleStatuses,
      };

      try {
        for (const stepId of stepQueue) {
          if (pauseRequestedRef.current.has(projectId)) {
            pausedEarly = true;
            break;
          }

          const idToken = await auth.currentUser?.getIdToken().catch(() => undefined);
          const nowIso = new Date().toISOString();

          // ---- STEP 0: LIVE WEBSITE CRAWL ----
          if (stepId === 'crawl') {
            state.currentStepId = 'crawl';
            state.currentTask = `Crawling ${workingProject.websiteUrl}...`;
            state.steps.crawl = {
              ...state.steps.crawl,
              status: 'Running',
              task: 'Fetching accessible live website pages and extracting business details',
              error: '',
              attempts: (state.steps.crawl?.attempts || 0) + 1,
              updatedAtIso: nowIso,
            };
            await persistWorkflowState(state);

            try {
              const resp = await fetch('/api/analyze-website', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
                },
                body: JSON.stringify({
                  projectName: workingProject.name,
                  websiteUrl: workingProject.websiteUrl,
                }),
              });
              const data = (await resp.json()) as WebsiteAnalysisResponse;
              if (!resp.ok || data.analysisStatus === 'failed') {
                throw new Error(data.error || data.warning || 'Website could not be accessed.');
              }

              const pages = data.pagesAnalyzed || [];
              state.pagesCrawled = pages.slice(0, 15);

              // Update ONLY blank fields on the project profile so user-confirmed info is NEVER clobbered
              const ext = data.extracted;
              const patch: Record<string, string> = {};
              if (ext) {
                if (!workingProject.description?.trim() && ext.businessDescription?.trim()) {
                  patch.description = ext.businessDescription.trim().slice(0, 1500);
                  workingProject.description = patch.description;
                }
                if (!workingProject.businessCategory?.trim() && ext.businessCategory?.trim()) {
                  patch.businessCategory = ext.businessCategory.trim().slice(0, 120);
                  workingProject.businessCategory = patch.businessCategory;
                }
                if (!workingProject.productsServices?.trim() && ext.productsServices?.trim()) {
                  patch.productsServices = ext.productsServices.trim().slice(0, 1500);
                  workingProject.productsServices = patch.productsServices;
                }
                if (!workingProject.websiteInfo?.trim() && ext.websiteInfo?.trim()) {
                  patch.websiteInfo = ext.websiteInfo.trim().slice(0, 1500);
                  workingProject.websiteInfo = patch.websiteInfo;
                }
                if (!workingProject.targetLocations?.trim() && ext.availableLocations?.trim()) {
                  patch.targetLocations = ext.availableLocations.trim().slice(0, 500);
                  workingProject.targetLocations = patch.targetLocations;
                }
                if (
                  (!workingProject.businessName?.trim() ||
                    workingProject.businessName.trim() === workingProject.name.trim()) &&
                  ext.businessName?.trim()
                ) {
                  patch.businessName = ext.businessName.trim().slice(0, 140);
                  workingProject.businessName = patch.businessName;
                }
              }

              // Keep AI suggestions clearly separated — only populate blank fields, marked as AI Suggested in M01
              const sug = data.suggestions;
              if (sug) {
                if (!workingProject.targetAudience?.trim() && sug.targetAudience?.trim()) {
                  patch.targetAudience = sug.targetAudience.trim().slice(0, 1000);
                  workingProject.targetAudience = patch.targetAudience;
                }
                if (!workingProject.seoGoals?.trim() && sug.seoGoals?.trim()) {
                  patch.seoGoals = sug.seoGoals.trim().slice(0, 1500);
                  workingProject.seoGoals = patch.seoGoals;
                }
              }

              if (Object.keys(patch).length > 0) {
                await updateDoc(doc(db, 'projects', projectId), {
                  ...patch,
                  updatedAt: serverTimestamp(),
                });
              }

              const crawlStatus = data.analysisStatus === 'partial' ? 'Partially Completed' : 'Completed';
              if (crawlStatus === 'Partially Completed') partialSteps += 1;

              state.steps.crawl = {
                ...state.steps.crawl,
                status: crawlStatus,
                task: 'Crawl complete',
                summary: `Extracted details from ${pages.length} live ${pages.length === 1 ? 'page' : 'pages'}.`,
                evidence: pages.length > 0 ? `Pages: ${pages.slice(0, 4).join(', ')}` : 'Partial HTML extraction',
                error: data.warning || '',
                updatedAtIso: new Date().toISOString(),
              };
              state.logs = appendWorkflowLog(
                state.logs,
                'crawl',
                crawlStatus === 'Completed' ? 'success' : 'warning',
                `Crawled ${pages.length} live ${pages.length === 1 ? 'page' : 'pages'} and updated empty profile fields.`
              );
            } catch (err) {
              failedSteps += 1;
              const msg = err instanceof Error ? err.message : 'Website crawl failed.';
              state.steps.crawl = {
                ...state.steps.crawl,
                status: 'Failed',
                task: 'Crawl could not finish',
                summary: '',
                error: msg,
                updatedAtIso: new Date().toISOString(),
              };
              state.logs = appendWorkflowLog(state.logs, 'crawl', 'error', `Crawl failed: ${msg}`);
            }

            state.completedCount = countFinishedSteps(state.steps);
            await persistWorkflowState(state);
            continue;
          }

          // ---- STEPS 01–12: REAL MODULE EXECUTION ----
          const modDef = SEO_MODULES_BY_ID[stepId];
          state.currentStepId = stepId;
          state.currentTask = `Running Module ${stepId}: ${modDef.title}...`;
          state.steps[stepId] = {
            ...state.steps[stepId],
            status: 'Running',
            task: modDef.assistActionLabel,
            error: '',
            attempts: (state.steps[stepId]?.attempts || 0) + 1,
            updatedAtIso: nowIso,
          };
          await persistWorkflowState(state);

          try {
            const modRef = doc(db, 'projects', projectId, 'modules', stepId);
            const existingSnap = await getDoc(modRef);
            const existingDoc = existingSnap.exists()
              ? (existingSnap.data() as ModuleWorkspaceData)
              : null;

            const upstreamContext = modDef.upstreamModules
              .map((upId) => upstreamSummaries[upId])
              .filter(Boolean);

            const resp = await fetch('/api/assist-module', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
              },
              body: JSON.stringify({
                moduleId: modDef.id,
                moduleTitle: modDef.title,
                assistGoal: modDef.assistDescription,
                userPrompt:
                  stepId === '01'
                    ? 'Populate business priorities, suggested business type, audience segment, age group, and search intent strictly from accessible website info. Do NOT invent a client expectation quote—leave clientExpectation blank if no client brief exists.'
                    : '',
                targetUrl: existingDoc?.inputs?.targetUrl || '',
                projectProfile: {
                  projectName: workingProject.name,
                  websiteUrl: workingProject.websiteUrl,
                  businessName: workingProject.businessName,
                  businessCategory: workingProject.businessCategory,
                  description: workingProject.description,
                  websiteInfo: workingProject.websiteInfo || '',
                  productsServices: workingProject.productsServices,
                  targetAudience: workingProject.targetAudience,
                  targetLocations: workingProject.targetLocations,
                  seoGoals: workingProject.seoGoals,
                },
                upstreamContext,
                currentInputs: existingDoc?.inputs || {},
                inputFieldKeys: modDef.inputFields.map((f) => ({
                  key: f.key,
                  label: f.label,
                  options: f.options,
                })),
                columnKeys: modDef.columns.map((c) => ({
                  key: c.key,
                  label: c.label,
                  options: c.options,
                })),
                existingEntriesCount: existingDoc?.entries?.length || 0,
              }),
            });

            const data = (await resp.json()) as ModuleAssistResponse;
            if (!resp.ok || data.status === 'error') {
              throw new Error(data.error || `Module ${stepId} execution failed.`);
            }

            // Merge non-destructively with any existing user-entered fields
            const mergedInputs: Record<string, string> = { ...(existingDoc?.inputs || {}) };
            Object.entries(data.suggestedInputs || {}).forEach(([k, v]) => {
              if (!mergedInputs[k]?.trim() && typeof v === 'string' && v.trim()) {
                mergedInputs[k] = v.slice(0, 1500);
              }
            });

            // On Module 01, explicitly label AI-generated requirements as AI Suggested (NEVER Client Confirmed)
            if (stepId === '01') {
              let reqMap: Record<string, string> = {};
              try {
                reqMap = mergedInputs.reqStatusMap ? JSON.parse(mergedInputs.reqStatusMap) : {};
              } catch {
                reqMap = {};
              }
              const keysToTag = [
                'primaryObjective',
                'secondaryObjectives',
                'businessPriorities',
                'targetAudience',
                'businessType',
                'expectedTimeline',
                'clientExpectation',
              ];
              keysToTag.forEach((rk) => {
                if (!reqMap[rk]) {
                  if (rk === 'clientExpectation') {
                    reqMap[rk] = mergedInputs.clientExpectation?.trim()
                      ? 'AI Suggested'
                      : 'Awaiting Client Input';
                  } else if (rk === 'expectedTimeline') {
                    reqMap[rk] = mergedInputs.engagementTimeline?.trim()
                      ? 'AI Suggested'
                      : 'Awaiting Client Input';
                  } else {
                    reqMap[rk] = 'AI Suggested';
                  }
                }
              });
              mergedInputs.reqStatusMap = JSON.stringify(reqMap).slice(0, 1450);
            }

            const existingEntries: ModuleEntry[] = Array.isArray(existingDoc?.entries)
              ? existingDoc.entries
              : [];
            const newEntries = (data.suggestedEntries || []).map((row, idx) => {
              const cleaned: ModuleEntry = { id: generateSafeId(`auto${stepId}_${idx}`) };
              modDef.columns.forEach((col) => {
                cleaned[col.key] = String(row[col.key] || '').slice(0, 300);
              });
              return cleaned;
            });
            const mergedEntries = [...existingEntries, ...newEntries].slice(0, 40);

            const cleanNotes = existingDoc?.workingNotes?.trim()
              ? existingDoc.workingNotes.slice(0, 8000)
              : String(data.suggestedWorkingNotes || '').slice(0, 8000);
            const cleanSummary = existingDoc?.resultsSummary?.trim()
              ? existingDoc.resultsSummary.slice(0, 4000)
              : String(data.suggestedResultsSummary || '').slice(0, 4000);

            const pagesCount = data.pagesFetched?.length || 0;
            const { stepStatus, evidenceNote } = resolveHonestModuleStepStatus(stepId, pagesCount);
            if (stepStatus !== 'Completed') partialSteps += 1;

            const moduleDocStatus: ModuleStatus =
              stepStatus === 'Completed' ? 'Completed' : 'In Progress';
            updatedModuleStatuses[stepId] = moduleDocStatus;

            const cleanTasks: Record<string, boolean> = { ...(existingDoc?.taskStates || {}) };
            modDef.tasks.forEach((t) => {
              if (cleanTasks[t.id] === undefined) cleanTasks[t.id] = false;
            });

            const batch = writeBatch(db);
            if (existingDoc) {
              batch.update(modRef, {
                status: moduleDocStatus,
                inputs: mergedInputs,
                taskStates: cleanTasks,
                workingNotes: cleanNotes,
                resultsSummary: cleanSummary,
                entries: mergedEntries,
                revisionCount: (existingDoc.revisionCount || 0) + 1,
                updatedAt: serverTimestamp(),
              });
            } else {
              batch.set(modRef, {
                ownerId: user.uid,
                projectId,
                moduleId: stepId,
                status: moduleDocStatus,
                inputs: mergedInputs,
                taskStates: cleanTasks,
                workingNotes: cleanNotes,
                resultsSummary: cleanSummary,
                entries: mergedEntries,
                revisionCount: 1,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }

            const completedModulesCount = Object.values(updatedModuleStatuses).filter(
              (s) => s === 'Completed'
            ).length;
            batch.update(doc(db, 'projects', projectId), {
              moduleStatuses: updatedModuleStatuses,
              completedModulesCount,
              updatedAt: serverTimestamp(),
            });

            batch.set(doc(db, 'activities', generateSafeId('act')), {
              ownerId: user.uid,
              projectId,
              projectName: workingProject.name.slice(0, 120),
              moduleId: stepId,
              moduleName: modDef.title.slice(0, 80),
              action: `Auto-workflow: ${stepStatus} (${mergedEntries.length} records)`,
              createdAt: serverTimestamp(),
            });
            await batch.commit();

            // Cache summary for immediate downstream module handoff
            upstreamSummaries[stepId] = {
              moduleId: stepId,
              title: modDef.title,
              status: moduleDocStatus,
              resultsSummary: cleanSummary.slice(0, 600),
              entryCount: mergedEntries.length,
              sampleEntries: mergedEntries
                .slice(0, 3)
                .map((row) =>
                  modDef.columns
                    .map((c) => row[c.key])
                    .filter(Boolean)
                    .slice(0, 3)
                    .join(' · ')
                )
                .filter(Boolean),
            };

            state.steps[stepId] = {
              ...state.steps[stepId],
              status: stepStatus,
              task: stepStatus === 'Completed' ? 'Done' : stepStatus,
              summary: (cleanSummary || `${mergedEntries.length} structured records saved.`).slice(0, 260),
              evidence: evidenceNote,
              error: '',
              updatedAtIso: new Date().toISOString(),
            };
            state.logs = appendWorkflowLog(
              state.logs,
              stepId,
              stepStatus === 'Completed' ? 'success' : 'warning',
              `Module ${stepId}: ${stepStatus} — ${mergedEntries.length} records saved.`
            );
          } catch (err) {
            failedSteps += 1;
            const msg = err instanceof Error ? err.message : `Module ${stepId} failed.`;
            state.steps[stepId] = {
              ...state.steps[stepId],
              status: 'Failed',
              task: 'Execution failed',
              error: msg,
              updatedAtIso: new Date().toISOString(),
            };
            state.logs = appendWorkflowLog(state.logs, stepId, 'error', `Module ${stepId} failed: ${msg}`);
          }

          state.completedCount = countFinishedSteps(state.steps);
          await persistWorkflowState(state);
        }

        state.currentStepId = '';
        if (pausedEarly) {
          state.overallStatus = 'Paused';
          state.currentTask = 'Workflow paused by user — resume anytime.';
          state.logs = appendWorkflowLog(state.logs, 'system', 'info', 'Workflow paused safely.');
        } else if (failedSteps > 0 && state.completedCount === 0) {
          state.overallStatus = 'Failed';
          state.currentTask = 'Workflow stopped with errors. Retry failed steps.';
        } else if (failedSteps > 0 || partialSteps > 0) {
          state.overallStatus = 'Completed With Warnings';
          state.currentTask = 'Automatic steps finished. Review partial or awaiting-access items.';
        } else {
          state.overallStatus = 'Completed';
          state.currentTask = 'All workflow steps completed.';
        }
        state.completedCount = countFinishedSteps(state.steps);
        await persistWorkflowState(state);
      } finally {
        activeRunsRef.current.delete(projectId);
        pauseRequestedRef.current.delete(projectId);
        setRunningProjectIds((prev) => prev.filter((id) => id !== projectId));
      }
    },
    [user, projects, workflowRuns, loadWorkflowRun, persistWorkflowState, showToast]
  );

  const touchProjectOpened = useCallback(
    async (projectId: string): Promise<void> => {
      if (!user) return;
      setActiveProjectId(projectId);
      try {
        await updateDoc(doc(db, 'projects', projectId), {
          lastOpenedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking background update
      }
    },
    [user, setActiveProjectId]
  );

  const updateModuleStatusQuick = useCallback(
    async (projectId: string, moduleId: ModuleId, status: ModuleStatus) => {
      if (!user) return;
      const project = projects.find((p) => p.id === projectId);
      if (!project) return;
      const nextStatuses = {
        ...DEFAULT_MODULE_STATUSES,
        ...project.moduleStatuses,
        [moduleId]: status,
      };
      const completedCount = Object.values(nextStatuses).filter((s) => s === 'Completed').length;
      const batch = writeBatch(db);
      batch.update(doc(db, 'projects', projectId), {
        moduleStatuses: nextStatuses,
        completedModulesCount: completedCount,
        updatedAt: serverTimestamp(),
      });
      const modRef = doc(db, 'projects', projectId, 'modules', moduleId);
      try {
        const modSnap = await getDoc(modRef);
        if (modSnap.exists()) {
          batch.update(modRef, {
            status,
            updatedAt: serverTimestamp(),
          });
        }
        batch.set(doc(db, 'activities', generateSafeId('act')), {
          ownerId: user.uid,
          projectId,
          projectName: project.name.slice(0, 120),
          moduleId,
          moduleName: SEO_MODULES_BY_ID[moduleId].title,
          action: `Set Module ${moduleId} status to ${status}`,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
        showToast(`Module ${moduleId} marked ${status}`, 'success');
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `projects/${projectId}/modules/${moduleId}`);
      }
    },
    [user, projects, showToast]
  );

  const updateUserPreferences = useCallback(
    async (updates: {
      agencyName: string;
      displayName: string;
      defaultLocation: string;
      defaultExportFormat: ExportFormat;
    }) => {
      if (!user) return;
      const userRef = doc(db, 'users', user.uid);
      try {
        await updateDoc(userRef, {
          agencyName: updates.agencyName.trim().slice(0, 120),
          displayName: updates.displayName.trim().slice(0, 120),
          email: (user.email || '').slice(0, 160),
          defaultLocation: updates.defaultLocation.trim().slice(0, 120),
          defaultExportFormat: updates.defaultExportFormat,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                agencyName: updates.agencyName.trim().slice(0, 120),
                displayName: updates.displayName.trim().slice(0, 120),
                defaultLocation: updates.defaultLocation.trim().slice(0, 120),
                defaultExportFormat: updates.defaultExportFormat,
              }
            : prev
        );
        showToast('Workspace settings saved', 'success');
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user, showToast]
  );

  const triggerSampleWorkspace = useCallback(async () => {
    if (!user) throw new Error('Sign in required.');
    const firstProjectId = await loadSampleWorkspace(user.uid);
    setActiveProjectId(firstProjectId);
    setProfile((prev) => (prev ? { ...prev, sampleLoaded: true } : prev));
    showToast('Sample client projects loaded', 'success');
    return firstProjectId;
  }, [user, setActiveProjectId, showToast]);

  const openCreateProjectModal = useCallback(() => {
    setEditingProject(null);
    setProjectModalOpen(true);
  }, []);

  const openEditProjectModal = useCallback((project: Project) => {
    setEditingProject(project);
    setProjectModalOpen(true);
  }, []);

  const closeProjectModal = useCallback(() => {
    setProjectModalOpen(false);
    setEditingProject(null);
  }, []);

  const requestDeleteProject = useCallback((project: Project) => {
    setProjectToDelete(project);
  }, []);

  const cancelDeleteProject = useCallback(() => {
    setProjectToDelete(null);
  }, []);

  const value: WorkspaceContextValue = {
    user,
    authReady,
    profile,
    projects,
    activities,
    loadingData,
    dataError,
    activeProjectId: activeProject?.id || null,
    activeProject,
    setActiveProjectId,
    signIn,
    signOut,
    createProject,
    updateProject,
    updateProjectStatus,
    deleteProject,
    touchProjectOpened,
    updateModuleStatusQuick,
    updateUserPreferences,
    triggerSampleWorkspace,
    showToast,
    toast,
    dismissToast,
    projectModalOpen,
    editingProject,
    openCreateProjectModal,
    openEditProjectModal,
    closeProjectModal,
    projectToDelete,
    requestDeleteProject,
    cancelDeleteProject,
    workflowRuns,
    runningProjectIds,
    loadWorkflowRun,
    startAutoWorkflow,
    pauseAutoWorkflow,
    module1States,
    runningModule1Ids,
    loadModule1State,
    loadModule1ReportHistory,
    updateModule1StatePatch,
    saveModule1ReportSnapshot,
    runModule1Workflow,
    module2States,
    runningModule2Ids,
    loadModule2State,
    updateModule2Overview,
    runModule2Workflow,
    module3States,
    runningModule3Ids,
    loadModule3State,
    updateModule3InventoryItem,
    runModule3Workflow,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return ctx;
}
