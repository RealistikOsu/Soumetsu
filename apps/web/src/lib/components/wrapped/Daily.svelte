<script lang="ts">
  import { number } from '$lib/format';
  import { clientNames } from '$lib/modes';
  import { m } from '$lib/paraglide/messages';
  import { quipFor } from '$lib/wrapped/quips';
  import type { DailySummary, WrappedSummary } from '$lib/wrapped/types';
  import Count from './Count.svelte';
  import Quip from './Quip.svelte';

  let { summary, daily }: { summary: WrappedSummary; daily: DailySummary } = $props();
</script>

<h1 class="wrapped-title"><small>{summary.year}</small>{m.wrapped_page_daily()}</h1>

<div class="wrapped-stats">
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_days_cleared()}</small>
    <b>{number(daily.days)}</b>
  </div>
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_best_streak()}</small>
    <b><Count count={daily.streak} text={m.wrapped_days_count({ count: daily.streak })} /></b>
  </div>
  {#if daily.top10}
    <div class="wrapped-stat">
      <small>{m.wrapped_stat_top10()}</small>
      <b><Count count={daily.top10} text={m.wrapped_times_count({ count: daily.top10 })} /></b>
    </div>
  {/if}
  {#if daily.top50}
    <div class="wrapped-stat">
      <small>{m.wrapped_stat_top50()}</small>
      <b><Count count={daily.top50} text={m.wrapped_times_count({ count: daily.top50 })} /></b>
    </div>
  {/if}
</div>

<div class="wrapped-legend">
  {#if daily.stable}
    <span
      ><i style:background="var(--acc)"></i>{m.wrapped_daily_client({
        client: clientNames[0],
        count: daily.stable
      })}</span
    >
  {/if}
  {#if daily.lazer}
    <span
      ><i style:background="var(--teal)"></i>{m.wrapped_daily_client({
        client: clientNames[1],
        count: daily.lazer
      })}</span
    >
  {/if}
</div>

<Quip quip={quipFor('daily', summary)} />
