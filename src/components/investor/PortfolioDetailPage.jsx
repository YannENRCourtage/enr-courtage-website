import React, { useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Sun,
  Battery,
  ArrowLeft,
  FolderLock,
  Coins,
  ShieldCheck,
  CheckCircle2,
  FileCheck,
  Landmark,
  Tags,
  Zap,
  Lock,
  Layers,
  TableProperties,
  SlidersHorizontal,
  FileSignature,
  MapPin,
  TrendingUp,
  Repeat,
  FileText,
  RotateCcw,
  ChevronDown,
  Download,
  ExternalLink,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  LineChart,
  Line,
  ComposedChart,
} from 'recharts';
import { useInvestorStore, resolvePortfolioKey, hasInvestorPortfolioAccess } from '@/stores/useInvestorStore';
import { computeFaradayModel } from '@/utils/faradayFinanceEngine';
import Bess24hInteractiveTimeline from './Bess24hInteractiveTimeline';
import { investorService } from '@/services/investorService';
import InvestorHeader from './InvestorHeader';
import InvestorSidebar from './InvestorSidebar';
import AdminPendingRequestsBanner from './AdminPendingRequestsBanner';
import InteractiveMap from './InteractiveMap';
import TeaserSitesTable from './TeaserSitesTable';
import DataRoomSection from './DataRoomSection';
import OfferModal from './OfferModal';
import NdaDocumentModal from './NdaDocumentModal';
import InvestorContactModal from './InvestorContactModal';
import ErrorBoundary from './ErrorBoundary';

const pillarIconMap = {
  MapPin,
  TrendingUp,
  Zap,
  Repeat,
  ShieldCheck,
  FileCheck,
  Landmark,
  Lock,
  Tags,
};

/* ================================================================
   FORMATTEUR MONÉTAIRE
   ================================================================ */
const fmtEur = (v) => {
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(2).replace('.', ',')} M€`;
  if (Math.abs(v) >= 1_000) return `${Math.round(v / 1_000)} k€`;
  return `${Math.round(v)} €`;
};

/* ================================================================
   COMPOSANT PRINCIPAL
   ================================================================ */
export default function PortfolioDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    currentInvestor,
    portfolioSettings,
    soldSites,
    deletedSites,
    customSites,
    modifiedSites = { helios: {}, faraday: {}, edison: {}, volta: {} },
  } = useInvestorStore();

  const portfolio = useMemo(() => investorService.getPortfolioById(id), [id]);
  const hasAccess = useMemo(
    () => hasInvestorPortfolioAccess(currentInvestor, id, portfolioSettings),
    [currentInvestor, id, portfolioSettings]
  );

  React.useEffect(() => {
    if (!portfolio || id === 'volta') {
      navigate('/investisseurs/dashboard', { replace: true });
    }
  }, [portfolio, id, navigate]);

  const [selectedSiteIds, setSelectedSiteIds] = useState([]);
  const [isOfferModalOpen, setIsOfferModalOpen] = useState(false);
  const [isNdaModalOpen, setIsNdaModalOpen] = useState(false);
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [bessPowerKw, setBessPowerKw] = useState(500); // Option 1 (Référence) : 500 kW BT (2×250 kVA) | Option 2 : 1 MW HTA 20 kV
  const [showDetailedPnl, setShowDetailedPnl] = useState(false);

  React.useEffect(() => {
    setSelectedSiteIds([]);
    setBessPowerKw(500);
    setShowDetailedPnl(false);
  }, [id]);

  const isPv = portfolio?.type === 'PV';
  const portfolioKey = resolvePortfolioKey(id || portfolio?.id);
  const isEdison = portfolioKey === 'edison';
  const isBess = !isPv && (portfolioKey === 'faraday' || portfolioKey === 'edison');
  const portfolioDisplayName = isPv ? 'HÉLIOS' : (isEdison ? 'EDISON' : 'FARADAY');
  const teaser = portfolio?.teaserData || {};

  const currentSold = soldSites?.[portfolioKey] || [];
  const currentDeleted = deletedSites?.[portfolioKey] || [];
  const currentCustom = customSites?.[portfolioKey] || [];
  const currentModified = modifiedSites?.[portfolioKey] || {};

  // All combined sites (excluding deleted ones, applying admin modifications)
  const allSitesCombined = useMemo(() => {
    if (!portfolio) return [];
    const combined = [...(portfolio.sites || []), ...currentCustom];
    return combined
      .filter((s) => !currentDeleted.includes(Number(s.id)))
      .map((s) => {
        const numId = Number(s.id);
        const override = currentModified[numId] || {};
        return {
          ...s,
          ...override,
          id: numId,
        };
      });
  }, [portfolio, currentCustom, currentDeleted, currentModified]);

  // Active available sites (excluding sold ones)
  const activeAvailableSites = useMemo(() => {
    return allSitesCombined.filter((s) => !currentSold.includes(Number(s.id)) && !s.isSold);
  }, [allSitesCombined, currentSold]);

  // Modèle financier Clean Horizon temps réel pour BESS (FARADAY & EDISON — 500 kW BT par défaut vs 1 MW HTA • Dette Senior 80/20)
  const bessModel = useMemo(() => {
    if (!isBess) return null;
    const pSet = portfolioSettings?.[portfolioKey] || {};
    const overrides = {
      capexUnit: bessPowerKw === 1000 ? (pSet.capex1MW ?? 318300) : (pSet.capex500kW ?? 204000),
      loyerAn1Unit: bessPowerKw === 1000 ? (pSet.loyer1MW ?? 4000) : (pSet.loyer500kW ?? 2000),
      debtSharePct: pSet.debtSharePct ?? 80,
      loanYears: pSet.loanYears ?? 12,
      allInRatePct: pSet.allInRatePct ?? 4.30,
    };
    return computeFaradayModel({
      powerKw: bessPowerKw,
      nbSites: Math.max(1, activeAvailableSites.length || (isEdison ? 20 : 26)),
      overrides,
    });
  }, [isBess, portfolioKey, isEdison, bessPowerKw, activeAvailableSites.length, portfolioSettings]);

  // Enrichissement dynamique des sites BESS selon le choix 500 kW BT vs 1 MW HTA
  const displaySites = useMemo(() => {
    if (!isBess || !bessModel) return activeAvailableSites;
    const fmtNum = (n) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} €`;
    const tensionStr = bessModel.powerKw === 1000 ? 'HTA 20 kV' : 'BT (2 × 250 kVA)';
    const typeStr = bessModel.powerKw === 1000 ? 'BESS 8×125 kW • HTA 20 kV' : 'BESS 4×125 kW • BT (2 × 250 kVA)';
    return activeAvailableSites.map((s) => ({
      ...s,
      kw: bessModel.powerKw,
      kwh: bessModel.capacityKwh,
      loyer: bessModel.loyerAn1Unit,
      capexUnit: bessModel.capexUnit,
      caAn1: bessModel.caUnitCorrigeAn1,
      ebitda: fmtNum(bessModel.ebitdaUnitAn1),
      payback: `${bessModel.paybackUnitAn1.toFixed(1).replace('.', ',')} ans`,
      tension: tensionStr,
      type: typeStr,
    }));
  }, [isBess, bessModel, activeAvailableSites]);

  const tableSites = useMemo(() => {
    if (!isBess || !bessModel) return portfolio?.sites || [];
    const fmtNum = (n) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} €`;
    const tensionStr = bessModel.powerKw === 1000 ? 'HTA 20 kV' : 'BT (2 × 250 kVA)';
    const typeStr = bessModel.powerKw === 1000 ? 'BESS 8×125 kW • HTA 20 kV' : 'BESS 4×125 kW • BT (2 × 250 kVA)';
    return (portfolio?.sites || []).map((s) => ({
      ...s,
      kw: bessModel.powerKw,
      kwh: bessModel.capacityKwh,
      loyer: bessModel.loyerAn1Unit,
      capexUnit: bessModel.capexUnit,
      caAn1: bessModel.caUnitCorrigeAn1,
      ebitda: fmtNum(bessModel.ebitdaUnitAn1),
      payback: `${bessModel.paybackUnitAn1.toFixed(1).replace('.', ',')} ans`,
      tension: tensionStr,
      type: typeStr,
    }));
  }, [isBess, bessModel, portfolio?.sites]);

  const displaySitesCount = activeAvailableSites.length;
  const creZoneSitesCount = useMemo(() => {
    return activeAvailableSites.filter((s) => {
      const z = String(s.zoneCre || '').toLowerCase();
      return z.includes('poche') && !z.includes('hors poche') && !z.includes('standard');
    }).length;
  }, [activeAvailableSites]);
  const totalStations = useMemo(() => {
    return activeAvailableSites.reduce((sum, s) => sum + (Number(s.stationsCount) || 1), 0);
  }, [activeAvailableSites]);

  // Total power and ratio
  const { displayPower, displayPowerSub, powerRatio } = useMemo(() => {
    if (isPv) {
      const basePowerKwc = 6240; // 6.24 MWc certifié
      const activePowerKwc = activeAvailableSites.reduce((sum, s) => sum + (Number(s.kwc) || 315), 0);
      const ratio = basePowerKwc > 0 ? (activePowerKwc / basePowerKwc) : 1;
      const formatted = `${(activePowerKwc / 1000).toFixed(2).replace('.', ',')} MWc`;
      const sub = `(${activeAvailableSites.length} projets / 15 centrales)`;
      return { displayPower: formatted, displayPowerSub: sub, powerRatio: ratio };
    } else if (isBess && bessModel) {
      const formatted = `${bessModel.totalPowerMw.toFixed(1).replace('.', ',')} MW`;
      const capStr = `${bessModel.totalCapacityMwh.toFixed(2).replace('.', ',')} MWh`;
      const sub = `${displaySitesCount} sites sécurisés • ${capStr} (${bessPowerKw === 1000 ? '1 MW HTA' : '500 kW BT'}/site)`;
      return { displayPower: formatted, displayPowerSub: sub, powerRatio: 1 };
    } else {
      const basePowerKw = 14500;
      const activePowerKw = activeAvailableSites.reduce((sum, s) => sum + (Number(s.kw) || 500), 0);
      const ratio = basePowerKw > 0 ? (activePowerKw / basePowerKw) : 1;
      const formatted = `${(activePowerKw / 1000).toFixed(2).replace('.', ',')} MW`;
      const sub = `${totalStations} stations BESS (${activeAvailableSites.length} projets)`;
      return { displayPower: formatted, displayPowerSub: sub, powerRatio: ratio };
    }
  }, [isPv, isBess, bessModel, bessPowerKw, activeAvailableSites, displaySitesCount, totalStations]);

  // Dynamic Financial KPIs
  const dynamicFinancialKpis = useMemo(() => {
    if (isPv) {
      if (!teaser.financialKpis) return [];
      const caVal = Math.round(569527 * powerRatio);
      const ebitdaVal = Math.round(498650 * powerRatio);
      const capexVal = Math.round(3698035 * powerRatio);
      return [
        { label: 'TRI PROJET', value: '12,8%', sub: 'TRI Equity : 14,5%', detail: 'Levier bancaire 90/10 (Dette 4.30%)', color: 'amber' },
        { label: 'PAYBACK NET', value: '7,4 ans', sub: 'Sur Fonds Propres : 2,5 ans', detail: 'Amortissement accéléré CAPEX', color: 'emerald' },
        { label: 'PRODUCTIBLE P50', value: '1 125 kWh/kWc', sub: 'Production 7 036 MWh/an', detail: 'Irradiation certifiée Sud-Ouest', color: 'white' },
        { label: 'CA BRUT AN 1', value: `${new Intl.NumberFormat('fr-FR').format(caVal)} €`, sub: 'Tarif S21 0,0820 €/kWh', detail: 'Indexation annuelle +0.6%/an', color: 'white' },
        { label: 'EBITDA NET AN 1', value: `${new Intl.NumberFormat('fr-FR').format(ebitdaVal)} €`, sub: 'Marge opérationnelle ~88%', detail: 'OPEX An 1 : -70 977 € (DSCR 1.72x)', color: 'emerald' },
        { label: 'CAPEX TOTAL', value: fmtEur(capexVal), sub: `${new Intl.NumberFormat('fr-FR').format(capexVal)} € clé en main`, detail: `~593 €/kWc raccordé (${displaySitesCount} sites)`, color: 'amber' },
      ];
    } else if (isBess && bessModel) {
      const m = bessModel;
      const fmtInt = (n) => new Intl.NumberFormat('fr-FR').format(Math.round(n));
      return [
        {
          label: 'TRI PROJET / EQUITY',
          value: `${m.triProjet.toFixed(1).replace('.', ',')}% / ${m.triEquity.toFixed(1).replace('.', ',')}%`,
          sub: `Payback actualisé : ${m.paybackActualise.toFixed(1).replace('.', ',')} ans`,
          detail: `VAN Projet (@7%) : ${fmtEur(m.vanProjet)} • Dette ${m.debtSharePct}%/${100 - m.debtSharePct}%`,
          color: 'cyan',
        },
        {
          label: 'PUISSANCE & STOCKAGE',
          value: `${m.totalPowerMw.toFixed(1).replace('.', ',')} MW`,
          sub: `${m.totalCapacityMwh.toFixed(2).replace('.', ',')} MWh (${m.nbSites} sites)`,
          detail: `${m.nbArmoires} armoires × 125 kW / site (2h)`,
          color: 'blue',
        },
        {
          label: 'CA BRUT / CORRIGÉ AN 1',
          value: fmtEur(m.caCorrigeAn1),
          sub: `Brut : ${fmtEur(m.caBrutAn1)}`,
          detail: 'Clean Horizon Central (88% × 98%)',
          color: 'indigo',
        },
        {
          label: 'EBITDA NET AN 1',
          value: fmtEur(m.ebitdaAn1),
          sub: `Marge opérationnelle : ${m.margeEbitdaAn1.toFixed(1).replace('.', ',')}%`,
          detail: `Loyer ${fmtInt(m.loyerAn1Total)} €/an + TURPE 7 + Agrég. 12%`,
          color: 'emerald',
        },
        {
          label: 'CAPEX CONSOLIDÉ',
          value: fmtEur(m.capexTotal),
          sub: `${fmtInt(m.capexUnit)} € / site clé en main`,
          detail: `Dette ${fmtEur(m.detteInitiale)} • FP ${fmtEur(m.fondsPropres)}`,
          color: 'teal',
        },
        {
          label: 'DSCR MIN / MOYEN',
          value: `${m.dscrMin.toFixed(2).replace('.', ',')}x / ${m.dscrMoyen.toFixed(2).replace('.', ',')}x`,
          sub: `LLCR ${m.llcr.toFixed(2).replace('.', ',')}x • PLCR ${m.plcr.toFixed(2).replace('.', ',')}x • ICR ${m.icrMin.toFixed(2).replace('.', ',')}x`,
          detail: `Prêt ${m.loanYears} ans @ ${m.allInRatePct.toFixed(2).replace('.', ',')}% (${m.compliantLoanYears}/${m.loanYears} ans ≥ 1,20x)`,
          color: 'purple',
        },
      ];
    }
    return [];
  }, [teaser.financialKpis, isPv, isBess, bessModel, powerRatio, displaySitesCount]);

  // Dynamic Revenue Architecture
  const dynamicRevenueArchitecture = useMemo(() => {
    if (isPv) {
      const caVal = Math.round(569527 * powerRatio);
      return {
        total: fmtEur(caVal),
        totalLabel: "CA annuel brut garanti An 1 (Tarif S21 à 0.0820 €/kWh)",
        sources: [
          {
            name: "Tarif d'Achat Garanti CRE S21 (0.0820 €/kWh indexé +0.6%/an)",
            value: `${new Intl.NumberFormat('fr-FR').format(caVal)} €`,
            pct: '100%',
            color: '#f59e0b',
          },
        ],
      };
    } else if (isBess && bessModel) {
      const m = bessModel;
      const fmtInt = (n) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} €`;
      return {
        total: fmtEur(m.caBrutAn1),
        totalLabel: `CA brut Clean Horizon An 1 (Corrigé : ${fmtEur(m.caCorrigeAn1)})`,
        cycleLabel: `Clean Horizon Central • 1 cycle/j • ${m.totalCapacityMwh.toFixed(2).replace('.', ',')} MWh`,
        sources: m.pillarsAn1.map((p) => ({
          name: p.name,
          value: fmtInt(p.value),
          pct: `${p.pct} (An 1) • ${p.pct20y} (moy. 20 ans)`,
          color: p.color,
        })),
      };
    }
    return null;
  }, [isPv, isBess, bessModel, powerRatio]);

  // Dynamic Station Specs
  const dynamicStationSpecs = useMemo(() => {
    if (isPv) return teaser.stationSpecs || [];
    if (isBess && bessModel) {
      const m = bessModel;
      const fmtInt = (n) => new Intl.NumberFormat('fr-FR').format(Math.round(n));
      return [
        { label: 'Typologie & Raccordement', value: `BESS Stand-Alone • ${m.raccordement}` },
        { label: 'Nombre de sites sécurisés', value: `${m.nbSites} sites (${creZoneSitesCount}/${m.nbSites} en poche CRE 2025-227)` },
        { label: 'Puissance unitaire / globale', value: `${m.powerKw === 1000 ? '1 MW (1 000 kW)' : '500 kW BT (2 × 250 kVA)'} / site → ${m.totalPowerMw.toFixed(1).replace('.', ',')} MW` },
        { label: 'Capacité stockage (2h)', value: `${fmtInt(m.capacityKwh)} kWh / site → ${m.totalCapacityMwh.toFixed(2).replace('.', ',')} MWh` },
        { label: 'Architecture matérielle', value: m.architecture },
        { label: 'Loyer foncier bailleur (20 ans)', value: `${fmtInt(m.loyerAn1Unit)} €/an/site (${fmtInt(m.loyerAn1Total)} €/an An 1, +1,5%/an)` },
        {
          label: 'CAPEX Consolidé (Compte Tiers)',
          value: m.capexBreakdown
            ? `${fmtInt(m.capexUnit)} €/site (Orig. 17,5 k€ + Mat./Trav. 161,5 k€ + Enedis BT 25 k€) → ${fmtEur(m.capexTotal)}`
            : `${fmtInt(m.capexUnit)} €/site (${fmtEur(m.capexTotal)} consolidé)`,
        },
        { label: 'Financement Dette Senior', value: `${m.debtSharePct}% Dette (${fmtEur(m.detteInitiale)}) • ${m.loanYears} ans @ ${m.allInRatePct.toFixed(2).replace('.', ',')}%` },
        { label: 'Hypothèses Clean Horizon', value: '1 cycle/j • Rend. 88% • Dispo 98% • Dégr. 1,37%/an • Agrég. 12%' },
        { label: 'Régime Réseau TURPE 7', value: `Bonus Stockage CRE 2025-227 (Gain +${fmtInt(m.turpeGainAn1)} €/an)` },
      ];
    }
    return teaser.stationSpecs || [];
  }, [isPv, isBess, bessModel, teaser.stationSpecs]);

  // Selection handlers
  const handleToggleSiteSelect = (siteId) => {
    setSelectedSiteIds((prev) =>
      prev.includes(siteId) ? prev.filter((i) => i !== siteId) : [...prev, siteId]
    );
  };
  const handleSelectAll = (ids) => setSelectedSiteIds(ids);
  const handleClearSelection = () => setSelectedSiteIds([]);

  // Prepare donut chart data
  const donutData = useMemo(() => {
    return (dynamicRevenueArchitecture?.sources || []).map((s) => ({
      name: s.name,
      value: parseFloat(s.value.replace(/[^\d]/g, '')) || 1,
      fill: s.color,
      displayValue: s.value,
      pct: s.pct,
    }));
  }, [dynamicRevenueArchitecture]);

  // Dynamic TURPE 7 Comparison (BESS FARADAY & EDISON)
  const dynamicTurpeComparison = useMemo(() => {
    if (isPv) return null;
    if (isBess && bessModel) {
      const m = bessModel;
      const fmtInt = (n) => new Intl.NumberFormat('fr-FR').format(Math.round(n));
      const reductionPct = Math.round((m.turpeGainAn1 / m.turpeSansBonusTotal) * 100);
      return {
        rows: [
          {
            component: 'Composante Soutirage (CS) — Énergie réinjectée',
            oldRegime: 'Facturation pleine sur 100 % des flux soutirés',
            newRegime: 'Exonération CRE 2025-227 sur énergie restituée (pertes 12 % seules taxées)',
            gain: `+${fmtInt(m.turpeGainAn1 * 0.62)} € / an`,
          },
          {
            component: 'Bonus Stockage Zones Signal-Prix (CRE 2025-227)',
            oldRegime: m.powerKw === 1000 ? 'Tarification HTA1 uniforme sans signal-prix' : 'Tarification BT C4 standard (11 058 €/site)',
            newRegime: `${m.powerKw === 1000 ? 'Abattement HTA' : 'Bonus CRE BT C4 (8 420 €/site)'} (${creZoneSitesCount}/${m.nbSites} sites en poche CRE)`,
            gain: `+${fmtInt(m.turpeGainAn1 * 0.38)} € / an`,
          },
        ],
        total: {
          label: `TOTAL FACTURE TURPE 7 (${m.nbSites} SITES • ${m.powerKw === 1000 ? '1 MW HTA' : '500 kW BT'})`,
          oldTotal: `${fmtInt(m.turpeSansBonusTotal)} € / an`,
          newTotal: `${fmtInt(m.turpeAn1Total)} € / an (-${reductionPct}%)`,
          gain: `+${fmtInt(m.turpeGainAn1)} € / an`,
        },
        consolidatedGain: `Gain TURPE 7 Consolidé : +${fmtInt(m.turpeGainAn1)} € / an net`,
      };
    }
    return null;
  }, [isPv, isBess, bessModel, creZoneSitesCount]);

  // Dynamic Financial Projection (20 years)
  const dynamicFinancialProjection = useMemo(() => {
    if (isBess && bessModel) {
      return bessModel.rows.map((r) => ({
        year: r.year,
        ca: r.ca,
        ebitda: r.ebitda,
        cashflow: r.cashflow,
        dette: r.dette,
      }));
    }
    return (teaser.financialProjection || []).map((row) => ({
      year: row.year,
      ca: Math.round(row.ca * powerRatio),
      ebitda: Math.round(row.ebitda * powerRatio),
      cashflow: Math.round(row.cashflow * powerRatio),
    }));
  }, [isBess, bessModel, teaser.financialProjection, powerRatio]);

  // Dynamic Cumulative KPIs
  const dynamicCumulativeKpis = useMemo(() => {
    if (isPv) {
      return [
        { label: 'CA BRUT CUMULÉ 20 ANS', value: fmtEur(11550000 * powerRatio), sub: 'Indexation tarif S21 +0.6%/an' },
        { label: 'EBITDA NET CUMULÉ 20 ANS', value: fmtEur(9470000 * powerRatio), sub: 'Marge opérationnelle ~82% avec MRA' },
        { label: 'TRÉSORERIE NETTE CUMULÉE 20 ANS', value: fmtEur(3350000 * powerRatio), sub: 'Post service dette senior (3,35 M€)' },
      ];
    } else if (isBess && bessModel) {
      const t = bessModel.totals20y;
      return [
        {
          label: 'REVENUS CORRIGÉS CUMULÉS (20 ANS)',
          value: fmtEur(t.caCorrige),
          sub: `Clean Horizon Central (2027-2046 • ${bessModel.powerKw === 1000 ? '1 MW' : '500 kW'}/site)`,
        },
        {
          label: 'EBITDA NET CUMULÉ (20 ANS)',
          value: fmtEur(t.ebitda),
          sub: `Marge moyenne ${(t.ebitda / Math.max(1, t.caCorrige) * 100).toFixed(1).replace('.', ',')}% • Résultat net : ${fmtEur(t.resultatNet)}`,
        },
        {
          label: 'CASH-FLOW NET CUMULÉ (20 ANS)',
          value: fmtEur(t.cashflow),
          sub: `Dont ${fmtEur(t.tresoreriePostPret)} générés sur les ${bessModel.postLoanYears} ans post-prêt`,
        },
      ];
    }
    return [];
  }, [isPv, isBess, bessModel, powerRatio]);

  // Differentiated borders and backgrounds for KPI cards
  const kpiCardStyles = [
    { bg: 'bg-blue-50/80', border: 'border-2 border-blue-200 border-l-4 border-l-blue-600', textVal: 'text-blue-900' },
    { bg: 'bg-emerald-50/80', border: 'border-2 border-emerald-200 border-l-4 border-l-emerald-600', textVal: 'text-emerald-900' },
    { bg: 'bg-amber-50/80', border: 'border-2 border-amber-200 border-l-4 border-l-amber-600', textVal: 'text-amber-900' },
    { bg: 'bg-indigo-50/80', border: 'border-2 border-indigo-200 border-l-4 border-l-indigo-600', textVal: 'text-indigo-900' },
    { bg: 'bg-teal-50/80', border: 'border-2 border-teal-200 border-l-4 border-l-teal-600', textVal: 'text-teal-900' },
    { bg: 'bg-purple-50/80', border: 'border-2 border-purple-200 border-l-4 border-l-purple-600', textVal: 'text-purple-900' },
  ];

  // Differentiated borders and icon styles for 4 Pillars
  const pillarStyles = [
    { border: 'border-2 border-blue-200 hover:border-blue-400', iconBg: 'bg-blue-100 text-blue-700', bullet: 'bg-blue-600', tag: 'text-blue-700 bg-blue-50 border-blue-200' },
    { border: 'border-2 border-emerald-200 hover:border-emerald-400', iconBg: 'bg-emerald-100 text-emerald-700', bullet: 'bg-emerald-600', tag: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
    { border: 'border-2 border-amber-200 hover:border-amber-400', iconBg: 'bg-amber-100 text-amber-700', bullet: 'bg-amber-600', tag: 'text-amber-700 bg-amber-50 border-amber-200' },
    { border: 'border-2 border-indigo-200 hover:border-indigo-400', iconBg: 'bg-indigo-100 text-indigo-700', bullet: 'bg-indigo-600', tag: 'text-indigo-700 bg-indigo-50 border-indigo-200' },
  ];

  if (!portfolio) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center p-6 space-y-4">
        <h2 className="text-2xl font-black text-[#0b192c]">Portefeuille introuvable</h2>
        <button
          onClick={() => navigate('/investisseurs/dashboard')}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
        >
          Retour au tableau de bord
        </button>
      </div>
    );
  }

  if (!hasAccess) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center p-6 space-y-4 text-center">
        <div className="w-14 h-14 rounded-2xl bg-amber-100 border border-amber-200 flex items-center justify-center text-amber-700">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-2xl font-black text-[#0b192c]">Accès restreint à ce portefeuille</h2>
        <p className="text-xs text-slate-600 max-w-md">
          Votre compte investisseur n&apos;est actuellement pas habilité à consulter le portefeuille <strong>{portfolio.name}</strong>. Contactez Yann BARBERIS pour activer vos droits d&apos;accès.
        </p>
        <button
          onClick={() => navigate('/investisseurs/dashboard')}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
        >
          Retour au tableau de bord
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex selection:bg-blue-600 selection:text-white">
      {/* Vertical Sidebar */}
      <InvestorSidebar
        activePage={portfolioKey}
        onOpenCreateOffer={() => setIsOfferModalOpen(true)}
        onOpenNda={() => setIsNdaModalOpen(true)}
        onOpenContact={() => setIsContactModalOpen(true)}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
      />

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-72 flex flex-col min-w-0">
        {/* Sticky Header with branding on left & user profile / notifs on right */}
        <InvestorHeader
          onToggleMobileMenu={() => setIsMobileSidebarOpen(true)}
          showBackToDashboard={true}
          pageTitle={`ENR COURTAGE M&A • PORTEFEUILLE CONSOLIDÉ ${isPv ? 'PV' : 'BESS'} ${displayPower}`}
          onOpenNda={() => setIsNdaModalOpen(true)}
          onNavigateNotif={(notif) => {
            const targetTab =
              notif?.linkTab ||
              (notif?.type === 'registration_request'
                ? 'requests'
                : notif?.type === 'offer' || notif?.type === 'counter_proposal'
                ? 'offers'
                : 'messages');
            navigate(`/investisseurs/dashboard?adminTab=${targetTab}`);
          }}
        />

        {/* MAIN SCROLLABLE CONTENT */}
        <main className="flex-grow overflow-y-auto">
          <div className="max-w-7xl mx-auto px-4 sm:px-12 pt-5 empty:hidden">
            <AdminPendingRequestsBanner
              className="mb-0"
              onOpenRequestsTab={() => navigate('/investisseurs/dashboard?adminTab=requests')}
            />
          </div>

          {/* ============================================================= */}
          {/* SECTION 1 — HERO PORTEFEUILLE                                 */}
          {/* ============================================================= */}
          <section className="relative bg-white border-b border-slate-200 px-4 sm:px-12 py-10 sm:py-14">
            <div className="max-w-7xl mx-auto flex flex-col lg:flex-row items-start justify-between gap-8">
              {/* Left: Title, Description & Action Button */}
              <div className="space-y-6 max-w-2xl flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border shadow-2xs bg-slate-50 text-slate-700 border-slate-200">
                    {isPv ? (
                      <Sun className="w-3.5 h-3.5 text-amber-500" />
                    ) : (
                      <Battery className="w-3.5 h-3.5 text-cyan-600" />
                    )}
                    <span>ENR COURTAGE M&A • PORTEFEUILLE CONSOLIDÉ {isPv ? 'PV' : 'BESS'}</span>
                  </div>
                  <h1 className="text-3xl sm:text-5xl font-black text-[#0b192c] tracking-tight">
                    PORTEFEUILLE{' '}
                    <span className={isPv ? 'text-amber-600' : (isEdison ? 'text-indigo-600' : 'text-cyan-600')}>
                      {portfolioDisplayName}
                    </span>
                  </h1>
                  <p className="text-slate-600 text-sm leading-relaxed font-medium">
                    {portfolio.description}
                    {portfolio.descriptionShort && (
                      <span className="block mt-2 text-slate-500 text-xs font-normal leading-relaxed">{portfolio.descriptionShort}</span>
                    )}
                  </p>
                </div>

                <div className="pt-2">
                  <button
                    onClick={() => {
                      setSelectedSiteIds([]);
                      setIsOfferModalOpen(true);
                    }}
                    className={`px-5 py-3 rounded-2xl font-black text-xs uppercase tracking-wider transition flex items-center gap-2 cursor-pointer shadow-md active:scale-95 text-white ${
                      isPv
                        ? 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 shadow-amber-600/20'
                        : 'bg-gradient-to-r from-cyan-600 via-blue-600 to-indigo-600 hover:from-cyan-700 hover:to-indigo-700 shadow-blue-600/20'
                    }`}
                  >
                    <Coins className="w-4 h-4" />
                    <span>+ Déposer une offre d&apos;Acquisition</span>
                  </button>
                </div>
              </div>

              {/* Right: Volume Consolidé Gradient Card + CTAs */}
              <div className="w-full lg:w-auto min-w-[290px]">
                <div className={`rounded-3xl p-6 sm:p-7 shadow-lg space-y-4 text-white ${
                  isPv
                    ? 'bg-gradient-to-br from-amber-600 via-orange-600 to-amber-700 shadow-amber-500/20'
                    : 'bg-gradient-to-br from-blue-700 via-indigo-700 to-cyan-600 shadow-blue-500/20'
                }`}>
                  <div className="text-center">
                    <div className="text-[11px] text-white/85 uppercase tracking-wider font-extrabold">
                      Volume Consolidé
                    </div>
                    <div className="text-4xl sm:text-5xl font-black text-white mt-1 tracking-tight">
                      {displayPower}
                    </div>
                    <div className="text-xs text-white/90 font-medium mt-1">
                      {displayPowerSub}
                    </div>
                  </div>

                  <a
                    href="#sites"
                    className="block w-full text-center py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-black text-xs uppercase tracking-wider transition shadow-xs"
                  >
                    Consulter les {isPv ? `${displaySitesCount} Centrales` : `${displaySitesCount} Sites`}
                  </a>
                  <a
                    href="#carte"
                    className="block w-full text-center py-2 rounded-xl bg-white/20 hover:bg-white/30 text-white font-bold text-xs transition backdrop-blur-xs"
                  >
                    Carte des Implantations
                  </a>
                </div>
              </div>
            </div>
          </section>

          {/* ============================================================= */}
          {/* SECTION 1b — SÉLECTEUR INTERACTIF 500 kW BT vs 1 MW HTA       */}
          {/* ============================================================= */}
          {isBess && bessModel && (() => {
            const pSet = portfolioSettings?.[portfolioKey] || {};
            const capex500KwUnit = pSet.capex500kW ?? 204000;
            const capex1MwUnit = pSet.capex1MW ?? 318300;
            const loyer500KwUnit = pSet.loyer500kW ?? 2000;
            const loyer1MwUnit = pSet.loyer1MW ?? 4000;
            const nSites = Math.max(1, displaySitesCount || (isEdison ? 20 : 26));
            const mw500 = (nSites * 0.5).toFixed(1).replace('.', ',');
            const mwh500 = (nSites * 1.044).toFixed(2).replace('.', ',');
            const capex500Total = ((nSites * capex500KwUnit) / 1_000_000).toFixed(2).replace('.', ',');
            const loyer500TotalK = Math.round((nSites * loyer500KwUnit) / 1000);
            const mw1 = (nSites * 1.0).toFixed(1).replace('.', ',');
            const mwh1 = (nSites * 2.088).toFixed(2).replace('.', ',');
            const capex1Total = ((nSites * capex1MwUnit) / 1_000_000).toFixed(2).replace('.', ',');
            const loyer1TotalK = Math.round((nSites * loyer1MwUnit) / 1000);
            const fmtInt = (v) => new Intl.NumberFormat('fr-FR').format(Math.round(v));

            return (
              <section className="bg-gradient-to-r from-slate-900 via-[#0b192c] to-indigo-950 border-b border-slate-800 px-4 sm:px-12 py-6">
                <div className="max-w-7xl mx-auto space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/30 flex items-center justify-center text-cyan-300">
                        <SlidersHorizontal className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-[10px] font-black uppercase tracking-widest text-cyan-300">
                          SIMULATION DYNAMIQUE DE PUISSANCE • PORTEFEUILLE {portfolioDisplayName} • DETTE SENIOR 80/20
                        </div>
                        <h2 className="text-sm sm:text-base font-black text-white">
                          Choisissez la configuration unitaire par site (recalcul instantané du Business Plan Clean Horizon 20 ans)
                        </h2>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                      Modèle Clean Horizon • Scénario Central 2027-2046
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {/* OPTION 1 (RÉFÉRENCE) : 500 kW BT (2 × 250 kVA) / SITE */}
                    <button
                      type="button"
                      onClick={() => setBessPowerKw(500)}
                      className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-start justify-between gap-3 ${
                        bessPowerKw === 500
                          ? 'bg-cyan-500/15 border-cyan-400 shadow-lg shadow-cyan-500/15 ring-2 ring-cyan-400/30'
                          : 'bg-white/5 border-white/10 hover:bg-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                            bessPowerKw === 500 ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-slate-300'
                          }`}>
                            Option 1 — Référence (BT)
                          </span>
                          <span className="text-sm sm:text-base font-black text-white">
                            Configuration 500 kW BT / site
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 font-medium">
                          {mw500} MW total • {mwh500} MWh (4 armoires CESC Mercury 261) • 2 × 250 kVA • Loyer {fmtInt(loyer500KwUnit)} €/an ({loyer500TotalK} k€/an)
                        </p>
                        <p className="text-[11px] text-cyan-300 font-bold">
                          CAPEX Consolidé : {fmtInt(capex500KwUnit)} €/site ({capex500Total} M€ sur {nSites} sites)
                        </p>
                      </div>
                      <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-1 ${
                        bessPowerKw === 500 ? 'border-cyan-400 bg-cyan-400 text-slate-950' : 'border-slate-500'
                      }`}>
                        {bessPowerKw === 500 && <CheckCircle2 className="w-3.5 h-3.5" />}
                      </div>
                    </button>

                    {/* OPTION 2 (EXTENSION HTA) : 1 MW HTA 20 kV / SITE */}
                    <button
                      type="button"
                      onClick={() => setBessPowerKw(1000)}
                      className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-start justify-between gap-3 ${
                        bessPowerKw === 1000
                          ? 'bg-indigo-500/20 border-indigo-400 shadow-lg shadow-indigo-500/20 ring-2 ring-indigo-400/30'
                          : 'bg-white/5 border-white/10 hover:bg-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                            bessPowerKw === 1000 ? 'bg-indigo-400 text-slate-950' : 'bg-white/10 text-slate-300'
                          }`}>
                            Option 2 — Extension HTA 20 kV
                          </span>
                          <span className="text-sm sm:text-base font-black text-white">
                            Configuration 1 MW HTA / site
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 font-medium">
                          {mw1} MW total • {mwh1} MWh (8 armoires BESS / site) • Loyer {fmtInt(loyer1MwUnit)} €/an/site ({loyer1TotalK} k€/an)
                        </p>
                        <p className="text-[11px] text-indigo-300 font-bold">
                          CAPEX Consolidé : {fmtInt(capex1MwUnit)} €/site ({capex1Total} M€ sur {nSites} sites)
                        </p>
                      </div>
                      <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-1 ${
                        bessPowerKw === 1000 ? 'border-indigo-400 bg-indigo-400 text-slate-950' : 'border-slate-500'
                      }`}>
                        {bessPowerKw === 1000 && <CheckCircle2 className="w-3.5 h-3.5" />}
                      </div>
                    </button>
                  </div>
                </div>
              </section>
            );
          })()}

          {/* ============================================================= */}
          {/* SECTION 2 — KPIs FINANCIERS                                   */}
          {/* ============================================================= */}
          {dynamicFinancialKpis && dynamicFinancialKpis.length > 0 && (
            <section className="bg-slate-50 px-4 sm:px-12 py-10 border-b border-slate-200">
              <div className="max-w-7xl mx-auto space-y-6">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[11px] text-blue-700 uppercase tracking-widest font-black">
                      MÉTRIQUES FINANCIÈRES CLÉS
                    </div>
                    <h2 className="text-xl sm:text-2xl font-black text-[#0b192c] mt-1 tracking-tight">
                      Rentabilité d'Actif Hors Norme & Bancabilité Immédiate
                    </h2>
                  </div>
                  <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 font-medium">
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 shadow-2xs">
                      {isPv
                        ? 'Audit certifié au 30 septembre 2026'
                        : `Clean Horizon 20 ans • ${portfolioDisplayName} (${bessPowerKw === 1000 ? '1 MW HTA' : '500 kW BT'}/site)`}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
                  {dynamicFinancialKpis.map((kpi, idx) => {
                    const style = kpiCardStyles[idx % kpiCardStyles.length];
                    return (
                      <div
                        key={idx}
                        className={`${style.bg} ${style.border} rounded-2xl p-4 space-y-1 shadow-2xs hover:shadow-sm transition`}
                      >
                        <div className="text-[10px] text-slate-600 uppercase tracking-wider font-extrabold">
                          {kpi.label}
                        </div>
                        <div className={`text-2xl font-black ${style.textVal} tracking-tight`}>
                          {kpi.value}
                        </div>
                        <div className="text-[11px] text-slate-700 font-bold">{kpi.sub}</div>
                        <div className="text-[10px] text-slate-500 font-medium leading-tight">{kpi.detail}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* ============================================================= */}
          {/* SECTION 3 — 4 PILIERS FONDATEURS                              */}
          {/* ============================================================= */}
          {teaser.pillars && teaser.pillars.length > 0 && (
            <section className="bg-white px-4 sm:px-12 py-10 border-b border-slate-200">
              <div className="max-w-7xl mx-auto space-y-6">
                <div>
                  <div className="text-[11px] text-blue-700 uppercase tracking-widest font-black">
                    THÈSE D'INVESTISSEMENT
                  </div>
                  <h2 className="text-xl sm:text-2xl font-black text-[#0b192c] mt-1 tracking-tight">
                    Les {teaser.pillars.length} Piliers Fondateurs de {portfolioDisplayName}
                  </h2>
                </div>

                <div className={`grid grid-cols-1 sm:grid-cols-2 ${teaser.pillars.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} gap-4`}>
                  {teaser.pillars.map((pillar, idx) => {
                    const PillarIcon = pillarIconMap[pillar.icon] || CheckCircle2;
                    const style = pillarStyles[idx % pillarStyles.length];
                    return (
                      <div
                        key={idx}
                        className={`bg-white ${style.border} rounded-2xl p-5 space-y-3 shadow-2xs hover:shadow-md transition flex flex-col justify-between`}
                      >
                        <div className="space-y-3">
                          <div className={`w-10 h-10 rounded-xl ${style.iconBg} flex items-center justify-center font-bold`}>
                            <PillarIcon className="w-5 h-5" />
                          </div>
                          <h3 className="font-black text-slate-900 text-sm leading-snug">{pillar.title}</h3>
                          <ul className="space-y-1.5">
                            {pillar.items.map((item, i) => (
                              <li key={i} className="text-xs text-slate-700 leading-relaxed flex items-start gap-2 font-medium">
                                <span className={`mt-1.5 w-1.5 h-1.5 rounded-full ${style.bullet} shrink-0`} />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                        {pillar.bottomStat && (
                          <div className={`text-[10px] font-bold flex items-center gap-1.5 pt-2 border-t border-slate-100 ${style.tag}`}>
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>{pillar.bottomStat.label}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* ============================================================= */}
          {/* SECTION 3b — 24 HEURES DANS LA VIE D'UNE BATTERIE (BESS only) */}
          {/* ============================================================= */}
          {!isPv && (
            <section className="bg-slate-50 px-4 sm:px-12 pt-8 pb-2">
              <div className="max-w-7xl mx-auto">
                <Bess24hInteractiveTimeline key={portfolioKey} defaultHour={0} autoPlay={true} />
              </div>
            </section>
          )}

          {/* ============================================================= */}
          {/* SECTION 4 — ARCHITECTURE DES REVENUS + STATION SPECS          */}
          {/* ============================================================= */}
          {dynamicRevenueArchitecture && (
            <section className="bg-slate-50 px-4 sm:px-12 py-10 border-b border-slate-200">
              <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Left: Revenue Donut */}
                <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 space-y-4 shadow-sm">
                  <div>
                    <div className="text-[11px] text-blue-700 uppercase tracking-widest font-black">
                      ARCHITECTURE DES REVENUS {!isPv ? '(CLEAN HORIZON)' : ''}
                    </div>
                    <h3 className="text-lg font-black text-[#0b192c] mt-1">
                      {!isPv
                        ? `4 Piliers de Revenus Clean Horizon (${dynamicRevenueArchitecture.total} brut An 1)`
                        : (<>Revenus Sécurisés par Appel d&apos;Offres Simplifié<br /><span className="text-blue-700">({dynamicRevenueArchitecture.total} / an)</span></>)}
                    </h3>
                    {dynamicRevenueArchitecture.cycleLabel && (
                      <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-bold mt-1.5 inline-block">
                        {dynamicRevenueArchitecture.cycleLabel}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-6 pt-2">
                    {/* Donut Chart */}
                    <div className="w-48 h-48 relative shrink-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={donutData}
                            cx="50%"
                            cy="50%"
                            innerRadius={55}
                            outerRadius={80}
                            paddingAngle={3}
                            dataKey="value"
                            stroke="none"
                          >
                            {donutData.map((entry, i) => (
                              <Cell key={i} fill={entry.fill} />
                            ))}
                          </Pie>
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                        <div className="text-[10px] text-slate-500 uppercase font-black">CA Total / an</div>
                        <div className="text-xl font-black text-blue-700">{dynamicRevenueArchitecture.total}</div>
                      </div>
                    </div>

                    {/* Revenue Sources */}
                    <div className="flex-1 space-y-4 w-full">
                      {dynamicRevenueArchitecture.sources.map((src, i) => (
                        <div key={i} className="flex items-start gap-3">
                          <span className="w-3 h-3 rounded-full shrink-0 mt-1 shadow-2xs" style={{ backgroundColor: src.color }} />
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-black text-slate-900 mb-0.5">{src.value}</div>
                            <div className="text-xs text-slate-800 font-bold">{src.name}</div>
                            <div className="text-[11px] text-slate-500 font-medium">{src.pct} du CA</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                </div>

                {/* Right: Station Specs */}
                {dynamicStationSpecs && dynamicStationSpecs.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 space-y-4 shadow-sm">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-[11px] text-blue-700 uppercase tracking-widest font-black">
                          {isPv ? 'INGÉNIERIE & FONCIER' : 'SPÉCIFICATIONS TECHNIQUES BESS'}
                        </div>
                        <h3 className="text-lg font-black text-[#0b192c] mt-1">
                          {isPv
                            ? 'Spécifications de la Toiture Type'
                            : `Station Type ${portfolioDisplayName} — ${bessPowerKw === 1000 ? '1 MW HTA / 2 088 kWh' : '500 kW BT (2×250 kVA) / 1 044 kWh'}`}
                        </h3>
                      </div>
                    </div>

                    <div className="space-y-0 divide-y divide-slate-100 pt-1">
                      {dynamicStationSpecs.map((spec, i) => (
                        <div key={i} className="flex items-start justify-between py-2.5 gap-4">
                          <span className="text-xs text-slate-600 font-medium shrink-0">{spec.label}</span>
                          <span className="text-xs text-slate-900 font-bold text-right">{spec.value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* ============================================================= */}
          {/* SECTION 4b — CHRONOMÉTRIE DU DOUBLE CYCLE (BESS only)         */}
          {/* ============================================================= */}
          {!isPv && teaser.cycleTimeline && teaser.cycleTimeline.length > 0 && (
            <section className="bg-white px-4 sm:px-12 py-8 border-b border-slate-200">
              <div className="max-w-7xl mx-auto">
                <div className="bg-slate-50 border border-slate-200 rounded-3xl p-6 shadow-2xs">
                  <div className="text-[11px] text-blue-700 uppercase tracking-widest font-black mb-4">
                    CHRONOMÉTRIE DU DOUBLE CYCLE QUOTIDIEN
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                    {teaser.cycleTimeline.map((phase, i) => (
                      <div
                        key={i}
                        className={`rounded-2xl p-4 border ${
                          phase.color === 'cyan'
                            ? 'bg-blue-50/80 border-blue-200 text-blue-950'
                            : 'bg-amber-50/80 border-amber-200 text-amber-950'
                        }`}
                      >
                        <div className={`text-xs font-black ${
                          phase.color === 'cyan' ? 'text-blue-800' : 'text-amber-800'
                        }`}>
                          {phase.label}
                        </div>
                        <div className="text-[11px] text-slate-600 font-mono font-bold mt-1.5">{phase.time}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* ============================================================= */}
          {/* SECTION 5 — CARTE INTERACTIVE                                 */}
          {/* ============================================================= */}
          <section id="carte" className="bg-slate-50 px-4 sm:px-12 py-10 border-b border-slate-200">
            <div className="max-w-7xl mx-auto space-y-4">
              <div>
                <div className="text-[11px] text-blue-700 uppercase tracking-widest font-black flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5" />
                  CARTOGRAPHIE & IMPLANTATIONS GÉORÉFÉRENCÉES
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-[#0b192c] mt-1 tracking-tight">
                  Maillage Territorial des {isPv ? `${displaySitesCount} Centrales PV` : `${totalStations} Sites BESS`} ({isEdison ? 'Grand Sud-Ouest & Territoires France' : 'Nouvelle-Aquitaine & Occitanie'})
                </h2>
              </div>

              <div className="rounded-3xl overflow-hidden border border-slate-200 shadow-sm bg-white p-2">
                <InteractiveMap
                  pvSites={isPv ? displaySites : []}
                  bessSites={!isPv ? displaySites : []}
                  darkTheme={false}
                />
              </div>
            </div>
          </section>

          {/* ============================================================= */}
          {/* SECTION 6 — TABLEAU DES SITES (Light Theme)                   */}
          {/* ============================================================= */}
          <section id="sites" className="bg-white px-4 sm:px-12 py-10 border-b border-slate-200">
            <div className="max-w-7xl mx-auto space-y-4">
              <TeaserSitesTable
                sites={tableSites}
                portfolio={portfolio}
                selectedSiteIds={selectedSiteIds}
                onToggleSiteSelect={handleToggleSiteSelect}
                onSelectAll={handleSelectAll}
                onClearSelection={handleClearSelection}
                onOpenOfferModal={() => setIsOfferModalOpen(true)}
              />
            </div>
          </section>

          {/* ============================================================= */}
          {/* SECTION 7 — COMPARATIF TURPE (BESS ONLY)                     */}
          {/* ============================================================= */}
          {!isPv && dynamicTurpeComparison && (
            <section className="bg-slate-50 px-4 sm:px-12 py-10 border-b border-slate-200">
              <div className="max-w-7xl mx-auto space-y-4">
                <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 shadow-sm space-y-5">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div>
                      <div className="text-[11px] text-blue-700 uppercase tracking-widest font-black">
                        LE LEVIER RÉGLEMENTAIRE CLÉ DU DÉVELOPPEMENT
                      </div>
                      <h3 className="text-lg font-black text-[#0b192c] mt-1">
                        Comparatif Analytique : Ancien Régime vs Régime TURPE 7 Délibéré CRE 2025-227
                      </h3>
                    </div>
                    <div className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black shadow-2xs">
                      {dynamicTurpeComparison.consolidatedGain}
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                    <table className="w-full text-left text-xs">
                      <thead className="text-[10px] uppercase tracking-wider text-slate-700 border-b border-slate-200 bg-slate-100/90 font-black">
                        <tr>
                          <th className="py-3 px-4">Composante Tarifaire/Réseau</th>
                          <th className="py-3 px-4">{isPv ? 'Ancien Guichet' : 'Ancien Régime (Double Réfactu.)'}</th>
                          <th className="py-3 px-4 text-emerald-800">
                            {isPv ? 'Régime S21 CRE Actuel' : 'Régime TURPE 7 (CRE 2025-227)'}
                          </th>
                          <th className="py-3 px-4 text-right">Gain Annuel Consolidé</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {dynamicTurpeComparison.rows.map((row, i) => (
                          <tr key={i} className="hover:bg-slate-50 transition">
                            <td className="py-3 px-4 text-slate-900 font-bold">{row.component}</td>
                            <td className="py-3 px-4 text-slate-500 font-medium">{row.oldRegime}</td>
                            <td className="py-3 px-4 text-emerald-700 font-bold">{row.newRegime}</td>
                            <td className="py-3 px-4 text-right text-emerald-700 font-black whitespace-nowrap">{row.gain}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-bold text-slate-900">
                        <tr>
                          <td className="py-3.5 px-4 font-black uppercase tracking-wider">{dynamicTurpeComparison.total.label}</td>
                          <td className="py-3.5 px-4 text-rose-700 font-mono font-bold">{dynamicTurpeComparison.total.oldTotal}</td>
                          <td className="py-3.5 px-4 text-emerald-800 font-mono font-bold">{dynamicTurpeComparison.total.newTotal}</td>
                          <td className="py-3.5 px-4 text-right">
                            <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 font-black text-xs border border-emerald-200">
                              {dynamicTurpeComparison.total.gain}
                            </span>
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* ============================================================= */}
          {/* SECTION 8 — TRAJECTOIRE FINANCIÈRE 15 ANS                     */}
          {/* ============================================================= */}
          {dynamicFinancialProjection && dynamicFinancialProjection.length > 0 && (
            <section className="bg-white px-4 sm:px-12 py-10 border-b border-slate-200">
              <div className="max-w-7xl mx-auto space-y-6">
                <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 shadow-sm space-y-5">
                  <div>
                    <div className="text-[11px] text-emerald-700 uppercase tracking-widest font-black flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      BUSINESS PLAN AUDITÉ
                    </div>
                    <h3 className="text-lg font-black text-[#0b192c] mt-1">
                      Trajectoire Financière Consolidée sur 20 Ans ({isPv ? '2026 à 2045' : '2027 à 2046 — Clean Horizon'})
                    </h3>
                  </div>

                  <div className="h-[350px] w-full pt-4">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={dynamicFinancialProjection} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis
                          dataKey="year"
                          tick={{ fill: '#475569', fontSize: 11, fontWeight: 'bold' }}
                          axisLine={{ stroke: '#cbd5e1' }}
                          tickLine={{ stroke: '#cbd5e1' }}
                        />
                        <YAxis
                          tick={{ fill: '#475569', fontSize: 11, fontWeight: 'bold' }}
                          axisLine={{ stroke: '#cbd5e1' }}
                          tickLine={{ stroke: '#cbd5e1' }}
                          tickFormatter={(v) => fmtEur(v)}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#ffffff',
                            border: '1px solid #cbd5e1',
                            borderRadius: '16px',
                            color: '#0f172a',
                            fontSize: '12px',
                            boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
                          }}
                          formatter={(value) => [fmtEur(value)]}
                          labelFormatter={(label) => `Année ${label}`}
                        />
                        <Legend
                          wrapperStyle={{ fontSize: '11px', color: '#475569', fontWeight: 'bold' }}
                        />
                        <Bar
                          dataKey="ebitda"
                          name="EBITDA Net"
                          fill={isPv ? '#f59e0b' : '#0d9488'}
                          radius={[4, 4, 0, 0]}
                        />
                        <Bar
                          dataKey="cashflow"
                          name="Cash-Flow Libre"
                          fill="#8b5cf6"
                          radius={[4, 4, 0, 0]}
                        />
                        <Line
                          type="monotone"
                          dataKey="ca"
                          name="Chiffre d'Affaires"
                          stroke={isPv ? '#ea580c' : '#2563eb'}
                          strokeWidth={3}
                          dot={{ fill: isPv ? '#ea580c' : '#2563eb', r: 3 }}
                          activeDot={{ r: 6 }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Cumulative KPIs */}
                {dynamicCumulativeKpis && dynamicCumulativeKpis.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {dynamicCumulativeKpis.map((kpi, i) => (
                      <div
                        key={i}
                        className="bg-slate-50 border border-slate-200 rounded-3xl p-5 text-center space-y-1 shadow-2xs"
                      >
                        <div className="text-[10px] text-slate-500 uppercase tracking-wider font-extrabold">{kpi.label}</div>
                        <div className={`text-3xl font-black ${
                          i === 0 ? (isPv ? 'text-amber-700' : 'text-blue-700') :
                          i === 1 ? (isPv ? 'text-amber-800' : 'text-cyan-700') :
                          'text-emerald-700'
                        }`}>
                          {kpi.value}
                        </div>
                        <div className="text-xs text-slate-600 font-medium">{kpi.sub}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Synthèse Bancaire Prêteur Consolidée (4 cartes) + Ventilation CAPEX + P&L 20 ans dépliable */}
                {isBess && bessModel && (() => {
                  const fmtInt = (n) => new Intl.NumberFormat('fr-FR').format(Math.round(n));
                  const bd = bessModel.capexBreakdown;
                  return (
                    <div className="space-y-6">
                      {/* Synthèse Bancaire Prêteur Consolidée */}
                      <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 shadow-sm space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-emerald-600" />
                            <h3 className="text-sm sm:text-base font-black text-[#0b192c] uppercase tracking-wider">
                              Synthèse Bancaire Prêteur Consolidée — Portefeuille {portfolioDisplayName} ({bessModel.nbSites} sites)
                            </h3>
                          </div>
                          <span className="text-[11px] font-bold text-slate-500">
                            Horizon 20 ans • Pour Compte Tiers ({bessModel.powerKw === 1000 ? '1 MW HTA' : '500 kW BT 2×250 kVA'})
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
                          {/* 1. Structure & Dette */}
                          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                            <div className="text-[10px] font-black uppercase tracking-wider text-blue-700">1. Structure &amp; Dette</div>
                            <div className="space-y-1.5">
                              <div className="flex justify-between"><span className="text-slate-600">CAPEX Total :</span><span className="font-mono font-black text-slate-900">{fmtInt(bessModel.capexTotal)} €</span></div>
                              <div className="flex justify-between"><span className="text-slate-600">Dette senior ({bessModel.debtSharePct}%) :</span><span className="font-mono font-bold text-blue-700">{fmtInt(bessModel.detteInitiale)} €</span></div>
                              <div className="flex justify-between"><span className="text-slate-600">Fonds propres ({100 - bessModel.debtSharePct}%) :</span><span className="font-mono font-bold text-slate-900">{fmtInt(bessModel.fondsPropres)} €</span></div>
                              <div className="flex justify-between"><span className="text-slate-600">Taux tout compris :</span><span className="font-mono font-bold text-slate-900">{bessModel.allInRatePct.toFixed(2).replace('.', ',')} %</span></div>
                              <div className="flex justify-between pt-1.5 border-t border-slate-200"><span className="text-slate-500">Durée prêt : <strong>{bessModel.loanYears} ans</strong></span><span className="text-emerald-700 font-bold">Post-prêt : {bessModel.postLoanYears} ans</span></div>
                            </div>
                          </div>

                          {/* 2. Exploitation (20 ans) */}
                          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                            <div className="text-[10px] font-black uppercase tracking-wider text-blue-700">2. Exploitation (20 ans)</div>
                            <div className="space-y-1.5">
                              <div className="flex justify-between"><span className="text-slate-600">Revenus corrigés :</span><span className="font-mono font-black text-slate-900">{fmtInt(bessModel.totals20y.caCorrige)} €</span></div>
                              <div className="flex justify-between"><span className="text-slate-600">EBITDA cumulé :</span><span className="font-mono font-bold text-slate-900">{fmtInt(bessModel.totals20y.ebitda)} €</span></div>
                              <div className="flex justify-between"><span className="text-slate-600">Résultat net après IS :</span><span className="font-mono font-bold text-slate-900">{fmtInt(bessModel.totals20y.resultatNet)} €</span></div>
                              <div className="flex justify-between"><span className="text-slate-600">Trésorerie post-prêt :</span><span className="font-mono font-bold text-emerald-700">{fmtInt(bessModel.totals20y.tresoreriePostPret)} €</span></div>
                              <div className="flex justify-between pt-1.5 border-t border-slate-200"><span className="text-slate-500">Marge EBITDA moy. :</span><span className="font-mono font-black text-slate-900">{bessModel.margeEbitdaMoy.toFixed(1).replace('.', ',')} %</span></div>
                            </div>
                          </div>

                          {/* 3. Ratios Bancaires */}
                          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                            <div className="text-[10px] font-black uppercase tracking-wider text-blue-700">3. Ratios Bancaires</div>
                            <div className="space-y-1.5">
                              <div className="flex justify-between items-center"><span className="text-slate-600">DSCR Minimum :</span><span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono font-black">{bessModel.dscrMin.toFixed(2).replace('.', ',')}x</span></div>
                              <div className="flex justify-between"><span className="text-slate-600">DSCR Moyen :</span><span className="font-mono font-bold text-slate-900">{bessModel.dscrMoyen.toFixed(2).replace('.', ',')}x</span></div>
                              <div className="flex justify-between"><span className="text-slate-600">ICR Minimum :</span><span className="font-mono font-bold text-slate-900">{bessModel.icrMin.toFixed(2).replace('.', ',')}x</span></div>
                              <div className="flex justify-between"><span className="text-slate-600">LLCR (@{bessModel.allInRatePct.toFixed(1).replace('.', ',')} %) :</span><span className="font-mono font-bold text-slate-900">{bessModel.llcr.toFixed(2).replace('.', ',')}x</span></div>
                              <div className="flex justify-between pt-1.5 border-t border-slate-200"><span className="text-slate-500">PLCR (20 ans) :</span><span className="font-mono font-black text-slate-900">{bessModel.plcr.toFixed(2).replace('.', ',')}x</span></div>
                            </div>
                          </div>

                          {/* 4. Rentabilité & TRI */}
                          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                            <div className="text-[10px] font-black uppercase tracking-wider text-blue-700">4. Rentabilité &amp; TRI</div>
                            <div className="space-y-1.5">
                              <div className="flex justify-between"><span className="text-slate-600">TRI Projet (non levier) :</span><span className="font-mono font-black text-blue-700">{bessModel.triProjet.toFixed(1).replace('.', ',')} %</span></div>
                              <div className="flex justify-between"><span className="text-slate-600">VAN Projet (@7,0 %) :</span><span className="font-mono font-bold text-slate-900">{fmtInt(bessModel.vanProjet)} €</span></div>
                              <div className="flex justify-between"><span className="text-slate-600">Payback actualisé :</span><span className="font-mono font-bold text-amber-700">{bessModel.paybackActualise.toFixed(1).replace('.', ',')} ans</span></div>
                              <div className="flex justify-between"><span className="text-slate-600">TRI Fonds Propres :</span><span className="font-mono font-black text-blue-700">{bessModel.triEquity.toFixed(1).replace('.', ',')} %</span></div>
                              <div className="flex justify-between pt-1.5 border-t border-slate-200"><span className="text-slate-500">VAN Fonds Propres :</span><span className="font-mono font-black text-emerald-700">{fmtInt(bessModel.vanEquity)} €</span></div>
                            </div>
                          </div>
                        </div>

                        {/* Bouton dépliable P&L 20 ans */}
                        <div className="pt-2 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => setShowDetailedPnl((v) => !v)}
                            className="w-full sm:w-auto px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black transition flex items-center justify-center gap-2 cursor-pointer border border-slate-200"
                          >
                            <TableProperties className="w-3.5 h-3.5 text-blue-700" />
                            <span>{showDetailedPnl ? 'Masquer le compte de résultat détaillé 20 ans' : 'Afficher le compte de résultat détaillé 20 ans (2027-2046)'}</span>
                            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showDetailedPnl ? 'rotate-180' : ''}`} />
                          </button>

                          {showDetailedPnl && (
                            <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200">
                              <table className="w-full text-right text-xs">
                                <thead className="text-[10px] uppercase tracking-wider text-white bg-[#0b192c] font-black">
                                  <tr>
                                    <th className="py-2.5 px-3 text-left">Année</th>
                                    <th className="py-2.5 px-3">CA Corrigé</th>
                                    <th className="py-2.5 px-3">OPEX</th>
                                    <th className="py-2.5 px-3">EBITDA</th>
                                    <th className="py-2.5 px-3">Service Dette</th>
                                    <th className="py-2.5 px-3">Cash-Flow Net</th>
                                    <th className="py-2.5 px-3">Cumul Trésorerie</th>
                                    <th className="py-2.5 px-3 text-center">DSCR</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 font-mono">
                                  {bessModel.rows.map((r) => (
                                    <tr key={r.year} className="hover:bg-slate-50 transition">
                                      <td className="py-2 px-3 text-left font-sans font-bold text-slate-900 whitespace-nowrap">An {r.yearIndex} ({r.year})</td>
                                      <td className="py-2 px-3 text-slate-800 whitespace-nowrap">{fmtInt(r.ca)} €</td>
                                      <td className="py-2 px-3 text-rose-700 whitespace-nowrap">-{fmtInt(r.opex)} €</td>
                                      <td className="py-2 px-3 font-bold text-emerald-700 whitespace-nowrap">{fmtInt(r.ebitda)} €</td>
                                      <td className="py-2 px-3 text-slate-600 whitespace-nowrap">{r.dette > 0 ? `${fmtInt(r.dette)} €` : '—'}</td>
                                      <td className="py-2 px-3 font-bold text-blue-700 whitespace-nowrap">{fmtInt(r.cashflow)} €</td>
                                      <td className="py-2 px-3 font-black text-slate-900 whitespace-nowrap">{fmtInt(r.cumul)} €</td>
                                      <td className="py-2 px-3 text-center whitespace-nowrap">
                                        {r.dscr !== null ? (
                                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${r.dscr >= 1.2 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                                            {r.dscr.toFixed(2).replace('.', ',')}x
                                          </span>
                                        ) : '—'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                                <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-mono font-black text-slate-900">
                                  <tr>
                                    <td className="py-2.5 px-3 text-left font-sans uppercase">Total 20 ans</td>
                                    <td className="py-2.5 px-3 whitespace-nowrap">{fmtInt(bessModel.totals20y.caCorrige)} €</td>
                                    <td className="py-2.5 px-3 text-rose-700 whitespace-nowrap">-{fmtInt(bessModel.totals20y.opex)} €</td>
                                    <td className="py-2.5 px-3 text-emerald-700 whitespace-nowrap">{fmtInt(bessModel.totals20y.ebitda)} €</td>
                                    <td className="py-2.5 px-3 whitespace-nowrap">{fmtInt(bessModel.totals20y.serviceDette)} €</td>
                                    <td className="py-2.5 px-3 text-blue-700 whitespace-nowrap">{fmtInt(bessModel.totals20y.cashflow)} €</td>
                                    <td className="py-2.5 px-3 whitespace-nowrap">{fmtInt(bessModel.totals20y.cashflow)} €</td>
                                    <td className="py-2.5 px-3 text-center">{bessModel.dscrMoyen.toFixed(2).replace('.', ',')}x</td>
                                  </tr>
                                </tfoot>
                              </table>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Ventilation CAPEX Compte Tiers (500 kW BT) */}
                      {bd && (
                        <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 shadow-sm space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-[11px] text-blue-700 uppercase tracking-widest font-black">
                                STRUCTURE D&apos;INVESTISSEMENT • POUR COMPTE TIERS
                              </div>
                              <h3 className="text-base sm:text-lg font-black text-[#0b192c] mt-0.5">
                                Ventilation CAPEX Unitaire — 500 kW BT (2 × 250 kVA)
                              </h3>
                            </div>
                            <span className="px-3 py-1.5 rounded-xl bg-[#0b192c] text-white text-xs font-black font-mono">
                              {fmtInt(bessModel.capexUnit)} € / site • Total ({bessModel.nbSites} sites) : {fmtInt(bessModel.capexTotal)} €
                            </span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                            <div className="p-4 rounded-2xl bg-blue-50/50 border border-blue-200 flex flex-col justify-between gap-3">
                              <div>
                                <div className="flex items-center justify-between mb-2">
                                  <span className="text-[11px] font-black uppercase text-blue-900">A. {bd.origination.label}</span>
                                  <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-black">{bd.origination.pct} %</span>
                                </div>
                                <div className="space-y-1.5">
                                  {bd.origination.items.map((it) => (
                                    <div key={it.label} className="flex justify-between gap-2">
                                      <span className="text-slate-600">{it.label}</span>
                                      <span className="font-mono font-bold text-slate-900 whitespace-nowrap">{fmtInt(it.amount)} €</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                              <div className="flex justify-between pt-2 border-t border-blue-200 font-black text-blue-950">
                                <span>Sous-total Origination</span>
                                <span className="font-mono">{fmtInt(bd.origination.total)} €</span>
                              </div>
                            </div>

                            <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-200 flex flex-col justify-between gap-3">
                              <div>
                                <div className="flex items-center justify-between mb-2">
                                  <span className="text-[11px] font-black uppercase text-emerald-900">B. {bd.works.label}</span>
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">{bd.works.pct} %</span>
                                </div>
                                <div className="space-y-1.5">
                                  {bd.works.items.map((it) => (
                                    <div key={it.label} className="flex justify-between gap-2">
                                      <span className="text-slate-600">{it.label}</span>
                                      <span className="font-mono font-bold text-slate-900 whitespace-nowrap">{fmtInt(it.amount)} €</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                              <div className="flex justify-between pt-2 border-t border-emerald-200 font-black text-emerald-950">
                                <span>Sous-total Travaux</span>
                                <span className="font-mono">{fmtInt(bd.works.total)} €</span>
                              </div>
                            </div>

                            <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-200 flex flex-col justify-between gap-3">
                              <div>
                                <div className="flex items-center justify-between mb-2">
                                  <span className="text-[11px] font-black uppercase text-amber-900">C. {bd.grid.label}</span>
                                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black">{bd.grid.pct} %</span>
                                </div>
                                <div className="space-y-1.5">
                                  {bd.grid.items.map((it) => (
                                    <div key={it.label} className="flex justify-between gap-2">
                                      <span className="text-slate-600">{it.label}</span>
                                      <span className="font-mono font-bold text-slate-900 whitespace-nowrap">{fmtInt(it.amount)} €</span>
                                    </div>
                                  ))}
                                </div>
                                <p className="text-[10px] text-emerald-700 font-bold mt-2 p-2 rounded-lg bg-emerald-50 border border-emerald-200">
                                  ✓ Raccordement Conforme (BT) : 50 k€/MW (≤ 50 k€/MW)
                                </p>
                              </div>
                              <div className="flex justify-between pt-2 border-t border-amber-200 font-black text-amber-950">
                                <span>Sous-total Enedis</span>
                                <span className="font-mono">{fmtInt(bd.grid.total)} €</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Matrice des 8 scénarios de stress-tests bancaires & Marges de sécurité (BESS FARADAY & EDISON) */}
                {isBess && bessModel?.stressTests && bessModel.stressTests.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 shadow-sm space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-[11px] text-indigo-700 uppercase tracking-widest font-black flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          DOSSIER PRÊTEUR SENIOR • SENSIBILITÉ & RÉSILIENCE BANCAIRE
                        </div>
                        <h3 className="text-lg font-black text-[#0b192c] mt-1">
                          Matrice d&apos;Analyse de Sensibilité &amp; Stress-Tests Bancaires ({portfolioDisplayName} • 8 Scénarios)
                        </h3>
                      </div>
                      <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black">
                        Seuil de conformité prêteur : DSCR min ≥ 1,20x (Alerte &lt; 1,10x)
                      </span>
                    </div>

                    <div className="overflow-x-auto rounded-2xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="text-[10px] uppercase tracking-wider text-white bg-[#0b192c] font-black">
                          <tr>
                            <th className="py-3 px-4">Scénario de Sensibilité / Stress-Test</th>
                            <th className="py-3 px-4 text-center">DSCR Min</th>
                            <th className="py-3 px-4 text-center">DSCR Moyen</th>
                            <th className="py-3 px-4 text-center">TRI Projet</th>
                            <th className="py-3 px-4 text-right">VAN Projet (@7,0 %)</th>
                            <th className="py-3 px-4 text-right">Cash-Flow Net Cumulé</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {bessModel.stressTests.map((st, idx) => (
                            <tr
                              key={idx}
                              className={st.isBase ? 'bg-cyan-50/60 font-bold' : 'hover:bg-slate-50 transition'}
                            >
                              <td className="py-3 px-4 text-slate-900 font-bold">
                                {st.isBase ? `★ ${st.label}` : st.label}
                              </td>
                              <td className="py-3 px-4 text-center font-mono font-black">
                                <span
                                  className={`px-2 py-0.5 rounded-md ${
                                    st.dscrMin >= 1.5
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : st.dscrMin >= 1.2
                                      ? 'bg-cyan-100 text-cyan-900'
                                      : 'bg-amber-100 text-amber-900'
                                  }`}
                                >
                                  {st.dscrMin.toFixed(2).replace('.', ',')}x
                                </span>
                              </td>
                              <td className="py-3 px-4 text-center font-mono font-bold text-slate-800">
                                {st.dscrMoyen.toFixed(2).replace('.', ',')}x
                              </td>
                              <td className="py-3 px-4 text-center font-mono font-black text-blue-700">
                                {st.triProjet.toFixed(1).replace('.', ',')} %
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-bold text-slate-800 whitespace-nowrap">
                                {new Intl.NumberFormat('fr-FR').format(Math.round(st.vanProjet))} €
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-black text-emerald-700 whitespace-nowrap">
                                {new Intl.NumberFormat('fr-FR').format(Math.round(st.cashflowCumule))} €
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {bessModel.safetyMargins && (
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                            Baisse revenus avant DSCR = 1,10x
                          </div>
                          <div className="text-xl font-black text-rose-700 font-mono mt-1">
                            {bessModel.safetyMargins.dropBeforeDscr110Pct.toFixed(1).replace('.', ',')} %
                          </div>
                          <div className="text-[10px] text-slate-500 font-medium">Seuil critique d&apos;alerte bancaire</div>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                            Baisse revenus avant DSCR = 1,00x
                          </div>
                          <div className="text-xl font-black text-blue-700 font-mono mt-1">
                            {bessModel.safetyMargins.dropBeforeDscr100Pct.toFixed(1).replace('.', ',')} %
                          </div>
                          <div className="text-[10px] text-slate-500 font-medium">Point de rupture de trésorerie pure</div>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                            DSCR minimum cas de base
                          </div>
                          <div className="text-xl font-black text-emerald-700 font-mono mt-1">
                            {bessModel.safetyMargins.baseDscrMin.toFixed(2).replace('.', ',')}x
                          </div>
                          <div className="text-[10px] text-slate-500 font-medium">Couverture minimale sur la durée du prêt</div>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                            Années de prêt DSCR ≥ 1,20x
                          </div>
                          <div className="text-xl font-black text-emerald-700 font-mono mt-1">
                            {bessModel.safetyMargins.compliantLoanYears} / {bessModel.safetyMargins.loanYears} ans
                          </div>
                          <div className="text-[10px] text-slate-500 font-medium">Couverture optimale du service dette</div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* ============================================================= */}
          {/* SECTION 9 — MODALITÉS DE TRANSACTION & DATA ROOM              */}
          {/* ============================================================= */}
          <section className="bg-slate-50 px-4 sm:px-12 py-10 border-b border-slate-200">
            <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Left: Transaction Details */}
              <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 space-y-4 shadow-sm">
                <div>
                  <h3 className="text-xl font-black text-[#0b192c] tracking-tight">
                    Modalités de Cession & Accès aux Livrables de Transaction
                  </h3>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed font-medium">
                  Votre accord de confidentialité étant vérifié et validé, l'intégralité du dossier d'acquisition du portefeuille{' '}
                  <strong className="text-slate-900 font-black">{portfolioDisplayName}</strong> est accessible dès maintenant.
                  <br /><br />
                  Vous pouvez télécharger les documents d'audit technique, les promesses de bail signées et les matrices économiques en accès direct.
                </p>

                <div className="grid grid-cols-2 gap-3 text-xs text-slate-700 font-semibold pt-1">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{isPv ? 'Fiches synoptiques & Bilans PV' : 'Fiches synoptiques & Dimensionnements'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Modèle financier dynamique 20 ans</span>
                  </div>
                </div>
              </div>

              {/* Right: CTA Card */}
              <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 space-y-4 shadow-sm">
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between py-2 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">Statut du Processus :</span>
                    <span className="text-emerald-700 font-bold flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                      Ouvert aux offres
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">Format de Cession :</span>
                    <span className="text-slate-900 font-bold">{isPv ? 'Par projet ou portefeuille complet' : 'Portefeuille complet'}</span>
                  </div>
                  <div className="flex items-center justify-between py-2 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">Calendrier Prévisionnel :</span>
                    <span className="text-slate-900 font-bold">Closing T4 2026 / T1 2027</span>
                  </div>
                </div>

                <button
                  onClick={() => {
                    const dataRoomEl = document.getElementById('dataroom');
                    if (dataRoomEl) dataRoomEl.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase tracking-wider transition flex items-center justify-center gap-2 shadow-xs cursor-pointer"
                >
                  <FolderLock className="w-4 h-4" />
                  Accéder à la Data Room complète
                </button>

                <button
                  onClick={() => setIsOfferModalOpen(true)}
                  className="w-full py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-black text-xs uppercase tracking-wider transition flex items-center justify-center gap-2 border border-slate-200 cursor-pointer shadow-2xs"
                >
                  <Coins className="w-4 h-4" />
                  Déposer une Offre Indicative
                </button>
              </div>
            </div>
          </section>

          {/* ============================================================= */}
          {/* SECTION 10 — DATA ROOM COMPLÈTE                               */}
          {/* ============================================================= */}
          <section id="dataroom" className="bg-white px-4 sm:px-12 py-10 border-b border-slate-200">
            <div className="max-w-7xl mx-auto space-y-4">
              <DataRoomSection
                portfolio={portfolio}
                investorName={currentInvestor?.name}
                investorCompany={currentInvestor?.company}
              />
            </div>
          </section>

          {/* ============================================================= */}
          {/* FOOTER                                                         */}
          {/* ============================================================= */}
          <footer className="bg-slate-100 border-t border-slate-200 px-6 py-8 text-center space-y-2">
            <p className="text-xs text-slate-600 font-medium">
              Ce mémorandum d'information synthétique (Teaser) est établi par <strong className="text-slate-900">ENR COURTAGE SAS</strong> à titre strictement confidentiel.
            </p>
            <p className="text-[10px] text-slate-500 font-medium">
              {isPv
                ? "Sources : Arrêté d'Audit PV HÉLIOS 15 Centrales (6.24 MWc) • Arrêté certifié du 30 Septembre 2026 • Tarif S21 indexé • Spécifications standard Hangars & Toitures Solaire"
                : `Sources : Portefeuille BESS ${portfolioDisplayName} ${displaySitesCount} Sites (${bessModel ? `${bessModel.totalPowerMw.toFixed(1).replace('.', ',')} MW / ${bessModel.totalCapacityMwh.toFixed(2).replace('.', ',')} MWh` : ''}) • Modèle Clean Horizon Scénario Central 20 ans (2027-2046) • Dette Senior 80/20 (12 ans @ 4,30%) • TURPE 7 CRE 2025-227`}
            </p>
            <p className="text-[10px] text-slate-500 pt-1 font-medium">
              7 Rue Gutenberg, 33700 Mérignac • RCS Bordeaux 881 890 982 • <a href="mailto:contact@enr-courtage.fr" className="text-blue-700 hover:underline">contact@enr-courtage.fr</a>
            </p>
            <p className="text-[10px] text-slate-400">
              &copy; {new Date().getFullYear()} ENR COURTAGE — Plateforme Transactionnelle M&A Confidentielle.
            </p>
          </footer>
        </main>

        {/* ============================================================= */}
        {/* MODALES                                                         */}
        {/* ============================================================= */}
        <ErrorBoundary onReset={() => setIsOfferModalOpen(false)}>
          <OfferModal
            portfolio={portfolio}
            defaultPortfolioId={id || portfolio?.id}
            defaultPowerKw={isBess ? bessPowerKw : null}
            selectedSiteIds={selectedSiteIds}
            isOpen={isOfferModalOpen}
            onClose={() => setIsOfferModalOpen(false)}
          />
        </ErrorBoundary>

        <ErrorBoundary>
          <NdaDocumentModal
            isOpen={isNdaModalOpen}
            onClose={() => setIsNdaModalOpen(false)}
          />
        </ErrorBoundary>

        <InvestorContactModal
          isOpen={isContactModalOpen}
          onClose={() => setIsContactModalOpen(false)}
          initialSubject={`Demande d'information M&A — Portefeuille ${portfolio.name}`}
        />
      </div>
    </div>
  );
}
