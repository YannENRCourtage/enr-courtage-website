import { put, list, del } from '@vercel/blob';

/**
 * Vercel Serverless Function : /api/investisseurs/credentials
 *
 * Synchronisation CLOUD des mots de passe des investisseurs (Vercel Blob).
 * Permet à tout utilisateur de réinitialiser son mot de passe ou à l'administrateur
 * de modifier un mot de passe, et garantit que le mot de passe est immédiatement
 * effectif sur TOUS les supports (PC local, mobile, extérieur, production).
 *
 * GET  /api/investisseurs/credentials
 *      -> Retourne la table des mots de passe personnalisés { [email]: password }
 *
 * POST /api/investisseurs/credentials
 *      -> { action: 'reset-password' | 'update-password', email, newPassword, investorName, companyName, userAgent }
 *      -> Enregistre le nouveau mot de passe dans le Blob Cloud
 *      -> Notifie automatiquement l'administrateur via Formspree (email de contact)
 */

const CREDENTIALS_PREFIX = 'auth/_credentials/';
const CREDENTIALS_LATEST_PATH = `${CREDENTIALS_PREFIX}latest.json`;
const BACKUPS_TO_KEEP = 15;
const FORMSPREE_ENDPOINT = 'https://formspree.io/f/mrblwazb';
const CREDENTIALS_CACHE_TTL_MS = 10 * 1000;

let credentialsCache = { data: null, fetchedAt: 0 };

function getPublicBlobBaseUrl() {
  const token = process.env.BLOB_READ_WRITE_TOKEN || '';
  const parts = token.split('_');
  if (parts.length >= 4 && parts[3]) {
    return `https://${parts[3].toLowerCase()}.public.blob.vercel-storage.com`;
  }
  return null;
}

const EMPTY_CREDENTIALS = () => ({
  passwords: {},
  pendingRequests: [],
  approvedInvestors: {},
  rejectedEmails: [],
  history: [],
});

async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try { return JSON.parse(req.body); } catch { return {}; }
    }
    return req.body;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}

async function listCredentialVersions() {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix: CREDENTIALS_PREFIX, cursor, limit: 1000 });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  return blobs
    .filter((b) => b.pathname !== CREDENTIALS_LATEST_PATH)
    .map((b) => {
      const m = b.pathname.match(/v(\d+)-/);
      return { ...b, version: m ? Number(m[1]) : 0 };
    })
    .sort((a, b) => b.version - a.version || new Date(b.uploadedAt) - new Date(a.uploadedAt));
}

async function readCurrentCredentials({ bypassCache = false, includeVersions = false } = {}) {
  // Lecture directe de latest.json sans appeler blob.list() (0 opération avancée Vercel Blob)
  if (!includeVersions) {
    if (!bypassCache && credentialsCache.data && Date.now() - credentialsCache.fetchedAt < CREDENTIALS_CACHE_TTL_MS) {
      return { credentials: credentialsCache.data, versions: [] };
    }
    const baseUrl = getPublicBlobBaseUrl();
    if (baseUrl) {
      const directResp = await fetch(`${baseUrl}/${CREDENTIALS_LATEST_PATH}`, { cache: 'no-store' });
      if (directResp.ok) {
        const credentials = await directResp.json();
        credentialsCache = { data: credentials, fetchedAt: Date.now() };
        return { credentials, versions: [] };
      }
      if (directResp.status !== 404) {
        return { credentials: EMPTY_CREDENTIALS(), versions: [], blocked: directResp.status === 403 };
      }
    }
  }

  const versions = await listCredentialVersions();
  if (versions.length === 0) {
    return { credentials: EMPTY_CREDENTIALS(), versions };
  }
  const resp = await fetch(`${versions[0].url}?v=${versions[0].version}&t=${Date.now()}`, { cache: 'no-store' });
  if (!resp.ok) {
    return { credentials: EMPTY_CREDENTIALS(), versions, blocked: resp.status === 403 };
  }
  const credentials = await resp.json();
  credentialsCache = { data: credentials, fetchedAt: Date.now() };
  return { credentials, versions };
}

function cleanInvisibleChars(str) {
  return String(str || '').replace(/[\u00A0\u200B\u200C\u200D\uFEFF]/g, '').trim();
}

function fuzzyNormalizeServerPassword(str) {
  return String(str || '')
    .replace(/[\s\u00A0\u200B\u200C\u200D\uFEFF]/g, '')
    .toLowerCase()
    .replace(/[o0]/g, '0')
    .replace(/[1lif|]/g, '1')
    .replace(/[uv]/g, 'u');
}

function matchesServerPassword(inputPassword, storedPassword) {
  if (!inputPassword || !storedPassword) return false;
  const cleanIn = cleanInvisibleChars(inputPassword);
  const cleanSt = cleanInvisibleChars(storedPassword);
  if (!cleanIn || !cleanSt) return false;
  const noSpaceIn = cleanIn.replace(/\s+/g, '');
  const noSpaceSt = cleanSt.replace(/\s+/g, '');
  if (cleanIn === cleanSt || noSpaceIn === noSpaceSt) return true;
  if (cleanIn.toLowerCase() === cleanSt.toLowerCase()) return true;
  if (noSpaceIn.toLowerCase() === noSpaceSt.toLowerCase()) return true;
  if (fuzzyNormalizeServerPassword(cleanIn) === fuzzyNormalizeServerPassword(cleanSt)) return true;
  return false;
}

function buildCloudInvestorProfile(p, cleanEmail, fallbackName = '', fallbackCompany = '') {
  return {
    id: p?.id || `INV-${Date.now()}`,
    email: cleanEmail,
    name: p?.name || fallbackName || '',
    company: p?.company || fallbackCompany || '',
    legalForm: p?.legalForm || 'SAS',
    headOffice: p?.headOffice || '',
    rcsNumber: p?.rcsNumber || '',
    rcsCity: p?.rcsCity || '',
    role: p?.role || 'Investisseur',
    phone: p?.phone || '',
    status: p?.status === 'rejected' ? 'rejected' : 'active',
    ndaSignedAt: p?.ndaSignedAt || p?.userNdaSignedAt || new Date().toISOString(),
    ndaSignedByAdmin: p?.ndaSignedByAdmin !== undefined ? Boolean(p.ndaSignedByAdmin) : true,
    adminSignedAt: p?.adminSignedAt || new Date().toISOString(),
    allowedPortfolios: Array.isArray(p?.allowedPortfolios) ? p.allowedPortfolios : ['helios', 'faraday', 'edison'],
    createdAt: p?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

async function writeNextCredentialsManifest(nextManifest, previousVersions = []) {
  const serialized = JSON.stringify(nextManifest);
  const padded = String(nextManifest.version).padStart(8, '0');
  await Promise.all([
    put(`${CREDENTIALS_PREFIX}v${padded}-${Date.now()}.json`, serialized, {
      access: 'public',
      contentType: 'application/json',
      addRandomSuffix: true,
      cacheControlMaxAge: 0,
    }),
    put(CREDENTIALS_LATEST_PATH, serialized, {
      access: 'public',
      contentType: 'application/json',
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 0,
    }),
  ]);
  credentialsCache = { data: nextManifest, fetchedAt: Date.now() };

  // Nettoyer anciennes versions tout en conservant les sauvegardes récentes
  const stale = previousVersions.slice(BACKUPS_TO_KEEP - 1).map((b) => b.url);
  if (stale.length > 0) {
    try {
      await del(stale);
    } catch (e) {
      console.warn('Nettoyage versions credentials:', e);
    }
  }
}

async function notifyAdminViaFormspree({ email, newPassword, investorName, companyName, clientIp, userAgent, action }) {
  try {
    const isReset = action === 'reset-password';
    await fetch(FORMSPREE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        _subject: `[${isReset ? 'RÉINITIALISATION' : 'MODIFICATION'} MOT DE PASSE] ${investorName || email} (${companyName || 'Investisseur M&A'})`,
        type: isReset ? 'Réinitialisation autonome par l\'utilisateur' : 'Modification de mot de passe',
        investisseur: investorName || 'Investisseur',
        societe: companyName || 'Non spécifié',
        email: email,
        nouveauMotDePasse: newPassword,
        dateHeure: new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }) + ' (Paris)',
        adresseIp: clientIp || 'Non identifiée',
        appareilUserAgent: userAgent || 'Non communiqué',
      }),
    });
  } catch (err) {
    console.warn('Notification Formspree admin impossible:', err);
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Fallback si Vercel Blob n'est pas configuré
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    if (req.method === 'GET') {
      return res.status(200).json({
        success: true,
        passwords: {},
        pendingRequests: [],
        approvedInvestors: {},
        rejectedEmails: [],
        offline: true,
      });
    }
  }

  try {
    // ------------------------------------------------------------------ LECTURE
    if (req.method === 'GET') {
      const { credentials } = await readCurrentCredentials();
      return res.status(200).json({
        success: true,
        passwords: credentials?.passwords || {},
        pendingRequests: Array.isArray(credentials?.pendingRequests) ? credentials.pendingRequests : [],
        approvedInvestors: credentials?.approvedInvestors || {},
        rejectedEmails: Array.isArray(credentials?.rejectedEmails) ? credentials.rejectedEmails : [],
        updatedAt: credentials?.updatedAt || null,
      });
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Méthode non autorisée. Utilisez GET ou POST.' });
    }

    const body = await readBody(req);
    const action = String(body.action || 'reset-password').toLowerCase();
    const cleanEmail = String(body.email || '').trim().toLowerCase();
    const newPassword = String(body.newPassword || '').trim();
    const investorName = String(body.investorName || '').trim();
    const companyName = String(body.companyName || '').trim();
    const userAgent = String(body.userAgent || req.headers['user-agent'] || '');
    const clientIp = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '');

    if (!cleanEmail) {
      return res.status(400).json({ error: 'Adresse e-mail requise.' });
    }

    // ------------------------------------------------------------------ VÉRIFICATION SERVEUR DE CONNEXION (MULTI-NAVIGATEUR / DISTANT)
    if (action === 'verify-login') {
      const candidatePassword = String(body.password || body.newPassword || '');
      if (!process.env.BLOB_READ_WRITE_TOKEN) {
        return res.status(200).json({ success: true, authenticated: false, offline: true });
      }
      const { credentials } = await readCurrentCredentials();
      const passwords = credentials?.passwords || {};
      const approvedInvestors = credentials?.approvedInvestors || {};
      const pendingRequests = Array.isArray(credentials?.pendingRequests) ? credentials.pendingRequests : [];
      const rejectedEmails = Array.isArray(credentials?.rejectedEmails)
        ? credentials.rejectedEmails.map((e) => String(e || '').trim().toLowerCase())
        : [];

      // Recherche insensible à la casse dans passwords et approvedInvestors
      const matchedPassKey = Object.keys(passwords).find(
        (k) => String(k || '').trim().toLowerCase() === cleanEmail
      );
      const storedPass = matchedPassKey ? passwords[matchedPassKey] : '';
      const matchedProfileKey = Object.keys(approvedInvestors).find(
        (k) => String(k || '').trim().toLowerCase() === cleanEmail
      );
      const storedProfile = matchedProfileKey ? approvedInvestors[matchedProfileKey] : null;
      const isPendingInCloud = pendingRequests.some(
        (r) => String(r?.email || '').trim().toLowerCase() === cleanEmail
      );
      const isRejectedInCloud = rejectedEmails.includes(cleanEmail);

      if (isRejectedInCloud && !storedPass) {
        return res.status(200).json({
          success: true,
          authenticated: false,
          errorCode: 'ACCOUNT_REJECTED',
        });
      }

      if (storedPass && matchesServerPassword(candidatePassword, storedPass)) {
        return res.status(200).json({
          success: true,
          authenticated: true,
          email: cleanEmail,
          password: storedPass,
          investor: storedProfile
            ? { ...storedProfile, email: cleanEmail, status: 'active', ndaSignedByAdmin: true }
            : null,
          passwords,
          approvedInvestors,
        });
      }

      if (isPendingInCloud && !storedPass) {
        return res.status(200).json({
          success: true,
          authenticated: false,
          errorCode: 'ACCOUNT_PENDING',
        });
      }

      return res.status(200).json({
        success: true,
        authenticated: false,
        errorCode: 'INVALID_CREDENTIALS',
        passwords,
        approvedInvestors,
      });
    }

    // ------------------------------------------------------------------ SYNCHRONISATION DE PROFIL INVESTISSEUR (ADMIN)
    if (action === 'sync-profile') {
      if (process.env.BLOB_READ_WRITE_TOKEN && body.investorProfile && typeof body.investorProfile === 'object') {
        const { credentials, versions } = await readCurrentCredentials({ bypassCache: true, includeVersions: true });
        const currentVersion = credentials?.version || 0;
        const nextVersion = currentVersion + 1;
        const currentPasswords = { ...(credentials?.passwords || {}) };
        if (newPassword && newPassword.length >= 4) {
          currentPasswords[cleanEmail] = newPassword;
        }
        const currentApproved = { ...(credentials?.approvedInvestors || {}) };
        currentApproved[cleanEmail] = buildCloudInvestorProfile(
          body.investorProfile,
          cleanEmail,
          investorName,
          companyName
        );
        const currentPending = Array.isArray(credentials?.pendingRequests) ? credentials.pendingRequests : [];
        const updatedPending =
          body.investorProfile.status === 'active'
            ? currentPending.filter((r) => (r.email || '').trim().toLowerCase() !== cleanEmail)
            : currentPending;

        const nextManifest = {
          ...credentials,
          version: nextVersion,
          updatedAt: new Date().toISOString(),
          passwords: currentPasswords,
          pendingRequests: updatedPending,
          approvedInvestors: currentApproved,
          rejectedEmails: Array.isArray(credentials?.rejectedEmails)
            ? credentials.rejectedEmails.filter((e) => String(e || '').trim().toLowerCase() !== cleanEmail)
            : [],
          history: credentials?.history || [],
        };
        await writeNextCredentialsManifest(nextManifest, versions);
        return res.status(200).json({
          success: true,
          passwords: nextManifest.passwords,
          approvedInvestors: nextManifest.approvedInvestors,
          pendingRequests: nextManifest.pendingRequests,
        });
      }
      return res.status(200).json({ success: true });
    }

    // ------------------------------------------------------------------ NOUVELLE DEMANDE D'ACCÈS
    if (action === 'register-request') {
      const reg = body.registrationData || {};
      let updatedPending = [];
      if (process.env.BLOB_READ_WRITE_TOKEN) {
        const { credentials, versions } = await readCurrentCredentials({ bypassCache: true, includeVersions: true });
        const currentVersion = credentials?.version || 0;
        const nextVersion = currentVersion + 1;
        const currentPending = Array.isArray(credentials?.pendingRequests) ? credentials.pendingRequests : [];
        const currentRejected = Array.isArray(credentials?.rejectedEmails) ? credentials.rejectedEmails : [];
        const existingIdx = currentPending.findIndex((r) => (r.email || '').trim().toLowerCase() === cleanEmail);
        const nowIso = new Date().toISOString();

        if (existingIdx >= 0) {
          updatedPending = [...currentPending];
          updatedPending[existingIdx] = {
            ...updatedPending[existingIdx],
            ...reg,
            email: cleanEmail,
            status: 'pending',
            updatedAt: nowIso,
          };
        } else {
          updatedPending = [
            {
              ...reg,
              email: cleanEmail,
              status: 'pending',
              createdAt: reg.createdAt || nowIso,
              userNdaSignedAt: reg.userNdaSignedAt || nowIso,
            },
            ...currentPending,
          ];
        }

        const nextManifest = {
          ...credentials,
          version: nextVersion,
          updatedAt: nowIso,
          passwords: credentials?.passwords || {},
          pendingRequests: updatedPending,
          approvedInvestors: credentials?.approvedInvestors || {},
          rejectedEmails: currentRejected.filter((e) => String(e || '').trim().toLowerCase() !== cleanEmail),
          history: credentials?.history || [],
        };
        await writeNextCredentialsManifest(nextManifest, versions);
      }
      return res.status(200).json({
        success: true,
        message: 'Demande enregistrée dans le cloud.',
        pendingRequests: updatedPending,
      });
    }

    // ------------------------------------------------------------------ REFUS OU SUPPRESSION D'UNE DEMANDE EN ATTENTE
    if (action === 'reject-request' || action === 'delete-request') {
      let updatedPending = [];
      if (process.env.BLOB_READ_WRITE_TOKEN) {
        const { credentials, versions } = await readCurrentCredentials({ bypassCache: true, includeVersions: true });
        const currentVersion = credentials?.version || 0;
        const nextVersion = currentVersion + 1;
        const currentPending = Array.isArray(credentials?.pendingRequests) ? credentials.pendingRequests : [];
        const currentRejected = Array.isArray(credentials?.rejectedEmails) ? credentials.rejectedEmails : [];
        const currentApproved = { ...(credentials?.approvedInvestors || {}) };

        updatedPending = currentPending.filter((r) => (r.email || '').trim().toLowerCase() !== cleanEmail);
        if (action === 'reject-request') {
          delete currentApproved[cleanEmail];
        }
        const nextRejected =
          action === 'reject-request'
            ? Array.from(new Set([...currentRejected.map((e) => String(e || '').trim().toLowerCase()), cleanEmail]))
            : currentRejected.filter((e) => String(e || '').trim().toLowerCase() !== cleanEmail);

        const nextManifest = {
          ...credentials,
          version: nextVersion,
          updatedAt: new Date().toISOString(),
          passwords: credentials?.passwords || {},
          pendingRequests: updatedPending,
          approvedInvestors: currentApproved,
          rejectedEmails: nextRejected,
          history: credentials?.history || [],
        };
        await writeNextCredentialsManifest(nextManifest, versions);
      }
      return res.status(200).json({
        success: true,
        message: action === 'reject-request' ? 'Demande refusée dans le cloud.' : 'Demande supprimée du cloud.',
        pendingRequests: updatedPending,
      });
    }

    if (!newPassword || newPassword.length < 4) {
      return res.status(400).json({ error: 'Le nouveau mot de passe doit comporter au moins 4 caractères.' });
    }

    let nextManifest = {
      passwords: { [cleanEmail]: newPassword },
      pendingRequests: [],
      approvedInvestors: {},
      rejectedEmails: [],
    };

    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const { credentials, versions } = await readCurrentCredentials({ bypassCache: true, includeVersions: true });
      const currentVersion = credentials?.version || 0;
      const nextVersion = currentVersion + 1;

      const currentPasswords = credentials?.passwords || {};
      const updatedPasswords = {
        ...currentPasswords,
        [cleanEmail]: newPassword,
      };

      // Toujours préserver les autres demandes en attente ; ne retirer que celle qui vient d'être validée
      const currentPending = Array.isArray(credentials?.pendingRequests) ? credentials.pendingRequests : [];
      const shouldResolvePending =
        action === 'validate-request' ||
        action === 'update-password' ||
        action === 'admin-add' ||
        Boolean(body.removeFromPending);
      const updatedPending = shouldResolvePending
        ? currentPending.filter((r) => (r.email || '').trim().toLowerCase() !== cleanEmail)
        : currentPending;

      const currentRejected = Array.isArray(credentials?.rejectedEmails) ? credentials.rejectedEmails : [];
      const updatedRejected = shouldResolvePending
        ? currentRejected.filter((e) => String(e || '').trim().toLowerCase() !== cleanEmail)
        : currentRejected;

      const currentApproved = { ...(credentials?.approvedInvestors || {}) };
      if (body.investorProfile && typeof body.investorProfile === 'object') {
        currentApproved[cleanEmail] = buildCloudInvestorProfile(
          body.investorProfile,
          cleanEmail,
          investorName,
          companyName
        );
      }

      const updatedHistory = [
        {
          email: cleanEmail,
          updatedAt: new Date().toISOString(),
          action,
          investorName,
          companyName,
          clientIp,
          userAgent,
        },
        ...(credentials?.history || []),
      ].slice(0, 100);

      nextManifest = {
        ...credentials,
        version: nextVersion,
        updatedAt: new Date().toISOString(),
        passwords: updatedPasswords,
        pendingRequests: updatedPending,
        approvedInvestors: currentApproved,
        rejectedEmails: updatedRejected,
        history: updatedHistory,
      };

      await writeNextCredentialsManifest(nextManifest, versions);
    }

    // Notification administrateur via Formspree (uniquement pour les réinitialisations autonomes par l'investisseur)
    if (action === 'reset-password') {
      await notifyAdminViaFormspree({
        email: cleanEmail,
        newPassword,
        investorName,
        companyName,
        clientIp,
        userAgent,
        action,
      });
    }

    return res.status(200).json({
      success: true,
      email: cleanEmail,
      message: 'Identifiants mis à jour avec succès.',
      passwords: nextManifest.passwords,
      pendingRequests: nextManifest.pendingRequests,
      approvedInvestors: nextManifest.approvedInvestors,
    });
  } catch (error) {
    console.error('Erreur API credentials:', error);
    return res.status(500).json({ error: error?.message || 'Erreur lors de la mise à jour des identifiants.' });
  }
}
