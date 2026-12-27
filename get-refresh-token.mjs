// One-off script to get a Google refresh token for Meridian.
//
// 1. In Google Cloud: enable Gmail API and Google Drive API.
// 2. Create an OAuth client of type "Web application" and add
//    http://localhost:53682/callback as an authorised redirect URI.
// 3. Run:  GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... node get-refresh-token.mjs
// 4. Open the printed URL, allow access, and copy the refresh token printed at the end.
//    Put it in Vercel as GOOGLE_REFRESH_TOKEN. Never commit it.

import http from 'node:http';
import { exec } from 'node:child_process';

const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
const PORT = 53682;
const REDIRECT = `http://localhost:${PORT}/callback`;
const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/drive.readonly'
].join(' ');

if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
  console.error('Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first.');
  process.exit(1);
}

const authUrl = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
  client_id: GOOGLE_CLIENT_ID,
  redirect_uri: REDIRECT,
  response_type: 'code',
  scope: SCOPES,
  access_type: 'offline',
  prompt: 'consent'
}).toString();

console.log('\nOpen this URL in your browser and allow access:\n\n' + authUrl + '\n');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, REDIRECT);
  if (url.pathname !== '/callback') return;
  const code = url.searchParams.get('code');
  if (!code) { res.end('No code in callback. Check the redirect URI.'); return; }
  try {
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: REDIRECT,
        grant_type: 'authorization_code'
      })
    });
    const d = await r.json();
    if (!d.refresh_token) {
      res.end('No refresh token returned: ' + JSON.stringify(d));
      console.error(d);
      server.close();
      return;
    }
    res.end('Listo. Vuelve a la terminal y copia el refresh token.');
    console.log('\nGOOGLE_REFRESH_TOKEN=' + d.refresh_token + '\n');
    console.log('Ponlo en Vercel (Settings -> Environment Variables) y redespliega.');
    server.close();
  } catch (e) {
    res.end('Error: ' + e.message);
    console.error(e);
    server.close();
  }
});

server.listen(PORT, () => {
  try { exec(`start "" "${authUrl}"`); } catch {}
});
