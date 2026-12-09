import { Capacitor } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const dismissalKey = 'mood-log-install-dismissed';
const reminderInterval = 7 * 24 * 60 * 60 * 1000;
const embeddedEntryPaths = ['/', '/login', '/register', '/instalar'];
const noticeClasses = 'install-notice fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-2xl border border-[var(--mood-border)] bg-[var(--mood-surface)] p-4 text-[var(--mood-text)] shadow-xl';
const secondaryButton = 'min-h-11 rounded-xl px-4 text-sm font-medium';
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export default function InstallNotice() {
  const { pathname } = useLocation();
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [dismissed, setDismissed] = useState(() => {
    try { return Date.now() - Number(localStorage.getItem(dismissalKey)) < reminderInterval; }
    catch { return false; }
  });
  const [installed, setInstalled] = useState(isStandalone);
  const [showSteps, setShowSteps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dismissedEmbeddedPath, setDismissedEmbeddedPath] = useState<string | null>(null);
  const instagram = /\bInstagram\b/i.test(navigator.userAgent);
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(navigator.userAgent);

  useEffect(() => {
    if (Capacitor.isNativePlatform() || instagram) return;
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [instagram]);

  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(dismissalKey, String(Date.now())); }
    catch { /* Dismiss for this visit when storage is unavailable. */ }
  };

  const install = async () => {
    if (!prompt) {
      setShowSteps(true);
      return;
    }
    setBusy(true);
    setPrompt(null);
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === 'accepted') setInstalled(true);
      else dismiss();
    } catch {
      setShowSteps(true);
    } finally {
      setBusy(false);
    }
  };

  if (instagram && (ios || android) && !installed && !Capacitor.isNativePlatform()) {
    if (!embeddedEntryPaths.includes(pathname) || dismissedEmbeddedPath === pathname) return null;
    return (
      <InstagramBrowserNotice key={pathname} ios={ios} onDismiss={() => setDismissedEmbeddedPath(pathname)}
        publicUrl={new URL(pathname, window.location.origin).href} />
    );
  }

  if (!['/', '/dashboard'].includes(pathname) || installed || dismissed || Capacitor.isNativePlatform()
    || (!ios && !android)) return null;

  return (
    <aside aria-label='Instalar Mood Log' className={noticeClasses}>
      <p className='font-semibold'>¿Quieres agregar Mood Log a tu pantalla de inicio?</p>
      <p className='mt-1 text-sm text-[var(--mood-text-muted)]' aria-live='polite'>
        {showSteps
          ? ios
            ? 'Abre Mood Log en Safari. Toca Compartir → Agregar a pantalla de inicio → Agregar. Activa «Abrir como app web» si aparece.'
            : 'Abre Mood Log en Chrome. Toca el menú ⋮ → Agregar a pantalla de inicio y confirma.'
          : 'Abre la app desde su ícono y registra cómo te sientes en unos toques.'}
      </p>
      <div className='mt-3 flex flex-wrap gap-2'>
        {showSteps && <Link className='btn-primary inline-flex min-h-11 items-center text-sm' to='/instalar'>Ver pasos con íconos</Link>}
        {!showSteps && <button type='button' disabled={busy} onClick={() => void install()} className='btn-primary text-sm'>
          {prompt || busy ? 'Instalar Mood Log' : 'Ver cómo agregarla'}
        </button>}
        <button type='button' onClick={dismiss} className={secondaryButton}>
          {showSteps ? 'Cerrar' : 'Ahora no'}
        </button>
      </div>
    </aside>
  );
}

function InstagramBrowserNotice({ publicUrl, ios, onDismiss }: {
  publicUrl: string;
  ios: boolean;
  onDismiss: () => void;
}) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const browser = ios ? 'Safari' : 'Chrome';

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setStatus('copied');
    } catch {
      setStatus('manual');
    }
  }

  return (
    <aside aria-label='Abrir Mood Log fuera de Instagram' className={noticeClasses}>
      <p className='font-semibold'>Abre Mood Log en {browser}</p>
      <p className='mt-1 text-sm text-[var(--mood-text-muted)]'>
        El navegador de Instagram puede impedir el acceso con Google o la instalación.
        Abre el menú de Instagram y busca «Abrir en el navegador». Si no aparece,
        copia este enlace y pégalo en {browser}. Entra con la misma cuenta que usarás en la app.
      </p>
      <div className='mt-3 flex flex-wrap gap-2'>
        <button type='button' className='btn-primary text-sm' onClick={() => void copyLink()}>Copiar enlace</button>
        <button type='button' className={secondaryButton} onClick={onDismiss}>Cerrar aviso</button>
      </div>
      <p className='mt-2 text-sm text-[var(--mood-text-muted)]' role='status'>
        {status === 'copied' ? `Enlace copiado. Pégalo en ${browser}.`
          : status === 'manual' ? `Mantén presionado el enlace de abajo, cópialo y pégalo en ${browser}.` : ''}
      </p>
      {status === 'manual' && (
        <input aria-label='Enlace público de Mood Log' readOnly value={publicUrl}
          onFocus={(event) => event.currentTarget.select()}
          className='mt-2 min-h-11 w-full rounded-lg border border-[var(--mood-border)] bg-[var(--mood-surface)] px-3 text-base' />
      )}
    </aside>
  );
}
