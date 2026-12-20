<script lang="ts">
  import {
    Bot,
    Check,
    Diff,
    Minus,
    RotateCw,
    Send,
    Settings,
    ShieldCheck,
    Square,
    Trash2,
    Undo2,
    Zap,
  } from '@lucide/svelte';
  import { toast } from 'svelte-sonner';
  import Button from '$lib/components/ui/button/Button.svelte';
  import Badge from '$lib/components/ui/badge/Badge.svelte';
  import ScrollArea from '$lib/components/ui/scroll-area/ScrollArea.svelte';
  import Textarea from '$lib/components/ui/textarea/Textarea.svelte';
  import DiffPreviewDialog from './DiffPreviewDialog.svelte';
  import SecretGuardDialog from './SecretGuardDialog.svelte';
  import type { CodePatchProposal } from '$lib/types/domain';
  import { scanAndMaskWorkspaceSecrets } from '$lib/analysis/wasm-bridge';
  import { aiState } from '$lib/state/ai.svelte';
  import { analysisState } from '$lib/state/analysis.svelte';
  import { workspaceState } from '$lib/state/workspace.svelte';
  import { uiState } from '$lib/state/ui.svelte';

  interface Props {
    onMinimize: () => void;
    onRunAfterApply: () => void;
  }

  let { onMinimize, onRunAfterApply }: Props = $props();

  let inputText = $state('');
  let textareaContainerEl: HTMLFormElement | undefined = $state();
  let previewPatch = $state<CodePatchProposal | null>(null);

  $effect(() => {
    if (uiState.aiInputFocusNonce > 0) {
      const textarea = textareaContainerEl?.querySelector('textarea');
      textarea?.focus();
    }
  });

  function handleAutoApplied(info: { appliedPaths: string[] }): void {
    analysisState.scheduleAnalyze();
    const label = info.appliedPaths.join(', ');
    toast.success(`Auto-applied changes to ${label}`, {
      action: {
        label: 'Undo',
        onClick: () => {
          const restored = workspaceState.undoLastApply();
          if (restored) {
            analysisState.scheduleAnalyze();
            toast.info(`Reverted ${restored.targetFile}`);
          }
        },
      },
    });
  }

  async function submitPrompt(promptOverride?: string, explicitSkills?: string[]): Promise<void> {
    const text = (promptOverride ?? inputText).trim();
    if (!text) return;
    if (!promptOverride) inputText = '';

    await aiState.sendMessage(text, {
      explicitSkills,
      detectedPackages: analysisState.detectedPackageNames,
      secretScanner: scanAndMaskWorkspaceSecrets,
      onAutoApplied: handleAutoApplied,
    });
  }

  async function handleMaskAndSend(): Promise<void> {
    const pending = aiState.pendingSecretGuard;
    if (!pending) return;
    aiState.dismissSecretGuard();
    await aiState.sendMessage(pending.promptText, {
      explicitSkills: pending.explicitSkills,
      overrideFiles: pending.maskedCodeByFile,
      bypassSecretCheck: true,
      detectedPackages: analysisState.detectedPackageNames,
      onAutoApplied: handleAutoApplied,
    });
    toast.success('Sent prompt with detected secrets redacted.');
  }

  async function handleSendAnyway(): Promise<void> {
    const pending = aiState.pendingSecretGuard;
    if (!pending) return;
    aiState.dismissSecretGuard();
    await aiState.sendMessage(pending.promptText, {
      explicitSkills: pending.explicitSkills,
      bypassSecretCheck: true,
      detectedPackages: analysisState.detectedPackageNames,
      onAutoApplied: handleAutoApplied,
    });
  }

  async function handleRetry(assistantMessageId: string): Promise<void> {
    await aiState.retryMessage(assistantMessageId, {
      detectedPackages: analysisState.detectedPackageNames,
      secretScanner: scanAndMaskWorkspaceSecrets,
      onAutoApplied: handleAutoApplied,
    });
  }

  function applyPatch(patch: CodePatchProposal, andRun: boolean): void {
    const entry = workspaceState.applyAiPatch(patch.filePath, patch.proposedCode);
    patch.applied = true;
    previewPatch = null;
    analysisState.scheduleAnalyze();
    if (andRun) onRunAfterApply();

    toast.success(`Applied changes to ${entry.targetFile}`, {
      action: {
        label: 'Undo',
        onClick: () => {
          const restored = workspaceState.undoLastApply();
          if (restored) {
            analysisState.scheduleAnalyze();
            toast.info(`Reverted ${restored.targetFile}`);
          }
        },
      },
    });
  }

  function handleUndoClick(): void {
    const restored = workspaceState.undoLastApply();
    if (restored) {
      analysisState.scheduleAnalyze();
      toast.info(`Reverted ${restored.targetFile}`);
    }
  }
</script>

<div class="flex h-full min-h-0 flex-col bg-card/40">
  <div class="flex h-8 shrink-0 items-center justify-between border-b border-border px-2.5">
    <div class="flex min-w-0 items-center gap-1.5">
      <Bot class="h-3.5 w-3.5 shrink-0 text-primary" />
      <span class="truncate text-xs font-semibold">AI Assistant</span>
    </div>
    <div class="flex items-center gap-0.5">
      {#if workspaceState.undoStack.length > 0}
        <Button
          variant="ghost"
          size="xs"
          onclick={handleUndoClick}
          title="Undo last AI code apply"
        >
          <Undo2 class="h-3 w-3" />
          <span>Undo</span>
        </Button>
      {/if}
      <Button
        variant="ghost"
        size="icon"
        class="h-6 w-6"
        onclick={() => (uiState.aiSettingsOpen = true)}
        title="AI Settings & Agent Skills"
        aria-label="AI Settings"
      >
        <Settings class="h-3.5 w-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        class="h-6 w-6"
        onclick={() => aiState.clearConversation()}
        title="Clear chat"
        aria-label="Clear chat"
      >
        <Trash2 class="h-3.5 w-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        class="h-6 w-6"
        onclick={onMinimize}
        title="Minimize AI panel"
        aria-label="Minimize AI panel"
      >
        <Minus class="h-3.5 w-3.5" />
      </Button>
    </div>
  </div>

  <!-- Target transparency & context pills -->
  <div class="space-y-1.5 border-b border-border bg-muted/25 px-2.5 py-2 text-[11px]">
    <div class="flex items-center justify-between gap-1.5">
      <Badge variant={aiState.activeAdapter.sendsDataExternally ? 'outline' : 'success'} class="min-w-0 truncate">
        {#if !aiState.activeAdapter.sendsDataExternally}
          <ShieldCheck class="h-3 w-3 shrink-0" />
        {/if}
        <span class="truncate">{aiState.targetLabel}</span>
      </Badge>
      <button
        type="button"
        aria-pressed={aiState.autoApply}
        onclick={() => aiState.setAutoApply(!aiState.autoApply)}
        title="Automatically apply AI code proposals to the editor without auto-running (1-click Undo remains available)"
        class="inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-pointer transition-colors {aiState.autoApply
          ? 'border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300'
          : 'border-border text-muted-foreground hover:text-foreground'}"
      >
        <Zap class="h-3 w-3" />
        <span>Auto-Apply {aiState.autoApply ? 'ON' : 'OFF'}</span>
      </button>
    </div>

    <div class="flex flex-wrap items-center gap-1">
      <button
        type="button"
        onclick={() => (aiState.contextSelection.includeCode = !aiState.contextSelection.includeCode)}
        class="rounded border px-1.5 py-0.5 cursor-pointer {aiState.contextSelection.includeCode
          ? 'border-primary/50 bg-primary/15 text-foreground'
          : 'border-border text-muted-foreground'}"
      >
        {aiState.contextSelection.includeCode ? '✓' : '+'} Code
      </button>
      <button
        type="button"
        onclick={() => (aiState.contextSelection.includeConsole = !aiState.contextSelection.includeConsole)}
        class="rounded border px-1.5 py-0.5 cursor-pointer {aiState.contextSelection.includeConsole
          ? 'border-primary/50 bg-primary/15 text-foreground'
          : 'border-border text-muted-foreground'}"
      >
        {aiState.contextSelection.includeConsole ? '✓' : '+'} Console/Errors
      </button>
      <button
        type="button"
        onclick={() => (aiState.contextSelection.includeImports = !aiState.contextSelection.includeImports)}
        class="rounded border px-1.5 py-0.5 cursor-pointer {aiState.contextSelection.includeImports
          ? 'border-primary/50 bg-primary/15 text-foreground'
          : 'border-border text-muted-foreground'}"
      >
        {aiState.contextSelection.includeImports ? '✓' : '+'} Imports ({analysisState.detectedPackageNames.length})
      </button>
    </div>

    <div class="flex flex-wrap gap-1">
      {#each aiState.allSkills.filter((s) => s.enabled).slice(0, 6) as skill (skill.id)}
        <button
          type="button"
          disabled={aiState.isStreaming}
          onclick={() => void submitPrompt(`/${skill.name}`, [skill.name])}
          title={skill.description}
          class="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-secondary-foreground hover:bg-secondary/80 cursor-pointer disabled:opacity-50"
        >
          /{skill.name}
        </button>
      {/each}
    </div>
  </div>

  <!-- Messages -->
  <ScrollArea class="min-h-0 flex-1 p-2.5">
    {#if aiState.messages.length === 0}
      <div class="space-y-2 py-6 text-center text-xs text-muted-foreground">
        <p class="font-medium text-foreground">Zero-Copy-Paste AI Loop</p>
        <p>
          Ask about your code or click a skill chip like <code>/fix-error</code>. Type
          <code>/skill-name</code> to invoke any Agent Skill.
        </p>
      </div>
    {:else}
      <div class="space-y-3 text-xs">
        {#each aiState.messages as msg (msg.id)}
          <div
            class="rounded-md border p-2.5 {msg.role === 'user'
              ? 'border-primary/30 bg-primary/10'
              : 'border-border bg-card'}"
          >
            <div class="mb-1 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
              <span class="font-semibold uppercase">{msg.role}</span>
              <span class="truncate">{msg.targetLabel}</span>
            </div>

            {#if msg.activeSkillNames && msg.activeSkillNames.length > 0}
              <div class="mb-1.5 flex flex-wrap gap-1">
                {#each msg.activeSkillNames as skillName (skillName)}
                  <Badge variant="outline">/{skillName}</Badge>
                {/each}
              </div>
            {/if}

            {#if msg.reasoning}
              <details class="mb-2 rounded border border-border/70 bg-muted/40 px-2 py-1 text-[11px] text-muted-foreground" open={msg.streaming && !msg.content}>
                <summary class="cursor-pointer select-none font-medium">
                  {msg.streaming && !msg.content ? 'Reasoning...' : 'Thought process'}
                </summary>
                <pre class="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[11px] opacity-85">{msg.reasoning}</pre>
              </details>
            {/if}

            {#if msg.content}
              <pre class="whitespace-pre-wrap break-words font-sans leading-relaxed">{msg.content}</pre>
            {:else if msg.streaming && !msg.reasoning}
              <span class="animate-pulse text-muted-foreground">Thinking...</span>
            {:else if !msg.streaming && !msg.error && !msg.reasoning}
              <span class="italic text-muted-foreground">(Empty response)</span>
            {/if}

            {#if msg.error}
              <div class="mt-2 rounded border border-destructive/40 bg-destructive/10 p-2 text-destructive">
                <div class="font-medium">{msg.error.message}</div>
                {#if msg.error.hint}
                  <div class="mt-1 text-[11px] opacity-90">{msg.error.hint}</div>
                {/if}
                <div class="mt-2 flex flex-wrap items-center gap-1.5">
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={aiState.isStreaming}
                    onclick={() => void handleRetry(msg.id)}
                  >
                    <RotateCw class="h-3 w-3" />
                    <span>Retry</span>
                  </Button>
                  {#if msg.error.code === 'missing_api_key' || msg.error.code === 'unauthorized' || msg.error.code === 'billing_or_credits'}
                    <Button
                      size="xs"
                      variant="ghost"
                      onclick={() => (uiState.aiSettingsOpen = true)}
                    >
                      <Settings class="h-3 w-3" />
                      <span>AI Settings</span>
                    </Button>
                  {/if}
                </div>
              </div>
            {/if}

            {#if msg.patches.length > 0}
              <div class="mt-2.5 space-y-1.5 border-t border-border pt-2">
                {#each msg.patches as patch (patch.id)}
                  <div class="flex flex-wrap items-center justify-between gap-1.5 rounded bg-muted/50 px-2 py-1.5">
                    <span class="font-mono text-[11px] text-foreground">{patch.filePath}</span>
                    <div class="flex items-center gap-1">
                      <Button
                        size="xs"
                        variant="outline"
                        onclick={() => (previewPatch = patch)}
                      >
                        <Diff class="h-3 w-3" />
                        <span>Preview Diff</span>
                      </Button>
                      <Button
                        size="xs"
                        variant={patch.applied ? 'secondary' : 'default'}
                        onclick={() => applyPatch(patch, true)}
                      >
                        {#if patch.applied}
                          <Check class="h-3 w-3" />
                          <span>Applied</span>
                        {:else}
                          <span>Apply &amp; Run</span>
                        {/if}
                      </Button>
                    </div>
                  </div>
                {/each}
              </div>
            {/if}
          </div>
        {/each}
      </div>
    {/if}
  </ScrollArea>

  <!-- Input composer -->
  <form
    bind:this={textareaContainerEl}
    class="shrink-0 space-y-1.5 border-t border-border bg-background p-2"
    onsubmit={(e) => {
      e.preventDefault();
      void submitPrompt();
    }}
  >
    <Textarea
      bind:value={inputText}
      rows={2}
      placeholder="Ask AI or type /skill-name... (Ctrl+K to focus)"
      onkeydown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          void submitPrompt();
        }
      }}
    />
    <div class="flex items-center justify-between gap-2">
      <span class="text-[10px] text-muted-foreground">
        ~{analysisState.report.stats.estimatedTokens} code tokens
      </span>
      {#if aiState.isStreaming}
        <Button type="button" size="xs" variant="destructive" onclick={() => aiState.cancelStream()}>
          <Square class="h-3 w-3" />
          <span>Stop</span>
        </Button>
      {:else}
        <Button type="submit" size="xs" disabled={!inputText.trim()}>
          <Send class="h-3 w-3" />
          <span>Send</span>
        </Button>
      {/if}
    </div>
  </form>
</div>

{#if previewPatch}
  <DiffPreviewDialog
    open={true}
    filePath={previewPatch.filePath}
    beforeCode={workspaceState.current.files[previewPatch.filePath]?.content ??
      workspaceState.activeVirtualFile?.content ??
      ''}
    afterCode={previewPatch.proposedCode}
    onApply={(andRun) => previewPatch && applyPatch(previewPatch, andRun)}
    onClose={() => (previewPatch = null)}
  />
{/if}

<SecretGuardDialog onMaskAndSend={handleMaskAndSend} onSendAnyway={handleSendAnyway} />
