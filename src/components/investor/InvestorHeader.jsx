import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LogOut,
  ShieldCheck,
  ShieldAlert,
  ArrowLeft,
  Menu,
  FileSignature,
  Bell,
  BellRing,
  CheckCircle2,
  Lock,
  User,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { useInvestorStore } from '@/stores/useInvestorStore';
import EnrCourtageLogo from './EnrCourtageLogo';

export default function InvestorHeader({
  onToggleMobileMenu = null,
  onOpenAdmin = null,
  onOpenNda = null,
  showBackToDashboard = false,
  pageTitle = null,
  pageTitleBadge = null,
  activeView = 'investor', // 'investor' | 'admin'
  onSwitchView = null,
  onNavigateNotif = null,
}) {
  const navigate = useNavigate();
  const {
    currentInvestor,
    logout,
    investors,
    offers,
    notifications,
    markNotificationsAsRead,
    dismissBellNotifications,
    bellDismissedAt,
    messages,
    syncCloudCredentials,
    isSyncingCredentials,
  } = useInvestorStore();
  const [isNotifOpen, setIsNotifOpen] = useState(false);

  const isAdmin = currentInvestor?.email?.trim().toLowerCase() === 'y.barberis@enr-courtage.fr';
  const pendingInvestors = React.useMemo(() => {
    if (!isAdmin) return [];
    return (Array.isArray(investors) ? investors : [])
      .filter((i) => i && i.status === 'pending')
      .sort((a, b) => new Date(b.createdAt || b.userNdaSignedAt || 0) - new Date(a.createdAt || a.userNdaSignedAt || 0));
  }, [investors, isAdmin]);
  const pendingEmailSet = React.useMemo(
    () => new Set(pendingInvestors.map((i) => (i.email || '').trim().toLowerCase())),
    [pendingInvestors]
  );

  const navigateToRequests = () => {
    setIsNotifOpen(false);
    if (onNavigateNotif) {
      onNavigateNotif({ type: 'registration_request', linkTab: 'requests' });
    } else {
      navigate('/investisseurs/dashboard?adminTab=requests');
    }
  };

  // Dynamic count of unanswered messages
  // For Admin: Count of unique investor conversations where the LAST message was sent by the investor
  // For Investor: Count of messages sent by admin that are unread
  const unansweredMessagesCount = React.useMemo(() => {
    if (isAdmin) {
      const messagesByInvestor = {};
      (messages || []).forEach((m) => {
        const email = (m.investorEmail || '').trim().toLowerCase();
        if (!email) return;
        if (!messagesByInvestor[email]) {
          messagesByInvestor[email] = [];
        }
        messagesByInvestor[email].push(m);
      });

      let count = 0;
      Object.entries(messagesByInvestor).forEach(([email, msgs]) => {
        const sorted = [...msgs].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        const lastMsg = sorted[sorted.length - 1];
        if (lastMsg && lastMsg.from === 'investor') {
          count++;
        }
      });
      return count;
    } else {
      const myEmail = (currentInvestor?.email || '').trim().toLowerCase();
      const myMessages = (messages || []).filter(
        (m) => (m.investorEmail || '').trim().toLowerCase() === myEmail
      );
      const sorted = [...myMessages].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      const lastMsg = sorted[sorted.length - 1];
      return lastMsg && lastMsg.from === 'admin' ? 1 : 0;
    }
  }, [messages, isAdmin, currentInvestor]);

  const userTarget = isAdmin ? 'admin' : (currentInvestor?.email || '').trim().toLowerCase();
  const userNotifications = (notifications || []).filter((n) => {
    if (isAdmin) {
      // Éviter le doublon avec la section dédiée "Demandes d'accès en attente" dans le popover
      if (
        n.type === 'registration_request' &&
        pendingEmailSet.has((n.investorEmail || '').trim().toLowerCase())
      ) {
        return false;
      }
      return n.target === 'admin';
    }
    return n.target && n.target.toLowerCase() === userTarget;
  });

  // Notifications sur la cloche : demandes d'accès en attente (toujours actives tant que non traitées), messages et offres
  const bellNotificationData = React.useMemo(() => {
    if (isAdmin) {
      const dismissedTime = bellDismissedAt || 0;
      // 1. Demandes d'accès en attente : TOUJOURS comptabilisées tant que non validées/refusées
      const pendingAccessCount = pendingInvestors.length;

      // 2. Autres notifications non lues ciblant l'admin (hors doublons des demandes déjà comptées)
      const unreadList = (notifications || []).filter(
        (n) =>
          n.target === 'admin' &&
          !n.read &&
          !(
            n.type === 'registration_request' &&
            pendingEmailSet.has((n.investorEmail || '').trim().toLowerCase())
          )
      );

      // 3. Nouveaux messages investisseurs reçus depuis le dernier clic sur la cloche
      const newMessages = (messages || []).filter(
        (m) =>
          m.from === 'investor' &&
          new Date(m.createdAt).getTime() > dismissedTime &&
          !unreadList.some((n) => n.type === 'message' && n.createdAt === m.createdAt)
      );

      // 4. Nouvelles offres investisseurs reçues depuis le dernier clic sur la cloche
      const newOffers = (offers || []).filter(
        (o) =>
          o.status === 'submitted' &&
          new Date(o.createdAt).getTime() > dismissedTime &&
          !unreadList.some((n) => n.type === 'offer' && n.id === o.id)
      );

      const totalCount = pendingAccessCount + unreadList.length + newMessages.length + newOffers.length;
      return {
        count: totalCount,
        pendingAccessCount,
        hasNotification: totalCount > 0,
      };
    } else {
      const myEmail = (currentInvestor?.email || '').trim().toLowerCase();
      const myNotifs = (notifications || []).filter(
        (n) => n.target && n.target.toLowerCase() === myEmail && !n.read
      );
      return {
        count: myNotifs.length,
        pendingAccessCount: 0,
        hasNotification: myNotifs.length > 0,
      };
    }
  }, [isAdmin, pendingInvestors, pendingEmailSet, notifications, messages, offers, bellDismissedAt, currentInvestor]);

  const handleToggleNotif = () => {
    setIsNotifOpen((prev) => !prev);
    // Effacer immédiatement la notification de la cloche dès qu'on clique dessus
    if (dismissBellNotifications) {
      dismissBellNotifications(isAdmin ? 'admin' : userTarget);
    } else {
      markNotificationsAsRead(isAdmin ? 'admin' : userTarget);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/investisseurs/login');
  };

  const userInitials = currentInvestor?.name
    ? currentInvestor.name
        .trim()
        .split(/\s+/)
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'JD';

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-8 py-3 shadow-xs transition-all duration-200 no-print">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
        
        {/* Left Side: Official Logo */}
        <div className="flex items-center gap-4">
          {onToggleMobileMenu && (
            <button
              onClick={onToggleMobileMenu}
              className="lg:hidden p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition"
              title="Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}

          {showBackToDashboard ? (
            <button
              onClick={() => navigate('/investisseurs/dashboard')}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-900 transition mr-2 cursor-pointer shadow-2xs"
              title="Retour aux Portefeuilles"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Retour</span>
            </button>
          ) : (
            <EnrCourtageLogo onClick={() => navigate('/investisseurs/dashboard')} />
          )}

          {pageTitle && (
            <div className="flex items-center gap-2 pl-1">
              <span className="text-xs sm:text-sm font-black text-[#0b192c] tracking-tight">{pageTitle}</span>
              {pageTitleBadge && (
                <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200">
                  {pageTitleBadge}
                </span>
              )}
            </div>
          )}
        </div>



        {/* Right Side: Admin Pending Access Pill, Profile Card, Notification Bell & Logout */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          {isAdmin && pendingInvestors.length > 0 && (
            <button
              type="button"
              onClick={navigateToRequests}
              className="inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 hover:from-rose-700 hover:to-amber-600 text-white text-xs font-black shadow-md shadow-rose-500/25 transition cursor-pointer shrink-0 active:scale-[0.98]"
              title="Cliquer pour examiner et valider les demandes d'accès en attente"
            >
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-85" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white" />
              </span>
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">
                {pendingInvestors.length} demande{pendingInvestors.length > 1 ? 's' : ''} d&apos;accès en attente
              </span>
            </button>
          )}

          {currentInvestor && (
            <div className="flex items-center gap-3 px-4 py-2 rounded-xl bg-slate-50 border border-slate-200 shadow-2xs shrink-0 min-w-[190px] sm:min-w-[240px]">
              <div className="w-8 h-8 rounded-xl bg-blue-600 text-white font-black text-xs flex items-center justify-center shrink-0 overflow-hidden shadow-2xs">
                {currentInvestor?.avatar ? (
                  <img src={currentInvestor.avatar} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  userInitials
                )}
              </div>
              <div className="text-left leading-tight hidden sm:block min-w-0 flex-1">
                <div className="text-xs font-black text-slate-900 whitespace-nowrap">
                  {currentInvestor.name || 'Investisseur'}
                </div>
                <div className="text-[11px] text-slate-500 font-semibold whitespace-nowrap">
                  {currentInvestor.company || 'Partenaire M&A'}
                </div>
              </div>

              {onOpenNda && (
                <button
                  onClick={onOpenNda}
                  className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border border-emerald-300 transition cursor-pointer ml-auto shrink-0"
                  title="Consulter et imprimer le NDA signé"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                  <span>NDA Actif</span>
                </button>
              )}
            </div>
          )}

          {/* Dynamic Notification Bell */}
          <div className="relative">
            <button
              onClick={handleToggleNotif}
              className={`relative p-2 rounded-xl transition-colors cursor-pointer border ${
                bellNotificationData.pendingAccessCount > 0
                  ? 'bg-rose-50 text-rose-600 border-rose-300 hover:bg-rose-100 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100 border-transparent hover:border-slate-200'
              }`}
              title={
                bellNotificationData.pendingAccessCount > 0
                  ? `${bellNotificationData.pendingAccessCount} demande(s) d'accès en attente de validation`
                  : bellNotificationData.hasNotification
                  ? `${bellNotificationData.count} notification(s) M&A`
                  : 'Notifications M&A'
              }
            >
              {bellNotificationData.pendingAccessCount > 0 ? (
                <BellRing className="w-4 h-4" />
              ) : (
                <Bell className="w-4 h-4" />
              )}
              {bellNotificationData.hasNotification && (
                <>
                  <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-rose-500 rounded-full animate-ping" />
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shadow-xs">
                    {bellNotificationData.count > 9 ? '9+' : bellNotificationData.count}
                  </span>
                </>
              )}
            </button>

            {/* Floating Notification Popover */}
            {isNotifOpen && (
              <div className="absolute top-12 right-0 z-50 w-80 sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-xl p-4 text-xs space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Bell className="w-3.5 h-3.5 text-blue-600" />
                    <span className="font-black text-slate-900 uppercase tracking-wider text-[11px]">
                      Notifications M&A
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isAdmin && syncCloudCredentials && (
                      <button
                        type="button"
                        onClick={() => syncCloudCredentials()}
                        disabled={isSyncingCredentials}
                        className="p-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition cursor-pointer disabled:opacity-50"
                        title="Vérifier les nouvelles demandes dans le cloud"
                      >
                        <RefreshCw className={`w-3 h-3 ${isSyncingCredentials ? 'animate-spin' : ''}`} />
                      </button>
                    )}
                    <span className="text-[10px] bg-slate-100 text-slate-600 font-bold px-2 py-0.5 rounded-full">
                      {pendingInvestors.length + userNotifications.length} alerte
                      {pendingInvestors.length + userNotifications.length > 1 ? 's' : ''}
                    </span>
                  </div>
                </div>

                <div className="max-h-80 overflow-y-auto space-y-2 pr-0.5">
                  {/* Section prioritaire : Demandes d'accès en attente (Admin) */}
                  {isAdmin && pendingInvestors.length > 0 && (
                    <div className="space-y-2 pb-2 border-b border-rose-100">
                      <div className="flex items-center justify-between px-1">
                        <span className="text-[10px] font-black uppercase tracking-wider text-rose-700 flex items-center gap-1">
                          <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                          <span>Demandes d&apos;accès en attente ({pendingInvestors.length})</span>
                        </span>
                      </div>
                      {pendingInvestors.map((inv) => (
                        <div
                          key={inv.id || inv.email}
                          onClick={navigateToRequests}
                          className="p-3 rounded-xl border-2 border-rose-300 bg-gradient-to-r from-rose-50 to-amber-50/70 text-rose-950 transition-all cursor-pointer hover:shadow-sm hover:border-rose-400"
                        >
                          <div className="flex items-start justify-between gap-2 mb-1">
                            <span className="font-black text-xs leading-snug text-rose-900">
                              {inv.name || 'Nouvel investisseur'} — {inv.company || 'Société'}
                            </span>
                            <span className="text-[10px] text-rose-700 shrink-0 font-mono font-bold">
                              {inv.userNdaSignedAt || inv.createdAt
                                ? new Date(inv.userNdaSignedAt || inv.createdAt).toLocaleDateString('fr-FR', {
                                    day: '2-digit',
                                    month: '2-digit',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : 'Nouveau'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-700 font-mono truncate">{inv.email}</p>
                          <p className="text-[11px] text-amber-900 font-semibold mt-1">
                            NDA signé électroniquement • En attente de validation admin
                          </p>
                          <span className="text-[11px] font-black text-rose-700 hover:underline mt-1.5 inline-block">
                            Examiner &amp; Valider la demande →
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {pendingInvestors.length === 0 && userNotifications.length === 0 ? (
                    <div className="py-8 text-center text-slate-400 text-xs">
                      Aucune nouvelle notification pour le moment.
                    </div>
                  ) : (
                    userNotifications.map((notif) => (
                      <div
                        key={notif.id}
                        onClick={() => {
                          setIsNotifOpen(false);
                          if (onNavigateNotif) {
                            onNavigateNotif(notif);
                          } else if (isAdmin) {
                            const targetTab =
                              notif.linkTab ||
                              (notif.type === 'registration_request'
                                ? 'requests'
                                : notif.type === 'offer' || notif.type === 'counter_proposal'
                                ? 'offers'
                                : 'messages');
                            navigate(`/investisseurs/dashboard?adminTab=${targetTab}`);
                          }
                        }}
                        className={`p-3 rounded-xl border text-xs transition-all cursor-pointer hover:scale-[1.01] hover:shadow-xs active:scale-[0.99] ${
                          notif.type === 'offer' || notif.type === 'counter_offer'
                            ? 'bg-amber-50/60 border-amber-200 text-amber-950 hover:bg-amber-100/70'
                            : notif.type === 'offer_accepted'
                            ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950 hover:bg-emerald-100/70'
                            : notif.type === 'registration_request'
                            ? 'bg-rose-50/70 border-rose-200 text-rose-950 hover:bg-rose-100/70'
                            : 'bg-blue-50/50 border-blue-200 text-blue-950 hover:bg-blue-100/70'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <span className="font-bold text-xs leading-snug">{notif.title}</span>
                          <span className="text-[10px] text-slate-400 shrink-0 font-mono">
                            {notif.createdAt
                              ? new Date(notif.createdAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : ''}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">{notif.message}</p>
                        <span className="text-[10px] font-bold text-blue-600 hover:underline mt-1.5 inline-block">
                          {notif.type === 'registration_request' ? 'Voir la demande →' : "Ouvrir l'échange →"}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <button
                  onClick={() => setIsNotifOpen(false)}
                  className="w-full py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 transition-colors cursor-pointer"
                >
                  Fermer
                </button>
              </div>
            )}
          </div>

          {/* Logout button */}
          <button
            onClick={handleLogout}
            className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition border border-transparent hover:border-red-200 cursor-pointer"
            title="Déconnexion"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>

      </div>
    </header>
  );
}
