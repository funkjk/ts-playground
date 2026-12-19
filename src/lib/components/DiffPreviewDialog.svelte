<script lang="ts">
  import Dialog from '$lib/components/ui/dialog/Dialog.svelte';
  import Button from '$lib/components/ui/button/Button.svelte';
  import Badge from '$lib/components/ui/badge/Badge.svelte';
  import { computeLineDiff } from '$lib/analysis/line-diff';
  import { cn } from '$lib/utils';

  interface Props {
    open?: boolean;
    filePath: string;
    beforeCode: string;
    afterCode: string;
    onApply: (andRun: boolean) => void;
    onClose: () => void;
  }

  let {
    open = $bindable(false),
    filePath,
    beforeCode,
    afterCode,
    onApply,
    onClose,
  }: Props = $props();

  let diff = $derived(computeLineDiff(beforeCode, afterCode));
</script>

<Dialog
  bind:open
  onOpenChange={(v) => {
    if (!v) onClose();
  }}
  title="Preview Changes — {filePath}"
  description="Review line-by-line changes before applying. You can always revert with 1-click Undo."
  class="w-[min(95vw,820px)]"
>
  <div class="mb-2 flex items-center gap-2 text-xs">
    <Badge variant="success">+{diff.additions} additions</Badge>
    <Badge variant="destructive">-{diff.deletions} deletions</Badge>
  </div>

  <div class="max-h-[55vh] overflow-auto rounded-md border border-border bg-background font-mono text-xs">
    {#each diff.lines as line, idx (idx)}
      <div
        class={cn(
          'flex items-start px-2 py-0.5 leading-5',
          line.kind === 'insert' && 'bg-emerald-500/15 text-emerald-300',
          line.kind === 'delete' && 'bg-destructive/15 text-destructive',
          line.kind === 'equal' && 'text-muted-foreground',
        )}
      >
        <span class="w-8 shrink-0 select-none text-right pr-2 opacity-50">
          {line.oldLine ?? ''}
        </span>
        <span class="w-8 shrink-0 select-none text-right pr-2 opacity-50">
          {line.newLine ?? ''}
        </span>
        <span class="w-4 shrink-0 select-none font-bold">
          {line.kind === 'insert' ? '+' : line.kind === 'delete' ? '-' : ' '}
        </span>
        <pre class="min-w-0 flex-1 whitespace-pre-wrap break-all">{line.text}</pre>
      </div>
    {/each}
  </div>

  {#snippet footer()}
    <Button variant="outline" onclick={onClose}>Cancel</Button>
    <Button variant="secondary" onclick={() => onApply(false)}>Apply</Button>
    <Button variant="default" onclick={() => onApply(true)}>Apply &amp; Run</Button>
  {/snippet}
</Dialog>
