import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Phone,
  Smartphone,
  Trash2,
  Globe,
  XCircle,
  HelpCircle,
} from 'lucide-react';
import type { ActionLogEntry, ActionOutcome } from '../types/assistant';

interface ActionFeedProps {
  actions: ActionLogEntry[];
  onClear: () => void;
}

function getOutcomeMeta(outcome: ActionOutcome): {
  label: string;
  colorClass: string;
  icon: typeof CheckCircle2;
} {
  switch (outcome) {
    case 'executed_native':
      return { label: 'Executed on device', colorClass: 'text-[#0F766E]', icon: CheckCircle2 };
    case 'opened_browser_link':
      return { label: 'Browser link', colorClass: 'text-[#B45309]', icon: ExternalLink };
    case 'dialer_ready':
      return { label: 'Dialer ready', colorClass: 'text-[#B45309]', icon: Phone };
    case 'awaiting_confirmation':
      return { label: 'Awaiting confirmation', colorClass: 'text-[#B45309]', icon: HelpCircle };
    case 'needs_clarification':
      return { label: 'Choose contact', colorClass: 'text-[#B45309]', icon: HelpCircle };
    case 'unsupported_in_browser':
      return { label: 'Android APK required', colorClass: 'text-[#B91C1C]', icon: Smartphone };
    case 'permission_denied':
      return { label: 'Permission denied', colorClass: 'text-[#B91C1C]', icon: AlertCircle };
    case 'not_found':
      return { label: 'Not found', colorClass: 'text-[#B91C1C]', icon: AlertCircle };
    case 'invalid_request':
      return { label: 'Blocked', colorClass: 'text-[#B91C1C]', icon: XCircle };
    case 'cancelled':
      return { label: 'Cancelled', colorClass: 'text-[#64748B]', icon: XCircle };
    case 'failed':
    default:
      return { label: 'Failed', colorClass: 'text-[#B91C1C]', icon: AlertCircle };
  }
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function ActionFeed({ actions, onClear }: ActionFeedProps) {
  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-white">
      <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-[#0F172A]">Device actions</h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Real tool calls and honest execution outcomes
          </p>
        </div>
        {actions.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </button>
        )}
      </div>

      {actions.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-[#F4F6F8] text-[#64748B]">
            <Globe className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-medium text-[#334155]">No actions triggered yet</p>
          <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
            Ask Arushi to open WhatsApp, YouTube, or dial a phone number to see the real command execute here.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-[#F1F5F9] max-h-[420px] overflow-y-auto">
          {actions.map((entry) => {
            const meta = getOutcomeMeta(entry.outcome);
            const Icon = meta.icon;
            const isHttp = entry.fallbackUrl && /^https?:\/\//i.test(entry.fallbackUrl);
            const platformLabel =
              entry.platform === 'android_webview'
                ? 'Android bridge'
                : entry.platform === 'capacitor_native'
                  ? 'Capacitor native'
                  : 'Browser';

            return (
              <li key={entry.id} className="px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-[#64748B]">
                      <span className={`inline-flex items-center gap-1 font-medium ${meta.colorClass}`}>
                        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {meta.label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{platformLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatTime(entry.timestamp)}</span>
                    </div>

                    <p className="mt-1.5 text-sm font-semibold text-[#0F172A]">{entry.summary}</p>
                    {entry.detail && (
                      <p className="mt-1 text-xs leading-relaxed text-[#475569]">{entry.detail}</p>
                    )}

                    <p className="mt-2 font-mono text-[11px] text-[#64748B]">
                      {entry.toolName}
                      {Object.keys(entry.args).length > 0
                        ? `(${JSON.stringify(entry.args)})`
                        : '()'}
                    </p>

                    {entry.fallbackUrl && entry.outcome !== 'cancelled' && (
                      <a
                        href={entry.fallbackUrl}
                        target={isHttp ? '_blank' : undefined}
                        rel={isHttp ? 'noopener noreferrer' : undefined}
                        className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:border-[#0F766E] hover:bg-[#0F766E]/5 hover:text-[#0F766E] whitespace-nowrap"
                      >
                        {entry.externalProtocol ? (
                          <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {entry.fallbackLabel || 'Open link'}
                      </a>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
