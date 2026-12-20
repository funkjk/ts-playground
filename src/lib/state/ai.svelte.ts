import {
  createId,
  type AgentSkill,
  type AiContextSelection,
  type AiMessage,
  type AiProviderConfig,
  type AiProviderId,
  type EditorUndoEntry,
  type SecretFinding,
  type SecretStorageMode,
} from '$lib/types/domain';
import type { AiChatMessage, AiProviderAdapter } from '$lib/ai/types';
import { classifyAiError } from '$lib/ai/errors';
import { buildResponseLanguageInstruction } from '$lib/ai/language';
import { geminiAdapter } from '$lib/ai/providers/gemini';
import { openaiAdapter } from '$lib/ai/providers/openai';
import { anthropicAdapter } from '$lib/ai/providers/anthropic';
import { openaiCompatibleAdapter } from '$lib/ai/providers/openai-compatible';
import { browserLocalAdapter, browserLocalLlm } from '$lib/ai/providers/browser-local';
import { extractCodePatches } from '$lib/ai/patch-extractor';
import {
  buildSystemPromptWithSkills,
  discoverWorkspaceSkills,
  mergeSkillsWithPrecedence,
} from '$lib/ai/skills/registry';
import { extractInvokedSkillNames, parseSkillMarkdown } from '$lib/ai/skills/parser';
import { deleteSecret, loadSecret, saveSecret } from '$lib/storage/secrets';
import { deleteStoredSkill, listStoredSkills, putStoredSkill } from '$lib/storage/db';
import { uiState } from './ui.svelte';
import { workspaceState } from './workspace.svelte';
import { executionState } from './execution.svelte';

export const AI_ADAPTERS: Record<AiProviderId, AiProviderAdapter> = {
  gemini: geminiAdapter,
  openai: openaiAdapter,
  anthropic: anthropicAdapter,
  'openai-compatible': openaiCompatibleAdapter,
  'browser-local': browserLocalAdapter,
};

const BASE_SYSTEM_PROMPT = `You are an expert TypeScript, WebAssembly, and modern frontend assistant inside ts-playground (a 100% browser-based sandbox using esm.sh for npm packages).
- Keep explanations concise and actionable.
- When proposing code fixes, return a fenced TypeScript/TSX/Vue/Svelte code block with the complete updated file content so the user can preview the diff and apply it in one click.
- Never assume Node.js server APIs like fs or child_process.`;

export interface PendingSecretConfirmation {
  promptText: string;
  explicitSkills: string[];
  findings: SecretFinding[];
  maskedCodeByFile: Record<string, string>;
}

class AiState {
  config = $state<AiProviderConfig>({
    providerId: uiState.prefs.ai.providerId,
    baseUrl: uiState.prefs.ai.baseUrl,
    model: uiState.prefs.ai.model,
    secretStorageMode: uiState.prefs.ai.secretStorageMode,
    browserModelStatus: 'not_downloaded',
    browserModelProgress: 0,
    browserModelCachedBytes: 0,
  });

  apiKey = $state<string>(loadSecret(`ai:${uiState.prefs.ai.providerId}`));
  autoApply = $state<boolean>(uiState.prefs.ai.autoApply);
  responseLanguage = $state<string>(uiState.prefs.ai.responseLanguage || 'auto');
  browserModelStatusText = $state<string>('');

  contextSelection = $state<AiContextSelection>({
    includeCode: true,
    includeConsole: true,
    includeImports: true,
  });

  messages = $state<AiMessage[]>([]);
  userSkills = $state<AgentSkill[]>([]);
  isStreaming = $state(false);
  pendingSecretGuard = $state<PendingSecretConfirmation | null>(null);

  private abortController: AbortController | null = null;
  private downloadAbortController: AbortController | null = null;

  get activeAdapter(): AiProviderAdapter {
    return AI_ADAPTERS[this.config.providerId];
  }

  get targetLabel(): string {
    if (!this.activeAdapter.sendsDataExternally) {
      return `Browser Local (${this.config.model.split('/').pop() ?? this.config.model}) · No External Send`;
    }
    return `${this.activeAdapter.label.split(' ')[0]} · ${this.config.model}`;
  }

  get discoveredWorkspace() {
    return discoverWorkspaceSkills(workspaceState.current.files);
  }

  get allSkills(): AgentSkill[] {
    return mergeSkillsWithPrecedence({
      userSkills: this.userSkills,
      workspaceSkills: this.discoveredWorkspace.skills,
    });
  }

  async init(): Promise<void> {
    this.userSkills = await listStoredSkills();
    await this.refreshBrowserCacheSummary();
  }

  selectProvider(providerId: AiProviderId): void {
    const adapter = AI_ADAPTERS[providerId];
    this.config.providerId = providerId;
    this.config.baseUrl = adapter.defaultBaseUrl ?? '';
    this.config.model = adapter.defaultModel;
    this.apiKey = loadSecret(`ai:${providerId}`);
    if (providerId === 'browser-local') {
      this.config.browserModelStatus = browserLocalLlm.isModelReady(this.config.model)
        ? 'ready'
        : 'not_downloaded';
      void this.refreshBrowserCacheSummary();
    }
    this.persistConfig();
  }

  updateConfig(patch: Partial<AiProviderConfig>, nextApiKey?: string): void {
    Object.assign(this.config, patch);
    if (nextApiKey !== undefined) {
      this.apiKey = nextApiKey;
      saveSecret(`ai:${this.config.providerId}`, nextApiKey, this.config.secretStorageMode);
    } else if (patch.secretStorageMode) {
      saveSecret(`ai:${this.config.providerId}`, this.apiKey, patch.secretStorageMode);
    }
    this.persistConfig();
  }

  clearApiKey(): void {
    this.apiKey = '';
    deleteSecret(`ai:${this.config.providerId}`);
  }

  setAutoApply(enabled: boolean): void {
    this.autoApply = enabled;
    this.persistConfig();
  }

  setResponseLanguage(language: string): void {
    this.responseLanguage = language.trim() || 'auto';
    this.persistConfig();
  }

  async refreshBrowserCacheSummary(): Promise<void> {
    const summary = await browserLocalLlm.getCacheSummary();
    this.config.browserModelCachedBytes = summary.approxBytes;
  }

  async downloadBrowserModel(modelId = this.config.model): Promise<void> {
    this.cancelBrowserModelDownload();
    this.config.model = modelId;
    this.config.browserModelStatus = 'downloading';
    this.config.browserModelProgress = 0;
    this.browserModelStatusText = 'Initializing download...';
    this.persistConfig();

    const ctrl = new AbortController();
    this.downloadAbortController = ctrl;

    try {
      const { device } = await browserLocalLlm.loadModel(
        modelId,
        (pct, statusText) => {
          this.config.browserModelProgress = pct;
          this.browserModelStatusText = statusText;
        },
        ctrl.signal,
      );
      this.config.browserModelStatus = 'ready';
      this.config.browserModelProgress = 100;
      this.browserModelStatusText = `Ready (${device.toUpperCase()})`;
      await this.refreshBrowserCacheSummary();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        this.config.browserModelStatus = 'not_downloaded';
        this.config.browserModelProgress = 0;
        this.browserModelStatusText = 'Download cancelled.';
      } else {
        this.config.browserModelStatus = 'error';
        this.browserModelStatusText = err instanceof Error ? err.message : String(err);
      }
    } finally {
      this.downloadAbortController = null;
    }
  }

  cancelBrowserModelDownload(): void {
    this.downloadAbortController?.abort();
    this.downloadAbortController = null;
  }

  async clearBrowserModelCache(): Promise<void> {
    await browserLocalLlm.clearModelCache();
    this.config.browserModelStatus = 'not_downloaded';
    this.config.browserModelProgress = 0;
    this.config.browserModelCachedBytes = 0;
    this.browserModelStatusText = 'Cache cleared.';
  }

  async saveUserSkillFromMarkdown(rawMarkdown: string): Promise<AgentSkill> {
    const parsed = parseSkillMarkdown(rawMarkdown, 'user');
    await putStoredSkill(parsed);
    this.userSkills = await listStoredSkills();
    return parsed;
  }

  async toggleUserSkill(id: string, enabled: boolean): Promise<void> {
    const existing = this.userSkills.find((s) => s.id === id);
    if (!existing) return;
    existing.enabled = enabled;
    await putStoredSkill(existing);
    this.userSkills = await listStoredSkills();
  }

  async removeUserSkill(id: string): Promise<void> {
    await deleteStoredSkill(id);
    this.userSkills = await listStoredSkills();
  }

  async sendMessage(
    promptText: string,
    options?: {
      explicitSkills?: string[];
      overrideFiles?: Record<string, string>;
      bypassSecretCheck?: boolean;
      detectedPackages?: string[];
      secretScanner?: (files: Record<string, string>) => Promise<{
        findings: SecretFinding[];
        maskedFiles: Record<string, string>;
      }>;
      onAutoApplied?: (info: { appliedPaths: string[]; entry: EditorUndoEntry }) => void;
    },
  ): Promise<void> {
    const trimmed = promptText.trim();
    if (!trimmed || this.isStreaming) return;

    const filesToAttach = options?.overrideFiles ?? workspaceState.plainFilesMap;

    // Run Secret Leak Guard before sending code to external AI providers
    if (
      !options?.bypassSecretCheck &&
      this.contextSelection.includeCode &&
      this.activeAdapter.sendsDataExternally &&
      options?.secretScanner
    ) {
      const scan = await options.secretScanner(filesToAttach);
      if (scan.findings.length > 0) {
        this.pendingSecretGuard = {
          promptText: trimmed,
          explicitSkills: options.explicitSkills ?? [],
          findings: scan.findings,
          maskedCodeByFile: scan.maskedFiles,
        };
        return;
      }
    }

    const enabledNames = new Set(this.allSkills.filter((s) => s.enabled).map((s) => s.name));
    const slashSkills = extractInvokedSkillNames(trimmed, enabledNames);
    const activeSkills = Array.from(new Set([...(options?.explicitSkills ?? []), ...slashSkills]));

    const systemPrompt = buildSystemPromptWithSkills({
      basePrompt: `${BASE_SYSTEM_PROMPT}\n${buildResponseLanguageInstruction(this.responseLanguage)}`,
      agentsMd: this.discoveredWorkspace.agentsMd,
      availableSkills: this.allSkills,
      invokedSkillNames: activeSkills,
    });

    const contextBlocks: string[] = [];
    if (this.contextSelection.includeCode) {
      const activePath = workspaceState.activeFile;
      const entries = Object.entries(filesToAttach);
      const formatted = entries
        .map(([p, content]) => `### File: ${p}${p === activePath ? ' (active)' : ''}\n\`\`\`\n${content}\n\`\`\``)
        .join('\n\n');
      contextBlocks.push(`## Current Workspace Code\n${formatted}`);
    }
    if (this.contextSelection.includeConsole) {
      contextBlocks.push(`## Console Output & Errors\n\`\`\`text\n${executionState.formattedConsoleForAi}\n\`\`\``);
    }
    if (this.contextSelection.includeImports && (options?.detectedPackages?.length ?? 0) > 0) {
      contextBlocks.push(`## Detected npm Packages\n${options!.detectedPackages!.join(', ')}`);
    }

    const userContent =
      contextBlocks.length > 0 ? `${trimmed}\n\n---\n${contextBlocks.join('\n\n')}` : trimmed;

    const userMsg: AiMessage = {
      id: createId('msg'),
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
      streaming: false,
      targetLabel: this.targetLabel,
      attachedContext: { ...this.contextSelection },
      activeSkillNames: activeSkills,
      patches: [],
    };

    const assistantId = createId('msg');
    const assistantMsg: AiMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      reasoning: '',
      createdAt: new Date().toISOString(),
      streaming: true,
      targetLabel: this.targetLabel,
      retryPrompt: trimmed,
      retryExplicitSkills: options?.explicitSkills ?? [],
      patches: [],
    };

    this.messages = [...this.messages, userMsg, assistantMsg];
    const getReactiveAssistant = (): AiMessage | undefined =>
      this.messages.find((m) => m.id === assistantId);

    this.isStreaming = true;
    const ctrl = new AbortController();
    this.abortController = ctrl;

    const payloadMessages: AiChatMessage[] = [
      { role: 'system', content: systemPrompt },
      ...this.messages
        .slice(0, -2)
        .filter((m) => !m.error)
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: userContent },
    ];

    try {
      const stream = this.activeAdapter.streamChat(
        {
          providerId: this.config.providerId,
          baseUrl: this.config.baseUrl,
          model: this.config.model,
          apiKey: this.apiKey,
        },
        payloadMessages,
        ctrl.signal,
      );

      for await (const chunk of stream) {
        const reactiveMsg = getReactiveAssistant();
        if (!reactiveMsg) break;
        if (chunk.deltaReasoning) {
          reactiveMsg.reasoning = (reactiveMsg.reasoning ?? '') + chunk.deltaReasoning;
        }
        if (chunk.deltaText) {
          reactiveMsg.content += chunk.deltaText;
        }
      }

      const reactiveMsg = getReactiveAssistant();
      if (reactiveMsg) {
        reactiveMsg.patches = extractCodePatches(reactiveMsg.content, workspaceState.activeFile);
        if (this.autoApply && reactiveMsg.patches.length > 0 && !reactiveMsg.error) {
          const applied = workspaceState.applyAiPatches(reactiveMsg.patches);
          for (const patch of reactiveMsg.patches) {
            patch.applied = true;
          }
          options?.onAutoApplied?.(applied);
        }
      }
    } catch (err) {
      const reactiveMsg = getReactiveAssistant();
      if (reactiveMsg) {
        reactiveMsg.error = classifyAiError(err, this.config.providerId, this.config.baseUrl);
      }
    } finally {
      const reactiveMsg = getReactiveAssistant();
      if (reactiveMsg) {
        reactiveMsg.streaming = false;
      }
      this.isStreaming = false;
      this.abortController = null;
    }
  }

  async retryMessage(
    assistantMessageId: string,
    options?: {
      detectedPackages?: string[];
      secretScanner?: (files: Record<string, string>) => Promise<{
        findings: SecretFinding[];
        maskedFiles: Record<string, string>;
      }>;
      onAutoApplied?: (info: { appliedPaths: string[]; entry: EditorUndoEntry }) => void;
    },
  ): Promise<void> {
    if (this.isStreaming) return;
    const idx = this.messages.findIndex((m) => m.id === assistantMessageId);
    if (idx === -1) return;
    const failedMsg = this.messages[idx];
    if (!failedMsg || failedMsg.role !== 'assistant') return;

    const prevMsg = idx > 0 ? this.messages[idx - 1] : undefined;
    const promptText = failedMsg.retryPrompt ?? (prevMsg?.role === 'user' ? prevMsg.content : '');
    if (!promptText.trim()) return;

    const explicitSkills =
      failedMsg.retryExplicitSkills ??
      (prevMsg?.role === 'user' ? prevMsg.activeSkillNames : undefined) ??
      [];

    // Remove the failed assistant message (and its paired user message) so retry replaces it cleanly
    const removeIds = new Set<string>([failedMsg.id]);
    if (prevMsg && prevMsg.role === 'user' && prevMsg.content === promptText) {
      removeIds.add(prevMsg.id);
    }
    this.messages = this.messages.filter((m) => !removeIds.has(m.id));

    await this.sendMessage(promptText, {
      ...options,
      explicitSkills,
    });
  }

  cancelStream(): void {
    this.abortController?.abort();
  }

  clearConversation(): void {
    this.cancelStream();
    this.messages = [];
  }

  dismissSecretGuard(): void {
    this.pendingSecretGuard = null;
  }

  private persistConfig(): void {
    uiState.prefs.ai = {
      providerId: this.config.providerId,
      baseUrl: this.config.baseUrl,
      model: this.config.model,
      secretStorageMode: this.config.secretStorageMode as SecretStorageMode,
      autoApply: this.autoApply,
      responseLanguage: this.responseLanguage,
    };
    uiState.persist();
  }
}

export const aiState = new AiState();
