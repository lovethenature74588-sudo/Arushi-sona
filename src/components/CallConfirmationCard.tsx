import { Phone, X, Users } from 'lucide-react';
import type { ContactCandidate, PendingCallConfirmation } from '../types/assistant';
import { formatPhoneForDisplay } from '../services/toolExecutor';

interface CallConfirmationCardProps {
  pendingCall: PendingCallConfirmation;
  onConfirm: (candidate?: ContactCandidate) => void;
  onCancel: () => void;
}

export function CallConfirmationCard({
  pendingCall,
  onConfirm,
  onCancel,
}: CallConfirmationCardProps) {
  const isDisambiguation =
    pendingCall.reason === 'multiple_matches' &&
    pendingCall.candidates &&
    pendingCall.candidates.length > 0;

  return (
    <section
      aria-live="assertive"
      className="rounded-2xl border border-[#B45309]/30 bg-[#FFFBEB] p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#B45309]/10 text-[#B45309]">
            {isDisambiguation ? (
              <Users className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Phone className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A]">
              {isDisambiguation
                ? `Multiple contacts matched "${pendingCall.contactName}"`
                : `Confirm call to ${pendingCall.contactName || pendingCall.formattedNumber}`}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#475569]">
              {isDisambiguation
                ? 'Choose the exact contact you want to call. Arushi never guesses a number.'
                : 'Tap Call Now to dial or open your phone app with this number pre-filled.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel call request"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-black/5 hover:text-[#0F172A] cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {isDisambiguation ? (
        <div className="mt-4 divide-y divide-[#B45309]/15 border-t border-[#B45309]/15">
          {pendingCall.candidates!.map((candidate, index) => (
            <button
              key={`${candidate.phoneNumber}_${index}`}
              type="button"
              onClick={() => onConfirm(candidate)}
              className="flex min-h-[48px] w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:bg-[#B45309]/5 px-2 rounded-lg cursor-pointer"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[#0F172A]">{candidate.name}</p>
                <p className="font-mono text-xs text-[#475569] tabular-nums">
                  {formatPhoneForDisplay(candidate.phoneNumber)}
                  {candidate.label ? ` · ${candidate.label}` : ''}
                </p>
              </div>
              <span className="shrink-0 text-xs font-semibold text-[#B45309] whitespace-nowrap">
                Call
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#B45309]/15 pt-4">
          <span className="font-mono text-sm font-medium text-[#0F172A] tabular-nums">
            {pendingCall.formattedNumber}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] transition-colors hover:bg-[#F8FAFC] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onConfirm()}
              className="min-h-[44px] rounded-xl bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#115E59] whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2"
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              Call Now
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
