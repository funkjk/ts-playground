<script lang="ts">
  import { Minus, Plus, X } from '@lucide/svelte';
  import { toast } from 'svelte-sonner';
  import Button from '$lib/components/ui/button/Button.svelte';
  import { cn } from '$lib/utils';
  import { workspaceState } from '$lib/state/workspace.svelte';
  import { analysisState } from '$lib/state/analysis.svelte';

  interface Props {
    onMinimizeEditor: () => void;
  }

  let { onMinimizeEditor }: Props = $props();

  function addQuickFile(): void {
    const nextName = window.prompt('New file path (e.g. src/helper.ts or routes/api/hello/+server.ts):', 'helper.ts');
    if (!nextName) return;
    try {
      workspaceState.createFile(nextName, '');
      analysisState.scheduleAnalyze();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  function closeFile(path: string, e: MouseEvent): void {
    e.stopPropagation();
    if (workspaceState.filePaths.length <= 1) return;
    if (!window.confirm(`Delete "${path}"?`)) return;
    try {
      workspaceState.deleteFile(path);
      analysisState.scheduleAnalyze();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }
</script>

<div class="flex h-8 shrink-0 items-center justify-between border-b border-border bg-muted/40 px-1.5">
  <div class="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
    {#each workspaceState.filePaths as path (path)}
      {@const active = workspaceState.activeFile === path}
      {@const diagCount = analysisState.diagnosticsCountForFile(path)}
      <div
        role="tab"
        tabindex="0"
        aria-selected={active}
        onclick={() => workspaceState.setActiveFile(path)}
        onkeydown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') workspaceState.setActiveFile(path);
        }}
        class={cn(
          'group flex h-7 shrink-0 items-center gap-1.5 rounded-t border-b-2 px-2.5 text-xs transition-colors cursor-pointer select-none',
          active
            ? 'border-primary bg-background text-foreground font-medium'
            : 'border-transparent text-muted-foreground hover:text-foreground',
        )}
      >
        <span class="max-w-[180px] truncate">{path}</span>
        {#if diagCount > 0}
          <span class="h-1.5 w-1.5 rounded-full bg-destructive" title="{diagCount} error(s)"></span>
        {/if}
        {#if workspaceState.filePaths.length > 1}
          <button
            type="button"
            class="opacity-0 group-hover:opacity-100 hover:text-destructive cursor-pointer"
            onclick={(e) => closeFile(path, e)}
            aria-label="Delete {path}"
          >
            <X class="h-3 w-3" />
          </button>
        {/if}
      </div>
    {/each}
    <Button
      variant="ghost"
      size="icon"
      class="h-6 w-6 shrink-0"
      onclick={addQuickFile}
      title="Add file"
      aria-label="Add file"
    >
      <Plus class="h-3.5 w-3.5" />
    </Button>
  </div>

  <Button
    variant="ghost"
    size="icon"
    class="h-6 w-6 shrink-0"
    onclick={onMinimizeEditor}
    title="Minimize Editor panel"
    aria-label="Minimize Editor panel"
  >
    <Minus class="h-3.5 w-3.5" />
  </Button>
</div>
