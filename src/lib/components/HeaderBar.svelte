<script lang="ts">
  import {
    Bot,
    FolderTree,
    GitBranch,
    Layers,
    Moon,
    PanelBottom,
    PanelLeft,
    PanelRight,
    Play,
    Plus,
    Square,
    Sun,
    Code2,
    FolderKanban,
  } from '@lucide/svelte';
  import { setMode } from 'mode-watcher';
  import { toast } from 'svelte-sonner';
  import Button from '$lib/components/ui/button/Button.svelte';
  import Badge from '$lib/components/ui/badge/Badge.svelte';
  import { cn } from '$lib/utils';
  import { workspaceState } from '$lib/state/workspace.svelte';
  import { executionState } from '$lib/state/execution.svelte';
  import { uiState } from '$lib/state/ui.svelte';
  import { gitState } from '$lib/state/git.svelte';
  import { analysisState } from '$lib/state/analysis.svelte';

  interface Props {
    onTogglePane: (pane: 'files' | 'editor' | 'output' | 'ai') => void;
    onRun: () => void;
  }

  let { onTogglePane, onRun }: Props = $props();

  const NEW_WORKSPACE_OPTION = '__new_workspace__';

  function handleWorkspaceSelect(e: Event): void {
    const select = e.currentTarget as HTMLSelectElement;
    const id = select.value;
    if (id === NEW_WORKSPACE_OPTION) {
      select.value = workspaceState.current.id;
      uiState.openWorkspacesDialog('templates');
      return;
    }
    workspaceState.openWorkspaceById(id);
    if (workspaceState.filePaths.length > 1 && uiState.prefs.layout.filesCollapsed) {
      onTogglePane('files');
    }
    analysisState.scheduleAnalyze();
  }

  function handleToggleExecutionMode(): void {
    const next =
      workspaceState.current.executionMode === 'pseudo-fullstack' ? 'entry' : 'pseudo-fullstack';
    workspaceState.setExecutionMode(next);
    toast.info(
      next === 'pseudo-fullstack'
        ? 'Execution mode: Pseudo Fullstack (routes/ SSR + /api/*)'
        : `Execution mode: Entry File (${workspaceState.current.entryFile})`,
    );
  }

  function handleThemeToggle(): void {
    const next = uiState.toggleTheme();
    setMode(next);
  }
</script>

<header class="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-2.5">
  <div class="flex min-w-0 items-center gap-2">
    <div class="flex items-center gap-1.5 font-mono text-xs font-bold tracking-tight text-foreground">
      <span class="flex h-6 w-6 items-center justify-center rounded bg-primary text-[11px] text-primary-foreground">
        TS
      </span>
      <span class="hidden sm:inline">ts-playground</span>
    </div>

    <div class="flex items-center gap-1">
      <select
        aria-label="Select workspace"
        value={workspaceState.current.id}
        onchange={handleWorkspaceSelect}
        class="h-7 max-w-[190px] rounded-md border border-input bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
      >
        <optgroup label="My Workspaces">
          {#each workspaceState.workspaces as ws (ws.id)}
            <option value={ws.id}>{ws.title}</option>
          {/each}
        </optgroup>
        <option value={NEW_WORKSPACE_OPTION}>+ New Workspace...</option>
      </select>

      <Button
        variant="outline"
        size="icon"
        class="h-7 w-7"
        onclick={() => uiState.openWorkspacesDialog('templates')}
        title="New Workspace from Template"
        aria-label="New Workspace"
      >
        <Plus class="h-3.5 w-3.5" />
      </Button>
    </div>

    <span class="hidden md:inline-flex" title="Auto-detected framework from workspace files">
      <Badge variant="outline" class="uppercase">
        {workspaceState.detectedFramework}
      </Badge>
    </span>

    <button
      type="button"
      onclick={handleToggleExecutionMode}
      aria-label="Toggle execution mode"
      title={workspaceState.current.executionMode === 'pseudo-fullstack'
        ? 'Pseudo Fullstack mode (routes/ SSR + /api/*). Click to switch to Entry File mode.'
        : `Entry File mode (${workspaceState.current.entryFile}). Click to switch to Pseudo Fullstack mode.`}
      class={cn(
        'hidden h-6 items-center gap-1 rounded border px-1.5 text-[10px] font-medium transition-colors cursor-pointer md:inline-flex',
        workspaceState.current.executionMode === 'pseudo-fullstack'
          ? 'border-violet-500/60 bg-violet-500/15 text-violet-700 dark:text-violet-300'
          : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground',
      )}
    >
      <Layers class="h-3 w-3" />
      <span>
        {workspaceState.current.executionMode === 'pseudo-fullstack' ? 'Fullstack' : 'Entry'}
      </span>
    </button>

    <div class="flex items-center gap-1">
      <Button
        variant="default"
        size="sm"
        onclick={onRun}
        disabled={executionState.isBusy}
        title="Run code (Ctrl/Cmd+Enter)"
      >
        <Play class="h-3.5 w-3.5" />
        <span>{executionState.isBusy ? 'Running...' : 'Run'}</span>
      </Button>
      <Button
        variant="outline"
        size="sm"
        onclick={() => executionState.stopAndReset()}
        title="Stop execution and reset isolated sandbox"
      >
        <Square class="h-3 w-3" />
        <span class="hidden sm:inline">Stop / Reset</span>
      </Button>
    </div>
  </div>

  <div class="hidden items-center gap-0.5 rounded-md border border-border bg-muted/40 p-0.5 lg:flex">
    <Button
      variant={uiState.prefs.layout.filesCollapsed ? 'ghost' : 'secondary'}
      size="xs"
      aria-pressed={!uiState.prefs.layout.filesCollapsed}
      onclick={() => onTogglePane('files')}
      title="Toggle Files pane"
    >
      <PanelLeft class="h-3.5 w-3.5" />
      <span>Files</span>
    </Button>
    <Button
      variant={uiState.prefs.layout.editorCollapsed ? 'ghost' : 'secondary'}
      size="xs"
      aria-pressed={!uiState.prefs.layout.editorCollapsed}
      onclick={() => onTogglePane('editor')}
      title="Toggle Editor pane"
    >
      <Code2 class="h-3.5 w-3.5" />
      <span>Editor</span>
    </Button>
    <Button
      variant={uiState.prefs.layout.outputCollapsed ? 'ghost' : 'secondary'}
      size="xs"
      aria-pressed={!uiState.prefs.layout.outputCollapsed}
      onclick={() => onTogglePane('output')}
      title="Toggle Output pane"
    >
      <PanelBottom class="h-3.5 w-3.5" />
      <span>Output</span>
    </Button>
    <Button
      variant={uiState.prefs.layout.aiCollapsed ? 'ghost' : 'secondary'}
      size="xs"
      aria-pressed={!uiState.prefs.layout.aiCollapsed}
      onclick={() => onTogglePane('ai')}
      title="Toggle AI Assistant pane (Ctrl/Cmd+K)"
    >
      <PanelRight class="h-3.5 w-3.5" />
      <span>AI</span>
    </Button>
  </div>

  <div class="flex items-center gap-1">
    <Button
      variant="ghost"
      size="sm"
      onclick={() => uiState.openWorkspacesDialog('workspaces')}
      title="Manage Workspaces & Templates"
    >
      <FolderKanban class="h-3.5 w-3.5" />
      <span class="hidden xl:inline">Workspaces</span>
    </Button>

    <Button
      variant="ghost"
      size="sm"
      onclick={() => (uiState.gitSyncDialogOpen = true)}
      title="Direct Git Sync (Commit & Push)"
    >
      <GitBranch class="h-3.5 w-3.5" />
      <span class="hidden xl:inline">Git</span>
      {#if gitState.changes.length > 0 && workspaceState.current.gitMeta}
        <span class={cn('rounded-full bg-amber-500/20 px-1.5 text-[10px] font-semibold text-amber-400')}>
          {gitState.changes.length}
        </span>
      {/if}
    </Button>

    <Button
      variant="ghost"
      size="sm"
      onclick={() => (uiState.aiSettingsOpen = true)}
      title="AI Provider & Agent Skills Settings"
    >
      <Bot class="h-3.5 w-3.5" />
      <span class="hidden xl:inline">AI Settings</span>
    </Button>

    <Button
      variant="ghost"
      size="icon"
      onclick={() => onTogglePane('files')}
      class="lg:hidden"
      title="Toggle Files"
      aria-label="Toggle Files"
    >
      <FolderTree class="h-4 w-4" />
    </Button>

    <Button
      variant="ghost"
      size="icon"
      onclick={handleThemeToggle}
      title="Switch color theme"
      aria-label="Switch color theme"
    >
      {#if uiState.theme === 'dark'}
        <Sun class="h-4 w-4" />
      {:else}
        <Moon class="h-4 w-4" />
      {/if}
    </Button>
  </div>
</header>
