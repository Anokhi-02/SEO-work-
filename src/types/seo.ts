export type ModuleId =
  | '01'
  | '02'
  | '03'
  | '04'
  | '05'
  | '06'
  | '07'
  | '08'
  | '09'
  | '10'
  | '11'
  | '12';

export type ModuleStatus = 'Not Started' | 'In Progress' | 'Completed';

export type ProjectStatus = 'Active' | 'Paused' | 'Completed' | 'Archived';

export type ExportFormat = 'markdown' | 'csv' | 'json';

export interface UserProfile {
  userId: string;
  agencyName: string;
  displayName: string;
  email: string;
  defaultLocation: string;
  defaultExportFormat: ExportFormat;
  sampleLoaded: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Project {
  id: string;
  ownerId: string;
  name: string;
  websiteUrl: string;
  businessName: string;
  description: string;
  websiteInfo?: string;
  productsServices: string;
  targetAudience: string;
  targetLocations: string;
  businessCategory: string;
  seoGoals: string;
  status: ProjectStatus;
  moduleStatuses: Record<ModuleId, ModuleStatus>;
  completedModulesCount: number;
  lastOpenedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ProjectProfileFieldKey =
  | 'businessName'
  | 'websiteUrl'
  | 'businessCategory'
  | 'description'
  | 'websiteInfo'
  | 'productsServices'
  | 'targetAudience'
  | 'targetLocations'
  | 'seoGoals';

export interface WebsiteAnalysisResponse {
  analysisStatus: 'success' | 'partial' | 'failed';
  normalizedUrl?: string;
  pagesAnalyzed?: string[];
  extracted?: {
    businessName: string;
    businessCategory: string;
    businessDescription: string;
    productsServices: string;
    websiteInfo: string;
    availableLocations: string;
  };
  suggestions?: {
    targetAudience: string;
    seoGoals: string;
  };
  uncertainFields?: string[];
  notes?: string;
  warning?: string;
  error?: string;
}

export type ProjectFormData = {
  name: string;
  websiteUrl: string;
  businessName: string;
  description: string;
  websiteInfo: string;
  productsServices: string;
  targetAudience: string;
  targetLocations: string;
  businessCategory: string;
  seoGoals: string;
  status: ProjectStatus;
};

export interface ModuleEntry {
  id: string;
  [key: string]: string;
}

export interface ModuleWorkspaceData {
  ownerId: string;
  projectId: string;
  moduleId: ModuleId;
  status: ModuleStatus;
  inputs: Record<string, string>;
  taskStates: Record<string, boolean>;
  workingNotes: string;
  resultsSummary: string;
  entries: ModuleEntry[];
  revisionCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ModuleSnapshot {
  id: string;
  ownerId: string;
  projectId: string;
  moduleId: ModuleId;
  label: string;
  status: ModuleStatus;
  inputs: Record<string, string>;
  taskStates: Record<string, boolean>;
  workingNotes: string;
  resultsSummary: string;
  entries: ModuleEntry[];
  createdAt?: unknown;
}

export interface ActivityLog {
  id: string;
  ownerId: string;
  projectId: string;
  projectName: string;
  moduleId: string;
  moduleName: string;
  action: string;
  createdAt?: unknown;
}

export interface ModuleInputField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'url';
  placeholder: string;
  helper?: string;
  options?: string[];
  maxLength?: number;
}

export interface ModuleTableColumn {
  key: string;
  label: string;
  type: 'text' | 'select';
  placeholder: string;
  options?: string[];
  width?: string;
  mono?: boolean;
}

export interface ModuleTaskItem {
  id: string;
  label: string;
  description: string;
}

export type ModulePhase = 'Foundation' | 'Research' | 'Planning' | 'Execution' | 'Measurement';

export interface SeoModuleDefinition {
  id: ModuleId;
  slug: string;
  title: string;
  shortTitle: string;
  phase: ModulePhase;
  overview: string;
  deliverableSummary: string;
  relevantProjectFields: ProjectProfileFieldKey[];
  upstreamModules: ModuleId[];
  assistActionLabel: string;
  assistDescription: string;
  scopeNotes: string[];
  tasks: ModuleTaskItem[];
  inputFields: ModuleInputField[];
  tableTitle: string;
  tableDescription: string;
  entryLabel: string;
  columns: ModuleTableColumn[];
  workingNotesPlaceholder: string;
  resultsPlaceholder: string;
}

export interface ModuleAssistResponse {
  status: 'success' | 'error';
  pagesFetched?: string[];
  suggestedInputs?: Record<string, string>;
  suggestedEntries?: ModuleEntry[];
  suggestedWorkingNotes?: string;
  suggestedResultsSummary?: string;
  rationale?: string;
  error?: string;
}

export type WorkflowStepStatus =
  | 'Pending'
  | 'Running'
  | 'Completed'
  | 'Partially Completed'
  | 'Failed'
  | 'Awaiting External Access';

export type WorkflowOverallStatus =
  | 'Idle'
  | 'Running'
  | 'Paused'
  | 'Completed'
  | 'Completed With Warnings'
  | 'Failed';

export interface WorkflowStepState {
  stepId: 'crawl' | ModuleId;
  label: string;
  status: WorkflowStepStatus;
  task: string;
  summary: string;
  evidence: string;
  error: string;
  attempts: number;
  updatedAtIso: string;
}

export interface WorkflowLogEntry {
  id: string;
  stepId: string;
  level: 'info' | 'success' | 'warning' | 'error';
  message: string;
  timestampIso: string;
}

export interface WorkflowRunState {
  ownerId: string;
  projectId: string;
  overallStatus: WorkflowOverallStatus;
  currentStepId: string;
  currentTask: string;
  completedCount: number;
  totalSteps: number;
  steps: Record<string, WorkflowStepState>;
  logs: WorkflowLogEntry[];
  pagesCrawled: string[];
  startedAt?: unknown;
  updatedAt?: unknown;
}

export type RequirementVerificationStatus =
  | 'AI Suggested'
  | 'Client Confirmed'
  | 'Worker Verified'
  | 'Awaiting Client Input'
  | 'Not Available';

// ---- Module 1: Complete Automated Client & Goal Understanding Types ----

export type Module1Provenance =
  | 'Extracted'
  | 'AI Inferred'
  | 'Observed'
  | 'Worker Approved'
  | 'Client Confirmed'
  | 'Client Provided';

export type Module1StepId =
  | 'crawl'
  | 'extract_business'
  | 'analyze_objectives'
  | 'analyze_audience'
  | 'generate_goals'
  | 'build_report';

export type Module1StepStatus =
  | 'Pending'
  | 'Running'
  | 'Completed'
  | 'Partially Completed'
  | 'Failed'
  | 'Awaiting External Data';

export type Module1OverallStatus =
  | 'Idle'
  | 'Running'
  | 'Completed'
  | 'Partially Completed'
  | 'Failed';

export interface Module1StepState {
  stepId: Module1StepId;
  order: number;
  label: string;
  description: string;
  status: Module1StepStatus;
  summary: string;
  error: string;
  attempts: number;
  updatedAtIso: string;
}

export interface Module1CrawledPage {
  url: string;
  canonicalUrl: string;
  pageType: string;
  title: string;
  metaDescription: string;
  ogSiteName: string;
  headings: string[];
  navLinks: string[];
  jsonLd: string[];
  textExcerpt: string;
  wordCount: number;
  contactHints: string[];
  httpStatus: number;
}

export interface Module1RobotsInfo {
  checked: boolean;
  url: string;
  found: boolean;
  homepageAllowed: boolean;
  disallowedPaths: string[];
  note: string;
}

export interface Module1SourcedValue {
  value: string;
  sourceUrl: string;
  provenance: Module1Provenance;
}

export interface Module1OfferingItem {
  name: string;
  description: string;
  category: string;
  sourceUrl: string;
  provenance: Module1Provenance;
}

export interface Module1ImportantPage {
  title: string;
  url: string;
  pageType: string;
  summary: string;
}

export interface Module1BusinessOverview {
  businessName: Module1SourcedValue;
  industry: Module1SourcedValue;
  businessCategory: Module1SourcedValue;
  businessModel: {
    value: string;
    evidence: string;
    sourceUrl: string;
    provenance: Module1Provenance;
  };
  websitePurpose: Module1SourcedValue;
  location: Module1SourcedValue;
  productsServices: Module1OfferingItem[];
  mainCategories: string[];
  importantPages: Module1ImportantPage[];
  missingDetails: string[];
  summary: string;
  updatedAtIso: string;
}

export interface Module1ObjectiveItem {
  id: string;
  title: string;
  description: string;
  whyIdentified: string;
  sourceUrl: string;
  provenance: Module1Provenance;
}

export interface Module1ConversionOpportunity {
  opportunity: string;
  evidence: string;
  pageUrl: string;
  whyItMatters: string;
  provenance: Module1Provenance;
}

export interface Module1GrowthOpportunity {
  opportunity: string;
  reasoning: string;
  sourceUrl: string;
  provenance: Module1Provenance;
}

export interface Module1BusinessNeeds {
  primaryBusinessPurpose: {
    statement: string;
    evidence: string;
    sourceUrl: string;
    provenance: Module1Provenance;
  };
  potentialObjectives: Module1ObjectiveItem[];
  importantOfferings: Array<{
    name: string;
    role: string;
    sourceUrl: string;
  }>;
  conversionOpportunities: Module1ConversionOpportunity[];
  growthOpportunities: Module1GrowthOpportunity[];
  limitations: string[];
  clientBriefUsed: boolean;
  updatedAtIso: string;
}

export interface Module1AudienceSegment {
  id: string;
  name: string;
  type: 'B2B' | 'B2C' | 'Both' | 'Unable to Verify';
  description: string;
  needs: string[];
  evidence: string;
  sourceUrls: string[];
  provenance: 'Observed' | 'AI Inferred';
}

export interface Module1IntentSignal {
  queryOrTopic: string;
  evidence: string;
  sourceUrl: string;
}

export interface Module1TargetAudience {
  classification: 'B2B' | 'B2C' | 'B2B & B2C' | 'Unable to Verify';
  classificationEvidence: string;
  segments: Module1AudienceSegment[];
  potentialLocations: Array<{
    location: string;
    basis: string;
    sourceUrl: string;
    provenance: 'Observed' | 'AI Inferred';
  }>;
  searchIntentSignals: {
    informational: Module1IntentSignal[];
    commercial: Module1IntentSignal[];
    transactional: Module1IntentSignal[];
  };
  evidenceBasedDemographics: Array<{
    label: string;
    value: string;
    sourceUrl: string;
  }>;
  omittedDemographicsNote: string;
  limitations: string[];
  updatedAtIso: string;
}

export type Module1GoalStatus =
  | 'AI Recommended'
  | 'Worker Approved'
  | 'Worker Edited'
  | 'Client Confirmed'
  | 'Dismissed';

export interface Module1SeoGoal {
  id: string;
  title: string;
  category: string;
  priority: 'High' | 'Medium' | 'Low';
  reasoning: string;
  evidence: string;
  sourceUrls: string[];
  proposedMetrics: string[];
  status: Module1GoalStatus;
  provenance: Module1Provenance;
}

export interface Module1SeoGoalsResult {
  primaryGoal: Module1SeoGoal;
  secondaryGoals: Module1SeoGoal[];
  externalDataNotice: string;
  updatedAtIso: string;
}

export interface Module1FinalReport {
  id: string;
  generatedAtIso: string;
  websiteUrl: string;
  businessName: string;
  executiveSummary: string;
  businessOverviewSummary: string;
  businessNeedsSummary: string;
  targetAudienceSummary: string;
  primaryGoal: Module1SeoGoal | null;
  secondaryGoals: Module1SeoGoal[];
  keyInsights: string[];
  missingInformation: string[];
  sourceUrls: Array<{ url: string; pageType: string; title: string }>;
  externalDataNotice: string;
  clientBriefIncluded: boolean;
}

export interface Module1AnalysisState {
  ownerId: string;
  projectId: string;
  websiteUrl: string;
  overallStatus: Module1OverallStatus;
  currentStepId: Module1StepId | '';
  currentTaskLabel: string;
  progressPercent: number;
  lastUpdatedIso: string;
  clientBriefText: string;
  clientBriefFileName: string;
  robotsInfo: Module1RobotsInfo | null;
  duplicatePagesSkipped: number;
  crawlWarnings: string[];
  crawledPages: Module1CrawledPage[];
  steps: Record<Module1StepId, Module1StepState>;
  businessOverview: Module1BusinessOverview | null;
  businessNeeds: Module1BusinessNeeds | null;
  targetAudience: Module1TargetAudience | null;
  seoGoals: Module1SeoGoalsResult | null;
  finalReport: Module1FinalReport | null;
  updatedAt?: unknown;
}

export interface Module1ReportHistoryItem {
  id: string;
  ownerId: string;
  projectId: string;
  label: string;
  websiteUrl: string;
  businessName: string;
  generatedAtIso: string;
  report: Module1FinalReport;
  createdAt?: unknown;
}

// ---- Module 2: Business Overview Types ----

export type Module2Provenance =
  | 'Extracted'
  | 'From Module 1'
  | 'AI Inferred'
  | 'Worker Edited'
  | 'Unavailable';

export type Module2StepId =
  | 'crawl'
  | 'extract_facts'
  | 'ai_analyze'
  | 'finalize';

export type Module2StepStatus =
  | 'Pending'
  | 'Running'
  | 'Completed'
  | 'Partially Completed'
  | 'Failed';

export type Module2OverallStatus =
  | 'Idle'
  | 'Running'
  | 'Completed'
  | 'Partially Completed'
  | 'Failed';

export interface Module2StepState {
  stepId: Module2StepId;
  order: number;
  label: string;
  description: string;
  status: Module2StepStatus;
  summary: string;
  error: string;
  attempts: number;
  updatedAtIso: string;
}

export interface Module2EvidenceField {
  value: string;
  sourceUrl: string;
  evidence: string;
  provenance: Module2Provenance;
}

export interface Module2ProductServiceItem {
  id: string;
  name: string;
  description: string;
  category: string;
  itemType: 'Product' | 'Service' | 'Category' | 'Offering';
  sourceUrl: string;
  evidence: string;
  provenance: Module2Provenance;
}

export interface Module2CategoryItem {
  id: string;
  name: string;
  description: string;
  sourceUrl: string;
  evidence: string;
  provenance: Module2Provenance;
}

export interface Module2LocationItem {
  id: string;
  location: string;
  role: string;
  sourceUrl: string;
  evidence: string;
  provenance: Module2Provenance;
}

export interface Module2ImportantInfoItem {
  id: string;
  label: string;
  value: string;
  sourceUrl: string;
  evidence: string;
  provenance: Module2Provenance;
}

export interface Module2SourceRecord {
  url: string;
  pageType: string;
  title: string;
  httpStatus: number;
  wordCount: number;
  citationCount: number;
}

export interface Module2BusinessOverviewData {
  businessName: Module2EvidenceField;
  industry: Module2EvidenceField;
  businessCategory: Module2EvidenceField;
  businessModel: Module2EvidenceField;
  businessPurpose: Module2EvidenceField;
  targetMarket: Module2EvidenceField;
  operatingLocations: Module2LocationItem[];
  productsServices: Module2ProductServiceItem[];
  categories: Module2CategoryItem[];
  importantInfo: Module2ImportantInfoItem[];
  unavailableDetails: string[];
  updatedAtIso: string;
}

export interface Module2AnalysisState {
  ownerId: string;
  projectId: string;
  websiteUrl: string;
  overallStatus: Module2OverallStatus;
  currentStepId: Module2StepId | '';
  currentTaskLabel: string;
  progressPercent: number;
  lastAnalysisIso: string;
  lastUpdatedIso: string;
  module1Used: boolean;
  module1BusinessName: string;
  robotsInfo: Module1RobotsInfo | null;
  duplicatePagesSkipped: number;
  crawlWarnings: string[];
  crawledPages: Module1CrawledPage[];
  steps: Record<Module2StepId, Module2StepState>;
  overview: Module2BusinessOverviewData | null;
  sources: Module2SourceRecord[];
  updatedAt?: unknown;
}

// ---- Module 3: Current SEO & Content Review Types ----

export type Module3StepId =
  | 'crawl'
  | 'content_quality'
  | 'onpage_seo'
  | 'intent_summary';

export type Module3StepStatus =
  | 'Pending'
  | 'Running'
  | 'Completed'
  | 'Partially Completed'
  | 'Failed';

export type Module3OverallStatus =
  | 'Idle'
  | 'Running'
  | 'Completed'
  | 'Partially Completed'
  | 'Failed';

export type Module3Severity = 'Critical' | 'Warning' | 'Info';

export type Module3PageState =
  | 'Strong'
  | 'Needs Refresh'
  | 'Outdated'
  | 'Thin'
  | 'Overlapping';

export type Module3PageAction =
  | 'Keep'
  | 'Update'
  | 'Expand'
  | 'Consolidate'
  | 'Retire';

export type Module3QualityCategory =
  | 'Thin Content'
  | 'Duplicate Content'
  | 'Missing Information'
  | 'Outdated Information'
  | 'Search-Intent Relevance';

export type Module3OnPageElement =
  | 'Title Tag'
  | 'Meta Description'
  | 'Headings'
  | 'Image Alt Text'
  | 'Internal Links'
  | 'Canonical Tag';

export interface Module3StepState {
  stepId: Module3StepId;
  order: number;
  label: string;
  description: string;
  status: Module3StepStatus;
  summary: string;
  error: string;
  attempts: number;
  updatedAtIso: string;
}

export interface Module3CrawledPage {
  url: string;
  canonicalUrl: string;
  declaredCanonical: string;
  pageType: string;
  httpStatus: number;
  title: string;
  metaDescription: string;
  ogDescription?: string;
  h1s: string[];
  h2s: string[];
  h3s: string[];
  headingOrderIssues: string[];
  imgTotal: number;
  imgMissingAlt: number;
  imgMissingAltSamples: string[];
  internalLinksCount: number;
  internalLinksSample: string[];
  genericAnchors: string[];
  wordCount: number;
  textExcerpt: string;
  staleYears: string[];
  hasContactSignals: boolean;
  hasSchema: boolean;
  schemaTypes: string[];
  noindex: boolean;
  titleHash?: string;
}

export interface Module3InventoryItem {
  id: string;
  url: string;
  title: string;
  pageType: string;
  httpStatus: number;
  wordCount: number;
  state: Module3PageState;
  action: Module3PageAction;
  qualityIssuesCount: number;
  onPageIssuesCount: number;
  searchIntent: string;
  intentAlignment: 'Aligned' | 'Partial' | 'Misaligned' | 'Unchecked';
  notes: string;
  workerEdited: boolean;
  // Measured on-page quick fields
  titleLength: number;
  metaLength: number;
  h1Count: number;
  imgTotal: number;
  imgMissingAlt: number;
  internalLinksCount: number;
  canonicalStatus: 'Valid Self' | 'Points Elsewhere' | 'Missing' | 'Invalid';
}

export interface Module3QualityFinding {
  id: string;
  url: string;
  category: Module3QualityCategory;
  severity: Module3Severity;
  title: string;
  evidence: string;
  recommendedAction: string;
  source: 'Deterministic' | 'AI Reviewed' | 'Worker Edited';
}

export interface Module3OnPageFinding {
  id: string;
  url: string;
  element: Module3OnPageElement;
  severity: Module3Severity;
  title: string;
  evidence: string;
  recommendedAction: string;
  source: 'Deterministic' | 'Worker Edited';
}

export interface Module3SummaryData {
  totalPages: number;
  strongPages: number;
  needsRefreshPages: number;
  outdatedOrThinPages: number;
  overlappingPages: number;
  totalQualityFindings: number;
  totalOnPageFindings: number;
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  categoryCounts: Record<string, number>;
  topPriorities: Array<{
    url: string;
    severity: Module3Severity;
    issue: string;
    action: string;
  }>;
  aiIntentChecked: boolean;
  aiExecutiveSummary: string;
  aiNote: string;
  generatedAtIso: string;
}

export interface Module3AnalysisState {
  ownerId: string;
  projectId: string;
  websiteUrl: string;
  overallStatus: Module3OverallStatus;
  currentStepId: Module3StepId | '';
  currentTaskLabel: string;
  progressPercent: number;
  completedSteps: number;
  totalSteps: number;
  lastAnalysisIso: string;
  lastUpdatedIso: string;
  robotsInfo: Module1RobotsInfo | null;
  duplicatePagesSkipped: number;
  crawlWarnings: string[];
  crawledPages: Module3CrawledPage[];
  inventory: Module3InventoryItem[];
  qualityFindings: Module3QualityFinding[];
  onPageFindings: Module3OnPageFinding[];
  summary: Module3SummaryData | null;
  steps: Record<Module3StepId, Module3StepState>;
  updatedAt?: unknown;
}

