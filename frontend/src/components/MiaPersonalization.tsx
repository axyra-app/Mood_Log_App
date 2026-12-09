import { deleteField, doc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { useAiPermission } from '../hooks/useAiPermission';
import { db } from '../services/firebase';
import { MIA_MEMORY_LIMIT, sanitizeMiaMemory } from '../utils/miaContext';

export function MiaPersonalization({ uid, chatEnabled, disabled }: { uid: string; chatEnabled: boolean; disabled: boolean }) {
  const [useMemory, setUseMemory] = useAiPermission('miaMemory');
  const [useMood, setUseMood] = useAiPermission('miaMood');
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => onSnapshot(doc(db, 'users', uid), (snapshot) => {
    if (snapshot.metadata.hasPendingWrites) return;
    setSaved(sanitizeMiaMemory(snapshot.data()?.settings?.miaMemory));
  }, () => {
    setStatus('No pudimos cargar tu memoria. Cierra y abre Personalizar MIA para volver a intentar.');
  }), [uid]);

  async function saveMemory(forget = false) {
    const value = forget ? '' : sanitizeMiaMemory(draft);
    if (disabled || saving || saved === null || (!forget && !value)) return;
    setStatus('');
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', uid), {
        'settings.miaMemory': value || deleteField(),
        updatedAt: serverTimestamp(),
      });
      if (forget) setUseMemory(false);
      setSaved(value);
      setDraft(null);
      setStatus(forget ? 'Recuerdo eliminado de Mood Log.' : 'Recuerdo guardado en tu cuenta.');
    } catch {
      setStatus('No pudimos guardar el cambio. Intenta de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-label="Personalizar MIA" className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain border-b border-[var(--editorial-control)] bg-[var(--mood-surface-muted)] px-4 py-3 text-xs text-[var(--mood-text)]">
      <div>
        <h3 className="font-semibold">Lo que quiero que MIA recuerde</h3>
        <p className="mt-1 leading-relaxed">Escribe qué te ayuda o cómo prefieres que te acompañe. Solo se guarda lo que pongas aquí; evita datos que no quieras compartir.</p>
        <label className="sr-only" htmlFor="mia-memory">Mi recuerdo para MIA</label>
        <textarea id="mia-memory" rows={2} maxLength={MIA_MEMORY_LIMIT}
          className="mt-2 w-full rounded-lg border border-[var(--editorial-control)] bg-[var(--mood-surface)] p-2 text-base sm:text-sm"
          placeholder="Ej.: Me ayuda salir a caminar. Prefiero una pregunta a la vez."
          disabled={saved === null || saving || disabled} value={draft ?? saved ?? ''}
          onChange={(event) => setDraft(event.target.value)} />
        <div className="flex flex-wrap gap-3">
          <button type="button" className="min-h-8 font-semibold underline disabled:opacity-50"
            disabled={disabled || saving || !sanitizeMiaMemory(draft) || sanitizeMiaMemory(draft) === saved}
            onClick={() => void saveMemory()}>Guardar recuerdo</button>
          {saved && <button type="button" className="min-h-8 underline disabled:opacity-50"
            disabled={disabled || saving} onClick={() => void saveMemory(true)}>Borrar recuerdo</button>}
        </div>
        <p role="status">{status}</p>
      </div>
      <label className="flex items-start gap-2 leading-relaxed">
        <input type="checkbox" className="mt-0.5 shrink-0" checked={useMemory}
          disabled={disabled || (!useMemory && (!chatEnabled || !saved))} onChange={(event) => setUseMemory(event.target.checked)} />
        <span><strong>Usar mi recuerdo en el chat.</strong> Cada mensaje podrá incluir en Groq solo el recuerdo que guardaste.</span>
      </label>
      <label className="flex items-start gap-2 leading-relaxed">
        <input type="checkbox" className="mt-0.5 shrink-0" checked={useMood}
          disabled={disabled || (!useMood && !chatEnabled)} onChange={(event) => setUseMood(event.target.checked)} />
        <span><strong>Usar mis registros de ánimo en el chat.</strong> Con cada mensaje, Mood Log podrá compartir con Groq un máximo de cinco niveles aproximados de los últimos siete días, sin fechas ni notas. Requiere la autorización de ánimo y diario en Configuración.</span>
      </label>
      <p className="leading-relaxed text-[var(--mood-text-muted)]">Puedes retirar cada permiso aquí en cualquier momento. Los permisos solo se guardan en este dispositivo. Borrar el recuerdo no borra datos ya procesados por Groq.</p>
    </section>
  );
}
