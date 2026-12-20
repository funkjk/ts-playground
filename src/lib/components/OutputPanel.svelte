<script lang="ts">
  import { onMount } from 'svelte';
  import { Tabs as TabsPrimitive } from 'bits-ui';
  import { AlertTriangle, CheckCircle2, Globe, Minus, Trash2 } from '@lucide/svelte';
  import Button from '$lib/components/ui/button/Button.svelte';
  import Badge from '$lib/components/ui/badge/Badge.svelte';
  import Tabs, { type TabItem } from '$lib/components/ui/tabs/Tabs.svelte';
  import ScrollArea from '$lib/components/ui/scroll-area/ScrollArea.svelte';
  import { formatSerializedValue } from '$lib/sandbox/serializer';
  import { sandboxRunner } from '$lib/sandbox/runner';
  import { executionState } from '$lib/state/execution.svelte';
  import { analysisState } from '$lib/state/analysis.svelte';
  import { workspaceState } from '$lib/state/workspace.svelte';
  import { uiState, type OutputTab } from '$lib/state/ui.svelte';

  interface Props {
    onMinimize: () => void;
  }

  let { onMinimize }: Props = $props();

  let previewMountEl: HTMLDivElement | undefined = $state();
  let routeInput = $state('/');

  $effect(() => {
    routeInput = executionState.session.currentRoute || '/';
  });

  onMount(() => {
    sandboxRunner.attachContainer(previewMountEl ?? null);
    return () => {
      sandboxRunner.attachContainer(null);
    };
  });

  let errorCount = $derived(
    executionState.session.consoleEntries.filter(
      (e) => e.level === 'error' || e.level === 'runtime-error',
    ).length,
  );

  let problemCount = $derived(
    analysisState.report.diagnostics.length +
      analysisState.report.circularPaths.length +
      analysisState.report.secretFindings.length,
  );

  let tabItems = $derived.by<TabItem[]>(() => {
    const items: TabItem[] = [
      {
        value: 'console',
        label: 'Console',
        badge: executionState.session.consoleEntries.length,
        badgeVariant: errorCount > 0 ? 'error' : 'default',
      },
      { value: 'preview', label: 'Preview' },
      {
        value: 'problems',
        label: 'Problems & Graph',
        badge: problemCount,
        badgeVariant:
          analysisState.report.diagnostics.length > 0
            ? 'error'
            : problemCount > 0
              ? 'warning'
              : 'default',
      },
    ];
    if (workspaceState.current.executionMode === 'pseudo-fullstack' || executionState.session.ssrHtml) {
      items.push({ value: 'ssr', label: 'SSR HTML' });
      items.push({
        value: 'api',
        label: 'API Log',
        badge: executionState.session.pseudoApiLogs.length,
      });
    }
    return items;
  });

  function levelStyle(level: string): string {
    switch (level) {
      case 'warn':
        return 'border-l-amber-500 bg-amber-500/5 text-amber-300';
      case 'error':
      case 'runtime-error':
        return 'border-l-destructive bg-destructive/10 text-destructive';
      case 'system':
        return 'border-l-sky-500 bg-sky-500/10 text-sky-400';
      default:
        return 'border-l-transparent text-foreground';
    }
  }
</script>

<div class="flex h-full min-h-0 flex-col bg-background">
  <Tabs
    value={uiState.activeOutputTab}
    onValueChange={(v) => (uiState.activeOutputTab = v as OutputTab)}
    items={tabItems}
  >
    {#snippet trailing()}
      {#if executionState.session.durationMs !== undefined && executionState.session.status === 'completed'}
        <span class="hidden text-[11px] text-muted-foreground sm:inline">
          {executionState.session.durationMs}ms
        </span>
      {/if}
      <Button
        variant="ghost"
        size="icon"
        class="h-6 w-6"
        onclick={() => executionState.clearConsole()}
        title="Clear output"
        aria-label="Clear output"
      >
        <Trash2 class="h-3.5 w-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        class="h-6 w-6"
        onclick={onMinimize}
        title="Minimize Output panel"
        aria-label="Minimize Output panel"
      >
        <Minus class="h-3.5 w-3.5" />
      </Button>
    {/snippet}

    <TabsPrimitive.Content value="console" class="h-full min-h-0">
      <ScrollArea class="h-full">
        <div class="divide-y divide-border/50 font-mono text-xs">
          {#if executionState.session.consoleEntries.length === 0}
            <div class="p-4 text-muted-foreground">
              Press <kbd class="rounded border border-border px-1 py-0.5 text-[10px]">Ctrl+Enter</kbd>
              or click <strong>Run</strong> to execute TypeScript in the isolated sandbox.
            </div>
          {:else}
            {#each executionState.session.consoleEntries as entry (entry.id)}
              <div class="border-l-2 px-3 py-1.5 {levelStyle(entry.level)}">
                <div class="flex items-start gap-2">
                  <span class="shrink-0 text-[10px] uppercase opacity-60">[{entry.level}]</span>
                  <pre class="min-w-0 flex-1 whitespace-pre-wrap break-words">{entry.args
                      .map((a) => formatSerializedValue(a))
                      .join(' ')}</pre>
                </div>
                {#if entry.stack}
                  <pre class="mt-1 whitespace-pre-wrap pl-12 text-[11px] opacity-75">{entry.stack}</pre>
                {/if}
              </div>
            {/each}
          {/if}
        </div>
      </ScrollArea>
    </TabsPrimitive.Content>

    <!-- Keep Preview mounted in DOM (hidden when inactive) so the live sandbox iframe survives tab switches -->
    <div
      class="flex h-full min-h-0 flex-col {uiState.activeOutputTab === 'preview' ? '' : 'hidden'}"
    >
      {#if workspaceState.current.executionMode === 'pseudo-fullstack'}
        <form
          class="flex shrink-0 items-center gap-1.5 border-b border-border bg-muted/30 px-2 py-1"
          onsubmit={(e) => {
            e.preventDefault();
            executionState.navigateRoute(routeInput);
          }}
        >
          <Globe class="h-3.5 w-3.5 text-muted-foreground" />
          <input
            type="text"
            bind:value={routeInput}
            placeholder="/ or /users/42"
            class="h-6 min-w-0 flex-1 rounded border border-input bg-background px-2 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <Button type="submit" size="xs" variant="secondary">Go</Button>
        </form>
      {/if}
      <div bind:this={previewMountEl} class="min-h-0 flex-1 bg-background"></div>
    </div>

    <TabsPrimitive.Content value="problems" class="h-full min-h-0">
      <ScrollArea class="h-full p-3 text-xs">
        <div class="space-y-4">
          <div class="flex flex-wrap items-center gap-2">
            <Badge variant={analysisState.usingWasm ? 'success' : 'secondary'}>
              {analysisState.usingWasm ? 'Rust Wasm (oxc AST) Active' : 'Fallback Analyzer'}
            </Badge>
            <span class="text-muted-foreground">
              {analysisState.report.stats.lines} lines · {analysisState.report.stats.chars} chars · ~{analysisState.report.stats.estimatedTokens} tokens
            </span>
          </div>

          <section>
            <h4 class="mb-1.5 font-semibold text-foreground">
              Syntax Diagnostics ({analysisState.report.diagnostics.length})
            </h4>
            {#if analysisState.report.diagnostics.length === 0}
              <p class="flex items-center gap-1.5 text-emerald-500">
                <CheckCircle2 class="h-3.5 w-3.5" /> No syntax errors detected.
              </p>
            {:else}
              <ul class="space-y-1 font-mono">
                {#each analysisState.report.diagnostics as d, i (`${d.filePath}:${d.line}:${i}`)}
                  <li class="rounded border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-destructive">
                    <span class="font-semibold">{d.filePath}:{d.line}:{d.column}</span> — {d.message}
                  </li>
                {/each}
              </ul>
            {/if}
          </section>

          {#if analysisState.report.secretFindings.length > 0}
            <section>
              <h4 class="mb-1.5 flex items-center gap-1.5 font-semibold text-amber-400">
                <AlertTriangle class="h-3.5 w-3.5" />
                Potential Secrets Detected ({analysisState.report.secretFindings.length})
              </h4>
              <ul class="space-y-1 font-mono">
                {#each analysisState.report.secretFindings as s (s.id)}
                  <li class="rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-amber-300">
                    {s.filePath}:{s.line}:{s.column} [{s.kind}] {s.maskedPreview}
                  </li>
                {/each}
              </ul>
            </section>
          {/if}

          <section>
            <h4 class="mb-1.5 font-semibold text-foreground">
              Detected npm Packages ({analysisState.report.externalPackages.length})
            </h4>
            {#if analysisState.report.externalPackages.length === 0}
              <p class="text-muted-foreground">No external npm imports detected.</p>
            {:else}
              <div class="flex flex-wrap gap-1.5">
                {#each analysisState.report.externalPackages as pkg (pkg.specifier)}
                  <Badge variant="outline">{pkg.specifier}</Badge>
                {/each}
              </div>
            {/if}
          </section>

          {#if analysisState.report.dependencyEdges.length > 0 || analysisState.report.circularPaths.length > 0}
            <section>
              <h4 class="mb-1.5 font-semibold text-foreground">
                Workspace Dependency Graph ({analysisState.report.dependencyEdges.length} edges)
              </h4>
              {#if analysisState.report.circularPaths.length > 0}
                <div class="mb-2 rounded border border-amber-500/30 bg-amber-500/10 p-2 text-amber-300">
                  <strong>Circular dependencies detected:</strong>
                  {#each analysisState.report.circularPaths as cycle, i (i)}
                    <div class="font-mono">{cycle.join(' -> ')}</div>
                  {/each}
                </div>
              {/if}
              <ul class="space-y-0.5 font-mono text-muted-foreground">
                {#each analysisState.report.dependencyEdges as edge, i (`${edge.from}-${edge.to}-${i}`)}
                  <li class={edge.resolved ? '' : 'text-destructive'}>
                    {edge.from} → {edge.to} {edge.resolved ? '' : '(unresolved)'}
                  </li>
                {/each}
              </ul>
            </section>
          {/if}
        </div>
      </ScrollArea>
    </TabsPrimitive.Content>

    <TabsPrimitive.Content value="ssr" class="h-full min-h-0">
      <ScrollArea class="h-full p-3 font-mono text-xs">
        {#if executionState.session.ssrHtml}
          <div class="mb-2 text-[11px] text-muted-foreground">
            Rendered SSR HTML for route <strong>{executionState.session.currentRoute}</strong> (isolated sandbox):
          </div>
          <pre class="rounded border border-border bg-muted/40 p-3 whitespace-pre-wrap break-all">{executionState.session.ssrHtml}</pre>
        {:else}
          <p class="text-muted-foreground">Run a Pseudo Fullstack preset to inspect generated SSR HTML.</p>
        {/if}
      </ScrollArea>
    </TabsPrimitive.Content>

    <TabsPrimitive.Content value="api" class="h-full min-h-0">
      <ScrollArea class="h-full p-2 font-mono text-xs">
        {#if executionState.session.pseudoApiLogs.length === 0}
          <p class="p-2 text-muted-foreground">No pseudo /api/* requests captured yet.</p>
        {:else}
          <div class="space-y-1.5">
            {#each executionState.session.pseudoApiLogs as log (log.id)}
              <div class="rounded border border-border bg-card p-2">
                <div class="flex items-center justify-between gap-2">
                  <span>
                    <strong class="text-primary">{log.method}</strong> {log.path}
                  </span>
                  <Badge variant={log.status >= 400 ? 'destructive' : 'success'}>
                    {log.status} · {log.durationMs}ms
                  </Badge>
                </div>
                <pre class="mt-1 max-h-24 overflow-auto text-[11px] text-muted-foreground whitespace-pre-wrap">{log.responsePreview}</pre>
              </div>
            {/each}
          </div>
        {/if}
      </ScrollArea>
    </TabsPrimitive.Content>
  </Tabs>
</div>
