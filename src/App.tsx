import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Mic,
  MicOff,
  Send,
  Square,
  Trash2,
  VolumeX,
} from 'lucide-react';
import { VoiceOrb } from './components/VoiceOrb';
import { ActionFeed } from './components/ActionFeed';
import { CallConfirmationCard } from './components/CallConfirmationCard';
import { ActionsReferenceView } from './components/ActionsReferenceView';
import { BridgeSetupView } from './components/BridgeSetupView';
import { useArushiLive } from './hooks/useArushiLive';
import { detectPlatformMode } from './services/androidBridge';
import { SPOKEN_COMMAND_CUES } from './data/assistantCatalog';
import type { AssistantSettings, SessionStatus } from './types/assistant';

type ActiveTab = 'voice' | 'actions' | 'bridge';

const SETTINGS_STORAGE_KEY = 'arushi_assistant_settings_v1';

const DEFAULT_SETTINGS: AssistantSettings = {
  confirmCallsBeforeDialing: true,
  defaultCountryCode: '+91',
};

function loadSettings(): AssistantSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AssistantSettings>;
    return {
      confirmCallsBeforeDialing:
        typeof parsed.confirmCallsBeforeDialing === 'boolean'
          ? parsed.confirmCallsBeforeDialing
          : DEFAULT_SETTINGS.confirmCallsBeforeDialing,
      defaultCountryCode:
        typeof parsed.defaultCountryCode === 'string' && /^\+\d{1,4}$/.test(parsed.defaultCountryCode)
          ? parsed.defaultCountryCode
          : DEFAULT_SETTINGS.defaultCountryCode,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function getStatusHeadline(
  status: SessionStatus,
  isMuted: boolean,
  micAvailable: boolean
): { title: string; subtitle: string } {
  switch (status) {
    case 'connecting':
      return {
        title: 'Connecting to Arushi',
        subtitle: 'Opening live voice session and checking microphone access.',
      };
    case 'listening':
      if (!micAvailable) {
        return {
          title: 'Ready for typed commands',
          subtitle: 'Microphone is unavailable. Type below and Arushi will still reply with voice.',
        };
      }
      return isMuted
        ? {
            title: 'Microphone muted',
            subtitle: 'Unmute anytime to continue speaking in any language.',
          }
        : {
            title: 'Listening',
            subtitle: 'Speak naturally in Hindi, English, Hinglish, or any Indic language.',
          };
    case 'speaking':
      return {
        title: 'Arushi is speaking',
        subtitle: 'Start talking or tap Stop speaking to interrupt right away.',
      };
    case 'executing':
      return {
        title: 'Running device action',
        subtitle: 'Checking platform support and sending the real result back to Arushi.',
      };
    case 'interrupted':
      return {
        title: 'Interrupted',
        subtitle: 'Stopped playback immediately. Listening for your next request.',
      };
    case 'error':
      return {
        title: 'Voice session paused',
        subtitle: 'Resolve the issue below and tap the microphone to reconnect.',
      };
    case 'idle':
    default:
      return {
        title: 'Ready when you are',
        subtitle: 'Tap the microphone to start a live voice-to-voice conversation.',
      };
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('voice');
  const [settings, setSettings] = useState<AssistantSettings>(loadSettings);
  const [textInput, setTextInput] = useState('');
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const {
    status,
    isActive,
    isMuted,
    micAvailable,
    audioLevel,
    errorMessage,
    micNotice,
    transcripts,
    actions,
    pendingCall,
    startSession,
    stopSession,
    retryMicrophone,
    toggleMute,
    interruptAssistant,
    sendTextCommand,
    confirmPendingCall,
    cancelPendingCall,
    clearTranscripts,
    clearActions,
  } = useArushiLive(settings);

  const platformMode = detectPlatformMode();
  const statusCopy = getStatusHeadline(status, isMuted, micAvailable);

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [transcripts]);

  const handlePrimaryToggle = () => {
    if (isActive) {
      stopSession();
    } else {
      startSession();
    }
  };

  const handleTextSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!isActive || !textInput.trim()) return;
    if (sendTextCommand(textInput)) {
      setTextInput('');
    }
  };

  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'voice', label: 'Voice' },
    { id: 'actions', label: 'Actions' },
    { id: 'bridge', label: 'Android Bridge' },
  ];

  const runtimeText =
    platformMode === 'android_webview'
      ? 'Android WebView bridge active'
      : platformMode === 'capacitor_native'
        ? 'Capacitor native bridge active'
        : 'Web browser mode · Deep-link fallbacks';

  return (
    <div className="min-h-screen bg-[#F4F6F8] text-[#0F172A] flex flex-col">
      {/* Three-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('voice');
            }}
            className="font-display text-xl font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0"
          >
            Arushi
          </a>

          <nav aria-label="Primary navigation" className="flex items-center gap-6">
            {navItems.map((item) => {
              const selected = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selected ? 'text-[#0F766E]' : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {item.label}
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-[#0F766E]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={handlePrimaryToggle}
            className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isActive
                ? 'bg-[#0F172A] text-white hover:bg-[#1E293B]'
                : 'bg-[#0F766E] text-white hover:bg-[#115E59]'
            }`}
          >
            {isActive ? 'End Session' : 'Start Voice'}
          </button>
        </div>
      </header>

      <main id="top" className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        {activeTab === 'voice' && (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
            {/* Primary Voice Stage */}
            <section className="lg:col-span-7 flex flex-col gap-6">
              <div className="rounded-3xl border border-[#E2E8F0] bg-white p-6 sm:p-8">
                <div className="flex flex-col items-center text-center">
                  <p className="text-xs font-medium text-[#64748B]">
                    {runtimeText}
                  </p>

                  <div className="mt-4">
                    <VoiceOrb
                      status={status}
                      isMuted={isMuted}
                      audioLevel={audioLevel}
                      onPrimaryAction={handlePrimaryToggle}
                    />
                  </div>

                  <h1 className="mt-4 font-display text-2xl font-semibold tracking-tight text-[#0F172A] sm:text-3xl text-balance">
                    {statusCopy.title}
                  </h1>
                  <p className="mt-2 max-w-md text-sm leading-relaxed text-[#475569]">
                    {statusCopy.subtitle}
                  </p>

                  {/* Microphone fallback notice */}
                  {micNotice && !errorMessage && (
                    <div
                      role="status"
                      className="mt-5 flex w-full max-w-md flex-col gap-3 rounded-2xl border border-[#B45309]/25 bg-[#FFFBEB] px-4 py-3 text-left text-xs text-[#92400E]"
                    >
                      <div className="flex items-start gap-2.5">
                        <MicOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="leading-relaxed">{micNotice}</span>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <a
                          href={typeof window !== 'undefined' ? window.location.href : '/'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#B45309]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#92400E] transition-colors hover:bg-[#FEF3C7] whitespace-nowrap"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          Open in new tab
                        </a>
                        <button
                          type="button"
                          onClick={retryMicrophone}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#B45309] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#92400E] whitespace-nowrap cursor-pointer"
                        >
                          <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                          Retry mic
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Error notice */}
                  {errorMessage && (
                    <div
                      role="alert"
                      className="mt-5 flex w-full max-w-md items-start gap-2.5 rounded-2xl border border-[#B91C1C]/25 bg-[#FEF2F2] px-4 py-3 text-left text-xs text-[#991B1B]"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="leading-relaxed">{errorMessage}</span>
                    </div>
                  )}

                  {/* Active session controls */}
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={micAvailable ? toggleMute : retryMicrophone}
                      disabled={!isActive}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {!micAvailable ? (
                        <>
                          <Mic className="h-4 w-4" aria-hidden="true" />
                          Retry mic
                        </>
                      ) : isMuted ? (
                        <>
                          <MicOff className="h-4 w-4" aria-hidden="true" />
                          Unmute
                        </>
                      ) : (
                        <>
                          <Mic className="h-4 w-4" aria-hidden="true" />
                          Mute
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={interruptAssistant}
                      disabled={status !== 'speaking'}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <VolumeX className="h-4 w-4" aria-hidden="true" />
                      Stop speaking
                    </button>

                    {isActive && (
                      <button
                        type="button"
                        onClick={stopSession}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#B91C1C] transition-colors hover:bg-[#FEF2F2] hover:border-[#B91C1C]/40 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        End
                      </button>
                    )}
                  </div>
                </div>

                {/* Live conversation transcript */}
                <div className="mt-8 border-t border-[#F1F5F9] pt-6">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="text-sm font-semibold text-[#0F172A]">Live conversation</h2>
                    {transcripts.length > 0 && (
                      <button
                        type="button"
                        onClick={clearTranscripts}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Clear
                      </button>
                    )}
                  </div>

                  <div className="mt-4 max-h-[280px] min-h-[120px] space-y-4 overflow-y-auto pr-1">
                    {transcripts.length === 0 ? (
                      <p className="py-6 text-center text-xs leading-relaxed text-[#64748B]">
                        Auto-detected voice transcripts from you and Arushi appear here as you talk.
                      </p>
                    ) : (
                      transcripts.map((entry) => (
                        <div
                          key={entry.id}
                          className={`flex flex-col ${
                            entry.role === 'user' ? 'items-end' : 'items-start'
                          }`}
                        >
                          <span className="mb-1 text-[11px] font-medium text-[#64748B]">
                            {entry.role === 'user' ? 'You' : 'Arushi'}
                          </span>
                          <p
                            className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                              entry.role === 'user'
                                ? 'bg-[#0F172A] text-white'
                                : 'bg-[#F4F6F8] text-[#0F172A]'
                            }`}
                          >
                            {entry.text}
                          </p>
                        </div>
                      ))
                    )}
                    <div ref={transcriptEndRef} />
                  </div>

                  {/* Optional typed input during active live session */}
                  <form onSubmit={handleTextSubmit} className="mt-5 flex items-center gap-2 border-t border-[#F1F5F9] pt-4">
                    <label htmlFor="live-text-input" className="sr-only">
                      Send a typed message to Arushi
                    </label>
                    <input
                      id="live-text-input"
                      type="text"
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value)}
                      disabled={!isActive}
                      placeholder={
                        isActive
                          ? 'Type a command (e.g., WhatsApp kholo, Call 9876543210)'
                          : 'Start a voice session to talk or type commands'
                      }
                      className="min-h-[44px] flex-1 rounded-xl border border-[#CBD5E1] bg-white px-4 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
                    />
                    <button
                      type="submit"
                      disabled={!isActive || !textInput.trim()}
                      aria-label="Send message to Arushi"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0F766E] text-white transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:bg-[#CBD5E1] cursor-pointer"
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </form>
                </div>
              </div>
            </section>

            {/* Right Rail: Pending Confirmation + Real Action Feed + Natural Examples */}
            <aside className="lg:col-span-5 space-y-6">
              {pendingCall && (
                <CallConfirmationCard
                  pendingCall={pendingCall}
                  onConfirm={confirmPendingCall}
                  onCancel={cancelPendingCall}
                />
              )}

              <ActionFeed actions={actions} onClear={clearActions} />

              <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
                <h2 className="text-sm font-semibold text-[#0F172A]">Try saying</h2>
                <p className="mt-1 text-xs text-[#64748B]">
                  Natural phrases in English, Hindi, Hinglish, or other supported languages.
                </p>
                <dl className="mt-4 divide-y divide-[#F1F5F9] border-t border-[#F1F5F9]">
                  {SPOKEN_COMMAND_CUES.map((cue) => (
                    <div key={cue.phrase} className="flex items-baseline justify-between gap-4 py-2.5">
                      <dt className="text-xs font-medium text-[#0F172A]">&ldquo;{cue.phrase}&rdquo;</dt>
                      <dd className="text-right text-xs text-[#64748B]">{cue.note}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            </aside>
          </div>
        )}

        {activeTab === 'actions' && (
          <ActionsReferenceView
            settings={settings}
            onUpdateSettings={setSettings}
          />
        )}

        {activeTab === 'bridge' && <BridgeSetupView />}
      </main>
    </div>
  );
}
