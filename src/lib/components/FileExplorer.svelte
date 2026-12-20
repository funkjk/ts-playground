<script lang="ts">
  import { FilePlus2, Minus } from '@lucide/svelte';
  import { toast } from 'svelte-sonner';
  import Button from '$lib/components/ui/button/Button.svelte';
  import ScrollArea from '$lib/components/ui/scroll-area/ScrollArea.svelte';
  import TreeView, { type TreeNode } from '$lib/components/ui/tree-view/TreeView.svelte';
  import { workspaceState } from '$lib/state/workspace.svelte';
  import { analysisState } from '$lib/state/analysis.svelte';
  import { gitState } from '$lib/state/git.svelte';

  interface Props {
    onMinimize: () => void;
  }

  let { onMinimize }: Props = $props();

  let creatingInPrefix = $state<string | null>(null);
  let newFilePath = $state('');

  function buildTree(paths: string[]): TreeNode[] {
    const root: TreeNode[] = [];
    const folderMap = new Map<string, TreeNode>();

    for (const fullPath of paths) {
      const parts = fullPath.split('/');
      let currentList = root;
      let prefix = '';

      for (let i = 0; i < parts.length; i++) {
        const segment = parts[i]!;
        prefix = prefix ? `${prefix}/${segment}` : segment;
        const isLast = i === parts.length - 1;

        if (isLast) {
          currentList.push({ name: segment, path: fullPath, type: 'file' });
        } else {
          let folder = folderMap.get(prefix);
          if (!folder) {
            folder = { name: segment, path: prefix, type: 'folder', children: [] };
            folderMap.set(prefix, folder);
            currentList.push(folder);
          }
          currentList = folder.children!;
        }
      }
    }

    const sortNodes = (list: TreeNode[]): TreeNode[] => {
      list.sort((a, b) => {
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
      for (const n of list) {
        if (n.children) sortNodes(n.children);
      }
      return list;
    };

    return sortNodes(root);
  }

  let treeNodes = $derived(buildTree(workspaceState.filePaths));

  let diagCounts = $derived.by(() => {
    const map: Record<string, number> = {};
    for (const d of analysisState.report.diagnostics) {
      map[d.filePath] = (map[d.filePath] ?? 0) + 1;
    }
    return map;
  });

  function startCreate(prefix = ''): void {
    creatingInPrefix = prefix;
    newFilePath = prefix ? `${prefix}/new-file.ts` : 'utils.ts';
  }

  function submitCreate(): void {
    const path = newFilePath.trim();
    if (!path) {
      creatingInPrefix = null;
      return;
    }
    try {
      workspaceState.createFile(path, '');
      analysisState.scheduleAnalyze();
      creatingInPrefix = null;
      newFilePath = '';
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  function handleSetEntryFile(path: string): void {
    try {
      workspaceState.setEntryFile(path);
      toast.success(`Entry file set to ${path}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  function handleRename(path: string): void {
    const next = window.prompt('Rename file to:', path);
    if (!next || next === path) return;
    try {
      workspaceState.renameFile(path, next);
      analysisState.scheduleAnalyze();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  function handleDelete(path: string): void {
    if (!window.confirm(`Delete "${path}"?`)) return;
    try {
      workspaceState.deleteFile(path);
      analysisState.scheduleAnalyze();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }
</script>

<div class="flex h-full min-h-0 flex-col bg-card/50">
  <div class="flex h-8 shrink-0 items-center justify-between border-b border-border px-2.5">
    <span class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
      Files
    </span>
    <div class="flex items-center gap-0.5">
      <Button
        variant="ghost"
        size="icon"
        class="h-6 w-6"
        onclick={() => startCreate('')}
        title="New file"
        aria-label="New file"
      >
        <FilePlus2 class="h-3.5 w-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        class="h-6 w-6"
        onclick={onMinimize}
        title="Minimize Files panel"
        aria-label="Minimize Files panel"
      >
        <Minus class="h-3.5 w-3.5" />
      </Button>
    </div>
  </div>

  {#if creatingInPrefix !== null}
    <form
      class="flex items-center gap-1 border-b border-border bg-muted/40 p-1.5"
      onsubmit={(e) => {
        e.preventDefault();
        submitCreate();
      }}
    >
      <input
        type="text"
        bind:value={newFilePath}
        placeholder="src/example.ts"
        class="h-6 min-w-0 flex-1 rounded border border-input bg-background px-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
      />
      <Button type="submit" size="xs">Add</Button>
    </form>
  {/if}

  <ScrollArea class="min-h-0 flex-1 p-1.5">
    <TreeView
      nodes={treeNodes}
      selectedPath={workspaceState.activeFile}
      entryFilePath={workspaceState.current.entryFile}
      isEntryMode={workspaceState.current.executionMode === 'entry'}
      diagnosticsCountByPath={diagCounts}
      gitStatusByPath={gitState.changeStatusByPath}
      onSelect={(path) => workspaceState.setActiveFile(path)}
      onCreateInFolder={(folder) => startCreate(folder)}
      onSetEntryFile={handleSetEntryFile}
      onRenameFile={handleRename}
      onDeleteFile={handleDelete}
    />
  </ScrollArea>
</div>
