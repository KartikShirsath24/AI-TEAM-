import assert from 'node:assert/strict';
import test from 'node:test';
import { createCleanShirvexState } from '../data/shirvexAgents';
import {
  buildCsv,
  calculateFinancialSummary,
  calculateTaskMetrics,
  canRetryTask,
  formatCurrency,
  isValidWebhookUrl,
  requiresFounderApproval,
  searchCompanyMemory,
  validateApprovalDecision,
} from './shirvexLogic';

test('createCleanShirvexState starts with 8 independent AI agents and zero fake data', () => {
  const state = createCleanShirvexState('founder-1');
  assert.equal(state.agents.length, 8);
  const ids = state.agents.map((a) => a.id);
  assert.deepEqual(ids, [
    'ceo',
    'researcher',
    'strategist',
    'cto',
    'marketing',
    'sales',
    'cfo',
    'coo',
  ]);
  assert.equal(state.projects.length, 0);
  assert.equal(state.tasks.length, 0);
  assert.equal(state.messages.length, 0);
  assert.equal(state.approvals.length, 0);
  assert.equal(state.opportunities.length, 0);
  assert.equal(state.leads.length, 0);
  assert.equal(state.finances.length, 0);
  assert.equal(state.memory.length, 0);
  assert.equal(state.reports.length, 0);
  assert.equal(state.logs.length, 0);
});

test('requiresFounderApproval enforces hard spending and restricted action policies', () => {
  assert.equal(requiresFounderApproval('spending', 0), true);
  assert.equal(requiresFounderApproval('payment', 0), true);
  assert.equal(requiresFounderApproval('contract', 0), true);
  assert.equal(requiresFounderApproval('legal_comm', 0), true);
  assert.equal(requiresFounderApproval('announcement', 0), true);
  assert.equal(requiresFounderApproval('data_deletion', 0), true);
  assert.equal(requiresFounderApproval('account_access', 0), true);
  assert.equal(requiresFounderApproval('customer_commitment', 0), true);
  assert.equal(requiresFounderApproval('production_deploy', 0), true);
  assert.equal(requiresFounderApproval(null, 50), true);
  assert.equal(requiresFounderApproval(null, 0), false);
});

test('canRetryTask enforces retry limit strictly', () => {
  assert.equal(canRetryTask({ status: 'failed', retryCount: 0, maxRetries: 2 }), true);
  assert.equal(canRetryTask({ status: 'failed', retryCount: 1, maxRetries: 2 }), true);
  assert.equal(canRetryTask({ status: 'failed', retryCount: 2, maxRetries: 2 }), false);
  assert.equal(canRetryTask({ status: 'completed', retryCount: 0, maxRetries: 2 }), false);
  assert.equal(canRetryTask({ status: 'pending', retryCount: 0, maxRetries: 2 }), false);
});

test('calculateFinancialSummary computes revenue, expenses, net profit, and margin accurately', () => {
  const ref = new Date('2026-12-21T12:00:00Z');
  const summary = calculateFinancialSummary(
    [
      {
        id: '1',
        type: 'revenue',
        category: 'Services',
        source: 'Acme Corp',
        amount: 400,
        description: 'Discovery sprint',
        recordedDate: '2026-12-21',
        createdAt: ref.toISOString(),
      },
      {
        id: '2',
        type: 'expense',
        category: 'Hosting',
        source: 'Cloud Provider',
        amount: 100,
        description: 'Monthly compute',
        recordedDate: '2026-12-20',
        createdAt: ref.toISOString(),
      },
    ],
    ref,
  );
  assert.equal(summary.totalRevenue, 400);
  assert.equal(summary.totalExpenses, 100);
  assert.equal(summary.netProfit, 300);
  assert.equal(summary.marginPercent, 75);
  assert.equal(summary.todayRevenue, 400);
  assert.equal(summary.todayExpenses, 0);
});

test('calculateTaskMetrics tallies all task statuses and completion rate', () => {
  const base = {
    projectId: 'p1',
    title: 'T',
    description: 'D',
    assignedAgentId: 'cto' as const,
    reviewerAgentId: 'coo' as const,
    priority: 'medium' as const,
    dueDate: '2026-12-22',
    retryCount: 0,
    maxRetries: 2,
    deliverable: '',
    qaNotes: '',
    lastError: '',
    requiresApproval: false,
    createdAt: '',
    updatedAt: '',
  };
  const metrics = calculateTaskMetrics([
    { ...base, id: '1', status: 'completed' },
    { ...base, id: '2', status: 'completed' },
    { ...base, id: '3', status: 'pending' },
    { ...base, id: '4', status: 'escalated' },
  ]);
  assert.equal(metrics.total, 4);
  assert.equal(metrics.completed, 2);
  assert.equal(metrics.pending, 1);
  assert.equal(metrics.escalated, 1);
  assert.equal(metrics.completionRate, 50);
});

test('validateApprovalDecision blocks re-deciding resolved requests', () => {
  const req = {
    id: 'a1',
    title: 'Ad spend',
    description: 'Spend $50',
    category: 'spending' as const,
    risk: 'high' as const,
    requestedByAgentId: 'marketing' as const,
    estimatedCost: 50,
    status: 'pending' as const,
    founderNote: '',
    createdAt: '',
  };
  assert.equal(validateApprovalDecision(req, 'approved').valid, true);
  assert.equal(validateApprovalDecision({ ...req, status: 'approved' }, 'rejected').valid, false);
});

test('searchCompanyMemory filters by category and keyword relevance', () => {
  const entries = [
    {
      id: 'm1',
      title: 'Pricing Model v1',
      category: 'strategy' as const,
      content: 'Tiered SaaS pricing for mid-market teams',
      tags: ['pricing', 'saas'],
      authorAgentId: 'strategist' as const,
      createdAt: '',
    },
    {
      id: 'm2',
      title: 'API Rate Limit SOP',
      category: 'sop' as const,
      content: 'Always backoff 503 responses gracefully',
      tags: ['ops', 'reliability'],
      authorAgentId: 'coo' as const,
      createdAt: '',
    },
  ];
  assert.equal(searchCompanyMemory(entries, 'pricing', 'all').length, 1);
  assert.equal(searchCompanyMemory(entries, '', 'sop').length, 1);
  assert.equal(searchCompanyMemory(entries, 'pricing', 'sop').length, 0);
});

test('isValidWebhookUrl blocks private/localhost URLs and allows HTTPS', () => {
  assert.equal(isValidWebhookUrl(''), true);
  assert.equal(isValidWebhookUrl('https://hooks.example.com/shirvex'), true);
  assert.equal(isValidWebhookUrl('http://hooks.example.com/shirvex'), false);
  assert.equal(isValidWebhookUrl('https://localhost:3000/hook'), false);
  assert.equal(isValidWebhookUrl('https://192.168.1.5/hook'), false);
});

test('buildCsv and formatCurrency behave reliably', () => {
  assert.equal(buildCsv(['Name', 'Note'], [['SHIRVEX', 'Says "hi", now']]), 'Name,Note\nSHIRVEX,"Says ""hi"", now"');
  assert.equal(formatCurrency(0), '$0');
  assert.equal(formatCurrency(125.5), '$125.50');
});
