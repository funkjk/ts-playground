<script lang="ts">
  import {
    Bot,
    FolderTree,
    GitBranch,
    Moon,
    PanelBottom,
    PanelLeft,
    PanelRight,
    Play,
    Square,
    Sun,
    Code2,
    Bookmark,
  } from '@lucide/svelte';
  import { setMode } from 'mode-watcher';
  import Button from '$lib/components/ui/button/Button.svelte';
  import Badge from '$lib/components/ui/badge/Badge.svelte';
  import { cn } from '$lib/utils';
  import { ALL_PRESETS, workspaceState } from '$lib/state/workspace.svelte';
  import { executionState } from '$lib/state/execution.svelte';
  import { uiState } from '$lib/state/ui.svelte';
  import { gitState } from '$lib/state/git.svelte';
  import { analysisState } from '$lib/state/analysis.svelte';

  interface Props {
    onTogglePane: (pane: 'files' | 'editor' | 'output' | 'ai') => void;
    onRun: () => void;
  }

  let { onTogglePane, onRun }: Props = $props();

  function handlePresetChange(e: Event): void {
    const id = (e.currentTarget as HTMLSelectElement).value;
    workspaceState.loadPresetById(id);
    if (workspaceState.filePaths.length > 1 && uiState.prefs.layout.filesCollapsed) {
      onTogglePane('files');
    }
    analysisState.scheduleAnalyze();
    onRun();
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

    <select
      aria-label="Select preset"
      value={workspaceState.current.id}
      onchange={handlePresetChange}
      class="h-7 max-w-[200px] rounded-md border border-input bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
    >
      <optgroup label="TypeScript + npm (P1)">
        {#each ALL_PRESETS.filter((p) => p.mode === 'ts') as preset (preset.id)}
          <option value={preset.id}>{preset.title}</option>
        {/each}
      </optgroup>
      <optgroup label="Frameworks & Pseudo Fullstack (P4)">
        {#each ALL_PRESETS.filter((p) => p.mode !== 'ts') as preset (preset.id)}
          <option value={preset.id}>{preset.title}</option>
        {/each}
      </optgroup>
      {#if workspaceState.current.kind !== 'preset'}
        <option value={workspaceState.current.id}>{workspaceState.current.title}</option>
      {/if}
    </select>

    <Badge variant="outline" class="hidden uppercase md:inline-flex">
      {workspaceState.current.mode}
    </Badge>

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
      onclick={() => onTogglePane('files')}
      title="Toggle Files pane"
    >
      <PanelLeft class="h-3.5 w-3.5" />
      <span>Files</span>
    </Button>
    <Button
      variant={uiState.prefs.layout.editorCollapsed ? 'ghost' : 'secondary'}
      size="xs"
      onclick={() => onTogglePane('editor')}
      title="Toggle Editor pane"
    >
      <Code2 class="h-3.5 w-3.5" />
      <span>Editor</span>
    </Button>
    <Button
      variant={uiState.prefs.layout.outputCollapsed ? 'ghost' : 'secondary'}
      size="xs"
      onclick={() => onTogglePane('output')}
      title="Toggle Output pane"
    >
      <PanelBottom class="h-3.5 w-3.5" />
      <span>Output</span>
    </Button>
    <Button
      variant={uiState.prefs.layout.aiCollapsed ? 'ghost' : 'secondary'}
      size="xs"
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
      onclick={() => (uiState.snippetsDialogOpen = true)}
      title="Workspaces & Saved Snippets"
    >
      <Bookmark class="h-3.5 w-3.5" />
      <span class="hidden xl:inline">Snippets</span>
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
