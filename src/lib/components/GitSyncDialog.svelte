<script lang="ts">
  import { Download, ExternalLink, GitCommitHorizontal, ShieldAlert } from '@lucide/svelte';
  import { toast } from 'svelte-sonner';
  import Dialog from '$lib/components/ui/dialog/Dialog.svelte';
  import Button from '$lib/components/ui/button/Button.svelte';
  import Badge from '$lib/components/ui/badge/Badge.svelte';
  import Input from '$lib/components/ui/input/Input.svelte';
  import Switch from '$lib/components/ui/switch/Switch.svelte';
  import type { GitProviderId, SecretFinding } from '$lib/types/domain';
  import { computeLineDiff } from '$lib/analysis/line-diff';
  import { scanAndMaskWorkspaceSecrets } from '$lib/analysis/wasm-bridge';
  import { GIT_ADAPTERS, gitState } from '$lib/state/git.svelte';
  import { workspaceState } from '$lib/state/workspace.svelte';
  import { analysisState } from '$lib/state/analysis.svelte';
  import { uiState } from '$lib/state/ui.svelte';
  import { cn } from '$lib/utils';

  let activeTab = $state<'commit' | 'settings'>('commit');
  let selectedDiffPath = $state<string>('');
  let secretFindings = $state<SecretFinding[]>([]);
  let persistToken = $state(false);

  $effect(() => {
    if (uiState.gitSyncDialogOpen) {
      persistToken = gitState.tokenStorageMode === 'persistent';
      const firstChange = gitState.changes[0]?.path ?? '';
      if (!selectedDiffPath || !gitState.changes.some((c) => c.path === selectedDiffPath)) {
        selectedDiffPath = firstChange;
      }
      void refreshSecrets();
    }
  });

  async function refreshSecrets(): Promise<void> {
    const res = await scanAndMaskWorkspaceSecrets(workspaceState.plainFilesMap);
    secretFindings = res.findings;
  }

  let selectedChange = $derived(gitState.changes.find((c) => c.path === selectedDiffPath) ?? null);
  let selectedDiff = $derived(
    selectedChange ? computeLineDiff(selectedChange.before, selectedChange.after) : null,
  );

  let canPush = $derived(
    Boolean(
      gitState.owner.trim() &&
        gitState.repo.trim() &&
        gitState.branch.trim() &&
        gitState.commitMessage.trim() &&
        gitState.changes.length > 0 &&
        (secretFindings.length === 0 || gitState.acknowledgedSecrets) &&
        !gitState.isPushing,
    ),
  );

  function saveConnection(): void {
    gitState.saveSettings({
      tokenStorageMode: persistToken ? 'persistent' : 'session',
    });
    toast.success('Git connection settings saved in browser.');
  }

  async function handleLoadBranch(): Promise<void> {
    saveConnection();
    try {
      const { loadedCount, skippedCount } = await gitState.loadFromBranch();
      analysisState.scheduleAnalyze();
      toast.success(
        `Loaded ${loadedCount} file(s) from ${gitState.owner}/${gitState.repo}@${gitState.branch}` +
          (skippedCount > 0 ? ` (${skippedCount} binary/large files skipped)` : ''),
      );
      activeTab = 'commit';
    } catch {
      toast.error(gitState.lastError?.message ?? 'Failed to load branch.');
    }
  }

  async function handleMaskAll(): Promise<void> {
    const count = await gitState.maskAllSecretsInWorkspace();
    await refreshSecrets();
    analysisState.scheduleAnalyze();
    toast.success(`Masked ${count} secret occurrence(s) in workspace.`);
  }

  async function handleCommitAndPush(): Promise<void> {
    saveConnection();
    try {
      const result = await gitState.commitAndPush();
      toast.success(`Pushed commit ${result.commitSha.slice(0, 7)} to ${gitState.branch}`);
    } catch {
      toast.error(gitState.lastError?.message ?? 'Commit & Push failed.');
    }
  }
</script>

<Dialog
  bind:open={uiState.gitSyncDialogOpen}
  title="Git Sync (Direct Browser REST API — Zero Backend)"
  description="Commit and push directly to GitHub / GitLab / Gitea using your own Personal Access Token (BYOT). Automatic push is never performed."
  class="w-[min(96vw,860px)]"
>
  <div class="mb-3 flex items-center justify-between border-b border-border pb-2">
    <div class="flex items-center gap-1">
      <Button
        variant={activeTab === 'commit' ? 'secondary' : 'ghost'}
        size="sm"
        onclick={() => (activeTab = 'commit')}
      >
        Commit &amp; Push ({gitState.changes.length})
      </Button>
      <Button
        variant={activeTab === 'settings' ? 'secondary' : 'ghost'}
        size="sm"
        onclick={() => (activeTab = 'settings')}
      >
        Connection Settings
      </Button>
    </div>

    {#if gitState.owner && gitState.repo}
      <Badge variant="outline">
        {gitState.owner}/{gitState.repo} ({gitState.branch})
      </Badge>
    {/if}
  </div>

  {#if gitState.lastError}
    <div class="mb-3 rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
      <div class="font-semibold">{gitState.lastError.message}</div>
      {#if gitState.lastError.hint}
        <div class="mt-0.5 text-[11px] opacity-90">{gitState.lastError.hint}</div>
      {/if}
    </div>
  {/if}

  {#if gitState.lastCommit}
    <div class="mb-3 flex items-center justify-between rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
      <span>Last commit: <code>{gitState.lastCommit.commitSha.slice(0, 8)}</code></span>
      {#if gitState.lastCommit.commitUrl}
        <a
          href={gitState.lastCommit.commitUrl}
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1 underline"
        >
          <span>View commit</span>
          <ExternalLink class="h-3 w-3" />
        </a>
      {/if}
    </div>
  {/if}

  {#if activeTab === 'settings'}
    <div class="space-y-3 text-xs">
      <label class="block space-y-1">
        <span class="font-medium">Git Provider</span>
        <select
          value={gitState.provider}
          onchange={(e) => gitState.selectProvider((e.currentTarget as HTMLSelectElement).value as GitProviderId)}
          class="flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
        >
          {#each Object.values(GIT_ADAPTERS) as adapter (adapter.id)}
            <option value={adapter.id}>{adapter.label}</option>
          {/each}
        </select>
      </label>

      <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label class="block space-y-1">
          <span class="font-medium">Owner / Org</span>
          <Input bind:value={gitState.owner} placeholder="octocat" />
        </label>
        <label class="block space-y-1">
          <span class="font-medium">Repository</span>
          <Input bind:value={gitState.repo} placeholder="my-ts-snippets" />
        </label>
        <label class="block space-y-1">
          <span class="font-medium">Branch</span>
          <Input bind:value={gitState.branch} placeholder="main" />
        </label>
      </div>

      <label class="block space-y-1">
        <span class="font-medium">API Base URL</span>
        <Input bind:value={gitState.baseUrl} placeholder="https://api.github.com" />
      </label>

      <label class="block space-y-1">
        <span class="font-medium">Personal Access Token (Fine-grained PAT recommended)</span>
        <Input type="password" bind:value={gitState.token} placeholder="github_pat_..." />
        <span class="text-[11px] text-muted-foreground">
          Recommended: Scope a GitHub Fine-grained PAT to a single repository with <strong>Contents: Read and write</strong> only.
        </span>
      </label>

      <div class="flex items-center justify-between rounded-md border border-border bg-muted/30 px-3 py-2">
        <div>
          <div class="font-medium">Persist token in localStorage</div>
          <div class="text-[11px] text-muted-foreground">
            Off = Session-only memory. Tokens are strictly isolated from the execution iframe.
          </div>
        </div>
        <Switch bind:checked={persistToken} aria-label="Persist Git token in localStorage" />
      </div>

      <div class="flex items-center gap-2 pt-1">
        <Button size="sm" variant="secondary" onclick={saveConnection}>Save Connection</Button>
        <Button
          size="sm"
          onclick={() => void handleLoadBranch()}
          disabled={gitState.isLoading || !gitState.owner.trim() || !gitState.repo.trim()}
        >
          <Download class="h-3.5 w-3.5" />
          <span>{gitState.isLoading ? 'Loading...' : 'Load Branch into Workspace'}</span>
        </Button>
      </div>
    </div>
  {:else}
    <div class="space-y-3 text-xs">
      {#if secretFindings.length > 0}
        <div class="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-amber-300">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 font-medium">
              <ShieldAlert class="h-4 w-4 shrink-0" />
              <span>Secret Leak Guard: {secretFindings.length} potential secret(s) found!</span>
            </div>
            <Button size="xs" variant="secondary" onclick={() => void handleMaskAll()}>
              Mask All in Workspace
            </Button>
          </div>
          <label class="flex items-center gap-2 text-[11px] cursor-pointer">
            <input type="checkbox" bind:checked={gitState.acknowledgedSecrets} />
            <span>I reviewed the findings and explicitly allow pushing as-is.</span>
          </label>
        </div>
      {/if}

      {#if gitState.changes.length === 0}
        <div class="rounded-md border border-border bg-muted/20 p-6 text-center text-muted-foreground">
          No pending file changes against the base snapshot. Edit a file or load a branch first.
        </div>
      {:else}
        <div class="grid max-h-[38vh] grid-cols-1 gap-2 overflow-hidden md:grid-cols-3">
          <div class="overflow-y-auto rounded-md border border-border bg-muted/20 p-1.5">
            {#each gitState.changes as change (change.path)}
              <button
                type="button"
                onclick={() => (selectedDiffPath = change.path)}
                class={cn(
                  'flex w-full items-center justify-between gap-1.5 rounded px-2 py-1 text-left font-mono text-[11px] cursor-pointer',
                  selectedDiffPath === change.path ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50',
                )}
              >
                <span class="truncate">{change.path}</span>
                <span
                  class={cn(
                    'font-bold',
                    change.status === 'added'
                      ? 'text-emerald-400'
                      : change.status === 'deleted'
                        ? 'text-destructive'
                        : 'text-amber-400',
                  )}
                >
                  {change.status === 'added' ? 'A' : change.status === 'deleted' ? 'D' : 'M'}
                </span>
              </button>
            {/each}
          </div>

          <div class="overflow-auto rounded-md border border-border bg-background font-mono text-[11px] md:col-span-2">
            {#if selectedDiff}
              {#each selectedDiff.lines as line, idx (idx)}
                <div
                  class={cn(
                    'flex px-2 py-0.5',
                    line.kind === 'insert' && 'bg-emerald-500/15 text-emerald-300',
                    line.kind === 'delete' && 'bg-destructive/15 text-destructive',
                    line.kind === 'equal' && 'text-muted-foreground',
                  )}
                >
                  <span class="w-4 shrink-0 select-none font-bold">
                    {line.kind === 'insert' ? '+' : line.kind === 'delete' ? '-' : ' '}
                  </span>
                  <pre class="min-w-0 flex-1 whitespace-pre-wrap break-all">{line.text}</pre>
                </div>
              {/each}
            {/if}
          </div>
        </div>
      {/if}

      <label class="block space-y-1">
        <span class="font-medium">Commit Message</span>
        <Input bind:value={gitState.commitMessage} placeholder="feat: update playground snippet" />
      </label>
    </div>
  {/if}

  {#snippet footer()}
    <Button variant="outline" onclick={() => (uiState.gitSyncDialogOpen = false)}>Close</Button>
    {#if activeTab === 'commit'}
      <Button
        variant="secondary"
        onclick={() => void handleLoadBranch()}
        disabled={gitState.isLoading || !gitState.owner.trim() || !gitState.repo.trim()}
      >
        <Download class="h-3.5 w-3.5" />
        <span>Load Branch</span>
      </Button>
      <Button onclick={() => void handleCommitAndPush()} disabled={!canPush}>
        <GitCommitHorizontal class="h-3.5 w-3.5" />
        <span>{gitState.isPushing ? 'Pushing...' : 'Commit & Push'}</span>
      </Button>
    {/if}
  {/snippet}
</Dialog>
