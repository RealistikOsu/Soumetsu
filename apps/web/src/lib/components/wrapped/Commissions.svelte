<script lang="ts">
  import { number } from '$lib/format';
  import { m } from '$lib/paraglide/messages';
  import { quipFor } from '$lib/wrapped/quips';
  import type { WrappedSummary } from '$lib/wrapped/types';
  import Count from './Count.svelte';
  import Quip from './Quip.svelte';

  let { summary }: { summary: WrappedSummary } = $props();

  const commissions = $derived(summary.commissions);
  const shop = $derived(summary.shop);
</script>

<h1 class="wrapped-title"><small>{summary.year}</small>{m.wrapped_page_commissions()}</h1>

<div class="wrapped-stats">
  {#if commissions}
    <div class="wrapped-stat">
      <small>{m.wrapped_stat_commission_days()}</small>
      <b>{number(commissions.days)}</b>
    </div>
    <div class="wrapped-stat">
      <small>{m.wrapped_stat_longest_streak()}</small>
      <b
        ><Count
          count={commissions.streak}
          text={m.wrapped_days_count({ count: commissions.streak })}
        /></b
      >
    </div>
    <div class="wrapped-stat">
      <small>{m.wrapped_stat_points()}</small>
      <b>{number(commissions.points)}</b>
    </div>
  {/if}
  {#if shop}
    <div class="wrapped-stat">
      <small>{m.wrapped_stat_shop_spent()}</small>
      <b>{number(shop.spent)}</b>
    </div>
  {/if}
</div>

{#if shop?.items.length}
  <div class="wrapped-list">
    {#each shop.items as item, i (i)}
      <div>{item.name}<span>{number(item.price)}</span></div>
    {/each}
  </div>
{/if}

<Quip quip={quipFor('commissions', summary)} />
