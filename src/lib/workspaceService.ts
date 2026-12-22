import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { createCleanSlateState } from '../data/seedData';
import type {
  AgentProfile,
  ContentCampaign,
  CrmLead,
  RevenueEntry,
  SupervisorAudit,
  SwarmMessage,
  SwarmState,
  WorkspaceProfile,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';

const DEMO_STORAGE_KEY = 'awe_command_clean_v2';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') {
    return val;
  }
  return new Date().toISOString();
}

export function loadDemoState(): SwarmState {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SwarmState;
      if (parsed && parsed.workspace && Array.isArray(parsed.agents)) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupted local storage and reseed cleanly
  }
  const clean = createCleanSlateState('demo-operator');
  saveDemoState(clean);
  return clean;
}

export function saveDemoState(state: SwarmState): void {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function resetDemoState(): SwarmState {
  const fresh = createCleanSlateState('demo-operator');
  saveDemoState(fresh);
  return fresh;
}

export async function loadFirestoreWorkspace(uid: string): Promise<SwarmState> {
  let workspace: WorkspaceProfile | null = null;
  try {
    const wsSnap = await getDoc(doc(db, 'users', uid));
    if (wsSnap.exists()) {
      const d = wsSnap.data();
      workspace = {
        id: wsSnap.id,
        ownerId: String(d.ownerId),
        companyName: String(d.companyName),
        dailyRevenueTarget: Number(d.dailyRevenueTarget ?? 100),
        automationMode: d.automationMode ?? 'assisted',
        webhookUrl: String(d.webhookUrl ?? ''),
        seeded: Boolean(d.seeded),
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  if (!workspace) {
    const nowIso = new Date().toISOString();
    const initial: WorkspaceProfile = {
      id: uid,
      ownerId: uid,
      companyName: 'AWE Company',
      dailyRevenueTarget: 100,
      automationMode: 'assisted',
      webhookUrl: '',
      seeded: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    try {
      await setDoc(doc(db, 'users', uid), {
        ownerId: uid,
        companyName: initial.companyName,
        dailyRevenueTarget: initial.dailyRevenueTarget,
        automationMode: initial.automationMode,
        webhookUrl: initial.webhookUrl,
        seeded: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
    }
    workspace = initial;
  }

  const fetchCollection = async <T>(
    colName: string,
    mapper: (id: string, data: Record<string, unknown>) => T,
  ): Promise<T[]> => {
    try {
      const q = query(
        collection(db, colName),
        where('ownerId', '==', uid),
        limit(50),
      );
      const snap = await getDocs(q);
      return snap.docs.map((docSnap) =>
        mapper(docSnap.id, docSnap.data() as Record<string, unknown>),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colName);
    }
  };

  const [agents, messages, leads, campaigns, revenue, audits] = await Promise.all([
    fetchCollection<AgentProfile>('agents', (id, d) => ({
      id,
      ownerId: String(d.ownerId),
      name: String(d.name),
      role: String(d.role),
      department: d.department as AgentProfile['department'],
      specialty: String(d.specialty),
      status: d.status as AgentProfile['status'],
      modelProfile: String(d.modelProfile),
      efficiencyNote: String(d.efficiencyNote ?? ''),
      tasksCompleted: Number(d.tasksCompleted ?? 0),
      revenueAttributed: Number(d.revenueAttributed ?? 0),
      systemPrompt: String(d.systemPrompt),
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    })),
    fetchCollection<SwarmMessage>('messages', (id, d) => ({
      id,
      ownerId: String(d.ownerId),
      fromAgentId: String(d.fromAgentId),
      fromAgentName: String(d.fromAgentName),
      toAgentId: String(d.toAgentId),
      toAgentName: String(d.toAgentName),
      channel: d.channel as SwarmMessage['channel'],
      content: String(d.content),
      messageType: d.messageType as SwarmMessage['messageType'],
      status: (d.status as SwarmMessage['status']) ?? 'open',
      createdAt: toIsoString(d.createdAt),
    })),
    fetchCollection<CrmLead>('leads', (id, d) => ({
      id,
      ownerId: String(d.ownerId),
      companyName: String(d.companyName),
      contactName: String(d.contactName),
      industry: String(d.industry),
      serviceType: String(d.serviceType),
      dealValue: Number(d.dealValue ?? 0),
      stage: d.stage as CrmLead['stage'],
      assignedAgentId: String(d.assignedAgentId),
      outreachDraft: String(d.outreachDraft ?? ''),
      notes: String(d.notes ?? ''),
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    })),
    fetchCollection<ContentCampaign>('campaigns', (id, d) => ({
      id,
      ownerId: String(d.ownerId),
      creatorName: String(d.creatorName),
      platform: d.platform as ContentCampaign['platform'],
      title: String(d.title),
      cpmRate: Number(d.cpmRate ?? 0),
      views: Number(d.views ?? 0),
      estimatedPayout: Number(d.estimatedPayout ?? 0),
      status: d.status as ContentCampaign['status'],
      hookScript: String(d.hookScript ?? ''),
      assignedAgentId: String(d.assignedAgentId),
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    })),
    fetchCollection<RevenueEntry>('revenue', (id, d) => ({
      id,
      ownerId: String(d.ownerId),
      source: String(d.source),
      category: d.category as RevenueEntry['category'],
      amount: Number(d.amount ?? 0),
      description: String(d.description),
      relatedId: String(d.relatedId ?? ''),
      recordedDate: String(d.recordedDate),
      createdAt: toIsoString(d.createdAt),
    })),
    fetchCollection<SupervisorAudit>('audits', (id, d) => ({
      id,
      ownerId: String(d.ownerId),
      summary: String(d.summary),
      efficiencyRating: d.efficiencyRating as SupervisorAudit['efficiencyRating'],
      alertsCount: Number(d.alertsCount ?? 0),
      recommendations: String(d.recommendations ?? ''),
      dailyRevenueSnapshot: Number(d.dailyRevenueSnapshot ?? 0),
      targetSnapshot: Number(d.targetSnapshot ?? 100),
      createdAt: toIsoString(d.createdAt),
    })),
  ]);

  messages.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  leads.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  campaigns.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  revenue.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  audits.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    workspace,
    agents,
    messages,
    leads,
    campaigns,
    revenue,
    audits,
  };
}

export async function seedFirestoreWorkspace(uid: string): Promise<SwarmState> {
  const seed = createCleanSlateState(uid);
  const batch = writeBatch(db);

  for (const agent of seed.agents) {
    batch.set(doc(db, 'agents', `${agent.id}-${uid.slice(0, 6)}`), {
      ownerId: uid,
      name: agent.name,
      role: agent.role,
      department: agent.department,
      specialty: agent.specialty,
      status: agent.status,
      modelProfile: agent.modelProfile,
      efficiencyNote: agent.efficiencyNote,
      tasksCompleted: agent.tasksCompleted,
      revenueAttributed: agent.revenueAttributed,
      systemPrompt: agent.systemPrompt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const msg of seed.messages) {
    batch.set(doc(db, 'messages', `${msg.id}-${uid.slice(0, 6)}`), {
      ownerId: uid,
      fromAgentId: msg.fromAgentId,
      fromAgentName: msg.fromAgentName,
      toAgentId: msg.toAgentId,
      toAgentName: msg.toAgentName,
      channel: msg.channel,
      content: msg.content,
      messageType: msg.messageType,
      status: msg.status,
      createdAt: serverTimestamp(),
    });
  }

  for (const lead of seed.leads) {
    batch.set(doc(db, 'leads', `${lead.id}-${uid.slice(0, 6)}`), {
      ownerId: uid,
      companyName: lead.companyName,
      contactName: lead.contactName,
      industry: lead.industry,
      serviceType: lead.serviceType,
      dealValue: lead.dealValue,
      stage: lead.stage,
      assignedAgentId: lead.assignedAgentId,
      outreachDraft: lead.outreachDraft,
      notes: lead.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const camp of seed.campaigns) {
    batch.set(doc(db, 'campaigns', `${camp.id}-${uid.slice(0, 6)}`), {
      ownerId: uid,
      creatorName: camp.creatorName,
      platform: camp.platform,
      title: camp.title,
      cpmRate: camp.cpmRate,
      views: camp.views,
      estimatedPayout: camp.estimatedPayout,
      status: camp.status,
      hookScript: camp.hookScript,
      assignedAgentId: camp.assignedAgentId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const rev of seed.revenue) {
    batch.set(doc(db, 'revenue', `${rev.id}-${uid.slice(0, 6)}`), {
      ownerId: uid,
      source: rev.source,
      category: rev.category,
      amount: rev.amount,
      description: rev.description,
      relatedId: rev.relatedId,
      recordedDate: rev.recordedDate,
      createdAt: serverTimestamp(),
    });
  }

  for (const audit of seed.audits) {
    batch.set(doc(db, 'audits', `${audit.id}-${uid.slice(0, 6)}`), {
      ownerId: uid,
      summary: audit.summary,
      efficiencyRating: audit.efficiencyRating,
      alertsCount: audit.alertsCount,
      recommendations: audit.recommendations,
      dailyRevenueSnapshot: audit.dailyRevenueSnapshot,
      targetSnapshot: audit.targetSnapshot,
      createdAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'users', uid), {
    seeded: true,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'batch-seed');
  }

  return loadFirestoreWorkspace(uid);
}

export async function persistWorkspaceSettings(
  uid: string,
  updates: Pick<
    WorkspaceProfile,
    'companyName' | 'dailyRevenueTarget' | 'automationMode' | 'webhookUrl'
  >,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      companyName: updates.companyName.slice(0, 80),
      dailyRevenueTarget: Math.max(1, updates.dailyRevenueTarget),
      automationMode: updates.automationMode,
      webhookUrl: updates.webhookUrl.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function persistAgentStatus(
  agentId: string,
  status: AgentProfile['status'],
): Promise<void> {
  try {
    await updateDoc(doc(db, 'agents', agentId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `agents/${agentId}`);
  }
}

export async function persistAllAgentsStatus(
  agentIds: string[],
  status: AgentProfile['status'],
): Promise<void> {
  if (agentIds.length === 0) return;
  const batch = writeBatch(db);
  for (const agentId of agentIds) {
    batch.update(doc(db, 'agents', agentId), {
      status,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'agents-batch-status');
  }
}

export async function persistMessage(
  ownerId: string,
  msg: Omit<SwarmMessage, 'id' | 'ownerId' | 'createdAt'>,
): Promise<SwarmMessage> {
  const id = makeSafeId('msg');
  const nowIso = new Date().toISOString();
  try {
    await setDoc(doc(db, 'messages', id), {
      ownerId,
      fromAgentId: msg.fromAgentId,
      fromAgentName: msg.fromAgentName.slice(0, 60),
      toAgentId: msg.toAgentId,
      toAgentName: msg.toAgentName.slice(0, 60),
      channel: msg.channel,
      content: msg.content.slice(0, 2000),
      messageType: msg.messageType,
      status: msg.status,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `messages/${id}`);
  }
  return { ...msg, id, ownerId, createdAt: nowIso };
}

export async function persistMessageResolve(messageId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'messages', messageId), {
      status: 'resolved',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `messages/${messageId}`);
  }
}

export async function persistLeadCreate(
  ownerId: string,
  lead: Omit<CrmLead, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
): Promise<CrmLead> {
  const id = makeSafeId('lead');
  const nowIso = new Date().toISOString();
  try {
    await setDoc(doc(db, 'leads', id), {
      ownerId,
      companyName: lead.companyName.slice(0, 120),
      contactName: lead.contactName.slice(0, 100),
      industry: lead.industry.slice(0, 80),
      serviceType: lead.serviceType.slice(0, 120),
      dealValue: Number(lead.dealValue),
      stage: lead.stage,
      assignedAgentId: lead.assignedAgentId,
      outreachDraft: lead.outreachDraft.slice(0, 2500),
      notes: lead.notes.slice(0, 1000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `leads/${id}`);
  }
  return { ...lead, id, ownerId, createdAt: nowIso, updatedAt: nowIso };
}

export async function persistLeadStage(
  leadId: string,
  stage: CrmLead['stage'],
): Promise<void> {
  try {
    await updateDoc(doc(db, 'leads', leadId), {
      stage,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `leads/${leadId}`);
  }
}

export async function persistLeadDraft(
  leadId: string,
  outreachDraft: string,
  notes: string,
  stage: CrmLead['stage'],
): Promise<void> {
  try {
    await updateDoc(doc(db, 'leads', leadId), {
      outreachDraft: outreachDraft.slice(0, 2500),
      notes: notes.slice(0, 1000),
      stage,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `leads/${leadId}`);
  }
}

export async function persistLeadDelete(leadId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'leads', leadId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `leads/${leadId}`);
  }
}

export async function persistCampaignCreate(
  ownerId: string,
  campaign: Omit<ContentCampaign, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
): Promise<ContentCampaign> {
  const id = makeSafeId('camp');
  const nowIso = new Date().toISOString();
  try {
    await setDoc(doc(db, 'campaigns', id), {
      ownerId,
      creatorName: campaign.creatorName.slice(0, 100),
      platform: campaign.platform,
      title: campaign.title.slice(0, 140),
      cpmRate: Number(campaign.cpmRate),
      views: Math.floor(Number(campaign.views)),
      estimatedPayout: Number(campaign.estimatedPayout),
      status: campaign.status,
      hookScript: campaign.hookScript.slice(0, 2500),
      assignedAgentId: campaign.assignedAgentId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `campaigns/${id}`);
  }
  return { ...campaign, id, ownerId, createdAt: nowIso, updatedAt: nowIso };
}

export async function persistCampaignUpdate(
  campaignId: string,
  updates: Partial<Pick<ContentCampaign, 'status' | 'views' | 'estimatedPayout' | 'hookScript'>>,
  current: ContentCampaign,
): Promise<void> {
  try {
    if (updates.hookScript !== undefined) {
      await updateDoc(doc(db, 'campaigns', campaignId), {
        creatorName: current.creatorName,
        platform: current.platform,
        title: current.title,
        cpmRate: current.cpmRate,
        views: updates.views ?? current.views,
        estimatedPayout: updates.estimatedPayout ?? current.estimatedPayout,
        hookScript: updates.hookScript.slice(0, 2500),
        assignedAgentId: current.assignedAgentId,
        updatedAt: serverTimestamp(),
      });
    } else if (updates.views !== undefined || updates.estimatedPayout !== undefined) {
      await updateDoc(doc(db, 'campaigns', campaignId), {
        views: updates.views ?? current.views,
        estimatedPayout: updates.estimatedPayout ?? current.estimatedPayout,
        status: updates.status ?? current.status,
        updatedAt: serverTimestamp(),
      });
    } else if (updates.status !== undefined) {
      await updateDoc(doc(db, 'campaigns', campaignId), {
        status: updates.status,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `campaigns/${campaignId}`);
  }
}

export async function persistCampaignDelete(campaignId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'campaigns', campaignId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `campaigns/${campaignId}`);
  }
}

export async function persistRevenueCreate(
  ownerId: string,
  entry: Omit<RevenueEntry, 'id' | 'ownerId' | 'createdAt'>,
): Promise<RevenueEntry> {
  const id = makeSafeId('rev');
  const nowIso = new Date().toISOString();
  try {
    await setDoc(doc(db, 'revenue', id), {
      ownerId,
      source: entry.source.slice(0, 120),
      category: entry.category,
      amount: Number(entry.amount),
      description: entry.description.slice(0, 300),
      relatedId: entry.relatedId.slice(0, 128),
      recordedDate: entry.recordedDate,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `revenue/${id}`);
  }
  return { ...entry, id, ownerId, createdAt: nowIso };
}

export async function persistAuditCreate(
  ownerId: string,
  audit: Omit<SupervisorAudit, 'id' | 'ownerId' | 'createdAt'>,
): Promise<SupervisorAudit> {
  const id = makeSafeId('audit');
  const nowIso = new Date().toISOString();
  try {
    await setDoc(doc(db, 'audits', id), {
      ownerId,
      summary: audit.summary.slice(0, 1500),
      efficiencyRating: audit.efficiencyRating,
      alertsCount: Math.max(0, Math.floor(audit.alertsCount)),
      recommendations: audit.recommendations.slice(0, 1500),
      dailyRevenueSnapshot: Number(audit.dailyRevenueSnapshot),
      targetSnapshot: Number(audit.targetSnapshot),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `audits/${id}`);
  }
  return { ...audit, id, ownerId, createdAt: nowIso };
}
