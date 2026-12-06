import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import Header from '../components/Header';
import { useAuth } from '../contexts/AuthContext';
import { logSanitizedClientError } from '../utils/safeClientLog';
import './Profile.css';

export default function Profile() {
  const { user, updateUserProfile } = useAuth();
  if (!user) return null;

  return <PrivateProfile key={user.uid} name={user.displayName ?? ''} email={user.email}
    onSave={updateUserProfile} />;
}

function PrivateProfile({ name, email, onSave }: {
  name: string;
  email: string | null;
  onSave: (name: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const editing = draft !== null;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || saving) return;
    const newName = draft.trim();
    if (!newName || newName.length > 120) {
      setFeedback({ error: true, text: 'Escribe un nombre o apodo de hasta 120 caracteres.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      await onSave(newName);
      setDraft(null);
      setFeedback({ error: false, text: 'Nombre guardado.' });
    } catch (error) {
      logSanitizedClientError('Profile update failed', error);
      setFeedback({ error: true, text: 'No pudimos guardar el nombre. Conservamos tu cambio para que puedas reintentar.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen mood-canvas">
      <Header title="Mi perfil" backTo="/dashboard" backLabel="Volver al inicio" />
      <main className="private-profile">
        <header className="private-profile-intro">
          <p className="private-profile-kicker"><Lock size={16} aria-hidden="true" /> Cuenta privada</p>
          <h1>Tu espacio personal.</h1>
          <p>No hay un perfil público ni conexión con psicólogos. Aquí solo eliges cómo quieres que Mood Log te llame.</p>
        </header>
        <section aria-labelledby="profile-name-heading" className="private-profile-section">
          <h2 id="profile-name-heading">Nombre o apodo</h2>
          {editing ? (
            <form onSubmit={save}>
              <label className="sr-only" htmlFor="profile-name">Nombre o apodo</label>
              <input id="profile-name" name="displayName" type="text" autoComplete="nickname"
                maxLength={120} autoFocus required value={draft} disabled={saving}
                onChange={(event) => { setDraft(event.target.value); setFeedback(null); }} />
              <div className="private-profile-actions">
                <button type="submit" className="private-profile-primary" disabled={saving || draft.trim() === name}>
                  {saving ? 'Guardando…' : 'Guardar'}
                </button>
                <button type="button" className="private-profile-secondary" disabled={saving}
                  onClick={() => { setDraft(null); setFeedback(null); }}>Cancelar</button>
              </div>
            </form>
          ) : (
            <div className="private-profile-row">
              <p className="private-profile-value">{name || 'Sin nombre elegido'}</p>
              <button type="button" className="private-profile-secondary"
                onClick={() => { setDraft(name); setFeedback(null); }}>Editar nombre</button>
            </div>
          )}
          {feedback && <p className="private-profile-feedback" role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
        </section>
        <section aria-labelledby="profile-email-heading" className="private-profile-section">
          <h2 id="profile-email-heading">Correo de acceso</h2>
          {email && <p className="private-profile-value">{email}</p>}
          <p>Este correo está vinculado a tu inicio de sesión y no se modifica desde el perfil.</p>
        </section>
        <section aria-labelledby="profile-data-heading" className="private-profile-section">
          <h2 id="profile-data-heading">Privacidad y seguridad</h2>
          <p>Gestiona la contraseña y los permisos de IA, o descarga una copia de tus datos desde Configuración.</p>
          <Link className="private-profile-link" to="/settings">Abrir configuración</Link>
        </section>
      </main>
    </div>
  );
}
