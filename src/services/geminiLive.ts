import { GoogleGenAI, Modality, Type, EndSensitivity, type LiveServerMessage, type Session, type FunctionDeclaration } from '@google/genai';

export type LiveVoiceName = 'Puck' | 'Aoede' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export type LiveConnectionState = 'idle' | 'connecting' | 'connected' | 'error';

export interface LiveToolCallRequest {
  id: string;
  name: string;
  args: Record<string, any>;
}

export interface GeminiLiveCallbacks {
  onStateChange?: (state: LiveConnectionState, detail?: string) => void;
  onSpeakingChange?: (speaking: boolean) => void;
  onMicVolume?: (volume: number) => void;
  onUserTranscript?: (text: string, isFinal?: boolean) => void;
  onModelTranscript?: (text: string, isFinal?: boolean) => void;
  onTurnComplete?: (userText: string, modelText: string) => void;
  onToolCall?: (call: LiveToolCallRequest) => Promise<Record<string, any>>;
  onError?: (message: string) => void;
}

export interface GeminiLiveOptions {
  apiKey: string;
  voiceName?: LiveVoiceName;
  systemInstruction?: string;
  tools?: FunctionDeclaration[];
  muted?: boolean;
  callbacks?: GeminiLiveCallbacks;
}

const FALLBACK_LIVE_MODELS = [
  'gemini-2.5-flash-native-audio-preview-12-2025',
  'gemini-2.5-flash-native-audio-preview-09-2025',
  'gemini-2.5-flash-native-audio-latest',
  'gemini-live-2.5-flash-preview',
  'gemini-2.0-flash-live-001',
];

const CACHED_LIVE_MODEL_KEY = 'gemini_live_working_model_v1';

export const ASSISTANT_LIVE_TOOLS: FunctionDeclaration[] = [
  {
    name: 'search_residents',
    description:
      'Tra cứu thông tin nhân khẩu hoặc hộ gia đình trong cơ sở dữ liệu Tổ dân phố Quảng Giao theo họ tên, số CCCD, số điện thoại hoặc mã hộ.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Từ khóa tìm kiếm (họ tên, CCCD, số điện thoại hoặc mã hộ).'
        }
      },
      required: ['query']
    }
  },
  {
    name: 'navigate_tab',
    description:
      'Mở hoặc chuyển sang một mục/trang chức năng trong phần mềm quản lý Tổ dân phố Quảng Giao.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        tabId: {
          type: Type.STRING,
          description:
            'Mã trang cần mở: dashboard, households, residents, residents-temp, residents-changes, finance, ward-funds, treasurer, sponsors, elderly, ccb, party-cell, policy, map, security, healthcare, meetings, meetings-party, meetings-front, farmers-association, women-association, youth-union, ward-documents, documents, invitation-templates, regulations, complaints, environment.'
        }
      },
      required: ['tabId']
    }
  },
  {
    name: 'get_overview_stats',
    description:
      'Lấy số liệu tổng quan mới nhất của Tổ dân phố Quảng Giao gồm tổng số hộ, tổng số nhân khẩu, số tạm trú tạm vắng và số đảng viên.',
    parameters: {
      type: Type.OBJECT,
      properties: {}
    }
  },
  {
    name: 'save_memory',
    description:
      'Ghi nhớ một thông tin quan trọng, sở thích hoặc ghi chú mà người dùng yêu cầu trợ lý nhớ lâu dài.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        content: {
          type: Type.STRING,
          description: 'Nội dung ngắn gọn cần ghi nhớ.'
        },
        category: {
          type: Type.STRING,
          description: 'Phân loại: profile, task, note, community, hoặc preference.'
        }
      },
      required: ['content']
    }
  }
];

/**
 * Tự động tìm model hỗ trợ bidiGenerateContent (Live Native Audio) tương thích với API Key hiện tại.
 */
async function discoverLiveModels(apiKey: string): Promise<string[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`,
      { signal: controller.signal }
    );
    if (!res.ok) return FALLBACK_LIVE_MODELS;
    const data = await res.json();
    const models: Array<{ name: string; supportedGenerationMethods?: string[] }> = data?.models || [];
    const liveModels = models
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('bidiGenerateContent'))
      .map((m) => m.name.replace(/^models\//, ''));

    if (liveModels.length === 0) return FALLBACK_LIVE_MODELS;

    // Ưu tiên native-audio mới nhất trước
    liveModels.sort((a, b) => {
      const score = (name: string) => {
        let s = 0;
        if (name.includes('native-audio')) s += 100;
        if (name.includes('2.5')) s += 50;
        if (name.includes('12-2025') || name.includes('latest')) s += 20;
        if (name.includes('preview')) s += 5;
        return s;
      };
      return score(b) - score(a);
    });

    // Ghép thêm fallback để dự phòng
    const merged = [...liveModels];
    for (const fb of FALLBACK_LIVE_MODELS) {
      if (!merged.includes(fb)) merged.push(fb);
    }
    return merged;
  } catch {
    return FALLBACK_LIVE_MODELS;
  } finally {
    clearTimeout(timeoutId);
  }
}

function downsampleTo16kInt16(float32Data: Float32Array, inputSampleRate: number): Int16Array {
  const targetRate = 16000;
  if (inputSampleRate === targetRate) {
    const out = new Int16Array(float32Data.length);
    for (let i = 0; i < float32Data.length; i++) {
      const s = Math.max(-1, Math.min(1, float32Data[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputSampleRate / targetRate;
  const newLength = Math.floor(float32Data.length / ratio);
  const result = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < float32Data.length; i++) {
      accum += float32Data[i];
      count++;
    }
    const sample = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    result[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunkSize)));
  }
  return btoa(binary);
}

function base64ToFloat32Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

export class GeminiLiveClient {
  private session: Session | null = null;
  private mediaStream: MediaStream | null = null;
  private captureCtx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptNode: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;

  private playbackCtx: AudioContext | null = null;
  private playbackGain: GainNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextPlayTime = 0;

  private isConnected = false;
  private isDisconnecting = false;
  private isMuted = false;
  private isMicMuted = false;
  private isSpeaking = false;
  private callbacks: GeminiLiveCallbacks = {};

  private currentUserTurnText = '';
  private currentModelTurnText = '';
  private activeModelName = '';

  public get connected(): boolean {
    return this.isConnected;
  }

  public get modelName(): string {
    return this.activeModelName;
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.playbackGain && this.playbackCtx) {
      this.playbackGain.gain.setValueAtTime(muted ? 0 : 1, this.playbackCtx.currentTime);
    }
  }

  public setMicMuted(muted: boolean): void {
    this.isMicMuted = muted;
    if (muted) {
      this.callbacks.onMicVolume?.(0);
    }
  }

  public async connect(options: GeminiLiveOptions): Promise<void> {
    await this.disconnect();
    this.isDisconnecting = false;
    this.callbacks = options.callbacks || {};
    this.isMuted = Boolean(options.muted);
    this.currentUserTurnText = '';
    this.currentModelTurnText = '';

    const apiKey = options.apiKey?.trim();
    if (!apiKey) {
      const msg = 'Chưa có mã Google Gemini API Key. Vui lòng bấm biểu tượng ✨ để nhập mã API Key trước khi gọi Live.';
      this.callbacks.onStateChange?.('error', msg);
      this.callbacks.onError?.(msg);
      return;
    }

    this.callbacks.onStateChange?.('connecting', 'Đang xin quyền Micro & kết nối Gemini Live...');

    // 1. Xin quyền Micro ngay trong cử chỉ click của người dùng
    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });
    } catch (err: any) {
      const msg =
        err?.name === 'NotAllowedError'
          ? 'Trình duyệt đã chặn quyền Micro. Vui lòng cho phép sử dụng Micro rồi thử lại.'
          : `Không thể mở Micro: ${err?.message || err}`;
      this.callbacks.onStateChange?.('error', msg);
      this.callbacks.onError?.(msg);
      return;
    }

    // 2. Khởi tạo AudioContext phát âm thanh 24kHz
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.playbackCtx = new AudioCtx({ sampleRate: 24000 });
      if (this.playbackCtx.state === 'suspended') {
        await this.playbackCtx.resume();
      }
      this.playbackGain = this.playbackCtx.createGain();
      this.playbackGain.gain.value = this.isMuted ? 0 : 1;
      this.playbackGain.connect(this.playbackCtx.destination);
      this.nextPlayTime = 0;
    } catch (err: any) {
      await this.disconnect();
      const msg = `Không thể khởi tạo bộ phát âm thanh: ${err?.message || err}`;
      this.callbacks.onStateChange?.('error', msg);
      this.callbacks.onError?.(msg);
      return;
    }

    // 3. Ưu tiên dùng ngay model Live đã chạy tốt (bỏ qua bước gọi ListModels chậm ~1-2s)
    const ai = new GoogleGenAI({ apiKey });
    const cachedModel = typeof window !== 'undefined' ? localStorage.getItem(CACHED_LIVE_MODEL_KEY)?.trim() : '';
    const candidateModels = cachedModel
      ? [cachedModel, ...FALLBACK_LIVE_MODELS.filter((m) => m !== cachedModel)]
      : await discoverLiveModels(apiKey);
    const voiceName = options.voiceName || 'Puck';

    let lastConnectError = '';
    for (const model of candidateModels) {
      if (this.isDisconnecting) return;
      try {
        const connectedSession = await this.tryConnectModel(ai, model, voiceName, options, true);
        this.session = connectedSession;
        this.activeModelName = model;
        this.isConnected = true;
        if (typeof window !== 'undefined') localStorage.setItem(CACHED_LIVE_MODEL_KEY, model);
        break;
      } catch (err: any) {
        lastConnectError = err?.message || String(err);
        // Nếu model không hỗ trợ thinkingConfig/realtimeInputConfig -> thử lại chế độ tương thích
        if (!/API key|403|401|leaked|invalid/i.test(lastConnectError)) {
          try {
            const fallbackSession = await this.tryConnectModel(ai, model, voiceName, options, false);
            this.session = fallbackSession;
            this.activeModelName = model;
            this.isConnected = true;
            if (typeof window !== 'undefined') localStorage.setItem(CACHED_LIVE_MODEL_KEY, model);
            break;
          } catch (fbErr: any) {
            lastConnectError = fbErr?.message || String(fbErr);
          }
        }
        console.warn(`[GeminiLive] Không kết nối được model ${model}:`, lastConnectError);
        // Nếu lỗi API Key không hợp lệ thì dừng luôn không cần thử model khác
        if (/API key|403|401|leaked|invalid/i.test(lastConnectError)) {
          break;
        }
      }
    }

    if (!this.session || !this.isConnected) {
      await this.disconnect();
      const friendly = /leaked/i.test(lastConnectError)
        ? 'Mã Gemini API Key đã bị Google khóa (Leaked). Vui lòng bấm nút ✨ để thay mã API Key mới.'
        : /API key|403|401|invalid/i.test(lastConnectError)
        ? 'Mã Gemini API Key không hợp lệ hoặc hết hạn. Vui lòng kiểm tra lại tại nút ✨.'
        : `Không thể kết nối Gemini Live: ${lastConnectError || 'Vui lòng kiểm tra mạng Internet và API Key.'}`;
      this.callbacks.onStateChange?.('error', friendly);
      this.callbacks.onError?.(friendly);
      return;
    }

    // 4. Bắt đầu stream âm thanh từ Micro -> Gemini Live
    try {
      await this.startMicStreaming();
      this.callbacks.onStateChange?.('connected', `Đã kết nối trực tiếp (${this.activeModelName})`);
    } catch (err: any) {
      await this.disconnect();
      const msg = `Lỗi thu âm từ Micro: ${err?.message || err}`;
      this.callbacks.onStateChange?.('error', msg);
      this.callbacks.onError?.(msg);
    }
  }

  private tryConnectModel(
    ai: GoogleGenAI,
    model: string,
    voiceName: LiveVoiceName,
    options: GeminiLiveOptions,
    useLowLatencyConfig = true
  ): Promise<Session> {
    return new Promise((resolve, reject) => {
      let settled = false;
      let localSession: Session | null = null;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            localSession?.close();
          } catch {}
          reject(new Error(`Hết thời gian kết nối model ${model}`));
        }
      }, 10000);

      const liveConfig: Record<string, any> = {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName,
            },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction: options.systemInstruction
          ? { parts: [{ text: options.systemInstruction }] }
          : undefined,
        tools: options.tools && options.tools.length > 0 ? [{ functionDeclarations: options.tools }] : undefined,
      };

      if (useLowLatencyConfig) {
        // Tắt bước suy luận ngầm (thinkingBudget: 0) -> giảm 2-5 giây chờ mỗi lượt nói!
        liveConfig.thinkingConfig = { thinkingBudget: 0 };
        // Nhận diện kết thúc câu nói nhanh hơn (450ms thay vì ~1500ms mặc định)
        liveConfig.realtimeInputConfig = {
          automaticActivityDetection: {
            endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_HIGH,
            silenceDurationMs: 450,
          },
        };
      }

      ai.live
        .connect({
          model,
          config: liveConfig,
          callbacks: {
            onopen: () => {
              // Đợi setupComplete hoặc resolve ngay sau khi socket mở
            },
            onmessage: (message: LiveServerMessage) => {
              if (!settled && message.setupComplete) {
                settled = true;
                clearTimeout(timer);
                if (localSession) resolve(localSession);
              }
              this.handleServerMessage(message);
            },
            onerror: (err: ErrorEvent) => {
              const errMsg = err?.message || 'Lỗi kết nối WebSocket Gemini Live';
              if (!settled) {
                settled = true;
                clearTimeout(timer);
                reject(new Error(errMsg));
              } else if (!this.isDisconnecting) {
                this.callbacks.onError?.(errMsg);
              }
            },
            onclose: (ev: CloseEvent) => {
              const reason = ev?.reason || `Mã đóng kết nối ${ev?.code || 1000}`;
              if (!settled) {
                settled = true;
                clearTimeout(timer);
                reject(new Error(reason));
                return;
              }
              if (!this.isDisconnecting && this.isConnected) {
                this.isConnected = false;
                this.stopAllPlayback();
                this.stopMicStreaming();
                if (ev?.code !== 1000) {
                  this.callbacks.onStateChange?.('error', `Kết nối Live đã đóng: ${reason}`);
                  this.callbacks.onError?.(`Kết nối Live bị ngắt (${reason}). Bấm nút Live để kết nối lại.`);
                } else {
                  this.callbacks.onStateChange?.('idle');
                }
              }
            },
          },
        })
        .then((sess) => {
          localSession = sess;
          // Một số phiên bản không gửi setupComplete ngay lập tức, cho phép resolve nếu socket đã sẵn sàng
          setTimeout(() => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              resolve(sess);
            }
          }, 1500);
        })
        .catch((err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(err);
          }
        });
    });
  }

  private async startMicStreaming(): Promise<void> {
    if (!this.mediaStream) return;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    this.captureCtx = new AudioCtx({ sampleRate: 16000 });
    if (this.captureCtx.state === 'suspended') {
      await this.captureCtx.resume();
    }

    this.sourceNode = this.captureCtx.createMediaStreamSource(this.mediaStream);
    const inputRate = this.captureCtx.sampleRate;

    const processFloatChunk = (floatData: Float32Array) => {
      if (!this.isConnected || !this.session) return;
      if (this.isMicMuted) {
        this.callbacks.onMicVolume?.(0);
        return;
      }

      // Tính mức âm lượng micro để hiển thị sóng âm
      let sumSq = 0;
      for (let i = 0; i < floatData.length; i++) {
        sumSq += floatData[i] * floatData[i];
      }
      const rms = Math.sqrt(sumSq / Math.max(1, floatData.length));
      this.callbacks.onMicVolume?.(Math.min(1, rms * 6));

      const pcm16 = downsampleTo16kInt16(floatData, inputRate);
      if (pcm16.length === 0) return;

      try {
        this.session.sendRealtimeInput({
          audio: {
            data: int16ToBase64(pcm16),
            mimeType: 'audio/pcm;rate=16000',
          },
        });
      } catch (e) {
        console.warn('[GeminiLive] Lỗi gửi audio chunk:', e);
      }
    };

    // Ưu tiên AudioWorklet (hiệu năng cao, không giật UI), fallback ScriptProcessorNode nếu bị chặn
    let workletOk = false;
    if (this.captureCtx.audioWorklet && typeof Blob !== 'undefined') {
      try {
        const workletCode = `
          class PcmCaptureProcessor extends AudioWorkletProcessor {
            constructor() {
              super();
              this._buffer = new Float32Array(1024);
              this._offset = 0;
            }
            process(inputs) {
              const input = inputs[0];
              if (!input || !input[0]) return true;
              const channel = input[0];
              for (let i = 0; i < channel.length; i++) {
                this._buffer[this._offset++] = channel[i];
                if (this._offset >= this._buffer.length) {
                  this.port.postMessage(this._buffer.slice());
                  this._offset = 0;
                }
              }
              return true;
            }
          }
          registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
        `;
        const blob = new Blob([workletCode], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        try {
          await this.captureCtx.audioWorklet.addModule(url);
        } finally {
          URL.revokeObjectURL(url);
        }
        this.workletNode = new AudioWorkletNode(this.captureCtx, 'pcm-capture-processor');
        this.workletNode.port.onmessage = (e: MessageEvent) => {
          if (e.data instanceof Float32Array) {
            processFloatChunk(e.data);
          }
        };
        this.sourceNode.connect(this.workletNode);
        // Kết nối qua gain 0 để không phát ngược tiếng micro ra loa
        const silentGain = this.captureCtx.createGain();
        silentGain.gain.value = 0;
        this.workletNode.connect(silentGain);
        silentGain.connect(this.captureCtx.destination);
        workletOk = true;
      } catch (e) {
        console.warn('[GeminiLive] AudioWorklet fallback to ScriptProcessor:', e);
      }
    }

    if (!workletOk) {
      this.scriptNode = this.captureCtx.createScriptProcessor(2048, 1, 1);
      this.scriptNode.onaudioprocess = (ev) => {
        const data = ev.inputBuffer.getChannelData(0);
        processFloatChunk(new Float32Array(data));
      };
      this.sourceNode.connect(this.scriptNode);
      const silentGain = this.captureCtx.createGain();
      silentGain.gain.value = 0;
      this.scriptNode.connect(silentGain);
      silentGain.connect(this.captureCtx.destination);
    }
  }

  private stopMicStreaming(): void {
    try {
      this.workletNode?.disconnect();
    } catch {}
    this.workletNode = null;

    try {
      this.scriptNode?.disconnect();
    } catch {}
    this.scriptNode = null;

    try {
      this.sourceNode?.disconnect();
    } catch {}
    this.sourceNode = null;

    if (this.captureCtx) {
      try {
        this.captureCtx.close();
      } catch {}
      this.captureCtx = null;
    }

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      this.mediaStream = null;
    }
    this.callbacks.onMicVolume?.(0);
  }

  private handleServerMessage(message: LiveServerMessage): void {
    // 1. Xử lý Tool Calls (tra cứu cư dân, mở tab, lưu ký ức...)
    if (message.toolCall?.functionCalls && message.toolCall.functionCalls.length > 0) {
      this.handleToolCalls(message.toolCall.functionCalls);
    }

    const content = message.serverContent;
    if (!content) return;

    // 2. Ngắt lời tự nhiên (Barge-in): người dùng nói chen -> dừng ngay âm thanh đang phát
    if (content.interrupted) {
      this.stopAllPlayback();
      if (this.currentModelTurnText.trim()) {
        this.callbacks.onTurnComplete?.(this.currentUserTurnText.trim(), this.currentModelTurnText.trim());
      }
      this.currentUserTurnText = '';
      this.currentModelTurnText = '';
      return;
    }

    // 3. Phụ đề giọng nói người dùng
    if (content.inputTranscription?.text) {
      this.currentUserTurnText += content.inputTranscription.text;
      this.callbacks.onUserTranscript?.(this.currentUserTurnText.trim(), false);
    }

    // 4. Phụ đề giọng nói trợ lý
    if (content.outputTranscription?.text) {
      this.currentModelTurnText += content.outputTranscription.text;
      this.callbacks.onModelTranscript?.(this.currentModelTurnText.trim(), false);
    }

    // 5. Phát luồng âm thanh PCM 24kHz từ Gemini Live
    if (content.modelTurn?.parts) {
      for (const part of content.modelTurn.parts) {
        const inline = part.inlineData;
        if (inline?.data && inline?.mimeType?.startsWith('audio/pcm')) {
          const rateMatch = inline.mimeType.match(/rate=(\d+)/);
          const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
          this.enqueueAudioChunk(inline.data, sampleRate);
        }
      }
    }

    // 6. Kết thúc lượt nói
    if (content.turnComplete) {
      const uText = this.currentUserTurnText.trim();
      const mText = this.currentModelTurnText.trim();
      if (uText) this.callbacks.onUserTranscript?.(uText, true);
      if (mText) this.callbacks.onModelTranscript?.(mText, true);
      if (uText || mText) {
        this.callbacks.onTurnComplete?.(uText, mText);
      }
      this.currentUserTurnText = '';
      this.currentModelTurnText = '';
    }
  }

  private async handleToolCalls(
    functionCalls: Array<{ id?: string; name?: string; args?: Record<string, any> }>
  ): Promise<void> {
    if (!this.session || !this.callbacks.onToolCall) return;

    const responses: Array<{ id: string; name: string; response: Record<string, any> }> = [];
    for (const fc of functionCalls) {
      if (!fc.name || !fc.id) continue;
      try {
        const result = await this.callbacks.onToolCall({
          id: fc.id,
          name: fc.name,
          args: fc.args || {},
        });
        responses.push({
          id: fc.id,
          name: fc.name,
          response: result || { ok: true },
        });
      } catch (err: any) {
        responses.push({
          id: fc.id,
          name: fc.name,
          response: { error: err?.message || 'Lỗi thực thi công cụ' },
        });
      }
    }

    if (responses.length > 0 && this.session && this.isConnected) {
      try {
        this.session.sendToolResponse({ functionResponses: responses });
      } catch (e) {
        console.warn('[GeminiLive] Lỗi gửi toolResponse:', e);
      }
    }
  }

  private enqueueAudioChunk(base64Pcm: string, sampleRate: number): void {
    if (!this.playbackCtx || !this.playbackGain) return;
    if (this.playbackCtx.state === 'suspended') {
      this.playbackCtx.resume().catch(() => {});
    }

    const float32 = base64ToFloat32Pcm(base64Pcm);
    if (float32.length === 0) return;

    const audioBuffer = this.playbackCtx.createBuffer(1, float32.length, sampleRate);
    audioBuffer.copyToChannel(float32 as Float32Array<ArrayBuffer>, 0);

    const source = this.playbackCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.playbackGain);

    const now = this.playbackCtx.currentTime;
    const startTime = Math.max(now + 0.015, this.nextPlayTime);
    this.nextPlayTime = startTime + audioBuffer.duration;

    this.activeSources.add(source);
    if (!this.isSpeaking) {
      this.isSpeaking = true;
      this.callbacks.onSpeakingChange?.(true);
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && this.isSpeaking) {
        this.isSpeaking = false;
        this.callbacks.onSpeakingChange?.(false);
      }
    };

    try {
      source.start(startTime);
    } catch (e) {
      this.activeSources.delete(source);
    }
  }

  public stopAllPlayback(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {}
    }
    this.activeSources.clear();
    this.nextPlayTime = 0;
    if (this.isSpeaking) {
      this.isSpeaking = false;
      this.callbacks.onSpeakingChange?.(false);
    }
  }

  /**
   * Gửi tin nhắn chữ ngay trong phiên Live đang mở (AI sẽ đáp lại bằng giọng nói Live luôn).
   */
  public sendText(text: string): boolean {
    if (!this.session || !this.isConnected || !text.trim()) return false;
    try {
      this.stopAllPlayback();
      this.session.sendClientContent({
        turns: [{ role: 'user', parts: [{ text: text.trim() }] }],
        turnComplete: true,
      });
      return true;
    } catch (e) {
      console.warn('[GeminiLive] Lỗi gửi text:', e);
      return false;
    }
  }

  public async disconnect(): Promise<void> {
    this.isDisconnecting = true;
    this.isConnected = false;
    this.stopAllPlayback();
    this.stopMicStreaming();

    if (this.session) {
      try {
        this.session.close();
      } catch {}
      this.session = null;
    }

    if (this.playbackCtx) {
      try {
        await this.playbackCtx.close();
      } catch {}
      this.playbackCtx = null;
      this.playbackGain = null;
    }

    this.callbacks.onStateChange?.('idle');
    this.isDisconnecting = false;
  }
}
