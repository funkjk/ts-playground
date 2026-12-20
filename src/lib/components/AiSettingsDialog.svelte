<script lang="ts">
  import { Download, Trash2, Upload } from '@lucide/svelte';
  import { toast } from 'svelte-sonner';
  import Dialog from '$lib/components/ui/dialog/Dialog.svelte';
  import Button from '$lib/components/ui/button/Button.svelte';
  import Badge from '$lib/components/ui/badge/Badge.svelte';
  import Input from '$lib/components/ui/input/Input.svelte';
  import Textarea from '$lib/components/ui/textarea/Textarea.svelte';
  import Switch from '$lib/components/ui/switch/Switch.svelte';
  import type { AiProviderId } from '$lib/types/domain';
  import { AI_RESPONSE_LANGUAGE_OPTIONS, detectBrowserLanguageName } from '$lib/ai/language';
  import { CURATED_BROWSER_MODELS } from '$lib/ai/providers/browser-local';
  import { AI_ADAPTERS, aiState } from '$lib/state/ai.svelte';
  import { uiState } from '$lib/state/ui.svelte';

  let activeTab = $state<'provider' | 'skills'>('provider');
  let draftBaseUrl = $state('');
  let draftModel = $state('');
  let draftApiKey = $state('');
  let draftPersistKey = $state(false);
  let draftAutoApply = $state(false);
  let draftResponseLanguage = $state('auto');
  const detectedBrowserLanguage = detectBrowserLanguageName();

  let skillMarkdown = $state(`---\nname: my-skill\ndescription: Custom instructions for TypeScript refactoring.\n---\n\nAlways prefer explicit return types and concise helper functions.\n`);

  $effect(() => {
    if (uiState.aiSettingsOpen) {
      draftBaseUrl = aiState.config.baseUrl;
      draftModel = aiState.config.model;
      draftApiKey = aiState.apiKey;
      draftPersistKey = aiState.config.secretStorageMode === 'persistent';
      draftAutoApply = aiState.autoApply;
      draftResponseLanguage = aiState.responseLanguage;
      void aiState.refreshBrowserCacheSummary();
    }
  });

  function onProviderChange(e: Event): void {
    const id = (e.currentTarget as HTMLSelectElement).value as AiProviderId;
    aiState.selectProvider(id);
    draftBaseUrl = aiState.config.baseUrl;
    draftModel = aiState.config.model;
    draftApiKey = aiState.apiKey;
  }

  function saveProviderSettings(): void {
    aiState.updateConfig(
      {
        baseUrl: draftBaseUrl,
        model: draftModel,
        secretStorageMode: draftPersistKey ? 'persistent' : 'session',
      },
      draftApiKey,
    );
    aiState.setAutoApply(draftAutoApply);
    aiState.setResponseLanguage(draftResponseLanguage);
    toast.success('AI settings saved in browser.');
    uiState.aiSettingsOpen = false;
  }

  async function saveCustomSkill(): Promise<void> {
    try {
      const saved = await aiState.saveUserSkillFromMarkdown(skillMarkdown);
      toast.success(`Saved Agent Skill /${saved.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleSkillFileUpload(e: Event): Promise<void> {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const text = await file.text();
    skillMarkdown = text;
    try {
      const saved = await aiState.saveUserSkillFromMarkdown(text);
      toast.success(`Imported Agent Skill /${saved.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      input.value = '';
    }
  }

  function formatMb(bytes: number): string {
    if (bytes <= 0) return '0 MB';
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
</script>

<Dialog
  bind:open={uiState.aiSettingsOpen}
  title="AI Settings & Agent Skills"
  description="Bring Your Own AI (cloud API, local Ollama, or 100% in-browser Wasm/WebGPU LLM). Keys stay strictly in your browser."
  class="w-[min(95vw,720px)]"
>
  <div class="mb-3 flex items-center gap-1 border-b border-border pb-2">
    <Button
      variant={activeTab === 'provider' ? 'secondary' : 'ghost'}
      size="sm"
      onclick={() => (activeTab = 'provider')}
    >
      Provider &amp; Model
    </Button>
    <Button
      variant={activeTab === 'skills' ? 'secondary' : 'ghost'}
      size="sm"
      onclick={() => (activeTab = 'skills')}
    >
      Agent Skills ({aiState.allSkills.length})
    </Button>
  </div>

  {#if activeTab === 'provider'}
    <div class="space-y-3 text-xs">
      <label class="block space-y-1">
        <span class="font-medium text-foreground">Provider</span>
        <select
          value={aiState.config.providerId}
          onchange={onProviderChange}
          class="flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          {#each Object.values(AI_ADAPTERS) as adapter (adapter.id)}
            <option value={adapter.id}>{adapter.label}</option>
          {/each}
        </select>
      </label>

      {#if aiState.config.providerId === 'browser-local'}
        <div class="space-y-3 rounded-md border border-border bg-muted/30 p-3">
          <div class="flex items-center justify-between gap-2">
            <span class="font-medium text-foreground">In-Browser Model (No External Send)</span>
            <Badge variant="success">No API Key Required</Badge>
          </div>

          <label class="block space-y-1">
            <span class="text-muted-foreground">Select Quantized Model</span>
            <select
              bind:value={draftModel}
              class="flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
            >
              {#each CURATED_BROWSER_MODELS as m (m.id)}
                <option value={m.id}>{m.label} (~{m.approxSizeMb} MB)</option>
              {/each}
            </select>
          </label>

          <p class="text-[11px] text-muted-foreground">
            Models are never downloaded automatically. Runs with WebGPU when available, falling back to single-threaded Wasm (GitHub Pages compatible, no COOP/COEP).
          </p>

          {#if aiState.config.browserModelStatus === 'downloading'}
            <div class="space-y-1.5">
              <div class="flex justify-between text-[11px]">
                <span class="truncate text-muted-foreground">{aiState.browserModelStatusText}</span>
                <span class="font-mono">{aiState.config.browserModelProgress}%</span>
              </div>
              <div class="h-2 overflow-hidden rounded-full bg-secondary">
                <div
                  class="h-full bg-primary transition-all"
                  style="width: {aiState.config.browserModelProgress}%"
                ></div>
              </div>
              <Button size="xs" variant="outline" onclick={() => aiState.cancelBrowserModelDownload()}>
                Cancel Download
              </Button>
            </div>
          {:else}
            <div class="flex flex-wrap items-center gap-2">
              <Button size="sm" onclick={() => void aiState.downloadBrowserModel(draftModel)}>
                <Download class="h-3.5 w-3.5" />
                <span>
                  {aiState.config.browserModelStatus === 'ready' ? 'Reload Model' : 'Download & Initialize'}
                </span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                onclick={async () => {
                  await aiState.clearBrowserModelCache();
                  toast.success('Browser model cache cleared.');
                }}
              >
                <Trash2 class="h-3.5 w-3.5" />
                <span>Clear Cache ({formatMb(aiState.config.browserModelCachedBytes)})</span>
              </Button>
            </div>
            {#if aiState.browserModelStatusText}
              <p class="text-[11px] text-muted-foreground">{aiState.browserModelStatusText}</p>
            {/if}
          {/if}
        </div>
      {:else}
        <label class="block space-y-1">
          <span class="font-medium text-foreground">Base URL</span>
          <Input bind:value={draftBaseUrl} placeholder="https://api.openai.com/v1 or http://localhost:11434/v1" />
        </label>

        <label class="block space-y-1">
          <span class="font-medium text-foreground">Model Name</span>
          <Input bind:value={draftModel} placeholder="qwen2.5-coder:7b" />
        </label>

        <label class="block space-y-1">
          <span class="font-medium text-foreground">
            API Key {aiState.activeAdapter.requiresApiKey ? '(required)' : '(optional for Ollama / LM Studio)'}
          </span>
          <Input type="password" bind:value={draftApiKey} placeholder="sk-... / AIza..." />
        </label>

        <div class="flex items-center justify-between rounded-md border border-border bg-muted/30 px-3 py-2">
          <div>
            <div class="font-medium text-foreground">Persist API key in localStorage</div>
            <div class="text-[11px] text-muted-foreground">
              Off = Session-only memory (wiped when tab closes). Never accessible from the execution iframe.
            </div>
          </div>
          <Switch bind:checked={draftPersistKey} aria-label="Persist API key in localStorage" />
        </div>
      {/if}

      <label class="block space-y-1">
        <span class="font-medium text-foreground">Response Language</span>
        <select
          bind:value={draftResponseLanguage}
          class="flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="auto">Auto (Browser default: {detectedBrowserLanguage})</option>
          {#each AI_RESPONSE_LANGUAGE_OPTIONS as opt (opt.value)}
            <option value={opt.value}>{opt.label}</option>
          {/each}
        </select>
      </label>

      <div class="flex items-center justify-between rounded-md border border-border bg-muted/30 px-3 py-2">
        <div>
          <div class="font-medium text-foreground">Auto-apply AI code proposals</div>
          <div class="text-[11px] text-muted-foreground">
            Default Off. When On, code blocks from AI replies overwrite the editor automatically without auto-running. 1-click Undo is always preserved.
          </div>
        </div>
        <Switch bind:checked={draftAutoApply} aria-label="Auto-apply AI code proposals" />
      </div>
    </div>
  {:else}
    <div class="space-y-3 text-xs">
      <p class="text-muted-foreground">
        Agent Skills follow the <code class="rounded bg-muted px-1">SKILL.md</code> format (YAML frontmatter with <code class="rounded bg-muted px-1">name</code> and <code class="rounded bg-muted px-1">description</code>). Skills use Progressive Disclosure: only names/descriptions are loaded until invoked via <code class="rounded bg-muted px-1">/skill-name</code>.
      </p>

      <div class="max-h-40 space-y-1.5 overflow-y-auto rounded-md border border-border p-2">
        {#each aiState.allSkills as skill (skill.id)}
          <div class="flex items-center justify-between gap-2 rounded bg-muted/40 px-2.5 py-1.5">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 font-mono font-medium">
                <span>/{skill.name}</span>
                <Badge variant="outline">{skill.source}</Badge>
              </div>
              <div class="truncate text-[11px] text-muted-foreground">{skill.description}</div>
            </div>
            {#if skill.source === 'user'}
              <div class="flex items-center gap-1.5">
                <Switch
                  checked={skill.enabled}
                  onCheckedChange={(v) => void aiState.toggleUserSkill(skill.id, v)}
                  aria-label="Toggle skill {skill.name}"
                />
                <Button
                  size="icon"
                  variant="ghost"
                  class="h-6 w-6 text-destructive"
                  onclick={() => void aiState.removeUserSkill(skill.id)}
                  aria-label="Delete skill {skill.name}"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                </Button>
              </div>
            {/if}
          </div>
        {/each}
      </div>

      <div class="space-y-2 rounded-md border border-border p-2.5">
        <div class="flex items-center justify-between">
          <span class="font-medium text-foreground">Add / Update Custom SKILL.md</span>
          <label class="inline-flex cursor-pointer items-center gap-1 rounded border border-border px-2 py-1 text-[11px] hover:bg-accent">
            <Upload class="h-3 w-3" />
            <span>Import .md</span>
            <input type="file" accept=".md,text/markdown" class="hidden" onchange={handleSkillFileUpload} />
          </label>
        </div>
        <Textarea bind:value={skillMarkdown} rows={6} class="font-mono text-[11px]" />
        <Button size="sm" onclick={() => void saveCustomSkill()}>Save Skill</Button>
      </div>
    </div>
  {/if}

  {#snippet footer()}
    <Button variant="outline" onclick={() => (uiState.aiSettingsOpen = false)}>Close</Button>
    {#if activeTab === 'provider'}
      <Button onclick={saveProviderSettings}>Save Settings</Button>
    {/if}
  {/snippet}
</Dialog>
