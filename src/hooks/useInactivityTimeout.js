import { useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useInvestorStore } from '@/stores/useInvestorStore';

const INACTIVITY_LIMIT_MS = 60 * 60 * 1000; // 60 minutes

/**
 * Hook surveillant l'inactivité de l'utilisateur sur l'espace investisseur.
 * Déconnecte automatiquement la session après 60 minutes sans interaction,
 * conformément aux exigences réglementaires et secret d'affaires.
 */
export function useInactivityTimeout() {
  const navigate = useNavigate();
  const { currentInvestor, logout, logSecurityEvent } = useInvestorStore();
  const timerRef = useRef(null);

  const performLogout = useCallback(() => {
    if (!currentInvestor) return;

    if (logSecurityEvent) {
      logSecurityEvent({
        eventType: 'TIMEOUT_LOGOUT',
        targetResource: 'SESSION_INVESTISSEUR',
        details: `Déconnexion automatique après 60 minutes d'inactivité pour ${currentInvestor.email}`,
      });
    }

    if (logout) {
      logout();
    }

    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.removeItem('enr_last_activity');
        window.sessionStorage.setItem(
          'enr_session_notice',
          "Votre session a été fermée automatiquement après 60 minutes d'inactivité par mesure de sécurité (conformité RGPD et secret des affaires)."
        );
      }
    } catch {
      // ignore sessionStorage errors in strict privacy browsers
    }

    navigate('/investisseurs', { replace: true });
  }, [currentInvestor, logout, logSecurityEvent, navigate]);

  const resetTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }

    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem('enr_last_activity', Date.now().toString());
      }
    } catch {
      // ignore sessionStorage errors
    }

    timerRef.current = setTimeout(() => {
      performLogout();
    }, INACTIVITY_LIMIT_MS);
  }, [performLogout]);

  useEffect(() => {
    if (!currentInvestor) return;

    // Refresh activity timestamp when user enters or is authenticated
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const savedTime = window.sessionStorage.getItem('enr_last_activity');
        if (savedTime) {
          const elapsed = Date.now() - parseInt(savedTime, 10);
          // Only trigger inactivity logout if the user was ALREADY logged in during this active browsing session
          if (elapsed >= INACTIVITY_LIMIT_MS) {
            window.sessionStorage.setItem('enr_last_activity', Date.now().toString());
          }
        } else {
          window.sessionStorage.setItem('enr_last_activity', Date.now().toString());
        }
      }
    } catch {
      // ignore sessionStorage errors
    }

    resetTimer();

    // Événements d'activité utilisateur
    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click'];
    const handleActivity = () => {
      resetTimer();
    };

    events.forEach((evt) => {
      window.addEventListener(evt, handleActivity, { passive: true });
    });

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      events.forEach((evt) => {
        window.removeEventListener(evt, handleActivity);
      });
    };
  }, [currentInvestor, resetTimer, performLogout]);
}
