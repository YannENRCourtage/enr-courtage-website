import React, { useState, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Sun,
  Battery,
  Coins,
  PlusCircle,
  Mail,
  LogOut,
  Users,
  ShieldAlert,
  FolderLock,
  MessageSquare,
  X,
  Settings,
} from 'lucide-react';
import { useInvestorStore, getUnansweredMessagesCount, hasInvestorPortfolioAccess } from '@/stores/useInvestorStore';
import { PORTFOLIOS } from '@/data/investorData';
import EnrCourtageLogo from './EnrCourtageLogo';
import InvestorSettingsModal from './InvestorSettingsModal';

export default function InvestorSidebar({
  activePage = 'dashboard', // 'dashboard' | 'helios' | 'volta'
  adminActiveTab = null, // 'requests' | 'offers' | 'dataroom' | 'users' | null
  onSelectAdminTab = null,
  onSelectInvestorTab = null,
  onOpenCreateOffer = null,
  onOpenAdmin = null,
  onOpenNda = null,
  onOpenContact = null,
  isOpenMobile = false,
  onCloseMobile = () => {},
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { currentInvestor, logout, offers, investors, soldSites, deletedSites, customSites, messages, portfolioSettings } = useInvestorStore();
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const isAdmin = currentInvestor?.email?.trim().toLowerCase() === 'y.barberis@enr-courtage.fr';
  const canSeeHelios = hasInvestorPortfolioAccess(currentInvestor, 'helios', portfolioSettings);
  const canSeeFaraday = hasInvestorPortfolioAccess(currentInvestor, 'faraday', portfolioSettings);
  const canSeeEdison = hasInvestorPortfolioAccess(currentInvestor, 'edison', portfolioSettings);
  const activePortfoliosCount = (canSeeHelios ? 1 : 0) + (canSeeFaraday ? 1 : 0) + (canSeeEdison ? 1 : 0);
  const pendingCount = investors.filter((i) => i.status === 'pending').length;

  const unansweredMessagesCount = useMemo(() => {
    return getUnansweredMessagesCount(messages);
  }, [messages]);

  const heliosStats = useMemo(() => {
    const p = PORTFOLIOS.find((x) => x.id === 'helios');
    const curSold = soldSites?.helios || [];
    const curDel = deletedSites?.helios || [];
    const curCust = customSites?.helios || [];
    const all = [...(p?.sites || []), ...curCust].filter((s) => !curDel.includes(s.id));
    const active = all.filter((s) => !curSold.includes(s.id));
    const totalKwc = active.reduce((sum, s) => sum + (Number(s.kwc) || 315), 0);
    const powerStr = `${(totalKwc / 1000).toFixed(2).replace('.', ',')} MWc`;
    return {
      count: active.length,
      powerStr,
      label: `${active.length} site${active.length > 1 ? 's' : ''} toitures`,
    };
  }, [soldSites, deletedSites, customSites]);

  const faradayStats = useMemo(() => {
    const p = PORTFOLIOS.find((x) => x.id === 'faraday');
    const curSold = soldSites?.faraday || [];
    const curDel = deletedSites?.faraday || [];
    const curCust = customSites?.faraday || [];
    const all = [...(p?.sites || []), ...curCust].filter((s) => !curDel.includes(s.id));
    const active = all.filter((s) => !curSold.includes(s.id));
    const maxMw = ((active.length * 1000) / 1000).toFixed(1).replace('.', ',');
    return {
      count: active.length,
      powerStr: `${maxMw} MW`,
      label: `${active.length} site${active.length > 1 ? 's' : ''} BESS`,
    };
  }, [soldSites, deletedSites, customSites]);

  const edisonStats = useMemo(() => {
    const p = PORTFOLIOS.find((x) => x.id === 'edison');
    const curSold = soldSites?.edison || [];
    const curDel = deletedSites?.edison || [];
    const curCust = customSites?.edison || [];
    const all = [...(p?.sites || []), ...curCust].filter((s) => !curDel.includes(s.id));
    const active = all.filter((s) => !curSold.includes(s.id));
    const maxMw = ((active.length * 1000) / 1000).toFixed(1).replace('.', ',');
    return {
      count: active.length,
      powerStr: `${maxMw} MW`,
      label: `${active.length} site${active.length > 1 ? 's' : ''} BESS`,
    };
  }, [soldSites, deletedSites, customSites]);

  const myOffers = offers.filter(
    (o) =>
      isAdmin ||
      o.investorEmail?.toLowerCase() === currentInvestor?.email?.toLowerCase() ||
      o.investorId === currentInvestor?.id ||
      o.investorCompany?.toLowerCase() === currentInvestor?.company?.toLowerCase()
  );

  const handleNavigate = (path, hash = '') => {
    onCloseMobile();
    if (location.pathname === path) {
      if (hash) {
        const el = document.getElementById(hash.replace('#', ''));
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        }
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } else {
      navigate(path + hash);
    }
  };

  const handleAdminSelect = (tabKey) => {
    onCloseMobile();
    if (onSelectAdminTab) {
      onSelectAdminTab(tabKey);
      if (location.pathname !== '/investisseurs/dashboard') {
        navigate(`/investisseurs/dashboard?adminTab=${tabKey}`);
      }
    } else {
      navigate(`/investisseurs/dashboard?adminTab=${tabKey}`);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/investisseurs');
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm lg:hidden transition-opacity"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-72 bg-[#0c1220] border-r border-gray-800 flex flex-col justify-between transition-transform duration-300 ease-in-out lg:translate-x-0 ${
          isOpenMobile ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        } no-print`}
      >
        {/* Top: Official Brand Logo Header (Clickable -> Dashboard) */}
        <div className="p-4 sm:p-5 border-b border-gray-800 flex items-center justify-between">
          <button
            onClick={() => handleNavigate('/investisseurs/dashboard')}
            className="flex items-center text-left hover:opacity-90 transition cursor-pointer"
            title="ENR COURTAGE — Retour au tableau de bord"
          >
            <EnrCourtageLogo className="h-8 w-auto" />
          </button>

          {/* Mobile close button */}
          <button
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Navigation Menu */}
        <div className="flex-1 overflow-y-auto px-4 py-5 space-y-6">
          {/* Section: Tableau de bord */}
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-widest text-gray-400 px-3 mb-2">
              Vue Principale
            </div>
            <button
              onClick={() => {
                if (onSelectAdminTab) onSelectAdminTab(null);
                handleNavigate('/investisseurs/dashboard');
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                activePage === 'dashboard' && !adminActiveTab
                  ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40 shadow-sm'
                  : 'text-gray-300 hover:bg-gray-800/60 hover:text-white'
              }`}
            >
              <div className="flex items-center space-x-2.5">
                <LayoutDashboard className="w-4 h-4 shrink-0 text-blue-400" />
                <span>Tableau de Bord</span>
              </div>
              {activePage === 'dashboard' && !adminActiveTab && (
                <div className="w-1.5 h-1.5 rounded-full bg-blue-400" />
              )}
            </button>
          </div>

          {/* Section: Administration & Supervision (Visible pour l'Administrateur) */}
          {isAdmin && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-3">
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-amber-400">
                  Supervision M&A (Admin)
                </span>
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold">
                  Yann B.
                </span>
              </div>

              <div className="space-y-1">
                {/* 1. Demandes d'Accès & NDA */}
                <button
                  onClick={() => handleAdminSelect('requests')}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs transition text-left cursor-pointer ${
                    pendingCount > 0
                      ? 'bg-gradient-to-r from-rose-600/35 via-rose-500/25 to-amber-500/20 text-white border border-rose-400/80 font-black shadow-md shadow-rose-500/20 hover:from-rose-600/45 hover:to-amber-500/30'
                      : adminActiveTab === 'requests'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold shadow-sm'
                      : 'text-gray-300 font-semibold hover:bg-gray-800/60 hover:text-white'
                  }`}
                >
                  <div className="flex items-center space-x-2.5 min-w-0">
                    <div className="relative shrink-0">
                      <ShieldAlert className={`w-4 h-4 ${pendingCount > 0 ? 'text-rose-300' : 'text-amber-400'}`} />
                      {pendingCount > 0 && (
                        <span className="absolute -top-1 -right-1 flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-90" />
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500" />
                        </span>
                      )}
                    </div>
                    <span className="truncate">Demandes Accès &amp; NDA</span>
                  </div>
                  {pendingCount > 0 ? (
                    <span className="text-[10px] font-black min-w-[22px] text-center px-2 py-0.5 rounded-full bg-rose-500 text-white shadow-sm animate-pulse shrink-0 ml-1">
                      {pendingCount}
                    </span>
                  ) : (
                    <span className="text-[10px] text-gray-500 font-mono">0</span>
                  )}
                </button>

                {/* 2. Synthèse des Offres */}
                <button
                  onClick={() => handleAdminSelect('offers')}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition text-left cursor-pointer ${
                    adminActiveTab === 'offers'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold shadow-sm'
                      : 'text-gray-300 hover:bg-gray-800/60 hover:text-white'
                  }`}
                >
                  <div className="flex items-center space-x-2.5">
                    <Coins className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Synthèse des Offres</span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-800 text-gray-300 font-mono">
                    {offers.filter((o) => o && o.status !== 'rejected').length}
                  </span>
                </button>

                {/* 3. Documents Data Room */}
                <button
                  onClick={() => handleAdminSelect('dataroom')}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition text-left cursor-pointer ${
                    adminActiveTab === 'dataroom'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold shadow-sm'
                      : 'text-gray-300 hover:bg-gray-800/60 hover:text-white'
                  }`}
                >
                  <div className="flex items-center space-x-2.5">
                    <FolderLock className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>Gestion Data Room</span>
                  </div>
                  <span className="text-[9px] text-cyan-400 font-mono">3 portef.</span>
                </button>

                {/* 4. Gestion Utilisateurs */}
                <button
                  onClick={() => handleAdminSelect('users')}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition text-left cursor-pointer ${
                    adminActiveTab === 'users'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold shadow-sm'
                      : 'text-gray-300 hover:bg-gray-800/60 hover:text-white'
                  }`}
                >
                  <div className="flex items-center space-x-2.5">
                    <Users className="w-4 h-4 text-purple-400 shrink-0" />
                    <span>Supervision & Accès</span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-800 text-gray-300 font-mono">
                    {investors.length}
                  </span>
                </button>

                {/* 5. Messagerie Centrale */}
                <button
                  onClick={() => handleAdminSelect('messages')}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition text-left cursor-pointer ${
                    adminActiveTab === 'messages'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold shadow-sm'
                      : 'text-gray-300 hover:bg-gray-800/60 hover:text-white'
                  }`}
                >
                  <div className="flex items-center space-x-2.5">
                    <MessageSquare className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Messagerie Centrale</span>
                  </div>
                  {unansweredMessagesCount > 0 ? (
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500 text-gray-950 font-mono animate-pulse">
                      {unansweredMessagesCount}
                    </span>
                  ) : (
                    <span className="text-[10px] text-gray-500 font-mono">0</span>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Section: Portefeuilles en Vente */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-3">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-gray-400">
                Portefeuilles en Vente
              </span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-gray-800 text-gray-300 border border-gray-700">
                {activePortfoliosCount} actif{activePortfoliosCount > 1 ? 's' : ''}
              </span>
            </div>

            {/* Sous-groupe BESS (Stockage Batteries Stand-Alone) */}
            {(canSeeFaraday || canSeeEdison) && (
              <div className="space-y-1.5 rounded-xl bg-cyan-500/[0.06] border border-cyan-500/20 p-2">
                <div className="flex items-center justify-between px-1.5">
                  <div className="flex items-center gap-1.5">
                    <Battery className="w-3 h-3 text-cyan-400" />
                    <span className="text-[9px] font-black uppercase tracking-widest text-cyan-400">
                      Stockage Batteries (BESS)
                    </span>
                  </div>
                  <span className="text-[9px] font-mono font-bold text-cyan-300/80">
                    {(canSeeFaraday ? 1 : 0) + (canSeeEdison ? 1 : 0)}
                  </span>
                </div>

                {/* Portefeuille FARADAY (BESS) */}
                {canSeeFaraday && (
                  <button
                    onClick={() => handleNavigate('/investisseurs/portefeuille/faraday')}
                    className={`w-full text-left p-2.5 rounded-xl transition border-l-4 border cursor-pointer ${
                      activePage === 'faraday'
                        ? 'bg-cyan-500/20 border-cyan-400 border-l-cyan-400 text-white shadow-sm ring-1 ring-cyan-400/40'
                        : 'bg-gray-900/70 border-cyan-500/25 border-l-cyan-500 text-gray-200 hover:bg-cyan-500/10 hover:text-white hover:border-cyan-400/50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <div className="w-6 h-6 rounded-lg bg-cyan-500/25 text-cyan-300 flex items-center justify-center shrink-0">
                          <Battery className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-xs font-black text-white">FARADAY</span>
                      </div>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-500/25 text-cyan-200 font-mono">
                        {faradayStats.powerStr}
                      </span>
                    </div>
                    <div className="text-[10px] text-cyan-200/75 pl-8 mt-1 flex items-center justify-between">
                      <span>{faradayStats.label}</span>
                      <span className="text-cyan-300 font-mono text-[9px] font-bold">Consulter →</span>
                    </div>
                  </button>
                )}

                {/* Portefeuille EDISON (BESS) */}
                {canSeeEdison && (
                  <button
                    onClick={() => handleNavigate('/investisseurs/portefeuille/edison')}
                    className={`w-full text-left p-2.5 rounded-xl transition border-l-4 border cursor-pointer ${
                      activePage === 'edison'
                        ? 'bg-indigo-500/20 border-indigo-400 border-l-indigo-400 text-white shadow-sm ring-1 ring-indigo-400/40'
                        : 'bg-gray-900/70 border-indigo-500/25 border-l-indigo-500 text-gray-200 hover:bg-indigo-500/10 hover:text-white hover:border-indigo-400/50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <div className="w-6 h-6 rounded-lg bg-indigo-500/25 text-indigo-300 flex items-center justify-center shrink-0">
                          <Battery className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-xs font-black text-white">EDISON</span>
                      </div>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/25 text-indigo-200 font-mono">
                        {edisonStats.powerStr}
                      </span>
                    </div>
                    <div className="text-[10px] text-indigo-200/75 pl-8 mt-1 flex items-center justify-between">
                      <span>{edisonStats.label}</span>
                      <span className="text-indigo-300 font-mono text-[9px] font-bold">Consulter →</span>
                    </div>
                  </button>
                )}
              </div>
            )}

            {/* Sous-groupe PV (Solaire Photovoltaïque) */}
            {canSeeHelios && (
              <div className="space-y-1.5 rounded-xl bg-amber-500/[0.06] border border-amber-500/20 p-2">
                <div className="flex items-center justify-between px-1.5">
                  <div className="flex items-center gap-1.5">
                    <Sun className="w-3 h-3 text-amber-400" />
                    <span className="text-[9px] font-black uppercase tracking-widest text-amber-400">
                      Solaire Photovoltaïque (PV)
                    </span>
                  </div>
                  <span className="text-[9px] font-mono font-bold text-amber-300/80">1</span>
                </div>

                <button
                  onClick={() => handleNavigate('/investisseurs/portefeuille/helios')}
                  className={`w-full text-left p-2.5 rounded-xl transition border-l-4 border cursor-pointer ${
                    activePage === 'helios'
                      ? 'bg-amber-500/20 border-amber-400 border-l-amber-400 text-white shadow-sm ring-1 ring-amber-400/40'
                      : 'bg-gray-900/70 border-amber-500/25 border-l-amber-500 text-gray-200 hover:bg-amber-500/10 hover:text-white hover:border-amber-400/50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <div className="w-6 h-6 rounded-lg bg-amber-500/25 text-amber-300 flex items-center justify-center shrink-0">
                        <Sun className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-xs font-black text-white">HÉLIOS</span>
                    </div>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-200 font-mono">
                      {heliosStats.powerStr}
                    </span>
                  </div>
                  <div className="text-[10px] text-amber-200/75 pl-8 mt-1 flex items-center justify-between">
                    <span>{heliosStats.label}</span>
                    <span className="text-amber-300 font-mono text-[9px] font-bold">Consulter →</span>
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* Section: Propositions & Offres */}
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-widest text-gray-400 px-3 mb-2">
              Propositions & Offres
            </div>

            <div className="space-y-1">
              <button
                onClick={() => {
                  onCloseMobile();
                  if (onSelectInvestorTab) {
                    onSelectInvestorTab('offers');
                  }
                  handleNavigate('/investisseurs/dashboard', '#mes-offres');
                }}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold text-gray-300 hover:bg-gray-800/60 hover:text-white transition text-left cursor-pointer"
              >
                <div className="flex items-center space-x-2.5">
                  <Coins className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Mes Offres Déposées</span>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    myOffers.filter((o) => o && o.status !== 'rejected').length > 0
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-gray-800 text-gray-400'
                  }`}
                >
                  {myOffers.filter((o) => o && o.status !== 'rejected').length}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Action buttons pinned at the bottom-left of the sidebar */}
        <div className="p-4 border-t border-gray-800/80 bg-[#0c1220] space-y-2 shrink-0">
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => {
                onCloseMobile();
                if (onOpenContact) {
                  onOpenContact();
                } else {
                  handleNavigate('/investisseurs/dashboard', '#contact-ma');
                }
              }}
              className="flex items-center justify-center space-x-1.5 px-2.5 py-2.5 rounded-xl bg-gray-900/80 hover:bg-blue-600/20 text-gray-300 hover:text-white border border-gray-800 hover:border-blue-500/40 text-xs font-bold transition cursor-pointer"
              title="Contacter le pôle M&A"
            >
              <Mail className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>Contact</span>
            </button>

            <button
              onClick={() => setIsSettingsOpen(true)}
              className="flex items-center justify-center space-x-1.5 px-2.5 py-2.5 rounded-xl bg-gray-900/80 hover:bg-blue-600/20 text-gray-300 hover:text-white border border-gray-800 hover:border-blue-500/40 text-xs font-bold transition cursor-pointer"
              title="Gérer mes paramètres"
            >
              <Settings className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>Paramètres</span>
            </button>
          </div>

          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center space-x-2 px-3 py-2 rounded-xl bg-gray-900/60 hover:bg-red-500/10 text-gray-400 hover:text-red-400 border border-gray-800 hover:border-red-500/30 text-xs font-semibold transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Se déconnecter</span>
          </button>
        </div>
      </aside>

      {/* Settings Modal */}
      <InvestorSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onOpenNda={onOpenNda}
      />
    </>
  );
}
