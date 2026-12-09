import { Capacitor } from '@capacitor/core';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const dismissalKey = 'mood-log-install-dismissed';
const instagramDismissalKey = 'mood-log-instagram-handoff-dismissed';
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
  const [dismissedEmbedded, setDismissedEmbedded] = useState(() => {
    try { return sessionStorage.getItem(instagramDismissalKey) === '1'; }
    catch { return false; }
  });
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
    if (!embeddedEntryPaths.includes(pathname) || dismissedEmbedded) return null;
    return (
      <InstagramBrowserNotice key={pathname} ios={ios} onDismiss={() => {
        setDismissedEmbedded(true);
        try { sessionStorage.setItem(instagramDismissalKey, '1'); }
        catch { /* Dismiss for this visit when storage is unavailable. */ }
      }}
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
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setStatus('copied');
    } catch {
      setStatus('manual');
    }
  }

  return (
    <dialog ref={dialogRef} aria-labelledby='instagram-handoff-heading'
      aria-describedby='instagram-handoff-summary'
      onCancel={(event) => { event.preventDefault(); onDismiss(); }}
      className='m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-y-auto overscroll-contain rounded-2xl border border-[var(--mood-border)] bg-[var(--mood-surface)] p-5 text-[var(--mood-text)] shadow-xl backdrop:bg-slate-950/50 sm:p-6'>
      <p className='text-sm font-medium text-[var(--mood-text-muted)]'>Abriste Mood Log desde Instagram</p>
      <h2 id='instagram-handoff-heading' className='mt-1 text-xl font-semibold'>Para una mejor experiencia, abre Mood Log en {browser}</h2>
      <p id='instagram-handoff-summary' className='mt-2 text-sm text-[var(--mood-text-muted)]'>
        El navegador de Instagram puede impedir el inicio de sesión con Google o la instalación en tu pantalla de inicio.
      </p>
      <p className='mt-3 text-sm'>
        Toca el menú de Instagram (⋯) y elige «Abrir en el navegador». Si no ves esa opción, copia el enlace y pégalo en {browser}.
      </p>
      <div className='mt-4 flex flex-wrap gap-2'>
        <button type='button' autoFocus className='btn-primary min-h-11 text-sm' onClick={() => void copyLink()}>Copiar enlace</button>
        <button type='button' className={secondaryButton} onClick={onDismiss}>Seguir aquí</button>
      </div>
      <p className={status === 'idle' ? 'sr-only' : 'mt-3 text-sm text-[var(--mood-text-muted)]'} role='status'>
        {status === 'copied' ? `Enlace copiado. Pégalo en ${browser}.`
          : status === 'manual' ? `Mantén presionado el enlace de abajo, cópialo y pégalo en ${browser}.` : ''}
      </p>
      {status === 'manual' && (
        <input aria-label='Enlace público de Mood Log' readOnly value={publicUrl}
          onFocus={(event) => event.currentTarget.select()}
          className='mt-2 min-h-11 w-full rounded-lg border border-[var(--mood-border)] bg-[var(--mood-surface)] px-3 text-base' />
      )}
    </dialog>
  );
}
