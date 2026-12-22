import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCsv,
  calculateCampaignPayout,
  calculateDailyRevenueProgress,
  calculatePipelineSummary,
  detectAgentBottlenecks,
  formatCurrency,
  getRevenueByCategory,
  getRevenueByDay,
  isValidWebhookUrl,
  validateCampaignInput,
  validateLeadInput,
} from './metrics';
import type { AgentProfile, ContentCampaign, CrmLead, RevenueEntry } from '../types';
import { createCleanSlateState } from '../data/seedData';

test('calculateCampaignPayout computes CPM payout accurately', () => {
  assert.equal(calculateCampaignPayout(120_000, 2.5), 300);
  assert.equal(calculateCampaignPayout(15_400, 1.75), 26.95);
  assert.equal(calculateCampaignPayout(-500, 3), 0);
});

test('calculateDailyRevenueProgress tracks target progress and remaining amount', () => {
  const entries: RevenueEntry[] = [
    {
      id: 'r1',
      ownerId: 'u1',
      source: 'Apex Bridge BIM',
      category: '3D Civil Modeling',
      amount: 75,
      description: 'Deposit',
      relatedId: 'l1',
      recordedDate: '2026-12-21',
      createdAt: '2026-12-21T08:00:00Z',
    },
    {
      id: 'r2',
      ownerId: 'u1',
      source: 'Creator Clip Pool',
      category: 'Content Rewards',
      amount: 45,
      description: 'Payout',
      relatedId: 'c1',
      recordedDate: '2026-12-21',
      createdAt: '2026-12-21T09:00:00Z',
    },
    {
      id: 'r3',
      ownerId: 'u1',
      source: 'Previous Day',
      category: 'Web & Automation',
      amount: 200,
      description: 'Old',
      relatedId: 'l2',
      recordedDate: '2026-12-20',
      createdAt: '2026-12-20T09:00:00Z',
    },
  ];

  const progress = calculateDailyRevenueProgress(entries, 100, '2026-12-21');
  assert.equal(progress.todayTotal, 120);
  assert.equal(progress.percent, 100);
  assert.equal(progress.remaining, 0);
  assert.equal(progress.onTrack, true);
  assert.equal(progress.todayCount, 2);
  assert.equal(progress.allTimeTotal, 320);

  const partial = calculateDailyRevenueProgress([entries[0]], 100, '2026-12-21');
  assert.equal(partial.todayTotal, 75);
  assert.equal(partial.remaining, 25);
  assert.equal(partial.onTrack, false);
});

test('calculatePipelineSummary calculates open, won, and win rate correctly', () => {
  const leads: CrmLead[] = [
    {
      id: 'l1',
      ownerId: 'u1',
      companyName: 'A',
      contactName: 'X',
      industry: 'Civil',
      serviceType: '3D BIM',
      dealValue: 1500,
      stage: 'negotiating',
      assignedAgentId: 'a1',
      outreachDraft: '',
      notes: '',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'l2',
      ownerId: 'u1',
      companyName: 'B',
      contactName: 'Y',
      industry: 'Civil',
      serviceType: 'CAD',
      dealValue: 900,
      stage: 'won',
      assignedAgentId: 'a1',
      outreachDraft: '',
      notes: '',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'l3',
      ownerId: 'u1',
      companyName: 'C',
      contactName: 'Z',
      industry: 'SaaS',
      serviceType: 'Dev',
      dealValue: 600,
      stage: 'lost',
      assignedAgentId: 'a1',
      outreachDraft: '',
      notes: '',
      createdAt: '',
      updatedAt: '',
    },
  ];

  const summary = calculatePipelineSummary(leads);
  assert.equal(summary.totalOpenValue, 1500);
  assert.equal(summary.wonValue, 900);
  assert.equal(summary.activeCount, 1);
  assert.equal(summary.wonCount, 1);
  assert.equal(summary.negotiatingCount, 1);
  assert.equal(summary.winRate, 50);
});

test('validateLeadInput and validateCampaignInput enforce blueprint constraints', () => {
  assert.equal(
    validateLeadInput({
      companyName: 'Pacific Bridge Co',
      contactName: 'Elena Vance',
      industry: 'Civil Engineering',
      serviceType: '3D BIM Model',
      dealValue: 1450,
    }),
    null,
  );
  assert.match(
    validateLeadInput({
      companyName: '  ',
      contactName: 'Elena',
      industry: 'Civil',
      serviceType: 'BIM',
      dealValue: 500,
    }) ?? '',
    /Company name/,
  );
  assert.match(
    validateCampaignInput({
      creatorName: 'DevClips',
      platform: 'YouTube Shorts',
      title: 'Hook Cut',
      cpmRate: 2.5,
      views: 12.5,
    }) ?? '',
    /whole number/,
  );
});

test('isValidWebhookUrl allows public HTTPS and blocks localhost/private IPs', () => {
  assert.equal(isValidWebhookUrl(''), true);
  assert.equal(isValidWebhookUrl('https://hooks.zapier.com/hooks/catch/123/abc'), true);
  assert.equal(isValidWebhookUrl('http://hooks.zapier.com/insecure'), false);
  assert.equal(isValidWebhookUrl('https://localhost:3000/hook'), false);
  assert.equal(isValidWebhookUrl('https://127.0.0.1/internal'), false);
  assert.equal(isValidWebhookUrl('https://192.168.1.5/hook'), false);
});

test('buildCsv properly escapes commas, quotes, and newlines', () => {
  const csv = buildCsv(
    ['Company', 'Notes'],
    [['Apex, Inc.', 'Line "1"\nLine 2']],
  );
  assert.equal(csv, 'Company,Notes\n"Apex, Inc.","Line ""1""\nLine 2"');
});

test('getRevenueByDay and getRevenueByCategory aggregate correctly', () => {
  const entries: RevenueEntry[] = [
    {
      id: '1',
      ownerId: 'u1',
      source: 'A',
      category: '3D Civil Modeling',
      amount: 120,
      description: 'BIM',
      relatedId: '',
      recordedDate: '2026-12-21',
      createdAt: '',
    },
    {
      id: '2',
      ownerId: 'u1',
      source: 'B',
      category: 'Content Rewards',
      amount: 80,
      description: 'Clips',
      relatedId: '',
      recordedDate: '2026-12-20',
      createdAt: '',
    },
  ];
  const daily = getRevenueByDay(entries, 3, new Date('2026-12-21T12:00:00'));
  assert.equal(daily.length, 3);
  assert.equal(daily[2].amount, 120);
  assert.equal(daily[1].amount, 80);

  const cats = getRevenueByCategory(entries);
  assert.equal(cats[0].category, '3D Civil Modeling');
  assert.equal(cats[0].share, 60);
  assert.equal(cats[1].share, 40);
});

test('detectAgentBottlenecks flags paused agents and unscripted items', () => {
  const agents = [{ id: 'a1', status: 'paused' } as AgentProfile];
  const leads = [{ id: 'l1', stage: 'researched', outreachDraft: '' } as CrmLead];
  const campaigns = [{ id: 'c1', status: 'editing', hookScript: '' } as ContentCampaign];
  const result = detectAgentBottlenecks(agents, leads, campaigns);
  assert.equal(result.alertsCount, 3);
});

test('formatCurrency formats whole and fractional amounts', () => {
  assert.equal(formatCurrency(1200), '$1,200');
  assert.equal(formatCurrency(145.5), '$145.50');
});

test('createCleanSlateState starts at $0 with zero pre-filled business records', () => {
  const clean = createCleanSlateState('owner-1');
  assert.equal(clean.workspace.dailyRevenueTarget, 100);
  assert.equal(clean.agents.length, 9);
  assert.equal(clean.agents.every((a) => a.status === 'paused'), true);
  assert.equal(clean.agents.every((a) => a.tasksCompleted === 0 && a.revenueAttributed === 0), true);
  assert.equal(clean.leads.length, 0);
  assert.equal(clean.campaigns.length, 0);
  assert.equal(clean.messages.length, 0);
  assert.equal(clean.revenue.length, 0);
  assert.equal(clean.audits.length, 0);
});
