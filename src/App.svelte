<script lang="ts">
  import { onMount } from 'svelte';
  import { ModeWatcher, setMode } from 'mode-watcher';
  import { Toaster } from 'svelte-sonner';
  import { PaneGroup, Pane, PaneResizer } from 'paneforge';
  import { AlertTriangle, ShieldAlert } from '@lucide/svelte';
  import HeaderBar from '$lib/components/HeaderBar.svelte';
  import FileExplorer from '$lib/components/FileExplorer.svelte';
  import EditorTabs from '$lib/components/EditorTabs.svelte';
  import CodeEditor from '$lib/components/CodeEditor.svelte';
  import OutputPanel from '$lib/components/OutputPanel.svelte';
  import AiPanel from '$lib/components/AiPanel.svelte';
  import AiSettingsDialog from '$lib/components/AiSettingsDialog.svelte';
  import SnippetsDialog from '$lib/components/SnippetsDialog.svelte';
  import GitSyncDialog from '$lib/components/GitSyncDialog.svelte';
  import { attachGlobalShortcuts } from '$lib/utils/shortcuts';
  import { workspaceState } from '$lib/state/workspace.svelte';
  import { executionState } from '$lib/state/execution.svelte';
  import { aiState } from '$lib/state/ai.svelte';
  import { analysisState } from '$lib/state/analysis.svelte';
  import { uiState, type MobilePane } from '$lib/state/ui.svelte';

  type CollapsiblePaneApi = {
    collapse: () => void;
    expand: () => void;
    isCollapsed: () => boolean;
  };

  let filesPaneApi: CollapsiblePaneApi | undefined = $state();
  let editorPaneApi: CollapsiblePaneApi | undefined = $state();
  let outputPaneApi: CollapsiblePaneApi | undefined = $state();
  let aiPaneApi: CollapsiblePaneApi | undefined = $state();

  function runCurrent(): void {
    void executionState.run();
  }

  function handleWorkspaceLoadedFromTemplate(): void {
    if (workspaceState.filePaths.length > 1 && filesPaneApi?.isCollapsed()) {
      filesPaneApi.expand();
      uiState.setPaneCollapsed('files', false);
    }
    runCurrent();
  }

  function handleTogglePane(pane: 'files' | 'editor' | 'output' | 'ai'): void {
    if (uiState.isMobileViewport) {
      uiState.activeMobilePane = pane;
      return;
    }

    const api =
      pane === 'files'
        ? filesPaneApi
        : pane === 'editor'
          ? editorPaneApi
          : pane === 'output'
            ? outputPaneApi
            : aiPaneApi;

    if (!api) return;
    if (api.isCollapsed()) {
      api.expand();
      uiState.setPaneCollapsed(pane, false);
    } else {
      api.collapse();
      uiState.setPaneCollapsed(pane, true);
    }
  }

  function minimizePane(pane: 'files' | 'editor' | 'output' | 'ai'): void {
    const api =
      pane === 'files'
        ? filesPaneApi
        : pane === 'editor'
          ? editorPaneApi
          : pane === 'output'
            ? outputPaneApi
            : aiPaneApi;
    api?.collapse();
    uiState.setPaneCollapsed(pane, true);
  }

  onMount(() => {
    setMode(uiState.theme);

    const updateViewport = () => {
      uiState.isMobileViewport = window.innerWidth < 900;
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);

    const flushDraft = () => {
      workspaceState.flushDraftSave();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        workspaceState.flushDraftSave();
      }
    };
    window.addEventListener('pagehide', flushDraft);
    window.addEventListener('beforeunload', flushDraft);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const detachShortcuts = attachGlobalShortcuts({
      onRun: runCurrent,
      onFocusAi: () => {
        if (aiPaneApi?.isCollapsed()) {
          aiPaneApi.expand();
        }
        uiState.requestFocusAi();
      },
      onEscape: () => {
        if (aiState.isStreaming) aiState.cancelStream();
      },
    });

    void (async () => {
      await Promise.all([workspaceState.init(), aiState.init()]);
      await analysisState.runNow();

      // Apply persisted collapsed states after mount
      if (uiState.prefs.layout.filesCollapsed && workspaceState.filePaths.length <= 1) {
        filesPaneApi?.collapse();
      }
      if (uiState.prefs.layout.editorCollapsed) editorPaneApi?.collapse();
      if (uiState.prefs.layout.outputCollapsed) outputPaneApi?.collapse();
      if (uiState.prefs.layout.aiCollapsed) aiPaneApi?.collapse();
    })();

    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('pagehide', flushDraft);
      window.removeEventListener('beforeunload', flushDraft);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      detachShortcuts();
    };
  });

  function handleCodeChange(nextValue: string): void {
    workspaceState.updateFileContent(workspaceState.activeFile, nextValue);
    analysisState.scheduleAnalyze();
  }

  const mobileTabs: Array<{ id: MobilePane; label: string }> = [
    { id: 'files', label: 'Files' },
    { id: 'editor', label: 'Editor' },
    { id: 'output', label: 'Output' },
    { id: 'ai', label: 'AI' },
  ];
</script>

<ModeWatcher defaultMode="dark" />
<Toaster position="bottom-right" richColors />

<div class="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
  <HeaderBar onTogglePane={handleTogglePane} onRun={runCurrent} />

  {#if uiState.isMobileViewport}
    <div class="flex shrink-0 border-b border-border bg-muted/40">
      {#each mobileTabs as tab (tab.id)}
        <button
          type="button"
          onclick={() => (uiState.activeMobilePane = tab.id)}
          class="flex-1 border-b-2 py-2 text-xs font-medium cursor-pointer {uiState.activeMobilePane ===
          tab.id
            ? 'border-primary text-foreground'
            : 'border-transparent text-muted-foreground'}"
        >
          {tab.label}
        </button>
      {/each}
    </div>

    <div class="min-h-0 flex-1 overflow-hidden">
      {#if uiState.activeMobilePane === 'files'}
        <FileExplorer onMinimize={() => (uiState.activeMobilePane = 'editor')} />
      {:else if uiState.activeMobilePane === 'editor'}
        <div class="flex h-full min-h-0 flex-col">
          <EditorTabs onMinimizeEditor={() => (uiState.activeMobilePane = 'output')} />
          <div class="min-h-0 flex-1">
            {#if workspaceState.activeVirtualFile}
              <CodeEditor
                value={workspaceState.activeVirtualFile.content}
                language={workspaceState.activeVirtualFile.language}
                theme={uiState.theme}
                diagnostics={analysisState.activeFileDiagnostics}
                onChange={handleCodeChange}
                onRunShortcut={runCurrent}
                onFocusAiShortcut={() => uiState.requestFocusAi()}
              />
            {/if}
          </div>
        </div>
      {:else if uiState.activeMobilePane === 'output'}
        <OutputPanel onMinimize={() => (uiState.activeMobilePane = 'editor')} />
      {:else}
        <AiPanel
          onMinimize={() => (uiState.activeMobilePane = 'editor')}
          onRunAfterApply={runCurrent}
        />
      {/if}
    </div>
  {:else}
    <!-- Desktop Workbench: Horizontal (Files | Center [Vertical: Editor / Output] | AI), all resizable & collapsible -->
    <div class="min-h-0 flex-1 overflow-hidden">
      <PaneGroup direction="horizontal" autoSaveId="ts-playground-horizontal-v1" class="h-full w-full">
        <Pane
          bind:this={filesPaneApi}
          defaultSize={uiState.prefs.layout.filesSize}
          minSize={12}
          maxSize={32}
          collapsible={true}
          collapsedSize={0}
          onCollapse={() => uiState.setPaneCollapsed('files', true)}
          onExpand={() => uiState.setPaneCollapsed('files', false)}
          class="min-w-0 overflow-hidden"
        >
          <FileExplorer onMinimize={() => minimizePane('files')} />
        </Pane>

        <PaneResizer
          class="w-1 bg-border/60 transition-colors hover:bg-primary/60 data-[resize-handle-active]:bg-primary cursor-col-resize"
        />

        <Pane defaultSize={54} minSize={24} class="min-w-0 overflow-hidden">
          <PaneGroup direction="vertical" autoSaveId="ts-playground-vertical-v1" class="h-full w-full">
            <Pane
              bind:this={editorPaneApi}
              defaultSize={uiState.prefs.layout.editorSize}
              minSize={15}
              collapsible={true}
              collapsedSize={0}
              onCollapse={() => uiState.setPaneCollapsed('editor', true)}
              onExpand={() => uiState.setPaneCollapsed('editor', false)}
              class="min-h-0 overflow-hidden"
            >
              <div class="flex h-full min-h-0 flex-col">
                <EditorTabs onMinimizeEditor={() => minimizePane('editor')} />
                <div class="min-h-0 flex-1 overflow-hidden">
                  {#if workspaceState.activeVirtualFile}
                    <CodeEditor
                      value={workspaceState.activeVirtualFile.content}
                      language={workspaceState.activeVirtualFile.language}
                      theme={uiState.theme}
                      diagnostics={analysisState.activeFileDiagnostics}
                      onChange={handleCodeChange}
                      onRunShortcut={runCurrent}
                      onFocusAiShortcut={() => {
                        if (aiPaneApi?.isCollapsed()) aiPaneApi.expand();
                        uiState.requestFocusAi();
                      }}
                    />
                  {/if}
                </div>
                <!-- Mini Editor Status Bar -->
                <div class="flex h-6 shrink-0 items-center justify-between gap-2 border-t border-border bg-muted/30 px-2.5 font-mono text-[11px] text-muted-foreground">
                  <div class="flex items-center gap-3 truncate">
                    <span>{analysisState.report.stats.lines} lines</span>
                    <span>~{analysisState.report.stats.estimatedTokens} tokens</span>
                    <span>{analysisState.report.externalPackages.length} npm pkg(s)</span>
                  </div>
                  <div class="flex items-center gap-2">
                    {#if analysisState.report.diagnostics.length > 0}
                      <button
                        type="button"
                        onclick={() => {
                          if (outputPaneApi?.isCollapsed()) outputPaneApi.expand();
                          uiState.activeOutputTab = 'problems';
                        }}
                        class="inline-flex items-center gap-1 text-destructive hover:underline cursor-pointer"
                      >
                        <AlertTriangle class="h-3 w-3" />
                        <span>{analysisState.report.diagnostics.length} err</span>
                      </button>
                    {/if}
                    {#if analysisState.report.secretFindings.length > 0}
                      <button
                        type="button"
                        onclick={() => {
                          if (outputPaneApi?.isCollapsed()) outputPaneApi.expand();
                          uiState.activeOutputTab = 'problems';
                        }}
                        class="inline-flex items-center gap-1 text-amber-400 hover:underline cursor-pointer"
                      >
                        <ShieldAlert class="h-3 w-3" />
                        <span>{analysisState.report.secretFindings.length} secret</span>
                      </button>
                    {/if}
                    <span class="opacity-75">
                      {analysisState.usingWasm ? 'oxc Wasm' : 'JS Analyzer'}
                    </span>
                  </div>
                </div>
              </div>
            </Pane>

            <PaneResizer
              class="h-1 bg-border/60 transition-colors hover:bg-primary/60 data-[resize-handle-active]:bg-primary cursor-row-resize"
            />

            <Pane
              bind:this={outputPaneApi}
              defaultSize={uiState.prefs.layout.outputSize}
              minSize={15}
              collapsible={true}
              collapsedSize={0}
              onCollapse={() => uiState.setPaneCollapsed('output', true)}
              onExpand={() => uiState.setPaneCollapsed('output', false)}
              class="min-h-0 overflow-hidden"
            >
              <OutputPanel onMinimize={() => minimizePane('output')} />
            </Pane>
          </PaneGroup>
        </Pane>

        <PaneResizer
          class="w-1 bg-border/60 transition-colors hover:bg-primary/60 data-[resize-handle-active]:bg-primary cursor-col-resize"
        />

        <Pane
          bind:this={aiPaneApi}
          defaultSize={uiState.prefs.layout.aiSize}
          minSize={18}
          maxSize={45}
          collapsible={true}
          collapsedSize={0}
          onCollapse={() => uiState.setPaneCollapsed('ai', true)}
          onExpand={() => uiState.setPaneCollapsed('ai', false)}
          class="min-w-0 overflow-hidden"
        >
          <AiPanel onMinimize={() => minimizePane('ai')} onRunAfterApply={runCurrent} />
        </Pane>
      </PaneGroup>
    </div>
  {/if}
</div>

<AiSettingsDialog />
<SnippetsDialog onLoaded={handleWorkspaceLoadedFromTemplate} />
<GitSyncDialog />
