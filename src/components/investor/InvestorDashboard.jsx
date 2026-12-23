import React, { useState, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Sun,
  Battery,
  ShieldCheck,
  ShieldAlert,
  Coins,
  ArrowRight,
  FolderLock,
  Mail,
  CheckCircle2,
  Clock,
  Check,
  X,
  FileCheck,
  AlertCircle,
  Building,
  User,
  ExternalLink,
  Edit3,
  Send,
  Lock,
  FileSignature,
  Calendar,
  Layers,
  MessageSquare,
  Sparkles,
  Download,
} from 'lucide-react';
import { useInvestorStore, hasInvestorPortfolioAccess } from '@/stores/useInvestorStore';
import { investorService } from '@/services/investorService';
import InvestorHeader from './InvestorHeader';
import OfferModal from './OfferModal';
import ExclusiveMandateModal from './ExclusiveMandateModal';
import NdaDocumentModal from './NdaDocumentModal';
import AdminConsoleView from './AdminConsoleView';
import AdminPendingRequestsBanner from './AdminPendingRequestsBanner';
import DataRoomSection from './DataRoomSection';
import ErrorBoundary from './ErrorBoundary';
import { formatThousands, parseThousands, autoBalanceMilestones } from '@/utils/mnaUtils';
import InvestorSidebar from './InvestorSidebar';
import InvestorContactModal from './InvestorContactModal';
import { useInactivityTimeout } from '@/hooks/useInactivityTimeout';

export default function InvestorDashboard({ defaultToAdmin = false }) {
  // Déconnexion automatique après 60 minutes d'inactivité
  useInactivityTimeout();

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const adminParam = searchParams.get('admin');
  const adminTabParam = searchParams.get('adminTab');
  const tabParam = searchParams.get('tab');

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);

  const {
    currentInvestor,
    portfolioSettings,
    offers,
    investorAcceptCounter,
    investorRejectCounter,
    investorCounterOffer,
    messages,
    sendMessage,
    userDownloads,
  } = useInvestorStore();

  const isAdmin = currentInvestor?.email?.trim().toLowerCase() === 'y.barberis@enr-courtage.fr';
  const canAccessHelios = hasInvestorPortfolioAccess(currentInvestor, 'helios', portfolioSettings);
  const canAccessFaraday = hasInvestorPortfolioAccess(currentInvestor, 'faraday', portfolioSettings);
  const canAccessEdison = hasInvestorPortfolioAccess(currentInvestor, 'edison', portfolioSettings);
  const [investorDataRoomTab, setInvestorDataRoomTab] = useState('faraday');

  // Active view: 'investor' or 'admin' (Admin defaults to 'admin' console)
  const [activeView, setActiveView] = useState(() => {
    if (defaultToAdmin || adminParam === 'true' || adminTabParam) return 'admin';
    if (currentInvestor?.email?.trim().toLowerCase() === 'y.barberis@enr-courtage.fr') return 'admin';
    return 'investor';
  });

  // Keep activeView synced if admin state resolves
  React.useEffect(() => {
    if (adminTabParam) {
      setActiveView('admin');
    } else if (isAdmin && !defaultToAdmin && !adminParam) {
      setActiveView('admin');
    }
  }, [isAdmin, defaultToAdmin, adminParam, adminTabParam]);

  // Investor sub-tab: 'portfolios' | 'offers' | 'dataroom' | 'messages'
  const [investorSubTab, setInvestorSubTab] = useState(() => {
    if (typeof window !== 'undefined') {
      if (window.location.hash === '#mes-offres' || tabParam === 'offers') return 'offers';
      if (window.location.hash === '#contact-ma' || tabParam === 'messages') return 'messages';
    }
    return 'portfolios';
  });

  // Listen for hash / searchParam changes to switch sub-tabs smoothly
  React.useEffect(() => {
    const handleHash = () => {
      if (window.location.hash === '#mes-offres' || searchParams.get('tab') === 'offers') {
        setActiveView('investor');
        setInvestorSubTab('offers');
      } else if (window.location.hash === '#contact-ma' || searchParams.get('tab') === 'messages') {
        setActiveView('investor');
        setInvestorSubTab('messages');
      }
    };
    handleHash();
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, [searchParams]);

  // Admin navigation state from notifications or sidebar
  const [adminInitialTab, setAdminInitialTab] = useState(() => {
    const at = searchParams.get('adminTab');
    return at || 'users';
  });
  const [adminNavSeq, setAdminNavSeq] = useState(0);

  React.useEffect(() => {
    if (adminTabParam) {
      setAdminInitialTab(adminTabParam);
      setAdminNavSeq((n) => n + 1);
    }
  }, [adminTabParam]);

  const [adminSelectedChatEmail, setAdminSelectedChatEmail] = useState('');

  // Modals
  const [isOfferModalOpen, setIsOfferModalOpen] = useState(false);
  const [offerModalTargetPortfolio, setOfferModalTargetPortfolio] = useState('both');
  const [isNdaModalOpen, setIsNdaModalOpen] = useState(false);
  const [selectedMandateOffer, setSelectedMandateOffer] = useState(null);
  const [investorCounteringOfferId, setInvestorCounteringOfferId] = useState(null);
  const [counterAmount, setCounterAmount] = useState('5 500 000');
  const [counterComments, setCounterComments] = useState('');
  const [counterMilestones, setCounterMilestones] = useState([]);
  const [dashboardNotice, setDashboardNotice] = useState('');

  // Investor Chat State
  const [chatInputText, setChatInputText] = useState('');

  // Handle click on notification inside popover
  const handleNavigateNotif = (notif) => {
    if (!notif) return;
    if (isAdmin) {
      setActiveView('admin');
      const targetTab =
        notif.linkTab ||
        (notif.type === 'registration_request'
          ? 'requests'
          : notif.type === 'offer' || notif.type === 'counter_proposal'
          ? 'offers'
          : 'messages');
      setAdminInitialTab(targetTab);
      setAdminNavSeq((n) => n + 1);
      if (notif.investorEmail) {
        setAdminSelectedChatEmail(notif.investorEmail);
      }
    } else {
      setActiveView('investor');
      const targetSub = notif.linkTab || (notif.type === 'offer' || notif.type === 'counter_proposal' ? 'offers' : 'messages');
      setInvestorSubTab(targetSub);
    }
  };

  const portfolios = useMemo(() => investorService.getPortfolios(), []);
  const heliosPortfolio = portfolios.find((p) => p.id === 'helios');
  const faradayPortfolio = portfolios.find((p) => p.id === 'faraday');
  const edisonPortfolio = portfolios.find((p) => p.id === 'edison');
  const visiblePortfoliosCount =
    (canAccessHelios ? 1 : 0) + (canAccessFaraday ? 1 : 0) + (canAccessEdison ? 1 : 0);

  // Filter offers for the current investor (or all if admin viewing)
  const myOffers = useMemo(() => {
    if (!currentInvestor) return [];
    if (isAdmin) return offers;
    const cleanEmail = currentInvestor.email?.trim().toLowerCase();
    return offers.filter(
      (o) =>
        (o.investorEmail && o.investorEmail.trim().toLowerCase() === cleanEmail) ||
        o.investorId === currentInvestor.id
    );
  }, [offers, currentInvestor, isAdmin]);

  const activeOffer = myOffers[0] || null;

  // KPIs
  const totalMyOffersAmount = myOffers.reduce((sum, o) => sum + (o.amountEur || 0), 0);
  const activeNegotiationCount = myOffers.filter(
    (o) => o.status === 'counter_by_admin' || o.status === 'counter_by_investor' || o.status === 'submitted'
  ).length;

  // Counter proposal handler
  const handleOpenInvestorCounter = (offer) => {
    setInvestorCounteringOfferId(offer.id);
    const counterOff = offer.counterOffer;
    const baseAmt = counterOff?.amountEur || offer.amountEur || 5000000;
    setCounterAmount(formatThousands(baseAmt));
    setCounterComments('Ajustement intermédiaire suite à analyse détaillée de la Data Room.');
    const initialMilestones =
      offer.milestones && offer.milestones.length > 0
        ? offer.milestones.map((m) => ({
            label: m.label,
            percentage: m.percentage,
            targetCondition: m.targetCondition,
            targetDate: m.targetDate,
          }))
        : [
            {
              label: 'Jalon 1 — Signature Promesse de Cession (Upfront)',
              percentage: 15,
              targetCondition: 'Closing signature promesse & séquestre notarié',
              targetDate: 'T4 2026',
            },
            {
              label: 'Jalon 2 — Obtention de la PTF / Accord Enedis',
              percentage: 85,
              targetCondition: 'Proposition Technique et Financière acceptée',
              targetDate: 'T3 2027',
            },
          ];
    setCounterMilestones(initialMilestones);
  };

  const handleSubmitInvestorCounter = (offerId) => {
    const num = parseThousands(counterAmount);
    if (isNaN(num) || num <= 0) {
      alert('Veuillez saisir un montant valide.');
      return;
    }
    const totalPct = counterMilestones.reduce((s, m) => s + (Number(m.percentage) || 0), 0);
    if (totalPct !== 100) {
      alert(`Le total des jalons doit faire exactement 100% (actuellement : ${totalPct}%).`);
      return;
    }

    const milestonesWithAmounts = counterMilestones.map((m) => ({
      ...m,
      percentage: Number(m.percentage),
      amount: Math.round((num * Number(m.percentage)) / 100),
    }));

    investorCounterOffer(offerId, {
      counterAmountEur: num,
      counterMilestones: milestonesWithAmounts,
      counterComments: counterComments,
    });
    setInvestorCounteringOfferId(null);
    setDashboardNotice(`Votre contre-proposition de ${formatThousands(num)} € a été transmise à Yann BARBERIS.`);
    setTimeout(() => setDashboardNotice(''), 5000);
  };

  // Chat message send handler
  const handleSendInvestorMessage = (e) => {
    e.preventDefault();
    if (!chatInputText.trim()) return;

    sendMessage({
      from: 'investor',
      authorName: currentInvestor?.name || 'Investisseur',
      authorCompany: currentInvestor?.company || '',
      investorEmail: (currentInvestor?.email || '').trim().toLowerCase(),
      text: chatInputText.trim(),
    });

    setChatInputText('');
  };

  // Filter messages for current investor conversation
  const investorMessages = useMemo(() => {
    if (!currentInvestor) return [];
    const myEmail = (currentInvestor.email || '').trim().toLowerCase();
    return (messages || []).filter((m) => {
      if (isAdmin) return true;
      const msgEmail = (m.investorEmail || '').trim().toLowerCase();
      return msgEmail === myEmail;
    });
  }, [messages, currentInvestor, isAdmin]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex selection:bg-blue-600 selection:text-white">
      {/* Sidebar Latérale intégrée */}
      <InvestorSidebar
        activePage="dashboard"
        adminActiveTab={activeView === 'admin' ? adminInitialTab : null}
        onSelectAdminTab={(tabKey) => {
          if (!tabKey) {
            setActiveView('investor');
          } else {
            setActiveView('admin');
            setAdminInitialTab(tabKey);
            setAdminNavSeq((n) => n + 1);
          }
        }}
        onSelectInvestorTab={(tab) => {
          setActiveView('investor');
          setInvestorSubTab(tab);
        }}
        onOpenCreateOffer={() => {
          setOfferModalTargetPortfolio('both');
          setIsOfferModalOpen(true);
        }}
        onOpenNda={() => setIsNdaModalOpen(true)}
        onOpenContact={() => setIsContactModalOpen(true)}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
      />

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-72 flex flex-col min-w-0">
        {/* Header Unifié avec Bascule des Espaces */}
        <InvestorHeader
          onToggleMobileMenu={() => setIsMobileSidebarOpen(true)}
          activeView={activeView}
          onSwitchView={(view) => setActiveView(view)}
          onOpenAdmin={() => setActiveView('admin')}
          onOpenNda={() => setIsNdaModalOpen(true)}
          onNavigateNotif={handleNavigateNotif}
        />

        {/* Main Content Container */}
        <main className="flex-1 w-full max-w-[1750px] mx-auto px-4 sm:px-6 xl:px-8 py-6 sm:py-8">
        {/* BANDEAU HAUTE VISIBILITÉ : DEMANDES D'ACCÈS EN ATTENTE (ADMIN) */}
        {isAdmin && (
          <AdminPendingRequestsBanner
            showOpenTabButton={!(activeView === 'admin' && adminInitialTab === 'requests')}
            onOpenRequestsTab={() => {
              setActiveView('admin');
              setAdminInitialTab('requests');
              setAdminNavSeq((n) => n + 1);
            }}
          />
        )}

        {/* ================================================================= */}
        {/* VUE 1 : CONSOLE D'ADMINISTRATION (SI ACTIVE ET ADMIN)            */}
        {/* ================================================================= */}
        {isAdmin && activeView === 'admin' ? (
          <AdminConsoleView
            initialTab={adminInitialTab}
            navSeq={adminNavSeq}
            initialChatEmail={adminSelectedChatEmail}
            onBackToDashboard={() => setActiveView('investor')}
          />
        ) : (
          /* =============================================================== */
          /* VUE 2 : ESPACE INVESTISSEUR TRANSACTIONNEL                      */
          /* =============================================================== */
          <div className="space-y-6">
            
            {/* Notification Banner */}
            {dashboardNotice && (
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-semibold flex items-center justify-between shadow-xs">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>{dashboardNotice}</span>
                </div>
                <button onClick={() => setDashboardNotice('')} className="text-emerald-600 hover:text-emerald-900 font-bold">
                  ✕
                </button>
              </div>
            )}

            {/* BANDEAU D'ACCUEIL INVESTISSEUR */}
            <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 shadow-sm">
              <h1 className="text-2xl sm:text-3xl font-black text-[#0b192c] tracking-tight">
                Bienvenue, {currentInvestor?.name || 'Investisseur'}{' '}
                <span className="text-slate-400 font-normal text-lg sm:text-xl ml-1">
                  · {currentInvestor?.company || 'Partenaire M&A'}
                </span>
              </h1>
              <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1">
                Consultez les {visiblePortfoliosCount} portefeuille{visiblePortfoliosCount > 1 ? 's' : ''} disponible{visiblePortfoliosCount > 1 ? 's' : ''} en cession (Stockage BESS &amp; Solaire PV), examinez les justificatifs en Data Room et soumettez vos offres par jalons.
              </p>
            </div>


            {/* SOUS-NAVIGATION INVESTISSEUR */}
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto text-xs font-bold">
              <button
                onClick={() => setInvestorSubTab('portfolios')}
                className={`px-4 py-2 rounded-xl transition-all flex items-center gap-2 cursor-pointer ${
                  investorSubTab === 'portfolios'
                    ? 'bg-blue-600 text-white shadow-xs font-black'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Layers className="w-4 h-4" />
                <span>Portefeuilles en Cession ({visiblePortfoliosCount})</span>
              </button>

              <button
                onClick={() => {
                  setInvestorSubTab('dataroom');
                  if (canAccessFaraday) setInvestorDataRoomTab('faraday');
                  else if (canAccessEdison) setInvestorDataRoomTab('edison');
                  else if (canAccessHelios) setInvestorDataRoomTab('helios');
                }}
                className={`px-4 py-2 rounded-xl transition-all flex items-center gap-2 cursor-pointer ${
                  investorSubTab === 'dataroom'
                    ? 'bg-cyan-600 text-white shadow-xs font-black'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <FolderLock className="w-4 h-4" />
                <span>Data Room ({visiblePortfoliosCount})</span>
              </button>

              <button
                onClick={() => setInvestorSubTab('offers')}
                className={`px-4 py-2 rounded-xl transition-all flex items-center gap-2 cursor-pointer ${
                  investorSubTab === 'offers'
                    ? 'bg-blue-600 text-white shadow-xs font-black'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Coins className="w-4 h-4" />
                <span>Mes Offres & Négociations ({myOffers.filter((o) => o && o.status !== 'rejected').length})</span>
              </button>

              <button
                onClick={() => setInvestorSubTab('messages')}
                className={`px-4 py-2 rounded-xl transition-all flex items-center gap-2 cursor-pointer ${
                  investorSubTab === 'messages'
                    ? 'bg-blue-600 text-white shadow-xs font-black'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <MessageSquare className="w-4 h-4" />
                <span>Messagerie Directe M&A</span>
              </button>
            </div>

            {/* ============================================================= */}
            {/* SOUS-VUE A : PORTEFEUILLES DISPONIBLES EN CESSION             */}
            {/* ============================================================= */}
            {investorSubTab === 'portfolios' && (
              <div className="space-y-8">
                {/* ========================================================= */}
                {/* FILIÈRE 1 : STOCKAGE BATTERIES AUTONOMES (BESS)           */}
                {/* ========================================================= */}
                {(canAccessFaraday || canAccessEdison) && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-gradient-to-r from-cyan-50 via-indigo-50/70 to-white border border-cyan-200/90">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-600 to-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
                          <Battery className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="text-[10px] font-black uppercase tracking-widest text-cyan-800">
                            Filière Stockage Batteries Autonomes (BESS Stand-Alone)
                          </div>
                          <h2 className="text-sm sm:text-base font-black text-[#0b192c]">
                            Centrales BESS BT (2 × 250 kVA) — 500 kW / site • Modèle Clean Horizon 20 ans
                          </h2>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-cyan-100 text-cyan-950 border border-cyan-300">
                        {(canAccessFaraday ? 1 : 0) + (canAccessEdison ? 1 : 0)} Portefeuilles BESS • 23,0 MW (46 sites)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      {/* CARTE PORTEFEUILLE 1 : PORTEFEUILLE FARADAY (BESS STAND-ALONE 13,0 MW • 26 SITES) */}
                      {canAccessFaraday && (
                      <div className="bg-white border border-cyan-200/80 border-t-4 border-t-cyan-500 rounded-3xl p-6 sm:p-7 shadow-sm flex flex-col justify-between hover:border-cyan-400 transition-all">
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-3">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-black uppercase tracking-wider bg-cyan-100 text-cyan-900 border border-cyan-300">
                              <Battery className="w-3.5 h-3.5 text-cyan-700" />
                              BESS Stand-Alone • BT (2 × 250 kVA)
                            </span>
                            <span className="text-xs font-bold text-slate-500">
                              Modèle : <strong className="text-slate-800">Clean Horizon 20 ans</strong>
                            </span>
                          </div>

                          <h3 className="text-2xl font-black text-[#0b192c] tracking-tight">
                            Portefeuille <span className="text-cyan-600">FARADAY</span> — 13,0 MW
                          </h3>
                          <p className="text-xs text-slate-600 font-medium mt-1 leading-relaxed">
                            Grappe consolidée de 26 centrales de stockage par batteries autonomes (CESC Mercury 261) en Nouvelle-Aquitaine — 500 kW BT / 1 044 kWh par site.
                          </p>

                          {/* Métriques Faraday */}
                          <div className="grid grid-cols-3 gap-2.5 my-5">
                            <div className="p-3 rounded-2xl bg-cyan-50/50 border border-cyan-200/70 text-center">
                              <span className="text-[10px] uppercase tracking-wider font-extrabold text-cyan-800/80 block">
                                Sites Sécurisés
                              </span>
                              <span className="text-lg font-black text-[#0b192c]">26 sites</span>
                              <span className="text-[10px] font-bold text-slate-500 block">Baux 20 ans</span>
                            </div>
                            <div className="p-3 rounded-2xl bg-cyan-50/50 border border-cyan-200/70 text-center">
                              <span className="text-[10px] uppercase tracking-wider font-extrabold text-cyan-800/80 block">
                                Capacité (2h)
                              </span>
                              <span className="text-lg font-black text-cyan-700">27,14 MWh</span>
                              <span className="text-[10px] font-bold text-slate-500 block">13,0 MW (500 kW BT)</span>
                            </div>
                            <div className="p-3 rounded-2xl bg-cyan-50/50 border border-cyan-200/70 text-center">
                              <span className="text-[10px] uppercase tracking-wider font-extrabold text-cyan-800/80 block">
                                TRI &amp; DSCR
                              </span>
                              <span className="text-lg font-black text-emerald-700">18,6 %</span>
                              <span className="text-[10px] font-bold text-slate-500 block">DSCR Min 1,74x</span>
                            </div>
                          </div>

                          {/* Atouts */}
                          <ul className="text-xs space-y-2 text-slate-600 font-medium border-t border-cyan-100 pt-4">
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-cyan-600 shrink-0" />
                              <span>26 sites × 500 kW BT / 1 044 kWh • Loyer 2 000 €/an/site (52 k€/an)</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-cyan-600 shrink-0" />
                              <span>CAPEX consolidé 5,30 M€ (204 k€/site en 500 kW BT) • Dette Senior 80/20 (12 ans @ 4,30%)</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-cyan-600 shrink-0" />
                              <span>Revenus Clean Horizon 20 ans : 34,09 M€ corrigés • EBITDA 20,73 M€ (1,76 M€ An 1)</span>
                            </li>
                          </ul>
                        </div>

                        <div className="mt-6 pt-4 border-t border-cyan-100 flex items-center justify-between gap-3">
                          <button
                            onClick={() => navigate('/investisseurs/portefeuille/faraday')}
                            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-700 hover:to-blue-700 text-white font-bold text-xs transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm"
                          >
                            <span>Accès Portefeuille</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => {
                              setOfferModalTargetPortfolio('faraday');
                              setIsOfferModalOpen(true);
                            }}
                            className="px-4 py-2.5 rounded-xl bg-cyan-900 hover:bg-cyan-950 text-white font-black text-xs shadow-xs transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
                          >
                            <Coins className="w-4 h-4" />
                            <span>Faire une offre sur Faraday</span>
                          </button>
                        </div>
                      </div>
                      )}

                      {/* CARTE PORTEFEUILLE 2 : PORTEFEUILLE EDISON (BESS STAND-ALONE 10,0 MW • 20 SITES) */}
                      {canAccessEdison && (
                      <div className="bg-white border border-indigo-200/80 border-t-4 border-t-indigo-600 rounded-3xl p-6 sm:p-7 shadow-sm flex flex-col justify-between hover:border-indigo-400 transition-all">
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-3">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-black uppercase tracking-wider bg-indigo-100 text-indigo-900 border border-indigo-300">
                              <Battery className="w-3.5 h-3.5 text-indigo-700" />
                              BESS Stand-Alone • BT (2 × 250 kVA)
                            </span>
                            <span className="text-xs font-bold text-slate-500">
                              Modèle : <strong className="text-slate-800">Clean Horizon 20 ans</strong>
                            </span>
                          </div>

                          <h3 className="text-2xl font-black text-[#0b192c] tracking-tight">
                            Portefeuille <span className="text-indigo-600">EDISON</span> — 10,0 MW
                          </h3>
                          <p className="text-xs text-slate-600 font-medium mt-1 leading-relaxed">
                            Grappe consolidée de 20 centrales de stockage par batteries autonomes (CESC Mercury 261) — 500 kW BT / 1 044 kWh par site.
                          </p>

                          {/* Métriques Edison */}
                          <div className="grid grid-cols-3 gap-2.5 my-5">
                            <div className="p-3 rounded-2xl bg-indigo-50/50 border border-indigo-200/70 text-center">
                              <span className="text-[10px] uppercase tracking-wider font-extrabold text-indigo-800/80 block">
                                Sites Sécurisés
                              </span>
                              <span className="text-lg font-black text-[#0b192c]">20 sites</span>
                              <span className="text-[10px] font-bold text-slate-500 block">Baux 20 ans</span>
                            </div>
                            <div className="p-3 rounded-2xl bg-indigo-50/50 border border-indigo-200/70 text-center">
                              <span className="text-[10px] uppercase tracking-wider font-extrabold text-indigo-800/80 block">
                                Capacité (2h)
                              </span>
                              <span className="text-lg font-black text-indigo-700">20,88 MWh</span>
                              <span className="text-[10px] font-bold text-slate-500 block">10,0 MW (500 kW BT)</span>
                            </div>
                            <div className="p-3 rounded-2xl bg-indigo-50/50 border border-indigo-200/70 text-center">
                              <span className="text-[10px] uppercase tracking-wider font-extrabold text-indigo-800/80 block">
                                TRI &amp; DSCR
                              </span>
                              <span className="text-lg font-black text-emerald-700">18,6 %</span>
                              <span className="text-[10px] font-bold text-slate-500 block">DSCR Min 1,74x</span>
                            </div>
                          </div>

                          {/* Atouts */}
                          <ul className="text-xs space-y-2 text-slate-600 font-medium border-t border-indigo-100 pt-4">
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-indigo-600 shrink-0" />
                              <span>20 sites × 500 kW BT / 1 044 kWh • Loyer 2 000 €/an/site (40 k€/an)</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-indigo-600 shrink-0" />
                              <span>CAPEX consolidé 4,08 M€ (204 k€/site en 500 kW BT) • Dette Senior 80/20 (12 ans @ 4,30%)</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-indigo-600 shrink-0" />
                              <span>Revenus Clean Horizon 20 ans : 26,22 M€ corrigés • EBITDA 15,94 M€ (1,36 M€ An 1)</span>
                            </li>
                          </ul>
                        </div>

                        <div className="mt-6 pt-4 border-t border-indigo-100 flex items-center justify-between gap-3">
                          <button
                            onClick={() => navigate('/investisseurs/portefeuille/edison')}
                            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-bold text-xs transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm"
                          >
                            <span>Accès Portefeuille</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => {
                              setOfferModalTargetPortfolio('edison');
                              setIsOfferModalOpen(true);
                            }}
                            className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs shadow-xs transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
                          >
                            <Coins className="w-4 h-4" />
                            <span>Faire une offre sur Edison</span>
                          </button>
                        </div>
                      </div>
                      )}
                    </div>
                  </div>
                )}

                {/* ========================================================= */}
                {/* FILIÈRE 2 : SOLAIRE PHOTOVOLTAÏQUE (PV)                   */}
                {/* ========================================================= */}
                {canAccessHelios && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-gradient-to-r from-amber-50 via-orange-50/70 to-white border border-amber-200/90">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-xs shrink-0">
                          <Sun className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="text-[10px] font-black uppercase tracking-widest text-amber-700">
                            Filière Solaire Photovoltaïque (PV)
                          </div>
                          <h2 className="text-sm sm:text-base font-black text-[#0b192c]">
                            Centrales PV en Toitures &amp; Hangars Agricoles — Tarif Garanti CRE S21
                          </h2>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                        1 Portefeuille PV • 6,24 MWc
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-6">
                      {/* CARTE PORTEFEUILLE 3 : PROJET HÉLIOS (SOLAIRE PV 6,24 MWc) */}
                      <div className="bg-white border border-amber-200/80 border-t-4 border-t-amber-500 rounded-3xl p-6 sm:p-7 shadow-sm flex flex-col justify-between hover:border-amber-400 transition-all">
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-3">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-black uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300">
                              <Sun className="w-3.5 h-3.5 text-amber-600" />
                              Solaire PV • Toitures &amp; Hangars
                            </span>
                            <span className="text-xs font-bold text-slate-500">
                              Vendeur : <strong className="text-slate-800">GREEN INVEST</strong>
                            </span>
                          </div>

                          <h3 className="text-2xl font-black text-[#0b192c] tracking-tight">
                            Portefeuille <span className="text-amber-600">HÉLIOS</span> — 6.24 MWc
                          </h3>
                          <p className="text-xs text-slate-600 font-medium mt-1 leading-relaxed">
                            Grappe de 15 centrales solaires en toitures et hangars agricoles situées dans des bassins solaires stratégiques du Sud-Ouest.
                          </p>

                          {/* Métriques Hélios */}
                          <div className="grid grid-cols-3 gap-2.5 my-5">
                            <div className="p-3 rounded-2xl bg-amber-50/50 border border-amber-200/70 text-center">
                              <span className="text-[10px] uppercase tracking-wider font-extrabold text-amber-800/80 block">
                                Sites Sécurisés
                              </span>
                              <span className="text-lg font-black text-[#0b192c]">15 sites</span>
                              <span className="text-[10px] font-bold text-slate-500 block">100% PdB</span>
                            </div>
                            <div className="p-3 rounded-2xl bg-amber-50/50 border border-amber-200/70 text-center">
                              <span className="text-[10px] uppercase tracking-wider font-extrabold text-amber-800/80 block">
                                Production Annuelle
                              </span>
                              <span className="text-lg font-black text-amber-700">7 036 MWh/an</span>
                              <span className="text-[10px] font-bold text-slate-500 block">P50: 1 125 kWh/kWc</span>
                            </div>
                            <div className="p-3 rounded-2xl bg-amber-50/50 border border-amber-200/70 text-center">
                              <span className="text-[10px] uppercase tracking-wider font-extrabold text-amber-800/80 block">
                                TRI &amp; Payback
                              </span>
                              <span className="text-lg font-black text-emerald-700">12.8 %</span>
                              <span className="text-[10px] font-bold text-slate-500 block">Payback : 7.4 ans</span>
                            </div>
                          </div>

                          {/* Atouts */}
                          <ul className="text-xs space-y-2 text-slate-600 font-medium border-t border-amber-100 pt-4">
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-amber-600 shrink-0" />
                              <span>15 sites sécurisés (100% PdB signées 20 ans avec exploitants)</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-amber-600 shrink-0" />
                              <span>Devis d&apos;exécution charpente, couverture &amp; raccordement finalisés (3,70 M€)</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-amber-600 shrink-0" />
                              <span>Tarif d&apos;achat CRE S21 sécurisé 20 ans (569 527 € CA An 1 • EBITDA 498 650 €)</span>
                            </li>
                          </ul>
                        </div>

                        <div className="mt-6 pt-4 border-t border-amber-100 flex items-center justify-between gap-3">
                          <button
                            onClick={() => navigate('/investisseurs/portefeuille/helios')}
                            className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm"
                          >
                            <span>Accès Portefeuille</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => {
                              setOfferModalTargetPortfolio('helios');
                              setIsOfferModalOpen(true);
                            }}
                            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs shadow-xs transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
                          >
                            <Coins className="w-4 h-4" />
                            <span>Faire une offre sur Hélios</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================= */}
            {/* SOUS-VUE A-BIS : DATA ROOM DÉDIÉE (FARADAY, EDISON & HÉLIOS)  */}
            {/* ============================================================= */}
            {investorSubTab === 'dataroom' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  {canAccessFaraday && (
                    <button
                      type="button"
                      onClick={() => setInvestorDataRoomTab('faraday')}
                      className={`px-4 py-2.5 rounded-xl text-xs font-black transition flex items-center gap-2 cursor-pointer border ${
                        investorDataRoomTab === 'faraday'
                          ? 'bg-cyan-600 text-white border-cyan-600 shadow-sm'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Battery className="w-4 h-4" />
                      <span>Data Room FARADAY (BESS • 26 sites)</span>
                    </button>
                  )}
                  {canAccessEdison && (
                    <button
                      type="button"
                      onClick={() => setInvestorDataRoomTab('edison')}
                      className={`px-4 py-2.5 rounded-xl text-xs font-black transition flex items-center gap-2 cursor-pointer border ${
                        investorDataRoomTab === 'edison'
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Battery className="w-4 h-4" />
                      <span>Data Room EDISON (BESS • 20 sites)</span>
                    </button>
                  )}
                  {canAccessHelios && (
                    <button
                      type="button"
                      onClick={() => setInvestorDataRoomTab('helios')}
                      className={`px-4 py-2.5 rounded-xl text-xs font-black transition flex items-center gap-2 cursor-pointer border ${
                        investorDataRoomTab === 'helios'
                          ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Sun className="w-4 h-4" />
                      <span>Data Room HÉLIOS (PV • 15 sites)</span>
                    </button>
                  )}
                </div>

                {investorDataRoomTab === 'faraday' && canAccessFaraday && faradayPortfolio && (
                  <DataRoomSection
                    portfolio={faradayPortfolio}
                    investorName={currentInvestor?.name}
                    investorCompany={currentInvestor?.company}
                  />
                )}
                {investorDataRoomTab === 'edison' && canAccessEdison && edisonPortfolio && (
                  <DataRoomSection
                    portfolio={edisonPortfolio}
                    investorName={currentInvestor?.name}
                    investorCompany={currentInvestor?.company}
                  />
                )}
                {investorDataRoomTab === 'helios' && canAccessHelios && heliosPortfolio && (
                  <DataRoomSection
                    portfolio={heliosPortfolio}
                    investorName={currentInvestor?.name}
                    investorCompany={currentInvestor?.company}
                  />
                )}
              </div>
            )}

            {/* ============================================================= */}
            {/* SOUS-VUE B : MES OFFRES DÉPOSÉES & NÉGOCIATIONS               */}
            {/* ============================================================= */}
            {investorSubTab === 'offers' && (
              <div id="mes-offres" className="space-y-6">
                {activeOffer ? (
                  <div
                    className={`rounded-3xl p-6 sm:p-7 shadow-sm space-y-6 transition-all ${
                      activeOffer.status === 'rejected'
                        ? 'bg-slate-100/90 border-2 border-slate-300 opacity-70 grayscale-[35%]'
                        : 'bg-white border-2 border-amber-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-md text-xs font-black uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300">
                            {activeOffer.portfolioName || 'Portefeuille HÉLIOS'}
                          </span>
                          <span className="text-xs text-slate-400 font-mono">Réf: {activeOffer.id}</span>
                          {activeOffer.status === 'counter_by_admin' && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-purple-100 text-purple-900 border border-purple-200 animate-pulse">
                              Contre-proposition reçue
                            </span>
                          )}
                          {activeOffer.status === 'submitted' && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-blue-100 text-blue-900 border border-blue-200">
                              En cours d'étude
                            </span>
                          )}
                        </div>
                        <h2 className="text-xl font-black text-[#0b192c] mt-1">
                          Négociation Transactionnelle Active
                        </h2>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-bold text-slate-400 block">Votre offre initiale déposée</span>
                        <span className="text-2xl font-black text-slate-900 block">
                          {formatThousands(activeOffer.amountEur)} € HT
                        </span>
                        {activeOffer.valuationPerMw && (
                          <span className="block text-[11px] font-mono font-bold text-amber-800 mt-0.5">
                            Soit {activeOffer.valuationPerMw}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Échéancier de paiement par jalons */}
                    <div>
                      <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider mb-3 flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-blue-600" />
                        <span>Échéancier de Paiement Proposé par Jalons d'Exécution</span>
                      </h4>
                      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-slate-50/50">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-100 text-slate-700 font-bold uppercase tracking-wider border-b border-slate-200">
                            <tr>
                              <th className="py-2.5 px-4">Jalon d'exécution</th>
                              <th className="py-2.5 px-4">Modalité / Déclencheur</th>
                              <th className="py-2.5 px-4">Échéance</th>
                              <th className="py-2.5 px-4 text-center">Quote-part</th>
                              <th className="py-2.5 px-4 text-right">Montant (€ HT)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 text-slate-800 font-medium">
                            {(activeOffer.milestones || []).map((m, idx) => (
                              <tr key={idx}>
                                <td className="py-2.5 px-4 font-bold text-blue-900">{m.label}</td>
                                <td className="py-2.5 px-4 text-slate-600">{m.targetCondition || '—'}</td>
                                <td className="py-2.5 px-4 text-slate-500 font-mono">{m.targetDate || '—'}</td>
                                <td className="py-2.5 px-4 text-center font-bold text-blue-700">{m.percentage}%</td>
                                <td className="py-2.5 px-4 text-right font-black text-slate-900">
                                  {formatThousands(m.amount)} €
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Encadré Contre-proposition reçue (UNIQUEMENT si l'admin a fait une contre-proposition) */}
                    {activeOffer.status === 'counter_by_admin' && activeOffer.counterOffer && (
                      <div className="p-5 rounded-2xl bg-amber-50/80 border-2 border-amber-300 space-y-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse"></span>
                            <span className="text-xs font-black uppercase tracking-wider text-amber-900">
                              Contre-proposition reçue de Yann BARBERIS (ENR COURTAGE)
                            </span>
                          </div>
                          <span className="text-[11px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-md">
                            Décision requise
                          </span>
                        </div>

                        <p className="text-xs text-slate-700 font-medium leading-relaxed">
                          {activeOffer.counterOffer?.comments ||
                            "Proposition financière ajustée suite à l'analyse de votre dossier."}
                        </p>

                        <div className="text-2xl font-black text-[#0b192c]">
                          {formatThousands(activeOffer.counterOffer?.amountEur)} € HT{' '}
                          <span className="text-xs font-medium text-slate-500">
                            (avec réajustement des quotes-parts d'échéance)
                          </span>
                        </div>

                        {/* Les 3 boutons d'action immédiate */}
                        <div className="flex flex-wrap items-center gap-3 pt-2">
                          <button
                            onClick={() => {
                              if (window.confirm("Confirmez-vous l'acceptation de la contre-proposition de Yann BARBERIS ? Vous pourrez ensuite procéder immédiatement à la signature du Mandat de Négociation Exclusive.")) {
                                investorAcceptCounter(activeOffer.id);
                                setSelectedMandateOffer(activeOffer);
                                setDashboardNotice("Contre-proposition acceptée ! Vous pouvez signer le Mandat de Négociation Exclusive.");
                              }
                            }}
                            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-600/20 transition-all active:scale-95 flex items-center gap-2 cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Accepter la contre-proposition ({formatThousands(activeOffer.counterOffer?.amountEur)} €)</span>
                          </button>

                          <button
                            onClick={() => handleOpenInvestorCounter(activeOffer)}
                            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-xs transition-all active:scale-95 flex items-center gap-2 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                            <span>Faire une contre-proposition</span>
                          </button>

                          <button
                            onClick={() => {
                              const reason = window.prompt("Indiquez un motif pour votre refus (optionnel) :");
                              if (reason !== null) {
                                investorRejectCounter(activeOffer.id, reason);
                                setDashboardNotice("Vous avez décliné la contre-proposition.");
                              }
                            }}
                            className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs border border-slate-300 transition-colors cursor-pointer"
                          >
                            Refuser
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Statut : Offre déposée en cours d'étude */}
                    {activeOffer.status === 'submitted' && (
                      <div className="p-4 rounded-2xl bg-blue-50/80 border border-blue-200 text-blue-900 text-xs flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                          <span>Offre déposée avec succès. Votre proposition est en cours d'examen par Yann BARBERIS.</span>
                        </div>
                        <span className="font-bold text-[11px] bg-blue-100 px-2.5 py-1 rounded-md text-blue-800">
                          En attente de retour
                        </span>
                      </div>
                    )}

                    {/* Statut : Contre-proposition envoyée par l'investisseur */}
                    {activeOffer.status === 'counter_by_investor' && (
                      <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>
                            Votre contre-proposition de {formatThousands(activeOffer.counterOffer?.amountEur || activeOffer.amountEur)} € a été transmise à Yann BARBERIS.
                          </span>
                        </div>
                        <span className="font-bold text-[11px] bg-amber-100 px-2.5 py-1 rounded-md text-amber-800">
                          En cours d'arbitrage
                        </span>
                      </div>
                    )}

                    {/* Statut : Accord trouvé */}
                    {(activeOffer.status === 'agreement_reached' || activeOffer.status === 'mandate_signed') && (
                      <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-300 text-emerald-900 text-xs flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>
                            Accord transactionnel convenu à {formatThousands(activeOffer.amountEur)} € HT.
                          </span>
                        </div>
                        <button
                          onClick={() => setSelectedMandateOffer(activeOffer)}
                          className="font-bold text-xs bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-xl shadow-2xs transition cursor-pointer"
                        >
                          {activeOffer.status === 'mandate_signed' ? 'Consulter le Mandat Signé' : 'Signer le Mandat d\'Exclusivité'}
                        </button>
                      </div>
                    )}

                    {/* Statut : Rejeté */}
                    {activeOffer.status === 'rejected' && (
                      <div className="p-4 rounded-2xl bg-slate-200/80 border border-slate-300 text-slate-800 text-xs space-y-1.5">
                        <div className="font-bold text-slate-900">
                          Cette proposition d'offre n'a pas été retenue ou a été déclinée par le Cédant.
                        </div>
                        <div className="text-slate-700">
                          <span className="font-semibold text-slate-600">Commentaire / motif du refus indiqué : </span>
                          <span className="italic font-bold text-slate-900 bg-white/80 px-2 py-0.5 rounded border border-slate-300">
                            "{activeOffer.rejectionReason || activeOffer.adminNotes || 'Non'}"
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="py-16 px-6 text-center bg-white rounded-3xl border border-slate-200 shadow-sm space-y-4">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                      <Coins className="w-7 h-7" />
                    </div>
                    <div className="max-w-md mx-auto">
                      <h3 className="text-base font-black text-[#0b192c]">Aucune offre déposée pour le moment</h3>
                      <p className="text-xs text-slate-500 mt-1">
                        Vous n'avez pas encore formulé d'offre d'acquisition sur le portefeuille HÉLIOS. Vous pouvez déposer une offre globale ou partielle avec échéancier de paiement personnalisé.
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        setOfferModalTargetPortfolio('helios');
                        setIsOfferModalOpen(true);
                      }}
                      className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs shadow-md transition-all inline-flex items-center gap-2 cursor-pointer active:scale-95"
                    >
                      <Coins className="w-4 h-4" />
                      <span>+ Déposer une Offre d'Acquisition</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================= */}
            {/* SOUS-VUE C : MESSAGERIE DIRECTE M&A                          */}
            {/* ============================================================= */}
            {investorSubTab === 'messages' && (
              <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 shadow-sm w-full max-w-7xl mx-auto flex flex-col h-[580px] overflow-hidden">
                <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 to-cyan-500 text-white font-black text-sm flex items-center justify-center shadow-xs shrink-0">
                      YB
                    </div>
                    <div>
                      <h3 className="text-sm font-black text-[#0b192c]">Yann BARBERIS</h3>
                      <span className="text-xs text-slate-500 font-medium">Associé M&A • ENR COURTAGE</span>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> En ligne
                  </span>
                </div>

                {/* Fil de discussion */}
                <div className="flex-1 overflow-y-auto overflow-x-hidden py-4 space-y-3 pr-4 sm:pr-6">
                  {investorMessages.map((msg) => {
                    const isFromMe = msg.from === 'investor';

                    return (
                      <div
                        key={msg.id}
                        className={`flex items-start gap-2.5 max-w-[80%] sm:max-w-[65%] ${
                          isFromMe ? 'ml-auto flex-row-reverse mr-2 sm:mr-3' : 'mr-auto'
                        }`}
                      >
                        <div
                          className={`w-7 h-7 rounded-lg font-bold text-[10px] flex items-center justify-center shrink-0 ${
                            isFromMe ? 'bg-blue-600 text-white' : 'bg-purple-600 text-white'
                          }`}
                        >
                          {isFromMe ? 'VOUS' : 'YB'}
                        </div>

                        <div
                          className={`p-3.5 rounded-2xl text-xs font-medium break-words overflow-hidden ${
                            isFromMe
                              ? 'bg-blue-600 text-white rounded-tr-none shadow-xs'
                              : 'bg-slate-100 text-slate-800 rounded-tl-none'
                          }`}
                        >
                          <div className="break-words whitespace-pre-wrap leading-relaxed">{msg.text}</div>
                          <span
                            className={`text-[9px] block mt-1.5 font-bold ${
                              isFromMe ? 'text-blue-200' : 'text-slate-400'
                            }`}
                          >
                            {msg.authorName} • {new Date(msg.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Saisie d'un nouveau message */}
                <form onSubmit={handleSendInvestorMessage} className="pt-3 border-t border-slate-100 flex gap-2">
                  <input
                    type="text"
                    required
                    value={chatInputText}
                    onChange={(e) => setChatInputText(e.target.value)}
                    placeholder="Écrire un message à Yann BARBERIS..."
                    className="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-xs font-medium text-slate-800 focus:outline-none focus:border-blue-600 shadow-inner"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <span>Envoyer</span>
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Footer institutionnel */}
      <footer className="border-t border-slate-200 bg-white px-4 sm:px-8 py-3 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2 mt-12">
        <div>
          <strong>ENR COURTAGE SAS</strong> • 7 Rue Gutenberg, 33700 Mérignac • RCS Bordeaux 881 890 982
        </div>
        <div className="text-[11px] text-slate-400">
          Plateforme M&A Sécurisée • Conforme Délibération CRE 2025-227 & TURPE 7
        </div>
      </footer>

      {/* =================================================================== */}
      {/* MODALES : OFFRE, CONTRE-OFFRE, NDA BILATÉRAL & MANDAT D'EXCLUSIVITÉ  */}
      {/* =================================================================== */}

      {/* Modale Dépôt d'Offre */}
      <ErrorBoundary onReset={() => setIsOfferModalOpen(false)}>
        <OfferModal
          isOpen={isOfferModalOpen}
          onClose={() => setIsOfferModalOpen(false)}
          defaultPortfolioId={offerModalTargetPortfolio}
        />
      </ErrorBoundary>

      {/* Modale Consultation NDA Bilatéral */}
      <ErrorBoundary onReset={() => setIsNdaModalOpen(false)}>
        <NdaDocumentModal
          isOpen={isNdaModalOpen}
          onClose={() => setIsNdaModalOpen(false)}
          investor={currentInvestor}
        />
      </ErrorBoundary>

      {/* Modale Mandat Exclusif */}
      {selectedMandateOffer && (
        <ExclusiveMandateModal
          offer={selectedMandateOffer}
          isOpen={!!selectedMandateOffer}
          onClose={() => setSelectedMandateOffer(null)}
        />
      )}

      {/* Modale Contre-Proposition Investisseur */}
      {investorCounteringOfferId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-xl w-full shadow-2xl space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-amber-600" />
                <h3 className="text-lg font-black text-[#0b192c]">Formuler une Contre-Proposition</h3>
              </div>
              <button
                onClick={() => setInvestorCounteringOfferId(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Nouveau Montant Global Proposé (€ HT) *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    value={counterAmount}
                    onChange={(e) => setCounterAmount(formatThousands(e.target.value))}
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 font-black text-sm text-slate-900"
                  />
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 font-bold text-slate-400">€ HT</span>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Commentaires / Justification de l'offre
                </label>
                <textarea
                  rows={2}
                  value={counterComments}
                  onChange={(e) => setCounterComments(e.target.value)}
                  className="w-full px-4 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs text-slate-800"
                />
              </div>

              {/* Jalons inputs auto-équilibrés */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">Répartition par jalons (Total requis = 100%)</span>
                  <span className="font-mono font-bold text-emerald-700">
                    Total : {counterMilestones.reduce((s, m) => s + (Number(m.percentage) || 0), 0)}%
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {counterMilestones.map((m, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                      <div className="font-bold text-slate-800 text-[11px] truncate">{m.label}</div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={m.percentage}
                          onChange={(e) =>
                            setCounterMilestones((prev) =>
                              autoBalanceMilestones(prev, idx, e.target.value)
                            )
                          }
                          className="w-16 px-2 py-1 rounded-lg bg-white border border-slate-300 text-center font-bold text-blue-700"
                        />
                        <span className="text-slate-500">%</span>
                        <span className="text-[11px] font-mono text-emerald-700 ml-auto font-bold">
                          {formatThousands(
                            Math.round((parseThousands(counterAmount) * (Number(m.percentage) || 0)) / 100)
                          )} €
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setInvestorCounteringOfferId(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => handleSubmitInvestorCounter(investorCounteringOfferId)}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black shadow-xs"
                >
                  Transmettre à Yann BARBERIS
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modale de contact M&A */}
      <InvestorContactModal
        isOpen={isContactModalOpen}
        onClose={() => setIsContactModalOpen(false)}
        initialSubject="Demande d'information M&A — Espace Investisseur"
      />
      </div>
    </div>
  );
}
