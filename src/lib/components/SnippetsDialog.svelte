<script lang="ts">
  import { BookmarkPlus, Trash2 } from '@lucide/svelte';
  import { toast } from 'svelte-sonner';
  import Dialog from '$lib/components/ui/dialog/Dialog.svelte';
  import Button from '$lib/components/ui/button/Button.svelte';
  import Badge from '$lib/components/ui/badge/Badge.svelte';
  import Input from '$lib/components/ui/input/Input.svelte';
  import { ALL_PRESETS, workspaceState } from '$lib/state/workspace.svelte';
  import { analysisState } from '$lib/state/analysis.svelte';
  import { uiState } from '$lib/state/ui.svelte';

  interface Props {
    onLoaded: () => void;
  }

  let { onLoaded }: Props = $props();

  let activeTab = $state<'presets' | 'saved'>('presets');
  let saveTitle = $state('');

  $effect(() => {
    if (uiState.snippetsDialogOpen) {
      saveTitle = workspaceState.current.title;
    }
  });

  async function handleSave(): Promise<void> {
    try {
      const saved = await workspaceState.saveCurrentAsSnippet(saveTitle);
      toast.success(`Saved snippet "${saved.title}"`);
      activeTab = 'saved';
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  function openWorkspace(id: string, isPreset: boolean): void {
    if (isPreset) {
      workspaceState.loadPresetById(id);
    } else {
      const ws = workspaceState.savedWorkspaces.find((w) => w.id === id);
      if (ws) workspaceState.loadWorkspace(ws);
    }
    uiState.snippetsDialogOpen = false;
    analysisState.scheduleAnalyze();
    onLoaded();
  }

  async function removeSnippet(id: string, title: string): Promise<void> {
    if (!window.confirm(`Delete saved snippet "${title}"?`)) return;
    await workspaceState.removeSavedSnippet(id);
    toast.success(`Deleted "${title}"`);
  }
</script>

<Dialog
  bind:open={uiState.snippetsDialogOpen}
  title="Workspaces & Saved Snippets"
  description="Browse runnable presets or save workspaces locally in your browser (IndexedDB)."
>
  <div class="space-y-4">
    <form
      class="flex items-center gap-2 rounded-md border border-border bg-muted/30 p-2.5"
      onsubmit={(e) => {
        e.preventDefault();
        void handleSave();
      }}
    >
      <Input bind:value={saveTitle} placeholder="Snippet title..." class="flex-1" />
      <Button type="submit" size="sm">
        <BookmarkPlus class="h-3.5 w-3.5" />
        <span>Save Current</span>
      </Button>
    </form>

    <div class="flex items-center gap-1 border-b border-border pb-2">
      <Button
        variant={activeTab === 'presets' ? 'secondary' : 'ghost'}
        size="sm"
        onclick={() => (activeTab = 'presets')}
      >
        Presets ({ALL_PRESETS.length})
      </Button>
      <Button
        variant={activeTab === 'saved' ? 'secondary' : 'ghost'}
        size="sm"
        onclick={() => (activeTab = 'saved')}
      >
        Saved ({workspaceState.savedWorkspaces.length})
      </Button>
    </div>

    {#if activeTab === 'presets'}
      <div class="space-y-1.5">
        {#each ALL_PRESETS as preset (preset.id)}
          <div class="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs">
            <div class="min-w-0">
              <div class="font-medium text-foreground">{preset.title}</div>
              <div class="text-[11px] text-muted-foreground">
                {Object.keys(preset.files).length} file(s) · entry: {preset.entryFile}
              </div>
            </div>
            <div class="flex items-center gap-2">
              <Badge variant="outline" class="uppercase">{preset.mode}</Badge>
              <Button size="xs" onclick={() => openWorkspace(preset.id, true)}>Open</Button>
            </div>
          </div>
        {/each}
      </div>
    {:else if workspaceState.savedWorkspaces.length === 0}
      <p class="py-6 text-center text-xs text-muted-foreground">
        No saved snippets yet. Enter a title above and click Save Current.
      </p>
    {:else}
      <div class="space-y-1.5">
        {#each workspaceState.savedWorkspaces as ws (ws.id)}
          <div class="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs">
            <div class="min-w-0">
              <div class="truncate font-medium text-foreground">{ws.title}</div>
              <div class="text-[11px] text-muted-foreground">
                {Object.keys(ws.files).length} file(s) · updated {new Date(ws.updatedAt).toLocaleString()}
              </div>
            </div>
            <div class="flex items-center gap-1.5">
              <Badge variant="outline" class="uppercase">{ws.mode}</Badge>
              <Button size="xs" onclick={() => openWorkspace(ws.id, false)}>Open</Button>
              <Button
                size="icon"
                variant="ghost"
                class="h-6 w-6 text-destructive"
                onclick={() => void removeSnippet(ws.id, ws.title)}
                aria-label="Delete {ws.title}"
              >
                <Trash2 class="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </div>
</Dialog>
