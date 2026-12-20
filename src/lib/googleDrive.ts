const GIS_URL = 'https://accounts.google.com/gsi/client';
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const FILES_API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

export const DRIVE_BACKUP_PLAIN_NAME = 'katha-backup-latest.json';
export const DRIVE_BACKUP_ENC_NAME = 'katha-backup-latest.vesper.enc';

type GisOAuth = {
  initTokenClient: (c: {
    client_id: string;
    scope: string;
    callback: (r: { access_token?: string; expires_in?: number; error?: string; error_description?: string }) => void;
    error_callback?: (e: { type?: string; message?: string }) => void;
  }) => { requestAccessToken: (o?: { prompt?: string }) => void };
  revoke: (token: string, done?: () => void) => void;
};

const getOAuth = () =>
  typeof window === 'undefined'
    ? undefined
    : (window as { google?: { accounts?: { oauth2?: GisOAuth } } }).google?.accounts?.oauth2;

export interface DriveFileMeta { id: string; name: string; modifiedTime?: string; size?: string }

export class DriveAuthError extends Error {
  constructor(msg = 'Google Drive session expired — reconnect in Settings') {
    super(msg);
    this.name = 'DriveAuthError';
  }
}

let gisPromise: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Browser required'));
  if (getOAuth()) return Promise.resolve();
  return (gisPromise ??= new Promise((resolve, reject) => {
    const el =
      (document.querySelector(`script[src="${GIS_URL}"]`) as HTMLScriptElement | null) ??
      Object.assign(document.createElement('script'), { src: GIS_URL, async: true, defer: true });
    el.addEventListener('load', () => resolve(), { once: true });
    el.addEventListener('error', () => {
      gisPromise = null;
      reject(new Error('Could not load Google Sign-In script'));
    }, { once: true });
    if (!el.isConnected) document.head.appendChild(el);
  }));
}

export const isValidGoogleClientId = (id: string) =>
  /^\d+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(id.trim());

export function preloadGoogleIdentity(): Promise<void> {
  return loadGis().catch(() => {});
}

export function requestDriveAccessToken(clientId: string, interactive = true): Promise<{ accessToken: string; expiresAt: number }> {
  const cleanId = clientId.trim();
  if (!isValidGoogleClientId(cleanId)) {
    return Promise.reject(new Error('Enter a valid Google OAuth Client ID ending in .apps.googleusercontent.com'));
  }

  const openPopup = (oauth: GisOAuth) =>
    new Promise<{ accessToken: string; expiresAt: number }>((resolve, reject) => {
      oauth.initTokenClient({
        client_id: cleanId,
        scope: SCOPE,
        callback: (r) =>
          r.error || !r.access_token
            ? reject(new Error(r.error_description || r.error || 'Google Drive authorization failed'))
            : resolve({
                accessToken: r.access_token,
                expiresAt: Date.now() + Math.max(60, (Number(r.expires_in) || 3500) - 60) * 1000,
              }),
        error_callback: (e) =>
          reject(new Error(e?.type === 'popup_failed_to_open'
            ? 'Popup blocked — allow popups for this site and click Connect Google Drive again'
            : e?.message || e?.type || 'Sign-in window closed or blocked')),
      }).requestAccessToken({ prompt: interactive ? 'consent' : '' });
    });

  // Stay synchronous inside the click gesture when GIS is already loaded
  const ready = getOAuth();
  if (ready) return openPopup(ready);

  return loadGis().then(() => {
    const oauth = getOAuth();
    if (!oauth) throw new Error('Google Identity Services did not initialize');
    return openPopup(oauth);
  });
}

export function revokeDriveToken(token: string | null) {
  try { if (token) getOAuth()?.revoke(token, () => {}); } catch { /* ignore */ }
}

async function driveFetch(url: string, token: string, init: RequestInit = {}, ms = 60_000): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.headers as Record<string, string>) },
    signal: AbortSignal.timeout(ms),
  });
  if (res.status === 401) throw new DriveAuthError();
  return res;
}

export async function findLatestDriveBackup(token: string): Promise<DriveFileMeta | null> {
  const q = encodeURIComponent(`(name='${DRIVE_BACKUP_ENC_NAME}' or name='${DRIVE_BACKUP_PLAIN_NAME}') and trashed=false`);
  const res = await driveFetch(`${FILES_API}?spaces=appDataFolder&q=${q}&orderBy=modifiedTime%20desc&pageSize=5&fields=files(id,name,modifiedTime,size)`, token, {}, 20_000);
  if (!res.ok) throw new Error(`Google Drive list failed (${res.status})`);
  return ((await res.json()) as { files?: DriveFileMeta[] }).files?.[0] ?? null;
}

export async function uploadDriveBackup(p: { token: string; content: string; encrypted: boolean; existingFileId?: string }): Promise<DriveFileMeta> {
  const name = p.encrypted ? DRIVE_BACKUP_ENC_NAME : DRIVE_BACKUP_PLAIN_NAME;
  const b = `katha_${crypto.randomUUID().replace(/-/g, '')}`;
  const meta = p.existingFileId ? { name, mimeType: 'application/json' } : { name, parents: ['appDataFolder'], mimeType: 'application/json' };
  const body = [`--${b}`, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify(meta), `--${b}`, 'Content-Type: application/json; charset=UTF-8', '', p.content, `--${b}--`].join('\r\n');
  const url = `${UPLOAD_API}${p.existingFileId ? `/${encodeURIComponent(p.existingFileId)}` : ''}?uploadType=multipart&fields=id,name,modifiedTime,size`;
  const res = await driveFetch(url, p.token, { method: p.existingFileId ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body });
  if (res.status === 404 && p.existingFileId) return uploadDriveBackup({ token: p.token, content: p.content, encrypted: p.encrypted });
  if (!res.ok) throw new Error(`Google Drive upload failed (${res.status})`);
  return (await res.json()) as DriveFileMeta;
}

export async function downloadDriveBackup(token: string, fileId: string): Promise<string> {
  const res = await driveFetch(`${FILES_API}/${encodeURIComponent(fileId)}?alt=media`, token);
  if (!res.ok) throw new Error(`Google Drive download failed (${res.status})`);
  return res.text();
}
