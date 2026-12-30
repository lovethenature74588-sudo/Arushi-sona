import type {
  AssistantSettings,
  AssistantToolName,
  ContactCandidate,
  ToolExecutionResult,
} from '../types/assistant';
import {
  detectPlatformMode,
  getActiveNativeBridge,
  parseBridgeResponse,
} from './androidBridge';

interface AppTarget {
  canonicalName: string;
  aliases: string[];
  webUrl?: string;
  nativeOnly?: boolean;
  description: string;
}

const APP_CATALOG: AppTarget[] = [
  {
    canonicalName: 'WhatsApp',
    aliases: ['whatsapp', 'whats app', 'wa', 'my whatsapp', 'watsapp', 'whatsap'],
    webUrl: 'https://api.whatsapp.com/send',
    description: 'Opens WhatsApp app via native intent or WhatsApp deep link.',
  },
  {
    canonicalName: 'YouTube',
    aliases: ['youtube', 'you tube', 'yt'],
    webUrl: 'https://www.youtube.com',
    description: 'Opens YouTube app on Android or youtube.com in browser.',
  },
  {
    canonicalName: 'Instagram',
    aliases: ['instagram', 'insta', 'ig'],
    webUrl: 'https://www.instagram.com',
    description: 'Opens Instagram app on Android or instagram.com in browser.',
  },
  {
    canonicalName: 'Chrome',
    aliases: ['chrome', 'google chrome', 'browser'],
    nativeOnly: true,
    description: 'Switching to Chrome requires the native Android app bridge.',
  },
  {
    canonicalName: 'Settings',
    aliases: ['settings', 'device settings', 'phone settings', 'setting', 'system settings'],
    nativeOnly: true,
    description: 'Device Settings can only be opened via the Android APK bridge.',
  },
  {
    canonicalName: 'Google Maps',
    aliases: ['google maps', 'maps', 'map', 'navigation'],
    webUrl: 'https://maps.google.com',
    description: 'Opens Google Maps on Android or web maps.',
  },
  {
    canonicalName: 'Gmail',
    aliases: ['gmail', 'mail', 'email', 'google mail'],
    webUrl: 'https://mail.google.com',
    description: 'Opens Gmail app on Android or mail.google.com in browser.',
  },
  {
    canonicalName: 'Spotify',
    aliases: ['spotify', 'music'],
    webUrl: 'https://open.spotify.com',
    description: 'Opens Spotify app on Android or open.spotify.com in browser.',
  },
  {
    canonicalName: 'Calendar',
    aliases: ['calendar', 'google calendar'],
    webUrl: 'https://calendar.google.com',
    description: 'Opens Calendar app on Android or Google Calendar web.',
  },
  {
    canonicalName: 'Camera',
    aliases: ['camera', 'cam'],
    nativeOnly: true,
    description: 'Opening the system camera app requires the native Android bridge.',
  },
  {
    canonicalName: 'Phone',
    aliases: ['phone', 'dialer', 'phone dialer', 'call app'],
    nativeOnly: true,
    description: 'Opening the dialer directly uses tel: links or the native Android bridge.',
  },
  {
    canonicalName: 'Calculator',
    aliases: ['calculator', 'calc'],
    nativeOnly: true,
    description: 'Opening the native Calculator requires the Android APK bridge.',
  },
];

const CONTACT_ALIASES: Record<string, string[]> = {
  mom: ['mom', 'mummy', 'mum', 'mother', 'maa', 'ma', 'ammi', 'aai'],
  dad: ['dad', 'papa', 'father', 'abba', 'bapu', 'pita'],
  brother: ['brother', 'bhai', 'bro', 'bhaiya'],
  sister: ['sister', 'didi', 'sis', 'behen'],
};

export function normalizeAppTarget(rawName: string): AppTarget | null {
  const cleaned = rawName.trim().toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ');
  if (!cleaned) return null;

  for (const entry of APP_CATALOG) {
    if (
      entry.canonicalName.toLowerCase() === cleaned ||
      entry.aliases.includes(cleaned)
    ) {
      return entry;
    }
  }

  for (const entry of APP_CATALOG) {
    if (entry.aliases.some((alias) => cleaned.includes(alias))) {
      return entry;
    }
  }

  return null;
}

export function normalizeContactQuery(rawName: string): { display: string; canonicalTerms: string[] } {
  const display = rawName.trim().slice(0, 80);
  const lower = display.toLowerCase().replace(/[^a-z0-9\s\u0900-\u097F]/g, '').trim();

  for (const [key, aliases] of Object.entries(CONTACT_ALIASES)) {
    if (aliases.includes(lower)) {
      return { display, canonicalTerms: [key, ...aliases] };
    }
  }

  // Handle Devanagari common terms for Mom/Dad
  if (lower === 'मम्मी' || lower === 'माँ' || lower === 'मां' || lower === 'आई') {
    return { display, canonicalTerms: ['mom', 'mummy', 'mother', 'maa', ...CONTACT_ALIASES.mom] };
  }
  if (lower === 'पापा' || lower === 'पिता' || lower === 'डैड') {
    return { display, canonicalTerms: ['dad', 'papa', 'father', ...CONTACT_ALIASES.dad] };
  }

  return { display, canonicalTerms: [lower || display] };
}

export function sanitizePhoneNumber(raw: string, defaultCountryCode = '+91'): string | null {
  const stripped = raw.trim().replace(/[\s\-().]/g, '');
  if (!stripped) return null;

  // Allow only optional leading + followed by digits
  if (!/^\+?\d{3,15}$/.test(stripped)) {
    return null;
  }

  if (stripped.startsWith('+')) {
    return stripped;
  }

  // 10-digit Indian/local number normalization when defaultCountryCode is provided
  const cc = defaultCountryCode.trim().startsWith('+')
    ? defaultCountryCode.trim().replace(/[^\d+]/g, '')
    : `+${defaultCountryCode.trim().replace(/\D/g, '')}`;

  if (stripped.length === 10 && cc.length >= 2) {
    return `${cc}${stripped}`;
  }

  return stripped;
}

export function formatPhoneForDisplay(phone: string): string {
  const match = phone.match(/^\+91(\d{5})(\d{5})$/);
  if (match) {
    return `+91 ${match[1]} ${match[2]}`;
  }
  return phone;
}

export function validateSafeExternalUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Add https:// only when user/model omitted scheme for a clear domain
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(trimmed)
      ? `https://${trimmed}`
      : trimmed;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Safe anchor trigger that avoids window.alert/window.open inside iframe environments.
 * Note: browsers/iframes may still block programmatic popups or custom protocols, so
 * callers always include the fallback URL in ActionLogEntry for one-tap manual launch.
 */
export function triggerSafeLink(url: string, externalProtocol = false): boolean {
  try {
    if (externalProtocol) {
      if (!/^(tel:|whatsapp:)/i.test(url)) return false;
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      return true;
    }

    const safeHttp = validateSafeExternalUrl(url);
    if (!safeHttp) return false;
    const anchor = document.createElement('a');
    anchor.href = safeHttp;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    return true;
  } catch {
    return false;
  }
}

export interface ExecuteToolOptions {
  settings: AssistantSettings;
  onRequestConfirmation?: (req: {
    contactName?: string;
    phoneNumber: string;
    formattedNumber: string;
    source: 'makeCall' | 'callContact';
    candidates?: ContactCandidate[];
    reason: 'safety_confirm' | 'multiple_matches';
  }) => void;
}

export async function executeDirectDialOrLink(
  phoneNumber: string,
  contactName?: string
): Promise<ToolExecutionResult> {
  const platform = detectPlatformMode();
  const bridge = getActiveNativeBridge();
  const formatted = formatPhoneForDisplay(phoneNumber);
  const telUrl = `tel:${phoneNumber}`;

  if (bridge && typeof bridge.makeCall === 'function') {
    try {
      const raw = await bridge.makeCall(phoneNumber);
      const parsed = parseBridgeResponse(raw);

      if (parsed.status === 'executed' || parsed.executed) {
        return {
          outcome: 'executed_native',
          platform,
          executed: true,
          summary: contactName ? `Calling ${contactName}` : `Calling ${formatted}`,
          detail: parsed.message || `Placed call via Android native bridge to ${formatted}.`,
          fallbackUrl: telUrl,
          fallbackLabel: `Dial ${formatted}`,
          externalProtocol: true,
          responsePayload: {
            executed: true,
            outcome: 'executed_native',
            phoneNumber,
            contactName,
          },
        };
      }

      if (parsed.status === 'dialer_ready') {
        return {
          outcome: 'dialer_ready',
          platform,
          executed: false,
          summary: `Dialer opened for ${contactName || formatted}`,
          detail: 'Direct call permission is unavailable, so the phone dialer was pre-filled.',
          fallbackUrl: telUrl,
          fallbackLabel: `Dial ${formatted}`,
          externalProtocol: true,
          responsePayload: {
            executed: false,
            outcome: 'dialer_ready',
            phoneNumber,
            contactName,
            message: 'Opened phone dialer pre-filled with the number because direct calling permission was not granted.',
          },
        };
      }

      if (parsed.status === 'permission_denied') {
        triggerSafeLink(telUrl, true);
        return {
          outcome: 'permission_denied',
          platform,
          executed: false,
          summary: `Call permission denied for ${contactName || formatted}`,
          detail: parsed.message || 'Android CALL_PHONE permission was denied. Opened dialer link instead.',
          fallbackUrl: telUrl,
          fallbackLabel: `Open dialer (${formatted})`,
          externalProtocol: true,
          responsePayload: {
            executed: false,
            outcome: 'permission_denied',
            phoneNumber,
            contactName,
            message: 'CALL_PHONE permission was denied; offered dialer fallback.',
          },
        };
      }

      return {
        outcome: 'failed',
        platform,
        executed: false,
        summary: `Could not call ${contactName || formatted}`,
        detail: parsed.message || 'Android bridge did not confirm the call.',
        fallbackUrl: telUrl,
        fallbackLabel: `Dial ${formatted}`,
        externalProtocol: true,
        responsePayload: {
          executed: false,
          outcome: 'failed',
          phoneNumber,
          error: parsed.message || 'Native call failed.',
        },
      };
    } catch (err) {
      return {
        outcome: 'failed',
        platform,
        executed: false,
        summary: `Call failed for ${contactName || formatted}`,
        detail: err instanceof Error ? err.message : 'Native bridge threw an error.',
        fallbackUrl: telUrl,
        fallbackLabel: `Dial ${formatted}`,
        externalProtocol: true,
        responsePayload: {
          executed: false,
          outcome: 'failed',
          error: err instanceof Error ? err.message : 'Bridge error',
        },
      };
    }
  }

  // Browser fallback using tel: protocol (never claims a call connected)
  triggerSafeLink(telUrl, true);
  return {
    outcome: 'dialer_ready',
    platform,
    executed: false,
    summary: `Prepared dialer for ${contactName || formatted}`,
    detail: 'Web browsers cannot place direct phone calls silently. Triggered tel: dialer link — tap below if your browser did not open the phone app.',
    fallbackUrl: telUrl,
    fallbackLabel: `Call ${formatted}`,
    externalProtocol: true,
    responsePayload: {
      executed: false,
      outcome: 'dialer_ready',
      phoneNumber: formatted,
      contactName,
      telUrl,
      note: 'Opened tel: dialer link on the device. Call is NOT placed until the user confirms in their phone app.',
    },
  };
}

export async function executeAssistantTool(
  toolName: AssistantToolName,
  args: Record<string, unknown>,
  options: ExecuteToolOptions
): Promise<ToolExecutionResult> {
  const platform = detectPlatformMode();
  const bridge = getActiveNativeBridge();

  if (toolName === 'openWhatsApp') {
    const message = typeof args.message === 'string' ? args.message.trim().slice(0, 500) : '';
    const encodedMsg = message ? `?text=${encodeURIComponent(message)}` : '';
    const webFallbackUrl = `https://api.whatsapp.com/send${encodedMsg}`;

    if (bridge && typeof bridge.openWhatsApp === 'function') {
      try {
        const raw = await bridge.openWhatsApp(message || undefined);
        const parsed = parseBridgeResponse(raw);
        if (parsed.status === 'executed' || parsed.executed) {
          return {
            outcome: 'executed_native',
            platform,
            executed: true,
            summary: 'Opened WhatsApp',
            detail: parsed.message || 'Launched WhatsApp via native Android bridge.',
            fallbackUrl: webFallbackUrl,
            fallbackLabel: 'Open WhatsApp link',
            responsePayload: { executed: true, outcome: 'executed_native', app: 'WhatsApp' },
          };
        }
        if (parsed.status === 'not_installed') {
          return {
            outcome: 'failed',
            platform,
            executed: false,
            summary: 'WhatsApp is not installed',
            detail: parsed.message || 'The Android device reported WhatsApp is not installed.',
            fallbackUrl: webFallbackUrl,
            fallbackLabel: 'Try WhatsApp Web',
            responsePayload: {
              executed: false,
              outcome: 'not_installed',
              app: 'WhatsApp',
              message: 'WhatsApp is not installed on this device.',
            },
          };
        }
      } catch (err) {
        return {
          outcome: 'failed',
          platform,
          executed: false,
          summary: 'Could not open WhatsApp',
          detail: err instanceof Error ? err.message : 'Native bridge error.',
          fallbackUrl: webFallbackUrl,
          fallbackLabel: 'Open WhatsApp Web',
          responsePayload: {
            executed: false,
            outcome: 'failed',
            error: err instanceof Error ? err.message : 'Native bridge error.',
          },
        };
      }
    }

    // Browser / deep-link fallback
    triggerSafeLink(webFallbackUrl, false);
    return {
      outcome: 'opened_browser_link',
      platform,
      executed: false,
      summary: 'WhatsApp link ready',
      detail:
        'Triggered WhatsApp deep link from the browser. If your browser blocked the popup or WhatsApp is not installed, tap "Open WhatsApp" below.',
      fallbackUrl: webFallbackUrl,
      fallbackLabel: 'Open WhatsApp',
      responsePayload: {
        executed: false,
        outcome: 'opened_browser_link',
        app: 'WhatsApp',
        url: webFallbackUrl,
        note: 'Attempted to open WhatsApp via browser deep link. Browser security policies may require the user to tap the link on screen.',
      },
    };
  }

  if (toolName === 'openApp') {
    const rawName = typeof args.appName === 'string' ? args.appName.trim() : '';
    if (!rawName) {
      return {
        outcome: 'invalid_request',
        platform,
        executed: false,
        summary: 'Missing app name',
        detail: 'No app name was provided.',
        responsePayload: { executed: false, outcome: 'invalid_request', error: 'Missing appName.' },
      };
    }

    const target = normalizeAppTarget(rawName);
    const displayApp = target?.canonicalName || rawName.slice(0, 40);

    // Special route: if user asked to open WhatsApp via openApp
    if (target?.canonicalName === 'WhatsApp') {
      return executeAssistantTool('openWhatsApp', {}, options);
    }

    // Native Android bridge takes priority
    if (bridge && typeof bridge.openApp === 'function') {
      try {
        const raw = await bridge.openApp(displayApp);
        const parsed = parseBridgeResponse(raw);
        if (parsed.status === 'executed' || parsed.executed) {
          return {
            outcome: 'executed_native',
            platform,
            executed: true,
            summary: `Opened ${displayApp}`,
            detail: parsed.message || `Launched ${displayApp} via native Android bridge.`,
            fallbackUrl: target?.webUrl,
            fallbackLabel: target?.webUrl ? `Open ${displayApp}` : undefined,
            responsePayload: { executed: true, outcome: 'executed_native', app: displayApp },
          };
        }
        if (parsed.status === 'not_installed') {
          return {
            outcome: 'failed',
            platform,
            executed: false,
            summary: `${displayApp} is not installed`,
            detail: parsed.message || `${displayApp} was not found on this Android device.`,
            fallbackUrl: target?.webUrl,
            fallbackLabel: target?.webUrl ? `Open ${displayApp} on web` : undefined,
            responsePayload: {
              executed: false,
              outcome: 'not_installed',
              app: displayApp,
              message: `${displayApp} is not installed on this device.`,
            },
          };
        }
      } catch (err) {
        return {
          outcome: 'failed',
          platform,
          executed: false,
          summary: `Could not open ${displayApp}`,
          detail: err instanceof Error ? err.message : 'Native bridge error.',
          responsePayload: {
            executed: false,
            outcome: 'failed',
            app: displayApp,
            error: err instanceof Error ? err.message : 'Bridge error',
          },
        };
      }
    }

    // Web browser fallback for supported HTTPS web apps
    if (target?.webUrl && !target.nativeOnly) {
      triggerSafeLink(target.webUrl, false);
      return {
        outcome: 'opened_browser_link',
        platform,
        executed: false,
        summary: `${displayApp} link ready`,
        detail: `Opened ${displayApp} web link from browser. If a popup blocker intercepted it, tap "Open ${displayApp}" below.`,
        fallbackUrl: target.webUrl,
        fallbackLabel: `Open ${displayApp}`,
        responsePayload: {
          executed: false,
          outcome: 'opened_browser_link',
          app: displayApp,
          url: target.webUrl,
          note: `Attempted to open ${displayApp} in a new browser tab. Browser policies may require a manual tap.`,
        },
      };
    }

    // Phone dialer fallback
    if (target?.canonicalName === 'Phone') {
      triggerSafeLink('tel:', true);
      return {
        outcome: 'dialer_ready',
        platform,
        executed: false,
        summary: 'Dialer link ready',
        detail: 'Triggered tel: dialer link from the browser.',
        fallbackUrl: 'tel:',
        fallbackLabel: 'Open Phone Dialer',
        externalProtocol: true,
        responsePayload: {
          executed: false,
          outcome: 'dialer_ready',
          app: 'Phone',
        },
      };
    }

    // Honest unsupported response for native-only apps (Settings, Chrome, Camera, Calculator, unknown installed apps)
    return {
      outcome: 'unsupported_in_browser',
      platform,
      executed: false,
      summary: `${displayApp} requires Android app bridge`,
      detail:
        target?.description ||
        `A normal web browser cannot launch installed Android app "${displayApp}". Package this app as an Android APK with the native bridge enabled.`,
      responsePayload: {
        executed: false,
        outcome: 'unsupported_in_browser',
        app: displayApp,
        reason: `Browser cannot launch native app "${displayApp}" directly without the Android APK bridge.`,
      },
    };
  }

  if (toolName === 'openUrl') {
    const rawUrl = typeof args.url === 'string' ? args.url : '';
    const safeUrl = validateSafeExternalUrl(rawUrl);

    if (!safeUrl) {
      return {
        outcome: 'invalid_request',
        platform,
        executed: false,
        summary: 'Blocked unsafe or invalid URL',
        detail: 'Only valid http:// and https:// links are allowed.',
        responsePayload: {
          executed: false,
          outcome: 'invalid_request',
          error: 'Only valid http or https URLs are allowed.',
        },
      };
    }

    const hostname = new URL(safeUrl).hostname.replace(/^www\./, '');

    if (bridge && typeof bridge.openUrl === 'function') {
      try {
        const raw = await bridge.openUrl(safeUrl);
        const parsed = parseBridgeResponse(raw);
        if (parsed.status === 'executed' || parsed.executed) {
          return {
            outcome: 'executed_native',
            platform,
            executed: true,
            summary: `Opened ${hostname}`,
            detail: `Launched ${safeUrl} via native Android bridge.`,
            fallbackUrl: safeUrl,
            fallbackLabel: `Open ${hostname}`,
            responsePayload: { executed: true, outcome: 'executed_native', url: safeUrl },
          };
        }
      } catch (err) {
        return {
          outcome: 'failed',
          platform,
          executed: false,
          summary: `Could not open ${hostname}`,
          detail: err instanceof Error ? err.message : 'Native bridge error.',
          fallbackUrl: safeUrl,
          fallbackLabel: `Open ${hostname}`,
          responsePayload: {
            executed: false,
            outcome: 'failed',
            url: safeUrl,
            error: err instanceof Error ? err.message : 'Bridge error',
          },
        };
      }
    }

    triggerSafeLink(safeUrl, false);
    return {
      outcome: 'opened_browser_link',
      platform,
      executed: false,
      summary: `Link ready for ${hostname}`,
      detail: `Attempted to open ${safeUrl}. Tap below if the browser blocked the new tab.`,
      fallbackUrl: safeUrl,
      fallbackLabel: `Open ${hostname}`,
      responsePayload: {
        executed: false,
        outcome: 'opened_browser_link',
        url: safeUrl,
        note: 'Attempted to open the URL in a new tab; user can tap the link on screen if blocked.',
      },
    };
  }

  if (toolName === 'makeCall') {
    const rawPhone = typeof args.phoneNumber === 'string' ? args.phoneNumber : '';
    const normalized = sanitizePhoneNumber(rawPhone, options.settings.defaultCountryCode);

    if (!normalized) {
      return {
        outcome: 'invalid_request',
        platform,
        executed: false,
        summary: 'Invalid phone number',
        detail: `Could not parse a valid phone number from "${rawPhone}".`,
        responsePayload: {
          executed: false,
          outcome: 'invalid_request',
          error: 'Invalid phone number format.',
        },
      };
    }

    const formatted = formatPhoneForDisplay(normalized);

    if (options.settings.confirmCallsBeforeDialing) {
      options.onRequestConfirmation?.({
        phoneNumber: normalized,
        formattedNumber: formatted,
        source: 'makeCall',
        reason: 'safety_confirm',
      });

      return {
        outcome: 'awaiting_confirmation',
        platform,
        executed: false,
        summary: `Confirm call to ${formatted}`,
        detail: 'Waiting for user confirmation before opening the dialer or placing the call.',
        fallbackUrl: `tel:${normalized}`,
        fallbackLabel: `Dial ${formatted}`,
        externalProtocol: true,
        responsePayload: {
          executed: false,
          outcome: 'awaiting_confirmation',
          phoneNumber: formatted,
          message: 'Asked the user on screen to confirm before placing the call.',
        },
      };
    }

    return executeDirectDialOrLink(normalized);
  }

  if (toolName === 'callContact') {
    const rawName = typeof args.contactName === 'string' ? args.contactName.trim() : '';
    if (!rawName) {
      return {
        outcome: 'invalid_request',
        platform,
        executed: false,
        summary: 'Missing contact name',
        detail: 'Please specify who to call.',
        responsePayload: {
          executed: false,
          outcome: 'invalid_request',
          error: 'Missing contact name.',
        },
      };
    }

    const { display, canonicalTerms } = normalizeContactQuery(rawName);

    // 1. If native bridge supports searchContacts, search first for strict match safety
    if (bridge && typeof bridge.searchContacts === 'function') {
      try {
        let matches: ContactCandidate[] = [];
        for (const term of canonicalTerms.slice(0, 4)) {
          const raw = await bridge.searchContacts(term);
          if (Array.isArray(raw)) {
            matches = raw;
          } else {
            const parsed = parseBridgeResponse(raw);
            if (parsed.status === 'permission_denied') {
              return {
                outcome: 'permission_denied',
                platform,
                executed: false,
                summary: 'Contacts permission needed',
                detail: parsed.message || 'Android READ_CONTACTS permission was denied.',
                responsePayload: {
                  executed: false,
                  outcome: 'permission_denied',
                  contactName: display,
                  message: 'Contacts permission is required to search and call contacts.',
                },
              };
            }
            if (Array.isArray(parsed.matches)) {
              matches = parsed.matches;
            }
          }
          if (matches.length > 0) break;
        }

        if (matches.length === 0) {
          return {
            outcome: 'not_found',
            platform,
            executed: false,
            summary: `Contact "${display}" not found`,
            detail: 'No matching contact was found in device contacts.',
            responsePayload: {
              executed: false,
              outcome: 'not_found',
              contactName: display,
              message: `No contact named "${display}" was found on this device.`,
            },
          };
        }

        if (matches.length > 1) {
          options.onRequestConfirmation?.({
            contactName: display,
            phoneNumber: '',
            formattedNumber: '',
            source: 'callContact',
            candidates: matches,
            reason: 'multiple_matches',
          });

          return {
            outcome: 'needs_clarification',
            platform,
            executed: false,
            summary: `Multiple matches for "${display}"`,
            detail: `Found ${matches.length} contacts matching "${display}". Ask the user which one to call.`,
            candidates: matches,
            responsePayload: {
              executed: false,
              outcome: 'needs_clarification',
              contactName: display,
              matchCount: matches.length,
              matches: matches.map((m) => ({
                name: m.name,
                label: m.label || '',
                phoneNumber: formatPhoneForDisplay(m.phoneNumber),
              })),
              message: `Found ${matches.length} contacts matching "${display}". Ask the user which one they want to call.`,
            },
          };
        }

        // Exactly 1 match
        const single = matches[0];
        const normalized = sanitizePhoneNumber(single.phoneNumber, options.settings.defaultCountryCode);
        if (!normalized) {
          return {
            outcome: 'failed',
            platform,
            executed: false,
            summary: `Invalid number for ${single.name}`,
            detail: 'The matched contact does not have a valid phone number.',
            responsePayload: {
              executed: false,
              outcome: 'failed',
              contactName: single.name,
              error: 'Contact has no valid phone number.',
            },
          };
        }

        if (options.settings.confirmCallsBeforeDialing) {
          const formatted = formatPhoneForDisplay(normalized);
          options.onRequestConfirmation?.({
            contactName: single.name,
            phoneNumber: normalized,
            formattedNumber: formatted,
            source: 'callContact',
            reason: 'safety_confirm',
          });

          return {
            outcome: 'awaiting_confirmation',
            platform,
            executed: false,
            summary: `Confirm call to ${single.name}`,
            detail: `Found ${single.name} (${formatted}). Waiting for confirmation.`,
            fallbackUrl: `tel:${normalized}`,
            fallbackLabel: `Dial ${single.name}`,
            externalProtocol: true,
            responsePayload: {
              executed: false,
              outcome: 'awaiting_confirmation',
              contactName: single.name,
              phoneNumber: formatted,
              message: `Found ${single.name}. Asked the user to confirm before calling.`,
            },
          };
        }

        return executeDirectDialOrLink(normalized, single.name);
      } catch (err) {
        return {
          outcome: 'failed',
          platform,
          executed: false,
          summary: `Contact lookup failed for "${display}"`,
          detail: err instanceof Error ? err.message : 'Native contacts bridge error.',
          responsePayload: {
            executed: false,
            outcome: 'failed',
            contactName: display,
            error: err instanceof Error ? err.message : 'Bridge error',
          },
        };
      }
    }

    // 2. Native bridge with direct callContact(contactName)
    if (bridge && typeof bridge.callContact === 'function') {
      try {
        const raw = await bridge.callContact(display);
        const parsed = parseBridgeResponse(raw);

        if (parsed.status === 'executed' || parsed.executed) {
          return {
            outcome: 'executed_native',
            platform,
            executed: true,
            summary: `Calling ${parsed.contactName || display}`,
            detail: parsed.message || 'Call started via Android native bridge.',
            responsePayload: {
              executed: true,
              outcome: 'executed_native',
              contactName: parsed.contactName || display,
              phoneNumber: parsed.phoneNumber,
            },
          };
        }

        if (parsed.status === 'multiple_matches' && Array.isArray(parsed.matches)) {
          options.onRequestConfirmation?.({
            contactName: display,
            phoneNumber: '',
            formattedNumber: '',
            source: 'callContact',
            candidates: parsed.matches,
            reason: 'multiple_matches',
          });
          return {
            outcome: 'needs_clarification',
            platform,
            executed: false,
            summary: `Multiple matches for "${display}"`,
            detail: `Found ${parsed.matches.length} contacts. Please choose which one to call.`,
            candidates: parsed.matches,
            responsePayload: {
              executed: false,
              outcome: 'needs_clarification',
              contactName: display,
              matches: parsed.matches,
            },
          };
        }

        if (parsed.status === 'not_found') {
          return {
            outcome: 'not_found',
            platform,
            executed: false,
            summary: `Contact "${display}" not found`,
            detail: parsed.message || 'No matching contact was found.',
            responsePayload: {
              executed: false,
              outcome: 'not_found',
              contactName: display,
            },
          };
        }

        if (parsed.status === 'permission_denied') {
          return {
            outcome: 'permission_denied',
            platform,
            executed: false,
            summary: 'Contacts permission denied',
            detail: parsed.message || 'Grant READ_CONTACTS permission in Android settings.',
            responsePayload: {
              executed: false,
              outcome: 'permission_denied',
              contactName: display,
            },
          };
        }

        if (parsed.status === 'dialer_ready' && parsed.phoneNumber) {
          const telUrl = `tel:${parsed.phoneNumber}`;
          return {
            outcome: 'dialer_ready',
            platform,
            executed: false,
            summary: `Dialer ready for ${parsed.contactName || display}`,
            detail: 'Direct calling is not permitted; dialer opened with the contact number.',
            fallbackUrl: telUrl,
            fallbackLabel: `Dial ${parsed.contactName || display}`,
            externalProtocol: true,
            responsePayload: {
              executed: false,
              outcome: 'dialer_ready',
              contactName: parsed.contactName || display,
              phoneNumber: parsed.phoneNumber,
            },
          };
        }

        return {
          outcome: 'failed',
          platform,
          executed: false,
          summary: `Could not call ${display}`,
          detail: parsed.message || 'Android bridge could not complete contact call.',
          responsePayload: {
            executed: false,
            outcome: 'failed',
            contactName: display,
            error: parsed.message || 'Native callContact failed.',
          },
        };
      } catch (err) {
        return {
          outcome: 'failed',
          platform,
          executed: false,
          summary: `Could not call ${display}`,
          detail: err instanceof Error ? err.message : 'Native bridge error.',
          responsePayload: {
            executed: false,
            outcome: 'failed',
            contactName: display,
            error: err instanceof Error ? err.message : 'Bridge error',
          },
        };
      }
    }

    // 3. Normal browser — cannot access device contacts directly; be strictly honest!
    return {
      outcome: 'unsupported_in_browser',
      platform,
      executed: false,
      summary: `Cannot access contacts for "${display}"`,
      detail:
        'Normal web browsers cannot read your device contacts directly. Say the phone number (for example, "Call 9876543210") or package Arushi as an Android APK with the native Contacts bridge.',
      responsePayload: {
        executed: false,
        outcome: 'unsupported_in_browser',
        contactName: display,
        reason:
          'Web browsers cannot access device contacts directly without the Android native bridge wrapper. Ask the user to provide the phone number directly or run inside the Android APK.',
      },
    };
  }

  return {
    outcome: 'invalid_request',
    platform,
    executed: false,
    summary: `Unknown tool: ${toolName}`,
    responsePayload: { executed: false, outcome: 'invalid_request', error: 'Tool not allowlisted.' },
  };
}
