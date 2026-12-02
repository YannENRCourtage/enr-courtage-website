/**
 * Service de Synchronisation Cloud des Mots de Passe & Notifications M&A
 *
 * Permet aux utilisateurs de réinitialiser leur mot de passe depuis n'importe quel support
 * (ordinateur, mobile, local ou extérieur) et garantit la persistance universelle
 * ainsi que la notification immédiate de l'administrateur.
 */

const API_CREDENTIALS_URL = '/api/investisseurs/credentials';
const FORMSPREE_ENDPOINT = 'https://formspree.io/f/mrblwazb';

export async function fetchCloudCredentials() {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${API_CREDENTIALS_URL}?t=${Date.now()}`, {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timeoutId);
    if (!res.ok) {
      console.warn('[CredentialsService] Réponse HTTP non-OK:', res.status);
      return { passwords: {}, pendingRequests: [], approvedInvestors: {}, rejectedEmails: [], networkError: true };
    }
    const data = await res.json();
    const passwords = data?.passwords || {};
    return {
      ...passwords,
      passwords,
      pendingRequests: Array.isArray(data?.pendingRequests) ? data.pendingRequests : [],
      approvedInvestors: data?.approvedInvestors || {},
      rejectedEmails: Array.isArray(data?.rejectedEmails) ? data.rejectedEmails : [],
      updatedAt: data?.updatedAt || null,
      networkError: false,
    };
  } catch (err) {
    console.warn('[CredentialsService] Erreur réseau / timeout lors de la sync cloud:', err?.message || err);
    // Si hors ligne ou réseau restreint, renvoyer un mapping vide avec indicateur d'erreur technique
    return { passwords: {}, pendingRequests: [], approvedInvestors: {}, rejectedEmails: [], networkError: true };
  }
}

export async function verifyCloudLogin(email, password) {
  const cleanEmail = String(email || '').replace(/[\u00A0\u200B\u200C\u200D\uFEFF]/g, '').trim().toLowerCase();
  const cleanPass = String(password || '').replace(/[\u00A0\u200B\u200C\u200D\uFEFF]/g, '').trim();
  if (!cleanEmail || !cleanPass) {
    return { authenticated: false, errorCode: 'INVALID_CREDENTIALS', networkError: false };
  }
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(API_CREDENTIALS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      cache: 'no-store',
      signal: controller.signal,
      body: JSON.stringify({
        action: 'verify-login',
        email: cleanEmail,
        password: cleanPass,
      }),
    });
    clearTimeout(timeoutId);
    if (!res.ok) {
      return { authenticated: false, networkError: true };
    }
    const data = await res.json();
    return {
      authenticated: Boolean(data?.authenticated),
      email: data?.email || cleanEmail,
      password: data?.password || cleanPass,
      investor: data?.investor || null,
      passwords: data?.passwords || {},
      approvedInvestors: data?.approvedInvestors || {},
      errorCode: data?.errorCode || null,
      offline: Boolean(data?.offline),
      networkError: false,
    };
  } catch (err) {
    console.warn('[CredentialsService] Erreur verifyCloudLogin:', err?.message || err);
    return { authenticated: false, networkError: true };
  }
}

export async function syncCloudInvestorProfile({ email, investorProfile, newPassword = '' }) {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !investorProfile) return { success: false };
  try {
    const res = await fetch(API_CREDENTIALS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        action: 'sync-profile',
        email: cleanEmail,
        newPassword: (newPassword || '').trim(),
        investorName: investorProfile.name || '',
        companyName: investorProfile.company || '',
        investorProfile,
      }),
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return { success: true, ...data };
    }
    return { success: false };
  } catch (err) {
    console.warn('syncCloudInvestorProfile notice:', err);
    return { success: false };
  }
}

export async function saveCloudRegistrationRequest(registrationData) {
  const payload = JSON.stringify({
    action: 'register-request',
    email: (registrationData?.email || '').trim().toLowerCase(),
    registrationData,
  });

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(API_CREDENTIALS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: payload,
      });
      if (res.ok) {
        return true;
      }
    } catch (err) {
      console.warn(`saveCloudRegistrationRequest tentative ${attempt + 1}:`, err);
    }
    if (attempt === 0) {
      await new Promise((r) => setTimeout(r, 600));
    }
  }
  return false;
}

export async function resolveCloudRegistrationRequest({
  action,
  email,
  newPassword = '',
  investorName = '',
  companyName = '',
  investorProfile = null,
}) {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail) return { success: false };
  try {
    const res = await fetch(API_CREDENTIALS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        action,
        email: cleanEmail,
        newPassword: (newPassword || '').trim(),
        investorName,
        companyName,
        investorProfile,
        removeFromPending: true,
      }),
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return { success: true, ...data };
    }
    return { success: false };
  } catch (err) {
    console.warn('resolveCloudRegistrationRequest notice:', err);
    return { success: false };
  }
}

export async function saveCloudPassword({
  email,
  newPassword,
  investorName,
  companyName,
  action = 'reset-password',
  investorProfile = null,
  skipFormspree = false,
}) {
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanPass = (newPassword || '').trim();

  // 1. Appel vers l'API Cloud (Vercel Blob + notification serveur)
  let cloudSuccess = false;
  let apiData = null;
  try {
    const res = await fetch(API_CREDENTIALS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        action,
        email: cleanEmail,
        newPassword: cleanPass,
        investorName: investorName || '',
        companyName: companyName || '',
        investorProfile,
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      }),
    });
    if (res.ok) {
      cloudSuccess = true;
      apiData = await res.json().catch(() => ({}));
    }
  } catch (err) {
    console.warn('API cloud non joignable (mode autonome ou local):', err);
  }

  // 2. Notification administrateur directe côté client (Garantie de réception doublée pour les resets utilisateur)
  if (!skipFormspree && action !== 'validate-request' && action !== 'admin-add') {
    try {
      const isReset = action === 'reset-password';
      await fetch(FORMSPREE_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          _subject: `[${isReset ? 'RÉINITIALISATION' : 'MODIFICATION'} MOT DE PASSE] ${investorName || cleanEmail} (${companyName || 'Investisseur'})`,
          type: isReset ? 'Réinitialisation autonome par l\'utilisateur' : 'Modification mot de passe',
          investisseur: investorName || 'Investisseur Partenaire',
          societe: companyName || 'Société',
          email: cleanEmail,
          nouveauMotDePasse: cleanPass,
          dateHeure: new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }),
          support: typeof navigator !== 'undefined' ? (navigator.userAgent.includes('Mobile') ? 'Smartphone / Mobile' : 'Ordinateur / Desktop') : 'Inconnu',
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        }),
      });
    } catch (err) {
      console.warn('Notification Formspree directe client échouée:', err);
    }
  }

  return {
    success: true,
    cloudPersisted: cloudSuccess,
    passwords: apiData?.passwords || {},
    pendingRequests: apiData?.pendingRequests,
    approvedInvestors: apiData?.approvedInvestors,
  };
}
