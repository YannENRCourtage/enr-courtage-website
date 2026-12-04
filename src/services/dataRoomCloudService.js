/**
 * Service CLOUD de la Data Room (Firebase Firestore + Firebase Storage via /api/dataroom).
 *
 * Tous les utilisateurs, quel que soit leur poste ou leur connexion, voient les mêmes documents.
 * Seul l'administrateur (jeton signé HMAC) peut téléverser, modifier ou supprimer.
 */

const API_URL = '/api/dataroom';
const TOKEN_KEY = 'enr_dataroom_admin_token';
const DIRECT_UPLOAD_MAX_BYTES = 4 * 1024 * 1024; // 4 Mo (limite body serverless Vercel)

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

// ----------------------------------------------------------------------------- Upload fichiers vers Firebase Storage
function sanitizeSegment(s = '') {
  return String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 120) || 'document';
}

function putFileWithProgress(uploadUrl, fileOrBlob, contentType, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', contentType);
    if (typeof onProgress === 'function') {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0) {
          onProgress(Math.round((e.loaded / e.total) * 100));
        }
      };
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`Upload Storage refusé (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('Erreur réseau lors de l\'upload vers Firebase Storage.'));
    xhr.send(fileOrBlob);
  });
}

async function uploadDirectViaApi(fileOrBlob, { token, pathname, contentType, onProgress }) {
  const resp = await fetch(`${API_URL}?action=upload-direct`, {
    method: 'POST',
    headers: {
      'Content-Type': contentType,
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

/**
 * Téléverse un fichier dans Firebase Storage via l'API sécurisée /api/dataroom (admin uniquement).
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

  // 1. Demander une URL signée V4 (supporte les fichiers jusqu'à 500 Mo sans passer par la limite body Vercel)
  const urlResp = await fetch(`${API_URL}?action=upload-url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, pathname, contentType }),
  });
  const urlJson = await urlResp.json().catch(() => ({}));
  if (urlResp.status === 401) {
    clearAdminToken();
    const err = new Error(urlJson.error || 'Jeton administrateur expiré.');
    err.authRequired = true;
    throw err;
  }
  if (!urlResp.ok || !urlJson.uploadUrl) {
    throw new Error(urlJson.error || 'Impossible d\'initialiser le téléversement Firebase Storage.');
  }

  try {
    await putFileWithProgress(urlJson.uploadUrl, fileOrBlob, contentType, onProgress);
    const finResp = await fetch(`${API_URL}?action=finalize-upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, pathname: urlJson.pathname }),
    });
    const finJson = await finResp.json().catch(() => ({}));
    if (!finResp.ok || !finJson.url) {
      throw new Error(finJson.error || 'Finalisation upload Firebase Storage impossible.');
    }
    return {
      url: finJson.url,
      pathname: finJson.pathname || urlJson.pathname,
      contentType: finJson.contentType || contentType,
    };
  } catch (signedErr) {
    // Fallback automatique via l'API serveur si CORS bloque le PUT direct sur le bucket (fichiers <= 4 Mo)
    if (size > 0 && size <= DIRECT_UPLOAD_MAX_BYTES) {
      return uploadDirectViaApi(fileOrBlob, { token, pathname, contentType, onProgress });
    }
    throw signedErr;
  }
}
