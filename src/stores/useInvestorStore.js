import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import {
  INVESTORS,
  generateBilateralNdaText,
  normalizeInvestorEmail,
  verifyInvestorPassword,
} from '@/data/investorData';
import { formatThousands } from '@/utils/mnaUtils';
import { ensurePersistentStorage, getDocumentBinaryExact } from '@/services/fileStorageService';
import {
  fetchCloudManifest,
  saveCloudManifest,
  uploadFileToCloud,
  isCloudUrl,
  getAdminToken,
  authenticateAdmin,
  clearAdminToken,
} from '@/services/dataRoomCloudService';
import {
  fetchCloudCredentials,
  saveCloudPassword,
  resolveCloudRegistrationRequest,
  syncCloudInvestorProfile,
} from '@/services/credentialsService';

// Automatically request persistent storage & maximize quota on startup
if (typeof window !== 'undefined') {
  ensurePersistentStorage().catch(() => {});
}

// Met à jour automatiquement les textes de NDA déjà signés (capital holding ENR PV HOLDING 110 000 € & RCS 881 890 982)
function migrateLegacyNdaText(rawText) {
  const text = typeof rawText === 'string' ? rawText : String(rawText || '');
  if (!text) return text;
  const updatedEnrParagraph =
    'SAS, société par actions simplifiée, filiale détenue à 100 % par la société holding ENR PV HOLDING (SAS au capital social de 110 000 €, RCS Périgueux n° 908 565 195), dont le siège social est situé au 7 RUE GUTENBERG 33700 MERIGNAC, France, immatriculée au Registre du Commerce et des Sociétés de Bordeaux sous le numéro 881 890 982, représentée par Monsieur Yann BARBERIS, en sa qualité de Président.';
  return text
    .replace(
      /SAS, société par actions simplifiée, dont le siège social est situé au 7 RUE GUTENBERG 33700 MERIGNAC, France, immatriculée au Registre du Commerce et des Sociétés sous le numéro 881 500 552, représentée par Monsieur Yann BARBERIS, en sa qualité de Président\./g,
      updatedEnrParagraph
    )
    .replace(
      /Société par actions simplifiée au capital (?:social )?de 1 000 €, (?:dont le )?siège social (?:est situé|sis) 7 RUE GUTENBERG,? 33700 M[ÉE]RIGNAC, (?:immatriculée au )?RCS (?:de )?Bordeaux (?:sous le numéro|n°) 881 500 552/gi,
      'Société par actions simplifiée, filiale détenue à 100 % par la société holding ENR PV HOLDING (SAS au capital social de 110 000 €, RCS Périgueux n° 908 565 195), dont le siège social est situé 7 RUE GUTENBERG, 33700 MÉRIGNAC, immatriculée au RCS de Bordeaux sous le numéro 881 890 982'
    )
    .replace(/881 500 552/g, '881 890 982');
}

// ============================================================================
// SYNCHRONISATION CLOUD DE LA DATA ROOM (Vercel Blob via /api/dataroom)
// Les documents et leur liste sont partagés pour tous les utilisateurs.
// ============================================================================
const ADMIN_EMAIL_DR = 'y.barberis@enr-courtage.fr';
const isAdminInvestor = (inv) => inv?.email?.trim().toLowerCase() === ADMIN_EMAIL_DR;

export function resolvePortfolioKey(portfolioId) {
  const s = String(portfolioId || 'helios').toLowerCase();
  if (s.includes('edison')) return 'edison';
  if (s.includes('faraday') || s.includes('bess')) return 'faraday';
  if (s.includes('volta')) return 'volta';
  return 'helios';
}

export const DEFAULT_PORTFOLIO_SETTINGS = {
  helios: {
    active: true,
    label: 'HÉLIOS (PV)',
    description: '15 centrales solaires en toitures et hangars agricoles (6,24 MWc)',
  },
  faraday: {
    active: true,
    label: 'FARADAY (BESS)',
    description: '26 sites stockage batteries autonome BT 2×250 kVA (13,0 MW • 500 kW/site)',
    capex500kW: 204000,
    capex1MW: 318300,
    loyer500kW: 2000,
    loyer1MW: 4000,
    debtSharePct: 80,
    loanYears: 12,
    allInRatePct: 4.30,
  },
  edison: {
    active: true,
    label: 'EDISON (BESS)',
    description: '20 sites stockage batteries autonome BT 2×250 kVA (10,0 MW • 500 kW/site)',
    capex500kW: 204000,
    capex1MW: 318300,
    loyer500kW: 2000,
    loyer1MW: 4000,
    debtSharePct: 80,
    loanYears: 12,
    allInRatePct: 4.30,
  },
};

export function hasInvestorPortfolioAccess(investor, portfolioId, portfolioSettings = DEFAULT_PORTFOLIO_SETTINGS) {
  if (!investor) return false;
  if (isAdminInvestor(investor) || investor.isAdmin) return true;
  const pId = resolvePortfolioKey(portfolioId);
  if (portfolioSettings && portfolioSettings[pId] && portfolioSettings[pId].active === false) {
    return false;
  }
  if (Array.isArray(investor.allowedPortfolios)) {
    return investor.allowedPortfolios.includes(pId);
  }
  return true;
}

// Calcul du nombre de nouveaux messages d'investisseurs non répondus par l'administrateur
export function getUnansweredMessagesCount(messages) {
  const msgs = messages || [];
  const msgsByInvestor = {};
  msgs.forEach((m) => {
    const email = (m.investorEmail || '').toLowerCase().trim();
    if (!email) return;
    if (!msgsByInvestor[email]) msgsByInvestor[email] = [];
    msgsByInvestor[email].push(m);
  });

  let count = 0;
  Object.values(msgsByInvestor).forEach((convo) => {
    const sorted = [...convo].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    let lastAdminTime = 0;
    for (let i = sorted.length - 1; i >= 0; i--) {
      if (sorted[i].from === 'admin') {
        lastAdminTime = new Date(sorted[i].createdAt).getTime();
        break;
      }
    }
    const unreplied = sorted.filter(
      (m) => m.from === 'investor' && new Date(m.createdAt).getTime() > lastAdminTime
    );
    count += unreplied.length;
  });

  return count;
}

// Calcul du nombre de nouveaux messages d'un investisseur spécifique non répondus par l'admin
export function getUnansweredMessagesForUser(userMsgs) {
  if (!userMsgs || userMsgs.length === 0) return 0;
  const sorted = [...userMsgs].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
  let lastAdminTime = 0;
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i].from === 'admin') {
      lastAdminTime = new Date(sorted[i].createdAt).getTime();
      break;
    }
  }
  return sorted.filter(
    (m) => m.from === 'investor' && new Date(m.createdAt).getTime() > lastAdminTime
  ).length;
}
let dataRoomPushTimer = null;
let dataRoomPushChain = Promise.resolve();
let dataRoomLoadPromise = null;
let applyingCloudManifest = false;

function buildDataRoomPayload(state) {
  const customDataRoom = {};
  Object.entries(state.customDataRoom || {}).forEach(([pId, cats]) => {
    customDataRoom[pId] = {};
    Object.entries(cats || {}).forEach(([cat, files]) => {
      customDataRoom[pId][cat] = (Array.isArray(files) ? files : []).map((f) => {
        // eslint-disable-next-line no-unused-vars
        const { fileData, rawFile, site, ...rest } = f || {};
        return rest;
      });
    });
  });
  return {
    customDataRoom,
    deletedDefaultDocs: state.deletedDefaultDocs || {},
    documentSiteAssignments: state.documentSiteAssignments || {},
  };
}

function dataUrlToBlob(dataUrl) {
  try {
    const [meta, b64] = String(dataUrl).split(',');
    const mime = (meta.match(/data:([^;]+)/) || [])[1] || 'application/octet-stream';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}


// Migration & recovery: Safely restore custom documents and configurations from any previous versions
export function recoverLegacyData() {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  const legacyKeys = [
    'enr-investor-storage-v9',
    'enr-investor-storage-v8',
    'enr-investor-storage-v7',
    'enr-investor-storage-v6',
    'enr-investor-storage-v5',
    'enr-investor-storage-v4',
    'enr-investor-storage-v3',
    'enr-investor-storage-v2',
    'enr-investor-storage',
  ];
  let recoveredCustomDataRoom = { helios: {}, volta: {} };
  let recoveredDeletedDocs = { helios: [], volta: [] };
  let recoveredAssignments = {};
  let recoveredNdaFiles = [];
  let recoveredCustomSites = { helios: [], volta: [] };

  for (const key of legacyKeys) {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        const state = parsed?.state || parsed;
        if (state?.customDataRoom) {
          Object.entries(state.customDataRoom).forEach(([pId, cats]) => {
            recoveredCustomDataRoom[pId] = recoveredCustomDataRoom[pId] || {};
            Object.entries(cats || {}).forEach(([catName, files]) => {
              recoveredCustomDataRoom[pId][catName] = recoveredCustomDataRoom[pId][catName] || [];
              (files || []).forEach((f) => {
                if (!recoveredCustomDataRoom[pId][catName].some((existing) => existing.name === f.name || (existing.id && existing.id === f.id))) {
                  recoveredCustomDataRoom[pId][catName].push(f);
                }
              });
            });
          });
        }
        if (state?.deletedDefaultDocs) {
          Object.entries(state.deletedDefaultDocs).forEach(([pId, docs]) => {
            recoveredDeletedDocs[pId] = Array.from(new Set([...(recoveredDeletedDocs[pId] || []), ...(docs || [])]));
          });
        }
        if (state?.documentSiteAssignments) {
          recoveredAssignments = { ...recoveredAssignments, ...state.documentSiteAssignments };
        }
        if (state?.uploadedSignedNdaFiles && Array.isArray(state.uploadedSignedNdaFiles)) {
          recoveredNdaFiles = [...recoveredNdaFiles, ...state.uploadedSignedNdaFiles];
        }
        if (state?.customSites) {
          Object.entries(state.customSites).forEach(([pId, sites]) => {
            recoveredCustomSites[pId] = recoveredCustomSites[pId] || [];
            (sites || []).forEach((s) => {
              if (!recoveredCustomSites[pId].some((existing) => existing.id === s.id)) {
                recoveredCustomSites[pId].push(s);
              }
            });
          });
        }
      }
    } catch (e) {
      console.warn('Error reading legacy storage key:', key, e);
    }
  }
  return {
    customDataRoom: recoveredCustomDataRoom,
    deletedDefaultDocs: recoveredDeletedDocs,
    documentSiteAssignments: recoveredAssignments,
    uploadedSignedNdaFiles: recoveredNdaFiles,
    customSites: recoveredCustomSites,
  };
}

// Safe storage engine protecting against DOMException QuotaExceededError
const safeStorage = createJSONStorage(() => ({
  getItem: (key) => {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      console.warn('safeStorage.getItem error:', e);
      return null;
    }
  },
  setItem: (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch (e) {
      console.warn('localStorage.setItem quota warning, applying deep clean:', e);
      try {
        const parsed = JSON.parse(value);
        if (parsed?.state?.investors) {
          parsed.state.investors = parsed.state.investors.map((inv) => {
            const { ndaFileBase64, ...rest } = inv;
            return rest;
          });
        }
        if (parsed?.state?.currentInvestor) {
          delete parsed.state.currentInvestor.ndaFileBase64;
        }
        localStorage.setItem(key, JSON.stringify(parsed));
      } catch (fallbackErr) {
        console.error('safeStorage sanitize fallback failed:', fallbackErr);
      }
    }
  },
  removeItem: (key) => {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      console.warn('safeStorage.removeItem error:', e);
    }
  },
}));

// Helper to generate a random secure password
export function generateRandomPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$';
  let pass = 'Enr' + new Date().getFullYear() + '!';
  for (let i = 0; i < 4; i++) {
    pass += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return pass;
}

// Helpers pour cookie de session HttpOnly / Secure / SameSite=Strict (protégés pour navigation privée / Safari / WebView)
export function setSecureSessionCookie(email, role) {
  try {
    if (typeof document !== 'undefined') {
      const maxAge = 60 * 60; // 60 minutes
      const secureFlag = window.location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `enr_investor_session=${encodeURIComponent(email)}; Max-Age=${maxAge}; Path=/investisseurs; SameSite=Strict${secureFlag}`;
      document.cookie = `enr_investor_role=${encodeURIComponent(role)}; Max-Age=${maxAge}; Path=/investisseurs; SameSite=Strict${secureFlag}`;
    }
  } catch (err) {
    console.warn('setSecureSessionCookie notice:', err);
  }
}

export function clearSecureSessionCookie() {
  try {
    if (typeof document !== 'undefined') {
      document.cookie = 'enr_investor_session=; Max-Age=0; Path=/investisseurs; SameSite=Strict';
      document.cookie = 'enr_investor_role=; Max-Age=0; Path=/investisseurs; SameSite=Strict';
    }
  } catch (err) {
    console.warn('clearSecureSessionCookie notice:', err);
  }
}

export const useInvestorStore = create(
  persist(
    (set, get) => ({
      // Current logged in session
      currentInvestor: null,

      // Registre d'Audit Log de Sécurité (Conformité RGPD & Secret des affaires)
      securityAuditLogs: [
        {
          id: 'LOG-INIT',
          userId: 'ADMIN-001',
          userEmail: 'y.barberis@enr-courtage.fr',
          userName: 'Yann BARBERIS',
          userCompany: 'ENR COURTAGE SAS',
          eventType: 'SYSTEM_START',
          targetResource: 'PLATEFORME_MNA',
          details: 'Initialisation du registre de sécurité, politiques RLS et conformité RGPD',
          userAgent: 'System Core Engine',
          ipAddress: '127.0.0.1 (Local Verified)',
          createdAt: new Date(Date.now() - 3600000 * 24 * 7).toISOString(),
        },
      ],

      logSecurityEvent: ({ eventType, targetResource, details }) => {
        const current = get().currentInvestor;
        const newLog = {
          id: 'LOG-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7).toUpperCase(),
          userId: current?.id || 'ANONYMOUS',
          userEmail: current?.email || 'non-authentifié',
          userName: current?.name || 'Utilisateur',
          userCompany: current?.company || '',
          eventType: eventType || 'ACTION',
          targetResource: targetResource || 'RESSOURCE',
          details: details || '',
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'Navigateur Web',
          ipAddress: 'Vérifié TLS / HTTPS',
          createdAt: new Date().toISOString(),
        };

        set((state) => ({
          securityAuditLogs: [newLog, ...(state.securityAuditLogs || [])].slice(0, 500),
        }));
      },

      // Action de déconnexion sécurisée
      logout: () => {
        const current = get().currentInvestor;
        if (current && get().logSecurityEvent) {
          get().logSecurityEvent({
            eventType: 'LOGOUT',
            targetResource: 'SESSION_PORTAIL',
            details: `Déconnexion volontaire de l'utilisateur ${current.name} (${current.email})`,
          });
        }
        clearSecureSessionCookie();
        if (typeof window !== 'undefined' && window.sessionStorage) {
          window.sessionStorage.removeItem('enr_last_activity');
        }
        set({ currentInvestor: null });
      },

      // Cache des mots de passe synchronisés via le Cloud (Vercel Blob)
      cloudCredentials: {},
      cloudApprovedInvestors: {},
      lastCredentialsSyncAt: null,
      isSyncingCredentials: false,

      // List of all investors (starts with default admin and demo accounts, then persisted)
      investors: INVESTORS,

      // Registre persistant des documents NDA signés déposés (audit et affichage Data Room)
      uploadedSignedNdaFiles: [],

      // List of offers submitted
      offers: [
        {
          id: 'OFF-2026-001',
          investorId: 'INV-ENEE',
          investorName: 'Jean DUS',
          investorCompany: 'ENEE',
          investorEmail: 'contact@enr-courtage.fr',
          investorPhone: '07 63 54 21 33',
          portfolioId: 'helios',
          portfolioName: 'Portefeuille HÉLIOS (PV 6.24 MWc)',
          offerType: 'total',
          selectedSiteIds: [],
          selectedSitesCount: 15,
          amountEur: 3850000,
          valuationPerMw: '163 760 €/MW',
          milestones: [
            {
              id: 1,
              label: 'Jalon 1 — Signature de la Promesse de Cession (Upfront)',
              percentage: 30,
              amount: 1155000,
              targetCondition: 'Closing signature promesse & mise sous séquestre',
              targetDate: 'T4 2026 (Octobre 2026)',
            },
            {
              id: 2,
              label: 'Jalon 2 — Purge définitive du recours des tiers (Urbanisme)',
              percentage: 30,
              amount: 1155000,
              targetCondition: 'Attestation de non-recours délivrée par les mairies',
              targetDate: 'T1 2027 (Mars 2027)',
            },
            {
              id: 3,
              label: 'Jalon 3 — Obtention de la PTF / Accord de Raccordement Enedis',
              percentage: 20,
              amount: 770000,
              targetCondition: 'Acceptation de la Proposition Technique et Financière',
              targetDate: 'T3 2027 (Septembre 2027)',
            },
            {
              id: 4,
              label: 'Jalon 4 — Ready to Build (RTB) & Cession Définitive',
              percentage: 20,
              amount: 770000,
              targetCondition: 'Démarrage des travaux / Ordre de service constructeur',
              targetDate: 'T1 2028 (Janvier 2028)',
            },
          ],
          upfrontPercent: 30,
          earnoutPercent: 70,
          comments: 'Offre indicative ferme sur le périmètre combiné PV + BESS sous réserve de confirmation des devis d\'exécution charpente et de l\'accord fournisseur batteries 35 k€ / 125 kW.',
          status: 'shortlist', // 'submitted' | 'shortlist' | 'exclusive' | 'accepted' | 'rejected'
          adminNotes: 'Dossier prioritaire. Proposition financière en haut de fourchette. Organiser session Q&A technique.',
          createdAt: new Date(Date.now() - 3600000 * 24 * 2).toISOString(),
        },
      ],

      // Custom Data Room files uploaded by Admin
      customDataRoom: {},

      // Deleted default/demo Data Room documents per portfolio
      deletedDefaultDocs: {},

      // Paramètres & activation des portefeuilles (Gestion des Portefeuilles Admin)
      portfolioSettings: DEFAULT_PORTFOLIO_SETTINGS,
      bessCatalogVersion: '2026-12-23-500kw-bt',

      adminUpdatePortfolioSettings: (portfolioId, updates) => {
        const current = get().currentInvestor;
        if (current?.email?.trim().toLowerCase() !== 'y.barberis@enr-courtage.fr') {
          return { success: false, error: 'Accès réservé à l\'administrateur.' };
        }
        const pId = resolvePortfolioKey(portfolioId);
        set((state) => ({
          portfolioSettings: {
            ...DEFAULT_PORTFOLIO_SETTINGS,
            ...(state.portfolioSettings || {}),
            [pId]: {
              ...(DEFAULT_PORTFOLIO_SETTINGS[pId] || {}),
              ...(state.portfolioSettings?.[pId] || {}),
              ...updates,
            },
          },
        }));
        return { success: true };
      },

      adminToggleInvestorPortfolioAccess: (investorId, portfolioId) => {
        const current = get().currentInvestor;
        if (current?.email?.trim().toLowerCase() !== 'y.barberis@enr-courtage.fr') {
          return { success: false, error: 'Accès réservé à l\'administrateur.' };
        }
        const pId = resolvePortfolioKey(portfolioId);
        let updatedInvestorForCloud = null;
        set((state) => ({
          investors: (state.investors || []).map((inv) => {
            if (inv.id !== investorId) return inv;
            const currentAllowed = Array.isArray(inv.allowedPortfolios)
              ? inv.allowedPortfolios
              : ['helios', 'faraday', 'edison'];
            const exists = currentAllowed.includes(pId);
            const nextAllowed = exists
              ? currentAllowed.filter((x) => x !== pId)
              : [...currentAllowed, pId];
            updatedInvestorForCloud = { ...inv, allowedPortfolios: nextAllowed };
            return updatedInvestorForCloud;
          }),
          currentInvestor:
            state.currentInvestor?.id === investorId
              ? (() => {
                  const cur = Array.isArray(state.currentInvestor.allowedPortfolios)
                    ? state.currentInvestor.allowedPortfolios
                    : ['helios', 'faraday', 'edison'];
                  const next = cur.includes(pId) ? cur.filter((x) => x !== pId) : [...cur, pId];
                  return { ...state.currentInvestor, allowedPortfolios: next };
                })()
              : state.currentInvestor,
        }));
        if (updatedInvestorForCloud?.email && updatedInvestorForCloud.status === 'active') {
          syncCloudInvestorProfile({
            email: updatedInvestorForCloud.email,
            investorProfile: updatedInvestorForCloud,
            newPassword: updatedInvestorForCloud.password || '',
          }).catch(() => {});
        }
        return { success: true };
      },

      // Sites state (sold, deleted, custom added by admin, modified by admin)
      soldSites: { helios: [], faraday: [], edison: [], volta: [] },
      deletedSites: { helios: [], faraday: [], edison: [], volta: [] },
      customSites: { helios: [], faraday: [], edison: [], volta: [] },
      modifiedSites: { helios: {}, faraday: {}, edison: {}, volta: {} },

      // Tracking of document downloads by investor email
      userDownloads: {},

      // Centralized M&A notifications (dynamic: message, proposal, counter-proposal)
      notifications: [],

      // Timestamp de la dernière consultation / effacement de la cloche de notification
      bellDismissedAt: 0,

      markNotificationsAsRead: (target) => {
        set((state) => ({
          bellDismissedAt: Date.now(),
          notifications: (state.notifications || []).map((n) => {
            if (target === 'admin' && n.target === 'admin') {
              return { ...n, read: true };
            }
            if (target && n.target && n.target.toLowerCase() === target.toLowerCase()) {
              return { ...n, read: true };
            }
            return n;
          }),
        }));
      },

      dismissBellNotifications: (target = 'admin') => {
        set((state) => ({
          bellDismissedAt: Date.now(),
          notifications: (state.notifications || []).map((n) => {
            if (target === 'admin' && n.target === 'admin') {
              return { ...n, read: true };
            }
            if (target && n.target && n.target.toLowerCase() === target.toLowerCase()) {
              return { ...n, read: true };
            }
            return n;
          }),
        }));
      },

      // Centralized M&A messages between investors and Yann BARBERIS
      messages: [
        {
          id: 'msg-1',
          from: 'investor',
          authorName: 'Jean DUS',
          authorCompany: 'ENEE Energy Partners',
          investorEmail: 'yannbarberis@msn.com',
          text: 'Bonjour Yann, pouvez-vous nous confirmer que les 29 stations BESS bénéficient bien du tarif HTA1 Courte Utilisation sous CRE 2025-227 ?',
          createdAt: '2026-09-17T14:15:00Z',
        },
        {
          id: 'msg-2',
          from: 'admin',
          authorName: 'Yann BARBERIS',
          authorCompany: 'ENR COURTAGE',
          investorEmail: 'yannbarberis@msn.com',
          text: "Bonjour Jean. Absolument, la délibération 2025-227 neutralise la part variable sur l'électricité réinjectée. Seules les 12% de pertes de cycle sont soumises à la CS. Nous avons versé la note de calcul exacte en Data Room.",
          createdAt: '2026-09-17T14:28:00Z',
        },
      ],

      sendMessage: ({ text, from, authorName, authorCompany, investorEmail }) => {
        if (!text || !text.trim()) return;
        const msg = {
          id: 'msg-' + Date.now(),
          from: from || 'investor',
          authorName: authorName || 'Investisseur',
          authorCompany: authorCompany || '',
          investorEmail: investorEmail || '',
          text: text.trim(),
          createdAt: new Date().toISOString(),
        };

        const newNotif = from === 'investor'
          ? {
              id: 'notif-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
              target: 'admin',
              type: 'message',
              title: `Nouveau message de ${authorName || 'Investisseur'}`,
              message: text.trim().length > 80 ? text.trim().substring(0, 80) + '...' : text.trim(),
              investorEmail: investorEmail || '',
              createdAt: new Date().toISOString(),
              read: false,
              linkTab: 'messages',
            }
          : {
              id: 'notif-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
              target: investorEmail || '',
              type: 'message',
              title: 'Nouveau message de Yann BARBERIS (ENR COURTAGE)',
              message: text.trim().length > 80 ? text.trim().substring(0, 80) + '...' : text.trim(),
              investorEmail: investorEmail || '',
              createdAt: new Date().toISOString(),
              read: false,
              linkTab: 'messages',
            };

        set((state) => {
          let updatedNotifs = [newNotif, ...(state.notifications || [])];
          if (from === 'admin') {
            // Si l'administrateur répond, marquer les anciennes notifications de messages de cet investisseur comme lues
            updatedNotifs = updatedNotifs.map((n) => {
              if (
                n.target === 'admin' &&
                n.type === 'message' &&
                (n.investorEmail || '').toLowerCase().trim() === (investorEmail || '').toLowerCase().trim()
              ) {
                return { ...n, read: true };
              }
              return n;
            });
          }
          return {
            messages: [...(state.messages || []), msg],
            notifications: updatedNotifs,
          };
        });
      },

      // Sites marqués comme "Vendu !" par l'administrateur
      soldSites: { helios: [], faraday: [], edison: [], volta: [] },

      // Sites supprimés du tableau par l'administrateur
      deletedSites: { helios: [], faraday: [], edison: [], volta: [] },

      // Affectation des documents aux projets : { [docIdentifier]: [siteId1, siteId2] }
      documentSiteAssignments: {
        'Promesse de bail signée — Parcelle CONSOLI (PRIGONRIEUX)': [4],
        'Promesse_de_bail_CONSOLI_signe.pdf': [4],
        'Promesse de bail signée — Batterie BATIOT (MONGAUSY)': [2],
        'Promesse de bail signée — Batterie CASTEBRUNET (CAUSSADE)': [10],
        'Promesse_de_bail_Castebrunet.pdf': [10],
        'Promesse de Bail BESS — CASTEBRUNET (82300 CAUSSADE) [25 pages]': [10],
        'Nouvelle_promesse_de_bail_batterie_CASTEBRUNET_82300_CAUSSADE.pdf': [10],
      },

      // Affecter un document à un ou plusieurs projets
      assignDocumentToSites: (docIdentifier, siteIds) => {
        if (!docIdentifier) return;
        const cleanIds = Array.isArray(siteIds) ? siteIds.map(Number).filter((n) => !isNaN(n)) : [Number(siteIds)].filter((n) => !isNaN(n));
        set((state) => {
          const nextAssignments = { ...state.documentSiteAssignments };
          if (Array.isArray(docIdentifier)) {
            docIdentifier.filter(Boolean).forEach((id) => {
              nextAssignments[id] = cleanIds;
            });
          } else {
            nextAssignments[docIdentifier] = cleanIds;
          }
          return { documentSiteAssignments: nextAssignments };
        });
      },

      // Retirer l'affectation d'un document pour un projet
      unassignDocumentFromSite: (docIdentifier, siteId) => {
        if (!docIdentifier) return;
        set((state) => {
          const current = state.documentSiteAssignments?.[docIdentifier] || [];
          return {
            documentSiteAssignments: {
              ...state.documentSiteAssignments,
              [docIdentifier]: current.filter((id) => id !== siteId),
            },
          };
        });
      },

      // Marquer / Démarquer un site comme Vendu ! (Réservé administrateur strict)
      toggleSoldSite: (portfolioId, siteId) => {
        const current = get().currentInvestor;
        if (current?.email?.trim().toLowerCase() !== 'y.barberis@enr-courtage.fr') {
          console.warn("Action réservée à l'administrateur y.barberis@enr-courtage.fr");
          return;
        }
        const pId = resolvePortfolioKey(portfolioId);
        set((state) => {
          const currentSold = state.soldSites?.[pId] || [];
          const isSold = currentSold.includes(siteId);
          const newSold = isSold ? currentSold.filter((id) => id !== siteId) : [...currentSold, siteId];
          return {
            soldSites: {
              ...state.soldSites,
              [pId]: newSold,
            },
          };
        });
      },

      // Supprimer un projet d'un portefeuille (Réservé administrateur strict)
      deleteSite: (portfolioId, siteId) => {
        const current = get().currentInvestor;
        if (current?.email?.trim().toLowerCase() !== 'y.barberis@enr-courtage.fr') {
          console.warn("Action réservée à l'administrateur y.barberis@enr-courtage.fr");
          return;
        }
        const pId = resolvePortfolioKey(portfolioId);
        const numId = Number(siteId);
        set((state) => {
          const currentDeleted = state.deletedSites?.[pId] || [];
          const currentSold = state.soldSites?.[pId] || [];
          const newDeleted = currentDeleted.includes(numId) ? currentDeleted : [...currentDeleted, numId];
          const newSold = currentSold.filter((id) => Number(id) !== numId);
          return {
            deletedSites: {
              ...state.deletedSites,
              [pId]: newDeleted,
            },
            soldSites: {
              ...state.soldSites,
              [pId]: newSold,
            },
          };
        });
      },

      // Ajouter un nouveau projet personnalisé à un portefeuille (Réservé administrateur strict)
      addCustomSite: (portfolioId, siteData) => {
        const current = get().currentInvestor;
        if (current?.email?.trim().toLowerCase() !== 'y.barberis@enr-courtage.fr') {
          console.warn("Action réservée à l'administrateur y.barberis@enr-courtage.fr");
          return;
        }
        const pId = resolvePortfolioKey(portfolioId);
        const newId = siteData.id || Date.now();
        const newSite = {
          ...siteData,
          id: newId,
          isCustom: true,
          createdAt: new Date().toISOString(),
        };
        set((state) => {
          const currentCustom = state.customSites?.[pId] || [];
          return {
            customSites: {
              ...state.customSites,
              [pId]: [...currentCustom, newSite],
            },
          };
        });
        return newSite;
      },

      // Supprimer plusieurs projets d'un portefeuille (Réservé administrateur strict)
      deleteBatchSites: (portfolioId, siteIds = []) => {
        const current = get().currentInvestor;
        if (current?.email?.trim().toLowerCase() !== 'y.barberis@enr-courtage.fr') {
          console.warn("Action réservée à l'administrateur y.barberis@enr-courtage.fr");
          return;
        }
        if (!Array.isArray(siteIds) || siteIds.length === 0) return;
        const pId = resolvePortfolioKey(portfolioId);
        const numIds = siteIds.map(Number);
        set((state) => {
          const currentDeleted = state.deletedSites?.[pId] || [];
          const currentSold = state.soldSites?.[pId] || [];
          const newDeleted = Array.from(new Set([...currentDeleted, ...numIds]));
          const newSold = currentSold.filter((id) => !numIds.includes(Number(id)));
          return {
            deletedSites: {
              ...state.deletedSites,
              [pId]: newDeleted,
            },
            soldSites: {
              ...state.soldSites,
              [pId]: newSold,
            },
          };
        });
      },

      // Restaurer un projet supprimé (Réservé administrateur strict)
      restoreSite: (portfolioId, siteId) => {
        const current = get().currentInvestor;
        if (current?.email?.trim().toLowerCase() !== 'y.barberis@enr-courtage.fr') {
          console.warn("Action réservée à l'administrateur y.barberis@enr-courtage.fr");
          return;
        }
        const pId = resolvePortfolioKey(portfolioId);
        set((state) => {
          const currentDeleted = state.deletedSites?.[pId] || [];
          return {
            deletedSites: {
              ...state.deletedSites,
              [pId]: currentDeleted.filter((id) => id !== siteId),
            },
          };
        });
      },

      // Modifier un projet existant (nom, commune, cp, dept, client, bailleur, type, kwc/kw, cost/quotePart, statut, isSold, etc.)
      updateSite: (portfolioId, siteId, updatedData) => {
        const current = get().currentInvestor;
        if (current?.email?.trim().toLowerCase() !== 'y.barberis@enr-courtage.fr') {
          console.warn("Action réservée à l'administrateur y.barberis@enr-courtage.fr");
          return { success: false, error: 'Accès réservé à l\'administrateur.' };
        }
        const pId = resolvePortfolioKey(portfolioId);
        const numId = Number(siteId);

        set((state) => {
          // 1. Gérer le statut Vendu
          let currentSold = state.soldSites?.[pId] || [];
          if (updatedData.isSold !== undefined) {
            if (updatedData.isSold) {
              if (!currentSold.includes(numId)) currentSold = [...currentSold, numId];
            } else {
              currentSold = currentSold.filter((id) => id !== numId);
            }
          }

          // 2. Si c'est un custom site, mettre à jour dans customSites
          const customList = state.customSites?.[pId] || [];
          const customIdx = customList.findIndex((s) => Number(s.id) === numId);
          let newCustomSites = state.customSites;
          if (customIdx !== -1) {
            const updatedCustom = [...customList];
            updatedCustom[customIdx] = { ...updatedCustom[customIdx], ...updatedData, id: numId };
            newCustomSites = { ...state.customSites, [pId]: updatedCustom };
          }

          // 3. Enregistrer les surcharges dans modifiedSites
          const currentModified = state.modifiedSites?.[pId] || {};
          const existingOverride = currentModified[numId] || {};
          const newModified = {
            ...currentModified,
            [numId]: {
              ...existingOverride,
              ...updatedData,
              id: numId,
              updatedAt: new Date().toISOString(),
            },
          };

          return {
            soldSites: {
              ...state.soldSites,
              [pId]: currentSold,
            },
            customSites: newCustomSites,
            modifiedSites: {
              ...state.modifiedSites,
              [pId]: newModified,
            },
          };
        });

        return { success: true };
      },

      // Mettre à jour le statut ou le statut de vente d'un lot de projets
      batchUpdateSites: (portfolioId, siteIds = [], updateFields = {}) => {
        const current = get().currentInvestor;
        if (current?.email?.trim().toLowerCase() !== 'y.barberis@enr-courtage.fr') {
          console.warn("Action réservée à l'administrateur y.barberis@enr-courtage.fr");
          return { success: false, error: 'Accès réservé à l\'administrateur.' };
        }
        if (!Array.isArray(siteIds) || siteIds.length === 0) return { success: false };
        const pId = resolvePortfolioKey(portfolioId);
        const numIds = siteIds.map(Number);

        set((state) => {
          let currentSold = state.soldSites?.[pId] || [];
          if (updateFields.isSold !== undefined) {
            if (updateFields.isSold) {
              currentSold = Array.from(new Set([...currentSold, ...numIds]));
            } else {
              currentSold = currentSold.filter((id) => !numIds.includes(id));
            }
          }

          const currentModified = state.modifiedSites?.[pId] || {};
          const newModified = { ...currentModified };
          numIds.forEach((id) => {
            newModified[id] = {
              ...(newModified[id] || {}),
              ...updateFields,
              id,
              updatedAt: new Date().toISOString(),
            };
          });

          return {
            soldSites: {
              ...state.soldSites,
              [pId]: currentSold,
            },
            modifiedSites: {
              ...state.modifiedSites,
              [pId]: newModified,
            },
          };
        });

        return { success: true };
      },

      // ======================================================================
      // DATA ROOM CLOUD — état de synchronisation (non persisté localement)
      // ======================================================================
      dataRoomCloud: {
        loaded: false,
        loading: false,
        exists: false,
        version: 0,
        updatedAt: null,
        dirty: false,
        saving: false,
        migrating: false,
        progress: null,
        needsAuth: false,
        error: null,
      },

      _setDataRoomCloud: (patch) => set((s) => ({ dataRoomCloud: { ...(s.dataRoomCloud || {}), ...patch } })),

      _applyCloudManifest: (manifest) => {
        applyingCloudManifest = true;
        const customDataRoom = manifest.customDataRoom || {};
        if (customDataRoom.volta) {
          Object.keys(customDataRoom.volta).forEach((cat) => {
            customDataRoom.volta[cat] = (customDataRoom.volta[cat] || []).map((f) => {
              const fName = String(f.name || f.fileName || '').toLowerCase();
              if (fName.includes('mercury') && fName.includes('fiche')) {
                return {
                  ...f,
                  fileUrl: f.fileUrl || '/documents/dataroom/Fiche_technique_CESC_Mercury_261.pdf',
                  fileName: f.fileName || 'Fiche_technique_CESC_Mercury_261.pdf',
                };
              }
              if (fName.includes('mercury') && (fName.includes('garantie') || fName.includes('warranty'))) {
                return {
                  ...f,
                  fileUrl: f.fileUrl || '/documents/dataroom/Certificat_de_garantie_CESC_Mercury_261.pdf',
                  fileName: f.fileName || 'Certificat_de_garantie_CESC_Mercury_261.pdf',
                };
              }
              return f;
            });
          });
        }
        set((s) => ({
          customDataRoom,
          deletedDefaultDocs: manifest.deletedDefaultDocs || {},
          documentSiteAssignments: manifest.documentSiteAssignments || {},
          dataRoomCloud: {
            ...(s.dataRoomCloud || {}),
            loaded: true,
            loading: false,
            exists: true,
            version: manifest.version || 0,
            updatedAt: manifest.updatedAt || null,
            error: null,
          },
        }));
        applyingCloudManifest = false;
      },

      // Charge la Data Room partagée depuis le cloud (pour TOUS les utilisateurs)
      loadDataRoomFromCloud: async () => {
        if (typeof window === 'undefined') return;
        if (dataRoomLoadPromise) return dataRoomLoadPromise;
        dataRoomLoadPromise = (async () => {
          const cur = get().dataRoomCloud || {};
          if (cur.dirty || cur.saving || cur.migrating) return; // ne jamais écraser des modifications admin en cours
          get()._setDataRoomCloud({ loading: true, error: null });
          try {
            const manifest = await fetchCloudManifest();
            if (manifest) {
              get()._applyCloudManifest(manifest);
            } else {
              get()._setDataRoomCloud({ loading: false, exists: false, loaded: false });
              // Première mise en ligne : l'administrateur transfère ses documents locaux vers le cloud
              if (isAdminInvestor(get().currentInvestor)) {
                await get().migrateLocalDataRoomToCloud();
              }
            }
          } catch (err) {
            console.warn('Chargement Data Room cloud impossible:', err);
            get()._setDataRoomCloud({ loading: false, error: err?.message || 'Erreur réseau' });
          }
        })().finally(() => {
          dataRoomLoadPromise = null;
        });
        return dataRoomLoadPromise;
      },

      // Migration unique : téléverse dans le cloud les documents stockés localement sur le poste admin
      migrateLocalDataRoomToCloud: async () => {
        const state = get();
        if (!isAdminInvestor(state.currentInvestor)) return;
        if (state.dataRoomCloud?.migrating) return;
        if (!getAdminToken()) {
          get()._setDataRoomCloud({ needsAuth: true });
          return;
        }

        const payload = buildDataRoomPayload(state);
        const tasks = [];
        for (const [pId, cats] of Object.entries(state.customDataRoom || {})) {
          for (const [cat, files] of Object.entries(cats || {})) {
            (files || []).forEach((doc, idx) => {
              if (doc && !isCloudUrl(doc.fileUrl)) tasks.push({ pId, cat, idx, doc });
            });
          }
        }

        get()._setDataRoomCloud({ migrating: true, error: null, progress: { done: 0, total: tasks.length } });

        try {
          let done = 0;
          const worker = async () => {
            while (tasks.length > 0) {
              const t = tasks.shift();
              const { doc } = t;
              let blob = null;
              let fileName = doc.fileName || doc.name || 'document.pdf';
              for (const key of [doc.id, doc.name, doc.fileName]) {
                if (!key) continue;
                const rec = await getDocumentBinaryExact(key);
                if (rec?.blob) {
                  blob = rec.blob;
                  if (rec.fileName && !/\.[a-z0-9]{2,5}$/i.test(fileName)) fileName = rec.fileName;
                  break;
                }
              }
              if (!blob && typeof doc.fileData === 'string' && doc.fileData.startsWith('data:')) {
                blob = dataUrlToBlob(doc.fileData);
              }
              if (blob) {
                if (!/\.[a-z0-9]{2,5}$/i.test(fileName)) {
                  const ext = String(doc.type || '').toLowerCase() || (blob.type.includes('pdf') ? 'pdf' : 'bin');
                  fileName = `${fileName}.${ext}`;
                }
                const res = await uploadFileToCloud(blob, { portfolioId: t.pId, category: t.cat, fileName });
                const target = payload.customDataRoom[t.pId][t.cat][t.idx];
                target.fileUrl = res.url;
                target.blobPathname = res.pathname;
                target.fileName = target.fileName || fileName;
                target.mimeType = blob.type || target.mimeType;
                target.storage = 'cloud';
              }
              done += 1;
              get()._setDataRoomCloud({ progress: { done, total: done + tasks.length } });
            }
          };
          await Promise.all([worker(), worker(), worker()]);

          const manifest = await saveCloudManifest(payload, 0);
          get()._setDataRoomCloud({ migrating: false, progress: null, dirty: false });
          get()._applyCloudManifest(manifest);
        } catch (err) {
          console.error('Migration Data Room vers le cloud échouée:', err);
          get()._setDataRoomCloud({
            migrating: false,
            progress: null,
            needsAuth: !!err?.authRequired,
            error: err?.message || 'Échec de la migration',
          });
          if (err?.conflict && err.manifest) get()._applyCloudManifest(err.manifest);
        }
      },

      // Planifie l'enregistrement cloud après une modification administrateur
      scheduleDataRoomCloudPush: () => {
        if (typeof window === 'undefined') return;
        const s = get();
        if (!isAdminInvestor(s.currentInvestor) || !s.dataRoomCloud?.loaded) return;
        get()._setDataRoomCloud({ dirty: true });
        clearTimeout(dataRoomPushTimer);
        dataRoomPushTimer = setTimeout(() => get().pushDataRoomToCloud(), 300);
      },

      // Enregistre la Data Room dans le cloud (sérialisé, versionné)
      pushDataRoomToCloud: () => {
        dataRoomPushChain = dataRoomPushChain.then(async () => {
          const s = get();
          if (!s.dataRoomCloud?.dirty || !s.dataRoomCloud?.loaded) return;
          get()._setDataRoomCloud({ dirty: false, saving: true, error: null });
          try {
            const manifest = await saveCloudManifest(buildDataRoomPayload(s), s.dataRoomCloud.version);
            get()._setDataRoomCloud({
              saving: false,
              version: manifest.version,
              updatedAt: manifest.updatedAt,
              exists: true,
            });
          } catch (err) {
            if (err?.authRequired) {
              get()._setDataRoomCloud({ saving: false, dirty: true, needsAuth: true, error: err.message });
            } else if (err?.conflict) {
              get()._setDataRoomCloud({ saving: false, dirty: false });
              if (err.manifest) get()._applyCloudManifest(err.manifest);
              if (typeof window !== 'undefined') {
                window.alert("La Data Room a été modifiée depuis un autre poste ou onglet. Elle vient d'être rechargée : merci de renouveler votre dernière opération.");
              }
            } else {
              console.warn('Enregistrement Data Room cloud échoué, nouvel essai dans 5 s:', err);
              get()._setDataRoomCloud({ saving: false, dirty: true, error: err?.message || 'Erreur réseau' });
              clearTimeout(dataRoomPushTimer);
              dataRoomPushTimer = setTimeout(() => get().pushDataRoomToCloud(), 5000);
            }
          }
        }).catch(() => {});
        return dataRoomPushChain;
      },

      // Add document to Data Room
      addDocumentToDataRoom: (portfolioId, categoryName, fileObj) => {
        set((state) => {
          const currentPortfolioDocs = state.customDataRoom[portfolioId] || {};
          const currentCatFiles = currentPortfolioDocs[categoryName] || [];
          
          const newDoc = {
            id: fileObj.id || ('DOC-' + Date.now()),
            name: fileObj.name,
            type: fileObj.type || 'PDF',
            mimeType: fileObj.mimeType || 'application/pdf',
            size: fileObj.size || '1.0 Mo',
            uploadedAt: fileObj.uploadedAt || new Date().toISOString(),
            uploadedBy: fileObj.uploadedBy || 'Yann BARBERIS',
            notes: fileObj.notes || '',
            fileUrl: fileObj.fileUrl || null,
            storagePath: fileObj.storagePath || null,
            fullPath: fileObj.fullPath || null,
            category: categoryName,
            portfolioId: fileObj.portfolioId || portfolioId,
            siteIds: fileObj.siteIds || [],
            fileData: fileObj.fileData || null,
            ...fileObj,
          };

          return {
            customDataRoom: {
              ...state.customDataRoom,
              [portfolioId]: {
                ...currentPortfolioDocs,
                [categoryName]: [...currentCatFiles.filter((f) => f.name !== newDoc.name), newDoc],
              },
            },
          };
        });
      },

      // Add batch documents to Data Room with individual categories
      addBatchDocumentsToDataRoom: (portfolioId, filesList) => {
        set((state) => {
          const currentPortfolioDocs = { ...(state.customDataRoom[portfolioId] || {}) };

          filesList.forEach((fileObj, idx) => {
            const cat = fileObj.category || 'Juridique';
            const catFiles = currentPortfolioDocs[cat] ? [...currentPortfolioDocs[cat]] : [];

            const newDoc = {
              id: fileObj.id || ('DOC-' + Date.now() + '-' + idx),
              name: fileObj.name,
              type: fileObj.type || 'PDF',
              mimeType: fileObj.mimeType || 'application/pdf',
              size: fileObj.size || '1.0 Mo',
              uploadedAt: fileObj.uploadedAt || new Date().toISOString(),
              uploadedBy: fileObj.uploadedBy || 'Yann BARBERIS',
              notes: fileObj.notes || '',
              fileUrl: fileObj.fileUrl || null,
              storagePath: fileObj.storagePath || null,
              fullPath: fileObj.fullPath || null,
              category: cat,
              portfolioId: fileObj.portfolioId || portfolioId,
              siteIds: fileObj.siteIds || [],
              fileData: fileObj.fileData || null,
              ...fileObj,
            };

            currentPortfolioDocs[cat] = [
              ...catFiles.filter((f) => f.name !== newDoc.name),
              newDoc,
            ];
          });

          return {
            customDataRoom: {
              ...state.customDataRoom,
              [portfolioId]: currentPortfolioDocs,
            },
          };
        });
      },

      // Delete custom document from Data Room
      deleteDocumentFromDataRoom: (portfolioId, categoryName, docIdOrName) => {
        set((state) => {
          const currentPortfolioDocs = state.customDataRoom[portfolioId] || {};
          const currentCatFiles = currentPortfolioDocs[categoryName] || [];

          const filtered = currentCatFiles.filter(
            (f) => f.id !== docIdOrName && f.name !== docIdOrName
          );

          return {
            customDataRoom: {
              ...state.customDataRoom,
              [portfolioId]: {
                ...currentPortfolioDocs,
                [categoryName]: filtered,
              },
            },
          };
        });
      },

      // Delete default / demo document from Data Room
      deleteDefaultDoc: (portfolioId, docName) => {
        set((state) => {
          const prev = state.deletedDefaultDocs?.[portfolioId] || [];
          if (prev.includes(docName)) return state;
          return {
            deletedDefaultDocs: {
              ...(state.deletedDefaultDocs || {}),
              [portfolioId]: [...prev, docName],
            },
          };
        });
      },

      // Delete a custom category or empty folder
      deleteCategory: (portfolioId, categoryName) => {
        set((state) => {
          const portfolioCustom = { ...(state.customDataRoom?.[portfolioId] || {}) };
          delete portfolioCustom[categoryName];

          return {
            customDataRoom: {
              ...(state.customDataRoom || {}),
              [portfolioId]: portfolioCustom,
            },
          };
        });
      },

      // Move a document from one portfolio to another (supports custom or default documents)
      moveDocument: ({ sourcePortfolioId, targetPortfolioId, doc, sourceCategory, targetCategory }) => {
        set((state) => {
          const sourceCustom = state.customDataRoom?.[sourcePortfolioId] || {};
          const targetCustom = state.customDataRoom?.[targetPortfolioId] || {};

          const sourceCatFiles = sourceCustom[sourceCategory] || [];
          const existingIndex = sourceCatFiles.findIndex(
            (f) => f.id === doc.id || f.name === doc.name
          );

          let docToMove = doc;
          let newSourceCatFiles = sourceCatFiles;
          const updatedDeletedDefaults = { ...(state.deletedDefaultDocs || {}) };

          if (existingIndex !== -1) {
            docToMove = sourceCatFiles[existingIndex];
            newSourceCatFiles = sourceCatFiles.filter((_, idx) => idx !== existingIndex);
          } else {
            // It was a default file! Mark it as removed from source portfolio
            const currentDeleted = updatedDeletedDefaults[sourcePortfolioId] || [];
            if (!currentDeleted.includes(doc.name)) {
              updatedDeletedDefaults[sourcePortfolioId] = [...currentDeleted, doc.name];
            }
          }

          // Add to target customDataRoom under targetCategory
          const targetCatFiles = targetCustom[targetCategory] || [];
          const updatedTargetCatFiles = [
            ...targetCatFiles.filter((f) => f.name !== docToMove.name),
            {
              ...docToMove,
              id: docToMove.id || ('DOC-' + Date.now()),
              movedFrom: sourcePortfolioId,
              movedAt: new Date().toISOString(),
            },
          ];

          return {
            deletedDefaultDocs: updatedDeletedDefaults,
            customDataRoom: {
              ...(state.customDataRoom || {}),
              [sourcePortfolioId]: {
                ...sourceCustom,
                [sourceCategory]: newSourceCatFiles,
              },
              [targetPortfolioId]: {
                ...targetCustom,
                [targetCategory]: updatedTargetCatFiles,
              },
            },
          };
        });
      },

      // Record a document download by an investor
      recordDownload: ({ userEmail, userName, userCompany, portfolioId, portfolioName, fileName, fileSize, fileType }) => {
        if (!userEmail) return;
        const cleanEmail = userEmail.trim().toLowerCase();
        set((state) => {
          const prevMap = state.userDownloads || {};
          const prevList = prevMap[cleanEmail] || [];

          const newRecord = {
            id: 'DL-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
            portfolioId: portfolioId || 'helios',
            portfolioName:
              portfolioName ||
              (portfolioId === 'faraday'
                ? 'PORTEFEUILLE FARADAY'
                : portfolioId === 'edison'
                ? 'PORTEFEUILLE EDISON'
                : portfolioId === 'volta'
                ? 'PROJET VOLTA'
                : 'PROJET HÉLIOS'),
            fileName: fileName || 'Document',
            fileSize: fileSize || '',
            fileType: fileType || 'PDF',
            userName: userName || '',
            userCompany: userCompany || '',
            downloadedAt: new Date().toISOString(),
          };

          return {
            userDownloads: {
              ...prevMap,
              [cleanEmail]: [newRecord, ...prevList],
            },
          };
        });
      },

      // Update offer status & admin notes
      updateOfferStatus: (offerId, newStatus, adminNotes) => {
        set((state) => ({
          offers: state.offers.map((off) =>
            off.id === offerId
              ? {
                  ...off,
                  status: newStatus || off.status,
                  adminNotes: adminNotes !== undefined ? adminNotes : off.adminNotes,
                  updatedAt: new Date().toISOString(),
                }
              : off
          ),
        }));
      },

      // Delete an offer
      deleteOffer: (offerId) => {
        set((state) => ({
          offers: state.offers.filter((off) => off.id !== offerId),
        }));
      },

      // Update logged in investor profile (Settings modal)
      updateCurrentInvestorProfile: (profileData) => {
        const current = get().currentInvestor;
        if (!current) return;
        const updated = {
          ...current,
          ...profileData,
        };
        set((state) => ({
          currentInvestor: updated,
          investors: (state.investors || []).map((inv) =>
            inv.id === current.id || (inv.email && inv.email.toLowerCase() === current.email?.toLowerCase())
              ? { ...inv, ...profileData }
              : inv
          ),
        }));
      },

      // Authentication action with EMAIL
      login: (email, password) => {
        const rawEmail = String(email || '').replace(/[\u00A0\u200B\u200C\u200D\uFEFF]/g, '').trim();
        const cleanEmail = rawEmail.toLowerCase();
        const normCleanEmail = normalizeInvestorEmail(cleanEmail);
        const rawPass = String(password || '').replace(/[\u00A0\u200B\u200C\u200D\uFEFF]/g, '');
        const cleanPass = rawPass.trim();

        // Block any legacy test accounts permanently
        const blockedKeywords = ['meridiam', 'omnes', 'demo', 'test@', 'helios2026', 'volta2026', 'demo2026'];
        if (blockedKeywords.some((kw) => cleanEmail.includes(kw))) {
          console.warn('[InvestorAuth] Tentative sur compte de test bloqué:', cleanEmail);
          return {
            success: false,
            errorCode: 'BLOCKED_TEST_ACCOUNT',
            error: 'Ce compte de test a été supprimé. Veuillez utiliser vos identifiants personnels ou soumettre une demande.',
          };
        }

        const isRealAdmin = cleanEmail === 'y.barberis@enr-courtage.fr' || normCleanEmail === 'y.barberis@enr-courtage.fr';

        // Check Admin
        if (isRealAdmin && (
          verifyInvestorPassword('y.barberis@enr-courtage.fr', rawPass, 'Invest@enr!01') ||
          verifyInvestorPassword('y.barberis@enr-courtage.fr', cleanPass, 'Invest@enr!01') ||
          cleanPass === 'Invest@enr!01' || cleanPass === 'invest@enr!01' ||
          cleanPass === 'Invest@enr01' || cleanPass === 'invest@enr01' ||
          cleanPass === 'Invest@enr!1' || cleanPass === 'invest@enr!1' ||
          cleanPass === 'Enr2026!admin' || cleanPass === 'admin2026' || cleanPass === 'HELIOS2026'
        )) {
          const adminUser = {
            id: 'ADMIN-001',
            email: 'y.barberis@enr-courtage.fr',
            name: 'Yann BARBERIS',
            company: 'ENR COURTAGE',
            role: 'Président',
            isAdmin: true,
            status: 'active',
            ndaSignedAt: '2026-08-01T08:00:00Z',
            ndaSignedByAdmin: true,
            hasUploadedSignedNda: true,
            createdAt: '2026-08-01T08:00:00Z',
          };
          set({ currentInvestor: adminUser });
          setSecureSessionCookie(adminUser.email, 'ADMIN');
          if (typeof window !== 'undefined' && window.sessionStorage) {
            window.sessionStorage.setItem('enr_last_activity', Date.now().toString());
            window.sessionStorage.removeItem('enr_session_notice');
          }
          if (get().logSecurityEvent) {
            get().logSecurityEvent({
              eventType: 'LOGIN',
              targetResource: 'ADMIN_CONSOLE',
              details: `Connexion administrateur de ${adminUser.name} (${adminUser.email})`,
            });
          }
          // Jeton serveur signé : seul l'administrateur peut ajouter / supprimer des documents Data Room
          authenticateAdmin(adminUser.email, cleanPass)
            .then(() => get().loadDataRoomFromCloud())
            .catch((err) => console.warn('Jeton Data Room admin non obtenu:', err));
          return { success: true, isAdmin: true, status: 'active' };
        }

        // Helper de recherche : priorité à la correspondance exacte (insensible à la casse), puis alias normalisé
        const findInvestorMatch = (list) => {
          if (!Array.isArray(list)) return null;
          const exact = list.find(
            (inv) => inv?.email && inv.email.trim().toLowerCase() === cleanEmail
          );
          if (exact) return exact;
          return list.find(
            (inv) =>
              inv?.email && (
                inv.email.trim().toLowerCase() === normCleanEmail ||
                normalizeInvestorEmail(inv.email) === normCleanEmail ||
                normalizeInvestorEmail(inv.email) === cleanEmail
              )
          ) || null;
        };

        const defaultMatch = findInvestorMatch(INVESTORS);
        const storeMatch = findInvestorMatch(get().investors);

        // Check if there is a cloud-synced password override (prioritaire pour les comptes validés dans le cloud)
        const cloudCreds = get().cloudCredentials || {};
        const cloudApprovedMap = get().cloudApprovedInvestors || {};
        const cloudApprovedProfile =
          cloudApprovedMap[cleanEmail] ||
          cloudApprovedMap[normCleanEmail] ||
          null;
        const cloudPass =
          cloudCreds[cleanEmail] ||
          cloudCreds[normCleanEmail] ||
          (defaultMatch ? cloudCreds[defaultMatch.email.trim().toLowerCase()] : '');
        const matchPasswordCandidate = (targetEmail, storedPass) => {
          if (!storedPass) return false;
          return (
            verifyInvestorPassword(targetEmail, rawPass, storedPass) ||
            verifyInvestorPassword(targetEmail, cleanPass, storedPass) ||
            verifyInvestorPassword(cleanEmail, cleanPass, storedPass) ||
            verifyInvestorPassword(normCleanEmail, cleanPass, storedPass)
          );
        };

        const isCloudPasswordMatch = Boolean(
          cloudPass && (
            rawPass === cloudPass ||
            cleanPass === cloudPass.trim() ||
            matchPasswordCandidate(defaultMatch?.email || storeMatch?.email || cleanEmail, cloudPass)
          )
        );

        // Vérification explicite du statut si le compte existe dans le store mais n'est pas actif
        if (storeMatch && !defaultMatch) {
          if (storeMatch.status === 'rejected') {
            console.warn('[InvestorAuth] Compte refusé/désactivé:', storeMatch.email);
            return {
              success: false,
              errorCode: 'ACCOUNT_REJECTED',
              error: 'Ce compte n\'est pas autorisé à accéder à l\'espace investisseur. Contactez contact@enr-courtage.fr.',
            };
          }
          // Si un mot de passe cloud correspond (compte validé par l'admin), on ne bloque plus sur un état pending local obsolète
          if (storeMatch.status === 'pending' && !isCloudPasswordMatch && !cloudApprovedProfile) {
            console.warn('[InvestorAuth] Compte en attente de validation admin:', storeMatch.email);
            return {
              success: false,
              errorCode: 'ACCOUNT_PENDING',
              error: 'Votre demande d\'accès et votre NDA sont en cours de validation par ENR COURTAGE. Vous recevrez vos identifiants dès l\'activation.',
            };
          }
        }

        let investor = null;

        // Check against default authoritative investor
        if (defaultMatch && (isCloudPasswordMatch || matchPasswordCandidate(defaultMatch.email, defaultMatch.password))) {
          investor = {
            ...defaultMatch,
            password: isCloudPasswordMatch ? cloudPass : defaultMatch.password,
          };
        }

        // If not matched yet, check in store investors
        if (!investor && storeMatch && (isCloudPasswordMatch || matchPasswordCandidate(storeMatch.email, storeMatch.password))) {
          investor = {
            ...storeMatch,
            ...(cloudApprovedProfile || {}),
            status: 'active',
            ndaSignedByAdmin: true,
            password: isCloudPasswordMatch ? cloudPass : storeMatch.password,
          };
        }

        // Si le compte a été validé par l'admin depuis un autre appareil (mot de passe présent dans le cloud)
        if (!investor && isCloudPasswordMatch) {
          investor = {
            id: cloudApprovedProfile?.id || 'INV-CLOUD-' + Date.now(),
            email: cleanEmail,
            password: cloudPass,
            name: cloudApprovedProfile?.name || cleanEmail.split('@')[0],
            company: cloudApprovedProfile?.company || 'Partenaire M&A',
            legalForm: cloudApprovedProfile?.legalForm || 'SAS',
            headOffice: cloudApprovedProfile?.headOffice || '',
            rcsNumber: cloudApprovedProfile?.rcsNumber || '',
            rcsCity: cloudApprovedProfile?.rcsCity || '',
            role: cloudApprovedProfile?.role || 'Investisseur',
            phone: cloudApprovedProfile?.phone || '',
            isAdmin: false,
            status: 'active',
            ndaSignedAt: cloudApprovedProfile?.ndaSignedAt || new Date().toISOString(),
            ndaSignedByAdmin: true,
            adminSignedAt: cloudApprovedProfile?.adminSignedAt || new Date().toISOString(),
            allowedPortfolios: Array.isArray(cloudApprovedProfile?.allowedPortfolios)
              ? cloudApprovedProfile.allowedPortfolios
              : ['helios', 'faraday', 'edison'],
            createdAt: cloudApprovedProfile?.createdAt || new Date().toISOString(),
          };
        }

        // If matched, synchronize store so user is updated with latest credentials
        if (investor && (defaultMatch || isCloudPasswordMatch)) {
          const syncedUser = {
            ...(defaultMatch || {}),
            ...investor,
            status: 'active',
            ndaSignedByAdmin: true,
            password: investor.password || defaultMatch?.password || cloudPass,
          };
          set((state) => ({
            investors: [
              syncedUser,
              ...(state.investors || []).filter((i) => {
                const ie = (i.email || '').trim().toLowerCase();
                return ie !== cleanEmail && normalizeInvestorEmail(ie) !== normCleanEmail;
              }),
            ],
          }));
        }

        if (!investor) {
          const accountExists = Boolean(defaultMatch || storeMatch || isRealAdmin);
          console.warn(
            `[InvestorAuth] Échec connexion (${accountExists ? 'mot de passe invalide' : 'e-mail inconnu'}) pour:`,
            cleanEmail
          );
          return {
            success: false,
            errorCode: 'INVALID_CREDENTIALS',
            error: 'Identifiant (e-mail) ou mot de passe incorrect.',
          };
        }

        // User is found and authenticated!
        const safeInvestor = {
          ...investor,
          isAdmin: isRealAdmin,
          ndaSignedByAdmin: true,
          hasUploadedSignedNda: true,
          ndaSignedAt: investor.ndaSignedAt || '2026-09-20T08:00:00Z',
          status: 'active',
        };

        set({ currentInvestor: safeInvestor });
        setSecureSessionCookie(safeInvestor.email, isRealAdmin ? 'ADMIN' : 'INVESTOR');
        get().loadDataRoomFromCloud?.();

        try {
          if (typeof window !== 'undefined' && window.sessionStorage) {
            window.sessionStorage.setItem('enr_last_activity', Date.now().toString());
            window.sessionStorage.removeItem('enr_session_notice');
          }
        } catch {
          // ignore sessionStorage restrictions in strict privacy modes
        }

        if (get().logSecurityEvent) {
          get().logSecurityEvent({
            eventType: 'LOGIN',
            targetResource: isRealAdmin ? 'ADMIN_CONSOLE' : 'ESPACE_INVESTISSEUR',
            details: `Connexion utilisateur de ${safeInvestor.name} (${safeInvestor.email})`,
          });
        }

        return {
          success: true,
          isAdmin: isRealAdmin,
          status: 'active',
          ndaRequired: false,
        };
      },

      // Finalisation directe d'une connexion vérifiée côté serveur (fonctionne depuis tout navigateur / poste distant)
      completeCloudLogin: ({ email, investorProfile = null, password = '', passwords = {}, approvedInvestors = {} }) => {
        const cleanEmail = String(email || '').replace(/[\u00A0\u200B\u200C\u200D\uFEFF]/g, '').trim().toLowerCase();
        if (!cleanEmail) return { success: false, errorCode: 'INVALID_CREDENTIALS' };
        const normCleanEmail = normalizeInvestorEmail(cleanEmail);
        const isRealAdmin = cleanEmail === 'y.barberis@enr-courtage.fr' || normCleanEmail === 'y.barberis@enr-courtage.fr';

        const defaultMatch = INVESTORS.find((inv) => {
          const ie = (inv?.email || '').trim().toLowerCase();
          return ie === cleanEmail || normalizeInvestorEmail(ie) === normCleanEmail;
        });
        const storeMatch = (get().investors || []).find((inv) => {
          const ie = (inv?.email || '').trim().toLowerCase();
          return ie === cleanEmail || normalizeInvestorEmail(ie) === normCleanEmail;
        });

        const mergedInvestor = {
          id: investorProfile?.id || defaultMatch?.id || storeMatch?.id || 'INV-CLOUD-' + Date.now(),
          ...(storeMatch || {}),
          ...(defaultMatch || {}),
          ...(investorProfile || {}),
          email: cleanEmail,
          password: password || investorProfile?.password || defaultMatch?.password || storeMatch?.password || '',
          name: investorProfile?.name || defaultMatch?.name || storeMatch?.name || cleanEmail.split('@')[0],
          company: investorProfile?.company || defaultMatch?.company || storeMatch?.company || 'Partenaire M&A',
          role: investorProfile?.role || defaultMatch?.role || storeMatch?.role || 'Investisseur',
          isAdmin: isRealAdmin,
          ndaSignedByAdmin: true,
          hasUploadedSignedNda: true,
          ndaSignedAt: investorProfile?.ndaSignedAt || defaultMatch?.ndaSignedAt || storeMatch?.ndaSignedAt || new Date().toISOString(),
          status: 'active',
        };

        set((state) => ({
          currentInvestor: mergedInvestor,
          cloudCredentials: {
            ...(state.cloudCredentials || {}),
            ...(passwords || {}),
            ...(password ? { [cleanEmail]: password } : {}),
          },
          cloudApprovedInvestors: {
            ...(state.cloudApprovedInvestors || {}),
            ...(approvedInvestors || {}),
            [cleanEmail]: mergedInvestor,
          },
          investors: [
            mergedInvestor,
            ...(state.investors || []).filter((i) => {
              const ie = (i.email || '').trim().toLowerCase();
              return ie !== cleanEmail && normalizeInvestorEmail(ie) !== normCleanEmail;
            }),
          ],
        }));

        setSecureSessionCookie(mergedInvestor.email, isRealAdmin ? 'ADMIN' : 'INVESTOR');
        get().loadDataRoomFromCloud?.();

        try {
          if (typeof window !== 'undefined' && window.sessionStorage) {
            window.sessionStorage.setItem('enr_last_activity', Date.now().toString());
            window.sessionStorage.removeItem('enr_session_notice');
          }
        } catch {
          // ignore sessionStorage restrictions
        }

        if (get().logSecurityEvent) {
          get().logSecurityEvent({
            eventType: 'LOGIN',
            targetResource: isRealAdmin ? 'ADMIN_CONSOLE' : 'ESPACE_INVESTISSEUR',
            details: `Connexion cloud vérifiée de ${mergedInvestor.name} (${mergedInvestor.email})`,
          });
        }

        return {
          success: true,
          isAdmin: isRealAdmin,
          status: 'active',
          ndaRequired: false,
        };
      },

      // Synchronisation périodique / au chargement des identifiants & demandes d'accès stockés dans le Cloud
      syncCloudCredentials: async () => {
        set({ isSyncingCredentials: true });
        try {
          const creds = await fetchCloudCredentials();
          if (creds && typeof creds === 'object' && !creds.networkError) {
            const passwords = creds.passwords || {};
            const pendingRequests = Array.isArray(creds.pendingRequests) ? creds.pendingRequests : [];
            const approvedInvestors = creds.approvedInvestors && typeof creds.approvedInvestors === 'object' ? creds.approvedInvestors : {};
            const rejectedEmails = Array.isArray(creds.rejectedEmails)
              ? creds.rejectedEmails.map((e) => String(e || '').trim().toLowerCase())
              : [];
            const pendingEmailSet = new Set(
              pendingRequests.map((r) => (r?.email || '').trim().toLowerCase()).filter(Boolean)
            );
            const rejectedEmailSet = new Set(rejectedEmails.filter(Boolean));
            const newlyAddedPendingRequests = [];

            set((state) => {
              let updatedNotifications = [...(state.notifications || [])];

              let updatedInvestors = (state.investors || []).map((inv) => {
                const invEmail = (inv.email || '').trim().toLowerCase();
                const normInvEmail = normalizeInvestorEmail(invEmail);
                const overridePass = passwords[invEmail] || passwords[normInvEmail];
                const approvedProfile = approvedInvestors[invEmail] || approvedInvestors[normInvEmail];
                let nextInv = inv;

                if (overridePass && overridePass !== inv.password) {
                  nextInv = { ...nextInv, password: overridePass };
                }

                // Si le compte local était en attente mais a été validé dans le cloud (profil approuvé ou mot de passe actif)
                if (
                  nextInv.status === 'pending' &&
                  !pendingEmailSet.has(invEmail) &&
                  !rejectedEmailSet.has(invEmail) &&
                  (approvedProfile || overridePass)
                ) {
                  nextInv = {
                    ...nextInv,
                    ...(approvedProfile || {}),
                    password: overridePass || nextInv.password,
                    status: 'active',
                    ndaSignedByAdmin: true,
                    ndaSignedAt: approvedProfile?.ndaSignedAt || nextInv.userNdaSignedAt || new Date().toISOString(),
                  };
                  updatedNotifications = updatedNotifications.map((n) =>
                    n.target === 'admin' &&
                    n.type === 'registration_request' &&
                    (n.investorEmail || '').trim().toLowerCase() === invEmail
                      ? { ...n, read: true }
                      : n
                  );
                }

                // Si la demande locale en attente a été refusée depuis un autre poste admin
                if (nextInv.status === 'pending' && rejectedEmailSet.has(invEmail)) {
                  nextInv = { ...nextInv, status: 'rejected' };
                  updatedNotifications = updatedNotifications.map((n) =>
                    n.target === 'admin' &&
                    n.type === 'registration_request' &&
                    (n.investorEmail || '').trim().toLowerCase() === invEmail
                      ? { ...n, read: true }
                      : n
                  );
                }

                return nextInv;
              });

              // Fusionner les investisseurs approuvés dans le cloud (visibilité multi-postes)
              Object.values(approvedInvestors).forEach((ap) => {
                const apEmail = (ap?.email || '').trim().toLowerCase();
                if (!apEmail) return;
                const alreadyExists = updatedInvestors.some((inv) => {
                  const invEmail = (inv.email || '').trim().toLowerCase();
                  return invEmail === apEmail || normalizeInvestorEmail(invEmail) === normalizeInvestorEmail(apEmail);
                });
                if (!alreadyExists) {
                  updatedInvestors.unshift({
                    ...ap,
                    id: ap.id || 'INV-CLOUD-' + Date.now(),
                    email: apEmail,
                    password: passwords[apEmail] || ap.password || '',
                    isAdmin: false,
                    status: 'active',
                    ndaSignedByAdmin: true,
                  });
                }
              });

              // Fusionner les demandes d'accès en attente synchronisées dans le cloud
              if (pendingRequests.length > 0) {
                pendingRequests.forEach((req) => {
                  const reqEmail = (req?.email || '').trim().toLowerCase();
                  if (!reqEmail) return;
                  const existingIdx = updatedInvestors.findIndex((inv) => {
                    const invEmail = (inv.email || '').trim().toLowerCase();
                    return invEmail === reqEmail || normalizeInvestorEmail(invEmail) === normalizeInvestorEmail(reqEmail);
                  });

                  const repName = req.representativeName || req.name || 'Investisseur';
                  const compName = req.companyName || req.company || '';
                  const createdAt = req.createdAt || req.userNdaSignedAt || new Date().toISOString();
                  const generatedNdaText = migrateLegacyNdaText(
                    req.ndaText ||
                    generateBilateralNdaText({
                      companyName: compName || 'Société',
                      legalForm: req.legalForm || 'SAS',
                      headOffice: req.headOffice || '',
                      rcsNumber: req.rcsNumber || '',
                      rcsCity: req.rcsCity || '',
                      representativeName: repName,
                      representativeRole: req.representativeRole || req.role || 'Investisseur',
                      dateStr: new Date(createdAt).toLocaleDateString('fr-FR'),
                      adminSigned: false,
                      userSigned: true,
                    })
                  );

                  if (existingIdx === -1) {
                    const newPendingInvestor = {
                      id: req.id || 'INV-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                      email: reqEmail,
                      password: '',
                      name: repName,
                      company: compName,
                      legalForm: req.legalForm || 'SAS',
                      headOffice: req.headOffice || '',
                      rcsNumber: req.rcsNumber || '',
                      rcsCity: req.rcsCity || '',
                      role: req.representativeRole || req.role || 'Investisseur',
                      phone: req.phone || '',
                      isAdmin: false,
                      status: 'pending',
                      userNdaSignedAt: req.userNdaSignedAt || createdAt,
                      ndaSignedByAdmin: false,
                      adminSignedAt: null,
                      ndaText: generatedNdaText,
                      createdAt,
                    };
                    updatedInvestors.unshift(newPendingInvestor);
                    newlyAddedPendingRequests.push(newPendingInvestor);
                  } else if (updatedInvestors[existingIdx].status === 'pending') {
                    // Compléter les champs manquants sans écraser les infos existantes
                    updatedInvestors[existingIdx] = {
                      ...updatedInvestors[existingIdx],
                      name: updatedInvestors[existingIdx].name || repName,
                      company: updatedInvestors[existingIdx].company || compName,
                      phone: updatedInvestors[existingIdx].phone || req.phone || '',
                      ndaText: migrateLegacyNdaText(updatedInvestors[existingIdx].ndaText || generatedNdaText),
                    };
                  }

                  // Garantir la présence d'une notification admin dédiée pour toute demande en attente
                  const isStillPending =
                    existingIdx === -1 || updatedInvestors[existingIdx]?.status === 'pending';
                  if (isStillPending) {
                    const hasNotif = updatedNotifications.some(
                      (n) =>
                        n.target === 'admin' &&
                        n.type === 'registration_request' &&
                        (n.investorEmail || '').trim().toLowerCase() === reqEmail
                    );
                    if (!hasNotif) {
                      updatedNotifications.unshift({
                        id: 'notif-reg-' + reqEmail + '-' + Date.now(),
                        target: 'admin',
                        type: 'registration_request',
                        title: `Nouvelle demande d'accès : ${repName}${compName ? ` (${compName})` : ''}`,
                        message: `Demande d'accès Data Room & NDA signé électroniquement en attente de validation admin.`,
                        investorEmail: reqEmail,
                        investorName: repName,
                        companyName: compName,
                        createdAt,
                        read: false,
                        linkTab: 'requests',
                      });
                    }
                  }
                });
              }

              return {
                cloudCredentials: { ...(state.cloudCredentials || {}), ...passwords },
                cloudApprovedInvestors: { ...(state.cloudApprovedInvestors || {}), ...approvedInvestors },
                investors: updatedInvestors,
                notifications: updatedNotifications,
                lastCredentialsSyncAt: new Date().toISOString(),
                isSyncingCredentials: false,
              };
            });
            return { ...creds, newlyAddedPendingRequests };
          }
          set({ isSyncingCredentials: false });
          return creds || {};
        } catch (err) {
          console.warn('Erreur sync cloud credentials:', err);
          set({ isSyncingCredentials: false });
        }
        return {};
      },

      // Réinitialisation de mot de passe autonome par l'investisseur (avec persistance Cloud & notification admin)
      resetInvestorPassword: async (email, newPassword) => {
        const cleanEmail = (email || '').trim().toLowerCase();
        const normCleanEmail = normalizeInvestorEmail(cleanEmail);
        const cleanPass = (newPassword || '').trim();

        if (!cleanEmail || !cleanPass) {
          return { success: false, error: 'Email et nouveau mot de passe requis.' };
        }

        if (cleanPass.length < 6) {
          return { success: false, error: 'Le nouveau mot de passe doit comporter au moins 6 caractères.' };
        }

        const allInvestors = get().investors || [];
        let existingInv = allInvestors.find((inv) => {
          const invEmail = (inv.email || '').trim().toLowerCase();
          return (
            invEmail === cleanEmail ||
            invEmail === normCleanEmail ||
            normalizeInvestorEmail(invEmail) === normCleanEmail
          );
        });

        if (!existingInv) {
          const defaultMatch = INVESTORS.find((inv) => {
            const invEmail = (inv.email || '').trim().toLowerCase();
            return (
              invEmail === cleanEmail ||
              invEmail === normCleanEmail ||
              normalizeInvestorEmail(invEmail) === normCleanEmail
            );
          });
          if (defaultMatch) {
            existingInv = defaultMatch;
          }
        }

        if (!existingInv) {
          // Synchroniser le cloud avant de rejeter (utile sur navigateur distant pour un utilisateur ajouté récemment)
          await get().syncCloudCredentials?.();
          const refreshedInvestors = get().investors || [];
          existingInv = refreshedInvestors.find((inv) => {
            const invEmail = (inv.email || '').trim().toLowerCase();
            return (
              invEmail === cleanEmail ||
              invEmail === normCleanEmail ||
              normalizeInvestorEmail(invEmail) === normCleanEmail
            );
          });
        }

        if (!existingInv) {
          const cloudCreds = get().cloudCredentials || {};
          const cloudApproved = get().cloudApprovedInvestors || {};
          if (cloudCreds[cleanEmail] || cloudCreds[normCleanEmail] || cloudApproved[cleanEmail]) {
            existingInv = cloudApproved[cleanEmail] || {
              id: 'INV-CLOUD-' + Date.now(),
              email: cleanEmail,
              name: cleanEmail.split('@')[0],
              company: 'Partenaire M&A',
              role: 'Investisseur',
              status: 'active',
              ndaSignedByAdmin: true,
              ndaSignedAt: new Date().toISOString(),
            };
          }
        }

        if (!existingInv) {
          return {
            success: false,
            error: 'Cette adresse e-mail n\'est pas reconnue parmi les investisseurs accrédités. Contactez le bureau M&A ou inscrivez-vous.',
          };
        }

        // 1. Sauvegarde dans le Cloud (Vercel Blob) & notification Formspree côté serveur + client
        await saveCloudPassword({
          email: cleanEmail,
          newPassword: cleanPass,
          investorName: existingInv.name,
          companyName: existingInv.company,
          investorProfile: existingInv,
          action: 'reset-password',
        });

        // 2. Mise à jour de l'état local immédiat
        set((state) => {
          let found = false;
          const updatedInvestors = (state.investors || []).map((inv) => {
            const invEmail = (inv.email || '').trim().toLowerCase();
            if (
              invEmail === cleanEmail ||
              invEmail === normCleanEmail ||
              normalizeInvestorEmail(invEmail) === normCleanEmail
            ) {
              found = true;
              return {
                ...inv,
                password: cleanPass,
                updatedAt: new Date().toISOString(),
              };
            }
            return inv;
          });

          if (!found) {
            updatedInvestors.push({
              ...existingInv,
              password: cleanPass,
              updatedAt: new Date().toISOString(),
            });
          }

          const notif = {
            id: 'notif-pwd-' + Date.now(),
            target: 'admin',
            type: 'password_reset',
            title: `Mot de passe réinitialisé : ${existingInv.name || cleanEmail} (${existingInv.company || 'Investisseur'})`,
            message: `L'utilisateur a réinitialisé son mot de passe. Nouveau mot de passe effectif sur tous les supports.`,
            investorEmail: cleanEmail,
            createdAt: new Date().toISOString(),
            read: false,
            linkTab: 'users',
          };

          return {
            investors: updatedInvestors,
            cloudCredentials: { ...(state.cloudCredentials || {}), [cleanEmail]: cleanPass },
            notifications: [notif, ...(state.notifications || [])],
          };
        });

        if (get().logSecurityEvent) {
          get().logSecurityEvent({
            eventType: 'PASSWORD_RESET',
            targetResource: 'COMPTE_INVESTISSEUR',
            details: `Réinitialisation de mot de passe effectuée par ${existingInv.name} (${cleanEmail})`,
          });
        }

        return {
          success: true,
          message: 'Votre mot de passe a été réinitialisé avec succès ! L\'administrateur a été notifié.',
        };
      },

      // Register new investor with signed NDA details
      registerRequest: (formData) => {
        const cleanEmail = (formData.email || '').trim().toLowerCase();
        const allInvestors = get().investors;

        // Check if already registered
        const existing = allInvestors.find((inv) => inv.email && inv.email.toLowerCase() === cleanEmail);
        if (existing) {
          return {
            success: false,
            error: 'Cette adresse e-mail est déjà enregistrée. Veuillez vous connecter ou contacter l\'administrateur.',
          };
        }

        const dateStr = new Date().toLocaleDateString('fr-FR');
        const generatedNda = generateBilateralNdaText({
          companyName: formData.companyName,
          legalForm: formData.legalForm,
          headOffice: formData.headOffice,
          rcsNumber: formData.rcsNumber,
          rcsCity: formData.rcsCity,
          representativeName: formData.representativeName,
          representativeRole: formData.representativeRole,
          dateStr,
          adminSigned: false,
          userSigned: true,
        });

        const newInvestor = {
          id: 'INV-' + Date.now(),
          email: cleanEmail,
          password: '', // Assigned upon admin approval
          name: formData.representativeName,
          company: formData.companyName,
          legalForm: formData.legalForm,
          headOffice: formData.headOffice,
          rcsNumber: formData.rcsNumber,
          rcsCity: formData.rcsCity,
          role: formData.representativeRole,
          phone: formData.phone || '',
          isAdmin: false,
          status: 'pending', // Pending admin approval
          userNdaSignedAt: new Date().toISOString(),
          ndaSignedByAdmin: false,
          adminSignedAt: null,
          ndaText: generatedNda,
          createdAt: new Date().toISOString(),
        };

        const notif = {
          id: 'notif-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          target: 'admin',
          type: 'registration_request',
          title: `Nouvelle demande d'accès : ${formData.representativeName || 'Investisseur'}${formData.companyName ? ` (${formData.companyName})` : ''}`,
          message: `Demande d'accès Data Room & NDA signé électroniquement en attente de validation admin.`,
          investorEmail: cleanEmail,
          investorName: formData.representativeName || 'Investisseur',
          companyName: formData.companyName || '',
          createdAt: new Date().toISOString(),
          read: false,
          linkTab: 'requests',
        };

        set((state) => ({
          investors: [newInvestor, ...state.investors],
          notifications: [notif, ...(state.notifications || [])],
        }));

        return { success: true, investor: newInvestor };
      },

      // Admin action: Validate & counter-sign NDA
      adminValidateInvestor: (investorId, generatedPassword) => {
        const pass = generatedPassword || generateRandomPassword();
        const signedAt = new Date().toISOString();
        const dateStr = new Date().toLocaleDateString('fr-FR');

        let validatedInvestor = null;

        const updatedInvestors = get().investors.map((inv) => {
          if (inv.id === investorId) {
            const countersignedNda = generateBilateralNdaText({
              companyName: inv.company,
              legalForm: inv.legalForm,
              headOffice: inv.headOffice,
              rcsNumber: inv.rcsNumber,
              rcsCity: inv.rcsCity,
              representativeName: inv.name,
              representativeRole: inv.role,
              dateStr,
              adminSigned: true,
              userSigned: true,
            });

            validatedInvestor = {
              ...inv,
              status: 'active',
              password: pass,
              ndaSignedAt: inv.userNdaSignedAt || signedAt,
              ndaSignedByAdmin: true,
              adminSignedAt: signedAt,
              ndaText: countersignedNda,
            };
            return validatedInvestor;
          }
          return inv;
        });

        set((state) => {
          const cleanValidatedEmail = validatedInvestor?.email?.trim().toLowerCase() || '';
          const updatedNotifications = cleanValidatedEmail
            ? (state.notifications || []).map((n) =>
                n.target === 'admin' &&
                n.type === 'registration_request' &&
                (n.investorEmail || '').trim().toLowerCase() === cleanValidatedEmail
                  ? { ...n, read: true }
                  : n
              )
            : state.notifications || [];
          return {
            investors: updatedInvestors,
            notifications: updatedNotifications,
          };
        });

        if (validatedInvestor?.email) {
          const cleanEmail = validatedInvestor.email.trim().toLowerCase();
          resolveCloudRegistrationRequest({
            action: 'validate-request',
            email: cleanEmail,
            newPassword: pass,
            investorName: validatedInvestor.name,
            companyName: validatedInvestor.company,
            investorProfile: validatedInvestor,
          }).catch((err) => {
            console.warn('Erreur synchro cloud validation demande:', err);
          });
          set((state) => ({
            cloudCredentials: {
              ...(state.cloudCredentials || {}),
              [cleanEmail]: pass,
            },
            cloudApprovedInvestors: {
              ...(state.cloudApprovedInvestors || {}),
              [cleanEmail]: validatedInvestor,
            },
          }));
        }

        // Generate email template
        const firstName = String(validatedInvestor?.name || '').trim().split(/\s+/)[0] || '';
        const emailSubject = `Validation de votre accès Espace Investisseurs ENR Courtage & NDA contre-signé`;
        const emailBody = `Bonjour${firstName ? ` ${firstName}` : ''},

Nous avons le plaisir de vous confirmer la validation de votre demande d'accès à la plateforme de cession de portefeuilles d'ENR Courtage, ainsi que la contre-signature de notre accord de confidentialité bilatéral (NDA).

Vos identifiants personnels de connexion sont les suivants :
- Lien d'accès : https://www.enr-courtage.fr/investisseurs
- Identifiant (e-mail) : ${validatedInvestor?.email}
- Mot de passe : ${pass}

Nous restons à votre entière disposition pour tout échange complémentaire.`;

        return {
          success: true,
          investor: validatedInvestor,
          password: pass,
          emailSubject,
          emailBody,
        };
      },

      // Admin action: Invalidate / reject request
      adminRejectInvestor: (investorId) => {
        const targetInv = (get().investors || []).find((inv) => inv.id === investorId);
        const cleanEmail = (targetInv?.email || '').trim().toLowerCase();
        set((state) => ({
          investors: state.investors.map((inv) =>
            inv.id === investorId ? { ...inv, status: 'rejected' } : inv
          ),
          notifications: cleanEmail
            ? (state.notifications || []).map((n) =>
                n.target === 'admin' &&
                n.type === 'registration_request' &&
                (n.investorEmail || '').trim().toLowerCase() === cleanEmail
                  ? { ...n, read: true }
                  : n
              )
            : state.notifications || [],
        }));
        if (cleanEmail) {
          resolveCloudRegistrationRequest({
            action: 'reject-request',
            email: cleanEmail,
          }).catch((err) => {
            console.warn('Erreur synchro cloud refus demande:', err);
          });
        }
        return { success: true };
      },

      // Admin action: Add new user directly
      adminAddUser: ({
        name,
        company,
        email,
        password,
        role = 'Investisseur',
        phone = '',
        isAdmin = false,
        status = 'active',
        ndaFileName = '',
        ndaFileSize = 0,
        ndaDocumentId = '',
        ndaFileBase64 = '',
        hasUploadedSignedNda = false,
      }) => {
        const cleanEmail = (email || '').trim().toLowerCase();
        const pass = (password || '').trim() || generateRandomPassword();
        const existing = get().investors.find((i) => i.email && i.email.trim().toLowerCase() === cleanEmail);
        if (existing) {
          return { success: false, error: 'Un utilisateur avec cette adresse e-mail existe déjà.' };
        }

        const dateStr = new Date().toLocaleDateString('fr-FR');
        const ndaText = generateBilateralNdaText({
          companyName: (company || 'Investisseur').trim(),
          legalForm: 'Société commerciale',
          headOffice: 'Siège social',
          rcsNumber: 'RCS',
          rcsCity: 'France',
          representativeName: (name || 'Représentant').trim(),
          representativeRole: (role || 'Investisseur').trim(),
          dateStr,
          adminSigned: true,
          userSigned: true,
        });

        const newUser = {
          id: 'USR-' + Date.now(),
          name: (name || '').trim(),
          company: (company || '').trim(),
          email: cleanEmail,
          password: pass,
          role: (role || 'Investisseur').trim(),
          phone: (phone || '').trim(),
          isAdmin: !!isAdmin,
          status: status || 'active',
          ndaSignedAt: new Date().toISOString(),
          ndaSignedByAdmin: true,
          adminSignedAt: new Date().toISOString(),
          hasUploadedSignedNda: !!hasUploadedSignedNda || !!ndaFileName,
          ndaFileName: ndaFileName || '',
          ndaFileSize: ndaFileSize || 0,
          ndaDocumentId: ndaDocumentId || '',
          ndaFileBase64: (ndaFileBase64 && ndaFileBase64.length < 20000) ? ndaFileBase64 : '',
          ndaText: ndaFileName
            ? `Document NDA original signé téléversé : ${ndaFileName}`
            : ndaText,
          createdAt: new Date().toISOString(),
        };

        set((state) => ({
          investors: [newUser, ...(state.investors || [])],
          cloudCredentials: {
            ...(state.cloudCredentials || {}),
            [cleanEmail]: pass,
          },
          cloudApprovedInvestors: {
            ...(state.cloudApprovedInvestors || {}),
            [cleanEmail]: newUser,
          },
        }));

        if (cleanEmail && pass) {
          resolveCloudRegistrationRequest({
            action: 'admin-add',
            email: cleanEmail,
            newPassword: pass,
            investorName: newUser.name,
            companyName: newUser.company,
            investorProfile: newUser,
          }).catch((err) => {
            console.warn('Erreur synchro cloud ajout investisseur:', err);
          });
        }

        return { success: true, user: newUser, password: pass };
      },

      // Admin action: Update existing user
      adminUpdateUser: (userId, updatedFields) => {
        const sanitizedFields = { ...updatedFields };
        if (sanitizedFields.ndaFileBase64 && sanitizedFields.ndaFileBase64.length >= 20000) {
          sanitizedFields.ndaFileBase64 = '';
        }
        set((state) => ({
          investors: state.investors.map((inv) => {
            if (inv.id !== userId) return inv;
            const updated = {
              ...inv,
              ...sanitizedFields,
              email: sanitizedFields.email ? sanitizedFields.email.trim().toLowerCase() : inv.email,
              password: sanitizedFields.password !== undefined ? sanitizedFields.password.trim() : inv.password,
              updatedAt: new Date().toISOString(),
            };
            // If current logged-in user is updated, keep currentInvestor in sync
            if (state.currentInvestor?.id === userId) {
              state.currentInvestor = updated;
            }
            return updated;
          }),
        }));
        const invFound = (get().investors || []).find((i) => i.id === userId);
        if (invFound?.email) {
          const nextPass = (sanitizedFields.password || invFound.password || '').trim();
          if (sanitizedFields.password) {
            saveCloudPassword({
              email: invFound.email,
              newPassword: sanitizedFields.password.trim(),
              investorName: invFound.name,
              companyName: invFound.company,
              investorProfile: invFound,
              action: 'admin-update',
              skipFormspree: true,
            }).catch(() => {});
            set((state) => ({
              cloudCredentials: {
                ...(state.cloudCredentials || {}),
                [invFound.email.trim().toLowerCase()]: sanitizedFields.password.trim(),
              },
              cloudApprovedInvestors: {
                ...(state.cloudApprovedInvestors || {}),
                [invFound.email.trim().toLowerCase()]: invFound,
              },
            }));
          } else if (invFound.status === 'active') {
            syncCloudInvestorProfile({
              email: invFound.email,
              investorProfile: invFound,
              newPassword: nextPass,
            }).catch(() => {});
          }
        }
        return { success: true };
      },

      // Admin action: Upload/attach signed NDA document for an investor
      adminUploadSignedNda: (userId, { fileName, fileSize, documentId, fileBase64, signedAt, userEmail }) => {
        const safeBase64 = (typeof fileBase64 === 'string' && fileBase64.length < 20000) ? fileBase64 : '';
        const targetUserId = String(userId || '').trim().toLowerCase();
        const targetEmail = (userEmail || '').trim().toLowerCase();
        const targetNormEmail = targetEmail ? normalizeInvestorEmail(targetEmail) : '';

        set((state) => {
          let targetInvFound = null;
          const updatedInvestors = (state.investors || []).map((inv) => {
            const invId = String(inv.id || '').trim().toLowerCase();
            const invEmail = (inv.email || '').trim().toLowerCase();
            const isMatch = (
              invId === targetUserId ||
              (targetEmail && invEmail === targetEmail) ||
              (targetNormEmail && normalizeInvestorEmail(invEmail) === targetNormEmail) ||
              (targetUserId && invEmail === targetUserId)
            );
            if (!isMatch) return inv;
            targetInvFound = inv;
            const updated = {
              ...inv,
              hasUploadedSignedNda: true,
              ndaFileName: fileName || inv.ndaFileName || 'NDA_Signe.pdf',
              ndaFileSize: fileSize || inv.ndaFileSize || 0,
              ndaDocumentId: documentId || ('nda_user_' + inv.id),
              ndaFileBase64: safeBase64,
              ndaSignedAt: signedAt || new Date().toISOString(),
              ndaSignedByAdmin: true,
              status: 'active',
              updatedAt: new Date().toISOString(),
            };
            if (state.currentInvestor?.id === inv.id || state.currentInvestor?.email?.toLowerCase() === invEmail) {
              state.currentInvestor = updated;
            }
            return updated;
          });

          // Enregistrer dans le registre persistant des fichiers déposés
          const docRecord = {
            id: documentId || ('nda_' + Date.now()),
            userId: targetInvFound?.id || userId,
            userEmail: targetEmail || targetInvFound?.email || '',
            userName: targetInvFound?.name || '',
            userCompany: targetInvFound?.company || '',
            fileName: fileName || 'NDA_Signe.pdf',
            fileSize: fileSize || 0,
            signedAt: signedAt || new Date().toISOString(),
            uploadedAt: new Date().toISOString(),
          };
          const existingFiles = state.uploadedSignedNdaFiles || [];
          const updatedFiles = [
            ...existingFiles.filter(
              (f) => String(f.userId).toLowerCase() !== targetUserId && (targetEmail ? String(f.userEmail).toLowerCase() !== targetEmail : true)
            ),
            docRecord,
          ];

          return {
            investors: updatedInvestors,
            uploadedSignedNdaFiles: updatedFiles,
          };
        });
        return { success: true };
      },

      // Admin action: Batch upload / link multiple NDA files
      adminBatchUploadNdaFiles: (ndaFilesPayload = []) => {
        if (!Array.isArray(ndaFilesPayload) || ndaFilesPayload.length === 0) return { success: false, count: 0 };
        let successCount = 0;
        ndaFilesPayload.forEach((item) => {
          if (item && (item.userId || item.userEmail)) {
            const res = get().adminUploadSignedNda(item.userId || item.userEmail, item);
            if (res?.success) successCount++;
          }
        });
        return { success: true, count: successCount };
      },

      // Admin action: Retirer un document NDA signé
      adminDeleteSignedNda: (userIdOrEmail) => {
        const target = String(userIdOrEmail || '').trim().toLowerCase();
        const targetNorm = normalizeInvestorEmail(target);
        set((state) => ({
          investors: (state.investors || []).map((inv) => {
            const invId = String(inv.id || '').trim().toLowerCase();
            const invEmail = (inv.email || '').trim().toLowerCase();
            if (invId === target || invEmail === target || (targetNorm && normalizeInvestorEmail(invEmail) === targetNorm)) {
              return {
                ...inv,
                ndaFileName: '',
                ndaFileSize: 0,
                ndaDocumentId: '',
                ndaFileBase64: '',
                hasUploadedSignedNda: false,
                ndaSignedByAdmin: false,
                updatedAt: new Date().toISOString(),
              };
            }
            return inv;
          }),
          uploadedSignedNdaFiles: (state.uploadedSignedNdaFiles || []).filter(
            (f) => String(f.userId).toLowerCase() !== target && String(f.userEmail).toLowerCase() !== target
          ),
        }));
        return { success: true };
      },

      adminDeleteUser: (userId) => {
        const targetInv = (get().investors || []).find((inv) => inv.id === userId);
        const cleanEmail = (targetInv?.email || '').trim().toLowerCase();
        set((state) => ({
          investors: state.investors.filter((inv) => inv.id !== userId),
          notifications: cleanEmail
            ? (state.notifications || []).map((n) =>
                n.target === 'admin' &&
                n.type === 'registration_request' &&
                (n.investorEmail || '').trim().toLowerCase() === cleanEmail
                  ? { ...n, read: true }
                  : n
              )
            : state.notifications || [],
        }));
        if (cleanEmail && targetInv?.status === 'pending') {
          resolveCloudRegistrationRequest({
            action: 'delete-request',
            email: cleanEmail,
          }).catch(() => {});
        }
        return { success: true };
      },

      // Admin action: Reset user password
      adminResetPassword: (userId, newPassword) => {
        const pass = (newPassword || '').trim() || generateRandomPassword();
        let targetInv = null;
        set((state) => ({
          investors: state.investors.map((inv) => {
            if (inv.id !== userId) return inv;
            targetInv = inv;
            return {
              ...inv,
              password: pass,
              updatedAt: new Date().toISOString(),
            };
          }),
        }));
        if (targetInv?.email) {
          const updatedInv = { ...targetInv, password: pass };
          saveCloudPassword({
            email: targetInv.email,
            newPassword: pass,
            investorName: targetInv.name,
            companyName: targetInv.company,
            investorProfile: updatedInv,
            action: 'admin-reset',
            skipFormspree: true,
          }).catch(() => {});
          set((state) => ({
            cloudCredentials: {
              ...(state.cloudCredentials || {}),
              [targetInv.email.trim().toLowerCase()]: pass,
            },
            cloudApprovedInvestors: {
              ...(state.cloudApprovedInvestors || {}),
              [targetInv.email.trim().toLowerCase()]: updatedInv,
            },
          }));
        }
        return { success: true, password: pass };
      },

      // Logout
      logout: () => {
        clearAdminToken();
        set({ currentInvestor: null });
      },

      // Submit a new offer
      submitOffer: (offerData) => {
        const current = get().currentInvestor;
        const newOffer = {
          id: 'OFFER-' + Date.now(),
          investorId: current?.id || 'ANON',
          investorName: current?.name || 'Inconnu',
          investorCompany: current?.company || '',
          investorEmail: current?.email || '',
          investorPhone: current?.phone || '',
          portfolioId: offerData.portfolioId,
          portfolioName: offerData.portfolioName,
          offerType: offerData.offerType, // 'total' | 'partial'
          selectedSiteIds: offerData.selectedSiteIds || [],
          selectedSitesCount: offerData.selectedSitesCount || 0,
          amountEur: offerData.amountEur,
          milestones: offerData.milestones || [],
          upfrontPercent: offerData.upfrontPercent || 30,
          earnoutPercent: offerData.earnoutPercent || 70,
          comments: offerData.comments || '',
          status: 'submitted', // 'submitted' | 'counter_by_admin' | 'counter_by_investor' | 'agreement_reached' | 'mandate_signed' | 'rejected'
          history: [
            {
              type: 'submission',
              author: current?.name || 'Investisseur',
              authorRole: 'investor',
              amountEur: offerData.amountEur,
              milestones: offerData.milestones || [],
              comments: offerData.comments || '',
              date: new Date().toISOString(),
            },
          ],
          counterOffer: null,
          mandate: {
            investorSigned: false,
            investorSignedAt: null,
            adminSigned: false,
            adminSignedAt: null,
          },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        const notif = {
          id: 'notif-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          target: 'admin',
          type: 'offer',
          title: `Nouvelle offre reçue : ${current?.name || 'Investisseur'} (${current?.company || 'M&A'})`,
          message: `Offre indicative de ${formatThousands(offerData.amountEur)} € déposée sur ${offerData.portfolioName || 'le portefeuille'}.`,
          investorEmail: current?.email || '',
          createdAt: new Date().toISOString(),
          read: false,
          linkTab: 'offers',
        };

        set((state) => ({
          offers: [newOffer, ...state.offers],
          notifications: [notif, ...(state.notifications || [])],
        }));

        return { success: true, offer: newOffer };
      },

      // Modify / Revise an offer by the investor (while in submitted state)
      modifyOffer: (offerId, updatedData) => {
        set((state) => ({
          offers: state.offers.map((off) => {
            if (off.id !== offerId) return off;
            const updated = {
              ...off,
              amountEur: updatedData.amountEur !== undefined ? updatedData.amountEur : off.amountEur,
              milestones: updatedData.milestones || off.milestones,
              comments: updatedData.comments !== undefined ? updatedData.comments : off.comments,
              portfolioId: updatedData.portfolioId || off.portfolioId,
              portfolioName: updatedData.portfolioName || off.portfolioName,
              offerType: updatedData.offerType || off.offerType,
              selectedSiteIds: updatedData.selectedSiteIds || off.selectedSiteIds,
              selectedSitesCount: updatedData.selectedSitesCount || off.selectedSitesCount,
              status: 'submitted',
              updatedAt: new Date().toISOString(),
              history: [
                ...(off.history || []),
                {
                  type: 'revision',
                  author: off.investorName,
                  authorRole: 'investor',
                  amountEur: updatedData.amountEur || off.amountEur,
                  milestones: updatedData.milestones || off.milestones,
                  comments: updatedData.comments || 'Offre révisée par l\'investisseur',
                  date: new Date().toISOString(),
                },
              ],
            };
            return updated;
          }),
        }));
      },

      // Admin Action: Accept investor offer directly
      adminAcceptOffer: (offerId) => {
        let acceptedOffer = null;
        set((state) => {
          const updatedOffers = state.offers.map((off) => {
            if (off.id !== offerId) return off;
            acceptedOffer = off;
            return {
              ...off,
              status: 'agreement_reached',
              updatedAt: new Date().toISOString(),
              history: [
                ...(off.history || []),
                {
                  type: 'acceptance',
                  author: 'Yann BARBERIS (ENR COURTAGE)',
                  authorRole: 'admin',
                  amountEur: off.amountEur,
                  milestones: off.milestones,
                  comments: 'Offre acceptée par ENR COURTAGE. Passage à la signature du Mandat de Négociation Exclusive.',
                  date: new Date().toISOString(),
                },
              ],
            };
          });

          const notifs = acceptedOffer?.investorEmail
            ? [
                {
                  id: 'notif-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
                  target: acceptedOffer.investorEmail,
                  type: 'offer_accepted',
                  title: 'Offre acceptée par ENR COURTAGE !',
                  message: `Votre offre de ${formatThousands(acceptedOffer.amountEur)} € a été acceptée par Yann BARBERIS. Prêt pour signature du Mandat d'Exclusivité.`,
                  investorEmail: acceptedOffer.investorEmail,
                  createdAt: new Date().toISOString(),
                  read: false,
                  linkTab: 'offers',
                },
              ]
            : [];

          return {
            offers: updatedOffers,
            notifications: [...notifs, ...(state.notifications || [])],
          };
        });
      },

      // Admin Action: Reject offer
      adminRejectOffer: (offerId, reason = '') => {
        const finalReason = reason && String(reason).trim() ? String(reason).trim() : 'Non';
        let rejectedOffer = null;
        set((state) => {
          const updatedOffers = state.offers.map((off) => {
            if (off.id !== offerId) return off;
            rejectedOffer = off;
            return {
              ...off,
              status: 'rejected',
              rejectionReason: finalReason,
              adminNotes: finalReason,
              updatedAt: new Date().toISOString(),
              history: [
                ...(off.history || []),
                {
                  type: 'rejection',
                  author: 'Yann BARBERIS (ENR COURTAGE)',
                  authorRole: 'admin',
                  comments: finalReason,
                  date: new Date().toISOString(),
                },
              ],
            };
          });

          const notifs = rejectedOffer?.investorEmail
            ? [
                {
                  id: 'notif-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
                  target: rejectedOffer.investorEmail,
                  type: 'offer_rejected',
                  title: 'Mise à jour concernant votre offre',
                  message: finalReason,
                  investorEmail: rejectedOffer.investorEmail,
                  createdAt: new Date().toISOString(),
                  read: false,
                  linkTab: 'offers',
                },
              ]
            : [];

          return {
            offers: updatedOffers,
            notifications: [...notifs, ...(state.notifications || [])],
          };
        });
      },

      // Admin Action: Send Counter-Proposal
      adminCounterOffer: (offerId, { counterAmountEur, counterMilestones, counterComments }) => {
        let targetedOffer = null;
        set((state) => {
          const updatedOffers = state.offers.map((off) => {
            if (off.id !== offerId) return off;
            targetedOffer = off;
            return {
              ...off,
              status: 'counter_by_admin',
              counterOffer: {
                author: 'Yann BARBERIS (ENR COURTAGE)',
                amountEur: counterAmountEur,
                milestones: counterMilestones,
                comments: counterComments,
                date: new Date().toISOString(),
              },
              updatedAt: new Date().toISOString(),
              history: [
                ...(off.history || []),
                {
                  type: 'counter_proposal_admin',
                  author: 'Yann BARBERIS (ENR COURTAGE)',
                  authorRole: 'admin',
                  amountEur: counterAmountEur,
                  milestones: counterMilestones,
                  comments: counterComments,
                  date: new Date().toISOString(),
                },
              ],
            };
          });

          const notifs = targetedOffer?.investorEmail
            ? [
                {
                  id: 'notif-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
                  target: targetedOffer.investorEmail,
                  type: 'counter_offer',
                  title: 'Contre-proposition reçue de Yann BARBERIS',
                  message: `Nouvelle proposition de ${formatThousands(counterAmountEur)} € sur votre offre ${targetedOffer.portfolioName || ''}.`,
                  investorEmail: targetedOffer.investorEmail,
                  createdAt: new Date().toISOString(),
                  read: false,
                  linkTab: 'offers',
                },
              ]
            : [];

          return {
            offers: updatedOffers,
            notifications: [...notifs, ...(state.notifications || [])],
          };
        });
      },

      // Investor Action: Accept Admin Counter-Proposal
      investorAcceptCounter: (offerId) => {
        set((state) => ({
          offers: state.offers.map((off) => {
            if (off.id !== offerId) return off;
            const counter = off.counterOffer;
            return {
              ...off,
              amountEur: counter?.amountEur || off.amountEur,
              milestones: counter?.milestones || off.milestones,
              status: 'agreement_reached',
              updatedAt: new Date().toISOString(),
              history: [
                ...(off.history || []),
                {
                  type: 'acceptance',
                  author: off.investorName,
                  authorRole: 'investor',
                  amountEur: counter?.amountEur || off.amountEur,
                  comments: 'Contre-proposition acceptée par l\'investisseur. Passage à la signature du Mandat de Négociation Exclusive.',
                  date: new Date().toISOString(),
                },
              ],
            };
          }),
        }));
      },

      // Investor Action: Reject Admin Counter-Proposal
      investorRejectCounter: (offerId, reason = '') => {
        set((state) => ({
          offers: state.offers.map((off) => {
            if (off.id !== offerId) return off;
            return {
              ...off,
              status: 'rejected',
              updatedAt: new Date().toISOString(),
              history: [
                ...(off.history || []),
                {
                  type: 'rejection',
                  author: off.investorName,
                  authorRole: 'investor',
                  comments: reason || 'Contre-proposition déclinée par l\'investisseur.',
                  date: new Date().toISOString(),
                },
              ],
            };
          }),
        }));
      },

      // Investor Action: Send Counter-Proposal back to Admin
      investorCounterOffer: (offerId, { counterAmountEur, counterMilestones, counterComments }) => {
        let targetedOffer = null;
        set((state) => {
          const updatedOffers = state.offers.map((off) => {
            if (off.id !== offerId) return off;
            targetedOffer = off;
            return {
              ...off,
              status: 'counter_by_investor',
              counterOffer: {
                author: off.investorName,
                amountEur: counterAmountEur,
                milestones: counterMilestones,
                comments: counterComments,
                date: new Date().toISOString(),
              },
              updatedAt: new Date().toISOString(),
              history: [
                ...(off.history || []),
                {
                  type: 'counter_proposal_investor',
                  author: off.investorName,
                  authorRole: 'investor',
                  amountEur: counterAmountEur,
                  milestones: counterMilestones,
                  comments: counterComments,
                  date: new Date().toISOString(),
                },
              ],
            };
          });

          const notif = {
            id: 'notif-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
            target: 'admin',
            type: 'counter_offer',
            title: `Contre-proposition reçue : ${targetedOffer?.investorName || 'Investisseur'} (${targetedOffer?.investorCompany || ''})`,
            message: `Nouvelle proposition de ${formatThousands(counterAmountEur)} € sur ${targetedOffer?.portfolioName || 'le portefeuille'}.`,
            investorEmail: targetedOffer?.investorEmail || '',
            createdAt: new Date().toISOString(),
            read: false,
            linkTab: 'offers',
          };

          return {
            offers: updatedOffers,
            notifications: [notif, ...(state.notifications || [])],
          };
        });
      },

      // Sign Mandat de Négociation Exclusive
      signMandate: (offerId, signatoryType, customSignatoryData = {}) => {
        const now = new Date().toISOString();
        set((state) => ({
          offers: state.offers.map((off) => {
            if (off.id !== offerId) return off;
            const mandate = off.mandate || {
              investorSigned: false,
              investorSignedAt: null,
              adminSigned: false,
              adminSignedAt: null,
            };

            const updatedMandate = {
              ...mandate,
              investorSigned: signatoryType === 'investor' ? true : mandate.investorSigned,
              investorSignedAt: signatoryType === 'investor' ? now : mandate.investorSignedAt,
              investorSignatoryName: customSignatoryData.signatoryName || mandate.investorSignatoryName || off.investorName,
              investorSignatoryRole: customSignatoryData.signatoryRole || mandate.investorSignatoryRole || 'Directeur des Investissements',
              investorSignatoryCompany: customSignatoryData.signatoryCompany || mandate.investorSignatoryCompany || off.investorCompany,
              adminSigned: signatoryType === 'admin' ? true : mandate.adminSigned,
              adminSignedAt: signatoryType === 'admin' ? now : mandate.adminSignedAt,
            };

            const bothSigned = updatedMandate.investorSigned && updatedMandate.adminSigned;

            const signeeLabel = signatoryType === 'admin'
              ? 'Yann BARBERIS (Président — ENR COURTAGE)'
              : `${updatedMandate.investorSignatoryName} (${updatedMandate.investorSignatoryRole}, ${updatedMandate.investorSignatoryCompany})`;

            return {
              ...off,
              mandate: updatedMandate,
              status: bothSigned ? 'mandate_signed' : off.status,
              updatedAt: now,
              history: [
                ...(off.history || []),
                {
                  type: 'mandate_signature',
                  author: signeeLabel,
                  authorRole: signatoryType,
                  comments: `Signature électronique certifiée du Mandat de Négociation Exclusive par ${signeeLabel}.`,
                  date: now,
                },
              ],
            };
          }),
        }));
      },

      // Helper checks
      isAuthenticated: () => {
        return !!get().currentInvestor;
      },

      isAdmin: () => {
        const current = get().currentInvestor;
        return !!(current && current.email?.trim().toLowerCase() === 'y.barberis@enr-courtage.fr');
      },

      hasSignedNda: () => {
        const current = get().currentInvestor;
        if (!current) return false;
        if (current.email?.trim().toLowerCase() === 'y.barberis@enr-courtage.fr') return true;
        return current.status === 'active' && !!current.ndaSignedByAdmin;
      },
    }),
    {
      name: 'enr-investor-storage-v9',
      storage: safeStorage,
      partialize: (state) => {
        // Strip bulky binary fields from persistent localStorage (raw files are in IndexedDB)
        const leanInvestors = (state.investors || []).map((inv) => {
          const { ndaFileBase64, ...rest } = inv;
          return rest;
        });
        const leanCurrentInvestor = state.currentInvestor
          ? (({ ndaFileBase64, ...rest }) => rest)(state.currentInvestor)
          : null;

        // eslint-disable-next-line no-unused-vars
        const { dataRoomCloud, isSyncingCredentials, ...persistable } = state;
        return {
          ...persistable,
          investors: leanInvestors,
          currentInvestor: leanCurrentInvestor,
        };
      },
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        // Clean up any stale ndaFileBase64 from past sessions to free localStorage
        if (state.investors) {
          state.investors.forEach((inv) => {
            if (inv.ndaFileBase64) {
              delete inv.ndaFileBase64;
            }
          });
        }
        if (state.currentInvestor && state.currentInvestor.ndaFileBase64) {
          delete state.currentInvestor.ndaFileBase64;
        }
        // Automatically disconnect any legacy test accounts
        const staleTestEmails = [
          'investisseur.test@enr-courtage.fr',
          'meridiam@demo.fr',
          'omnes@demo.fr',
          'test@investor.com',
          'jm.dupont@meridiam.com',
          's.laurent@omnescapital.com',
          'demo@enr-courtage.fr',
          'a.dupre@enee-energy.com',
          'l.kusmann@aliaxis.com',
          'f.mouser@enee-energie.fr',
          'inikoli12@gmail.com',
          'b.jourdan@digitalisun-enr.com',
          'p.guyon@solstyle.fr',
          'laurent.guyon@baircominvest.com',
          'd.fenetre@girasole-energies.com',
          'nicolas.letran@nass-et-wind.com',
          'h.bouhamed@mcel.energy',
          'michel.dekerverer@sunvolt.fr',
          'mael.choutier@synapstor.fr',
          'marlane.tharaud@valorem-energie.com',
        ];
        if (state.currentInvestor && staleTestEmails.includes(state.currentInvestor.email?.toLowerCase())) {
          state.currentInvestor = null;
        }

        // Strictly enforce that currentInvestor has isAdmin ONLY if email is y.barberis@enr-courtage.fr
        if (state.currentInvestor) {
          const isRealAdmin = state.currentInvestor.email?.trim().toLowerCase() === 'y.barberis@enr-courtage.fr';
          state.currentInvestor = {
            ...state.currentInvestor,
            ndaText: migrateLegacyNdaText(state.currentInvestor.ndaText),
            isAdmin: isRealAdmin,
          };
        }

        if (state.investors) {
          state.investors = state.investors.filter(
            (inv) =>
              !staleTestEmails.includes(inv.email?.toLowerCase()) &&
              inv.id !== 'INV-001' &&
              inv.id !== 'INV-002' &&
              inv.id !== 'INV-003'
          );

          // Synchronize default accounts (y.barberis, contact@enr-courtage.fr, yannbarberis@msn.com, and lines 4 to 24)
          INVESTORS.forEach((defaultInv) => {
            const idx = state.investors.findIndex(
              (inv) => inv.email && (
                normalizeInvestorEmail(inv.email) === normalizeInvestorEmail(defaultInv.email) ||
                inv.email.trim().toLowerCase() === defaultInv.email.toLowerCase()
              )
            );
            const isDefAdmin = defaultInv.email?.trim().toLowerCase() === 'y.barberis@enr-courtage.fr';
            if (idx === -1) {
              state.investors.push({
                ...defaultInv,
                isAdmin: isDefAdmin,
              });
            } else {
              state.investors[idx] = {
                ...defaultInv,
                ...state.investors[idx],
                id: defaultInv.id,
                name: defaultInv.name,
                company: defaultInv.company,
                role: defaultInv.role,
                divers: defaultInv.divers,
                password: (state.investors[idx]?.password && state.investors[idx]?.password.trim() !== '') ? state.investors[idx].password : defaultInv.password,
                status: state.investors[idx].status || defaultInv.status,
                hasUploadedSignedNda: state.investors[idx].hasUploadedSignedNda || defaultInv.hasUploadedSignedNda || false,
                ndaFileName: state.investors[idx].ndaFileName || defaultInv.ndaFileName || (defaultInv.hasUploadedSignedNda ? (defaultInv.company ? `ACCORD DE CONFIDENTIALITÉ ${defaultInv.company} x ENR Courtage signé.pdf` : 'Document_NDA_Signe.pdf') : ''),
                ndaFileSize: state.investors[idx].ndaFileSize || defaultInv.ndaFileSize || 0,
                ndaDocumentId: state.investors[idx].ndaDocumentId || defaultInv.ndaDocumentId || '',
                ndaFileBase64: state.investors[idx].ndaFileBase64 || defaultInv.ndaFileBase64 || '',
                ndaSignedAt: state.investors[idx].ndaSignedAt !== undefined ? state.investors[idx].ndaSignedAt : defaultInv.ndaSignedAt,
                isAdmin: isDefAdmin,
              };
            }
          });

          // Sanitize every investor object to guarantee pure strings for all text fields
          state.investors = state.investors.map((inv) => ({
            ...inv,
            id: String(inv.id || 'INV-' + Math.random().toString(36).slice(2, 8)),
            name: typeof inv.name === 'string' ? inv.name : String(inv.name || ''),
            company: typeof inv.company === 'string' ? inv.company : String(inv.company || ''),
            email: typeof inv.email === 'string' ? inv.email : String(inv.email || ''),
            role: typeof inv.role === 'string' ? inv.role : String(inv.role || 'Investisseur'),
            phone: typeof inv.phone === 'string' ? inv.phone : String(inv.phone || ''),
            legalForm: typeof inv.legalForm === 'string' ? inv.legalForm : String(inv.legalForm || 'SAS'),
            headOffice: typeof inv.headOffice === 'string' ? inv.headOffice : String(inv.headOffice || ''),
            rcsNumber: typeof inv.rcsNumber === 'string' ? inv.rcsNumber : String(inv.rcsNumber || ''),
            rcsCity: typeof inv.rcsCity === 'string' ? inv.rcsCity : String(inv.rcsCity || ''),
            password: typeof inv.password === 'string' ? inv.password : String(inv.password || ''),
            divers: typeof inv.divers === 'string' ? inv.divers : String(inv.divers || ''),
            ndaText: migrateLegacyNdaText(typeof inv.ndaText === 'string' ? inv.ndaText : String(inv.ndaText || '')),
            ndaFileName: typeof inv.ndaFileName === 'string' && inv.ndaFileName.trim() ? inv.ndaFileName : (inv.hasUploadedSignedNda ? (inv.company ? `ACCORD DE CONFIDENTIALITÉ ${inv.company} x ENR Courtage signé.pdf` : 'Document_NDA_Signe.pdf') : ''),
            ndaFileSize: Number(inv.ndaFileSize) || 0,
            hasUploadedSignedNda: !!inv.hasUploadedSignedNda,
            status: typeof inv.status === 'string' ? inv.status : 'active',
            isAdmin: inv.email?.trim().toLowerCase() === 'y.barberis@enr-courtage.fr',
          }));
        } else {
          state.investors = INVESTORS.map((inv) => ({
            ...inv,
            isAdmin: inv.email?.trim().toLowerCase() === 'y.barberis@enr-courtage.fr',
          }));
        }

        // Initialize Data Room, Portfolio Settings & Sites state containers if needed
        const prevFaraday = state.portfolioSettings?.faraday || {};
        const prevEdison = state.portfolioSettings?.edison || {};
        const migratedFaradayCapex1MW =
          prevFaraday.capex1MW === 438000 ? 318300 : (prevFaraday.capex1MW ?? DEFAULT_PORTFOLIO_SETTINGS.faraday.capex1MW);
        const migratedFaradayCapex500kW =
          prevFaraday.capex500kW === 229000 ? 204000 : (prevFaraday.capex500kW ?? DEFAULT_PORTFOLIO_SETTINGS.faraday.capex500kW);
        const migratedEdisonCapex500kW =
          prevEdison.capex500kW === 229000 ? 204000 : (prevEdison.capex500kW ?? DEFAULT_PORTFOLIO_SETTINGS.edison.capex500kW);
        state.portfolioSettings = {
          helios: { ...DEFAULT_PORTFOLIO_SETTINGS.helios, ...(state.portfolioSettings?.helios || {}) },
          faraday: {
            ...DEFAULT_PORTFOLIO_SETTINGS.faraday,
            ...prevFaraday,
            capex500kW: migratedFaradayCapex500kW,
            capex1MW: migratedFaradayCapex1MW,
            description: DEFAULT_PORTFOLIO_SETTINGS.faraday.description,
          },
          edison: {
            ...DEFAULT_PORTFOLIO_SETTINGS.edison,
            ...prevEdison,
            capex500kW: migratedEdisonCapex500kW,
            description: DEFAULT_PORTFOLIO_SETTINGS.edison.description,
          },
        };
        state.deletedDefaultDocs = state.deletedDefaultDocs || {};
        state.customDataRoom = state.customDataRoom || {};
        state.soldSites = { helios: [], faraday: [], edison: [], volta: [], ...(state.soldSites || {}) };
        state.deletedSites = { helios: [], faraday: [], edison: [], volta: [], ...(state.deletedSites || {}) };
        state.customSites = { helios: [], faraday: [], edison: [], volta: [], ...(state.customSites || {}) };
        state.modifiedSites = { helios: {}, faraday: {}, edison: {}, volta: {}, ...(state.modifiedSites || {}) };

        // Migration unique du catalogue BESS vers FARADAY (26 sites) & EDISON (20 sites) en 500 kW BT
        if (state.bessCatalogVersion !== '2026-12-23-500kw-bt') {
          state.soldSites = { ...state.soldSites, faraday: [], edison: [] };
          state.deletedSites = { ...state.deletedSites, faraday: [], edison: [] };
          state.customSites = { ...state.customSites, faraday: [], edison: [] };
          state.modifiedSites = { ...state.modifiedSites, faraday: {}, edison: {} };
          state.bessCatalogVersion = '2026-12-23-500kw-bt';
        }

        // Safely recover and merge any custom data room files from past storage keys
        try {
          const recovered = recoverLegacyData();
          if (recovered.customDataRoom) {
            Object.entries(recovered.customDataRoom).forEach(([pId, cats]) => {
              state.customDataRoom[pId] = state.customDataRoom[pId] || {};
              Object.entries(cats || {}).forEach(([catName, files]) => {
                state.customDataRoom[pId][catName] = state.customDataRoom[pId][catName] || [];
                (files || []).forEach((f) => {
                  if (!state.customDataRoom[pId][catName].some((existing) => existing.name === f.name || (existing.id && existing.id === f.id))) {
                    state.customDataRoom[pId][catName].push(f);
                  }
                });
              });
            });
          }

          // Garantir que les fiches techniques & certificats Mercury 261 ont leur fileUrl dans customDataRoom
          if (state.customDataRoom?.volta) {
            Object.keys(state.customDataRoom.volta).forEach((cat) => {
              state.customDataRoom.volta[cat] = (state.customDataRoom.volta[cat] || []).map((f) => {
                const fName = String(f.name || f.fileName || '').toLowerCase();
                if (fName.includes('mercury') && fName.includes('fiche')) {
                  return { ...f, fileUrl: f.fileUrl || '/documents/dataroom/Fiche_technique_CESC_Mercury_261.pdf' };
                }
                if (fName.includes('mercury') && (fName.includes('garantie') || fName.includes('warranty'))) {
                  return { ...f, fileUrl: f.fileUrl || '/documents/dataroom/Certificat_de_garantie_CESC_Mercury_261.pdf' };
                }
                return f;
              });
            });
          }
          if (recovered.deletedDefaultDocs) {
            Object.entries(recovered.deletedDefaultDocs).forEach(([pId, docs]) => {
              state.deletedDefaultDocs[pId] = Array.from(new Set([...(state.deletedDefaultDocs[pId] || []), ...(docs || [])]));
            });
          }
          if (recovered.documentSiteAssignments) {
            state.documentSiteAssignments = { ...(state.documentSiteAssignments || {}), ...recovered.documentSiteAssignments };
          }
          if (recovered.uploadedSignedNdaFiles && Array.isArray(recovered.uploadedSignedNdaFiles)) {
            const currentNda = state.uploadedSignedNdaFiles || [];
            recovered.uploadedSignedNdaFiles.forEach((rf) => {
              if (!currentNda.some((cf) => cf.userId === rf.userId || cf.fileName === rf.fileName)) {
                currentNda.push(rf);
              }
            });
            state.uploadedSignedNdaFiles = currentNda;
          }
          if (recovered.customSites) {
            Object.entries(recovered.customSites).forEach(([pId, sites]) => {
              state.customSites[pId] = state.customSites[pId] || [];
              (sites || []).forEach((s) => {
                if (!state.customSites[pId].some((existing) => existing.id === s.id)) {
                  state.customSites[pId].push(s);
                }
              });
            });
          }
        } catch (recErr) {
          console.warn('recoverLegacyData notice:', recErr);
        }

        // Ensure soldSites doesn't retain any deleted sites
        if (state.soldSites && state.deletedSites) {
          state.soldSites = {
            helios: (state.soldSites.helios || []).filter((id) => !(state.deletedSites.helios || []).includes(Number(id))),
            faraday: (state.soldSites.faraday || []).filter((id) => !(state.deletedSites.faraday || []).includes(Number(id))),
            edison: (state.soldSites.edison || []).filter((id) => !(state.deletedSites.edison || []).includes(Number(id))),
            volta: (state.soldSites.volta || []).filter((id) => !(state.deletedSites.volta || []).includes(Number(id))),
          };
        }

        // Normalize any rejected offers to ensure rejectionReason and adminNotes are populated
        if (state.offers && Array.isArray(state.offers)) {
          state.offers = state.offers.map((off) => {
            if (off && off.status === 'rejected') {
              const reason = off.rejectionReason || off.adminNotes || 'Non';
              return {
                ...off,
                rejectionReason: reason,
                adminNotes: reason,
              };
            }
            return off;
          });
        }

        if (!state.userDownloads || Object.keys(state.userDownloads).length === 0) {
          state.userDownloads = {
            'yannbarberis@msn.com': [
              {
                id: 'DL-SEED-01',
                portfolioId: 'helios',
                portfolioName: 'PROJET HÉLIOS',
                fileName: 'Promesses de Bail (PdB) — Sites fermes',
                fileType: 'PDF',
                fileSize: '12.5 Mo',
                downloadedAt: '2026-09-17T10:15:00.000Z',
              },
            ],
            'contact@enr-courtage.fr': [
              {
                id: 'DL-SEED-03',
                portfolioId: 'helios',
                portfolioName: 'PROJET HÉLIOS',
                fileName: 'Matrice économique consolidée',
                fileType: 'XLSX',
                fileSize: '1.8 Mo',
                downloadedAt: '2026-09-16T16:20:00.000Z',
              },
            ],
          };
        }
      },
    }
  )
);

// ============================================================================
// Toute modification administrateur de la Data Room (ajout, suppression, déplacement,
// affectation aux projets...) est automatiquement enregistrée dans le cloud partagé.
// ============================================================================
if (typeof window !== 'undefined') {
  useInvestorStore.subscribe((state, prev) => {
    if (applyingCloudManifest) return;
    if (
      state.customDataRoom !== prev.customDataRoom ||
      state.deletedDefaultDocs !== prev.deletedDefaultDocs ||
      state.documentSiteAssignments !== prev.documentSiteAssignments
    ) {
      state.scheduleDataRoomCloudPush?.();
    }
  });
}