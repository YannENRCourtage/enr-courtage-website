import React, { useState } from 'react';
import {
  BellRing,
  Building,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  FileSignature,
  Mail,
  Phone,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  User,
  X,
  XCircle,
  ArrowRight,
} from 'lucide-react';
import { useInvestorStore, generateRandomPassword } from '@/stores/useInvestorStore';
import NdaDocumentModal from './NdaDocumentModal';

const ADMIN_EMAIL = 'y.barberis@enr-courtage.fr';

function formatRequestDate(iso) {
  if (!iso) return 'À l\'instant';
  try {
    return new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function AdminPendingRequestsBanner({
  onOpenRequestsTab = null,
  showOpenTabButton = true,
  className = '',
}) {
  const {
    currentInvestor,
    investors,
    adminValidateInvestor,
    adminRejectInvestor,
    syncCloudCredentials,
    isSyncingCredentials,
  } = useInvestorStore();

  const [selectedInvestorForNda, setSelectedInvestorForNda] = useState(null);
  const [validatedCredentialsModal, setValidatedCredentialsModal] = useState(null);
  const [hasCopiedEmail, setHasCopiedEmail] = useState(false);
  const [hasCopiedPass, setHasCopiedPass] = useState(false);
  const [hasCopiedEmailBody, setHasCopiedEmailBody] = useState(false);
  const [bannerFeedback, setBannerFeedback] = useState('');

  const isAdmin = currentInvestor?.email?.trim().toLowerCase() === ADMIN_EMAIL;
  if (!isAdmin) return null;

  const pendingInvestors = (Array.isArray(investors) ? investors : [])
    .filter((i) => i && i.status === 'pending')
    .sort((a, b) => new Date(b.createdAt || b.userNdaSignedAt || 0) - new Date(a.createdAt || a.userNdaSignedAt || 0));

  if (pendingInvestors.length === 0 && !validatedCredentialsModal && !selectedInvestorForNda && !bannerFeedback) {
    return null;
  }

  const handleValidate = (inv) => {
    if (!inv) return;
    const pass = generateRandomPassword();
    const result = adminValidateInvestor(inv.id, pass);
    setValidatedCredentialsModal({
      investor: result?.investor || inv,
      password: pass,
      emailSubject:
        result?.emailSubject ||
        'Validation de votre accès Espace Investisseurs ENR Courtage & NDA contre-signé',
      emailBody: result?.emailBody || '',
    });
    setHasCopiedEmail(false);
    setHasCopiedPass(false);
    setHasCopiedEmailBody(false);
    setBannerFeedback(
      `Accès validé et synchronisé pour ${inv.name || 'Investisseur'} (${inv.company || inv.email}).`
    );
    setTimeout(() => setBannerFeedback(''), 6000);
  };

  const handleReject = (inv) => {
    if (!inv) return;
    if (
      !window.confirm(
        `Confirmez-vous le refus de la demande d'accès de ${inv.name || 'cet utilisateur'} (${inv.company || inv.email}) ?`
      )
    ) {
      return;
    }
    adminRejectInvestor(inv.id);
    setBannerFeedback(`Demande de ${inv.company || inv.name || inv.email} refusée.`);
    setTimeout(() => setBannerFeedback(''), 5000);
  };

  return (
    <>
      {bannerFeedback && pendingInvestors.length === 0 && (
        <div className={`mb-5 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold flex items-center justify-between shadow-sm no-print ${className}`}>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{bannerFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerFeedback('')}
            className="p-1 text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {pendingInvestors.length > 0 && (
        <section
          aria-label="Demandes d'accès investisseurs en attente de validation"
          className={`mb-6 rounded-3xl border-2 border-rose-400 bg-white shadow-lg shadow-rose-500/10 overflow-hidden no-print ${className}`}
        >
          {/* Bandeau supérieur haute visibilité */}
          <div className="bg-gradient-to-r from-rose-600 via-red-600 to-amber-500 px-5 sm:px-6 py-3.5 text-white flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="relative w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-sm border border-white/30 flex items-center justify-center shrink-0">
                <BellRing className="w-5 h-5 text-white" />
                <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-200 opacity-90" />
                  <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-amber-300 border-2 border-rose-600" />
                </span>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-white text-rose-700 text-[10px] font-black uppercase tracking-wider shadow-sm">
                    Action Administrateur Requise
                  </span>
                  <span className="text-xs font-bold text-rose-100">
                    NDA signé électroniquement • En attente de contre-signature
                  </span>
                </div>
                <h2 className="text-base sm:text-lg font-black tracking-tight mt-0.5">
                  {pendingInvestors.length} nouvelle{pendingInvestors.length > 1 ? 's' : ''} demande
                  {pendingInvestors.length > 1 ? 's' : ''} d&apos;accès investisseur en attente de validation
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => syncCloudCredentials?.()}
                disabled={isSyncingCredentials}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                title="Vérifier maintenant les nouvelles demandes dans le cloud"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCredentials ? 'animate-spin' : ''}`} />
                <span>Actualiser</span>
              </button>

              {showOpenTabButton && onOpenRequestsTab && (
                <button
                  type="button"
                  onClick={onOpenRequestsTab}
                  className="px-3.5 py-1.5 rounded-xl bg-white text-rose-700 hover:bg-rose-50 text-xs font-black shadow-sm transition flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Gérer les demandes</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Liste détaillée de chaque demande en attente */}
          <div className="p-4 sm:p-5 bg-gradient-to-b from-rose-50/60 via-amber-50/30 to-white divide-y divide-rose-100 space-y-3">
            {pendingInvestors.map((inv) => (
              <div
                key={inv.id || inv.email}
                className="pt-3 first:pt-0 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-rose-500 to-amber-500 text-white font-black text-sm flex items-center justify-center shrink-0 shadow-sm">
                    {(inv.name || inv.company || 'I').trim().charAt(0).toUpperCase()}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        <span>{inv.name || 'Investisseur'}</span>
                      </span>
                      {inv.role && (
                        <span className="text-xs font-semibold text-slate-500">· {inv.role}</span>
                      )}
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                        <Building className="w-3 h-3 text-amber-700" />
                        <span>
                          {inv.company || 'Société non précisée'}
                          {inv.legalForm ? ` (${inv.legalForm})` : ''}
                        </span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-800">
                        <Mail className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span>{inv.email}</span>
                      </span>
                      {inv.phone && (
                        <span className="inline-flex items-center gap-1.5 font-mono text-slate-700">
                          <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{inv.phone}</span>
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-700">
                        <Calendar className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        <span>Demande reçue le {formatRequestDate(inv.userNdaSignedAt || inv.createdAt)}</span>
                      </span>
                    </div>

                    {(inv.headOffice || inv.rcsNumber) && (
                      <div className="text-[11px] text-slate-500 truncate">
                        {inv.headOffice ? `Siège : ${inv.headOffice}` : ''}
                        {inv.headOffice && inv.rcsNumber ? ' • ' : ''}
                        {inv.rcsNumber ? `RCS : ${inv.rcsNumber}${inv.rcsCity ? ` (${inv.rcsCity})` : ''}` : ''}
                      </div>
                    )}
                  </div>
                </div>

                {/* Boutons d'action immédiats */}
                <div className="flex flex-wrap items-center gap-2 shrink-0 self-end xl:self-center">
                  <button
                    type="button"
                    onClick={() => setSelectedInvestorForNda(inv)}
                    className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs border border-slate-300 shadow-2xs transition flex items-center gap-1.5 cursor-pointer"
                    title="Consulter l'accord de confidentialité (NDA) signé par l'investisseur"
                  >
                    <FileSignature className="w-4 h-4 text-blue-600" />
                    <span>Voir NDA</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleValidate(inv)}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-md shadow-emerald-600/20 transition flex items-center gap-1.5 cursor-pointer active:scale-[0.98]"
                    title="Contre-signer le NDA, activer l'accès et générer les identifiants"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Valider &amp; Envoyer codes</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleReject(inv)}
                    className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs border border-rose-200 transition flex items-center gap-1 cursor-pointer"
                    title="Refuser cette demande d'accès"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Refuser</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Modale de consultation du NDA */}
      {selectedInvestorForNda && (
        <NdaDocumentModal
          isOpen={!!selectedInvestorForNda}
          onClose={() => setSelectedInvestorForNda(null)}
          investor={selectedInvestorForNda}
        />
      )}

      {/* Modale d'affichage & transmission des codes générés après validation */}
      {validatedCredentialsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto no-print">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl relative my-8 text-slate-900 animate-in fade-in zoom-in-95 duration-200">
            <button
              type="button"
              onClick={() => setValidatedCredentialsModal(null)}
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 p-1.5 rounded-xl hover:bg-slate-100 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-widest bg-emerald-50 text-emerald-700 border border-emerald-200 inline-block">
                  Inscription validée &amp; NDA contre-signé
                </span>
                <h3 className="text-xl font-black text-slate-900">
                  Codes d&apos;accès générés avec succès
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {validatedCredentialsModal.investor?.name} · {validatedCredentialsModal.investor?.company}
                </p>
              </div>
            </div>

            <div className="space-y-4 my-6">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                  Identifiants de connexion investisseur
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-white p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">
                        Identifiant (E-mail)
                      </span>
                      <span className="text-xs font-mono font-bold text-slate-800 break-all select-all">
                        {validatedCredentialsModal.investor?.email}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(validatedCredentialsModal.investor?.email || '');
                        setHasCopiedEmail(true);
                        setTimeout(() => setHasCopiedEmail(false), 3000);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 shrink-0 cursor-pointer ${
                        hasCopiedEmail
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                      title="Copier l'adresse e-mail"
                    >
                      {hasCopiedEmail ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{hasCopiedEmail ? 'Copié !' : 'Copier'}</span>
                    </button>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-emerald-300 relative flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-emerald-600 block">
                        Mot de passe temporaire
                      </span>
                      <span className="text-sm font-mono font-black text-slate-900 select-all">
                        {validatedCredentialsModal.password}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(validatedCredentialsModal.password);
                        setHasCopiedPass(true);
                        setTimeout(() => setHasCopiedPass(false), 3000);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                        hasCopiedPass
                          ? 'bg-emerald-600 text-white'
                          : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                      title="Copier le mot de passe"
                    >
                      {hasCopiedPass ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{hasCopiedPass ? 'Copié !' : 'Copier'}</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-[11px] text-emerald-700 bg-emerald-50/60 p-2.5 rounded-xl border border-emerald-100">
                  <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600" />
                  <span>
                    <strong>Synchronisé dans le Cloud sécurisé :</strong> ce mot de passe est immédiatement
                    fonctionnel pour l&apos;investisseur sur ordinateur et mobile.
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-blue-600" />
                    <span>E-mail pré-rédigé avec identifiants &amp; contre-signature NDA :</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(validatedCredentialsModal.emailBody);
                        setHasCopiedEmailBody(true);
                        setTimeout(() => setHasCopiedEmailBody(false), 3000);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                        hasCopiedEmailBody
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      {hasCopiedEmailBody ? (
                        <Check className="w-3.5 h-3.5 text-white" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{hasCopiedEmailBody ? 'Copié !' : 'Copier le texte'}</span>
                    </button>

                    <a
                      href={`mailto:${validatedCredentialsModal.investor?.email}?subject=${encodeURIComponent(
                        validatedCredentialsModal.emailSubject
                      )}&body=${encodeURIComponent(validatedCredentialsModal.emailBody)}`}
                      className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center gap-1 shadow-xs cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Envoyer par e-mail</span>
                    </a>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-700 max-h-48 overflow-y-auto whitespace-pre-wrap leading-relaxed select-all">
                  {validatedCredentialsModal.emailBody}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setValidatedCredentialsModal(null)}
                className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs shadow-md cursor-pointer"
              >
                Terminer et fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
