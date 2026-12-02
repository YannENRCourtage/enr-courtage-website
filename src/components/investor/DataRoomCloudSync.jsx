import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BellRing, ShieldAlert, ArrowRight, X } from 'lucide-react';
import { useInvestorStore } from '@/stores/useInvestorStore';
import { authenticateAdmin, getAdminToken } from '@/services/dataRoomCloudService';

const ADMIN_EMAIL = 'y.barberis@enr-courtage.fr';
const DEFAULT_TITLE = 'ENR COURTAGE – Le partenaire de vos projets ENR';

/**
 * Synchronisation globale de la Data Room & des demandes d'accès Investisseurs avec le cloud partagé.
 *  - Charge la liste des documents et synchronise les identifiants / demandes en attente pour tout utilisateur connecté.
 *  - Pour l'administrateur : polling automatique (30 s) + rafraîchissement immédiat au retour sur l'onglet,
 *    mise à jour du titre d'onglet navigateur et alerte flottante instantanée à l'arrivée d'une nouvelle demande d'accès.
 */
export default function DataRoomCloudSync() {
  const navigate = useNavigate();
  const location = useLocation();
  const currentInvestor = useInvestorStore((s) => s.currentInvestor);
  const investors = useInvestorStore((s) => s.investors) || [];
  const cloud = useInvestorStore((s) => s.dataRoomCloud) || {};
  const loadDataRoomFromCloud = useInvestorStore((s) => s.loadDataRoomFromCloud);
  const syncCloudCredentials = useInvestorStore((s) => s.syncCloudCredentials);
  const pushDataRoomToCloud = useInvestorStore((s) => s._setDataRoomCloud && s.pushDataRoomToCloud);
  const setCloud = useInvestorStore((s) => s._setDataRoomCloud);

  const [authOpen, setAuthOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [liveIncomingRequests, setLiveIncomingRequests] = useState([]);
  const lastLoadRef = useRef(0);
  const lastCredsSyncRef = useRef(0);

  const email = currentInvestor?.email?.trim().toLowerCase() || '';
  const isAdmin = email === ADMIN_EMAIL;
  const pendingInvestors = isAdmin ? investors.filter((i) => i && i.status === 'pending') : [];
  const pendingCount = pendingInvestors.length;
  const pendingEmailsKey = pendingInvestors
    .map((i) => (i.email || '').trim().toLowerCase())
    .sort()
    .join(',');
  const isInvestorRoute = location.pathname.startsWith('/investisseurs') || location.pathname.startsWith('/espace-partenaire');

  const triggerCredentialsSync = React.useCallback(async () => {
    if (!syncCloudCredentials) return;
    lastCredsSyncRef.current = Date.now();
    try {
      const res = await syncCloudCredentials();
      const newlyAdded = Array.isArray(res?.newlyAddedPendingRequests) ? res.newlyAddedPendingRequests : [];
      if (isAdmin && newlyAdded.length > 0) {
        setLiveIncomingRequests((prev) => {
          const seen = new Set(prev.map((r) => (r.email || '').toLowerCase()));
          const merged = [...prev];
          newlyAdded.forEach((req) => {
            const reqEmail = (req?.email || '').toLowerCase();
            if (reqEmail && !seen.has(reqEmail)) {
              seen.add(reqEmail);
              merged.unshift(req);
            }
          });
          return merged.slice(0, 5);
        });
      }
    } catch {
      // ignore transient network errors
    }
  }, [syncCloudCredentials, isAdmin]);

  // Nettoyer l'alerte flottante si les demandes affichées ont été validées/refusées
  useEffect(() => {
    if (liveIncomingRequests.length === 0) return;
    const stillPendingEmails = new Set(pendingEmailsKey ? pendingEmailsKey.split(',') : []);
    setLiveIncomingRequests((prev) =>
      prev.filter((r) => stillPendingEmails.has((r.email || '').trim().toLowerCase()))
    );
  }, [pendingEmailsKey, liveIncomingRequests.length]);

  // Chargement initial + à chaque changement d'utilisateur
  useEffect(() => {
    if (!email) return;
    lastLoadRef.current = Date.now();
    loadDataRoomFromCloud?.();
    triggerCredentialsSync();
  }, [email, loadDataRoomFromCloud, triggerCredentialsSync]);

  // Polling automatique toutes les 30 s côté administrateur pour capter toute nouvelle demande d'accès en temps réel
  useEffect(() => {
    if (!isAdmin) return undefined;
    const intervalId = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      triggerCredentialsSync();
    }, 30000);
    return () => clearInterval(intervalId);
  }, [isAdmin, triggerCredentialsSync]);

  // Rafraîchissement au retour sur l'onglet (immédiat/5s pour les demandes admin, 30s pour la Data Room)
  useEffect(() => {
    if (!email) return undefined;
    const onFocus = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastLoadRef.current >= 30000) {
        lastLoadRef.current = now;
        loadDataRoomFromCloud?.();
      }
      const credsThrottle = isAdmin ? 5000 : 30000;
      if (now - lastCredsSyncRef.current >= credsThrottle) {
        triggerCredentialsSync();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [email, isAdmin, loadDataRoomFromCloud, triggerCredentialsSync]);

  // Indicateur clair dans le titre de l'onglet navigateur lorsque l'administrateur a des demandes en attente
  useEffect(() => {
    if (!isInvestorRoute) return undefined;
    if (isAdmin && pendingCount > 0) {
      document.title = `(${pendingCount}) Demande${pendingCount > 1 ? 's' : ''} d'accès en attente — ENR COURTAGE`;
    } else if (isAdmin) {
      document.title = DEFAULT_TITLE;
    }
    return () => {
      if (isAdmin) {
        document.title = DEFAULT_TITLE;
      }
    };
  }, [isAdmin, pendingCount, isInvestorRoute]);

  // Demande explicite de confirmation admin (ex : avant un téléversement)
  useEffect(() => {
    const onRequest = () => {
      if (getAdminToken()) {
        window.dispatchEvent(new CustomEvent('enr-dataroom-auth-done', { detail: { success: true } }));
        return;
      }
      setAuthOpen(true);
    };
    window.addEventListener('enr-dataroom-auth-request', onRequest);
    return () => window.removeEventListener('enr-dataroom-auth-request', onRequest);
  }, []);

  // Le store signale qu'un jeton admin est requis (migration initiale / enregistrement)
  useEffect(() => {
    if (isAdmin && cloud.needsAuth) setAuthOpen(true);
  }, [isAdmin, cloud.needsAuth]);

  // Avertir avant de quitter si un enregistrement est en cours
  useEffect(() => {
    const busy = cloud.dirty || cloud.saving || cloud.migrating;
    if (!busy) return undefined;
    const handler = (e) => {
      e.preventDefault();
      e.returnValue = 'Enregistrement de la Data Room en cours…';
      return e.returnValue;
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [cloud.dirty, cloud.saving, cloud.migrating]);

  const closeAuth = (success) => {
    setAuthOpen(false);
    setPassword('');
    setAuthError('');
    window.dispatchEvent(new CustomEvent('enr-dataroom-auth-done', { detail: { success } }));
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError('');
    try {
      await authenticateAdmin(ADMIN_EMAIL, password.trim());
      setCloud?.({ needsAuth: false, error: null });
      closeAuth(true);
      const st = useInvestorStore.getState().dataRoomCloud || {};
      if (!st.loaded) {
        await loadDataRoomFromCloud?.();
      } else if (st.dirty) {
        pushDataRoomToCloud?.();
      }
    } catch (err) {
      setAuthError(err?.message || 'Mot de passe incorrect.');
    } finally {
      setAuthBusy(false);
    }
  };

  if (!isAdmin) return null;

  const progress = cloud.progress;

  return (
    <>
      {/* Notification flottante instantanée lorsqu'une nouvelle demande d'accès arrive en temps réel */}
      {liveIncomingRequests.length > 0 && isInvestorRoute && (
        <div
          style={{ zIndex: 99998 }}
          className="fixed bottom-5 right-5 max-w-md w-[calc(100vw-2.5rem)] rounded-2xl shadow-2xl border-2 border-rose-500 bg-white overflow-hidden animate-in slide-in-from-bottom-4 duration-300 no-print"
        >
          <div className="bg-gradient-to-r from-rose-600 via-red-600 to-amber-500 px-4 py-2.5 flex items-center justify-between text-white">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white" />
              </span>
              <BellRing className="w-4 h-4 shrink-0" />
              <span className="text-[11px] font-black uppercase tracking-wider">
                Nouvelle demande d&apos;accès reçue
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLiveIncomingRequests([])}
              className="p-1 rounded-lg hover:bg-white/20 text-white transition cursor-pointer"
              title="Fermer cette alerte"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-4 space-y-3">
            <div className="space-y-1.5">
              {liveIncomingRequests.map((req) => (
                <div key={req.email} className="flex items-start gap-2.5 text-xs">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="font-black text-slate-900 truncate">
                      {req.name || 'Investisseur'}{req.company ? ` — ${req.company}` : ''}
                    </div>
                    <div className="text-[11px] text-slate-600 font-mono truncate">{req.email}</div>
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setLiveIncomingRequests([]);
                navigate('/investisseurs/dashboard?adminTab=requests');
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs flex items-center justify-center gap-2 shadow-sm transition cursor-pointer"
            >
              <span>Examiner &amp; Valider la demande ({pendingCount})</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {(cloud.migrating || cloud.saving || (cloud.error && !authOpen)) && (
        <div
          style={{ zIndex: 99999 }}
          className="fixed bottom-4 right-4 max-w-sm rounded-xl shadow-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800"
        >
          {cloud.migrating && (
            <div>
              <div className="font-bold text-blue-700">Mise en ligne de la Data Room…</div>
              <div className="text-xs text-slate-600 mt-1">
                Transfert de vos documents vers le stockage cloud partagé
                {progress ? ` : ${progress.done} / ${progress.total}` : ''}. Merci de garder cette page ouverte.
              </div>
              {progress && progress.total > 0 && (
                <div className="mt-2 h-1.5 w-full rounded bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all"
                    style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
                  />
                </div>
              )}
            </div>
          )}
          {!cloud.migrating && cloud.saving && (
            <div className="text-slate-600">Enregistrement de la Data Room dans le cloud…</div>
          )}
          {!cloud.migrating && !cloud.saving && cloud.error && (
            <div>
              <div className="font-bold text-red-600">Data Room : synchronisation cloud en attente</div>
              <div className="text-xs text-slate-600 mt-1">{cloud.error}</div>
              <button
                type="button"
                className="mt-2 text-xs font-bold text-blue-700 underline"
                onClick={() => {
                  setCloud?.({ error: null });
                  const st = useInvestorStore.getState().dataRoomCloud || {};
                  if (!getAdminToken()) setAuthOpen(true);
                  else if (!st.loaded) loadDataRoomFromCloud?.();
                  else pushDataRoomToCloud?.();
                }}
              >
                Réessayer
              </button>
            </div>
          )}
        </div>
      )}

      {authOpen && (
        <div style={{ zIndex: 100000 }} className="fixed inset-0 flex items-center justify-center bg-slate-900/60 p-4">
          <form onSubmit={handleAuthSubmit} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-black text-slate-900">Confirmation administrateur</h3>
            <p className="mt-2 text-sm text-slate-600">
              Pour publier ou modifier les documents de la Data Room sur le stockage cloud partagé (visible par tous les
              investisseurs, depuis n'importe quel poste), confirmez votre mot de passe administrateur.
            </p>
            <input
              type="password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mot de passe administrateur"
              className="mt-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {authError && <div className="mt-2 text-xs font-semibold text-red-600">{authError}</div>}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCloud?.({ needsAuth: false });
                  closeAuth(false);
                }}
                className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100"
              >
                Plus tard
              </button>
              <button
                type="submit"
                disabled={authBusy || !password.trim()}
                className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {authBusy ? 'Vérification…' : 'Confirmer'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
