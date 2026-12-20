<script lang="ts">
  import { Collapsible as CollapsiblePrimitive, ContextMenu as ContextMenuPrimitive } from 'bits-ui';
  import { ChevronRight, FileCode2, Folder, FolderOpen, FilePlus2, Pencil, Play, Trash2 } from '@lucide/svelte';
  import { cn } from '$lib/utils';
  import Self from './TreeView.svelte';

  export interface TreeNode {
    name: string;
    path: string;
    type: 'folder' | 'file';
    children?: TreeNode[];
  }

  interface Props {
    nodes: TreeNode[];
    selectedPath: string;
    entryFilePath?: string;
    isEntryMode?: boolean;
    diagnosticsCountByPath?: Record<string, number>;
    gitStatusByPath?: Record<string, 'added' | 'modified' | 'deleted'>;
    onSelect: (path: string) => void;
    onCreateInFolder?: (folderPath: string) => void;
    onSetEntryFile?: (path: string) => void;
    onRenameFile?: (path: string) => void;
    onDeleteFile?: (path: string) => void;
  }

  let {
    nodes,
    selectedPath,
    entryFilePath = '',
    isEntryMode = true,
    diagnosticsCountByPath = {},
    gitStatusByPath = {},
    onSelect,
    onCreateInFolder,
    onSetEntryFile,
    onRenameFile,
    onDeleteFile,
  }: Props = $props();

  let openFolders = $state<Record<string, boolean>>({});

  function isFolderOpen(path: string): boolean {
    return openFolders[path] ?? true;
  }

  function setFolderOpen(path: string, val: boolean): void {
    openFolders[path] = val;
  }

  function gitBadgeClass(status: 'added' | 'modified' | 'deleted'): string {
    if (status === 'added') return 'text-emerald-400';
    if (status === 'deleted') return 'text-destructive';
    return 'text-amber-400';
  }
</script>

<ul class="space-y-0.5 text-xs select-none" role="tree">
  {#each nodes as node (node.path)}
    {#if node.type === 'folder'}
      {@const isOpen = isFolderOpen(node.path)}
      <li role="treeitem" aria-expanded={isOpen} aria-selected={false}>
        <ContextMenuPrimitive.Root>
          <ContextMenuPrimitive.Trigger>
            {#snippet child({ props })}
              <div {...props}>
                <CollapsiblePrimitive.Root
                  open={isOpen}
                  onOpenChange={(v) => setFolderOpen(node.path, v)}
                >
                  <CollapsiblePrimitive.Trigger
                    class="flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-muted-foreground hover:bg-accent hover:text-accent-foreground cursor-pointer"
                  >
                    <ChevronRight
                      class={cn('h-3.5 w-3.5 shrink-0 transition-transform', isOpen && 'rotate-90')}
                    />
                    {#if isOpen}
                      <FolderOpen class="h-3.5 w-3.5 shrink-0 text-sky-400" />
                    {:else}
                      <Folder class="h-3.5 w-3.5 shrink-0 text-sky-400" />
                    {/if}
                    <span class="truncate font-medium text-foreground/90">{node.name}</span>
                  </CollapsiblePrimitive.Trigger>

                  <CollapsiblePrimitive.Content class="ml-3 border-l border-border/70 pl-1.5 pt-0.5">
                    <Self
                      nodes={node.children ?? []}
                      {selectedPath}
                      {entryFilePath}
                      {isEntryMode}
                      {diagnosticsCountByPath}
                      {gitStatusByPath}
                      {onSelect}
                      {onCreateInFolder}
                      {onSetEntryFile}
                      {onRenameFile}
                      {onDeleteFile}
                    />
                  </CollapsiblePrimitive.Content>
                </CollapsiblePrimitive.Root>
              </div>
            {/snippet}
          </ContextMenuPrimitive.Trigger>

          <ContextMenuPrimitive.Portal>
            <ContextMenuPrimitive.Content
              class="z-50 min-w-[160px] rounded-md border border-border bg-popover p-1 text-xs text-popover-foreground shadow-lg"
            >
              <ContextMenuPrimitive.Item
                class="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-accent cursor-pointer outline-none"
                onSelect={() => onCreateInFolder?.(node.path)}
              >
                <FilePlus2 class="h-3.5 w-3.5" />
                <span>New File Here</span>
              </ContextMenuPrimitive.Item>
            </ContextMenuPrimitive.Content>
          </ContextMenuPrimitive.Portal>
        </ContextMenuPrimitive.Root>
      </li>
    {:else}
      {@const diagCount = diagnosticsCountByPath[node.path] ?? 0}
      {@const gitStatus = gitStatusByPath[node.path]}
      {@const active = selectedPath === node.path}
      {@const isEntry = entryFilePath === node.path}
      <li role="treeitem" aria-selected={active}>
        <ContextMenuPrimitive.Root>
          <ContextMenuPrimitive.Trigger>
            {#snippet child({ props })}
              <button
                {...props}
                type="button"
                onclick={() => onSelect(node.path)}
                class={cn(
                  'flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left transition-colors cursor-pointer',
                  active
                    ? 'bg-accent text-accent-foreground font-medium'
                    : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                )}
              >
                <FileCode2 class="h-3.5 w-3.5 shrink-0 text-primary/80" />
                <span class="min-w-0 flex-1 truncate">{node.name}</span>
                {#if isEntry}
                  <span
                    class={cn(
                      'shrink-0 rounded px-1 py-0.25 font-mono text-[9px] font-semibold uppercase tracking-wide',
                      isEntryMode
                        ? 'bg-primary/15 text-primary'
                        : 'bg-muted text-muted-foreground',
                    )}
                    title={isEntryMode
                      ? 'Current execution entry file'
                      : 'Entry file (currently running in Pseudo Fullstack routes/ mode)'}
                  >
                    ENTRY
                  </span>
                {/if}
                {#if diagCount > 0}
                  <span
                    class="rounded-full bg-destructive/20 px-1.5 text-[10px] font-semibold text-destructive"
                    title="{diagCount} syntax issue(s)"
                  >
                    {diagCount}
                  </span>
                {/if}
                {#if gitStatus}
                  <span
                    class={cn('font-mono text-[10px] font-bold', gitBadgeClass(gitStatus))}
                    title="Git status: {gitStatus}"
                  >
                    {gitStatus === 'added' ? 'A' : gitStatus === 'deleted' ? 'D' : 'M'}
                  </span>
                {/if}
              </button>
            {/snippet}
          </ContextMenuPrimitive.Trigger>

          <ContextMenuPrimitive.Portal>
            <ContextMenuPrimitive.Content
              class="z-50 min-w-[160px] rounded-md border border-border bg-popover p-1 text-xs text-popover-foreground shadow-lg"
            >
              {#if !isEntry && onSetEntryFile}
                <ContextMenuPrimitive.Item
                  class="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-accent cursor-pointer outline-none"
                  onSelect={() => onSetEntryFile?.(node.path)}
                >
                  <Play class="h-3.5 w-3.5 text-primary" />
                  <span>Set as Entry File</span>
                </ContextMenuPrimitive.Item>
              {/if}
              <ContextMenuPrimitive.Item
                class="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-accent cursor-pointer outline-none"
                onSelect={() => onRenameFile?.(node.path)}
              >
                <Pencil class="h-3.5 w-3.5" />
                <span>Rename</span>
              </ContextMenuPrimitive.Item>
              <ContextMenuPrimitive.Item
                class="flex items-center gap-2 rounded px-2 py-1.5 text-destructive hover:bg-destructive/15 cursor-pointer outline-none"
                onSelect={() => onDeleteFile?.(node.path)}
              >
                <Trash2 class="h-3.5 w-3.5" />
                <span>Delete</span>
              </ContextMenuPrimitive.Item>
            </ContextMenuPrimitive.Content>
          </ContextMenuPrimitive.Portal>
        </ContextMenuPrimitive.Root>
      </li>
    {/if}
  {/each}
</ul>
