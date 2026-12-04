import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { auth } from '../services/firebase';
import { downloadDailyReminder, googleCalendarReminderUrl } from '../utils/dailyReminder';

function decodePushKey(key: string): ArrayBuffer {
  const base64 = key.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), (char) => char.charCodeAt(0)).buffer;
}

async function subscriptionId(subscription: PushSubscription) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(subscription.endpoint));
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
}

const schedulerMessage = {
  unconfigured: 'El servicio de avisos aún no está configurado.',
  unverified: 'Todavía no hay una ejecución confirmada del programador.',
  delayed: 'El programador lleva más de 12 minutos sin registrar una ejecución. El aviso puede retrasarse u omitirse.',
  degraded: 'El programador registró una ejecución incompleta o con problemas.',
  running: 'El programador está procesando un ciclo.',
  recent: 'El programador registró un ciclo reciente. La recepción depende del dispositivo.',
  manual: 'Este entorno usa un envío manual de prueba, sin programador diario.',
} as const;

type SchedulerStatus = keyof typeof schedulerMessage;

const deviceMessage = {
  checking: 'Comprobando permiso y suscripción de este dispositivo…',
  ready: 'Permiso concedido y suscripción reconocida para este dispositivo.',
  different: 'Hay avisos activos en otro dispositivo. Puedes activar este sin desactivar el otro.',
  missing: 'Este dispositivo no tiene avisos activos. Puedes activarlos aquí.',
  denied: 'Las notificaciones están bloqueadas en este dispositivo. Revisa los permisos del sistema.',
  pending: 'Este dispositivo todavía no tiene permiso para mostrar notificaciones.',
  unknown: 'Este dispositivo no pudo comprobar el permiso o la suscripción.',
} as const;
type DeviceStatus = keyof typeof deviceMessage;

type ReminderState = {
  publicKey: string | null; time: string | null; timeZone: string | null;
  deviceId: string | null; deviceIds?: string[]; schedulerStatus?: SchedulerStatus;
};

async function reminderRequest(uid: string, method = 'GET', body?: unknown, targetDevice?: string) {
  const user = auth.currentUser;
  if (user?.uid !== uid) throw new Error('Vuelve a iniciar sesión.');
  const query = targetDevice ? '?deviceId=' + encodeURIComponent(targetDevice) : '';
  const response = await fetch('/api/push-reminders' + query, {
    method, signal: AbortSignal.timeout(12000),
    headers: { Authorization: 'Bearer ' + await user.getIdToken(), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 409) throw new Error('No pudimos guardar el cambio. Recarga la app o desactiva un dispositivo que ya no uses.');
  if (!response.ok) throw new Error('No pudimos conectar con el servicio de recordatorios.');
  return response.json() as Promise<ReminderState>;
}

export default function DailyReminderSettings() {
  const { user } = useAuth();
  const uid = user?.uid;
  const [time, setTime] = useState('19:00');
  const [savedTime, setSavedTime] = useState<string | null>(null);
  const [publicKey, setPublicKey] = useState('');
  const [savedDevices, setSavedDevices] = useState<string[]>([]);
  const [localDevice, setLocalDevice] = useState<string | null>(null);
  const [savedZone, setSavedZone] = useState<string | null>(null);
  const [schedulerStatus, setSchedulerStatus] = useState<SchedulerStatus>('unverified');
  const [deviceStatus, setDeviceStatus] = useState<DeviceStatus>('checking');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const iPhoneOrPad = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const supported = (!iPhoneOrPad || standalone) && window.isSecureContext
    && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const calendarUrl = googleCalendarReminderUrl(time);
  const thisDeviceIsSaved = Boolean(localDevice && savedDevices.includes(localDevice));

  useEffect(() => {
    if (!uid) return;
    let active = true;
    setLoadState('loading');
    setNotice('');
    setPublicKey('');
    setSavedTime(null);
    setSavedDevices([]);
    setLocalDevice(null);
    setSavedZone(null);
    void reminderRequest(uid).then((data) => {
      if (!active) return;
      setPublicKey(data.publicKey ?? '');
      setSchedulerStatus(data.schedulerStatus ?? 'unverified');
      setSavedDevices(data.deviceIds ?? (data.deviceId ? [data.deviceId] : []));
      setSavedZone(data.timeZone);
      setSavedTime(data.time);
      setTime(data.time || '19:00');
      setLoadState('ready');
    }).catch(() => { if (active) setLoadState('error'); });
    return () => { active = false; };
  }, [uid, loadAttempt]);

  useEffect(() => {
    if (!supported) return;
    let active = true;
    let revision = 0;
    const inspect = async () => {
      const current = ++revision;
      let next: DeviceStatus;
      let id: string | null = null;
      try {
        const permission = Notification.permission;
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = await registration?.pushManager.getSubscription();
        id = subscription ? await subscriptionId(subscription) : null;
        if (permission !== 'granted') next = permission === 'denied' ? 'denied' : 'pending';
        else next = id && savedDevices.includes(id) ? 'ready' : savedDevices.length ? 'different' : 'missing';
      } catch { next = 'unknown'; }
      if (active && current === revision) { setLocalDevice(id); setDeviceStatus(next); }
    };
    void inspect();
    window.addEventListener('focus', inspect);
    return () => {
      active = false;
      window.removeEventListener('focus', inspect);
    };
  }, [supported, savedDevices]);

  const save = async () => {
    if (!uid || !supported || !time || !publicKey || busy) return;
    setBusy(true);
    setNotice('');
    let created: PushSubscription | null = null;
    try {
      const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Permite las notificaciones de Mood Log en tu dispositivo.');
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration?.active) throw new Error('Recarga Mood Log y vuelve a intentarlo.');
      const existing = await registration.pushManager.getSubscription();
      const subscription = existing ?? await registration.pushManager.subscribe({
        userVisibleOnly: true, applicationServerKey: decodePushKey(publicKey),
      });
      if (!existing) created = subscription;
      const device = await subscriptionId(subscription);
      const zone = savedZone ?? timeZone;
      await reminderRequest(uid, 'PUT', { subscription: subscription.toJSON(), time, timeZone: zone, consent: true });
      setSavedTime(time);
      setSavedDevices(previous => previous.includes(device) ? previous : [...previous, device]);
      setLocalDevice(device);
      setDeviceStatus('ready');
      setSavedZone(zone);
      setNotice('Recordatorio guardado para este dispositivo.');
    } catch (error) {
      if (created) await created.unsubscribe().catch(() => false);
      setNotice(error instanceof Error ? error.message : 'No pudimos activar el recordatorio.');
    } finally { setBusy(false); }
  };

  const disable = async () => {
    if (!uid || !localDevice || !thisDeviceIsSaved || busy) return;
    setBusy(true);
    setNotice('');
    try {
      await reminderRequest(uid, 'DELETE', undefined, localDevice);
      setSavedDevices(previous => previous.filter(id => id !== localDevice));
      if (savedDevices.length === 1) {
        setSavedTime(null);
        setSavedZone(null);
      }
      setNotice('Notificaciones desactivadas en este dispositivo.');
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = await registration?.pushManager.getSubscription();
        if (subscription && await subscriptionId(subscription) === localDevice && !await subscription.unsubscribe()) {
          setNotice('Notificaciones desactivadas aquí. Puedes retirar el permiso desde tu navegador.');
        }
      } catch {
        setNotice('Notificaciones desactivadas aquí. Puedes retirar el permiso desde tu navegador.');
      }
      setLocalDevice(null);
    } catch { setNotice('No pudimos desactivarlas en este dispositivo. Vuelve a intentarlo.'); }
    finally { setBusy(false); }
  };

  return <>
    <h2 id='recordatorio-titulo' className='text-lg font-semibold'>Recordatorio diario</h2>
    <p className='text-sm text-[var(--mood-text-muted)]'>Activa «¿Cómo va tu día?» en cada dispositivo donde quieras recibirlo. Todos comparten el mismo horario.</p>
    {!savedTime && <p className='text-sm text-[var(--mood-text-muted)]'>La hora sugerida es 7:00 p. m. Puedes cambiarla antes de activar el recordatorio o apagarlo después.</p>}
    <label className='block text-sm font-semibold'>
      Hora del recordatorio
      <input type='time' value={time} onChange={(event) => setTime(event.target.value)} className='input-field mt-1 block min-w-0 !w-full !max-w-48' />
    </label>
    <p className='text-xs text-[var(--mood-text-muted)]'>Zona horaria del recordatorio: {savedZone ?? timeZone}</p>
    {savedTime && <div className='space-y-1 text-sm' aria-label='Estado del recordatorio'>
      <p><strong>Suscripción guardada.</strong> Hora guardada: {savedTime} ({savedZone}).</p>
      <p>{savedDevices.length === 1 ? '1 dispositivo activo' : savedDevices.length + ' dispositivos activos'}.</p>
    </div>}
    {supported && loadState === 'ready' && <p className='text-sm'>{deviceMessage[deviceStatus]}</p>}
    {loadState === 'ready' && <p className='text-sm'><strong>Programador:</strong> {schedulerMessage[schedulerStatus]}</p>}
    <div className='flex flex-wrap gap-2'>
      {supported && loadState === 'ready' && <button type='button' className='btn-primary disabled:opacity-50' onClick={() => void save()} disabled={busy || !time || !publicKey}>
        {busy ? 'Procesando…' : thisDeviceIsSaved ? 'Guardar horario' : savedDevices.length ? 'Activar en este dispositivo' : 'Activar notificaciones'}
      </button>}
      {thisDeviceIsSaved && <button type='button' className='min-h-11 rounded-xl border px-4' onClick={() => void disable()} disabled={busy}>Desactivar notificaciones aquí</button>}
    </div>
    {supported && loadState === 'ready' && !publicKey && <p className='text-sm'>La activación push aún no está disponible. Puedes usar el calendario.</p>}
    {supported && loadState === 'loading' && <p role='status' className='text-sm'>Consultando tu recordatorio…</p>}
    {supported && loadState === 'error' && <div role='status' className='text-sm'>No pudimos consultar tu recordatorio. <button type='button' className='min-h-11 font-semibold underline' onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Reintentar</button></div>}
    {!supported && iPhoneOrPad && <details className='text-sm'><summary className='cursor-pointer font-semibold'>Cómo activar avisos en iPhone o iPad</summary><p className='mt-2'>Abre Mood Log desde su ícono en la pantalla de inicio y vuelve a Configuración. Si aún no tienes el ícono, en Safari toca Compartir → Agregar a pantalla de inicio.</p></details>}
    {!supported && !iPhoneOrPad && <p className='text-sm'>Este navegador no admite avisos de Mood Log. Puedes usar el calendario.</p>}
    {notice && <p className='text-sm' role='status'>{notice}</p>}
    <details className='border-t border-[var(--mood-border)] pt-3 text-sm'>
      <summary className='cursor-pointer font-semibold'>Usar un calendario</summary>
      <p className='mt-2 text-[var(--mood-text-muted)]'>Guarda el evento y activa una alerta en tu calendario. Descargar el archivo por sí solo no activa el recordatorio.</p>
      <div className='mt-2 flex flex-wrap gap-2'>
        {calendarUrl && <a href={calendarUrl} target='_blank' rel='noopener noreferrer' className='inline-flex min-h-11 items-center rounded-xl border px-4'>Abrir en Google Calendar</a>}
        <button type='button' className='min-h-11 rounded-xl border px-4' disabled={!time} onClick={() => downloadDailyReminder(time)}>Descargar archivo .ics</button>
      </div>
    </details>
  </>;
}
