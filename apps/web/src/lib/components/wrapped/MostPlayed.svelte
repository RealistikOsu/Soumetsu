<script lang="ts">
  import { coverUrl } from '$lib/assets';
  import { number } from '$lib/format';
  import { m } from '$lib/paraglide/messages';
  import { quipFor } from '$lib/wrapped/quips';
  import type { WrappedSummary } from '$lib/wrapped/types';
  import CoverStrip from './CoverStrip.svelte';
  import MapTitle from './MapTitle.svelte';
  import Quip from './Quip.svelte';

  let {
    summary,
    selected = $bindable(0)
  }: {
    summary: WrappedSummary;
    selected?: number;
  } = $props();

  const entry = $derived(summary.mostPlayed[selected]);
</script>

<h1 class="wrapped-title"><small>{summary.year}</small>{m.wrapped_page_maps()}</h1>

<CoverStrip
  images={summary.mostPlayed.map((p) => coverUrl(p.map.setId, 'card'))}
  labels={summary.mostPlayed.map((p) => p.map.title)}
  bind:selected
/>

<div class="wrapped-detail">
  <MapTitle map={entry.map} />
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_plays()}</small>
    <b>{number(entry.plays)}</b>
  </div>
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_best_accuracy()}</small>
    <b>{number(entry.bestAccuracy, 2)}%</b>
  </div>
</div>

<Quip quip={quipFor('maps', summary)} />
