import crypto from 'crypto';
import { getAdminDb, getAdminBucket, isFirebaseAdminConfigured } from './_lib/firebaseAdmin.js';

/**
 * Vercel Serverless Function : /api/dataroom
 *
 * Stockage CLOUD partagé de la Data Room sur Firebase (projet nelsonpv-4722c) :
 *  - Le manifeste est stocké dans Firestore : `enr_dataroom/manifest` (+ 20 backups versionnés).
 *  - Les fichiers (PDF, XLSX...) sont stockés dans Firebase Storage (`nelsonpv-4722c.firebasestorage.app`).
 *  - Upload 100% same-origin sans CORS (`upload-direct` <= 3 Mo, `upload-init` + `upload-chunk` > 3 Mo),
 *    + configuration CORS automatique du bucket pour les lectures directes.
 *  - Proxy de lecture same-origin (`GET /api/dataroom?action=file&url=...`) en secours anti-CORS.
 */

const ADMIN_EMAIL = 'y.barberis@enr-courtage.fr';
const ADMIN_PASSWORDS = [
  'Invest@enr!01', 'invest@enr!01',
  'Invest@enr01', 'invest@enr01',
  'Invest@enr!1', 'invest@enr!1',
  'Enr2026!admin', 'admin2026', 'HELIOS2026',
];
const MANIFEST_COLLECTION = 'enr_dataroom';
const MANIFEST_DOC_ID = 'manifest';
const MANIFEST_PREFIX = 'dataroom/_manifest/';
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 jours
const MANIFEST_BACKUPS_TO_KEEP = 20;
const MANIFEST_CACHE_TTL_MS = 15 * 1000;

const REQUIRED_CORS_ORIGINS = [
  'https://www.enr-courtage.fr',
  'https://enr-courtage.fr',
  'https://enr-courtage-website.vercel.app',
  'http://localhost:3000',
  'http://localhost:5173',
];

let manifestCache = { data: null, exists: false, fetchedAt: 0 };
let corsEnsured = false;

function getSecret() {
  return process.env.DATAROOM_ADMIN_SECRET || process.env.FIREBASE_PRIVATE_KEY || 'enr-dataroom-fallback-secret';
}

function signToken(expiresAt) {
  const sig = crypto.createHmac('sha256', getSecret()).update(`admin:${ADMIN_EMAIL}:${expiresAt}`).digest('hex');
  return `${expiresAt}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [expStr, sig] = token.split('.');
  const exp = Number(expStr);
  if (!exp || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = signToken(exp).split('.')[1];
  try {
    return crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}

function signUploadSession(payload) {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSecret()).update(`upload-session:${encoded}`).digest('hex');
  return `${encoded}.${sig}`;
}

function verifyUploadSession(sessionToken) {
  if (!sessionToken || typeof sessionToken !== 'string' || !sessionToken.includes('.')) return null;
  const [encoded, sig] = sessionToken.split('.');
  const expected = crypto.createHmac('sha256', getSecret()).update(`upload-session:${encoded}`).digest('hex');
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'))) return null;
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload?.exp || payload.exp < Date.now()) return null;
    if (typeof payload.sessionUri !== 'string' || !payload.sessionUri.startsWith('https://storage.googleapis.com/')) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

async function ensureBucketCors(bucket) {
  if (corsEnsured) return;
  corsEnsured = true;
  try {
    const [metadata] = await bucket.getMetadata();
    const existing = Array.isArray(metadata?.cors) ? metadata.cors : [];
    const hasAllOrigins = existing.some(
      (rule) =>
        Array.isArray(rule?.origin) &&
        (rule.origin.includes('*') || REQUIRED_CORS_ORIGINS.every((o) => rule.origin.includes(o))) &&
        Array.isArray(rule?.method) &&
        rule.method.includes('GET') &&
        rule.method.includes('PUT')
    );
    if (hasAllOrigins) return;

    const mergedCors = [
      ...existing,
      {
        origin: REQUIRED_CORS_ORIGINS,
        method: ['GET', 'HEAD', 'PUT', 'POST', 'DELETE', 'OPTIONS'],
        responseHeader: ['Content-Type', 'Content-Length', 'Content-Range', 'ETag', 'x-goog-resumable', 'Authorization'],
        maxAgeSeconds: 3600,
      },
    ];
    await bucket.setCorsConfiguration(mergedCors);
  } catch (err) {
    // Non bloquant : l'upload passe désormais par le serveur (same-origin) même sans droit setCorsConfiguration
    console.warn('Configuration CORS bucket Storage ignorée:', err?.message || err);
  }
}

async function readRawBuffer(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (req.body instanceof Uint8Array) return Buffer.from(req.body);
  if (typeof req.body === 'string') return Buffer.from(req.body, 'binary');
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try { return JSON.parse(req.body); } catch { return {}; }
    }
    if (Buffer.isBuffer(req.body)) {
      try { return JSON.parse(req.body.toString('utf8')); } catch { return {}; }
    }
    return req.body;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}

function getManifestDocRef() {
  return getAdminDb().collection(MANIFEST_COLLECTION).doc(MANIFEST_DOC_ID);
}

async function readCurrentManifest({ bypassCache = false } = {}) {
  if (!bypassCache && manifestCache.fetchedAt > 0 && Date.now() - manifestCache.fetchedAt < MANIFEST_CACHE_TTL_MS) {
    return { manifest: manifestCache.data, exists: manifestCache.exists };
  }

  const snap = await getManifestDocRef().get();
  if (!snap.exists) {
    manifestCache = { data: null, exists: false, fetchedAt: Date.now() };
    return { manifest: null, exists: false };
  }

  const manifest = snap.data() || null;
  manifestCache = { data: manifest, exists: Boolean(manifest), fetchedAt: Date.now() };
  return { manifest, exists: Boolean(manifest) };
}

function sanitizeData(data = {}) {
  const stripBinary = (cats) => {
    const out = {};
    Object.entries(cats || {}).forEach(([cat, files]) => {
      out[cat] = (Array.isArray(files) ? files : []).map((f) => {
        const { fileData: _fileData, rawFile: _rawFile, site: _site, ...rest } = f || {};
        return rest;
      });
    });
    return out;
  };
  const customDataRoom = {};
  Object.entries(data.customDataRoom || {}).forEach(([pId, cats]) => {
    customDataRoom[pId] = stripBinary(cats);
  });
  return JSON.parse(
    JSON.stringify({
      customDataRoom,
      deletedDefaultDocs: data.deletedDefaultDocs || {},
      documentSiteAssignments: data.documentSiteAssignments || {},
    })
  );
}

function validateStoragePathname(pathname) {
  const clean = String(pathname || '').replace(/^\/+/, '');
  if (!clean.startsWith('dataroom/') || clean.startsWith(MANIFEST_PREFIX) || clean.includes('..')) {
    throw new Error('Chemin de stockage invalide.');
  }
  return clean;
}

function appendRandomSuffix(pathname) {
  const suffix = crypto.randomBytes(6).toString('hex');
  const lastSlash = pathname.lastIndexOf('/');
  const lastDot = pathname.lastIndexOf('.');
  if (lastDot > lastSlash) {
    return `${pathname.slice(0, lastDot)}-${suffix}${pathname.slice(lastDot)}`;
  }
  return `${pathname}-${suffix}`;
}

function buildFirebaseDownloadUrl(bucketName, pathname, downloadToken) {
  return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(pathname)}?alt=media&token=${encodeURIComponent(downloadToken)}`;
}

function extractStoragePathFromUrl(input, bucketName) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('dataroom/') && !trimmed.startsWith(MANIFEST_PREFIX) && !trimmed.includes('..')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname === 'firebasestorage.googleapis.com') {
      const match = parsed.pathname.match(/\/v0\/b\/([^/]+)\/o\/(.+)$/);
      if (match && match[2]) {
        const decoded = decodeURIComponent(match[2]);
        if (decoded.startsWith('dataroom/') && !decoded.startsWith(MANIFEST_PREFIX) && !decoded.includes('..')) {
          return decoded;
        }
      }
    }
    if (parsed.hostname === 'storage.googleapis.com') {
      const prefix = `/${bucketName}/`;
      if (parsed.pathname.startsWith(prefix)) {
        const decoded = decodeURIComponent(parsed.pathname.slice(prefix.length));
        if (decoded.startsWith('dataroom/') && !decoded.startsWith(MANIFEST_PREFIX) && !decoded.includes('..')) {
          return decoded;
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function pruneOldManifestBackups(docRef) {
  try {
    const snap = await docRef.collection('backups').orderBy('version', 'desc').offset(MANIFEST_BACKUPS_TO_KEEP).get();
    if (snap.empty) return;
    const batch = getAdminDb().batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (e) {
    console.warn('Nettoyage backups manifeste Firestore:', e?.message || e);
  }
}

export default async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (!isFirebaseAdminConfigured()) {
    return res.status(500).json({
      error: 'Stockage cloud Data Room Firebase non configuré (FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY manquants).',
    });
  }

  const action = String(req.query?.action || '').toLowerCase();

  try {
    // ------------------------------------------------------------------ PROXY LECTURE FICHIER SAME-ORIGIN (anti-CORS)
    if (req.method === 'GET' && action === 'file') {
      const bucket = getAdminBucket();
      await ensureBucketCors(bucket);
      const rawRef = String(req.query?.path || req.query?.url || '');
      const storagePath = extractStoragePathFromUrl(rawRef, bucket.name);
      if (!storagePath) {
        return res.status(400).json({ error: 'Chemin de fichier Data Room invalide.' });
      }

      const file = bucket.file(storagePath);
      const [exists] = await file.exists();
      if (!exists) {
        return res.status(404).json({ error: 'Fichier introuvable dans Firebase Storage.' });
      }

      const [meta] = await file.getMetadata();
      const [buffer] = await file.download();
      res.setHeader('Content-Type', meta?.contentType || 'application/octet-stream');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.setHeader('Content-Length', String(buffer.length));
      return res.status(200).send(buffer);
    }

    // ------------------------------------------------------------------ LECTURE MANIFESTE (tous)
    if (req.method === 'GET') {
      // S'assurer une fois par instance que le bucket autorise le domaine pour les lectures directes
      ensureBucketCors(getAdminBucket()).catch(() => {});
      const { manifest, exists } = await readCurrentManifest();
      return res.status(200).json({ success: true, exists, manifest: manifest || null });
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Méthode non autorisée.' });
    }

    // ------------------------------------------------------------------ UPLOAD DIRECT BINAIRE SAME-ORIGIN (<= 3 Mo, admin)
    if (action === 'upload-direct') {
      const token = String(req.headers['x-dataroom-token'] || '');
      if (!verifyToken(token)) {
        return res.status(401).json({ error: 'Action réservée à l\'administrateur (jeton invalide ou expiré).', authRequired: true });
      }
      const rawPathname = decodeURIComponent(String(req.headers['x-dataroom-pathname'] || ''));
      const finalPathname = appendRandomSuffix(validateStoragePathname(rawPathname));
      const contentType = String(req.headers['x-dataroom-content-type'] || req.headers['content-type'] || 'application/octet-stream');
      const buffer = await readRawBuffer(req);
      if (!buffer || buffer.length === 0) {
        return res.status(400).json({ error: 'Fichier vide.' });
      }

      const bucket = getAdminBucket();
      await ensureBucketCors(bucket);
      const downloadToken = crypto.randomUUID();
      await bucket.file(finalPathname).save(buffer, {
        contentType,
        resumable: false,
        metadata: {
          cacheControl: 'public, max-age=31536000',
          metadata: {
            firebaseStorageDownloadTokens: downloadToken,
            uploadedBy: ADMIN_EMAIL,
          },
        },
      });

      const url = buildFirebaseDownloadUrl(bucket.name, finalPathname, downloadToken);
      return res.status(200).json({ success: true, url, pathname: finalPathname, contentType });
    }

    // ------------------------------------------------------------------ UPLOAD CHUNK SAME-ORIGIN (> 3 Mo, sans CORS, admin)
    if (action === 'upload-chunk') {
      const token = String(req.headers['x-dataroom-token'] || '');
      if (!verifyToken(token)) {
        return res.status(401).json({ error: 'Action réservée à l\'administrateur (jeton invalide ou expiré).', authRequired: true });
      }
      const session = verifyUploadSession(String(req.headers['x-upload-session'] || ''));
      if (!session) {
        return res.status(400).json({ error: 'Session d\'upload invalide ou expirée.' });
      }
      const contentRange = String(req.headers['x-content-range'] || '');
      if (!/^bytes \d+-\d+\/\d+$/.test(contentRange)) {
        return res.status(400).json({ error: 'En-tête Content-Range invalide.' });
      }

      const buffer = await readRawBuffer(req);
      const putResp = await fetch(session.sessionUri, {
        method: 'PUT',
        headers: {
          'Content-Type': session.contentType || 'application/octet-stream',
          'Content-Length': String(buffer.length),
          'Content-Range': contentRange,
        },
        body: buffer,
      });

      if (putResp.status === 308) {
        return res.status(200).json({ success: true, done: false });
      }
      if (!putResp.ok) {
        const errText = await putResp.text().catch(() => '');
        return res.status(502).json({ error: `Erreur transfert Firebase Storage (${putResp.status})${errText ? ` : ${errText.slice(0, 160)}` : ''}` });
      }

      const bucket = getAdminBucket();
      const url = buildFirebaseDownloadUrl(bucket.name, session.pathname, session.downloadToken);
      return res.status(200).json({
        success: true,
        done: true,
        url,
        pathname: session.pathname,
        contentType: session.contentType || 'application/octet-stream',
      });
    }

    const body = await readBody(req);

    // ------------------------------------------------------------------ AUTH ADMIN
    if (action === 'auth') {
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '').trim();
      if (email !== ADMIN_EMAIL || !ADMIN_PASSWORDS.includes(password)) {
        return res.status(401).json({ error: 'Identifiants administrateur invalides.' });
      }
      const expiresAt = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
      return res.status(200).json({ success: true, token: signToken(expiresAt), expiresAt });
    }

    // Toutes les actions suivantes nécessitent le jeton administrateur
    if (!verifyToken(body.token)) {
      return res.status(401).json({ error: 'Action réservée à l\'administrateur (jeton invalide ou expiré).', authRequired: true });
    }

    // ------------------------------------------------------------------ INIT UPLOAD CHUNKÉ SAME-ORIGIN (admin)
    if (action === 'upload-init') {
      const cleanPath = validateStoragePathname(body.pathname);
      const finalPathname = appendRandomSuffix(cleanPath);
      const contentType = String(body.contentType || 'application/octet-stream');
      const bucket = getAdminBucket();
      await ensureBucketCors(bucket);
      const downloadToken = crypto.randomUUID();
      const [sessionUri] = await bucket.file(finalPathname).createResumableUpload({
        metadata: {
          contentType,
          cacheControl: 'public, max-age=31536000',
          metadata: {
            firebaseStorageDownloadTokens: downloadToken,
            uploadedBy: ADMIN_EMAIL,
          },
        },
      });
      const sessionToken = signUploadSession({
        sessionUri,
        pathname: finalPathname,
        downloadToken,
        contentType,
        exp: Date.now() + 60 * 60 * 1000, // 1 heure
      });
      return res.status(200).json({
        success: true,
        sessionToken,
        pathname: finalPathname,
        contentType,
      });
    }

    // ------------------------------------------------------------------ URL SIGNÉE D'UPLOAD FIREBASE STORAGE (admin, compatibilité)
    if (action === 'upload-url') {
      const cleanPath = validateStoragePathname(body.pathname);
      const finalPathname = appendRandomSuffix(cleanPath);
      const contentType = String(body.contentType || 'application/octet-stream');
      const bucket = getAdminBucket();
      await ensureBucketCors(bucket);
      const [uploadUrl] = await bucket.file(finalPathname).getSignedUrl({
        version: 'v4',
        action: 'write',
        expires: Date.now() + 15 * 60 * 1000,
        contentType,
      });
      return res.status(200).json({
        success: true,
        uploadUrl,
        pathname: finalPathname,
        contentType,
      });
    }

    // ------------------------------------------------------------------ FINALISATION UPLOAD (compatibilité)
    if (action === 'finalize-upload') {
      const cleanPath = validateStoragePathname(body.pathname);
      const bucket = getAdminBucket();
      const file = bucket.file(cleanPath);
      const [meta] = await file.getMetadata();
      let downloadToken = meta?.metadata?.firebaseStorageDownloadTokens;
      if (!downloadToken) {
        downloadToken = crypto.randomUUID();
        await file.setMetadata({
          cacheControl: 'public, max-age=31536000',
          metadata: {
            ...(meta?.metadata || {}),
            firebaseStorageDownloadTokens: downloadToken,
            uploadedBy: ADMIN_EMAIL,
          },
        });
      }
      const url = buildFirebaseDownloadUrl(bucket.name, cleanPath, String(downloadToken).split(',')[0]);
      return res.status(200).json({
        success: true,
        url,
        pathname: cleanPath,
        contentType: meta?.contentType || 'application/octet-stream',
      });
    }

    // ------------------------------------------------------------------ ENREGISTREMENT MANIFESTE (admin)
    if (action === 'save') {
      const { manifest } = await readCurrentManifest({ bypassCache: true });
      const currentVersion = manifest?.version || 0;
      const baseVersion = Number(body.baseVersion || 0);

      if (baseVersion !== currentVersion) {
        return res.status(409).json({
          error: 'La Data Room a été modifiée depuis un autre poste. Rechargement nécessaire.',
          conflict: true,
          manifest,
        });
      }

      const nextVersion = currentVersion + 1;
      const nextManifest = {
        version: nextVersion,
        updatedAt: new Date().toISOString(),
        updatedBy: ADMIN_EMAIL,
        ...sanitizeData(body.data || {}),
      };

      const docRef = getManifestDocRef();
      const padded = String(nextVersion).padStart(8, '0');
      await Promise.all([
        docRef.set(nextManifest),
        docRef.collection('backups').doc(`v${padded}`).set(nextManifest),
      ]);
      manifestCache = { data: nextManifest, exists: true, fetchedAt: Date.now() };

      await pruneOldManifestBackups(docRef);

      return res.status(200).json({ success: true, manifest: nextManifest });
    }

    // ------------------------------------------------------------------ SUPPRESSION FICHIERS (admin)
    if (action === 'delete-files') {
      const bucket = getAdminBucket();
      const rawUrls = Array.isArray(body.urls) ? body.urls : [];
      const paths = Array.from(
        new Set(rawUrls.map((u) => extractStoragePathFromUrl(u, bucket.name)).filter(Boolean))
      );

      let deleted = 0;
      await Promise.all(
        paths.map(async (p) => {
          try {
            await bucket.file(p).delete({ ignoreNotFound: true });
            deleted += 1;
          } catch (err) {
            console.warn(`Suppression Firebase Storage impossible (${p}):`, err?.message || err);
          }
        })
      );

      return res.status(200).json({ success: true, deleted });
    }

    return res.status(400).json({ error: 'Action inconnue.' });
  } catch (error) {
    console.error('Erreur API Data Room (Firebase):', error);
    return res.status(500).json({ error: error?.message || 'Erreur interne Data Room.' });
  }
}
