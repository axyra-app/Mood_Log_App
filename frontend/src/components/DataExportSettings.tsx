import { Download } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { exportUserData, type ExportVerification } from '../services/userDataExportService';

const GOOGLE_VERIFICATION_TIMEOUT = 90_000;
const isInstalledOnAppleMobile = () => {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return apple && (window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true);
};

const PREPARED_EXPORT_TTL = 5 * 60_000;
type PreparedExport = { file: File; url: string; shareable: boolean };

type Props = { userId: string; hasPassword: boolean; hasGoogle: boolean };

export default function DataExportSettings({ userId, hasPassword, hasGoogle }: Props) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [stage, setStage] = useState<'verifying' | 'preparing' | null>(null);
  const busy = stage !== null;
  const [complete, setComplete] = useState(false);
  const [installed] = useState(isInstalledOnAppleMobile);
  const [error, setError] = useState('');
  const [prepared, setPrepared] = useState<PreparedExport | null>(null);
  const [notice, setNotice] = useState('');
  const preparedUrl = useRef<string | null>(null);
  const readyLink = useRef<HTMLAnchorElement>(null);
  const shareButton = useRef<HTMLButtonElement>(null);
  const pending = useRef<AbortController | null>(null);
  const entry = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const confirmation = useRef<HTMLHeadingElement>(null);

  useEffect(() => () => {
    pending.current?.abort();
    if (preparedUrl.current) URL.revokeObjectURL(preparedUrl.current);
  }, []);
  useEffect(() => {
    if (!prepared) return;
    if (prepared.shareable) shareButton.current?.focus();
    else readyLink.current?.focus();
    const timer = window.setTimeout(() => {
      discardPrepared();
      setNotice('El archivo preparado venció. Verifica tu identidad de nuevo para generar otra copia.');
    }, PREPARED_EXPORT_TTL);
    return () => window.clearTimeout(timer);
  }, [prepared]);
  useEffect(() => {
    if (open) confirmation.current?.focus();
    else if (restoreFocus.current) {
      entry.current?.focus();
      restoreFocus.current = false;
    }
  }, [open, prepared]);

  function discardPrepared() {
    restoreFocus.current = true;
    if (preparedUrl.current) URL.revokeObjectURL(preparedUrl.current);
    preparedUrl.current = null;
    setPrepared(null);
  }

  async function shareFile() {
    if (!prepared || !prepared.shareable) return;
    setNotice('');
    try {
      await navigator.share({ files: [prepared.file] });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setNotice('No se pudo abrir el menú para guardar. Usa «Guardar JSON».');
      }
    }
  }

  function cancel() {
    pending.current?.abort();
    pending.current = null;
    setStage(null);
    restoreFocus.current = true;
    setOpen(false);
    setPassword('');
    setError('');
  }

  async function confirm(verification: ExportVerification) {
    if (pending.current || !open) return;
    const controller = new AbortController();
    pending.current = controller;
    setStage('verifying');
    setPassword('');
    setError('');
    let timer: number | undefined;
    if (installed && verification.method === 'google') {
      timer = window.setTimeout(() => {
        if (pending.current !== controller) return;
        controller.abort();
        pending.current = null;
        setStage(null);
        setError('Google no terminó la verificación. Intenta de nuevo o abre Mood Log en Safari para exportar.');
      }, GOOGLE_VERIFICATION_TIMEOUT);
    }
    try {
      const data = await exportUserData(userId, verification, controller.signal, () => {
        window.clearTimeout(timer);
        if (pending.current === controller) setStage('preparing');
      });
      if (controller.signal.aborted) return;
      const filename = `mood-log-datos-${data.exportedAt.slice(0, 10)}.json`;
      const file = new File([JSON.stringify(data, null, 2)], filename, { type: 'application/json' });
      if (!installed) {
        const url = URL.createObjectURL(file);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        restoreFocus.current = true;
        setOpen(false);
        setComplete(true);
        return;
      }
      let shareable = false;
      try {
        shareable = typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] }) === true;
      } catch { /* Browsers without native file sharing can still use the download link. */ }
      const url = URL.createObjectURL(file);
      preparedUrl.current = url;
      setOpen(false);
      setPrepared({ file, url, shareable });
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(error instanceof Error ? error.message : 'No se pudo descargar. Inténtalo de nuevo.');
      }
    } finally {
      window.clearTimeout(timer);
      if (pending.current === controller) {
        pending.current = null;
        setStage(null);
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
      </p>
      {!open && !prepared && (
        <button ref={entry} type="button" className={primary} disabled={!hasPassword && !hasGoogle}
          onClick={() => { setNotice(''); setComplete(false); setOpen(true); }}>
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
              <button type="submit" className={primary} disabled={busy || !password}>{installed ? 'Verificar contraseña' : 'Confirmar y descargar'}</button>
            </form>
          )}
          <div className="flex flex-wrap gap-2">
            {hasGoogle && <button type="button" className={hasPassword ? secondary : primary} disabled={busy}
              onClick={() => void confirm({ method: 'google' })}>Verificar con Google</button>}
            <button type="button" className={secondary} onClick={cancel}>Cancelar descarga</button>
          </div>
          {busy && <p role="status" className="text-sm text-[var(--mood-text-muted)]">
            {stage === 'preparing' ? 'Preparando tu copia…' : 'Esperando la verificación de identidad…'}
          </p>}
          {installed && hasGoogle && <p className="text-sm text-[var(--mood-text-muted)]">
            Si no se abre Google o no regresa a Mood Log, cancela y abre mood-log-app-main.vercel.app
            en Safari. Luego entra a Configuración → Exportar mis datos.
          </p>}
          {error && <p role="alert" className="text-sm text-[var(--editorial-danger)]">{error}</p>}
        </div>
      )}
      {prepared && !open && (
        <div className="space-y-3">
          <p role="status" className="text-sm text-[var(--mood-text-muted)]">
            {prepared.shareable
              ? 'Tu archivo está listo. Toca «Guardar en Archivos» y elige esa opción en el menú del iPhone o iPad.'
              : 'Tu archivo está listo. Toca «Guardar JSON». Si no se guarda, abre Mood Log en Safari y repite la exportación.'}
          </p>
          <div className="flex flex-wrap gap-2">
            {prepared.shareable && (
              <button ref={shareButton} type="button" className={primary} onClick={() => void shareFile()}>Guardar en Archivos</button>
            )}
            <a ref={readyLink} href={prepared.url} download={prepared.file.name} className={prepared.shareable ? secondary : primary}>Guardar JSON</a>
            <button type="button" className={secondary} onClick={() => { discardPrepared(); setNotice(''); }}>Descartar copia preparada</button>
          </div>
        </div>
      )}
      {complete && !open && <p role="status" className="mt-2 text-sm text-[var(--mood-text-muted)]">Descarga iniciada.</p>}
      {notice && !open && <p role="status" className="mt-2 text-sm text-[var(--mood-text-muted)]">{notice}</p>}
    </section>
  );
}
