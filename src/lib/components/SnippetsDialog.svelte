<script lang="ts">
  import { Copy, Pencil, Plus, Trash2 } from '@lucide/svelte';
  import { toast } from 'svelte-sonner';
  import Dialog from '$lib/components/ui/dialog/Dialog.svelte';
  import Button from '$lib/components/ui/button/Button.svelte';
  import Badge from '$lib/components/ui/badge/Badge.svelte';
  import Input from '$lib/components/ui/input/Input.svelte';
  import { detectWorkspaceFramework } from '$lib/types/domain';
  import { ALL_PRESETS, workspaceState } from '$lib/state/workspace.svelte';
  import { analysisState } from '$lib/state/analysis.svelte';
  import { uiState } from '$lib/state/ui.svelte';

  interface Props {
    onLoaded: () => void;
  }

  let { onLoaded }: Props = $props();

  let newWorkspaceTitle = $state('');
  let renamingId = $state<string | null>(null);
  let renameDraft = $state('');

  $effect(() => {
    if (uiState.snippetsDialogOpen) {
      newWorkspaceTitle = '';
      renamingId = null;
      renameDraft = '';
    }
  });

  function createFromTemplate(templateId: string): void {
    try {
      const created = workspaceState.createWorkspaceFromTemplate(
        templateId,
        newWorkspaceTitle.trim() || undefined,
      );
      uiState.snippetsDialogOpen = false;
      if (workspaceState.filePaths.length > 1 && uiState.prefs.layout.filesCollapsed) {
        uiState.setPaneCollapsed('files', false);
      }
      analysisState.scheduleAnalyze();
      toast.success(`Created workspace "${created.title}"`);
      onLoaded();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  function openExisting(id: string): void {
    workspaceState.openWorkspaceById(id);
    uiState.snippetsDialogOpen = false;
    analysisState.scheduleAnalyze();
  }

  function startRename(id: string, currentTitle: string): void {
    renamingId = id;
    renameDraft = currentTitle;
  }

  function commitRename(id: string): void {
    try {
      workspaceState.renameWorkspace(id, renameDraft);
      toast.success('Workspace renamed.');
      renamingId = null;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  function handleDuplicate(id: string): void {
    const copy = workspaceState.duplicateWorkspace(id);
    if (copy) {
      toast.success(`Duplicated as "${copy.title}"`);
    }
  }

  async function handleDelete(id: string, title: string): Promise<void> {
    if (!window.confirm(`Delete workspace "${title}"?`)) return;
    await workspaceState.deleteWorkspace(id);
    analysisState.scheduleAnalyze();
    toast.success(`Deleted "${title}"`);
  }
</script>

<Dialog
  bind:open={uiState.snippetsDialogOpen}
  title="Workspaces & Templates"
  description="All edits auto-save per workspace in your browser (IndexedDB). Templates create a new workspace without overwriting existing work."
  class="w-[min(95vw,680px)]"
>
  <div class="space-y-4">
    <div class="flex items-center gap-1 border-b border-border pb-2">
      <Button
        variant={uiState.workspacesDialogTab === 'workspaces' ? 'secondary' : 'ghost'}
        size="sm"
        onclick={() => (uiState.workspacesDialogTab = 'workspaces')}
      >
        My Workspaces ({workspaceState.workspaces.length})
      </Button>
      <Button
        variant={uiState.workspacesDialogTab === 'templates' ? 'secondary' : 'ghost'}
        size="sm"
        onclick={() => (uiState.workspacesDialogTab = 'templates')}
      >
        New from Template ({ALL_PRESETS.length})
      </Button>
    </div>

    {#if uiState.workspacesDialogTab === 'workspaces'}
      <div class="max-h-[55vh] space-y-1.5 overflow-y-auto pr-1">
        {#each workspaceState.workspaces as ws (ws.id)}
          {@const isActive = ws.id === workspaceState.current.id}
          {@const fw = detectWorkspaceFramework(ws.files)}
          <div
            class="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs {isActive
              ? 'border-primary/50 bg-primary/5'
              : 'border-border'}"
          >
            <div class="min-w-0 flex-1">
              {#if renamingId === ws.id}
                <form
                  class="flex items-center gap-1.5"
                  onsubmit={(e) => {
                    e.preventDefault();
                    commitRename(ws.id);
                  }}
                >
                  <Input bind:value={renameDraft} class="h-7 flex-1 text-xs" />
                  <Button type="submit" size="xs">Save</Button>
                  <Button type="button" size="xs" variant="ghost" onclick={() => (renamingId = null)}>
                    Cancel
                  </Button>
                </form>
              {:else}
                <div class="flex items-center gap-1.5">
                  <span class="truncate font-medium text-foreground">{ws.title}</span>
                  {#if isActive}
                    <Badge variant="success">Active</Badge>
                  {/if}
                  {#if ws.gitMeta}
                    <Badge variant="outline">Git</Badge>
                  {/if}
                </div>
                <div class="mt-0.5 text-[11px] text-muted-foreground">
                  {Object.keys(ws.files).length} file(s) ·
                  {ws.executionMode === 'pseudo-fullstack'
                    ? 'routes/ Fullstack'
                    : `entry: ${ws.entryFile}`} ·
                  updated {new Date(ws.updatedAt).toLocaleString()}
                </div>
              {/if}
            </div>

            {#if renamingId !== ws.id}
              <div class="flex shrink-0 items-center gap-1">
                <Badge variant="outline" class="uppercase">{fw}</Badge>
                {#if !isActive}
                  <Button size="xs" onclick={() => openExisting(ws.id)}>Open</Button>
                {/if}
                <Button
                  size="icon"
                  variant="ghost"
                  class="h-6 w-6"
                  onclick={() => startRename(ws.id, ws.title)}
                  title="Rename workspace"
                  aria-label="Rename {ws.title}"
                >
                  <Pencil class="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  class="h-6 w-6"
                  onclick={() => handleDuplicate(ws.id)}
                  title="Duplicate workspace"
                  aria-label="Duplicate {ws.title}"
                >
                  <Copy class="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  class="h-6 w-6 text-destructive"
                  onclick={() => void handleDelete(ws.id, ws.title)}
                  title="Delete workspace"
                  aria-label="Delete {ws.title}"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                </Button>
              </div>
            {/if}
          </div>
        {/each}
      </div>
    {:else}
      <div class="space-y-3">
        <label class="block space-y-1 text-xs">
          <span class="font-medium text-foreground">Workspace Name (optional)</span>
          <Input
            bind:value={newWorkspaceTitle}
            placeholder="Leave empty to use template name..."
          />
        </label>

        <div class="max-h-[48vh] space-y-1.5 overflow-y-auto pr-1">
          {#each ALL_PRESETS as preset (preset.id)}
            {@const fw = detectWorkspaceFramework(preset.files)}
            <div class="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs">
              <div class="min-w-0">
                <div class="font-medium text-foreground">{preset.title}</div>
                <div class="text-[11px] text-muted-foreground">
                  {Object.keys(preset.files).length} file(s) ·
                  {preset.executionMode === 'pseudo-fullstack'
                    ? 'Pseudo Fullstack (routes/)'
                    : `entry: ${preset.entryFile}`}
                </div>
              </div>
              <div class="flex shrink-0 items-center gap-2">
                <Badge variant="outline" class="uppercase">{fw}</Badge>
                {#if preset.executionMode === 'pseudo-fullstack'}
                  <Badge variant="outline">Fullstack</Badge>
                {/if}
                <Button size="xs" onclick={() => createFromTemplate(preset.id)}>
                  <Plus class="h-3 w-3" />
                  <span>Create</span>
                </Button>
              </div>
            </div>
          {/each}
        </div>
      </div>
    {/if}
  </div>
</Dialog>
