import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Lock,
  ArrowLeft,
  FileSignature,
  Eye,
  EyeOff,
  AlertCircle,
  KeyRound,
  Mail,
  CheckCircle,
} from 'lucide-react';
import { useInvestorStore } from '@/stores/useInvestorStore';
import { verifyCloudLogin } from '@/services/credentialsService';
import RegisterNdaModal from './RegisterNdaModal';
import ResetPasswordModal from './ResetPasswordModal';
import EnrCourtageLogo from './EnrCourtageLogo';

export default function InvestorAuthPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, completeCloudLogin, currentInvestor, syncCloudCredentials } = useInvestorStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordSpaceWarning, setPasswordSpaceWarning] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(location.state?.error || '');
  const [successNotice, setSuccessNotice] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);

  const emailInputRef = useRef(null);
  const passwordInputRef = useRef(null);

  // Synchronisation proactive des mots de passe cloud au chargement
  useEffect(() => {
    document.title = 'ENR COURTAGE – Le partenaire de vos projets ENR';
    if (syncCloudCredentials) {
      syncCloudCredentials().catch((err) => {
        console.warn('[InvestorAuth] Sync cloud initiale non disponible:', err?.message || err);
      });
    }
  }, [syncCloudCredentials]);

  // Resynchroniser si le navigateur injecte l'autofill sans déclencher onChange immédiatement
  useEffect(() => {
    const timer = setTimeout(() => {
      const domEmail = emailInputRef.current?.value;
      const domPass = passwordInputRef.current?.value;
      if (domEmail && !email) setEmail(domEmail);
      if (domPass && !password) setPassword(domPass);
    }, 250);
    return () => clearTimeout(timer);
  }, []);

  // If already authenticated, redirect to dashboard
  useEffect(() => {
    if (currentInvestor && currentInvestor.status === 'active') {
      navigate('/investisseurs/dashboard', { replace: true });
    }
  }, [currentInvestor, navigate]);

  const handleEmailChange = (val) => {
    setEmail(val);
    if (error) setError('');
  };

  const handlePasswordChange = (val) => {
    setPassword(val);
    setPasswordSpaceWarning(val !== val.trim());
    if (error) setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessNotice('');
    setIsLoading(true);

    const formData = new FormData(e.currentTarget);
    const rawDomEmail = emailInputRef.current?.value ?? '';
    const rawFormEmail = formData.get('email')?.toString() ?? '';
    const cleanEmail = (rawDomEmail || rawFormEmail || email || '')
      .replace(/[\u00A0\u200B\u200C\u200D\uFEFF]/g, '')
      .trim()
      .toLowerCase();

    const rawDomPass = passwordInputRef.current?.value ?? '';
    const rawFormPass = formData.get('password')?.toString() ?? '';
    const rawPassword = (rawDomPass || rawFormPass || password || '').replace(/[\u00A0\u200B\u200C\u200D\uFEFF]/g, '');
    const hasLeadingOrTrailingSpaces = rawPassword !== rawPassword.trim();
    const cleanPassword = rawPassword.trim();

    if (cleanEmail !== email) {
      setEmail(cleanEmail);
    }

    if (!cleanEmail) {
      setError('Veuillez saisir votre adresse e-mail professionnelle.');
      setIsLoading(false);
      return;
    }

    if (!cleanPassword) {
      setError('Veuillez saisir votre mot de passe.');
      setIsLoading(false);
      return;
    }

    let result = login(cleanEmail, rawPassword);

    // Si des espaces accidentels entourent le mot de passe, tenter aussi la version nettoyée
    if (!result.success && hasLeadingOrTrailingSpaces && result.errorCode === 'INVALID_CREDENTIALS') {
      result = login(cleanEmail, cleanPassword);
    }

    // Vérification directe côté serveur (POST sans cache) + resynchronisation cloud en cas d'échec local
    // Permet la connexion immédiate depuis n'importe quel navigateur/poste distant même si localStorage est vide ou obsolète
    let syncNetworkError = false;
    if (!result.success && result.errorCode !== 'BLOCKED_TEST_ACCOUNT') {
      try {
        const cloudAuth = await verifyCloudLogin(cleanEmail, cleanPassword);
        if (cloudAuth?.authenticated && completeCloudLogin) {
          result = completeCloudLogin({
            email: cloudAuth.email || cleanEmail,
            investorProfile: cloudAuth.investor,
            password: cloudAuth.password || cleanPassword,
            passwords: cloudAuth.passwords || {},
            approvedInvestors: cloudAuth.approvedInvestors || {},
          });
        } else {
          if (cloudAuth?.networkError) {
            syncNetworkError = true;
          }
          if (cloudAuth?.errorCode === 'ACCOUNT_PENDING') {
            result = {
              success: false,
              errorCode: 'ACCOUNT_PENDING',
              error: "Votre demande d'accès et votre NDA sont en cours de validation par ENR COURTAGE. Vous recevrez vos identifiants dès l'activation.",
            };
          } else if (cloudAuth?.errorCode === 'ACCOUNT_REJECTED') {
            result = {
              success: false,
              errorCode: 'ACCOUNT_REJECTED',
              error: "Ce compte n'est pas autorisé à accéder à l'espace investisseur. Contactez contact@enr-courtage.fr.",
            };
          } else if (syncCloudCredentials) {
            const syncRes = await syncCloudCredentials();
            syncNetworkError = Boolean(syncRes?.networkError);
            result = login(cleanEmail, cleanPassword);
          }
        }
      } catch (err) {
        syncNetworkError = true;
        console.warn('[InvestorAuth] Erreur technique lors de la vérification serveur au login:', err?.message || err);
      }
    }

    setIsLoading(false);

    if (!result.success) {
      if (result.errorCode === 'ACCOUNT_PENDING' || result.errorCode === 'ACCOUNT_REJECTED' || result.errorCode === 'BLOCKED_TEST_ACCOUNT') {
        setError(result.error);
      } else if (syncNetworkError) {
        setError('Connexion au serveur d\'authentification temporairement indisponible. Vérifiez votre réseau ou réessayez dans un instant.');
      } else if (hasLeadingOrTrailingSpaces) {
        setError('Identifiant (e-mail) ou mot de passe incorrect. Attention : des espaces ont été détectés au début ou à la fin du mot de passe.');
      } else {
        setError(result.error || 'Identifiant (e-mail) ou mot de passe incorrect.');
      }
      return;
    }

    navigate('/investisseurs/dashboard');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-between selection:bg-cyan-500 selection:text-white">
      {/* Barre supérieure de navigation */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-8 py-3.5 shadow-xs flex items-center justify-between">
        <EnrCourtageLogo onClick={() => navigate('/')} />

        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Retour au site</span>
          </button>
        </div>
      </header>

      {/* Contenu principal : Cadre Espace de Connexion centré */}
      <main className="flex-1 w-full max-w-xl mx-auto px-4 sm:px-6 py-8 sm:py-16 flex items-center justify-center">
        <div className="w-full bg-white border border-slate-200 rounded-3xl p-6 sm:p-9 shadow-sm flex flex-col justify-between">
          <div>
            {/* En-tête formulaire */}
            <div className="mb-6 pb-4 border-b border-slate-100 text-center sm:text-left">
              <h2 className="text-2xl font-black text-[#0b192c]">Espace de Connexion</h2>
              <p className="text-xs text-slate-500 font-medium mt-1">
                Saisissez vos identifiants pour accéder à votre espace
              </p>
            </div>

            {/* Message d'erreur */}
            {error && (
              <div className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2.5 leading-relaxed shadow-2xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{error}</span>
              </div>
            )}

            {/* Notification de réinitialisation réussie */}
            {successNotice && (
              <div className="mb-4 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2.5 leading-relaxed shadow-2xs">
                <CheckCircle className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                <span>{successNotice}</span>
              </div>
            )}

            {/* Formulaire interactif */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="investor-email" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Adresse e-mail professionnelle
                </label>
                <div className="relative">
                  <input
                    ref={emailInputRef}
                    id="investor-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    value={email}
                    onChange={(e) => handleEmailChange(e.target.value)}
                    onInput={(e) => handleEmailChange(e.target.value)}
                    onBlur={(e) => setEmail(e.target.value.trim().toLowerCase())}
                    placeholder="nom@societe.com"
                    className="w-full pl-4 pr-10 py-3 rounded-xl bg-slate-50 border border-slate-300 text-sm font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-600 transition-colors shadow-inner"
                  />
                  <Mail className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label htmlFor="investor-password" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Mot de passe
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setSuccessNotice('');
                      setIsResetModalOpen(true);
                    }}
                    className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                  >
                    Mot de passe oublié ?
                  </button>
                </div>
                <div className="relative">
                  <input
                    ref={passwordInputRef}
                    id="investor-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => handlePasswordChange(e.target.value)}
                    onInput={(e) => handlePasswordChange(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-4 pr-10 py-3 rounded-xl bg-slate-50 border border-slate-300 text-sm font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-600 transition-colors shadow-inner font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition cursor-pointer"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {passwordSpaceWarning && (
                  <p className="mt-1.5 text-[11px] font-medium text-amber-700">
                    Espace détecté en début ou fin de mot de passe (vérifiez votre copier-coller).
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-blue-600 via-cyan-600 to-teal-500 hover:from-blue-700 hover:to-teal-600 text-white font-bold text-sm shadow-md shadow-blue-500/20 transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Lock className="w-4 h-4" />
                <span>{isLoading ? 'Connexion en cours...' : 'Se connecter à l\'espace transactionnel'}</span>
              </button>
            </form>

            {/* Demande d'accès pour nouvel investisseur */}
            <div className="mt-6 pt-6 border-t border-slate-100 text-center">
              <span className="text-xs text-slate-500 font-medium">
                Vous n'avez pas encore d'accréditation signée ?
              </span>
              <button
                type="button"
                onClick={() => setIsRegisterModalOpen(true)}
                className="w-full mt-2.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer border border-slate-200"
              >
                <FileSignature className="w-3.5 h-3.5 text-slate-600" />
                <span>Demander un accès Data Room (Signature NDA)</span>
              </button>
            </div>
          </div>

          <p className="text-center text-[11px] text-slate-400 font-medium mt-6">
            Besoin d'assistance ? Contactez le bureau M&amp;A : <strong className="text-slate-600">contact@enr-courtage.fr</strong>
          </p>
        </div>
      </main>

      {/* Footer institutionnel */}
      <footer className="border-t border-slate-200 bg-white px-4 sm:px-8 py-3 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <div>
          <strong>ENR COURTAGE SAS</strong> • 7 Rue Gutenberg, 33700 Mérignac • RCS Bordeaux 881 890 982
        </div>
        <div className="text-[11px] text-slate-400">
          Plateforme M&A Sécurisée • Conforme Délibération CRE 2025-227 & TURPE 7
        </div>
      </footer>

      {/* Modale d'enregistrement & signature de NDA */}
      <RegisterNdaModal
        isOpen={isRegisterModalOpen}
        onClose={() => setIsRegisterModalOpen(false)}
      />

      {/* Modale de réinitialisation de mot de passe */}
      <ResetPasswordModal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        initialEmail={email}
        onSuccess={(resetEmail, newPass) => {
          setEmail(resetEmail);
          setPassword(newPass);
          setSuccessNotice('Votre mot de passe a été réinitialisé avec succès ! Vous pouvez maintenant vous connecter.');
        }}
      />
    </div>
  );
}
