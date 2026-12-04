import admin from 'firebase-admin';

const DEFAULT_PROJECT_ID = 'nelsonpv-4722c';
const DEFAULT_STORAGE_BUCKET = 'nelsonpv-4722c.firebasestorage.app';

function normalizePrivateKey(rawKey) {
  if (!rawKey || typeof rawKey !== 'string') return '';
  let key = rawKey.trim();

  // Supprimer guillemets englobants éventuels
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1);
  }

  key = key.replace(/\\n/g, '\n').replace(/"/g, '');

  const header = '-----BEGIN PRIVATE KEY-----';
  const footer = '-----END PRIVATE KEY-----';

  if (key.includes(header) && key.includes(footer)) {
    const body = key
      .split(header)[1]
      .split(footer)[0]
      .replace(/\\n/g, '')
      .replace(/\\r/g, '')
      .replace(/\s+/g, '');
    const lines = body.match(/.{1,64}/g);
    if (lines) {
      return `${header}\n${lines.join('\n')}\n${footer}`;
    }
  } else if (!key.includes('-----BEGIN')) {
    return `${header}\n${key}\n${footer}`;
  }

  return key;
}

function resolveServiceAccountConfig() {
  let projectId = (process.env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID).trim();
  let clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  let privateKey = process.env.FIREBASE_PRIVATE_KEY || '';
  const storageBucket = (process.env.FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app` || DEFAULT_STORAGE_BUCKET).trim();

  // Support d'un JSON complet dans FIREBASE_SERVICE_ACCOUNT_JSON ou FIREBASE_PRIVATE_KEY
  const jsonCandidate = process.env.FIREBASE_SERVICE_ACCOUNT_JSON || (privateKey.trim().startsWith('{') ? privateKey : '');
  if (jsonCandidate && jsonCandidate.trim().startsWith('{')) {
    try {
      const sa = JSON.parse(jsonCandidate);
      if (sa.project_id) projectId = String(sa.project_id).trim();
      if (sa.client_email) clientEmail = String(sa.client_email).trim();
      if (sa.private_key) privateKey = String(sa.private_key);
    } catch {
      // Continuer avec les variables individuelles
    }
  }

  return {
    projectId,
    clientEmail,
    privateKey: normalizePrivateKey(privateKey),
    storageBucket,
  };
}

export function isFirebaseAdminConfigured() {
  const cfg = resolveServiceAccountConfig();
  return Boolean(cfg.projectId && cfg.clientEmail && cfg.privateKey);
}

export function getStorageBucketName() {
  return resolveServiceAccountConfig().storageBucket;
}

export function getFirebaseAdmin() {
  if (!admin.apps.length) {
    const cfg = resolveServiceAccountConfig();
    if (!cfg.clientEmail || !cfg.privateKey) {
      throw new Error(
        'Configuration Firebase Admin manquante (FIREBASE_CLIENT_EMAIL et/ou FIREBASE_PRIVATE_KEY). Ajoutez ces variables dans Vercel > Settings > Environment Variables.'
      );
    }
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: cfg.projectId,
        clientEmail: cfg.clientEmail,
        privateKey: cfg.privateKey,
      }),
      storageBucket: cfg.storageBucket,
    });
  }
  return admin;
}

export function getAdminDb() {
  return getFirebaseAdmin().firestore();
}

export function getAdminBucket() {
  return getFirebaseAdmin().storage().bucket(getStorageBucketName());
}
