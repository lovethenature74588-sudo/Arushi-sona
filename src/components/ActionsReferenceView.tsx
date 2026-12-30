import { ShieldCheck } from 'lucide-react';
import { SUPPORTED_LANGUAGES, TOOL_CATALOG } from '../data/assistantCatalog';
import type { AssistantSettings } from '../types/assistant';

interface ActionsReferenceViewProps {
  settings: AssistantSettings;
  onUpdateSettings: (next: AssistantSettings) => void;
}

export function ActionsReferenceView({
  settings,
  onUpdateSettings,
}: ActionsReferenceViewProps) {
  return (
    <div className="space-y-8">
      {/* Safety settings */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F766E]/10 text-[#0F766E]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="flex-1">
            <h2 className="font-display text-lg font-semibold text-[#0F172A]">
              Call safety and formatting
            </h2>
            <p className="mt-1 text-sm text-[#475569]">
              Control how Arushi handles phone calls and 10-digit local numbers before dialing.
            </p>
          </div>
        </div>

        <div className="mt-6 divide-y divide-[#F1F5F9] border-t border-[#F1F5F9]">
          <div className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div className="max-w-lg">
              <p className="text-sm font-medium text-[#0F172A]">Confirm calls before dialing</p>
              <p className="mt-0.5 text-xs text-[#64748B]">
                When enabled, Arushi asks for confirmation on screen before opening the phone dialer or triggering a native call.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.confirmCallsBeforeDialing}
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  confirmCallsBeforeDialing: !settings.confirmCallsBeforeDialing,
                })
              }
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                settings.confirmCallsBeforeDialing ? 'bg-[#0F766E]' : 'bg-[#CBD5E1]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                  settings.confirmCallsBeforeDialing ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div>
              <label htmlFor="country-code-select" className="text-sm font-medium text-[#0F172A]">
                Default country code
              </label>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Applied automatically to 10-digit phone numbers spoken without a prefix.
              </p>
            </div>
            <select
              id="country-code-select"
              value={settings.defaultCountryCode}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  defaultCountryCode: e.target.value,
                })
              }
              className="min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 font-mono text-sm text-[#0F172A] cursor-pointer"
            >
              <option value="+91">+91 (India)</option>
              <option value="+1">+1 (US / Canada)</option>
              <option value="+44">+44 (UK)</option>
              <option value="+971">+971 (UAE)</option>
              <option value="+61">+61 (Australia)</option>
            </select>
          </div>
        </div>
      </section>

      {/* Allowlisted actions table */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
        <div className="border-b border-[#E2E8F0] px-6 py-5">
          <h2 className="font-display text-lg font-semibold text-[#0F172A]">
            Allowlisted voice tools
          </h2>
          <p className="mt-1 text-sm text-[#475569]">
            Only these five predefined functions can execute from Gemini Live tool calls. Arbitrary code execution is blocked.
          </p>
        </div>

        <div className="divide-y divide-[#F1F5F9]">
          {TOOL_CATALOG.map((tool) => (
            <div key={tool.name} className="grid grid-cols-1 gap-4 px-6 py-5 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <p className="font-mono text-sm font-medium text-[#0F766E]">{tool.name}</p>
                <p className="mt-1 text-xs leading-relaxed text-[#475569]">{tool.summary}</p>
                <p className="mt-2 text-xs text-[#64748B]">
                  {tool.examples.join(' · ')}
                </p>
              </div>
              <div className="lg:col-span-4">
                <p className="text-xs font-semibold text-[#0F172A]">Web browser</p>
                <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                  {tool.browserBehavior}
                </p>
              </div>
              <div className="lg:col-span-4">
                <p className="text-xs font-semibold text-[#0F172A]">Android APK bridge</p>
                <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                  {tool.androidBehavior}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Multilingual automatic detection */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
        <h2 className="font-display text-lg font-semibold text-[#0F172A]">
          Automatic multilingual voice
        </h2>
        <p className="mt-1 text-sm text-[#475569]">
          No language dropdown needed. Speak naturally in any language below and switch mid-conversation anytime through native Gemini Live audio.
        </p>

        <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4 border-t border-[#F1F5F9] pt-5">
          {SUPPORTED_LANGUAGES.map((lang) => (
            <div key={lang.name} className="min-w-0">
              <p className="text-sm font-semibold text-[#0F172A]">{lang.name}</p>
              <p className="mt-0.5 truncate text-xs text-[#64748B]">{lang.sample}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
