import {
  doc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, generateSafeId, handleFirestoreError, OperationType } from './firebase';
import { DEFAULT_MODULE_STATUSES, SEO_MODULES_BY_ID } from '../config/modules';
import { ModuleId, ModuleStatus } from '../types/seo';

/**
 * Seeds a clean, realistic sample agency workspace strictly upon explicit user action.
 * Never fabricates fake SEO traffic, volume, or ranking metrics as real research results.
 * Total writes stay well under the 10-doc guideline for sample setup.
 */
export async function loadSampleWorkspace(ownerId: string): Promise<string> {
  const p1Id = generateSafeId('proj');
  const p2Id = generateSafeId('proj');

  const p1Statuses: Record<ModuleId, ModuleStatus> = {
    ...DEFAULT_MODULE_STATUSES,
    '01': 'Completed',
    '02': 'Completed',
    '03': 'In Progress',
    '04': 'In Progress',
    '09': 'In Progress',
  };

  const p2Statuses: Record<ModuleId, ModuleStatus> = {
    ...DEFAULT_MODULE_STATUSES,
    '01': 'Completed',
    '11': 'In Progress',
  };

  // Batch 1: Projects + User flag (required before creating subcollection docs because of Master Gate)
  try {
    const projectBatch = writeBatch(db);
    projectBatch.set(doc(db, 'projects', p1Id), {
      ownerId,
      name: 'Harborview Dental Group',
      websiteUrl: 'https://harborviewdental.example.com',
      businessName: 'Harborview Dental Group LLC',
      description:
        'Multi-location family and cosmetic dentistry practice focusing on preventive care, restorative treatments, and clear patient education across three regional offices.',
      websiteInfo:
        'Key sections: Home, Treatments & Services, Locations (Portland, South Portland, Falmouth), Patient Resources, About Clinical Team, Book Appointment.',
      productsServices:
        'Preventive checkups & cleanings, Invisalign clear aligners, dental implants, pediatric dentistry, emergency dental appointments',
      targetAudience:
        'Families, working professionals, and new residents seeking trustworthy local dental care within 20 minutes of each clinic.',
      targetLocations: 'Portland, ME · South Portland, ME · Falmouth, ME',
      businessCategory: 'Healthcare / Dental Practice',
      seoGoals:
        'Improve local discovery for core treatment pages, strengthen patient-friendly educational content, and standardize NAP consistency across all three clinics.',
      status: 'Active',
      moduleStatuses: p1Statuses,
      completedModulesCount: 2,
      lastOpenedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    projectBatch.set(doc(db, 'projects', p2Id), {
      ownerId,
      name: 'Northstar Industrial Supply',
      websiteUrl: 'https://northstarindustrial.example.com',
      businessName: 'Northstar Industrial Supply Co.',
      description:
        'B2B distributor providing safety equipment, calibrated maintenance tools, and bulk facility supplies for manufacturing and warehouse teams.',
      websiteInfo:
        'Key sections: Product Catalog, Safety Compliance Resources, Bulk Procurement Accounts, Request a Quote, Regional Distribution Info.',
      productsServices:
        'PPE & workplace safety gear, torque & calibration tools, facility maintenance consumables, custom procurement accounts',
      targetAudience:
        'Operations managers, EHS coordinators, and plant procurement leads at mid-sized manufacturing facilities.',
      targetLocations: 'United States (Midwest & Northeast)',
      businessCategory: 'B2B Industrial Distribution',
      seoGoals:
        'Organize commercial category pages by buyer intent, build practical specification guides, and increase qualified RFQ inquiries from organic search.',
      status: 'Active',
      moduleStatuses: p2Statuses,
      completedModulesCount: 1,
      lastOpenedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    projectBatch.update(doc(db, 'users', ownerId), {
      sampleLoaded: true,
      updatedAt: serverTimestamp(),
    });

    await projectBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'projects');
  }

  // Batch 2: Representative independent module drafts + initial activity entries (total 5 docs)
  try {
    const contentBatch = writeBatch(db);

    contentBatch.set(doc(db, 'projects', p1Id, 'modules', '01'), {
      ownerId,
      projectId: p1Id,
      moduleId: '01',
      status: 'Completed',
      inputs: {
        primaryStakeholder: 'Dr. Claire Morales, Managing Partner',
        approvalContact: 'Samira Patel, Practice Manager',
        engagementTimeline: '6-month agency retainer',
        reportingCadence: 'Monthly',
        brandVoiceNotes:
          'Calm, reassuring, plain-spoken clinical accuracy. Avoid exaggerated cosmetic promises or salesy urgency.',
        constraints:
          'All treatment claims must be reviewed by Dr. Morales before publishing. Follow state dental advertising guidelines.',
      },
      taskStates: { t1: true, t2: true, t3: true, t4: true, t5: true },
      workingNotes:
        'Stakeholder kickoff completed. Priority clinics for Q1 are Portland and South Portland; Falmouth expansion follows in Q2.',
      resultsSummary:
        'Discovery brief signed off. Focus centered on local treatment clarity, patient education guides, and accurate multi-location listings.',
      entries: [
        {
          id: 'obj_1',
          objective: 'Increase new-patient appointment requests from organic search',
          kpi: 'Booked online appointment forms (verified in practice CRM)',
          source: 'GA4 + Practice CRM',
          priority: 'High',
          status: 'Confirmed',
        },
        {
          id: 'obj_2',
          objective: 'Standardize local business details across all three offices',
          kpi: 'NAP consistency across priority local directories',
          source: 'Manual Citation Audit',
          priority: 'High',
          status: 'Confirmed',
        },
      ],
      revisionCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    contentBatch.set(doc(db, 'projects', p1Id, 'modules', '04'), {
      ownerId,
      projectId: p1Id,
      moduleId: '04',
      status: 'In Progress',
      inputs: {
        seedTopics: 'family dentistry, dental implants, invisalign consultation, emergency dentist',
        dataSource: 'Manual planning log — pending Google Search Console export',
        languageMarket: 'English — Greater Portland, ME',
        intentFocus: 'Local Service Intent',
        negativeTerms: 'dental school, jobs, salary, DIY whitening',
      },
      taskStates: { t1: true, t2: false, t3: true, t4: false, t5: true },
      workingNotes:
        'Verified search volumes will be pasted directly from the client’s Search Console and Keyword Planner exports once access is granted.',
      resultsSummary:
        'Initial seed topic structure drafted. Volumes intentionally left blank pending verified tool export.',
      entries: [
        {
          id: 'kw_1',
          keyword: 'family dentist portland me',
          intent: 'Transactional',
          cluster: 'Preventive & Family Care',
          targetPage: '/locations/portland',
          priority: 'High',
          volume: '—',
        },
        {
          id: 'kw_2',
          keyword: 'invisalign consultation questions',
          intent: 'Informational',
          cluster: 'Clear Aligners',
          targetPage: '/blog/invisalign-consultation-guide',
          priority: 'Medium',
          volume: '—',
        },
      ],
      revisionCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    contentBatch.set(doc(db, 'projects', p1Id, 'modules', '09'), {
      ownerId,
      projectId: p1Id,
      moduleId: '09',
      status: 'In Progress',
      inputs: {
        targetUrl: 'https://harborviewdental.example.com/services/dental-implants',
        titleTag: 'Dental Implants in Portland, ME | Harborview Dental Group',
        metaDescription:
          'Learn how dental implants restore comfort and function at Harborview Dental Group. Review what to expect during consultation across our Maine offices.',
        h1Heading: 'Dental Implants in Greater Portland',
        structureNotes:
          'Add clear step-by-step consultation overview, recovery timeline expectations, and FAQ section reviewed by clinical lead.',
        internalLinks: '/locations/portland, /about/clinical-team, /contact',
      },
      taskStates: { t1: true, t2: true, t3: true, t4: false, t5: false },
      workingNotes:
        'Metadata drafted for client review. Final medical wording awaiting approval from Dr. Morales.',
      resultsSummary:
        'Primary dental implants landing page title and meta description ready for stakeholder review.',
      entries: [
        {
          id: 'op_1',
          url: '/services/dental-implants',
          titleTag: 'Dental Implants in Portland, ME | Harborview Dental Group',
          metaLen: '149',
          h1Defined: 'Defined',
          links: '3 internal links',
          status: 'Ready',
        },
      ],
      revisionCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    contentBatch.set(doc(db, 'activities', generateSafeId('act')), {
      ownerId,
      projectId: p1Id,
      projectName: 'Harborview Dental Group',
      moduleId: '01',
      moduleName: SEO_MODULES_BY_ID['01'].title,
      action: 'Completed client discovery brief and marked Module 01 complete',
      createdAt: serverTimestamp(),
    });

    contentBatch.set(doc(db, 'activities', generateSafeId('act')), {
      ownerId,
      projectId: p2Id,
      projectName: 'Northstar Industrial Supply',
      moduleId: '',
      moduleName: 'Project Management',
      action: 'Created sample client project workspace',
      createdAt: serverTimestamp(),
    });

    await contentBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `projects/${p1Id}/modules`);
  }

  return p1Id;
}
