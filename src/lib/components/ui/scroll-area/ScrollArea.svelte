<script lang="ts">
  import type { Snippet } from 'svelte';
  import { ScrollArea as ScrollAreaPrimitive } from 'bits-ui';
  import { cn } from '$lib/utils';

  interface Props {
    class?: string;
    viewportClass?: string;
    children?: Snippet;
  }

  let { class: className = '', viewportClass = '', children }: Props = $props();
</script>

<ScrollAreaPrimitive.Root class={cn('relative overflow-hidden', className)}>
  <ScrollAreaPrimitive.Viewport class={cn('h-full w-full', viewportClass)}>
    {@render children?.()}
  </ScrollAreaPrimitive.Viewport>
  <ScrollAreaPrimitive.Scrollbar
    orientation="vertical"
    class="flex w-2 touch-none select-none p-0.5 transition-colors"
  >
    <ScrollAreaPrimitive.Thumb class="relative flex-1 rounded-full bg-border" />
  </ScrollAreaPrimitive.Scrollbar>
  <ScrollAreaPrimitive.Scrollbar
    orientation="horizontal"
    class="flex h-2 touch-none select-none flex-col p-0.5 transition-colors"
  >
    <ScrollAreaPrimitive.Thumb class="relative flex-1 rounded-full bg-border" />
  </ScrollAreaPrimitive.Scrollbar>
</ScrollAreaPrimitive.Root>
