<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Tabs as TabsPrimitive } from 'bits-ui';
  import { cn } from '$lib/utils';

  export interface TabItem {
    value: string;
    label: string;
    badge?: string | number;
    badgeVariant?: 'default' | 'error' | 'warning';
  }

  interface Props {
    value?: string;
    onValueChange?: (value: string) => void;
    items: TabItem[];
    class?: string;
    listClass?: string;
    trailing?: Snippet;
    children?: Snippet;
  }

  let {
    value = $bindable(''),
    onValueChange,
    items,
    class: className = '',
    listClass = '',
    trailing,
    children,
  }: Props = $props();
</script>

<TabsPrimitive.Root bind:value {onValueChange} class={cn('flex h-full min-h-0 flex-col', className)}>
  <div
    class={cn(
      'flex shrink-0 items-center justify-between gap-2 border-b border-border bg-muted/40 px-2',
      listClass,
    )}
  >
    <TabsPrimitive.List class="flex items-center gap-0.5 overflow-x-auto">
      {#each items as item (item.value)}
        <TabsPrimitive.Trigger
          value={item.value}
          class="inline-flex h-8 items-center gap-1.5 border-b-2 border-transparent px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground data-[state=active]:border-primary data-[state=active]:text-foreground cursor-pointer whitespace-nowrap"
        >
          <span>{item.label}</span>
          {#if item.badge !== undefined && item.badge !== 0 && item.badge !== ''}
            <span
              class={cn(
                'rounded-full px-1.5 py-0 text-[10px] font-semibold',
                item.badgeVariant === 'error'
                  ? 'bg-destructive/20 text-destructive'
                  : item.badgeVariant === 'warning'
                    ? 'bg-amber-500/20 text-amber-400'
                    : 'bg-secondary text-secondary-foreground',
              )}
            >
              {item.badge}
            </span>
          {/if}
        </TabsPrimitive.Trigger>
      {/each}
    </TabsPrimitive.List>
    {#if trailing}
      <div class="flex shrink-0 items-center gap-1">
        {@render trailing()}
      </div>
    {/if}
  </div>

  <div class="min-h-0 flex-1 overflow-hidden">
    {@render children?.()}
  </div>
</TabsPrimitive.Root>
