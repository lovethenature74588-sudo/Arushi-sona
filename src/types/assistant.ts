export type AssistantToolName =
  | 'openWhatsApp'
  | 'openApp'
  | 'openUrl'
  | 'makeCall'
  | 'callContact';

export type SessionStatus =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'executing'
  | 'interrupted'
  | 'error';

export type PlatformMode = 'android_webview' | 'capacitor_native' | 'web_browser';

export type ActionOutcome =
  | 'executed_native'
  | 'opened_browser_link'
  | 'dialer_ready'
  | 'awaiting_confirmation'
  | 'needs_clarification'
  | 'not_found'
  | 'permission_denied'
  | 'unsupported_in_browser'
  | 'invalid_request'
  | 'cancelled'
  | 'failed';

export interface TranscriptEntry {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: number;
  streaming?: boolean;
}

export interface ContactCandidate {
  name: string;
  phoneNumber: string;
  label?: string;
}

export interface ActionLogEntry {
  id: string;
  callId: string;
  toolName: AssistantToolName;
  args: Record<string, unknown>;
  platform: PlatformMode;
  outcome: ActionOutcome;
  summary: string;
  detail?: string;
  fallbackUrl?: string;
  fallbackLabel?: string;
  externalProtocol?: boolean;
  timestamp: number;
  candidates?: ContactCandidate[];
}

export interface PendingCallConfirmation {
  id: string;
  callId: string;
  contactName?: string;
  phoneNumber: string;
  formattedNumber: string;
  source: 'makeCall' | 'callContact';
  candidates?: ContactCandidate[];
  reason: 'safety_confirm' | 'multiple_matches';
}

export interface ToolExecutionResult {
  outcome: ActionOutcome;
  platform: PlatformMode;
  summary: string;
  detail?: string;
  executed: boolean;
  fallbackUrl?: string;
  fallbackLabel?: string;
  externalProtocol?: boolean;
  candidates?: ContactCandidate[];
  responsePayload: Record<string, unknown>;
}

export interface AssistantSettings {
  confirmCallsBeforeDialing: boolean;
  defaultCountryCode: string;
}

export interface LiveBridgeMessage {
  type:
    | 'ready'
    | 'audio'
    | 'input_transcript'
    | 'output_transcript'
    | 'turn_complete'
    | 'interrupted'
    | 'tool_call'
    | 'error'
    | 'closed';
  data?: string;
  text?: string;
  callId?: string;
  name?: string;
  args?: Record<string, unknown>;
  message?: string;
}
