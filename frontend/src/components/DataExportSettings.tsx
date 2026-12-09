import { Capacitor } from '@capacitor/core';
import { Download } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { exportUserData, type ExportVerification } from '../services/userDataExportService';

type Props = { userId: string; hasPassword: boolean; hasGoogle: boolean };

const officialExportUrl = 'https://mood-log-app-main.vercel.app/settings';

function isAppContext() {
  return Capacitor.isNativePlatform()
    || window.matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
    || /\bInstagram\b/i.test(navigator.userAgent);
}

export default function DataExportSettings(props: Props) {
  if (!isAppContext()) return <BrowserDataExportSettings {...props} />;

  return (
    <section className="card" aria-labelledby="data-export-title">
      <div className="mb-3 flex items-center gap-2">
        <Download className="h-5 w-5 text-[var(--book-accent)]" aria-hidden="true" />
        <h2 id="data-export-title" className="font-semibold text-[var(--mood-text)]">Exportar mis datos</h2>
      </div>
      <p className="mb-3 text-sm text-[var(--mood-text-muted)]">
        La exportación del JSON está disponible únicamente desde la página web oficial de Mood Log.
        Abre Safari o Chrome, entra con la misma cuenta y ve a Configuración → Exportar mis datos.
      </p>
      <a className="btn-primary inline-flex min-h-11 items-center text-sm" href={officialExportUrl}
        target="_blank" rel="noopener noreferrer">Ir a la web oficial</a>
    </section>
  );
}

function BrowserDataExportSettings({ userId, hasPassword, hasGoogle }: Props) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [complete, setComplete] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const entry = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const confirmation = useRef<HTMLHeadingElement>(null);

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (open) confirmation.current?.focus();
    else if (restoreFocus.current) {
      entry.current?.focus();
      restoreFocus.current = false;
    }
  }, [open]);

  function cancel() {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    restoreFocus.current = true;
    setOpen(false);
    setPassword('');
    setError('');
  }

  async function confirm(verification: ExportVerification) {
    if (pending.current || !open) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setPassword('');
    setError('');
    try {
      const data = await exportUserData(userId, verification, controller.signal);
      if (controller.signal.aborted) return;
      const file = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = `mood-log-datos-${data.exportedAt.slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      restoreFocus.current = true;
      setOpen(false);
      setComplete(true);
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(error instanceof Error ? error.message : 'No se pudo descargar. Inténtalo de nuevo.');
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  function confirmPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password) void confirm({ method: 'password', password });
  }

  const secondary = 'min-h-11 rounded-lg border border-[var(--editorial-control)] px-4 py-2 font-semibold text-[var(--book-accent)] disabled:opacity-60';
  const primary = 'btn-primary inline-flex min-h-11 items-center gap-2 disabled:opacity-60';

  return (
    <section className="card" aria-labelledby="data-export-title">
      <div className="mb-3 flex items-center gap-2">
        <Download className="h-5 w-5 text-[var(--book-accent)]" aria-hidden="true" />
        <h2 id="data-export-title" className="font-semibold text-[var(--mood-text)]">Exportar mis datos</h2>
      </div>
      <p className="mb-4 text-sm text-[var(--mood-text-muted)]">
        Descarga una copia JSON de tu perfil, preferencias, registros de ánimo y diario. El archivo es privado:
        guárdalo en un lugar seguro. No incluye archivos adjuntos ni datos guardados solo en el reloj.
        Esta descarga está disponible desde la página web oficial.
      </p>
      {!open && (
        <button ref={entry} type="button" className={primary} disabled={!hasPassword && !hasGoogle}
          onClick={() => { setComplete(false); setOpen(true); }}>
          Descargar mis datos
        </button>
      )}
      {!(hasPassword || hasGoogle) && <p className="mt-2 text-sm text-[var(--mood-text-muted)]">Tu método de acceso no admite esta verificación. Contacta a soporte.</p>}
      {open && (
        <div className="space-y-3 border-t border-[var(--mood-border)] pt-4">
          <h3 ref={confirmation} tabIndex={-1} className="font-semibold text-[var(--mood-text)]">Confirma tu identidad</h3>
          <p className="text-sm text-[var(--mood-text-muted)]">Verifica que seas tú antes de descargar una copia de tu diario.</p>
          {hasPassword && (
            <form onSubmit={confirmPassword} className="space-y-2">
              <label htmlFor="export-password" className="block text-sm font-medium">Contraseña actual</label>
              <input id="export-password" type="password" autoComplete="current-password" required disabled={busy}
                value={password} onChange={(event) => setPassword(event.target.value)} className="w-full min-h-11 rounded-lg border border-[var(--editorial-control)] bg-[var(--mood-surface)] px-3 text-base text-[var(--mood-text)]" />
              <button type="submit" className={primary} disabled={busy || !password}>Confirmar y descargar</button>
            </form>
          )}
          <div className="flex flex-wrap gap-2">
            {hasGoogle && <button type="button" className={hasPassword ? secondary : primary} disabled={busy}
              onClick={() => void confirm({ method: 'google' })}>Verificar con Google</button>}
            <button type="button" className={secondary} onClick={cancel}>Cancelar descarga</button>
          </div>
          {busy && <p role="status" className="text-sm text-[var(--mood-text-muted)]">Verificando identidad y preparando tu copia…</p>}
          {error && <p role="alert" className="text-sm text-[var(--editorial-danger)]">{error}</p>}
        </div>
      )}
      {complete && !open && <p role="status" className="mt-2 text-sm text-[var(--mood-text-muted)]">Descarga iniciada.</p>}
    </section>
  );
}
