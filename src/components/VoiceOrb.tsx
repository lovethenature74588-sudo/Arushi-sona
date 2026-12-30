import { Mic, MicOff, Loader2, Volume2, Zap } from 'lucide-react';
import type { SessionStatus } from '../types/assistant';

interface VoiceOrbProps {
  status: SessionStatus;
  isMuted: boolean;
  audioLevel: number;
  onPrimaryAction: () => void;
}

export function VoiceOrb({ status, isMuted, audioLevel, onPrimaryAction }: VoiceOrbProps) {
  const active =
    status === 'listening' ||
    status === 'speaking' ||
    status === 'executing' ||
    status === 'interrupted';

  const dynamicScale = active && !isMuted ? 1 + Math.min(0.18, audioLevel * 0.22) : 1;

  const ringColor =
    status === 'speaking'
      ? 'border-[#0F766E]/35'
      : status === 'executing'
        ? 'border-[#B45309]/35'
        : status === 'listening' && !isMuted
          ? 'border-[#0D9488]/30'
          : 'border-[#CBD5E1]/60';

  const coreBg =
    status === 'error'
      ? 'bg-[#B91C1C] hover:bg-[#991B1B]'
      : status === 'executing'
        ? 'bg-[#B45309] hover:bg-[#92400E]'
        : isMuted && active
          ? 'bg-[#475569] hover:bg-[#334155]'
          : active
            ? 'bg-[#0F766E] hover:bg-[#115E59]'
            : 'bg-[#0F172A] hover:bg-[#1E293B]';

  const icon = () => {
    if (status === 'connecting') {
      return <Loader2 className="h-9 w-9 text-white animate-spin" aria-hidden="true" />;
    }
    if (status === 'speaking') {
      return <Volume2 className="h-9 w-9 text-white" aria-hidden="true" />;
    }
    if (status === 'executing') {
      return <Zap className="h-9 w-9 text-white" aria-hidden="true" />;
    }
    if (isMuted && active) {
      return <MicOff className="h-9 w-9 text-white" aria-hidden="true" />;
    }
    return <Mic className="h-9 w-9 text-white" aria-hidden="true" />;
  };

  const buttonLabel =
    status === 'idle' || status === 'error'
      ? 'Start voice conversation with Arushi'
      : 'End voice conversation';

  return (
    <div className="relative flex h-44 w-44 items-center justify-center sm:h-48 sm:w-48">
      {/* Subtle ambient breathing ring */}
      <div
        className={`pointer-events-none absolute inset-2 rounded-full border ${ringColor} transition-opacity duration-300 ${
          active && !isMuted ? 'opacity-100' : 'orb-breathe opacity-70'
        }`}
      />

      {/* Ripple rings strictly tied to live audio activity */}
      {active && !isMuted && (
        <>
          <div
            className={`pointer-events-none absolute inset-6 rounded-full border ${ringColor} orb-ripple`}
          />
          <div
            className={`pointer-events-none absolute inset-6 rounded-full border ${ringColor} orb-ripple-delayed`}
          />
        </>
      )}

      {/* Soft acoustic level halo */}
      <div
        className={`pointer-events-none absolute h-28 w-28 rounded-full transition-transform duration-100 ease-out sm:h-32 sm:w-32 ${
          status === 'speaking'
            ? 'bg-[#0F766E]/12'
            : status === 'executing'
              ? 'bg-[#B45309]/12'
              : status === 'listening' && !isMuted
                ? 'bg-[#0D9488]/10'
                : 'bg-[#0F172A]/5'
        }`}
        style={{ transform: `scale(${dynamicScale})` }}
      />

      {/* Primary interactive button */}
      <button
        type="button"
        onClick={onPrimaryAction}
        aria-label={buttonLabel}
        className={`relative z-10 flex h-24 w-24 items-center justify-center rounded-full shadow-lg shadow-[#0F172A]/10 transition-all duration-200 active:scale-95 sm:h-28 sm:w-28 cursor-pointer ${coreBg}`}
      >
        {icon()}
      </button>
    </div>
  );
}
