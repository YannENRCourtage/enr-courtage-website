/**
 * Service CLOUD de la Data Room (Firebase Firestore + Firebase Storage via /api/dataroom).
 *
 * Tous les utilisateurs, quel que soit leur poste ou leur connexion, voient les mêmes documents.
 * Les téléversements passent 100% en same-origin par /api/dataroom (direct <= 3 Mo, chunké 2,5 Mio > 3 Mo)
 * afin d'éliminer définitivement toute erreur CORS sur storage.googleapis.com.
 */

const API_URL = '/api/dataroom';
const TOKEN_KEY = 'enr_dataroom_admin_token';
const DIRECT_UPLOAD_MAX_BYTES = 3 * 1024 * 1024; // 3 Mo (1 seule requête)
const CHUNK_SIZE_BYTES = 10 * 256 * 1024; // 2,5 Mio (multiple exact de 256 Kio requis par GCS Resumable Upload)

// ----------------------------------------------------------------------------- Jeton administrateur
export function getAdminToken() {
  try {
    const raw = window.localStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const { token, expiresAt } = JSON.parse(raw);
    if (!token || !expiresAt || expiresAt * 1000 < Date.now() + 60 * 1000) return null;
    return token;
  } catch {
    return null;
  }
}

export function clearAdminToken() {
  try { window.localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
}

/**
 * Retourne un jeton admin valide ; si absent, demande le mot de passe administrateur
 * via la fenêtre de confirmation globale (composant DataRoomCloudSync).
 */
export function ensureAdminToken() {
  const existing = getAdminToken();
  if (existing) return Promise.resolve(existing);
  return new Promise((resolve, reject) => {
    const onDone = (e) => {
      window.removeEventListener('enr-dataroom-auth-done', onDone);
      const token = getAdminToken();
      if (e?.detail?.success && token) resolve(token);
      else reject(new Error('Confirmation administrateur annulée.'));
    };
    window.addEventListener('enr-dataroom-auth-done', onDone);
    window.dispatchEvent(new CustomEvent('enr-dataroom-auth-request'));
  });
}

export async function authenticateAdmin(email, password) {
  const resp = await fetch(`${API_URL}?action=auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok || !json.token) {
    throw new Error(json.error || 'Authentification administrateur refusée.');
  }
  try {
    window.localStorage.setItem(TOKEN_KEY, JSON.stringify({ token: json.token, expiresAt: json.expiresAt }));
  } catch { /* ignore */ }
  return json.token;
}

// ----------------------------------------------------------------------------- Manifeste partagé
export async function fetchCloudManifest() {
  const resp = await fetch(`${API_URL}?t=${Date.now()}`, { cache: 'no-store' });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(json.error || `Erreur chargement Data Room (${resp.status})`);
  return json.exists ? json.manifest : null;
}

export async function saveCloudManifest(data, baseVersion) {
  const token = getAdminToken();
  if (!token) {
    const err = new Error('Jeton administrateur requis.');
    err.authRequired = true;
    throw err;
  }
  const resp = await fetch(`${API_URL}?action=save`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, baseVersion: baseVersion || 0, data }),
  });
  const json = await resp.json().catch(() => ({}));
  if (resp.status === 401) {
    clearAdminToken();
    const err = new Error(json.error || 'Jeton administrateur expiré.');
    err.authRequired = true;
    throw err;
  }
  if (resp.status === 409) {
    const err = new Error(json.error || 'Conflit de version.');
    err.conflict = true;
    err.manifest = json.manifest;
    throw err;
  }
  if (!resp.ok) throw new Error(json.error || 'Erreur enregistrement Data Room.');
  return json.manifest;
}

export function isCloudUrl(url) {
  if (typeof url !== 'string') return false;
  return (
    url.includes('firebasestorage.googleapis.com/') ||
    url.includes('storage.googleapis.com/') ||
    url.includes('.firebasestorage.app/')
  );
}

export function getCloudFileProxyUrl(urlOrPath) {
  if (!urlOrPath || typeof urlOrPath !== 'string') return null;
  if (isCloudUrl(urlOrPath)) {
    return `${API_URL}?action=file&url=${encodeURIComponent(urlOrPath)}`;
  }
  if (urlOrPath.startsWith('dataroom/')) {
    return `${API_URL}?action=file&path=${encodeURIComponent(urlOrPath)}`;
  }
  return null;
}

export async function deleteCloudFiles(urls = []) {
  const clean = urls.filter(
    (u) => typeof u === 'string' && (isCloudUrl(u) || u.startsWith('dataroom/'))
  );
  if (clean.length === 0) return true;
  const token = getAdminToken();
  if (!token) return false;
  try {
    const resp = await fetch(`${API_URL}?action=delete-files`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, urls: clean }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

// ----------------------------------------------------------------------------- Upload fichiers vers Firebase Storage (100% same-origin, sans CORS)
function sanitizeSegment(s = '') {
  return String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 120) || 'document';
}

async function uploadDirectViaApi(fileOrBlob, { token, pathname, contentType, onProgress }) {
  if (typeof onProgress === 'function') onProgress(15);
  const resp = await fetch(`${API_URL}?action=upload-direct`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'x-dataroom-content-type': contentType,
      'x-dataroom-token': token,
      'x-dataroom-pathname': encodeURIComponent(pathname),
    },
    body: fileOrBlob,
  });
  const json = await resp.json().catch(() => ({}));
  if (resp.status === 401) {
    clearAdminToken();
    const err = new Error(json.error || 'Jeton administrateur expiré.');
    err.authRequired = true;
    throw err;
  }
  if (!resp.ok || !json.url) {
    throw new Error(json.error || `Erreur upload direct (${resp.status})`);
  }
  if (typeof onProgress === 'function') onProgress(100);
  return { url: json.url, pathname: json.pathname, contentType: json.contentType || contentType };
}

async function uploadChunkedViaApi(fileOrBlob, { token, pathname, contentType, onProgress }) {
  const totalSize = fileOrBlob.size;
  const initResp = await fetch(`${API_URL}?action=upload-init`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, pathname, contentType }),
  });
  const initJson = await initResp.json().catch(() => ({}));
  if (initResp.status === 401) {
    clearAdminToken();
    const err = new Error(initJson.error || 'Jeton administrateur expiré.');
    err.authRequired = true;
    throw err;
  }
  if (!initResp.ok || !initJson.sessionToken) {
    throw new Error(initJson.error || 'Impossible d\'initialiser le téléversement Firebase Storage.');
  }

  let offset = 0;
  let finalResult = null;
  while (offset < totalSize) {
    const end = Math.min(offset + CHUNK_SIZE_BYTES, totalSize);
    const chunk = fileOrBlob.slice(offset, end);
    const contentRange = `bytes ${offset}-${end - 1}/${totalSize}`;

    const chunkResp = await fetch(`${API_URL}?action=upload-chunk`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'x-dataroom-token': token,
        'x-upload-session': initJson.sessionToken,
        'x-content-range': contentRange,
      },
      body: chunk,
    });
    const chunkJson = await chunkResp.json().catch(() => ({}));
    if (chunkResp.status === 401) {
      clearAdminToken();
      const err = new Error(chunkJson.error || 'Jeton administrateur expiré.');
      err.authRequired = true;
      throw err;
    }
    if (!chunkResp.ok) {
      throw new Error(chunkJson.error || `Erreur transfert fragment (${chunkResp.status})`);
    }

    offset = end;
    if (typeof onProgress === 'function') {
      onProgress(Math.min(99, Math.round((offset / totalSize) * 100)));
    }
    if (chunkJson.done && chunkJson.url) {
      finalResult = chunkJson;
    }
  }

  if (!finalResult?.url) {
    throw new Error('Transfert incomplet vers Firebase Storage.');
  }
  if (typeof onProgress === 'function') onProgress(100);
  return {
    url: finalResult.url,
    pathname: finalResult.pathname || initJson.pathname,
    contentType: finalResult.contentType || contentType,
  };
}

/**
 * Téléverse un fichier dans Firebase Storage via l'API same-origin /api/dataroom (admin uniquement).
 * @returns {Promise<{ url: string, pathname: string, contentType: string }>}
 */
export async function uploadFileToCloud(fileOrBlob, { portfolioId = 'helios', category = 'General', fileName = '', onProgress = null } = {}) {
  const token = getAdminToken();
  if (!token) {
    const err = new Error('Jeton administrateur requis pour téléverser.');
    err.authRequired = true;
    throw err;
  }
  const name = sanitizeSegment(fileName || fileOrBlob?.name || 'document.pdf');
  const pathname = `dataroom/${sanitizeSegment(portfolioId)}/${sanitizeSegment(category)}/${name}`;
  const contentType = fileOrBlob?.type || 'application/octet-stream';
  const size = fileOrBlob?.size || 0;

  if (size > 0 && size <= DIRECT_UPLOAD_MAX_BYTES) {
    return uploadDirectViaApi(fileOrBlob, { token, pathname, contentType, onProgress });
  }
  return uploadChunkedViaApi(fileOrBlob, { token, pathname, contentType, onProgress });
}
