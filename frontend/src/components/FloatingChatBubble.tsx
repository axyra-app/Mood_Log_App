import { useAiPermission } from '../hooks/useAiPermission';
import { Heart, Minimize2, Send, Sparkles, User, X } from 'lucide-react';
import React, { FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { hasCurrentAdultEligibility, useAuth } from '../contexts/AuthContext';
import { hasCurrentLegalAcceptance } from '../services/legalAcceptanceService';
import { useTheme } from '../contexts/ThemeContext';
import { AI_FEATURES_ENABLED } from '../services/aiApi';
import { empatheticCompanionAgent } from '../services/specializedAgents';
import { AI_CONSENT_VERSION } from '../utils/legalVersions';
import { GROQ_RETENTION_DISCLOSURE } from '../utils/aiProviderDisclosure';
import { MiaPersonalization } from './MiaPersonalization';
import { getMiaGreeting, getMiaLocalNameReply } from '../utils/miaContext';
import { auth } from '../services/firebase';
import { logSanitizedClientError } from '../utils/safeClientLog';

interface ChatMessage {
  id: string;
  message: string;
  sender: 'user' | 'ai';
  timestamp: Date;
}

const welcomeMessage: ChatMessage = {
  id: 'welcome',
  message: getMiaGreeting(null),
  sender: 'ai',
  timestamp: new Date(),
};

const suggestedMessages = [
  'Quiero hablar de cómo me siento',
  'Hoy ha sido un día difícil',
  'Necesito calmar mi mente',
];

const ScopedChat: React.FC = () => {
  const { user } = useAuth();
  const adultEligible = hasCurrentAdultEligibility(user);
  const { isDarkMode } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [message, setMessage] = useState('');
  const [aiDataConsent, setAiDataConsent] = useAiPermission('chat');
  const [useMemory, setUseMemory] = useAiPermission('miaMemory');
  const [useMood, setUseMood] = useAiPermission('miaMood');
  const [showPersonalization, setShowPersonalization] = useState(false);
  const [legalAcceptanceCurrent, setLegalAcceptanceCurrent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [mobileViewport, setMobileViewport] = useState<{ top: number; height: number; compact: boolean } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([welcomeMessage]);
  const messagesPaneRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const pane = messagesPaneRef.current;
    if (pane) pane.scrollTop = pane.scrollHeight;
  }, [messages, isLoading, showPersonalization]);

  useEffect(() => {
    const pane = messagesPaneRef.current;
    if (mobileViewport?.compact && pane && document.activeElement === inputRef.current) {
      pane.scrollTop = pane.scrollHeight;
    }
  }, [mobileViewport?.compact, mobileViewport?.height]);

  useEffect(() => {
    if (isOpen && !isMinimized && window.matchMedia('(pointer: fine)').matches) inputRef.current?.focus();
  }, [isOpen, isMinimized]);

  useEffect(() => {
    if (!isOpen || isMinimized) return;
    const media = window.matchMedia('(max-width: 639px)');
    const viewport = window.visualViewport;
    const syncViewport = () => {
      if (!media.matches || !viewport) {
        setMobileViewport(null);
        return;
      }
      const height = viewport.height;
      setMobileViewport({ top: Math.max(0, viewport.offsetTop), height,
        compact: height < 500 || window.innerHeight - height > 120 });
    };
    syncViewport();
    viewport?.addEventListener('resize', syncViewport);
    viewport?.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);
    media.addEventListener('change', syncViewport);
    return () => {
      viewport?.removeEventListener('resize', syncViewport);
      viewport?.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
      media.removeEventListener('change', syncViewport);
    };
  }, [isOpen, isMinimized]);

  useEffect(() => {
    let cancelled = false;
    setLegalAcceptanceCurrent(false);
    if (!user || !adultEligible) return () => { cancelled = true; };

    void hasCurrentLegalAcceptance()
      .then((accepted) => {
        if (!cancelled) setLegalAcceptanceCurrent(accepted);
      })
      .catch(() => {
        if (!cancelled) setLegalAcceptanceCurrent(false);
      });

    return () => { cancelled = true; };
  }, [user?.uid, adultEligible]);

  useEffect(() => {
    setMessage('');
    setMessages([welcomeMessage]);
    setShowPersonalization(false);
    setIsLoading(false);
    setIsOpen(false);
    setIsMinimized(false);
  }, [user?.uid]);

  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        setIsMinimized(false);
      }
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [isOpen]);

  const handleSendMessage = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const userMessage = message.trim();
    const uid = user?.uid;
    if (!uid || !userMessage || isLoading) return;
    if (!aiDataConsent) {
      toast.error('Confirma el envío de los mensajes a Groq antes de iniciar esta conversación.');
      return;
    }

    const userMsg: ChatMessage = {
      id: `user_${Date.now()}`,
      message: userMessage,
      sender: 'user',
      timestamp: new Date(),
    };

    const localNameReply = getMiaLocalNameReply(userMessage, user?.displayName, user?.email ?? undefined);
    setMessage('');
    if (localNameReply !== null) {
      setMessages((previous) => [...previous, userMsg, {
        id: `mia_${Date.now()}`,
        message: localNameReply,
        sender: 'ai',
        timestamp: new Date(),
      }]);
      return;
    }
    setMessages((previous) => [...previous, userMsg]);
    setIsLoading(true);

    try {
      const response = await empatheticCompanionAgent.chat(userMessage, AI_CONSENT_VERSION, { useMemory, useMood });
      if (auth.currentUser?.uid !== uid) return;
      setMessages((previous) => [
        ...previous,
        {
          id: `mia_${Date.now()}`,
          message: response,
          sender: 'ai',
          timestamp: new Date(),
        },
      ]);
    } catch (error) {
      if (auth.currentUser?.uid !== uid) return;
      setMessages((previous) => previous.filter((entry) => entry.id !== userMsg.id));
      logSanitizedClientError('MIA chat request failed', error);
      setMessage(userMessage);
      toast.error(error instanceof Error ? error.message : 'MIA no pudo responder. Inténtalo de nuevo.');
    } finally {
      if (auth.currentUser?.uid === uid) setIsLoading(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSendMessage();
    }
  };

  if (!AI_FEATURES_ENABLED || !adultEligible || !legalAcceptanceCurrent) return null;

  const isMobileSheetOpen = isOpen && !isMinimized;
  const compact = isMobileSheetOpen && mobileViewport?.compact === true;

  return (
    <div
      style={isMobileSheetOpen && mobileViewport ? {
        top: mobileViewport.top, bottom: 'auto', height: mobileViewport.height,
      } : undefined}
      className={
        isMobileSheetOpen
          ? 'fixed inset-0 z-50 flex items-end bg-gray-950/35 sm:inset-auto sm:bottom-[max(1rem,env(safe-area-inset-bottom))] sm:right-6 sm:block sm:bg-transparent'
          : `mia-dock ${isMinimized ? 'mia-dock-minimized' : 'mia-dock-launcher'}`
      }
    >
      {!isOpen ? (
        <button
          type='button'
          onClick={() => setIsOpen(true)}
          aria-label='Abrir chat con MIA para hablar sobre tu estado de ánimo'
          className='mia-launcher'
        >
          <span className='flex items-center justify-center'>
            <Heart className='h-5 w-5' aria-hidden='true' />
          </span>
          <span className='text-[11px] font-semibold leading-none'>MIA</span>
        </button>
      ) : (
        <>
          {isMobileSheetOpen && (
            <button
              type='button'
              aria-label='Cerrar chat'
              onClick={() => setIsOpen(false)}
              className='absolute inset-0 sm:hidden'
            />
          )}
          <section
            aria-label='Chat con MIA'
            className={`relative z-10 flex w-[calc(100vw-2rem)] max-w-[390px] flex-col overflow-hidden border shadow-2xl shadow-gray-950/20 ${
              isMinimized
                ? 'h-auto rounded-3xl'
                : `${compact ? 'h-full rounded-none' : 'h-[min(78dvh,680px)] max-h-full rounded-t-3xl rounded-b-none'} w-full max-w-none sm:h-[min(640px,calc(100dvh-6rem))] sm:w-[calc(100vw-2rem)] sm:max-w-[390px] sm:rounded-3xl`
            } ${
              isDarkMode ? 'border-gray-700 bg-gray-900 text-gray-100' : 'border-gray-200 bg-white text-gray-900'
            }`}
          >
          <header className={`mia-header flex shrink-0 items-center justify-between px-3 ${compact ? 'py-0' : 'py-2'}`}>
            <div className='flex min-w-0 items-center gap-3'>
              <div className={`h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--mood-surface-muted)] ring-1 ring-white/25 ${compact ? 'hidden' : 'flex'}`}>
                <Heart className='h-5 w-5' aria-hidden='true' />
              </div>
              <div className='min-w-0'>
                <div className='flex items-center gap-2'>
                  <h2 className='text-base font-bold tracking-wide'>MIA</h2>
                  <span className='rounded-full bg-[var(--mood-surface-muted)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[var(--mood-text)]'>
                    IA
                  </span>
                </div>
                {!compact && <p className='mt-0.5 truncate text-xs text-[var(--mood-text-muted)]'>Un espacio para tu bienestar emocional</p>}
              </div>
            </div>
            <div className='ml-2 flex shrink-0 items-center gap-1'>
              <button
                type='button'
                onClick={() => setIsMinimized((minimized) => !minimized)}
                aria-label={isMinimized ? 'Expandir chat' : 'Minimizar chat'}
                className='editorial-icon'
              >
                <Minimize2 className='h-4 w-4' aria-hidden='true' />
              </button>
              <button
                type='button'
                onClick={() => {
                  setIsOpen(false);
                  setIsMinimized(false);
                }}
                aria-label='Cerrar chat'
                className='editorial-icon'
              >
                <X className='h-4 w-4' aria-hidden='true' />
              </button>
            </div>
          </header>

          {!isMinimized && (
            <>
              <div
                className={`flex shrink-0 items-start gap-2 border-b px-4 ${compact ? 'py-1' : 'py-2'} text-[11px] leading-relaxed ${
                  isDarkMode
                    ? 'border-gray-800 bg-gray-950/60 text-gray-400'
                    : 'border-[var(--editorial-control)] bg-[var(--editorial-panel)] text-gray-600'
                }`}
              >
                <Sparkles className='mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--book-accent)]' aria-hidden='true' />
                <div>
                  <p>{compact ? 'Para autorreflexión, no atención clínica. No guardamos el historial.'
                    : 'MIA es una IA para autorreflexión, no atención clínica. Mood Log no guarda el historial de esta conversación.'}</p>
                  <button type='button' onClick={() => setShowPersonalization(!showPersonalization)}
                    aria-expanded={showPersonalization} className='min-h-8 underline underline-offset-2'>
                    {showPersonalization ? 'Cerrar personalización' : 'Personalizar MIA'}
                  </button>
                  {aiDataConsent && (useMemory || useMood) && <p>Contexto activo: {[useMemory && 'recuerdo', useMood && 'ánimo'].filter(Boolean).join(' y ')}.</p>}
                </div>
              </div>

              {showPersonalization && user
                ? <MiaPersonalization key={user.uid} uid={user.uid} chatEnabled={aiDataConsent} disabled={isLoading} />
                : <>
              <div
                ref={messagesPaneRef}
                aria-live='polite'
                className={`min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 ${compact ? 'py-2' : 'py-5'} ${isDarkMode ? 'bg-gray-900' : 'bg-gray-50/70'}`}
              >
                {messages.map((chatMessage) => (
                  <div
                    key={chatMessage.id}
                    className={`flex items-end gap-2 ${chatMessage.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    {chatMessage.sender === 'ai' && (
                      <div className='flex h-7 w-7 shrink-0 items-center justify-center rounded-xl editorial-solid text-white shadow-sm'>
                        <Heart className='h-3.5 w-3.5' aria-hidden='true' />
                      </div>
                    )}
                    <div
                      className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 ${
                        chatMessage.sender === 'user'
                          ? 'rounded-br-md bg-[var(--mood-action)] text-white'
                          : isDarkMode
                            ? 'rounded-bl-md border border-gray-700 bg-gray-800 text-gray-100'
                            : 'rounded-bl-md border border-gray-200 bg-white text-gray-800 shadow-sm'
                      }`}
                    >
                      <p className='whitespace-pre-wrap break-words text-sm leading-relaxed'>{chatMessage.id === 'welcome' ? getMiaGreeting(user?.displayName, user?.email ?? undefined) : chatMessage.message}</p>
                      <time
                        className={`mt-1.5 block text-right text-[10px] ${
                          chatMessage.sender === 'user' ? 'text-[var(--mood-action-text)]' : 'text-[var(--mood-text-muted)]'
                        }`}
                      >
                        {chatMessage.timestamp.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}
                      </time>
                    </div>
                    {chatMessage.sender === 'user' && (
                      <div className='flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-gray-300 text-gray-700 dark:bg-gray-700 dark:text-gray-200'>
                        <User className='h-3.5 w-3.5' aria-hidden='true' />
                      </div>
                    )}
                  </div>
                ))}

                {messages.length === 1 && !isLoading && (
                  <div className='flex flex-wrap gap-2 pl-9'>
                    {suggestedMessages.map((suggestion) => (
                      <button
                        key={suggestion}
                        type='button'
                        onClick={() => setMessage(suggestion)}
                        className={`rounded-full border px-3 py-2 text-left text-xs transition hover:border-[var(--editorial-control)] hover:text-[var(--book-accent)] ${
                          isDarkMode
                            ? 'border-gray-700 bg-gray-800 text-gray-300 hover:bg-gray-700 hover:text-[var(--book-accent)]'
                            : 'border-gray-200 bg-white text-gray-600 hover:bg-[var(--editorial-panel)]'
                        }`}
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                )}

                {isLoading && (
                  <div className='flex items-end gap-2' aria-label='MIA está escribiendo'>
                    <div className='flex h-7 w-7 shrink-0 items-center justify-center rounded-xl editorial-solid text-white'>
                      <Heart className='h-3.5 w-3.5' aria-hidden='true' />
                    </div>
                    <div className={`flex gap-1 rounded-2xl rounded-bl-md px-4 py-3 ${isDarkMode ? 'bg-gray-800' : 'bg-white shadow-sm'}`}>
                      <span className='h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--editorial-panel)]' />
                      <span className='h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--editorial-panel)] [animation-delay:120ms]' />
                      <span className='h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--editorial-panel)] [animation-delay:240ms]' />
                    </div>
                  </div>
                )}
              </div>

              <form
                onSubmit={(event) => void handleSendMessage(event)}
                className={`shrink-0 border-t px-3 ${compact ? 'py-2' : 'pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3'} ${isDarkMode ? 'border-gray-800 bg-gray-900' : 'border-gray-200 bg-white'}`}
              >
                {aiDataConsent ? (
                  <div className={`flex flex-wrap items-center justify-between gap-x-2 text-xs text-gray-600 dark:text-gray-300 ${compact ? 'mb-1' : 'mb-3'}`}>
                    <span role='status'>{compact ? 'Envío a Groq autorizado' : 'Envío a Groq autorizado en este dispositivo'}</span>
                    <button type='button' className='min-h-8 underline underline-offset-2' onClick={() => { setAiDataConsent(false); setUseMemory(false); setUseMood(false); }}>
                      Retirar permiso
                    </button>
                  </div>
                ) : (
                  <label className={`mb-2 flex max-h-[min(17dvh,6rem)] cursor-pointer items-start gap-2 overflow-y-auto overscroll-contain text-xs leading-relaxed sm:max-h-none ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
                  <input
                    type='checkbox'
                    checked={aiDataConsent}
                    onChange={(event) => setAiDataConsent(event.target.checked)}
                    className='mt-0.5 h-4 w-4 shrink-0 accent-violet-600'
                  />
                  <span>Autorizo enviar los mensajes que decida enviar en MIA a Groq para generar respuestas. Mis mensajes pueden revelar datos sensibles sobre mi salud o estado de ánimo. {GROQ_RETENTION_DISCLOSURE} Este dispositivo recuerda mi permiso y puedo retirarlo en Configuración.</span>
                </label>
                )}
                <div className={`flex items-end gap-2 rounded-2xl border p-1.5 focus-within:border-[var(--editorial-control)] focus-within:ring-2 focus-within:ring-[var(--editorial-control)] ${
                  isDarkMode ? 'border-gray-700 bg-gray-800 focus-within:ring-[var(--editorial-control)]' : 'border-gray-200 bg-gray-50'
                }`}>
                  <textarea
                    ref={inputRef}
                    rows={1}
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder='Cuéntale a MIA cómo te sientes...'
                    aria-label='Mensaje para MIA'
                    maxLength={4000}
                    className='max-h-24 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-2.5 py-2 text-base text-[var(--mood-text)] outline-none placeholder:text-[var(--mood-text-muted)] sm:text-sm'
                  />
                  <button
                    type='submit'
                    disabled={!message.trim() || isLoading || !aiDataConsent}
                    aria-label='Enviar mensaje a MIA'
                    className='flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--mood-action)] text-white transition hover:bg-[var(--mood-action)] disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500 dark:disabled:bg-gray-700 dark:disabled:text-gray-500'
                  >
                    <Send className='h-4 w-4' aria-hidden='true' />
                  </button>
                </div>
                {!compact && <p className='mt-2 text-center text-[10px] text-[var(--mood-text-muted)]'>
                  MIA acompaña tu reflexión; no reemplaza ayuda profesional ni servicios de emergencia.
                </p>}
              </form>
              </>}
            </>
          )}
          </section>
        </>
      )}
    </div>
  );
};

export default function FloatingChatBubble() {
  const { user } = useAuth();
  return user ? <ScopedChat key={user.uid} /> : null;
}
