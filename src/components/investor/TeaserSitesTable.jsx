import React, { useState, useMemo } from 'react';
import {
  Search,
  X,
  FileText,
  MapPin,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Eye,
  Copy,
  Check,
  Coins,
  CheckSquare,
  Square,
  ShieldCheck,
  Zap,
  Plus,
  Trash2,
  Tag,
  ShieldAlert,
  RotateCcw,
  Building,
  PlusCircle,
  Edit3,
  SlidersHorizontal,
} from 'lucide-react';
import { useInvestorStore, resolvePortfolioKey } from '@/stores/useInvestorStore';
import { getDocumentsForSite, downloadOrViewDoc } from '@/services/dataRoomDocumentService';

export default function TeaserSitesTable({
  sites = [],
  portfolio,
  selectedSiteIds = [],
  onToggleSiteSelect = null,
  onSelectAll = null,
  onClearSelection = null,
  onOpenOfferModal = null,
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeModalSite, setActiveModalSite] = useState(null);
  const [copiedField, setCopiedField] = useState(null);
  const [isAddSiteModalOpen, setIsAddSiteModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState(null);
  const [editingSiteData, setEditingSiteData] = useState({});

  const {
    currentInvestor,
    soldSites = { helios: [], volta: [] },
    deletedSites = { helios: [], volta: [] },
    customSites = { helios: [], volta: [] },
    modifiedSites = { helios: {}, volta: {} },
    toggleSoldSite,
    deleteSite,
    deleteBatchSites,
    restoreSite,
    addCustomSite,
    updateSite,
    batchUpdateSites,
    customDataRoom,
    deletedDefaultDocs,
    documentSiteAssignments,
    recordDownload,
  } = useInvestorStore();

  const storeState = useMemo(() => ({
    customDataRoom,
    deletedDefaultDocs,
    documentSiteAssignments,
  }), [customDataRoom, deletedDefaultDocs, documentSiteAssignments]);

  const isPv = portfolio?.type === 'PV';
  const portfolioKey = resolvePortfolioKey(portfolio?.id || (isPv ? 'helios' : 'faraday'));
  const portfolioDisplayName = isPv
    ? 'HÉLIOS'
    : portfolioKey === 'edison'
    ? 'EDISON'
    : portfolioKey === 'faraday'
    ? 'FARADAY'
    : 'VOLTA';
  const isAdmin = currentInvestor?.email?.trim().toLowerCase() === 'y.barberis@enr-courtage.fr';

  const currentSold = soldSites?.[portfolioKey] || [];
  const currentDeleted = deletedSites?.[portfolioKey] || [];
  const currentCustom = customSites?.[portfolioKey] || [];
  const currentModified = modifiedSites?.[portfolioKey] || {};

  // Form state for adding a new site (Admin)
  const [newSiteData, setNewSiteData] = useState({
    name: '',
    cp: '',
    dept: '',
    type: isPv ? 'Construction' : 'Poste Source HTA',
    kwc: isPv ? 315 : 0,
    kw: !isPv ? 500 : 0,
    cost: isPv ? 150000 : 0,
    client: '',
    bailleur: '',
    statut: 'URBA OK',
    posteSource: !isPv ? 'Poste HTA 20kV' : '',
    address: '',
  });

  const handleCopyText = (text, fieldName) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2500);
  };

  // Combine default sites and admin custom sites, apply admin modifications, excluding deleted ones
  const allSitesCombined = useMemo(() => {
    const combined = [...sites, ...currentCustom];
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
  }, [sites, currentCustom, currentDeleted, currentModified]);

  // Filter sites based on search term
  const filteredSites = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return allSitesCombined;
    return allSitesCombined.filter((site) => {
      const matchName = (site.name || site.ville || '').toLowerCase().includes(term);
      const matchDept = (site.dept || '').toString().toLowerCase().includes(term);
      const matchCp = (site.cp || '').toString().toLowerCase().includes(term);
      const matchClient = (site.client || site.bailleur || '').toLowerCase().includes(term);
      const matchPoste = (site.posteSource || '').toLowerCase().includes(term);
      const matchType = (site.type || '').toLowerCase().includes(term);
      return matchName || matchDept || matchCp || matchClient || matchPoste || matchType;
    });
  }, [allSitesCombined, searchTerm]);

  const allFilteredSelected =
    filteredSites.length > 0 &&
    filteredSites.every((s) => selectedSiteIds.includes(s.id));

  // Handle Admin Add Site Submit
  const handleAddSiteSubmit = (e) => {
    e.preventDefault();
    if (!newSiteData.name.trim()) {
      alert('Veuillez renseigner le nom du projet / commune.');
      return;
    }

    const nextId = allSitesCombined.length > 0 ? Math.max(...allSitesCombined.map((s) => Number(s.id) || 0)) + 1 : 1;

    addCustomSite(portfolioKey, {
      ...newSiteData,
      id: nextId,
      kwc: Number(newSiteData.kwc) || 315,
      kw: Number(newSiteData.kw) || 500,
      cost: Number(newSiteData.cost) || 0,
      dept: newSiteData.dept || (newSiteData.cp ? newSiteData.cp.substring(0, 2) : '33'),
    });

    setIsAddSiteModalOpen(false);
    setNewSiteData({
      name: '',
      cp: '',
      dept: '',
      type: isPv ? 'Construction' : 'Poste Source HTA',
      kwc: isPv ? 315 : 0,
      kw: !isPv ? 500 : 0,
      cost: isPv ? 150000 : 0,
      client: '',
      bailleur: '',
      statut: 'URBA OK',
      posteSource: !isPv ? 'Poste HTA 20kV' : '',
      address: '',
    });
  };

  // Open site edit modal
  const handleOpenEditSite = (site) => {
    const numId = Number(site.id);
    const isSold = currentSold.includes(numId);
    setEditingSite(site);
    setEditingSiteData({
      name: site.name || site.ville || '',
      cp: site.cp || '',
      dept: site.dept || (site.cp ? String(site.cp).substring(0, 2) : '33'),
      address: site.address || '',
      client: site.client || site.bailleur || '',
      bailleur: site.bailleur || site.client || '',
      type: site.type || (isPv ? 'Construction' : 'Batterie SA 4×125kW'),
      kwc: site.kwc !== undefined ? site.kwc : 315,
      kw: site.kw !== undefined ? site.kw : 500,
      cost: site.cost !== undefined ? site.cost : 0,
      quotePart: site.quotePart || '42,71 k€',
      statut: site.statut || 'URBA OK',
      posteSource: site.posteSource || '',
      ebitda: site.ebitda || '67 806 €',
      payback: site.payback || '3,0 ans',
      isSold: isSold,
    });
  };

  // Save site edit
  const handleSaveEditSite = (e) => {
    e.preventDefault();
    if (!editingSite) return;
    if (!editingSiteData.name?.trim()) {
      alert('Veuillez renseigner le nom du projet.');
      return;
    }

    const payload = {
      ...editingSiteData,
      id: Number(editingSite.id),
      kwc: Number(editingSiteData.kwc) || 0,
      kw: Number(editingSiteData.kw) || 0,
      cost: Number(editingSiteData.cost) || 0,
      dept: editingSiteData.dept || (editingSiteData.cp ? String(editingSiteData.cp).substring(0, 2) : '33'),
    };

    updateSite(portfolioKey, editingSite.id, payload);

    if (activeModalSite && Number(activeModalSite.id) === Number(editingSite.id)) {
      setActiveModalSite((prev) => ({
        ...prev,
        ...payload,
      }));
    }

    setEditingSite(null);
  };

  // Handle Batch Delete (Admin)
  const handleBatchDelete = () => {
    if (selectedSiteIds.length === 0) return;
    if (window.confirm(`Confirmez-vous la suppression de ${selectedSiteIds.length} projet(s) du portefeuille ${portfolioKey.toUpperCase()} ?`)) {
      deleteBatchSites(portfolioKey, selectedSiteIds);
      onClearSelection && onClearSelection();
    }
  };

  // Handle Batch Mark Sold (Admin)
  const handleBatchMarkSold = (makeSold = true) => {
    if (selectedSiteIds.length === 0) return;
    batchUpdateSites(portfolioKey, selectedSiteIds, { isSold: makeSold });
    onClearSelection && onClearSelection();
  };

  return (
    <div className="space-y-4">
      {/* Table Section Header & Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="text-[11px] text-blue-700 uppercase tracking-widest font-black flex items-center gap-1.5">
            <span>RÉPERTOIRE FONCIER & RACCORDEMENT</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-[#0b192c] mt-1 tracking-tight">
            Liste Complète des {allSitesCombined.length} Projets {isPv ? `(${allSitesCombined.reduce((s, x) => s + (x.stationsCount || 1), 0)} Centrales)` : `(${allSitesCombined.reduce((s, x) => s + (x.stationsCount || 1), 0)} Sites BESS)`} du Portefeuille {portfolioDisplayName}
          </h2>
          <p className="text-xs text-slate-600 font-medium mt-1">
            Cliquez sur une ligne pour ouvrir la fiche détaillée et consulter les pièces justificatives associées.
          </p>
        </div>

        {/* Search input + Admin Action + Count badge */}
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setIsAddSiteModalOpen(true)}
                className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs transition flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Ajouter un projet</span>
              </button>

              {currentDeleted.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`Restaurer les ${currentDeleted.length} projet(s) supprimé(s) ?`)) {
                      currentDeleted.forEach((id) => restoreSite(portfolioKey, id));
                    }
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  title="Restaurer tous les sites supprimés"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-600" />
                  <span>Restaurer ({currentDeleted.length})</span>
                </button>
              )}

              {selectedSiteIds.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => handleBatchMarkSold(false)}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                    title="Remettre les projets sélectionnés en vente"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Remettre en vente ({selectedSiteIds.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleBatchMarkSold(true)}
                    className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                    title="Marquer les projets sélectionnés comme vendus"
                  >
                    <Tag className="w-3.5 h-3.5" />
                    <span>Marquer Vendu ({selectedSiteIds.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleBatchDelete}
                    className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Supprimer ({selectedSiteIds.length})</span>
                  </button>
                </>
              )}
            </>
          )}

          {selectedSiteIds.length > 0 && !isAdmin && (
            <button
              onClick={() => onOpenOfferModal && onOpenOfferModal()}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs transition flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Coins className="w-3.5 h-3.5" />
              <span>Proposer une offre ({selectedSiteIds.length})</span>
            </button>
          )}

          <div className="relative min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filtrer (nom, dép, poste)..."
              className="w-full pl-8 pr-8 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600 shadow-inner transition"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <span className="px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 font-mono text-xs font-bold whitespace-nowrap">
            {filteredSites.length} / {allSitesCombined.length} Sites
          </span>
        </div>
      </div>

      {/* Select All / Deselect Toolbar */}
      {onToggleSiteSelect && (
        <div className="flex items-center justify-between text-xs text-slate-600 px-1">
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (allFilteredSelected) {
                  onClearSelection && onClearSelection();
                } else {
                  onSelectAll && onSelectAll(filteredSites.filter((s) => !currentSold.includes(s.id)).map((s) => s.id));
                }
              }}
              className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-bold transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              {allFilteredSelected ? (
                <>
                  <CheckSquare className="w-3.5 h-3.5 text-blue-600" />
                  <span>Tout désélectionner</span>
                </>
              ) : (
                <>
                  <Square className="w-3.5 h-3.5 text-slate-400" />
                  <span>Tout sélectionner</span>
                </>
              )}
            </button>
            {selectedSiteIds.length > 0 && (
              <span className="text-blue-700 font-bold text-xs">
                <strong>{selectedSiteIds.length}</strong> site(s) sélectionné(s) pour offre partielle
              </span>
            )}
          </div>
          <span className="text-[11px] text-slate-500 font-medium hidden sm:inline">
            Cliquez sur un projet pour afficher les détails et télécharger les documents Data Room
          </span>
        </div>
      )}

      {/* Table Container (Light Theme) */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs border-collapse">
          {/* Header Row */}
          <thead className="bg-slate-100/90 text-[10px] uppercase tracking-wider text-slate-700 border-b border-slate-200 font-black select-none">
            <tr>
              <th className="py-3 px-3 w-10 text-center whitespace-nowrap">
                <span className="sr-only">Sélection</span>
                #
              </th>
              <th className="py-3 px-3 w-10 text-center font-mono text-slate-500 whitespace-nowrap">N°</th>
              <th className="py-3 px-4 text-slate-900 whitespace-nowrap">PROJET & COMMUNE</th>
              <th className="py-3 px-3 text-center text-slate-700 whitespace-nowrap">DÉP.</th>
              <th className="py-3 px-4 text-slate-900 whitespace-nowrap">
                {isPv ? 'PROPRIÉTAIRE / CLIENT' : 'BAILLEUR / PROPRIÉTAIRE'}
              </th>
              <th className="py-3 px-3 text-slate-900 whitespace-nowrap">
                {isPv ? 'TYPE DE BÂTIMENT' : 'POSTE SOURCE ENEDIS'}
              </th>
              <th className="py-3 px-3 text-right text-slate-700 whitespace-nowrap">
                {isPv ? 'SURFACE EST.' : 'DIST. POSTE'}
              </th>
              <th className="py-3 px-3 text-right text-slate-700 whitespace-nowrap">
                {isPv ? 'COÛT TRAVAUX HT HORS PV' : 'QUOTE-PART S3RENR'}
              </th>
              <th className="py-3 px-3 text-right text-emerald-700 whitespace-nowrap">
                {isPv ? 'PUISSANCE' : 'EBITDA AN 1'}
              </th>
              <th className="py-3 px-3 text-center text-slate-700 whitespace-nowrap">
                {isPv ? 'STATUT URBA' : 'PAYBACK'}
              </th>
              <th className="py-3 px-3 text-center text-slate-700 whitespace-nowrap">FICHE</th>
              {isAdmin && (
                <th className="py-3 px-3 text-center text-purple-900 bg-purple-50 font-black border-l border-purple-200 whitespace-nowrap">
                  GESTION ADMIN
                </th>
              )}
            </tr>
          </thead>

          {/* Table Body */}
          <tbody className="divide-y divide-slate-100">
            {filteredSites.map((site) => {
              const numId = Number(site.id);
              const isSelected = selectedSiteIds.includes(numId);
              const isSold = currentSold.includes(numId);
              const numStr = String(site.id).padStart(2, '0');

              // PV-specific values
              const pvCost = Number(site.cost) > 0
                ? `${new Intl.NumberFormat('fr-FR').format(site.cost)} €`
                : 'Toiture exist.';
              const pvSurface = `${Math.round((Number(site.kwc) || 315) * 5.8)} m²`;

              // High Blur effect when sold for regular investors
              const blurClass = isSold && !isAdmin ? 'filter blur-[6px] opacity-40 select-none pointer-events-none' : '';

              return (
                <tr
                  key={site.id}
                  id={`site-row-${site.id}`}
                  onClick={() => {
                    if (isSold && !isAdmin) return;
                    setActiveModalSite(site);
                  }}
                  className={`transition ${
                    isSold
                      ? 'bg-slate-100/80 cursor-default'
                      : isSelected
                      ? 'bg-blue-50/80 hover:bg-blue-50 cursor-pointer'
                      : 'hover:bg-slate-50 cursor-pointer'
                  }`}
                >
                  {/* Checkbox column */}
                  <td
                    className="py-3 px-3 text-center whitespace-nowrap"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!isSold && onToggleSiteSelect) onToggleSiteSelect(numId);
                    }}
                  >
                    {isSold ? (
                      <span title="Projet Vendu (non sélectionnable)" className="inline-block">
                        <input
                          type="checkbox"
                          disabled
                          checked={false}
                          className="rounded border-slate-300 text-slate-300 opacity-30 cursor-not-allowed"
                        />
                      </span>
                    ) : (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}}
                        className="rounded border-slate-300 text-blue-600 focus:ring-0 cursor-pointer"
                      />
                    )}
                  </td>

                  {/* ID */}
                  <td className={`py-3 px-3 font-mono text-slate-500 font-bold text-center text-[11px] whitespace-nowrap ${blurClass}`}>
                    {numStr}
                  </td>

                  {/* Projet & Commune */}
                  <td className="py-3 px-4 relative whitespace-nowrap">
                    <div className={blurClass}>
                      <div className="font-bold text-slate-900 text-[12px] flex items-center gap-1.5 flex-wrap whitespace-nowrap">
                        <span>{site.name || site.ville}</span>
                        {site.cp && (
                          <span className="text-[10px] text-slate-500 font-medium">
                            ({site.cp})
                          </span>
                        )}
                        {site.stationsCount > 1 && (
                          <span className="px-2 py-0.5 rounded-full bg-cyan-100 text-cyan-800 text-[9px] font-black border border-cyan-300">
                            Cluster {site.stationsCount} {isPv ? 'hangars' : 'stations'}
                          </span>
                        )}
                        {site.isCustom && (
                          <span className="px-1.5 py-0.2 rounded bg-purple-100 text-purple-800 text-[9px] font-bold">
                            Nouveau
                          </span>
                        )}
                      </div>
                      {site.address && (
                        <div className="text-[10px] text-slate-500 truncate max-w-sm mt-0.5 font-medium whitespace-nowrap">
                          {site.address}
                        </div>
                      )}
                    </div>
                  </td>

                  {/* Dept */}
                  <td className={`py-3 px-3 text-center whitespace-nowrap ${blurClass}`}>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono font-bold text-[10px] border border-slate-200">
                      {site.dept || (site.cp ? String(site.cp).substring(0, 2) : '-')}
                    </span>
                  </td>

                  {/* Bailleur / Propriétaire */}
                  <td className={`py-3 px-4 text-slate-800 text-[11px] font-semibold whitespace-nowrap ${blurClass}`}>
                    {site.bailleur || site.client || '-'}
                  </td>

                  {/* Poste Source / Type */}
                  <td className={`py-3 px-3 whitespace-nowrap ${blurClass}`}>
                    <span className="text-slate-800 font-mono text-[11px] font-semibold">
                      {isPv ? site.type : (site.posteSource || 'Réseau HTA')}
                    </span>
                  </td>

                  {/* Dist HTA / Surface */}
                  <td className={`py-3 px-3 text-right font-mono text-slate-600 text-[11px] whitespace-nowrap ${blurClass}`}>
                    {isPv ? pvSurface : (site.distHta || '5.2 km')}
                  </td>

                  {/* Quote-part / Coût */}
                  <td className={`py-3 px-3 text-right font-mono text-slate-900 font-bold text-[11px] whitespace-nowrap ${blurClass}`}>
                    {isPv ? pvCost : (site.quotePart || '42,71 k€')}
                  </td>

                  {/* EBITDA / Puissance */}
                  <td className={`py-3 px-3 text-right font-mono font-black text-[11px] text-emerald-700 whitespace-nowrap ${blurClass}`}>
                    {isPv ? `${site.kwc || 315} kWc` : (site.ebitda || '67 806 €')}
                  </td>

                  {/* Payback / Statut */}
                  <td className="py-3 px-3 text-center whitespace-nowrap">
                    {isSold ? (
                      <span className="px-2.5 py-1 rounded-lg bg-red-100 text-red-800 border border-red-300 font-black text-[10px] uppercase tracking-wider whitespace-nowrap shadow-xs">
                        🔒 VENDU
                      </span>
                    ) : isPv ? (
                      <span className={`px-2 py-0.5 rounded text-[10px] font-black whitespace-nowrap ${
                        site.orange
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      }`}>
                        {site.statut || 'URBA OK'}
                      </span>
                    ) : (
                      <span className="font-mono text-slate-800 font-bold text-[11px] whitespace-nowrap">
                        {site.payback || '3,0 ans'}
                      </span>
                    )}
                  </td>

                  {/* Fiche / Documents Icon */}
                  <td className="py-3 px-3 text-center whitespace-nowrap" onClick={(e) => {
                    e.stopPropagation();
                    if (isSold && !isAdmin) return;
                    setActiveModalSite(site);
                  }}>
                    <button
                      type="button"
                      disabled={isSold && !isAdmin}
                      className={`p-1.5 rounded-lg border transition ${
                        isSold && !isAdmin
                          ? 'opacity-30 cursor-not-allowed bg-slate-100 text-slate-400 border-slate-200'
                          : 'bg-slate-100 hover:bg-blue-100 text-slate-600 hover:text-blue-800 border-slate-200 cursor-pointer'
                      }`}
                      title={isSold ? 'Projet Vendu' : 'Consulter la fiche détaillée & documents'}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </td>

                  {/* Admin Actions Column */}
                  {isAdmin && (
                    <td
                      className="py-3 px-3 text-center bg-purple-50/50 border-l border-purple-100 whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEditSite(site)}
                          className="px-2 py-1 rounded-lg text-[10px] font-bold bg-white hover:bg-purple-100 text-purple-900 border border-purple-200 transition cursor-pointer flex items-center gap-1 shadow-2xs"
                          title="Modifier les données du projet (puissance, tarif, statut, etc.)"
                        >
                          <Edit3 className="w-3 h-3 text-purple-600" />
                          <span>Modifier</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleSoldSite(portfolioKey, site.id)}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer border ${
                            isSold
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700'
                              : 'bg-amber-100 hover:bg-amber-200 text-amber-900 border-amber-300'
                          }`}
                          title={isSold ? 'Remettre ce projet en vente' : 'Indiquer ce projet comme vendu'}
                        >
                          {isSold ? 'Remettre en vente' : 'Marquer Vendu'}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Supprimer définitivement le projet « ${site.name || site.ville} » (${site.id}) ?`)) {
                              deleteSite(portfolioKey, site.id);
                            }
                          }}
                          className="p-1 rounded-lg bg-white hover:bg-red-50 text-slate-400 hover:text-red-600 border border-slate-200 hover:border-red-200 transition cursor-pointer"
                          title="Supprimer ce projet"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>

          {/* Footer Consolidated Totals */}
          {(() => {
            const activeSites = allSitesCombined.filter((s) => !currentSold.includes(s.id));
            const activeKwc = activeSites.reduce((sum, s) => sum + (Number(s.kwc) || 315), 0);
            const activeKw = activeSites.reduce((sum, s) => sum + (Number(s.kw) || 500), 0);
            const activePvCost = activeSites.reduce((sum, s) => sum + (Number(s.cost) || 0), 0);
            const activePvSurface = activeSites.reduce((sum, s) => sum + Math.round((Number(s.kwc) || 315) * 5.8), 0);
            const activeStationsCount = activeSites.reduce((sum, s) => sum + (Number(s.stationsCount) || 1), 0);
            const totalStationsCount = allSitesCombined.reduce((sum, s) => sum + (Number(s.stationsCount) || 1), 0);
            const neufsCount = activeSites.filter((s) => s.type === 'Construction' || (s.stationsCount && s.stationsCount > 1)).length;
            const toitCount = activeSites.filter((s) => s.type === 'Toitures').length;

            const parseFrNum = (val) => {
              if (typeof val === 'number') return isNaN(val) ? 0 : val;
              const cleaned = String(val || '').replace(/[^\d.,-]/g, '').replace(',', '.');
              const n = parseFloat(cleaned);
              return isNaN(n) ? 0 : n;
            };

            const distVals = activeSites.map((s) => parseFrNum(s.distHta)).filter((v) => v > 0);
            const avgDistStr = distVals.length > 0
              ? `${(distVals.reduce((a, b) => a + b, 0) / distVals.length).toFixed(1).replace('.', ',')} km moy.`
              : '7,2 km moy.';

            const qpVals = activeSites.map((s) => parseFrNum(s.quotePart)).filter((v) => v > 0);
            const avgQpStr = qpVals.length > 0
              ? `${(qpVals.reduce((a, b) => a + b, 0) / qpVals.length).toFixed(2).replace('.', ',')} k€/MW moy.`
              : '92,73 k€/MW moy.';

            const activeBessEbitda = activeSites.reduce((sum, s) => sum + parseFrNum(s.ebitda), 0);

            const pbVals = activeSites.map((s) => parseFrNum(s.payback)).filter((v) => v > 0);
            const avgPaybackStr = pbVals.length > 0
              ? `${(pbVals.reduce((a, b) => a + b, 0) / pbVals.length).toFixed(1).replace('.', ',')} ans`
              : '3,0 ans';
            const hasHta = activeSites.some((s) => Number(s.kw) >= 1000);

            return (
              <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-bold text-xs text-slate-900">
                <tr>
                  <td className="py-3.5 px-3 text-center font-mono text-slate-400">-</td>
                  <td className="py-3.5 px-3 text-center font-mono text-slate-400">-</td>
                  <td className="py-3.5 px-4 font-black uppercase tracking-wider text-slate-900">
                    TOTAL DISPONIBLE ({activeStationsCount} {isPv ? 'CENTRALES' : 'SITES BESS'})
                  </td>
                  <td className="py-3.5 px-3 text-center text-slate-400">-</td>
                  <td className="py-3.5 px-4 text-slate-600 font-medium">
                    {isPv ? `${activeSites.length} exploitants sécurisés` : `${activeSites.length} baux notariés signés`}
                  </td>
                  <td className="py-3.5 px-3 text-slate-800 font-mono">
                    {isPv ? `${neufsCount} Neufs / ${toitCount} Toitures` : `${activeSites.length} Racc. ${hasHta ? 'HTA 20 kV' : 'BT (2×250 kVA)'}`}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono text-slate-800">
                    {isPv ? `~${new Intl.NumberFormat('fr-FR').format(activePvSurface)} m²` : avgDistStr}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono text-slate-800">
                    {isPv ? `${(activePvCost / 1000000).toFixed(2).replace('.', ',')} M€ HT` : avgQpStr}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono font-black text-emerald-700 text-sm">
                    {isPv ? `${(activeKwc / 1000).toFixed(2).replace('.', ',')} MWc` : `${new Intl.NumberFormat('fr-FR').format(Math.round(activeBessEbitda))} €`}
                  </td>
                  <td className="py-3.5 px-3 text-center font-mono text-slate-800">
                    {isPv ? `${activeSites.length} DISPONIBLES` : avgPaybackStr}
                  </td>
                  <td className="py-3.5 px-3 text-center text-emerald-600 font-bold">✓</td>
                  {isAdmin && <td className="py-3.5 px-3 text-center text-purple-700 font-bold bg-purple-50/50">Admin</td>}
                </tr>
              </tfoot>
            );
          })()}
        </table>
      </div>

      {/* ============================================================= */}
      {/* MODAL ADMIN : AJOUTER UN NOUVEAU PROJET AU PORTEFEUILLE      */}
      {/* ============================================================= */}
      {isAddSiteModalOpen && (
        <div className="fixed inset-0 z-[1100] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-purple-600" />
                <h3 className="text-lg font-black text-[#0b192c]">
                  Ajouter un projet — {isPv ? 'HÉLIOS (PV)' : `${portfolioDisplayName} (BESS)`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddSiteModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddSiteSubmit} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nom / Commune *</label>
                  <input
                    type="text"
                    required
                    value={newSiteData.name}
                    onChange={(e) => setNewSiteData({ ...newSiteData, name: e.target.value })}
                    placeholder="ex: CONDOM ou SAINTE-LIVRADE"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Code Postal</label>
                  <input
                    type="text"
                    value={newSiteData.cp}
                    onChange={(e) => setNewSiteData({
                      ...newSiteData,
                      cp: e.target.value,
                      dept: e.target.value ? e.target.value.substring(0, 2) : newSiteData.dept,
                    })}
                    placeholder="ex: 32100"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Département</label>
                  <input
                    type="text"
                    value={newSiteData.dept}
                    onChange={(e) => setNewSiteData({ ...newSiteData, dept: e.target.value })}
                    placeholder="ex: 32"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isPv ? 'Puissance (kWc)' : 'Puissance (kW)'} *
                  </label>
                  <input
                    type="number"
                    required
                    value={isPv ? newSiteData.kwc : newSiteData.kw}
                    onChange={(e) => setNewSiteData({
                      ...newSiteData,
                      kwc: Number(e.target.value),
                      kw: Number(e.target.value),
                    })}
                    placeholder={isPv ? '315' : '500'}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-bold text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isPv ? 'Typologie de bâtiment' : 'Poste Source Enedis'}
                  </label>
                  <input
                    type="text"
                    value={isPv ? newSiteData.type : newSiteData.posteSource}
                    onChange={(e) => setNewSiteData({
                      ...newSiteData,
                      type: e.target.value,
                      posteSource: e.target.value,
                    })}
                    placeholder={isPv ? 'Construction ou Rénovation' : 'HTA 20 kV'}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isPv ? 'Coût travaux HT (€)' : 'Quote-part Enedis (€)'}
                  </label>
                  <input
                    type="number"
                    value={newSiteData.cost}
                    onChange={(e) => setNewSiteData({ ...newSiteData, cost: Number(e.target.value) })}
                    placeholder="150000"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isPv ? 'Propriétaire / Client' : 'Bailleur Foncier'}
                  </label>
                  <input
                    type="text"
                    value={newSiteData.client}
                    onChange={(e) => setNewSiteData({
                      ...newSiteData,
                      client: e.target.value,
                      bailleur: e.target.value,
                    })}
                    placeholder="ex: EARL ou Exploitant agricole"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Statut Foncier / Urba</label>
                  <select
                    value={newSiteData.statut}
                    onChange={(e) => setNewSiteData({ ...newSiteData, statut: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                  >
                    <option value="URBA OK">URBA OK (Permis purgé)</option>
                    <option value="EN COURS">Dépôt en cours</option>
                    <option value="EN ATTENTE">En attente instruction</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Adresse / Lieu-dit</label>
                <input
                  type="text"
                  value={newSiteData.address}
                  onChange={(e) => setNewSiteData({ ...newSiteData, address: e.target.value })}
                  placeholder="ex: Lieu Dit Le Bourg"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddSiteModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-black transition shadow-sm cursor-pointer"
                >
                  Ajouter le projet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* MODAL : FICHE DÉTAILLÉE DU SITE & DOCUMENTS DATA ROOM         */}
      {/* ============================================================= */}
      {activeModalSite && (
        <div className="fixed inset-0 z-[1000] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-xl w-full p-5 sm:p-7 shadow-2xl text-slate-900 space-y-4 max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-blue-50 text-blue-700 border border-blue-200">
                    Site #{String(activeModalSite.id).padStart(2, '0')} • Dép {activeModalSite.dept}
                  </span>
                  {currentSold.includes(activeModalSite.id) ? (
                    <span className="px-2 py-0.5 rounded text-[10px] font-black bg-red-100 text-red-800 border border-red-200">
                      🔒 VENDU
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded text-[10px] font-black bg-emerald-50 text-emerald-800 border border-emerald-200">
                      {activeModalSite.statut || 'URBA OK'}
                    </span>
                  )}
                </div>
                <h3 className="text-xl font-black text-[#0b192c] mt-1.5 tracking-tight">
                  {activeModalSite.name || activeModalSite.ville}
                </h3>
                {activeModalSite.cp && (
                  <p className="text-xs text-slate-500 font-medium">Code postal : {activeModalSite.cp}</p>
                )}
              </div>
              <button
                onClick={() => setActiveModalSite(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Key Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-blue-50/60 p-3 rounded-2xl border border-blue-200">
                <span className="text-slate-500 block text-[9px] uppercase font-black">Puissance</span>
                <span className="text-base font-black text-blue-700 font-mono">
                  {isPv ? `${activeModalSite.kwc || 315} kWc` : `${activeModalSite.kw || 500} kW`}
                </span>
              </div>
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
                <span className="text-slate-500 block text-[9px] uppercase font-black">
                  {isPv ? 'Typologie' : 'Architecture'}
                </span>
                <span className="text-xs font-bold text-slate-800">
                  {isPv ? activeModalSite.type : (Number(activeModalSite.kw) >= 1000 ? '8 × 125 kW (2 088 kWh)' : '4 × 125 kW (1 044 kWh)')}
                </span>
              </div>
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
                <span className="text-slate-500 block text-[9px] uppercase font-black">
                  {isPv ? 'Chiffrage Travaux' : 'Poste Source'}
                </span>
                <span className="text-xs font-bold text-slate-800 font-mono">
                  {isPv
                    ? (activeModalSite.cost > 0 ? `${activeModalSite.cost.toLocaleString('fr-FR')} €` : 'Existant')
                    : (activeModalSite.posteSource || 'Réseau BT')}
                </span>
              </div>
              <div className="bg-emerald-50/60 p-3 rounded-2xl border border-emerald-200">
                <span className="text-slate-500 block text-[9px] uppercase font-black">
                  {isPv ? 'Statut Urba' : 'EBITDA An 1'}
                </span>
                <span className="text-xs font-black text-emerald-700 font-mono">
                  {isPv ? (activeModalSite.statut || 'URBA OK') : (activeModalSite.ebitda || '67 806 €')}
                </span>
              </div>
            </div>

            {/* Détail du Cluster si plusieurs tranches regroupées */}
            {activeModalSite.subSites && activeModalSite.subSites.length > 0 && (
              <div className="bg-gradient-to-r from-blue-50/90 via-slate-50 to-indigo-50/90 p-3.5 rounded-2xl border border-blue-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase font-black tracking-wider text-blue-900 flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-blue-600" />
                    <span>Tranches regroupées dans ce cluster ({activeModalSite.subSites.length} {isPv ? 'hangars' : 'stations'})</span>
                  </span>
                  <span className="text-[10px] font-black text-blue-700 font-mono">
                    Total {isPv ? `${activeModalSite.kwc} kWc` : `${(activeModalSite.kw / 1000).toFixed(1)} MW (${activeModalSite.kw} kW)`}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {activeModalSite.subSites.map((sub, idx) => (
                    <div key={idx} className="bg-white p-2.5 rounded-xl border border-slate-200 text-xs shadow-2xs space-y-1">
                      <div className="flex items-center justify-between font-bold text-slate-900">
                        <span className="text-[11px] text-blue-700 font-black">{sub.name}</span>
                        <span className="font-mono text-[10px] font-black text-emerald-700">
                          {isPv ? `${sub.kwc} kWc` : `${sub.kw} kW / ${sub.kwh} kWh`}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 flex items-center justify-between font-medium">
                        <span>{sub.ville} ({sub.cp || sub.dept})</span>
                        <span className="font-bold text-slate-700">{sub.statut || 'URBA OK'}</span>
                      </div>
                      {sub.posteSource && (
                        <div className="text-[9px] text-slate-500 font-mono flex items-center justify-between">
                          <span>Poste : {sub.posteSource}</span>
                          <span>{sub.distHta || ''}</span>
                        </div>
                      )}
                      {sub.cost && (
                        <div className="text-[9px] text-slate-500 font-mono">
                          Travaux : {Number(sub.cost).toLocaleString('fr-FR')} € HT
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Site Contact & Land Details */}
            <div className="space-y-2 text-xs bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
              {(activeModalSite.bailleur || activeModalSite.client) && (
                <div className="flex justify-between items-center py-1 border-b border-slate-200">
                  <span className="text-slate-500 font-medium">Bailleur / Propriétaire :</span>
                  <span className="text-slate-900 font-bold">{activeModalSite.bailleur || activeModalSite.client}</span>
                </div>
              )}

              {activeModalSite.address && (
                <div className="flex justify-between items-center py-1 border-b border-slate-200">
                  <span className="text-slate-500 font-medium shrink-0">Adresse :</span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-slate-900 font-bold text-right truncate">
                      {activeModalSite.address} {activeModalSite.cp ? `(${activeModalSite.cp})` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyText(`${activeModalSite.address} ${activeModalSite.cp || ''}`, 'address')}
                      className="p-1 rounded bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-800 border border-slate-200 transition shrink-0"
                      title="Copier l'adresse"
                    >
                      {copiedField === 'address' ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {(() => {
                const gpsLat = activeModalSite.lat ?? activeModalSite.coords?.lat;
                const gpsLng = activeModalSite.lng ?? activeModalSite.coords?.lng;
                if (gpsLat == null || gpsLng == null) return null;
                return (
                  <div className="flex justify-between items-center py-1 border-b border-slate-200">
                    <span className="text-slate-500 font-medium">Coordonnées GPS :</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-slate-900 font-bold">
                        {Number(gpsLat).toFixed(6)}, {Number(gpsLng).toFixed(6)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyText(`${gpsLat}, ${gpsLng}`, 'gps')}
                        className="p-1 rounded bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-800 border border-slate-200 transition shrink-0"
                        title="Copier les coordonnées GPS"
                      >
                        {copiedField === 'gps' ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })()}

              {!isPv && (
                <>
                  <div className="flex justify-between items-center py-1 border-b border-slate-200">
                    <span className="text-slate-500 font-medium">Tension de raccordement :</span>
                    <span className="text-slate-900 font-bold">{activeModalSite.tension || (Number(activeModalSite.kw) >= 1000 ? 'HTA 20 kV' : 'BT (2 × 250 kVA)')}</span>
                  </div>
                  {activeModalSite.distHta && (
                    <div className="flex justify-between items-center py-1 border-b border-slate-200">
                      <span className="text-slate-500 font-medium">Distance poste source ODRE :</span>
                      <span className="font-mono text-slate-900 font-bold">{activeModalSite.distHta}</span>
                    </div>
                  )}
                  {activeModalSite.quotePart && (
                    <div className="flex justify-between items-center py-1 border-b border-slate-200">
                      <span className="text-slate-500 font-medium">Quote-Part S3REnR :</span>
                      <span className="font-mono text-slate-900 font-bold">{activeModalSite.quotePart}</span>
                    </div>
                  )}
                  {activeModalSite.resteAffecter && (
                    <div className="flex justify-between items-center py-1 border-b border-slate-200">
                      <span className="text-slate-500 font-medium">Reste à affecter (ODRE) :</span>
                      <span className="font-mono text-slate-900 font-bold">{activeModalSite.resteAffecter}</span>
                    </div>
                  )}
                  {activeModalSite.zoneCre && (
                    <div className="flex justify-between items-center py-1 border-b border-slate-200 gap-2">
                      <span className="text-slate-500 font-medium shrink-0">Zone CRE 2025-227 :</span>
                      <span className="text-blue-800 font-bold text-right">{activeModalSite.zoneCre}</span>
                    </div>
                  )}
                  {activeModalSite.capexUnit && (
                    <div className="flex justify-between items-center py-1 border-b border-slate-200">
                      <span className="text-slate-500 font-medium">CAPEX / Loyer dalle :</span>
                      <span className="font-mono text-slate-900 font-bold">
                        {new Intl.NumberFormat('fr-FR').format(activeModalSite.capexUnit)} € • {new Intl.NumberFormat('fr-FR').format(activeModalSite.loyer || 2000)} €/an
                      </span>
                    </div>
                  )}
                </>
              )}

              <div className="flex justify-between items-center py-1">
                <span className="text-slate-500 font-medium">Bail emphytéotique :</span>
                <span className="text-slate-900 font-bold">
                  {isPv ? '20 ans (renouvelable)' : '20 ans signé (notarié)'}
                </span>
              </div>
            </div>

            {/* Documents associés dans la Data Room */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase text-slate-800 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-blue-600" />
                  <span>Pièces & Justificatifs Data Room ({getDocumentsForSite(activeModalSite, portfolioKey, storeState).length})</span>
                </span>
                <span className="text-[10px] text-slate-500 font-medium">
                  Consultation directe sous NDA
                </span>
              </div>

              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {getDocumentsForSite(activeModalSite, portfolioKey, storeState).map((doc, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between hover:bg-blue-50/50 transition gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-[10px] shrink-0 font-mono">
                        {doc.type || 'PDF'}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {doc.name}
                        </div>
                        <div className="text-[10px] text-slate-500 font-medium">
                          {doc.category} • {doc.size || '1.2 Mo'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {/* Consulter */}
                      <button
                        type="button"
                        onClick={() => {
                          recordDownload({
                            userEmail: currentInvestor?.email || 'visiteur@enr-courtage.fr',
                            userName: currentInvestor?.name || 'Visiteur',
                            userCompany: currentInvestor?.company || 'Non renseigné',
                            portfolioId: portfolioKey,
                            portfolioName: isPv ? 'PROJET HÉLIOS' : `PROJET ${portfolioDisplayName}`,
                            fileName: doc.name,
                            fileSize: doc.size || '1.2 Mo',
                            fileType: doc.type || 'PDF',
                            action: 'view',
                          });
                          downloadOrViewDoc(doc, portfolio, 'view');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-white hover:bg-emerald-600 text-slate-700 hover:text-white border border-slate-300 hover:border-emerald-600 transition flex items-center gap-1.5 text-[11px] font-bold shadow-2xs cursor-pointer group"
                        title="Consulter le document (filigrane confidentiel)"
                      >
                        <Eye className="w-3.5 h-3.5 text-emerald-600 group-hover:text-white transition" />
                        <span>Consulter</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => {
                    handleOpenEditSite(activeModalSite);
                  }}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Modifier les données & le statut du projet</span>
                </button>
              ) : (
                <div></div>
              )}

              <button
                type="button"
                onClick={() => setActiveModalSite(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* MODAL ADMIN : MODIFIER UN PROJET ET SES INFORMATIONS         */}
      {/* ============================================================= */}
      {editingSite && (
        <div className="fixed inset-0 z-[1150] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-xl w-full p-6 sm:p-7 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-purple-600" />
                <h3 className="text-lg font-black text-[#0b192c]">
                  Modifier le projet #{editingSite.id} — {editingSite.name || editingSite.ville}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingSite(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEditSite} className="space-y-3.5 text-xs">
              {/* Statut de Commercialisation (Vendu / Disponible) */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <span className="font-black text-slate-800 uppercase tracking-wider text-[11px] block">
                  Statut de Commercialisation
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingSiteData({ ...editingSiteData, isSold: false })}
                    className={`py-2 px-3 rounded-xl font-bold text-xs border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                      !editingSiteData.isSold
                        ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Disponible à la vente</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditingSiteData({ ...editingSiteData, isSold: true })}
                    className={`py-2 px-3 rounded-xl font-bold text-xs border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                      editingSiteData.isSold
                        ? 'bg-red-600 text-white border-red-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <Tag className="w-3.5 h-3.5" />
                    <span>Marqué comme Vendu</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nom / Commune *</label>
                  <input
                    type="text"
                    required
                    value={editingSiteData.name || ''}
                    onChange={(e) => setEditingSiteData({ ...editingSiteData, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Code Postal</label>
                  <input
                    type="text"
                    value={editingSiteData.cp || ''}
                    onChange={(e) =>
                      setEditingSiteData({
                        ...editingSiteData,
                        cp: e.target.value,
                        dept: e.target.value ? e.target.value.substring(0, 2) : editingSiteData.dept,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Département</label>
                  <input
                    type="text"
                    value={editingSiteData.dept || ''}
                    onChange={(e) => setEditingSiteData({ ...editingSiteData, dept: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isPv ? 'Puissance (kWc) *' : 'Puissance (kW) *'}
                  </label>
                  <input
                    type="number"
                    required
                    value={isPv ? (editingSiteData.kwc || 0) : (editingSiteData.kw || 0)}
                    onChange={(e) =>
                      setEditingSiteData({
                        ...editingSiteData,
                        kwc: Number(e.target.value),
                        kw: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-bold text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isPv ? 'Typologie de bâtiment' : 'Poste Source Enedis'}
                  </label>
                  <input
                    type="text"
                    value={isPv ? (editingSiteData.type || '') : (editingSiteData.posteSource || '')}
                    onChange={(e) =>
                      setEditingSiteData({
                        ...editingSiteData,
                        type: e.target.value,
                        posteSource: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isPv ? 'Coût travaux HT (€)' : 'Quote-part Enedis'}
                  </label>
                  {isPv ? (
                    <input
                      type="number"
                      value={editingSiteData.cost || 0}
                      onChange={(e) => setEditingSiteData({ ...editingSiteData, cost: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                    />
                  ) : (
                    <input
                      type="text"
                      value={editingSiteData.quotePart || ''}
                      onChange={(e) => setEditingSiteData({ ...editingSiteData, quotePart: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isPv ? 'Propriétaire / Client' : 'Bailleur Foncier'}
                  </label>
                  <input
                    type="text"
                    value={editingSiteData.client || editingSiteData.bailleur || ''}
                    onChange={(e) =>
                      setEditingSiteData({
                        ...editingSiteData,
                        client: e.target.value,
                        bailleur: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Statut Foncier / Urba</label>
                  <select
                    value={editingSiteData.statut || 'URBA OK'}
                    onChange={(e) => setEditingSiteData({ ...editingSiteData, statut: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                  >
                    <option value="URBA OK">URBA OK (Permis purgé)</option>
                    <option value="EN COURS">EN COURS (Dépôt / Instruction)</option>
                    <option value="EN ATTENTE">EN ATTENTE (Complétude dossier)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Adresse / Lieu-dit</label>
                <input
                  type="text"
                  value={editingSiteData.address || ''}
                  onChange={(e) => setEditingSiteData({ ...editingSiteData, address: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                />
              </div>

              {!isPv && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">EBITDA An 1</label>
                    <input
                      type="text"
                      value={editingSiteData.ebitda || '67 806 €'}
                      onChange={(e) => setEditingSiteData({ ...editingSiteData, ebitda: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Payback</label>
                    <input
                      type="text"
                      value={editingSiteData.payback || '3,0 ans'}
                      onChange={(e) => setEditingSiteData({ ...editingSiteData, payback: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingSite(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-black transition shadow-sm cursor-pointer"
                >
                  Enregistrer les modifications
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
