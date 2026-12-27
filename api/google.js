// Vercel function: Google tools for Meridian (Gmail, Drive, Docs).
// The refresh token and the OAuth client stay on the server, never in the repo.
//
// Env vars to set in Vercel (Settings -> Environment Variables):
//   GOOGLE_CLIENT_ID
//   GOOGLE_CLIENT_SECRET
//   GOOGLE_REFRESH_TOKEN
//
// Endpoints (all POST, JSON body):
//   /api/google  { action: "search_gmail", query, max }
//   /api/google  { action: "read_thread", id }
//   /api/google  { action: "create_draft", to, subject, body, threadId? }
//   /api/google  { action: "list_drive", query, max }
//   /api/google  { action: "read_doc", id }

const TOKEN_URL = 'https://oauth2.googleapis.com/token';

async function accessToken() {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN) {
    throw new Error('Google is not configured: set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REFRESH_TOKEN in Vercel.');
  }
  const r = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      refresh_token: GOOGLE_REFRESH_TOKEN,
      grant_type: 'refresh_token'
    })
  });
  const d = await r.json();
  if (!r.ok || !d.access_token) throw new Error('Google sign-in failed: ' + (d.error_description || d.error || r.status));
  return d.access_token;
}

async function gapi(url, token, options = {}) {
  const r = await fetch(url, { ...options, headers: { ...(options.headers || {}), Authorization: 'Bearer ' + token } });
  const text = await r.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!r.ok) throw new Error((data.error && (data.error.message || data.error)) || `Google API ${r.status}`);
  return data;
}

// ---- Gmail ----

async function searchGmail({ query = '', max = 10 }, token) {
  const n = Math.min(Number(max) || 10, 25);
  const q = query ? '&q=' + encodeURIComponent(query) : '';
  const list = await gapi(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${n}${q}`, token);
  const ids = (list.messages || []).map(m => m.id);
  const out = [];
  for (const id of ids) {
    const m = await gapi(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`, token);
    const h = (m.payload && m.payload.headers) || [];
    const get = name => (h.find(x => x.name.toLowerCase() === name) || {}).value || '';
    out.push({ id, threadId: m.threadId, from: get('from'), to: get('to'), subject: get('subject'), date: get('date'), snippet: m.snippet || '' });
  }
  return { messages: out };
}

async function readThread({ id }, token) {
  if (!id) throw new Error('Missing message or thread id');
  const t = await gapi(`https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(id)}?format=full`, token);
  return { id: t.id, messages: (t.messages || []).map(extractMessage) };
}

function extractMessage(m) {
  const h = (m.payload && m.payload.headers) || [];
  const get = name => (h.find(x => x.name.toLowerCase() === name) || {}).value || '';
  return { id: m.id, from: get('from'), to: get('to'), subject: get('subject'), date: get('date'), body: bodyOf(m.payload) };
}

function bodyOf(part) {
  if (!part) return '';
  if (part.mimeType === 'text/plain' && part.body && part.body.data) return Buffer.from(part.body.data, 'base64url').toString('utf8');
  for (const p of part.parts || []) {
    const t = bodyOf(p);
    if (t) return t;
  }
  if (part.mimeType === 'text/html' && part.body && part.body.data) {
    return Buffer.from(part.body.data, 'base64url').toString('utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return '';
}

async function createDraft({ to, subject, body, threadId }, token) {
  if (!to || !subject || body == null) throw new Error('create_draft needs to, subject and body');
  const toList = Array.isArray(to) ? to.join(', ') : String(to);
  const raw = [
    'To: ' + toList,
    'Subject: ' + subject,
    'Content-Type: text/plain; charset="UTF-8"',
    'MIME-Version: 1.0',
    '',
    String(body)
  ].join('\r\n');
  const message = { raw: Buffer.from(raw, 'utf8').toString('base64url') };
  if (threadId) message.threadId = threadId;
  const d = await gapi('https://gmail.googleapis.com/gmail/v1/users/me/drafts', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message })
  });
  return { draftId: d.id, messageId: d.message && d.message.id, threadId: d.message && d.message.threadId, note: 'Draft created. Nothing was sent.' };
}

// ---- Drive / Docs ----

async function listDrive({ query = '', max = 20 }, token) {
  const n = Math.min(Number(max) || 20, 50);
  const q = (query ? query + ' and ' : '') + 'trashed = false';
  const params = new URLSearchParams({
    q,
    pageSize: String(n),
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink)',
    orderBy: 'modifiedTime desc'
  });
  const d = await gapi('https://www.googleapis.com/drive/v3/files?' + params.toString(), token);
  return { files: d.files || [] };
}

async function readDoc({ id }, token) {
  if (!id) throw new Error('Missing file id');
  const meta = await gapi(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=id,name,mimeType`, token);
  if (meta.mimeType === 'application/vnd.google-apps.document') {
    const d = await gapi(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}/export?mimeType=text/plain`, token);
    return { id, name: meta.name, mimeType: meta.mimeType, text: (d.raw || '').slice(0, 20000) };
  }
  if (meta.mimeType === 'application/vnd.google-apps.spreadsheet') {
    const d = await gapi(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}/export?mimeType=text/csv`, token);
    return { id, name: meta.name, mimeType: meta.mimeType, text: (d.raw || '').slice(0, 20000) };
  }
  const d = await gapi(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`, token);
  return { id, name: meta.name, mimeType: meta.mimeType, text: (d.raw || '').slice(0, 20000) };
}

const ACTIONS = {
  search_gmail: searchGmail,
  read_thread: readThread,
  create_draft: createDraft,
  list_drive: listDrive,
  read_doc: readDoc
};

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const { action, ...args } = req.body || {};
  const fn = ACTIONS[action];
  if (!fn) return res.status(400).json({ error: 'Unknown action: ' + action });
  try {
    const token = await accessToken();
    res.status(200).json(await fn(args, token));
  } catch (e) {
    res.status(502).json({ error: e.message || 'Google request failed' });
  }
};
