import type { FinanceEntry, SalesLead } from '../types/shirvex';

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function googleFetch<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) {
    throw new Error('Google session expired. Please reconnect Google Workspace.');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: { message?: string } };
    throw new Error(body.error?.message || `Google API error (HTTP ${res.status})`);
  }
  return (await res.json()) as T;
}

// ── Gmail ────────────────────────────────────────────────────────────────────

export interface GmailSummary {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export async function listGmailMessages(
  token: string,
  maxResults: number = 6,
): Promise<GmailSummary[]> {
  const list = await googleFetch<{ messages?: Array<{ id: string }> }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}`,
    token,
  );
  if (!list.messages || list.messages.length === 0) return [];

  const details = await Promise.all(
    list.messages.map((m) =>
      googleFetch<{
        id: string;
        snippet?: string;
        payload?: { headers?: Array<{ name: string; value: string }> };
      }>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        token,
      ),
    ),
  );

  return details.map((d) => {
    const headers = d.payload?.headers ?? [];
    const pick = (name: string) =>
      headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';
    return {
      id: d.id,
      subject: pick('Subject') || '(No subject)',
      from: pick('From') || 'Unknown sender',
      date: pick('Date'),
      snippet: d.snippet ?? '',
    };
  });
}

function buildMimeRaw(to: string, subject: string, body: string): string {
  const safeTo = to.replace(/[\r\n]+/g, ' ').trim();
  const safeSubject = subject.replace(/[\r\n]+/g, ' ').trim();
  const rawMessage = [
    `To: ${safeTo}`,
    `Subject: ${safeSubject}`,
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    body,
  ].join('\r\n');
  return toBase64Url(rawMessage);
}

export async function createGmailDraft(
  token: string,
  params: { to: string; subject: string; body: string },
): Promise<{ id: string }> {
  return googleFetch<{ id: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/drafts',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: { raw: buildMimeRaw(params.to, params.subject, params.body) },
      }),
    },
  );
}

export async function sendGmailMessage(
  token: string,
  params: { to: string; subject: string; body: string },
): Promise<{ id: string }> {
  return googleFetch<{ id: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        raw: buildMimeRaw(params.to, params.subject, params.body),
      }),
    },
  );
}

// ── Google Calendar ──────────────────────────────────────────────────────────

export interface CalendarEventSummary {
  id: string;
  summary: string;
  start: string;
  htmlLink?: string;
}

export async function listCalendarEvents(
  token: string,
  maxResults: number = 6,
): Promise<CalendarEventSummary[]> {
  const now = new Date().toISOString();
  const data = await googleFetch<{
    items?: Array<{
      id: string;
      summary?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
    }>;
  }>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&timeMin=${encodeURIComponent(now)}&maxResults=${maxResults}`,
    token,
  );
  return (data.items ?? []).map((item) => ({
    id: item.id,
    summary: item.summary || '(Untitled event)',
    start: item.start?.dateTime || item.start?.date || '',
    htmlLink: item.htmlLink,
  }));
}

export async function createCalendarEvent(
  token: string,
  params: { summary: string; description: string; startIso: string; endIso: string },
): Promise<{ id: string; htmlLink?: string }> {
  return googleFetch<{ id: string; htmlLink?: string }>(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        summary: params.summary,
        description: params.description,
        start: { dateTime: params.startIso },
        end: { dateTime: params.endIso },
      }),
    },
  );
}

// ── Google Drive (drive.file) ────────────────────────────────────────────────

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export async function listDriveFiles(
  token: string,
  maxResults: number = 8,
): Promise<DriveFileSummary[]> {
  const data = await googleFetch<{ files?: DriveFileSummary[] }>(
    `https://www.googleapis.com/drive/v3/files?pageSize=${maxResults}&orderBy=modifiedTime%20desc&fields=files(id,name,mimeType,modifiedTime,webViewLink)&q=trashed=false`,
    token,
  );
  return data.files ?? [];
}

export async function saveTextFileToDrive(
  token: string,
  params: { name: string; content: string },
): Promise<{ id: string; webViewLink?: string }> {
  const boundary = `shirvex_${Date.now().toString(36)}`;
  const metadata = JSON.stringify({
    name: params.name,
    mimeType: 'text/plain',
  });
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    '',
    params.content,
    `--${boundary}--`,
  ].join('\r\n');

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );
  if (res.status === 401) {
    throw new Error('Google session expired. Please reconnect Google Workspace.');
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { error?: { message?: string } };
    throw new Error(err.error?.message || `Drive upload failed (HTTP ${res.status})`);
  }
  return (await res.json()) as { id: string; webViewLink?: string };
}

export async function listDriveVideos(
  token: string,
  maxResults: number = 12,
): Promise<DriveFileSummary[]> {
  const query = encodeURIComponent("trashed=false and mimeType contains 'video/'");
  const data = await googleFetch<{ files?: DriveFileSummary[] }>(
    `https://www.googleapis.com/drive/v3/files?pageSize=${maxResults}&orderBy=modifiedTime%20desc&fields=files(id,name,mimeType,modifiedTime,webViewLink)&q=${query}`,
    token,
  );
  return data.files ?? [];
}

export async function downloadDriveFileBlob(
  token: string,
  fileId: string,
): Promise<Blob> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (res.status === 401) {
    throw new Error('Google session expired. Please reconnect Google Workspace.');
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(err.error?.message || `Drive download failed (HTTP ${res.status})`);
  }
  return res.blob();
}

export async function uploadBinaryFileToDrive(
  token: string,
  params: { name: string; mimeType: string; blob: Blob },
): Promise<{ id: string; webViewLink?: string }> {
  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify({ name: params.name, mimeType: params.mimeType })], {
      type: 'application/json',
    }),
  );
  form.append('file', params.blob, params.name);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    },
  );
  if (res.status === 401) {
    throw new Error('Google session expired. Please reconnect Google Workspace.');
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(err.error?.message || `Drive upload failed (HTTP ${res.status})`);
  }
  return (await res.json()) as { id: string; webViewLink?: string };
}

// ── Google Sheets ────────────────────────────────────────────────────────────

export async function createShirvexSpreadsheet(
  token: string,
  params: { title: string; finances: FinanceEntry[]; leads: SalesLead[] },
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const created = await googleFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
  }>('https://sheets.googleapis.com/v4/spreadsheets', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      properties: { title: params.title },
      sheets: [
        { properties: { title: 'Finance Ledger' } },
        { properties: { title: 'Sales Pipeline' } },
      ],
    }),
  });

  const financeRows = [
    ['Date', 'Type', 'Source', 'Category', 'Amount', 'Description'],
    ...params.finances.map((f) => [
      f.recordedDate,
      f.type,
      f.source,
      f.category,
      f.amount,
      f.description,
    ]),
  ];
  const leadRows = [
    ['Company', 'Contact', 'Industry', 'Stage', 'Estimated Value', 'Need Summary'],
    ...params.leads.map((l) => [
      l.companyName,
      l.contactName,
      l.industry,
      l.stage,
      l.estimatedDealValue,
      l.needSummary,
    ]),
  ];

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: "'Finance Ledger'!A1", values: financeRows },
          { range: "'Sales Pipeline'!A1", values: leadRows },
        ],
      }),
    },
  );

  return created;
}
