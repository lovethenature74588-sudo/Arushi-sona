import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ActionLogEntry,
  AssistantSettings,
  AssistantToolName,
  ContactCandidate,
  LiveBridgeMessage,
  PendingCallConfirmation,
  SessionStatus,
  TranscriptEntry,
} from '../types/assistant';
import {
  executeAssistantTool,
  executeDirectDialOrLink,
  formatPhoneForDisplay,
} from '../services/toolExecutor';

function float32ToBase64Pcm16(float32: Float32Array, sourceRate: number, targetRate = 16000): string {
  let samples = float32;
  if (sourceRate !== targetRate && sourceRate > 0) {
    const ratio = sourceRate / targetRate;
    const newLength = Math.max(1, Math.round(float32.length / ratio));
    const resampled = new Float32Array(newLength);
    for (let i = 0; i < newLength; i++) {
      const idx = i * ratio;
      const idxLow = Math.floor(idx);
      const idxHigh = Math.min(float32.length - 1, idxLow + 1);
      const frac = idx - idxLow;
      resampled[i] = float32[idxLow] * (1 - frac) + float32[idxHigh] * frac;
    }
    samples = resampled;
  }

  const pcm16 = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    pcm16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }

  const bytes = new Uint8Array(pcm16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const float32 = new Float32Array(new ArrayBuffer(sampleCount * 4));
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true); // little-endian
    float32[i] = int16 / 32768;
  }
  return float32;
}

function computeRms(data: Float32Array): number {
  if (!data.length) return 0;
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    sum += data[i] * data[i];
  }
  return Math.min(1, Math.sqrt(sum / data.length) * 3.2);
}

export function useArushiLive(settings: AssistantSettings) {
  const [status, setStatus] = useState<SessionStatus>('idle');
  const [isMuted, setIsMuted] = useState(false);
  const [micAvailable, setMicAvailable] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [micNotice, setMicNotice] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [actions, setActions] = useState<ActionLogEntry[]>([]);
  const [pendingCall, setPendingCall] = useState<PendingCallConfirmation | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);

  const settingsRef = useRef<AssistantSettings>(settings);
  const isMutedRef = useRef(isMuted);
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorNodeRef = useRef<ScriptProcessorNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef(0);
  const activeRoleRef = useRef<'user' | 'assistant' | null>(null);
  const isSpeakingRef = useRef(false);
  const sessionActiveRef = useRef(false);
  const levelDecayTimerRef = useRef<number | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  const stopPlaybackQueue = useCallback(() => {
    for (const node of activeSourcesRef.current) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    isSpeakingRef.current = false;
  }, []);

  const scheduleAudioChunk = useCallback((base64Pcm: string) => {
    let ctx = outputCtxRef.current;
    if (!ctx || ctx.state === 'closed') {
      ctx = new AudioContext({ sampleRate: 24000 });
      outputCtxRef.current = ctx;
      nextStartTimeRef.current = ctx.currentTime;
    }

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const samples = base64Pcm16ToFloat32(base64Pcm);
    if (!samples.length) return;

    const rms = computeRms(samples);
    if (rms > 0.02) {
      setAudioLevel(rms);
    }

    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.copyToChannel(samples, 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startTime = Math.max(ctx.currentTime + 0.015, nextStartTimeRef.current);
    nextStartTimeRef.current = startTime + buffer.duration;

    activeSourcesRef.current.add(source);
    isSpeakingRef.current = true;
    setStatus('speaking');

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0 && sessionActiveRef.current) {
        isSpeakingRef.current = false;
        setStatus('listening');
        setAudioLevel(0);
      }
    };

    try {
      source.start(startTime);
    } catch {
      activeSourcesRef.current.delete(source);
    }
  }, []);

  const appendTranscript = useCallback((role: 'user' | 'assistant', chunk: string) => {
    const clean = chunk;
    if (!clean) return;

    setTranscripts((prev) => {
      if (activeRoleRef.current === role && prev.length > 0 && prev[prev.length - 1].role === role) {
        const updated = [...prev];
        const last = updated[updated.length - 1];
        updated[updated.length - 1] = {
          ...last,
          text: `${last.text}${clean}`,
          streaming: true,
        };
        return updated;
      }

      activeRoleRef.current = role;
      const trimmedPrev = prev.map((item) => (item.streaming ? { ...item, streaming: false } : item));
      return [
        ...trimmedPrev.slice(-49),
        {
          id: `${role}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          role,
          text: clean.trimStart(),
          timestamp: Date.now(),
          streaming: true,
        },
      ];
    });
  }, []);

  const finalizeTranscript = useCallback(() => {
    activeRoleRef.current = null;
    setTranscripts((prev) => prev.map((item) => (item.streaming ? { ...item, streaming: false } : item)));
  }, []);

  const handleToolCall = useCallback(
    async (callId: string, name: string, args: Record<string, unknown>) => {
      const toolName = name as AssistantToolName;
      if (sessionActiveRef.current) {
        setStatus('executing');
      }

      const result = await executeAssistantTool(toolName, args, {
        settings: settingsRef.current,
        onRequestConfirmation: (req) => {
          setPendingCall({
            id: `confirm_${Date.now()}`,
            callId,
            contactName: req.contactName,
            phoneNumber: req.phoneNumber,
            formattedNumber: req.formattedNumber,
            source: req.source,
            candidates: req.candidates,
            reason: req.reason,
          });
        },
      });

      const logEntry: ActionLogEntry = {
        id: `action_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        callId,
        toolName,
        args,
        platform: result.platform,
        outcome: result.outcome,
        summary: result.summary,
        detail: result.detail,
        fallbackUrl: result.fallbackUrl,
        fallbackLabel: result.fallbackLabel,
        externalProtocol: result.externalProtocol,
        timestamp: Date.now(),
        candidates: result.candidates,
      };

      setActions((prev) => [logEntry, ...prev].slice(0, 30));

      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'tool_response',
            callId,
            name: toolName,
            response: result.responsePayload,
          })
        );
      }

      if (sessionActiveRef.current && !isSpeakingRef.current) {
        setStatus('listening');
      }
    },
    []
  );

  const stopSession = useCallback(() => {
    sessionActiveRef.current = false;
    stopPlaybackQueue();
    finalizeTranscript();

    if (levelDecayTimerRef.current !== null) {
      window.clearInterval(levelDecayTimerRef.current);
      levelDecayTimerRef.current = null;
    }

    if (processorNodeRef.current) {
      try {
        processorNodeRef.current.disconnect();
        processorNodeRef.current.onaudioprocess = null;
      } catch {
        // Ignore
      }
      processorNodeRef.current = null;
    }

    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      sourceNodeRef.current = null;
    }

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }

    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      const sock = wsRef.current;
      wsRef.current = null;
      try {
        sock.close(1000, 'User ended session');
      } catch {
        // Ignore
      }
    }

    setAudioLevel(0);
    setIsMuted(false);
    setMicAvailable(true);
    setMicNotice(null);
    setStatus('idle');
  }, [finalizeTranscript, stopPlaybackQueue]);

  const startSession = useCallback(async (options?: { skipMic?: boolean }) => {
    if (sessionActiveRef.current) return;
    setErrorMessage(null);
    setMicNotice(null);
    setStatus('connecting');

    let stream: MediaStream | null = null;
    let hasMic = false;

    if (!options?.skipMic) {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new DOMException('Microphone API unavailable in this browser.', 'NotSupportedError');
        }
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        hasMic = true;
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          let isInFrame = false;
          try {
            isInFrame = window.self !== window.top;
          } catch {
            isInFrame = true;
          }

          let permState: PermissionState | null = null;
          try {
            if (navigator.permissions?.query) {
              const statusObj = await navigator.permissions.query({
                name: 'microphone' as PermissionName,
              });
              permState = statusObj.state;
            }
          } catch {
            permState = null;
          }

          if (isInFrame && permState !== 'denied') {
            setMicNotice(
              'This embedded preview frame is blocking microphone access. Click "Open in new tab" below to use voice normally, or keep typing here and hear Arushi reply.'
            );
          } else if (permState === 'denied') {
            setMicNotice(
              'Microphone permission is blocked in your browser site settings. Click the lock/settings icon in the address bar, set Microphone to Allow, reload, and tap Retry mic. You can still type below and hear Arushi reply.'
            );
          } else {
            setMicNotice(
              'Microphone access was blocked or dismissed. Allow microphone permission in your browser site settings (or click "Open in new tab") and tap Retry mic. You can still type below and hear Arushi reply.'
            );
          }
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setMicNotice(
            'No microphone was detected on this device. Connect a mic and tap Retry mic, or type below to talk with Arushi.'
          );
        } else if (name === 'NotReadableError' || name === 'TrackStartError') {
          setMicNotice(
            'Your microphone is busy in another app. Close the other app and tap Retry mic, or type below.'
          );
        } else {
          setMicNotice(
            'Microphone is unavailable right now. You can still type commands below and hear Arushi respond.'
          );
        }
      }
    } else {
      setMicNotice(
        'Connected without microphone. Type commands below and Arushi will still respond with live voice.'
      );
    }

    mediaStreamRef.current = stream;
    setMicAvailable(hasMic);

    try {
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;
      if (outputCtx.state === 'suspended') {
        await outputCtx.resume();
      }

      let inputCtx: AudioContext | null = null;
      if (hasMic && stream) {
        inputCtx = new AudioContext({ sampleRate: 16000 });
        inputCtxRef.current = inputCtx;
        if (inputCtx.state === 'suspended') {
          await inputCtx.resume();
        }
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        sessionActiveRef.current = true;

        if (hasMic && stream && inputCtx) {
          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          sourceNodeRef.current = source;
          processorNodeRef.current = processor;

          processor.onaudioprocess = (event) => {
            if (!sessionActiveRef.current || isMutedRef.current) return;
            const sock = wsRef.current;
            if (!sock || sock.readyState !== WebSocket.OPEN) return;

            const inputData = event.inputBuffer.getChannelData(0);
            if (!isSpeakingRef.current) {
              setAudioLevel(computeRms(inputData));
            }
            const base64 = float32ToBase64Pcm16(inputData, inputCtx.sampleRate, 16000);
            try {
              sock.send(JSON.stringify({ type: 'audio', data: base64 }));
            } catch {
              // Ignore closed socket
            }
          };

          // Route through a silent gain node so the mic never feeds back into speakers
          const silentGain = inputCtx.createGain();
          silentGain.gain.value = 0;
          source.connect(processor);
          processor.connect(silentGain);
          silentGain.connect(inputCtx.destination);
        }
      };

      ws.onmessage = (event) => {
        let msg: LiveBridgeMessage;
        try {
          msg = JSON.parse(event.data) as LiveBridgeMessage;
        } catch {
          return;
        }

        switch (msg.type) {
          case 'ready':
            setStatus('listening');
            break;
          case 'audio':
            if (msg.data) {
              scheduleAudioChunk(msg.data);
            }
            break;
          case 'input_transcript':
            if (msg.text) {
              appendTranscript('user', msg.text);
            }
            break;
          case 'output_transcript':
            if (msg.text) {
              appendTranscript('assistant', msg.text);
            }
            break;
          case 'interrupted':
            stopPlaybackQueue();
            finalizeTranscript();
            if (sessionActiveRef.current) {
              setStatus('interrupted');
              window.setTimeout(() => {
                if (sessionActiveRef.current && !isSpeakingRef.current) {
                  setStatus('listening');
                }
              }, 600);
            }
            break;
          case 'turn_complete':
            finalizeTranscript();
            break;
          case 'tool_call':
            if (msg.callId && msg.name) {
              handleToolCall(msg.callId, msg.name, msg.args || {});
            }
            break;
          case 'error':
            setErrorMessage(msg.message || 'Voice session encountered an error.');
            setStatus('error');
            break;
          case 'closed':
            if (sessionActiveRef.current) {
              stopSession();
            }
            break;
          default:
            break;
        }
      };

      ws.onerror = () => {
        if (sessionActiveRef.current) {
          setErrorMessage('Connection to the voice server was interrupted.');
          setStatus('error');
        }
      };

      ws.onclose = () => {
        if (sessionActiveRef.current) {
          stopSession();
        }
      };
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to initialize audio session.');
      stopSession();
      setStatus('error');
    }
  }, [appendTranscript, finalizeTranscript, handleToolCall, scheduleAudioChunk, stopPlaybackQueue, stopSession]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (next && !isSpeakingRef.current) {
        setAudioLevel(0);
      }
      return next;
    });
  }, []);

  const interruptAssistant = useCallback(() => {
    stopPlaybackQueue();
    finalizeTranscript();
    if (sessionActiveRef.current) {
      setStatus('listening');
    }
    setAudioLevel(0);
  }, [finalizeTranscript, stopPlaybackQueue]);

  const sendTextCommand = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return false;
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        return false;
      }

      // Stop current audio if user submits a new command while Arushi is speaking
      if (isSpeakingRef.current) {
        stopPlaybackQueue();
      }
      finalizeTranscript();
      appendTranscript('user', trimmed);
      finalizeTranscript();

      ws.send(JSON.stringify({ type: 'text', text: trimmed }));
      return true;
    },
    [appendTranscript, finalizeTranscript, stopPlaybackQueue]
  );

  const confirmPendingCall = useCallback(
    async (candidate?: ContactCandidate) => {
      if (!pendingCall) return;
      const phone = candidate ? candidate.phoneNumber : pendingCall.phoneNumber;
      const name = candidate ? candidate.name : pendingCall.contactName;
      setPendingCall(null);

      const result = await executeDirectDialOrLink(phone, name);
      const entry: ActionLogEntry = {
        id: `action_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        callId: pendingCall.callId,
        toolName: pendingCall.source,
        args: { phoneNumber: phone, contactName: name },
        platform: result.platform,
        outcome: result.outcome,
        summary: result.summary,
        detail: result.detail,
        fallbackUrl: result.fallbackUrl,
        fallbackLabel: result.fallbackLabel,
        externalProtocol: result.externalProtocol,
        timestamp: Date.now(),
      };
      setActions((prev) => [entry, ...prev].slice(0, 30));

      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        const display = formatPhoneForDisplay(phone);
        ws.send(
          JSON.stringify({
            type: 'text',
            text: result.executed
              ? `[Device Action Result] User confirmed and call was started to ${name || display}.`
              : `[Device Action Result] User confirmed; opened phone dialer for ${name || display} (${result.outcome}).`,
          })
        );
      }
    },
    [pendingCall]
  );

  const cancelPendingCall = useCallback(() => {
    if (!pendingCall) return;
    const label = pendingCall.contactName || pendingCall.formattedNumber || 'call';
    const entry: ActionLogEntry = {
      id: `action_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      callId: pendingCall.callId,
      toolName: pendingCall.source,
      args: { contactName: pendingCall.contactName, phoneNumber: pendingCall.phoneNumber },
      platform: 'web_browser',
      outcome: 'cancelled',
      summary: `Cancelled call to ${label}`,
      detail: 'No phone call or dialer action was executed.',
      timestamp: Date.now(),
    };
    setActions((prev) => [entry, ...prev].slice(0, 30));
    setPendingCall(null);
  }, [pendingCall]);

  const clearTranscripts = useCallback(() => {
    activeRoleRef.current = null;
    setTranscripts([]);
  }, []);

  const clearActions = useCallback(() => {
    setActions([]);
  }, []);

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, [stopSession]);

  const retryMicrophone = useCallback(async () => {
    stopSession();
    // Keep startSession inside the same user gesture so browsers allow getUserMedia prompts.
    await startSession({ skipMic: false });
  }, [startSession, stopSession]);

  return {
    status,
    isActive: sessionActiveRef.current || status === 'connecting' || status === 'listening' || status === 'speaking' || status === 'executing' || status === 'interrupted',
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
  };
}
