import type { AiErrorInfo, AiProviderId } from '$lib/types/domain';

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiRequestConfig {
  providerId: AiProviderId;
  baseUrl?: string;
  model: string;
  apiKey?: string;
}

export interface AiStreamChunk {
  deltaText: string;
  deltaReasoning?: string;
  done?: boolean;
}

export interface AiProviderAdapter {
  readonly id: AiProviderId;
  readonly label: string;
  readonly defaultBaseUrl?: string;
  readonly defaultModel: string;
  readonly requiresApiKey: boolean;
  readonly sendsDataExternally: boolean;

  streamChat(
    config: AiRequestConfig,
    messages: AiChatMessage[],
    signal: AbortSignal,
  ): AsyncIterable<AiStreamChunk>;
}

export interface BrowserModelDescriptor {
  id: string;
  label: string;
  approxSizeMb: number;
  backendNote: string;
}

export class AiAdapterError extends Error {
  readonly info: AiErrorInfo;

  constructor(info: AiErrorInfo) {
    super(info.message);
    this.name = 'AiAdapterError';
    this.info = info;
  }
}
