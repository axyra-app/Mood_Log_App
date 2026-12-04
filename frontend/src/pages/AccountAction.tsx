import { applyActionCode, checkActionCode, confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import AccessPage from '../components/AccessPage';
import { auth } from '../services/firebase';

const actions = {
  resetPassword: { title: 'Crea una nueva contraseña', operation: 'PASSWORD_RESET', done: 'Tu contraseña se actualizó.' },
  verifyEmail: { title: 'Confirma tu correo', operation: 'VERIFY_EMAIL', done: 'Tu correo quedó confirmado.' },
  recoverEmail: { title: 'Recupera tu correo anterior', operation: 'RECOVER_EMAIL', done: 'Tu correo anterior se restauró.' },
  verifyAndChangeEmail: { title: 'Confirma tu nuevo correo', operation: 'VERIFY_AND_CHANGE_EMAIL', done: 'Tu correo se actualizó.' },
} as const;

type Action = keyof typeof actions;

export default function AccountAction() {
  const [link] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode') ?? '';
    return {
      mode: Object.prototype.hasOwnProperty.call(actions, mode) ? mode as Action : null,
      code: params.get('oobCode') ?? '',
    };
  });
  const [state, setState] = useState<'checking' | 'ready' | 'invalid' | 'done'>('checking');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const action = link.mode ? actions[link.mode] : null;

  useEffect(() => {
    window.history.replaceState(window.history.state, '', window.location.pathname);
    if (!action || !link.code) {
      setState('invalid');
      return;
    }
    let active = true;
    const verification = link.mode === 'resetPassword'
      ? verifyPasswordResetCode(auth, link.code).then(() => true)
      : checkActionCode(auth, link.code).then((info) => info.operation === action.operation);
    void verification.then((valid) => {
      if (active) setState(valid ? 'ready' : 'invalid');
    }, () => {
      if (active) setState('invalid');
    });
    return () => { active = false; };
  }, [action, link]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || state !== 'ready') return;
    if (link.mode === 'resetPassword' && password !== confirmation) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (link.mode === 'resetPassword') await confirmPasswordReset(auth, link.code, password);
      else await applyActionCode(auth, link.code);
      setPassword('');
      setConfirmation('');
      setState('done');
    } catch (cause) {
      const code = (cause as { code?: string } | null)?.code;
      if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') setState('invalid');
      else setError(code === 'auth/weak-password' || code === 'auth/password-does-not-meet-requirements'
        ? 'Prueba una contraseña más larga que combine letras, números y símbolos.'
        : 'No pudimos guardar el cambio. Intenta de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AccessPage chapter='Gestionar cuenta' title={action?.title ?? 'Gestiona tu cuenta'}>
      <div className='access-content'>
        <div>
          {state === 'checking' && <p className='mt-2 text-sm' role='status'>Verificando el enlace…</p>}
          {state === 'done' && <p className='mt-2' role='status'>{action?.done}</p>}
          {state === 'invalid' && <p className='mt-2' role='alert'>Este enlace venció, ya se usó o no es válido. Abre el correo más reciente o solicita un enlace nuevo.</p>}
        </div>
        {state === 'ready' && (
          <form className='access-form' onSubmit={submit}>
            {link.mode === 'resetPassword' && (
              <>
                <label className='access-field'>Nueva contraseña
                  <input type={visible ? 'text' : 'password'} autoComplete='new-password' minLength={6} required value={password} onChange={(event) => setPassword(event.target.value)} />
                </label>
                <label className='access-field'>Repite la contraseña
                  <input type={visible ? 'text' : 'password'} autoComplete='new-password' required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
                </label>
                <label className='access-choice'><input type='checkbox' checked={visible} onChange={(event) => setVisible(event.target.checked)} /> Mostrar contraseñas</label>
              </>
            )}
            {error && <p role='alert' className='access-error'>{error}</p>}
            <button type='submit' disabled={saving} className='access-primary'>{saving ? 'Guardando…' : link.mode === 'resetPassword' ? 'Guardar contraseña' : 'Confirmar cambio'}</button>
          </form>
        )}
        {state === 'invalid' && link.mode === 'resetPassword' && <Link className='access-primary' to='/forgot-password'>Solicitar otro enlace</Link>}
        <Link className='access-link' to='/login'>Volver a iniciar sesión</Link>
      </div>
    </AccessPage>
  );
}

