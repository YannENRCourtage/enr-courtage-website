/**
 * Moteur Financier Clean Horizon (20 ans • 2027-2046) — Portefeuilles BESS Stand-Alone (FARADAY & EDISON)
 *
 * Paramétrage strict (Dossiers Prêteurs 2026-12-23 • Pour Compte Tiers) :
 * - Configuration 1 (référence par défaut) : 500 kW BT (2 × 250 kVA) / site (1 044 kWh • 4 armoires CESC Mercury 261 • CAPEX 204 000 €/site • Loyer 2 000 €/an)
 * - Configuration 2 (extension HTA 20 kV) : 1 MW HTA / site (2 088 kWh • 8 armoires BESS • CAPEX 318 300 €/site • Loyer 4 000 €/an)
 * - Financement : Dette Senior 80% / Fonds Propres 20%, 12 ans (Post-prêt 8 ans), taux 4,30% tout compris
 * - Modèle de revenus : Clean Horizon Scénario Central 20 ans (1 cycle/jour, rendement AC-AC 88%, dispo 98%, dégradation 1,37%/an, agrégateur 12%)
 * - TURPE 7 avec bonus stockage CRE (Délibération CRE 2025-227)
 */

// Courbe officielle Clean Horizon — Scénario Central (base 500 kW / 1 044 kWh par site, en € HT bruts)
export const CLEAN_HORIZON_20Y = [
  { year: 1,  calendarYear: 2027, trading: 10840, afrrCap: 56910, afrrEnergy: 32520, capacityMech: 8130, totalBrut: 108400 },
  { year: 2,  calendarYear: 2028, trading: 31414, afrrCap: 28227, afrrEnergy: 21944, capacityMech: 9471, totalBrut: 91056 },
  { year: 3,  calendarYear: 2029, trading: 38902, afrrCap: 23988, afrrEnergy: 17968, capacityMech: 8984, totalBrut: 89842 },
  { year: 4,  calendarYear: 2030, trading: 35864, afrrCap: 23116, afrrEnergy: 17337, capacityMech: 8669, totalBrut: 84986 },
  { year: 5,  calendarYear: 2031, trading: 41478, afrrCap: 23675, afrrEnergy: 20739, capacityMech: 8806, totalBrut: 94698 },
  { year: 6,  calendarYear: 2032, trading: 39620, afrrCap: 22011, afrrEnergy: 18867, capacityMech: 9344, totalBrut: 89842 },
  { year: 7,  calendarYear: 2033, trading: 40680, afrrCap: 20916, afrrEnergy: 17991, capacityMech: 9041, totalBrut: 88628 },
  { year: 8,  calendarYear: 2034, trading: 40772, afrrCap: 20343, afrrEnergy: 16292, capacityMech: 8793, totalBrut: 86200 },
  { year: 9,  calendarYear: 2035, trading: 39433, afrrCap: 18187, afrrEnergy: 18187, capacityMech: 9179, totalBrut: 84986 },
  { year: 10, calendarYear: 2036, trading: 40878, afrrCap: 17592, afrrEnergy: 18867, capacityMech: 7649, totalBrut: 84986 },
  { year: 11, calendarYear: 2037, trading: 39943, afrrCap: 18017, afrrEnergy: 19292, capacityMech: 7734, totalBrut: 84986 },
  { year: 12, calendarYear: 2038, trading: 40793, afrrCap: 16997, afrrEnergy: 19037, capacityMech: 8159, totalBrut: 84986 },
  { year: 13, calendarYear: 2039, trading: 40672, afrrCap: 16919, afrrEnergy: 16919, capacityMech: 6833, totalBrut: 81343 },
  { year: 14, calendarYear: 2040, trading: 39773, afrrCap: 17125, afrrEnergy: 15073, capacityMech: 6944, totalBrut: 78915 },
  { year: 15, calendarYear: 2041, trading: 39773, afrrCap: 17125, afrrEnergy: 15073, capacityMech: 6944, totalBrut: 78915 },
  { year: 16, calendarYear: 2042, trading: 40483, afrrCap: 16888, afrrEnergy: 14836, capacityMech: 6708, totalBrut: 78915 },
  { year: 17, calendarYear: 2043, trading: 41106, afrrCap: 17709, afrrEnergy: 14183, capacityMech: 7131, totalBrut: 80129 },
  { year: 18, calendarYear: 2044, trading: 41106, afrrCap: 17709, afrrEnergy: 14183, capacityMech: 7131, totalBrut: 80129 },
  { year: 19, calendarYear: 2045, trading: 42352, afrrCap: 18245, afrrEnergy: 14613, capacityMech: 7347, totalBrut: 82557 },
  { year: 20, calendarYear: 2046, trading: 43598, afrrCap: 18782, afrrEnergy: 15042, capacityMech: 7564, totalBrut: 84986 },
];

// Configurations Pour Compte Tiers (500 kW vs 1 MW)
export const FARADAY_CONFIGS = {
  500: {
    powerKw: 500,
    powerMw: 0.5,
    capacityKwh: 1044,
    capacityMwh: 1.044,
    nbArmoires: 4,
    label: '500 kW BT (2 × 250 kVA) / site',
    shortLabel: '500 kW BT',
    capexUnitTiers: 204000, // 204 000 € / site (Pour Compte Tiers • BT 2 × 250 kVA)
    loyerAn1Unit: 2000,     // 2 000 € / an / site sur 20 ans (+1,5%/an)
    maintenanceAn1Unit: 1500, // 3 €/kW
    turpeAn1Unit: 8420,     // TURPE 7 BT > 36 kVA C4 avec bonus stockage CRE (vs 11 058 € sans bonus)
    turpeSansBonusUnit: 11058,
    cfeAnUnit: 1000,        // Exonérée An 1
    taxeFonciereAnUnit: 500,
    architecture: '4 armoires BESS CESC Mercury 261 (125 kW / 261 kWh)',
    raccordement: 'BT (2 × 250 kVA — 2 branchements C4 Enedis)',
    capexBreakdown: {
      origination: {
        label: 'Origine & Développement',
        pct: 9,
        total: 17500,
        items: [
          { label: 'Sécurisation foncière', amount: 10000 },
          { label: 'Urbanisme (DP)', amount: 600 },
          { label: 'Huissier (Constat affichage)', amount: 600 },
          { label: 'Géomètre', amount: 1800 },
          { label: 'Notaire (Bail emphytéotique)', amount: 4500 },
        ],
      },
      works: {
        label: 'Travaux & Matériel',
        pct: 79,
        total: 161500,
        items: [
          { label: 'Batteries (4 arm. 125 kW CESC Mercury 261)', amount: 140000 },
          { label: 'Génie Civil (Dalle béton < 20 m²)', amount: 6500 },
          { label: 'Installation & Mise en service', amount: 15000 },
        ],
      },
      grid: {
        label: 'Raccordement Enedis BT',
        pct: 12,
        total: 25000,
        items: [
          { label: '2 branchements BT C4 × 12 500 € (50 k€/MW)', amount: 25000 },
        ],
      },
    },
  },
  1000: {
    powerKw: 1000,
    powerMw: 1.0,
    capacityKwh: 2088,
    capacityMwh: 2.088,
    nbArmoires: 8,
    label: '1 MW / site',
    shortLabel: '1 MW',
    capexUnitTiers: 318300, // 318 300 € / site (Modèle Prêteur 2026-11-30 • 1 MW HTA 20 kV)
    loyerAn1Unit: 4000,     // 4 000 € / an / site sur 20 ans (+1,5%/an)
    maintenanceAn1Unit: 3000,
    turpeAn1Unit: 11160,    // TURPE 7 HTA 1 MW avec bonus stockage CRE (vs 15 318 € sans bonus)
    turpeSansBonusUnit: 15318,
    cfeAnUnit: 1300,        // Exonérée An 1
    taxeFonciereAnUnit: 700,
    architecture: '8 armoires BESS (125 kW / 261 kWh)',
    raccordement: 'HTA / 20 kV Enedis (Poste livraison + Transfo 1 000 kVA)',
  },
};

function calculateIS(baseImposable, seuil = 42500, tauxReduit = 0.15, tauxNormal = 0.25) {
  if (!baseImposable || baseImposable <= 0) return 0;
  if (baseImposable <= seuil) return baseImposable * tauxReduit;
  return seuil * tauxReduit + (baseImposable - seuil) * tauxNormal;
}

function calculateAnnuityPmt(rateDecimal, nper, principal) {
  if (!principal || principal <= 0 || !nper || nper <= 0) return 0;
  if (!rateDecimal || rateDecimal <= 0) return principal / nper;
  const pvif = Math.pow(1 + rateDecimal, nper);
  return (rateDecimal * principal * pvif) / (pvif - 1);
}

function npv(rate, flows) {
  if (!flows || flows.length === 0) return 0;
  return flows.reduce((sum, val, idx) => sum + val / Math.pow(1 + rate, idx + 1), 0);
}

function irr(cashFlows) {
  if (!cashFlows || cashFlows.length < 2) return 0;
  const hasNeg = cashFlows.some((c) => c < 0);
  const hasPos = cashFlows.some((c) => c > 0);
  if (!hasNeg || !hasPos) return 0;

  let lo = -0.95;
  let hi = 5.0;
  const evalNpv = (r) => cashFlows.reduce((s, c, t) => s + c / Math.pow(1 + r, t), 0);

  for (let i = 0; i < 300; i++) {
    const mid = (lo + hi) / 2;
    const val = evalNpv(mid);
    if (Math.abs(val) < 1e-5) return mid;
    if (val > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function calculateDiscountedPayback(initialInvestment, cashFlows, discountRate = 0.07) {
  if (!initialInvestment || initialInvestment <= 0) return 0;
  let cumulative = -initialInvestment;
  for (let t = 0; t < cashFlows.length; t++) {
    const discounted = cashFlows[t] / Math.pow(1 + discountRate, t + 1);
    if (cumulative + discounted >= 0 && discounted > 0) {
      return t + (-cumulative) / discounted;
    }
    cumulative += discounted;
  }
  const avg = cashFlows.length > 0 ? cashFlows.reduce((a, b) => a + b, 0) / cashFlows.length : 0;
  return avg > 0 ? initialInvestment / avg : 20;
}

/**
 * Calcule le Business Plan consolidé 20 ans du portefeuille FARADAY
 * (Modèle Clean Horizon • Pour Compte Tiers • Avec Dette Senior 80/20 sur 12 ans à 4,30%)
 */
export function computeFaradayModel({
  powerKw = 500,
  nbSites = 26,
  overrides = {},
  includeStressTests = true,
} = {}) {
  const tierKey = Number(powerKw) === 1000 ? 1000 : 500;
  const cfg = FARADAY_CONFIGS[tierKey];
  const sitesCount = Math.max(1, Number(nbSites) || 26);
  const scalePerSite = cfg.powerKw / 500; // 1 for 500 kW, 2 for 1 MW
  const totalScale = scalePerSite * sitesCount;

  // Paramètres modifiables par l'Admin dans Gestion des Portefeuilles
  const capexUnit = Number(overrides.capexUnit ?? cfg.capexUnitTiers);
  const loyerAn1Unit = Number(overrides.loyerAn1Unit ?? cfg.loyerAn1Unit);
  const debtSharePct = Number(overrides.debtSharePct ?? 80);
  const loanYears = Number(overrides.loanYears ?? 12);
  const allInRatePct = Number(overrides.allInRatePct ?? 4.30);
  const horizonYears = 20;
  const discountRate = 0.07;

  // Paramètres techniques Clean Horizon (+ surcharges stress-tests)
  const efficiency = 0.88; // 88% AC-AC
  const availability = 0.98; // 98%
  const effDispoCoeff = efficiency * availability; // 86,24%
  const revenueFactor = Number(overrides.revenueFactor ?? 1);
  const batteryDegradation = Number(overrides.batteryDegradation ?? 0.0137); // 1,37%/an
  const aggregatorFeeRate = Number(overrides.aggregatorFeeRate ?? 0.12); // 12%
  const opexFactor = Number(overrides.opexFactor ?? 1);
  const turpeAn1Unit = Number(overrides.turpeAn1Unit ?? cfg.turpeAn1Unit);
  const opexInflation = 0.015; // +1,5%/an

  const totalPowerMw = (cfg.powerKw * sitesCount) / 1000;
  const totalCapacityMwh = (cfg.capacityKwh * sitesCount) / 1000;
  const capexTotal = capexUnit * sitesCount;
  const detteInitiale = capexTotal * (debtSharePct / 100);
  const fondsPropres = capexTotal - detteInitiale;
  const allInRate = allInRatePct / 100;
  const annuiteDette = calculateAnnuityPmt(allInRate, loanYears, detteInitiale);

  const assuranceAn1Unit = Math.round(capexUnit * 0.01); // 1% du CAPEX

  let capitalRestantDu = detteInitiale;
  let runningTreasury = 0;
  const rows = [];

  for (let t = 1; t <= horizonYears; t++) {
    const ch = CLEAN_HORIZON_20Y[t - 1];
    const infl = Math.pow(1 + opexInflation, t - 1);
    const capDeg = Math.pow(1 - batteryDegradation, t - 1);

    // 1. Revenus bruts par pilier Clean Horizon
    const tradingBrut = ch.trading * totalScale * revenueFactor;
    const afrrCapBrut = ch.afrrCap * totalScale * revenueFactor;
    const afrrEnergyBrut = ch.afrrEnergy * totalScale * revenueFactor;
    const capacityMechBrut = ch.capacityMech * totalScale * revenueFactor;
    const caBrut = tradingBrut + afrrCapBrut + afrrEnergyBrut + capacityMechBrut;

    // 2. Revenus nets corrigés (Dispo 98% × Rendement 88% × Vieillissement 1,37%/an)
    const caCorrige = caBrut * effDispoCoeff * capDeg;

    // 3. OPEX détaillés
    const maintenance = cfg.maintenanceAn1Unit * sitesCount * infl * opexFactor;
    const assurance = assuranceAn1Unit * sitesCount * infl * opexFactor;
    const fraisAgregateur = caCorrige * aggregatorFeeRate;
    const turpe7 = turpeAn1Unit * sitesCount * infl * opexFactor;
    const loyer = loyerAn1Unit * sitesCount * infl * opexFactor;
    const cfe = t === 1 ? 0 : cfg.cfeAnUnit * sitesCount * infl * opexFactor;
    const taxeFonciere = cfg.taxeFonciereAnUnit * sitesCount * infl * opexFactor;
    const opexTotal = maintenance + assurance + fraisAgregateur + turpe7 + loyer + cfe + taxeFonciere;

    // 4. EBITDA
    const ebitda = caCorrige - opexTotal;
    const margeEbitda = caCorrige > 0 ? (ebitda / caCorrige) * 100 : 0;

    // 5. Dette, Amortissement & IS
    const capitalDebut = t <= loanYears ? capitalRestantDu : 0;
    const interets = t <= loanYears && capitalDebut > 0 ? capitalDebut * allInRate : 0;
    const serviceDette = t <= loanYears && detteInitiale > 0 ? annuiteDette : 0;
    const principal = t <= loanYears ? Math.min(capitalDebut, Math.max(0, serviceDette - interets)) : 0;
    const capitalFin = Math.max(0, capitalDebut - principal);

    const amortissement = capexTotal / horizonYears;
    const ebit = ebitda - amortissement;
    const ebt = ebit - interets;
    const is = calculateIS(ebt);
    const isNonLevier = calculateIS(ebit);
    const resultatNet = ebt - is;

    const cfads = ebitda - is;
    const cashflow = cfads - serviceDette; // FCFE
    const fcff = ebitda - isNonLevier;
    runningTreasury += cashflow;

    const dscr = t <= loanYears && serviceDette > 0 ? cfads / serviceDette : null;
    const icr = t <= loanYears && interets > 0 ? ebit / interets : null;

    rows.push({
      year: ch.calendarYear,
      yearIndex: t,
      tradingBrut: Math.round(tradingBrut),
      afrrCapBrut: Math.round(afrrCapBrut),
      afrrEnergyBrut: Math.round(afrrEnergyBrut),
      capacityMechBrut: Math.round(capacityMechBrut),
      caBrut: Math.round(caBrut),
      ca: Math.round(caCorrige),
      opex: Math.round(opexTotal),
      ebitda: Math.round(ebitda),
      margeEbitda,
      dette: Math.round(serviceDette),
      interets: Math.round(interets),
      principal: Math.round(principal),
      is: Math.round(is),
      resultatNet: Math.round(resultatNet),
      cfads: Math.round(cfads),
      cashflow: Math.round(cashflow),
      fcff: Math.round(fcff),
      cumul: Math.round(runningTreasury),
      dscr,
      icr,
      turpe7: Math.round(turpe7),
      loyer: Math.round(loyer),
    });

    capitalRestantDu = capitalFin;
  }

  const loanRows = rows.filter((r) => r.dscr !== null);
  const dscrValues = loanRows.map((r) => r.dscr);
  const icrValues = loanRows.filter((r) => r.icr !== null).map((r) => r.icr);
  const dscrMin = dscrValues.length > 0 ? Math.min(...dscrValues) : 0;
  const dscrMoyen = dscrValues.length > 0 ? dscrValues.reduce((a, b) => a + b, 0) / dscrValues.length : 0;
  const icrMin = icrValues.length > 0 ? Math.min(...icrValues) : 0;
  const compliantLoanYears = dscrValues.filter((v) => v >= 1.2).length;

  const vanCfadsLoan = npv(allInRate, loanRows.map((r) => r.cfads));
  const vanCfadsLife = npv(allInRate, rows.map((r) => r.cfads));
  const llcr = detteInitiale > 0 ? vanCfadsLoan / detteInitiale : 0;
  const plcr = detteInitiale > 0 ? vanCfadsLife / detteInitiale : 0;

  const triProjet = irr([-capexTotal, ...rows.map((r) => r.fcff)]) * 100;
  const triEquity = irr([-fondsPropres, ...rows.map((r) => r.cashflow)]) * 100;
  const paybackActualise = calculateDiscountedPayback(capexTotal, rows.map((r) => r.fcff), discountRate);
  const paybackSimple = calculateDiscountedPayback(capexTotal, rows.map((r) => r.ebitda), 0);
  const vanProjet = npv(discountRate, rows.map((r) => r.fcff)) - capexTotal;
  const vanEquity = npv(discountRate, rows.map((r) => r.cashflow)) - fondsPropres;

  const y1 = rows[0];
  const sum = (k) => rows.reduce((a, r) => a + (r[k] || 0), 0);

  // Ventilation des 4 piliers de revenus Clean Horizon (An 1 brut & moyenne 20 ans)
  const totalBrut20y = sum('caBrut');
  const trading20y = sum('tradingBrut');
  const afrrCap20y = sum('afrrCapBrut');
  const afrrEnergy20y = sum('afrrEnergyBrut');
  const capMech20y = sum('capacityMechBrut');

  const pillarsAn1 = [
    {
      name: '1. aFRR Capacity Reservation (Réserve secondaire capacité)',
      value: y1.afrrCapBrut,
      pct: ((y1.afrrCapBrut / y1.caBrut) * 100).toFixed(1) + '%',
      pct20y: ((afrrCap20y / totalBrut20y) * 100).toFixed(1) + '%',
      color: '#0ea5e9',
    },
    {
      name: '2. aFRR Energy Activation (Activation énergie secondaire)',
      value: y1.afrrEnergyBrut,
      pct: ((y1.afrrEnergyBrut / y1.caBrut) * 100).toFixed(1) + '%',
      pct20y: ((afrrEnergy20y / totalBrut20y) * 100).toFixed(1) + '%',
      color: '#06b6d4',
    },
    {
      name: '3. Trading (MA, DA, ID — Arbitrage Spot & Intraday)',
      value: y1.tradingBrut,
      pct: ((y1.tradingBrut / y1.caBrut) * 100).toFixed(1) + '%',
      pct20y: ((trading20y / totalBrut20y) * 100).toFixed(1) + '%',
      color: '#2563eb',
    },
    {
      name: '4. Capacity Mechanism (Mécanisme de capacité RTE)',
      value: y1.capacityMechBrut,
      pct: ((y1.capacityMechBrut / y1.caBrut) * 100).toFixed(1) + '%',
      pct20y: ((capMech20y / totalBrut20y) * 100).toFixed(1) + '%',
      color: '#1e3a8a',
    },
  ];

  // Gain TURPE 7 annuel consolidé (Bonus stockage CRE 2025-227)
  const turpeGainAn1 = (cfg.turpeSansBonusUnit - turpeAn1Unit) * sitesCount;

  const totals20y = {
    caBrut: totalBrut20y,
    caCorrige: sum('ca'),
    opex: sum('opex'),
    ebitda: sum('ebitda'),
    resultatNet: sum('resultatNet'),
    serviceDette: sum('dette'),
    cashflow: sum('cashflow'),
    tresoreriePostPret: rows.filter((r) => r.yearIndex > loanYears).reduce((a, r) => a + r.cashflow, 0),
  };

  let stressTests = [];
  let safetyMargins = null;

  if (includeStressTests) {
    const runScenario = (label, scenarioOverrides = {}, isBase = false) => {
      const m = isBase
        ? { dscrMin, dscrMoyen, triProjet, vanProjet: Math.round(vanProjet), totals20y }
        : computeFaradayModel({
            powerKw: tierKey,
            nbSites: sitesCount,
            overrides: { ...overrides, ...scenarioOverrides },
            includeStressTests: false,
          });
      return {
        label,
        isBase,
        dscrMin: m.dscrMin,
        dscrMoyen: m.dscrMoyen,
        triProjet: m.triProjet,
        vanProjet: m.vanProjet,
        cashflowCumule: m.totals20y.cashflow,
      };
    };

    const turpeSansBonusLabel = new Intl.NumberFormat('fr-FR').format(cfg.turpeSansBonusUnit);
    const turpeStressDesc = tierKey === 500
      ? `5. Stress-Test Sans Bonus TURPE 7 (BT C4 standard ${turpeSansBonusLabel} €/site)`
      : `5. Stress-Test Sans Bonus TURPE 7 (HTA standard ${turpeSansBonusLabel} €/site)`;
    stressTests = [
      runScenario('1. Cas de Base (Scénario Central Clean Horizon)', {}, true),
      runScenario('2. Cas Bas — Revenus Marché -15 %', { revenueFactor: 0.85 }),
      runScenario('3. Cas Haut — Revenus Marché +15 %', { revenueFactor: 1.15 }),
      runScenario('4. Stress-Test Vieillissement Batterie (2,00 % / an)', { batteryDegradation: 0.02 }),
      runScenario(turpeStressDesc, { turpeAn1Unit: cfg.turpeSansBonusUnit }),
      runScenario('6. Stress-Test Commission Agrégateur à 15 % & OPEX +15 %', { aggregatorFeeRate: 0.15, opexFactor: 1.15 }),
      runScenario('7. Stress-Test Hausse Taux d\'Intérêt Bancaire (+100 bps)', { allInRatePct: allInRatePct + 1.0 }),
      runScenario('8. Stress Combiné Sévère (Revenus -15 % + Sans Bonus TURPE 7)', { revenueFactor: 0.85, turpeAn1Unit: cfg.turpeSansBonusUnit }),
    ];

    // Calcul des marges de sécurité (baisse revenus tolérée avant DSCR = 1,10x et DSCR = 1,00x)
    const findRevenueDropForDscr = (targetDscr) => {
      let lo = 0.2;
      let hi = 1.0;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        const m = computeFaradayModel({
          powerKw: tierKey,
          nbSites: sitesCount,
          overrides: { ...overrides, revenueFactor: mid },
          includeStressTests: false,
        });
        if (m.dscrMin >= targetDscr) hi = mid;
        else lo = mid;
      }
      return -((1 - (lo + hi) / 2) * 100);
    };

    safetyMargins = {
      dropBeforeDscr110Pct: findRevenueDropForDscr(1.1),
      dropBeforeDscr100Pct: findRevenueDropForDscr(1.0),
      baseDscrMin: dscrMin,
      compliantLoanYears,
      loanYears,
    };
  }

  return {
    powerKw: cfg.powerKw,
    powerMw: cfg.powerMw,
    capacityKwh: cfg.capacityKwh,
    capacityMwh: cfg.capacityMwh,
    nbArmoires: cfg.nbArmoires,
    architecture: cfg.architecture,
    raccordement: cfg.raccordement,
    nbSites: sitesCount,
    totalPowerMw,
    totalCapacityMwh,
    capexUnit,
    capexTotal,
    detteInitiale: Math.round(detteInitiale),
    fondsPropres: Math.round(fondsPropres),
    debtSharePct,
    loanYears,
    postLoanYears: horizonYears - loanYears,
    allInRatePct,
    annuiteDette: Math.round(annuiteDette),
    loyerAn1Unit,
    loyerAn1Total: loyerAn1Unit * sitesCount,
    caBrutAn1: y1.caBrut,
    caCorrigeAn1: y1.ca,
    caUnitBrutAn1: Math.round(y1.caBrut / sitesCount),
    caUnitCorrigeAn1: Math.round(y1.ca / sitesCount),
    opexAn1: y1.opex,
    ebitdaAn1: y1.ebitda,
    margeEbitdaAn1: y1.margeEbitda,
    margeEbitdaMoy: totals20y.caCorrige > 0 ? (totals20y.ebitda / totals20y.caCorrige) * 100 : 0,
    ebitdaUnitAn1: Math.round(y1.ebitda / sitesCount),
    paybackUnitAn1: y1.ebitda > 0 ? capexUnit / (y1.ebitda / sitesCount) : 0,
    capexBreakdown: cfg.capexBreakdown || null,
    turpeAn1Total: y1.turpe7,
    turpeSansBonusTotal: cfg.turpeSansBonusUnit * sitesCount,
    turpeGainAn1,
    triProjet,
    triEquity,
    paybackActualise,
    paybackSimple,
    vanProjet: Math.round(vanProjet),
    vanEquity: Math.round(vanEquity),
    dscrMin,
    dscrMoyen,
    icrMin,
    llcr,
    plcr,
    compliantLoanYears,
    isBankCompliant: dscrMin >= 1.2,
    pillarsAn1,
    rows,
    totals20y,
    stressTests,
    safetyMargins,
  };
}
