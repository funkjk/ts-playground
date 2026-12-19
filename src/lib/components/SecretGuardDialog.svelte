<script lang="ts">
  import { ShieldAlert } from '@lucide/svelte';
  import Dialog from '$lib/components/ui/dialog/Dialog.svelte';
  import Button from '$lib/components/ui/button/Button.svelte';
  import Badge from '$lib/components/ui/badge/Badge.svelte';
  import { aiState } from '$lib/state/ai.svelte';

  interface Props {
    onMaskAndSend: () => void;
    onSendAnyway: () => void;
  }

  let { onMaskAndSend, onSendAnyway }: Props = $props();

  let open = $derived(aiState.pendingSecretGuard !== null);
  let findings = $derived(aiState.pendingSecretGuard?.findings ?? []);
</script>

<Dialog
  {open}
  onOpenChange={(v) => {
    if (!v) aiState.dismissSecretGuard();
  }}
  title="Potential Secrets Detected Before Sending to AI"
  description="Your code appears to contain API keys or tokens. Choose whether to mask them before sending to an external AI provider."
>
  <div class="space-y-2.5 text-xs">
    <div class="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-amber-300">
      <ShieldAlert class="h-4 w-4 shrink-0" />
      <span>
        Found <strong>{findings.length}</strong> potential secret(s). Masking only redacts the outbound prompt and does not modify your editor buffer.
      </span>
    </div>

    <ul class="space-y-1.5 font-mono">
      {#each findings as f (f.id)}
        <li class="flex items-center justify-between gap-2 rounded border border-border bg-muted/40 px-2.5 py-1.5">
          <span class="truncate">{f.filePath}:{f.line}:{f.column}</span>
          <div class="flex items-center gap-1.5">
            <Badge variant="warning">{f.kind}</Badge>
            <span class="text-muted-foreground">{f.maskedPreview}</span>
          </div>
        </li>
      {/each}
    </ul>
  </div>

  {#snippet footer()}
    <Button variant="outline" onclick={() => aiState.dismissSecretGuard()}>Cancel</Button>
    <Button variant="destructive" onclick={onSendAnyway}>Send Anyway</Button>
    <Button variant="default" onclick={onMaskAndSend}>Mask &amp; Send</Button>
  {/snippet}
</Dialog>
