import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Coins,
  X,
  CheckCircle2,
  Building,
  ShieldCheck,
  AlertCircle,
  Send,
  Layers,
  Calendar,
  Plus,
  Trash2,
  CheckSquare,
  Square,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Search,
  MessageSquare,
} from 'lucide-react';
import { useInvestorStore } from '@/stores/useInvestorStore';
import { PORTFOLIOS } from '@/data/investorData';
import { investorService } from '@/services/investorService';
import { formatThousands, parseThousands, autoBalanceMilestones } from '@/utils/mnaUtils';

// The standard base milestones template
const INITIAL_STANDARD_MILESTONES = [
  {
    id: 'promesse',
    key: 'promesse',
    title: 'Signature de la promesse de cession (Upfront)',
    targetCondition: 'Signature de la promesse unilatérale ou synallagmatique et mise sous séquestre',
    targetDate: 'T4 2026',
    percentage: 30,
    selected: false,
    comment: '',
    isCustom: false,
  },
  {
    id: 'urba',
    key: 'urba',
    title: 'Purge du recours des tiers / Urbanisme purgé',
    targetCondition: "Certificat de non-recours et non-retrait délivré par l'autorité compétente",
    targetDate: 'T1 2027',
    percentage: 30,
    selected: false,
    comment: '',
    isCustom: false,
  },
  {
    id: 'ptf',
    key: 'ptf',
    title: 'Obtention de la PTF / Accord Enedis',
    targetCondition: 'Proposition Technique et Financière acceptée par le gestionnaire de réseau',
    targetDate: 'T3 2027',
    percentage: 20,
    selected: false,
    comment: '',
    isCustom: false,
  },
  {
    id: 'rtb',
    key: 'rtb',
    title: 'Ready to Build (RTB) & Closing définitif',
    targetCondition: 'Dossier prêt à construire, droits transférés et ordre de service travaux',
    targetDate: 'T1 2028',
    percentage: 20,
    selected: false,
    comment: '',
    isCustom: false,
  },
];

export default function OfferModal({
  portfolio = null,
  defaultPortfolioId = null,
  defaultPowerKw = null,
  selectedSiteIds = [],
  isOpen = false,
  onClose = () => {},
  existingOffer = null,
  mode = 'create', // 'create' | 'modify' | 'counter_proposal'
}) {
  const {
    currentInvestor,
    portfolioSettings,
    submitOffer,
    modifyOffer,
    investorCounterOffer,
    soldSites = { helios: [], faraday: [], edison: [] },
    deletedSites = { helios: [], faraday: [], edison: [] },
    customSites = { helios: [], faraday: [], edison: [] },
  } = useInvestorStore();

  // Wizard Step: 1 = Périmètre & Projets, 2 = Tarif / Montant, 3 = Jalonnements
  const [currentStep, setCurrentStep] = useState(1);

  // Target Portfolio ID resolution (HÉLIOS, FARADAY or EDISON)
  const resolvedPortfolioId =
    existingOffer?.portfolioId === 'edison' ||
    portfolio?.id === 'edison' ||
    defaultPortfolioId === 'edison'
      ? 'edison'
      : existingOffer?.portfolioId === 'faraday' ||
        portfolio?.id === 'faraday' ||
        defaultPortfolioId === 'faraday'
      ? 'faraday'
      : 'helios';

  // Form State
  const [targetPortfolio, setTargetPortfolio] = useState(resolvedPortfolioId);
  const [selectedPowerKw, setSelectedPowerKw] = useState(defaultPowerKw === 1000 ? 1000 : 500);
  const [offerType, setOfferType] = useState('total');
  const [localSelectedSiteIds, setLocalSelectedSiteIds] = useState([]);
  const [siteSearchTerm, setSiteSearchTerm] = useState('');
  const [amountEur, setAmountEur] = useState('');
  const [ratePerMw, setRatePerMw] = useState('');

  // Step 3: Dynamic Milestones List
  const [milestones, setMilestones] = useState(INITIAL_STANDARD_MILESTONES);

  const [comments, setComments] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedOffer, setSubmittedOffer] = useState(null);
  const [error, setError] = useState('');

  const wasOpenRef = useRef(false);

  // Retrieve base raw sites
  const heliosBaseSites = useMemo(() => PORTFOLIOS.find((p) => p.id === 'helios')?.sites || [], []);
  const faradayBaseSites = useMemo(() => PORTFOLIOS.find((p) => p.id === 'faraday')?.sites || [], []);
  const edisonBaseSites = useMemo(() => PORTFOLIOS.find((p) => p.id === 'edison')?.sites || [], []);

  const isLockedPortfolio = Boolean(portfolio?.id || (defaultPortfolioId && defaultPortfolioId !== 'both') || existingOffer);
  const isTargetBess = targetPortfolio === 'faraday' || targetPortfolio === 'edison';

  // Dynamic Portfolio stats calculations (accounting for deleted and sold sites)
  const heliosStats = useMemo(() => {
    const curSold = Array.isArray(soldSites?.helios) ? soldSites.helios : [];
    const curDel = Array.isArray(deletedSites?.helios) ? deletedSites.helios : [];
    const curCust = Array.isArray(customSites?.helios) ? customSites.helios : [];
    const all = [...heliosBaseSites, ...curCust].filter((s) => !curDel.includes(s.id));
    const active = all.filter((s) => !curSold.includes(s.id));
    const totalKwc = active.reduce((sum, s) => sum + (Number(s.kwc) || 315), 0);
    const powerStr = `${(totalKwc / 1000).toFixed(2).replace('.', ',')} MWc`;
    return {
      name: 'Portefeuille HÉLIOS',
      count: active.length,
      powerStr,
      label: `${powerStr} sur ${active.length} site${active.length > 1 ? 's' : ''}`,
      icon: '☀️',
    };
  }, [heliosBaseSites, soldSites, deletedSites, customSites]);

  const faradayStats = useMemo(() => {
    const curSold = Array.isArray(soldSites?.faraday) ? soldSites.faraday : [];
    const curDel = Array.isArray(deletedSites?.faraday) ? deletedSites.faraday : [];
    const curCust = Array.isArray(customSites?.faraday) ? customSites.faraday : [];
    const all = [...faradayBaseSites, ...curCust].filter((s) => !curDel.includes(s.id));
    const active = all.filter((s) => !curSold.includes(s.id));
    const totalKw = active.length * selectedPowerKw;
    const powerStr = `${(totalKw / 1000).toFixed(1).replace('.', ',')} MW`;
    return {
      name: 'Portefeuille FARADAY (BESS)',
      count: active.length,
      powerStr,
      label: `${powerStr} (${selectedPowerKw === 1000 ? '1 MW' : '500 kW'}/site) sur ${active.length} site${active.length > 1 ? 's' : ''}`,
      icon: '🔋',
    };
  }, [faradayBaseSites, soldSites, deletedSites, customSites, selectedPowerKw]);

  const edisonStats = useMemo(() => {
    const curSold = Array.isArray(soldSites?.edison) ? soldSites.edison : [];
    const curDel = Array.isArray(deletedSites?.edison) ? deletedSites.edison : [];
    const curCust = Array.isArray(customSites?.edison) ? customSites.edison : [];
    const all = [...edisonBaseSites, ...curCust].filter((s) => !curDel.includes(s.id));
    const active = all.filter((s) => !curSold.includes(s.id));
    const totalKw = active.length * selectedPowerKw;
    const powerStr = `${(totalKw / 1000).toFixed(1).replace('.', ',')} MW`;
    return {
      name: 'Portefeuille EDISON (BESS)',
      count: active.length,
      powerStr,
      label: `${powerStr} (${selectedPowerKw === 1000 ? '1 MW' : '500 kW'}/site) sur ${active.length} site${active.length > 1 ? 's' : ''}`,
      icon: '⚡',
    };
  }, [edisonBaseSites, soldSites, deletedSites, customSites, selectedPowerKw]);

  const targetStats =
    targetPortfolio === 'edison'
      ? edisonStats
      : targetPortfolio === 'faraday'
      ? faradayStats
      : heliosStats;

  // Initialize or reset ONLY when modal opens
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      setCurrentStep(1);
      setError('');
      setSubmittedOffer(null);
      setRatePerMw('');
      return;
    }

    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      setCurrentStep(1);
      setError('');
      setSubmittedOffer(null);

      setTargetPortfolio(resolvedPortfolioId);
      setSelectedPowerKw(
        existingOffer?.selectedPowerKw === 1000 || defaultPowerKw === 1000 ? 1000 : 500
      );

      if (existingOffer) {
        setOfferType(existingOffer.offerType || 'total');
        setLocalSelectedSiteIds(existingOffer.selectedSiteIds || selectedSiteIds || []);
        const targetAmt = existingOffer.counterAmountEur || existingOffer.amountEur || '';
        setAmountEur(targetAmt ? formatThousands(targetAmt) : '');

        const isBessExisting = existingOffer.portfolioId === 'faraday' || existingOffer.portfolioId === 'edison';
        const pSites =
          existingOffer.portfolioId === 'edison'
            ? edisonBaseSites
            : existingOffer.portfolioId === 'faraday'
            ? faradayBaseSites
            : heliosBaseSites;
        const offSites = (existingOffer.offerType === 'partial' && Array.isArray(existingOffer.selectedSiteIds))
          ? pSites.filter((s) => existingOffer.selectedSiteIds.includes(s.id))
          : pSites;
        const capKw = isBessExisting
          ? offSites.length * (existingOffer.selectedPowerKw || 1000)
          : offSites.reduce((sum, s) => sum + (Number(s.kwc) || 315), 0);
        const capMw = capKw / 1000;

        if (targetAmt && capMw > 0) {
          setRatePerMw(formatThousands(Math.round(Number(targetAmt) / capMw)));
        } else if (existingOffer.ratePerMw) {
          setRatePerMw(formatThousands(existingOffer.ratePerMw));
        } else {
          setRatePerMw('');
        }

        setComments(existingOffer.comments || '');

        if (Array.isArray(existingOffer.milestones) && existingOffer.milestones.length > 0) {
          const loaded = existingOffer.milestones.map((m, idx) => ({
            id: m.id || m.key || `loaded-${idx}`,
            key: m.key || `milestone-${idx}`,
            title: m.title || m.label?.replace(/^Jalon — /, '') || `Jalon ${idx + 1}`,
            targetCondition: m.targetCondition || '',
            targetDate: m.targetDate || '',
            percentage: Number(m.percentage) || 0,
            comment: m.comment || m.comments || '',
            selected: true,
            isCustom: Boolean(m.isCustom),
          }));
          setMilestones(loaded);
        } else {
          setMilestones(INITIAL_STANDARD_MILESTONES.map((m) => ({ ...m, selected: false, comment: '' })));
        }
      } else {
        const hasPreselected = Array.isArray(selectedSiteIds) && selectedSiteIds.length > 0;
        setOfferType(hasPreselected ? 'partial' : 'total');
        setLocalSelectedSiteIds(selectedSiteIds || []);
        setAmountEur('');
        setRatePerMw('');
        setComments('');
        setMilestones(INITIAL_STANDARD_MILESTONES.map((m) => ({ ...m, selected: false, comment: '' })));
      }
    }
  }, [isOpen, existingOffer, selectedSiteIds, heliosBaseSites, faradayBaseSites, edisonBaseSites, resolvedPortfolioId, defaultPowerKw]);

  // Compute available active sites for active portfolio
  const availableSites = useMemo(() => {
    const pKey =
      targetPortfolio === 'edison'
        ? 'edison'
        : targetPortfolio === 'faraday'
        ? 'faraday'
        : 'helios';
    const isBessKey = pKey === 'faraday' || pKey === 'edison';
    const curSold = Array.isArray(soldSites?.[pKey]) ? soldSites[pKey] : [];
    const curDel = Array.isArray(deletedSites?.[pKey]) ? deletedSites[pKey] : [];
    const curCust = Array.isArray(customSites?.[pKey]) ? customSites[pKey] : [];
    const base =
      pKey === 'edison'
        ? edisonBaseSites
        : pKey === 'faraday'
        ? faradayBaseSites
        : heliosBaseSites;

    const list = [...base, ...curCust].map((s) => ({
      ...s,
      kw: isBessKey ? selectedPowerKw : s.kw,
      portfolioId: pKey,
      portfolioName:
        pKey === 'edison'
          ? 'EDISON (BESS)'
          : pKey === 'faraday'
          ? 'FARADAY (BESS)'
          : 'HÉLIOS (PV)',
    }));

    return list.filter((site) => {
      if (!site || !site.id) return false;
      if (curDel.includes(site.id)) return false;
      if (curSold.includes(site.id)) return false;
      return true;
    });
  }, [targetPortfolio, heliosBaseSites, faradayBaseSites, edisonBaseSites, deletedSites, soldSites, customSites, selectedPowerKw]);

  // Filter sites for search inside partial selection
  const filteredModalSites = useMemo(() => {
    if (!Array.isArray(availableSites)) return [];
    if (!siteSearchTerm.trim()) return availableSites;
    const q = siteSearchTerm.toLowerCase();
    return availableSites.filter((s) => {
      if (!s) return false;
      const str = `${s.name || s.ville || ''} ${s.cp || ''} ${s.dept || ''} ${s.client || ''} ${s.posteSource || ''} ${s.address || ''}`.toLowerCase();
      return str.includes(q);
    });
  }, [availableSites, siteSearchTerm]);

  const sitesToIncludeCount =
    offerType === 'total' ? availableSites.length : localSelectedSiteIds.length;

  // Périmètre et puissance globale retenue
  const selectedSitesList = useMemo(() => {
    if (offerType === 'total') return availableSites;
    return availableSites.filter((s) => localSelectedSiteIds.includes(s.id));
  }, [availableSites, offerType, localSelectedSiteIds]);

  const unitLabel = isTargetBess ? 'MW' : 'MWc';

  const totalSelectedMw = useMemo(() => {
    if (!selectedSitesList || selectedSitesList.length === 0) return 0;
    if (isTargetBess) {
      return (selectedSitesList.length * selectedPowerKw) / 1000;
    }
    const totalKwOrKwc = selectedSitesList.reduce((sum, s) => {
      const p = Number(s.kwc) || 315;
      return sum + p;
    }, 0);
    return totalKwOrKwc / 1000;
  }, [selectedSitesList, isTargetBess, selectedPowerKw]);

  const numericAmount = parseThousands(amountEur);

  // Synchronisation bidirectionnelle du tarif global et du tarif au MW / MWc
  const handleAmountChange = (val) => {
    const formatted = formatThousands(val);
    setAmountEur(formatted);
    const numAmt = parseThousands(formatted);
    if (!numAmt || numAmt <= 0 || totalSelectedMw <= 0) {
      setRatePerMw('');
    } else {
      const calcRate = Math.round(numAmt / totalSelectedMw);
      setRatePerMw(formatThousands(calcRate));
    }
  };

  const handleRatePerMwChange = (val) => {
    const formatted = formatThousands(val);
    setRatePerMw(formatted);
    const numRate = parseThousands(formatted);
    if (!numRate || numRate <= 0 || totalSelectedMw <= 0) {
      setAmountEur('');
    } else {
      const calcAmt = Math.round(numRate * totalSelectedMw);
      setAmountEur(formatThousands(calcAmt));
    }
  };

  // Toggle selection of a single site inside partial purchase
  const handleToggleLocalSite = (siteId) => {
    setLocalSelectedSiteIds((prev) =>
      prev.includes(siteId) ? prev.filter((id) => id !== siteId) : [...prev, siteId]
    );
  };

  // Select all available sites
  const handleSelectAllLocalSites = () => {
    setLocalSelectedSiteIds(availableSites.map((s) => s.id));
  };

  // Clear all selected sites
  const handleClearAllLocalSites = () => {
    setLocalSelectedSiteIds([]);
  };

  // ============================================================================
  // GESTION DES JALONS DE PAIEMENT (ÉTAPE 3)
  // ============================================================================

  // Toggle milestone selection
  const handleToggleMilestone = (mId) => {
    setMilestones((prev) => {
      const target = prev.find((m) => m.id === mId);
      const willBeSelected = !target?.selected;

      const updated = prev.map((m) =>
        m.id === mId ? { ...m, selected: willBeSelected } : m
      );

      const activeList = updated.filter((m) => m.selected);
      if (activeList.length > 0) {
        const equalShare = Math.floor(100 / activeList.length);
        const remainder = 100 - equalShare * activeList.length;
        return updated.map((m) => {
          if (!m.selected) return { ...m, percentage: 0 };
          const activeIdx = activeList.findIndex((a) => a.id === m.id);
          return {
            ...m,
            percentage: equalShare + (activeIdx === 0 ? remainder : 0),
          };
        });
      } else {
        return updated.map((m) => ({ ...m, percentage: 0 }));
      }
    });
  };

  // Change percentage of milestone with auto-balance
  const handlePercentageChange = (mId, newPercent) => {
    const requested = parseInt(newPercent, 10);
    const safeVal = isNaN(requested) ? 0 : Math.max(0, Math.min(100, requested));

    setMilestones((prev) => {
      const activeIndices = [];
      prev.forEach((m, idx) => {
        if (m.selected) activeIndices.push(idx);
      });

      if (activeIndices.length <= 1) {
        return prev.map((m) => (m.id === mId ? { ...m, percentage: safeVal } : m));
      }

      const activeList = activeIndices.map((idx) => prev[idx]);
      const changedActiveIdx = activeList.findIndex((m) => m.id === mId);
      if (changedActiveIdx === -1) return prev;

      const balanced = autoBalanceMilestones(activeList, changedActiveIdx, safeVal);
      const next = [...prev];
      balanced.forEach((b) => {
        const globalIdx = next.findIndex((m) => m.id === b.id);
        if (globalIdx !== -1) {
          next[globalIdx] = { ...next[globalIdx], percentage: b.percentage };
        }
      });
      return next;
    });
  };

  // Add custom milestone
  const handleAddMilestone = () => {
    const newId = `custom-${Date.now()}`;
    const customCount = milestones.filter((m) => m.isCustom).length + 1;
    const newMilestone = {
      id: newId,
      key: newId,
      title: `Jalon personnalisé ${customCount}`,
      targetCondition: 'Condition suspensive / Événement déclencheur...',
      targetDate: 'T2 2027',
      percentage: 0,
      comment: '',
      selected: true,
      isCustom: true,
    };

    setMilestones((prev) => {
      const updated = [...prev, newMilestone];
      const activeList = updated.filter((m) => m.selected);
      const equalShare = Math.floor(100 / activeList.length);
      const remainder = 100 - equalShare * activeList.length;

      return updated.map((m) => {
        if (!m.selected) return m;
        const activeIdx = activeList.findIndex((a) => a.id === m.id);
        return {
          ...m,
          percentage: equalShare + (activeIdx === 0 ? remainder : 0),
        };
      });
    });
  };

  // Delete milestone
  const handleDeleteMilestone = (mId) => {
    setMilestones((prev) => {
      const target = prev.find((m) => m.id === mId);
      let updated;
      if (target?.isCustom) {
        updated = prev.filter((m) => m.id !== mId);
      } else {
        updated = prev.map((m) =>
          m.id === mId ? { ...m, selected: false, percentage: 0, comment: '' } : m
        );
      }

      const activeList = updated.filter((m) => m.selected);
      if (activeList.length > 0) {
        const equalShare = Math.floor(100 / activeList.length);
        const remainder = 100 - equalShare * activeList.length;
        return updated.map((m) => {
          if (!m.selected) return m;
          const activeIdx = activeList.findIndex((a) => a.id === m.id);
          return {
            ...m,
            percentage: equalShare + (activeIdx === 0 ? remainder : 0),
          };
        });
      }
      return updated;
    });
  };

  // Milestone comment update
  const handleMilestoneCommentChange = (mId, comment) => {
    setMilestones((prev) =>
      prev.map((m) => (m.id === mId ? { ...m, comment } : m))
    );
  };

  // Update milestone field (title, condition, date)
  const handleUpdateMilestoneField = (mId, field, value) => {
    setMilestones((prev) =>
      prev.map((m) => (m.id === mId ? { ...m, [field]: value } : m))
    );
  };

  // Active selected milestones
  const activeMilestones = useMemo(() => {
    if (!Array.isArray(milestones)) return [];
    return milestones
      .filter((m) => Boolean(m && m.selected))
      .map((m, idx) => ({
        ...m,
        number: idx + 1,
        label: typeof m.title === 'string' ? (m.isCustom ? m.title : `Jalon — ${m.title}`) : `Jalon ${idx + 1}`,
        amount: Math.round((numericAmount * (Number(m.percentage) || 0)) / 100),
      }));
  }, [milestones, numericAmount]);

  const totalPercent = activeMilestones.reduce((sum, m) => sum + (Number(m.percentage) || 0), 0);

  // Validate Step 1
  const handleNextFromStep1 = () => {
    setError('');
    if (offerType === 'partial' && localSelectedSiteIds.length === 0) {
      setError('Veuillez sélectionner au moins un projet pour votre offre d\'achat partielle.');
      return;
    }
    // Synchronisation automatique si un montant ou un tarif au MW a déjà été saisi
    if (numericAmount > 0 && totalSelectedMw > 0) {
      setRatePerMw(formatThousands(Math.round(numericAmount / totalSelectedMw)));
    } else if (parseThousands(ratePerMw) > 0 && totalSelectedMw > 0) {
      setAmountEur(formatThousands(Math.round(parseThousands(ratePerMw) * totalSelectedMw)));
    }
    setCurrentStep(2);
  };

  // Validate Step 2
  const handleNextFromStep2 = () => {
    setError('');
    if (isNaN(numericAmount) || numericAmount <= 0) {
      setError('Veuillez renseigner un montant valide en euros hors taxes.');
      return;
    }
    setCurrentStep(3);
  };

  // Final Submit
  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    setError('');

    if (isNaN(numericAmount) || numericAmount <= 0) {
      setError('Veuillez renseigner un montant valide en euros.');
      setCurrentStep(2);
      return;
    }

    if (offerType === 'partial' && localSelectedSiteIds.length === 0) {
      setError('Veuillez sélectionner au moins un projet pour votre offre partielle.');
      setCurrentStep(1);
      return;
    }

    if (activeMilestones.length === 0) {
      setError('Veuillez sélectionner au moins un jalon de paiement.');
      return;
    }

    if (totalPercent !== 100) {
      setError(`La somme des jalonnements de paiement doit être exactement égale à 100% (actuellement : ${totalPercent}%).`);
      return;
    }

    setIsSubmitting(true);

    try {
      const pName =
        targetPortfolio === 'edison'
          ? `Portefeuille EDISON (BESS ${selectedPowerKw === 1000 ? '1 MW' : '500 kW'}/site • ${totalSelectedMw.toFixed(1).replace('.', ',')} MW)`
          : targetPortfolio === 'faraday'
          ? `Portefeuille FARADAY (BESS ${selectedPowerKw === 1000 ? '1 MW' : '500 kW'}/site • ${totalSelectedMw.toFixed(1).replace('.', ',')} MW)`
          : 'Portefeuille HÉLIOS (PV)';

      const numericRatePerMw = parseThousands(ratePerMw) || (totalSelectedMw > 0 ? Math.round(numericAmount / totalSelectedMw) : 0);
      const valStr = numericRatePerMw > 0 ? `${formatThousands(numericRatePerMw)} € / ${unitLabel}` : '';

      const offerData = {
        portfolioId: targetPortfolio,
        portfolioName: pName,
        selectedPowerKw: isTargetBess ? selectedPowerKw : null,
        offerType,
        selectedSiteIds: offerType === 'total' ? [] : localSelectedSiteIds,
        selectedSitesCount: sitesToIncludeCount,
        amountEur: numericAmount,
        ratePerMw: numericRatePerMw,
        capacityMw: totalSelectedMw,
        capacityUnit: unitLabel,
        valuationPerMw: valStr,
        milestones: activeMilestones.map((m) => ({
          id: m.id,
          key: m.key || m.id,
          label: m.label,
          title: m.title,
          percentage: Number(m.percentage) || 0,
          amount: m.amount,
          targetCondition: m.targetCondition || '',
          targetDate: m.targetDate || '',
          comment: m.comment || '',
          isCustom: Boolean(m.isCustom),
        })),
        upfrontPercent: Number(activeMilestones[0]?.percentage) || 30,
        earnoutPercent: 100 - (Number(activeMilestones[0]?.percentage) || 30),
        comments,
      };

      if (mode === 'modify' && existingOffer) {
        modifyOffer(existingOffer.id, offerData);
        setSubmittedOffer({ ...existingOffer, ...offerData, status: 'submitted' });
      } else if (mode === 'counter_proposal' && existingOffer) {
        investorCounterOffer(existingOffer.id, {
          counterAmountEur: numericAmount,
          counterMilestones: offerData.milestones,
          counterComments: comments,
        });
        setSubmittedOffer({ ...existingOffer, amountEur: numericAmount, milestones: offerData.milestones, status: 'counter_by_investor' });
      } else {
        const result = submitOffer(offerData);
        await investorService.sendOfferNotification(result.offer);
        setSubmittedOffer(result.offer);
      }
    } catch (err) {
      setError('Une erreur est survenue lors de l\'enregistrement de votre offre.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetAndClose = () => {
    setSubmittedOffer(null);
    setAmountEur('');
    setRatePerMw('');
    setComments('');
    setError('');
    setCurrentStep(1);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-3xl max-w-3xl w-full p-5 sm:p-8 shadow-2xl relative my-6 text-slate-900">
        {/* Close button */}
        <button
          onClick={handleResetAndClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 p-1.5 rounded-xl hover:bg-slate-100 transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {submittedOffer ? (
          /* =============================================================== */
          /* ÉTAT : SUCCÈS SOUMISSION                                         */
          /* =============================================================== */
          <div className="text-center py-4 space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto text-2xl shadow-sm">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div>
              <span className="px-3 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-widest bg-emerald-50 text-emerald-700 border border-emerald-200 inline-block mb-2">
                {mode === 'counter_proposal' ? 'Contre-Proposition Transmise' : 'Proposition d\'Achat Enregistrée'}
              </span>
              <h3 className="text-2xl font-black text-slate-900">
                {mode === 'counter_proposal'
                  ? 'Votre contre-proposition a été transmise !'
                  : 'Offre indicative en cours d\'étude !'}
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Votre proposition est désormais visible sous la référence{' '}
                <strong className="text-amber-600 font-mono">{submittedOffer.id}</strong> avec le statut{' '}
                <span className="text-amber-700 font-bold bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">En cours d'étude</span>.
              </p>
            </div>

            <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 text-left text-xs space-y-2.5 max-w-lg mx-auto">
              <div className="flex justify-between">
                <span className="text-slate-500">Périmètre ciblé :</span>
                <span className="text-slate-900 font-bold">{submittedOffer.portfolioName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Typologie :</span>
                <span className="text-slate-800">
                  {submittedOffer.offerType === 'total'
                    ? `Totalité (${submittedOffer.selectedSitesCount} sites)`
                    : `Partiel (${submittedOffer.selectedSitesCount} site(s))` }
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2">
                <span className="text-slate-600 font-bold">Montant proposé :</span>
                <div className="text-right">
                  <span className="text-emerald-600 font-black font-mono text-base block">
                    {new Intl.NumberFormat('fr-FR').format(submittedOffer.amountEur)} € HT
                  </span>
                  {submittedOffer.valuationPerMw && (
                    <span className="text-[11px] text-slate-500 font-mono block">
                      Soit {submittedOffer.valuationPerMw}
                    </span>
                  )}
                </div>
              </div>

              {submittedOffer.milestones && submittedOffer.milestones.length > 0 && (
                <div className="pt-2 border-t border-slate-200 space-y-1.5">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">
                    Jalonnements de paiement arrêtés ({submittedOffer.milestones.length} jalons) :
                  </span>
                  {submittedOffer.milestones.map((m, idx) => (
                    <div key={idx} className="space-y-0.5 border-b border-slate-100 pb-1.5 last:border-0 last:pb-0">
                      <div className="flex justify-between text-[11px] text-slate-700">
                        <span>• {m.label || m.title}</span>
                        <span className="font-mono font-bold text-amber-600">
                          {m.percentage}% ({new Intl.NumberFormat('fr-FR').format(m.amount)} €)
                        </span>
                      </div>
                      {m.comment && (
                        <div className="text-[10px] text-slate-500 pl-3 italic">
                          "{m.comment}"
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Monsieur Yann BARBERIS (ENR COURTAGE) a été notifié. Il pourra soit accepter votre proposition, soit vous soumettre une contre-proposition directement sur votre tableau de bord.
            </p>

            <button
              onClick={handleResetAndClose}
              className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition shadow-md shadow-amber-500/20 cursor-pointer"
            >
              Fermer et revenir au tableau de bord
            </button>
          </div>
        ) : (
          /* =============================================================== */
          /* FORMULAIRE EN 3 ÉTAPES                                          */
          /* =============================================================== */
          <div className="space-y-5">
            {/* Header with Title & Step Indicator */}
            <div>
              <div className="flex items-center space-x-2 text-xs font-semibold text-amber-600 uppercase tracking-wider mb-1">
                <Coins className="w-4 h-4" />
                <span>
                  {mode === 'modify'
                    ? 'Modification de votre offre'
                    : mode === 'counter_proposal'
                    ? 'Formuler une Contre-Proposition'
                    : 'Proposition d\'Acquisition & Jalonnements'}
                </span>
              </div>
              <h3 className="text-xl font-black text-slate-900">
                {mode === 'modify'
                  ? 'Réviser les conditions de votre offre'
                  : mode === 'counter_proposal'
                  ? 'Ajuster le montant et les jalonnements'
                  : 'Faire une proposition d\'achat'}
              </h3>

              {/* 3 Step Progress Bar */}
              <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setCurrentStep(1)}
                  className={`text-left text-[11px] font-bold py-1.5 border-b-2 transition ${
                    currentStep === 1
                      ? 'border-amber-500 text-amber-600'
                      : currentStep > 1
                      ? 'border-emerald-500 text-emerald-600'
                      : 'border-slate-200 text-slate-400'
                  }`}
                >
                  1. Périmètre & Projets
                </button>
                <button
                  type="button"
                  onClick={() => numericAmount > 0 && setCurrentStep(2)}
                  className={`text-left text-[11px] font-bold py-1.5 border-b-2 transition ${
                    currentStep === 2
                      ? 'border-amber-500 text-amber-600'
                      : currentStep > 2
                      ? 'border-emerald-500 text-emerald-600'
                      : 'border-slate-200 text-slate-400'
                  }`}
                >
                  2. Tarif Proposé (€ HT)
                </button>
                <button
                  type="button"
                  onClick={() => numericAmount > 0 && setCurrentStep(3)}
                  className={`text-left text-[11px] font-bold py-1.5 border-b-2 transition ${
                    currentStep === 3
                      ? 'border-amber-500 text-amber-600'
                      : 'border-slate-200 text-slate-400'
                  }`}
                >
                  3. Sélection des Jalons
                </button>
              </div>
            </div>

            {error && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                <span className="font-medium">{error}</span>
              </div>
            )}

            {/* ============================================================= */}
            {/* ÉTAPE 1 : SÉLECTION DU PORTEFEUILLE ET PÉRIMÈTRE              */}
            {/* ============================================================= */}
            {currentStep === 1 && (
              <div className="space-y-4 animate-fadeIn">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Sélection du Portefeuille cible
                  </label>

                  {isLockedPortfolio ? (
                    <div className={`p-4 rounded-2xl border shadow-xs ${
                      targetPortfolio === 'edison'
                        ? 'bg-indigo-50/80 border-indigo-300 text-slate-900'
                        : targetPortfolio === 'faraday'
                        ? 'bg-cyan-50/80 border-cyan-300 text-slate-900'
                        : 'bg-amber-50/80 border-amber-300 text-slate-900'
                    }`}>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-3">
                          <span className="text-2xl">{targetStats.icon}</span>
                          <div>
                            <div className={`text-[10px] font-black uppercase tracking-wider ${
                              targetPortfolio === 'edison'
                                ? 'text-indigo-800'
                                : targetPortfolio === 'faraday'
                                ? 'text-cyan-800'
                                : 'text-amber-800'
                            }`}>
                              Portefeuille Sélectionné
                            </div>
                            <div className="text-sm font-black text-slate-900">
                              {targetStats.name} — {targetStats.label}
                            </div>
                          </div>
                        </div>
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold border ${
                          targetPortfolio === 'edison'
                            ? 'bg-indigo-100 text-indigo-800 border-indigo-200'
                            : targetPortfolio === 'faraday'
                            ? 'bg-cyan-100 text-cyan-800 border-cyan-200'
                            : 'bg-amber-100 text-amber-800 border-amber-200'
                        }`}>
                          En Cession
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setTargetPortfolio('helios');
                          setLocalSelectedSiteIds([]);
                        }}
                        className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                          targetPortfolio === 'helios'
                            ? 'bg-amber-50/80 border-amber-400 shadow-sm ring-1 ring-amber-300'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-base">☀️</span>
                          <span className="text-xs font-black text-slate-900">HÉLIOS (PV)</span>
                        </div>
                        <div className="text-[11px] text-slate-600 mt-1">{heliosStats.label}</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setTargetPortfolio('faraday');
                          setLocalSelectedSiteIds([]);
                        }}
                        className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                          targetPortfolio === 'faraday'
                            ? 'bg-cyan-50/80 border-cyan-400 shadow-sm ring-1 ring-cyan-300'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-base">🔋</span>
                          <span className="text-xs font-black text-slate-900">FARADAY (BESS)</span>
                        </div>
                        <div className="text-[11px] text-slate-600 mt-1">{faradayStats.label}</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setTargetPortfolio('edison');
                          setLocalSelectedSiteIds([]);
                        }}
                        className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                          targetPortfolio === 'edison'
                            ? 'bg-indigo-50/80 border-indigo-400 shadow-sm ring-1 ring-indigo-300'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-base">⚡</span>
                          <span className="text-xs font-black text-slate-900">EDISON (BESS)</span>
                        </div>
                        <div className="text-[11px] text-slate-600 mt-1">{edisonStats.label}</div>
                      </button>
                    </div>
                  )}
                </div>

                {/* Choix de configuration 500 kW BT (Option 1 - Défaut) vs 1 MW HTA (Option 2) pour FARADAY & EDISON */}
                {isTargetBess && (() => {
                  const pSet = portfolioSettings?.[targetPortfolio] || {};
                  const c500 = pSet.capex500kW ?? 204000;
                  const c1Mw = pSet.capex1MW ?? 318300;
                  const l500 = pSet.loyer500kW ?? 2000;
                  const l1Mw = pSet.loyer1MW ?? 4000;
                  const sitesN = availableSites.length || (targetPortfolio === 'edison' ? 20 : 26);
                  const mw500 = (sitesN * 0.5).toFixed(1).replace('.', ',');
                  const mw1 = (sitesN * 1.0).toFixed(1).replace('.', ',');
                  const pLabel = targetPortfolio === 'edison' ? 'EDISON' : 'FARADAY';
                  return (
                    <div className="p-3.5 rounded-2xl bg-cyan-50/60 border border-cyan-200 space-y-2">
                      <label className="block text-xs font-black text-cyan-950">
                        Configuration unitaire retenue sur {pLabel} (500 kW BT vs 1 MW HTA / site) *
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setSelectedPowerKw(500)}
                          className={`p-3 rounded-xl border-2 text-left transition cursor-pointer ${
                            selectedPowerKw === 500
                              ? 'bg-white border-cyan-500 text-slate-900 shadow-xs'
                              : 'bg-white/60 border-slate-200 text-slate-600 hover:bg-white'
                          }`}
                        >
                          <div className="font-black text-slate-900">Option 1 — 500 kW BT / site (Référence)</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {mw500} MW total • Loyer {new Intl.NumberFormat('fr-FR').format(l500)} €/an/site • CAPEX {(c500 / 1000).toFixed(0)} k€/site
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSelectedPowerKw(1000)}
                          className={`p-3 rounded-xl border-2 text-left transition cursor-pointer ${
                            selectedPowerKw === 1000
                              ? 'bg-white border-indigo-500 text-slate-900 shadow-xs'
                              : 'bg-white/60 border-slate-200 text-slate-600 hover:bg-white'
                          }`}
                        >
                          <div className="font-black text-slate-900">Option 2 — 1 MW HTA / site</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {mw1} MW total • Loyer {new Intl.NumberFormat('fr-FR').format(l1Mw)} €/an/site • CAPEX {(c1Mw / 1000).toFixed(1).replace('.', ',')} k€/site
                          </div>
                        </button>
                      </div>
                    </div>
                  );
                })()}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Étendue du périmètre d'acquisition
                  </label>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => setOfferType('total')}
                      className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                        offerType === 'total'
                          ? 'bg-amber-50/70 border-amber-400 text-slate-900 shadow-sm'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <div className="font-bold text-slate-900">Totalité du portefeuille</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        L'ensemble des sites sécurisés ({availableSites.length} sites)
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setOfferType('partial')}
                      className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                        offerType === 'partial'
                          ? 'bg-amber-50/70 border-amber-400 text-slate-900 shadow-sm'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <div className="font-bold text-slate-900">Achat Partiel (Sélection)</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {localSelectedSiteIds.length > 0
                          ? `${localSelectedSiteIds.length} / ${availableSites.length} site(s) sélectionné(s)`
                          : `Sélection parmi les ${availableSites.length} sites disponibles`}
                      </div>
                    </button>
                  </div>
                </div>

                {/* SÉLECTION DES PROJETS UNITAIRES POUR ACHAT PARTIEL */}
                {offerType === 'partial' && (
                  <div className="p-4 bg-slate-50 border border-amber-300/80 rounded-2xl space-y-3 animate-fadeIn">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-amber-900 block">
                          Sélectionnez les projets visés par votre offre ({localSelectedSiteIds.length} / {availableSites.length} sélectionné(s))
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Cochez les projets souhaités pour composer votre offre sur-mesure.
                        </span>
                      </div>

                      <div className="flex items-center space-x-1.5 text-xs">
                        <button
                          type="button"
                          onClick={handleSelectAllLocalSites}
                          className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-semibold transition flex items-center gap-1 cursor-pointer"
                        >
                          <CheckSquare className="w-3.5 h-3.5 text-amber-600" />
                          <span>Tout cocher</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleClearAllLocalSites}
                          className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-semibold transition cursor-pointer"
                        >
                          Tout décocher
                        </button>
                      </div>
                    </div>

                    {/* Search Bar */}
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={siteSearchTerm}
                        onChange={(e) => setSiteSearchTerm(e.target.value)}
                        placeholder="Filtrer les projets par commune, département, client..."
                        className="w-full pl-8 pr-8 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                      />
                      {siteSearchTerm && (
                        <button
                          type="button"
                          onClick={() => setSiteSearchTerm('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* List of sites */}
                    <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white pr-1">
                      {filteredModalSites.map((site) => {
                        const isChecked = localSelectedSiteIds.includes(site.id);
                        const powerText = site.kwc ? `${site.kwc} kWc` : `${site.kw || 500} kW`;

                        return (
                          <div
                            key={`${site.portfolioId}-${site.id}`}
                            onClick={() => handleToggleLocalSite(site.id)}
                            className={`p-2.5 flex items-center justify-between text-xs transition cursor-pointer ${
                              isChecked
                                ? 'bg-amber-50/80 text-slate-900'
                                : 'hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <div className="flex items-center space-x-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {}}
                                className="rounded border-slate-300 text-amber-500 focus:ring-0 shrink-0 cursor-pointer"
                              />
                              <div className="min-w-0 truncate">
                                <div className="flex items-center space-x-2">
                                  <span className="font-mono text-slate-400 text-[10px] font-bold">#{site.id}</span>
                                  <span className="font-bold text-slate-900 truncate text-xs">
                                    {site.name || site.ville}
                                  </span>
                                  <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-mono text-[10px] border border-slate-200">
                                    Dép {site.dept || (site.cp ? site.cp.substring(0, 2) : '-')}
                                  </span>
                                </div>
                                {site.client && (
                                  <div className="text-[10px] text-slate-400 truncate mt-0.5">
                                    Client : {site.client} • Typologie : {site.type}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="shrink-0 text-right ml-2">
                              <span className="font-mono font-bold text-amber-700 text-xs">
                                {powerText}
                              </span>
                            </div>
                          </div>
                        );
                      })}

                      {filteredModalSites.length === 0 && (
                        <div className="p-4 text-center text-xs text-slate-400">
                          Aucun projet ne correspond à votre recherche.
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="pt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={handleNextFromStep1}
                    className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center gap-2 cursor-pointer shadow-md shadow-amber-500/20"
                  >
                    <span>Étape suivante : Tarif proposé</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* ============================================================= */}
            {/* ÉTAPE 2 : MONTANT / TARIF GLOBAL PROPOSÉ                      */}
            {/* ============================================================= */}
            {currentStep === 2 && (
              <div className="space-y-4 animate-fadeIn">
                {/* Récapitulatif du périmètre retenu et de la puissance */}
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-2.5">
                    <span className="text-xl">☀️</span>
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Portefeuille HÉLIOS (PV) — {sitesToIncludeCount} projet(s)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {offerType === 'total' ? 'Intégralité du portefeuille' : 'Sélection sur-mesure de sites'}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Puissance cumulée
                    </span>
                    <span className="text-sm font-black text-amber-600 font-mono">
                      {totalSelectedMw.toLocaleString('fr-FR', { maximumFractionDigits: 3 })} {unitLabel}
                    </span>
                  </div>
                </div>

                {/* Saisie tarifaire sur la même ligne avec calcul automatique bidirectionnel */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Champ 1 : Tarif global proposé */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Tarif global proposé pour le périmètre retenu (€ HT) *
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        autoFocus
                        required
                        value={amountEur}
                        onChange={(e) => handleAmountChange(e.target.value)}
                        placeholder="—"
                        className="w-full pl-3.5 pr-20 py-3 bg-white border border-slate-300 rounded-xl text-slate-900 font-mono text-base font-semibold placeholder-slate-400 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition shadow-xs"
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500 font-mono">
                        EUR HT
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Montant global net vendeur pour l'ensemble du périmètre.
                    </p>
                  </div>

                  {/* Champ 2 : Tarif unitaire au MW / MWc */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Tarif unitaire proposé (€ HT / {unitLabel})
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={ratePerMw}
                        onChange={(e) => handleRatePerMwChange(e.target.value)}
                        placeholder="—"
                        className="w-full pl-3.5 pr-24 py-3 bg-white border border-slate-300 rounded-xl text-slate-900 font-mono text-base font-semibold placeholder-slate-400 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition shadow-xs"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-amber-700 font-mono bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                        € / {unitLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Calcul automatique sur la base de {totalSelectedMw.toLocaleString('fr-FR', { maximumFractionDigits: 3 })} {unitLabel}.
                    </p>
                  </div>
                </div>

                {/* Optional General Comments */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Remarques ou conditions suspensives globales (optionnel)
                  </label>
                  <textarea
                    rows={3}
                    value={comments}
                    onChange={(e) => setComments(e.target.value)}
                    placeholder="Précisez ici vos conditions suspensives souhaitées, calendrier cible ou remarques générales..."
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition shadow-xs"
                  />
                </div>

                <div className="pt-3 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setCurrentStep(1)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Retour</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleNextFromStep2}
                    className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center gap-2 cursor-pointer shadow-md shadow-amber-500/20"
                  >
                    <span>Étape suivante : Sélection des jalons</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* ============================================================= */}
            {/* ÉTAPE 3 : GESTION DES JALONS AVEC AJOUT, SUPPRESSION ET COMMENTAIRES */}
            {/* ============================================================= */}
            {currentStep === 3 && (
              <div className="space-y-4 animate-fadeIn">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-800">
                      Sélectionnez vos jalons de paiement et affectez leurs pourcentages
                    </label>
                    <span className="text-[11px] text-slate-500">
                      Cochez les jalons, ajustez les % et ajoutez des commentaires ou jalons sur-mesure.
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleAddMilestone}
                      className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-amber-700" />
                      <span>Ajouter un jalon</span>
                    </button>

                    <div className={`text-xs font-mono font-bold px-3 py-1 rounded-xl border ${
                      totalPercent === 100
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-300'
                    }`}>
                      Total : {totalPercent}% / 100%
                    </div>
                  </div>
                </div>

                {/* The List of Milestones */}
                <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                  {milestones.map((m, idx) => {
                    const isSelected = Boolean(m && m.selected);
                    const percentVal = Number(m.percentage) || 0;
                    const computedEur = Math.round((numericAmount * percentVal) / 100);

                    return (
                      <div
                        key={m.id || `m-${idx}`}
                        className={`p-3.5 rounded-2xl border transition ${
                          isSelected
                            ? 'bg-amber-50/40 border-amber-400 shadow-sm'
                            : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          {/* Checkbox and Title/Description */}
                          <div className="flex items-start space-x-2.5 flex-grow min-w-0">
                            <button
                              type="button"
                              onClick={() => handleToggleMilestone(m.id)}
                              className="mt-0.5 text-amber-600 shrink-0 cursor-pointer"
                            >
                              {isSelected ? (
                                <CheckSquare className="w-4 h-4 text-amber-600" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-400" />
                              )}
                            </button>

                            <div className="min-w-0 flex-grow">
                              {m.isCustom ? (
                                <div className="space-y-1">
                                  <input
                                    type="text"
                                    value={m.title || ''}
                                    onChange={(e) => handleUpdateMilestoneField(m.id, 'title', e.target.value)}
                                    placeholder="Intitulé du jalon personnalisé..."
                                    className="w-full text-xs font-bold text-slate-900 bg-white border border-slate-300 rounded-lg px-2 py-1 focus:outline-none focus:border-amber-500"
                                  />
                                  <input
                                    type="text"
                                    value={m.targetCondition || ''}
                                    onChange={(e) => handleUpdateMilestoneField(m.id, 'targetCondition', e.target.value)}
                                    placeholder="Modalité / Condition suspensive de déclenchement..."
                                    className="w-full text-[10px] text-slate-600 bg-white border border-slate-200 rounded-lg px-2 py-0.5 focus:outline-none focus:border-amber-500"
                                  />
                                </div>
                              ) : (
                                <div onClick={() => handleToggleMilestone(m.id)} className="cursor-pointer">
                                  <div className={`text-xs font-bold ${isSelected ? 'text-slate-900' : 'text-slate-600'}`}>
                                    Jalon {idx + 1} — {m.title}
                                  </div>
                                  <div className="text-[10px] text-slate-500 mt-0.5">
                                    {m.targetCondition}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Percent & Amount input + Trash button */}
                          <div className="flex items-center space-x-2 shrink-0">
                            {isSelected ? (
                              <>
                                <div className="text-right">
                                  <div className="text-[10px] text-slate-500 font-mono">
                                    {formatThousands(computedEur)} €
                                  </div>
                                </div>
                                <div className="flex items-center space-x-1">
                                  <input
                                    type="number"
                                    min="1"
                                    max="100"
                                    value={percentVal}
                                    onChange={(e) => handlePercentageChange(m.id, e.target.value)}
                                    className="w-14 px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs text-amber-700 font-bold font-mono text-right focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                                  />
                                  <span className="text-xs text-slate-500 font-mono">%</span>
                                </div>
                              </>
                            ) : null}

                            {/* Delete/Remove milestone button */}
                            <button
                              type="button"
                              onClick={() => handleDeleteMilestone(m.id)}
                              title="Supprimer ce jalon"
                              className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Comment box for this specific milestone */}
                        {isSelected && (
                          <div className="mt-2.5 pt-2 border-t border-slate-200/70 flex items-center gap-2">
                            <MessageSquare className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <input
                              type="text"
                              value={m.comment || ''}
                              onChange={(e) => handleMilestoneCommentChange(m.id, e.target.value)}
                              placeholder="Commentaire ou modalité particulière pour ce jalon (optionnel)..."
                              className="w-full px-2.5 py-1 text-[11px] bg-white border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Recap Bar */}
                <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 text-xs flex items-center justify-between">
                  <div className="text-slate-700">
                    <span>Montant total : </span>
                    <strong className="text-emerald-700 font-bold font-mono">
                      {formatThousands(numericAmount)} € HT
                    </strong>
                    <span className="text-slate-500 ml-2">({activeMilestones.length} jalon(s) actif(s))</span>
                  </div>
                  <div className={`font-mono font-bold ${totalPercent === 100 ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {totalPercent === 100 ? '✓ Total 100% OK' : `Reste à affecter : ${100 - totalPercent}%`}
                  </div>
                </div>

                {/* Navigation & Submit Buttons */}
                <div className="pt-3 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setCurrentStep(2)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Retour au montant</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={isSubmitting || totalPercent !== 100 || activeMilestones.length === 0}
                    className="px-6 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold rounded-xl text-xs shadow-md shadow-amber-500/20 transition flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {isSubmitting ? (
                      <span>Transmission en cours...</span>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {mode === 'modify'
                            ? 'Enregistrer les modifications'
                            : mode === 'counter_proposal'
                            ? 'Transmettre la contre-proposition'
                            : 'Transmettre l\'offre avec jalonnements'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
