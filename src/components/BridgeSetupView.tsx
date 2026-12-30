import { useState } from 'react';
import { Check, CheckCircle2, Copy, Globe, Smartphone, XCircle } from 'lucide-react';
import { ANDROID_KOTLIN_SNIPPET } from '../data/assistantCatalog';
import { getNativeBridgeCapabilities } from '../services/androidBridge';

export function BridgeSetupView() {
  const [copied, setCopied] = useState(false);
  const caps = getNativeBridgeCapabilities();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(ANDROID_KOTLIN_SNIPPET);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const methodRows = [
    { name: 'openWhatsApp(message?)', available: caps.openWhatsApp },
    { name: 'openApp(appName)', available: caps.openApp },
    { name: 'openUrl(url)', available: caps.openUrl },
    { name: 'makeCall(phoneNumber)', available: caps.makeCall },
    { name: 'callContact(contactName)', available: caps.callContact },
    { name: 'searchContacts(query)', available: caps.searchContacts },
  ];

  const runtimeLabel =
    caps.platform === 'android_webview'
      ? 'Android WebView bridge detected'
      : caps.platform === 'capacitor_native'
        ? 'Capacitor native plugin detected'
        : 'Running in standard web browser';

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F766E]/10 text-[#0F766E]">
              {caps.platform === 'web_browser' ? (
                <Globe className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Smartphone className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-[#0F172A]">{runtimeLabel}</h2>
              <p className="mt-1 max-w-2xl text-sm text-[#475569]">
                {caps.platform === 'web_browser'
                  ? 'Supported actions use HTTPS deep links and tel: links. Installing this web app inside an Android WebView or Capacitor wrapper activates direct app launch and Contacts search.'
                  : 'Native Android methods below are active and will be used before browser fallbacks.'}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-3 border-t border-[#F1F5F9] pt-5 sm:grid-cols-2 lg:grid-cols-3">
          {methodRows.map((row) => (
            <div key={row.name} className="flex items-center justify-between gap-3 py-1">
              <span className="font-mono text-xs text-[#0F172A]">{row.name}</span>
              <span
                className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                  row.available ? 'text-[#0F766E]' : 'text-[#64748B]'
                }`}
              >
                {row.available ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Attached
                  </>
                ) : (
                  <>
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Fallback
                  </>
                )}
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8F0] px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#0F172A]">
              Android Kotlin WebView bridge
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Attach via addJavascriptInterface(ArushiBridge(this), &quot;AndroidBridge&quot;) inside your APK wrapper.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy Kotlin code
              </>
            )}
          </button>
        </div>

        <div className="overflow-x-auto bg-[#0F172A] p-5">
          <pre className="font-mono text-xs leading-relaxed text-[#E2E8F0]">
            <code>{ANDROID_KOTLIN_SNIPPET}</code>
          </pre>
        </div>
      </section>
    </div>
  );
}
