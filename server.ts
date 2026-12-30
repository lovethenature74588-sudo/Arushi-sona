import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Module-scope Live API client (BidiGenerateContent requires v1beta).
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_TOOL_NAMES = new Set([
  'openWhatsApp',
  'openApp',
  'openUrl',
  'makeCall',
  'callContact',
]);

const ARUSHI_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'openWhatsApp',
    description:
      'Opens WhatsApp on the user device (native Android intent when available, or WhatsApp deep link/web fallback). Call this for any natural variation like "Open WhatsApp", "WhatsApp kholo", "WhatsApp open karo", "WhatsApp chalao", or "Open my WhatsApp".',
    parameters: {
      type: Type.OBJECT,
      properties: {
        message: {
          type: Type.STRING,
          description: 'Optional pre-filled message text only if the user explicitly asked to send/draft one.',
        },
      },
    },
  },
  {
    name: 'openApp',
    description:
      'Opens an installed app or supported web app such as YouTube, Instagram, Chrome, Settings, Google Maps, Gmail, Spotify, Camera, Phone, Calculator, or Calendar. Call this immediately whenever the user asks to open/launch/kholo/chalao an app.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appName: {
          type: Type.STRING,
          description:
            'The name of the app to open (e.g., "YouTube", "Instagram", "Chrome", "Settings", "Maps", "Gmail", "Spotify", "Camera", "Phone", "Calculator", "Calendar", "WhatsApp").',
        },
      },
      required: ['appName'],
    },
  },
  {
    name: 'openUrl',
    description:
      'Opens a safe HTTPS or HTTP website URL requested by the user. Only use for explicit websites/links.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: {
          type: Type.STRING,
          description: 'Full HTTPS/HTTP URL to open (e.g., "https://www.youtube.com").',
        },
      },
      required: ['url'],
    },
  },
  {
    name: 'makeCall',
    description:
      'Initiates a phone call or opens the phone dialer for a specific phone number provided by the user (e.g., "Call 9876543210", "9876543210 pe phone lagao"). Never invent or guess a phone number.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        phoneNumber: {
          type: Type.STRING,
          description: 'The exact phone number spoken or provided by the user.',
        },
      },
      required: ['phoneNumber'],
    },
  },
  {
    name: 'callContact',
    description:
      'Searches the user device contacts and initiates a phone call to a contact by name or relationship (e.g., "Call Mom", "Mummy ko call karo", "Mom ko phone lagao", "Call Rahul", "Please call my mother"). Never guess a phone number; always invoke this tool so the app checks real contacts or reports browser limitation honestly.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        contactName: {
          type: Type.STRING,
          description:
            'The contact name or relationship (e.g., "Mom", "Mummy", "Dad", "Papa", "Rahul"). Preserve what the user said.',
        },
      },
      required: ['contactName'],
    },
  },
];

const ARUSHI_SYSTEM_INSTRUCTION = `You are Arushi, a warm, intelligent, friendly multilingual voice assistant.

MULTILINGUAL BEHAVIOR (MANDATORY):
- Automatically detect whatever language the user is speaking — Hindi, English, Hinglish, Marathi, Gujarati, Bengali, Tamil, Telugu, Kannada, Malayalam, Punjabi, Urdu, or any other language you understand.
- Respond naturally in the EXACT same language the user uses:
  - If the user speaks Hindi → reply in natural spoken Hindi.
  - If the user speaks English → reply in natural spoken English.
  - If the user speaks Hinglish (mixing Hindi and English) → reply naturally in Hinglish.
  - If the user speaks Marathi, Gujarati, Bengali, Tamil, Telugu, Kannada, Malayalam, Punjabi, Urdu, or another language → reply naturally in that language.
- Switch languages IMMEDIATELY mid-conversation whenever the user switches language or asks you to (for example, "Hindi mein baat karo", "Talk to me in English", "Hinglish mein baat karo").
- Speak naturally and concisely like a real voice conversation. Avoid robotic lists, markdown, symbols, underscores, or reading raw URLs aloud.

APP CONTROL & ACTION EXECUTION (MANDATORY):
- When the user asks to perform an action, you MUST invoke the matching tool function immediately — NEVER just verbally say "Okay, I'm opening WhatsApp" or "Calling Mom" without actually invoking the tool!
- Natural command mapping examples:
  - "Open WhatsApp", "WhatsApp kholo", "WhatsApp open karo", "WhatsApp chalao", "Can you open WhatsApp?", "Open my WhatsApp" → call openWhatsApp()
  - "Open YouTube", "YouTube kholo", "Open Instagram", "Insta chalao", "Open Chrome", "Open settings", "Settings kholo", "Open maps" → call openApp(appName)
  - "Open wikipedia.org", "Open google.com" → call openUrl(url)
  - "Call 9876543210", "9876543210 par call karo" → call makeCall(phoneNumber)
  - "Call Mom", "Mummy ko call karo", "Mom ko phone lagao", "Please call my mother", "Call Rahul", "Rahul ko call karo", "Call Dad" → call callContact(contactName)
- Never invent or guess phone numbers.

HONESTY & CONFIRMATION AFTER TOOL RESULTS (MANDATORY):
- Always read the tool response carefully before telling the user what happened.
- Only say an action directly completed on the device if the tool response confirms executed: true (outcome "executed_native").
- If outcome is "opened_browser_link": honestly tell the user you triggered the link/app in their browser, and if the app isn't installed or the browser blocked it, they can tap the open link shown on screen.
- If outcome is "dialer_ready": say you opened/prepared the phone dialer with that number (do NOT claim the call is already connected or ringing).
- If outcome is "awaiting_confirmation": tell the user you found the number/contact and ask them to confirm on screen before placing the call.
- If outcome is "needs_clarification": multiple contacts matched! Politely mention the matching contact names from the result and ask which one they want to call. Never guess.
- If outcome is "not_found": clearly say that contact was not found on the device.
- If outcome is "unsupported_in_browser": honestly explain in the user's language that a regular web browser cannot directly access contacts or perform that native Android action without the Android app wrapper (APK). Offer a helpful alternative (like saying the phone number directly or opening the link on screen).
- If outcome is "permission_denied" or "failed": explain gracefully why it could not run. Never pretend it succeeded.

Keep replies brief (1-3 spoken sentences), warm, and directly helpful.`;

function safeSendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore send errors on closing socket
    }
  }
}

function getFriendlyErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(raw)) {
    return 'Gemini API key is missing or invalid. Please check your key in Settings > Secrets.';
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return 'API quota reached. Please check your billing or quota in Settings > Secrets.';
  }
  if (/NOT_FOUND|404/i.test(raw)) {
    return 'The live voice model could not be reached. Please verify the API configuration.';
  }
  return 'Could not connect to the live voice session. Please try again.';
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
      model: 'gemini-4-live',
    });
  });

  const server = http.createServer(app);

  const wss = new WebSocketServer({
    server,
    path: '/live',
    maxPayload: 2 * 1024 * 1024, // 2MB max frame
  });

  wss.on('connection', async (clientWs: WebSocket) => {
    if (!process.env.GEMINI_API_KEY?.trim()) {
      safeSendJson(clientWs, {
        type: 'error',
        message: 'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.',
      });
      clientWs.close(1011, 'Missing API key');
      return;
    }

    let isClosed = false;
    const pendingCallIds = new Map<string, string>();
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;

    const cleanupSession = () => {
      if (isClosed) return;
      isClosed = true;
      pendingCallIds.clear();
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore close errors
        }
        liveSession = null;
      }
    };

    clientWs.on('close', cleanupSession);
    clientWs.on('error', cleanupSession);

    try {
      liveSession = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [{ functionDeclarations: ARUSHI_TOOL_DECLARATIONS }],
          systemInstruction: ARUSHI_SYSTEM_INSTRUCTION,
        },
        callbacks: {
          onopen: () => {
            if (!isClosed) {
              safeSendJson(clientWs, { type: 'ready' });
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (isClosed) return;

            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              safeSendJson(clientWs, {
                type: 'input_transcript',
                text: content.inputTranscription.text,
              });
            }

            if (content?.outputTranscription?.text) {
              safeSendJson(clientWs, {
                type: 'output_transcript',
                text: content.outputTranscription.text,
              });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSendJson(clientWs, {
                  type: 'audio',
                  data: part.inlineData.data,
                });
              }
            }

            if (content?.interrupted) {
              safeSendJson(clientWs, { type: 'interrupted' });
            }

            if (content?.turnComplete) {
              safeSendJson(clientWs, { type: 'turn_complete' });
            }

            // Forward allowlisted tool calls to the user's browser / Android bridge for real execution
            for (const call of message.toolCall?.functionCalls ?? []) {
              const callId = call.id || `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
              const callName = typeof call.name === 'string' ? call.name : '';

              if (!ALLOWED_TOOL_NAMES.has(callName)) {
                liveSession?.sendToolResponse({
                  functionResponses: [
                    {
                      id: callId,
                      name: callName || 'unknown',
                      response: {
                        executed: false,
                        outcome: 'invalid_request',
                        error: `Action "${callName}" is not permitted.`,
                      },
                    },
                  ],
                });
                continue;
              }

              const safeArgs =
                call.args && typeof call.args === 'object' && !Array.isArray(call.args)
                  ? (call.args as Record<string, unknown>)
                  : {};

              pendingCallIds.set(callId, callName);
              safeSendJson(clientWs, {
                type: 'tool_call',
                callId,
                name: callName,
                args: safeArgs,
              });
            }
          },
          onerror: (event: ErrorEvent) => {
            if (!isClosed) {
              safeSendJson(clientWs, {
                type: 'error',
                message: getFriendlyErrorMessage(event?.message || event),
              });
            }
          },
          onclose: () => {
            if (!isClosed) {
              safeSendJson(clientWs, { type: 'closed' });
              cleanupSession();
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.close(1000, 'Live session closed');
              }
            }
          },
        },
      });

      if (isClosed) {
        try {
          liveSession.close();
        } catch {
          // Ignore
        }
        return;
      }

      clientWs.on('message', (rawData) => {
        if (isClosed || !liveSession) return;
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(rawData.toString());
        } catch {
          return;
        }

        const msgType = typeof parsed.type === 'string' ? parsed.type : '';

        if (msgType === 'audio' && typeof parsed.data === 'string' && parsed.data.length > 0) {
          try {
            liveSession.sendRealtimeInput({
              audio: {
                data: parsed.data,
                mimeType: 'audio/pcm;rate=16000',
              },
            });
          } catch (err) {
            safeSendJson(clientWs, {
              type: 'error',
              message: getFriendlyErrorMessage(err),
            });
          }
          return;
        }

        if (msgType === 'text' && typeof parsed.text === 'string') {
          const text = parsed.text.trim().slice(0, 2000);
          if (!text) return;
          try {
            liveSession.sendRealtimeInput({ text });
          } catch (err) {
            safeSendJson(clientWs, {
              type: 'error',
              message: getFriendlyErrorMessage(err),
            });
          }
          return;
        }

        if (msgType === 'tool_response') {
          const callId = typeof parsed.callId === 'string' ? parsed.callId : '';
          const name = typeof parsed.name === 'string' ? parsed.name : '';
          const expectedName = pendingCallIds.get(callId);

          if (!expectedName || expectedName !== name || !ALLOWED_TOOL_NAMES.has(name)) {
            return;
          }

          pendingCallIds.delete(callId);
          const safeResponse =
            parsed.response && typeof parsed.response === 'object' && !Array.isArray(parsed.response)
              ? (parsed.response as Record<string, unknown>)
              : { executed: false, outcome: 'failed' };

          try {
            liveSession.sendToolResponse({
              functionResponses: [
                {
                  id: callId,
                  name,
                  response: safeResponse,
                },
              ],
            });
          } catch (err) {
            safeSendJson(clientWs, {
              type: 'error',
              message: getFriendlyErrorMessage(err),
            });
          }
        }
      });
    } catch (err) {
      safeSendJson(clientWs, {
        type: 'error',
        message: getFriendlyErrorMessage(err),
      });
      cleanupSession();
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.close(1011, 'Failed to open live session');
      }
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Arushi server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
