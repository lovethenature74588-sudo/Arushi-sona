import type { ContactCandidate, PlatformMode } from '../types/assistant';

/**
 * Contract exposed by an Android WebView (`addJavascriptInterface(bridge, "AndroidBridge")`)
 * or a Capacitor native plugin (`Capacitor.Plugins.ArushiBridge`).
 */
export interface NativeBridgeResponse {
  success?: boolean;
  executed?: boolean;
  status?:
    | 'executed'
    | 'dialer_ready'
    | 'not_found'
    | 'multiple_matches'
    | 'permission_denied'
    | 'not_installed'
    | 'unsupported'
    | 'error';
  message?: string;
  phoneNumber?: string;
  contactName?: string;
  matches?: ContactCandidate[];
}

export interface AndroidNativeBridge {
  openApp(appName: string): string | boolean | NativeBridgeResponse | Promise<string | boolean | NativeBridgeResponse>;
  makeCall(phoneNumber: string): string | boolean | NativeBridgeResponse | Promise<string | boolean | NativeBridgeResponse>;
  callContact(contactName: string): string | boolean | NativeBridgeResponse | Promise<string | boolean | NativeBridgeResponse>;
  openWhatsApp(message?: string): string | boolean | NativeBridgeResponse | Promise<string | boolean | NativeBridgeResponse>;
  openUrl(url: string): string | boolean | NativeBridgeResponse | Promise<string | boolean | NativeBridgeResponse>;
  searchContacts?(query: string): string | ContactCandidate[] | NativeBridgeResponse | Promise<string | ContactCandidate[] | NativeBridgeResponse>;
  hasPermission?(permission: string): boolean | Promise<boolean>;
}

declare global {
  interface Window {
    AndroidBridge?: Partial<AndroidNativeBridge>;
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: {
        ArushiBridge?: Partial<AndroidNativeBridge>;
      };
    };
  }
}

export function detectPlatformMode(): PlatformMode {
  if (typeof window === 'undefined') return 'web_browser';
  if (window.AndroidBridge && typeof window.AndroidBridge === 'object') {
    return 'android_webview';
  }
  if (window.Capacitor?.Plugins?.ArushiBridge) {
    return 'capacitor_native';
  }
  return 'web_browser';
}

export function getActiveNativeBridge(): Partial<AndroidNativeBridge> | null {
  if (typeof window === 'undefined') return null;
  if (window.AndroidBridge && typeof window.AndroidBridge === 'object') {
    return window.AndroidBridge;
  }
  if (window.Capacitor?.Plugins?.ArushiBridge) {
    return window.Capacitor.Plugins.ArushiBridge;
  }
  return null;
}

export function getNativeBridgeCapabilities() {
  const bridge = getActiveNativeBridge();
  return {
    platform: detectPlatformMode(),
    openApp: typeof bridge?.openApp === 'function',
    makeCall: typeof bridge?.makeCall === 'function',
    callContact: typeof bridge?.callContact === 'function',
    openWhatsApp: typeof bridge?.openWhatsApp === 'function',
    openUrl: typeof bridge?.openUrl === 'function',
    searchContacts: typeof bridge?.searchContacts === 'function',
    hasPermission: typeof bridge?.hasPermission === 'function',
  };
}

export function parseBridgeResponse(raw: unknown): NativeBridgeResponse {
  if (raw === true) {
    return { success: true, executed: true, status: 'executed' };
  }
  if (raw === false || raw === null || raw === undefined) {
    return { success: false, executed: false, status: 'error' };
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { success: false, executed: false, status: 'error' };
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as NativeBridgeResponse;
        return parsed && typeof parsed === 'object' ? parsed : { success: false, executed: false, status: 'error' };
      } catch {
        return { success: false, executed: false, status: 'error', message: trimmed };
      }
    }
    const lower = trimmed.toLowerCase();
    if (lower === 'ok' || lower === 'success' || lower === 'true' || lower === 'opened' || lower === 'calling') {
      return { success: true, executed: true, status: 'executed', message: trimmed };
    }
    if (lower.includes('permission')) {
      return { success: false, executed: false, status: 'permission_denied', message: trimmed };
    }
    if (lower.includes('not_found') || lower.includes('not found')) {
      return { success: false, executed: false, status: 'not_found', message: trimmed };
    }
    if (lower.includes('not_installed') || lower.includes('not installed')) {
      return { success: false, executed: false, status: 'not_installed', message: trimmed };
    }
    return { success: false, executed: false, status: 'error', message: trimmed };
  }
  if (typeof raw === 'object') {
    return raw as NativeBridgeResponse;
  }
  return { success: false, executed: false, status: 'error' };
}
