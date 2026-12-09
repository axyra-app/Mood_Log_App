import { useState } from 'react';
import { MoreVertical, Settings2, Share, Smartphone } from 'lucide-react';
import { Link } from 'react-router-dom';
import AccessPage from '../components/AccessPage';

type Device = 'ios' | 'android';

const steps: Record<Device, Array<{ title: string; detail: string }>> = {
  ios: [
    { title: 'Abre Mood Log en Safari', detail: 'Si llegaste desde Instagram, abre su menú y elige «Abrir en el navegador», o copia el enlace y pégalo en Safari.' },
    { title: 'Toca Compartir', detail: 'Busca el cuadro con la flecha hacia arriba. En algunas versiones, primero toca el botón Más.' },
    { title: 'Elige «Agregar a pantalla de inicio»', detail: 'Si ves «Abrir como app web», actívalo. Luego toca «Agregar».' },
    { title: 'Abre el ícono de Mood Log', detail: 'Inicia sesión con el mismo correo y método. No necesitas crear otra cuenta.' },
  ],
  android: [
    { title: 'Abre Mood Log en Chrome', detail: 'Si llegaste desde Instagram, abre su menú y elige «Abrir en el navegador», o copia el enlace y pégalo en Chrome.' },
    { title: 'Toca el menú ⋮ de Chrome', detail: 'Busca los tres puntos del navegador, no un botón dentro de Mood Log.' },
    { title: 'Agrega Mood Log a la pantalla de inicio', detail: 'Elige «Agregar a pantalla de inicio» y después «Instalar» si aparece. Confirma para crear el ícono.' },
    { title: 'Abre el ícono de Mood Log', detail: 'Inicia sesión con el mismo correo y método. No necesitas crear otra cuenta.' },
  ],
};

export default function InstallGuide() {
  const [device, setDevice] = useState<Device>(() => /Android/i.test(navigator.userAgent) ? 'android' : 'ios');
  const icons = [Smartphone, device === 'ios' ? Share : MoreVertical, Settings2, Smartphone];

  return (
    <AccessPage chapter='En tu pantalla de inicio' title='Instala Mood Log'
      intro='No necesitas buscarla en una tienda. Si aún no has entrado, instala primero y luego entra desde el ícono.'>
      <div role='group' aria-label='Tu tipo de celular' className='flex flex-wrap gap-2'>
        <button type='button' aria-pressed={device === 'ios'} onClick={() => setDevice('ios')}
          className={device === 'ios' ? 'access-primary' : 'access-secondary'}>iPhone</button>
        <button type='button' aria-pressed={device === 'android'} onClick={() => setDevice('android')}
          className={device === 'android' ? 'access-primary' : 'access-secondary'}>Android</button>
      </div>
      <ol aria-label={device === 'ios' ? 'Pasos para iPhone' : 'Pasos para Android'} className='my-5 space-y-4'>
        {steps[device].map(({ title, detail }, i) => {
          const Icon = icons[i];
          return (
            <li key={title} className='flex gap-3 rounded-lg border border-[var(--editorial-control)] p-3'>
              <Icon className='mt-0.5 shrink-0 text-[var(--book-accent)]' size={21} aria-hidden='true' />
              <div>
                <p className='font-semibold'>{i + 1}. {title}</p>
                <p className='mt-1 text-sm text-[var(--mood-text-muted)]'>{detail}</p>
              </div>
            </li>
          );
        })}
      </ol>
      <p className='access-notice text-sm'>
        Si ya entraste desde el navegador, es posible que el ícono te pida iniciar sesión de nuevo.
        No perdiste tus registros: entra con la misma cuenta para recuperarlos.
      </p>
      <div className='access-footer'>
        <Link to='/login' className='access-link'>Prefiero seguir en el navegador</Link>
        <Link to='/' className='access-link'>Volver al inicio</Link>
      </div>
    </AccessPage>
  );
}
