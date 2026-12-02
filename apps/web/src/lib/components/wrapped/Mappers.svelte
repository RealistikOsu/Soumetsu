<script lang="ts" module>
  export type MapperTab = 'mappers' | 'artists';
</script>

<script lang="ts">
  import { coverUrl } from '$lib/assets';
  import { number } from '$lib/format';
  import { m } from '$lib/paraglide/messages';
  import { mapperImage } from '$lib/wrapped/mapper';
  import { quipFor } from '$lib/wrapped/quips';
  import type { WrappedSummary } from '$lib/wrapped/types';
  import CoverStrip from './CoverStrip.svelte';
  import Quip from './Quip.svelte';
  import WrappedTabs from './WrappedTabs.svelte';

  let {
    summary,
    tab = $bindable(),
    selected = $bindable()
  }: {
    summary: WrappedSummary;
    tab: MapperTab;
    // The pick within the shown tab.
    selected: number;
  } = $props();

  const tabs = $derived(
    [
      { id: 'mappers' as const, label: m.wrapped_tab_mappers() },
      { id: 'artists' as const, label: m.wrapped_tab_artists() }
    ].filter((t) => summary[t.id].length > 0)
  );
  const list = $derived(summary[tab]);
  const entry = $derived(list[selected]);
</script>

<h1 class="wrapped-title"><small>{summary.year}</small>{m.wrapped_page_mappers()}</h1>

{#if tabs.length > 1}
  <WrappedTabs {tabs} bind:active={tab} />
{/if}

<CoverStrip
  images={tab === 'mappers'
    ? summary.mappers.map(mapperImage)
    : summary.artists.map((e) => coverUrl(e.cover, 'card'))}
  labels={list.map((e) => e.name)}
  square={tab === 'mappers'}
  bind:selected
/>

<div class="wrapped-detail">
  <div class="wrapped-map">
    <b>{entry.name}</b>
    {#if 'maps' in entry}<small>{m.wrapped_mapper_maps({ count: entry.maps })}</small>{/if}
  </div>
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_plays()}</small>
    <b>{number(entry.plays)}</b>
  </div>
  {#if entry.bestPp > 0}
    <div class="wrapped-stat">
      <small>{m.wrapped_stat_best_play()}</small>
      <b>{number(Math.round(entry.bestPp))}<span>{m.wrapped_stat_pp()}</span></b>
    </div>
  {/if}
</div>

<Quip quip={quipFor('mappers', summary)} />
