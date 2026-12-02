<script lang="ts">
  import { coverUrl } from '$lib/assets';
  import { scoreUrl } from '$lib/api/lazerScores';
  import { dayMonth, number } from '$lib/format';
  import { modeNames, relaxNames } from '$lib/modes';
  import { m } from '$lib/paraglide/messages';
  import { quipFor } from '$lib/wrapped/quips';
  import type { WrappedBoard, WrappedSummary } from '$lib/wrapped/types';
  import CoverStrip from './CoverStrip.svelte';
  import MapTitle from './MapTitle.svelte';
  import Quip from './Quip.svelte';
  import WrappedTabs from './WrappedTabs.svelte';

  let {
    summary,
    boards,
    board = $bindable(0),
    selected = $bindable(0)
  }: {
    summary: WrappedSummary;
    // Only the boards with a top play, so every tab has something to show.
    boards: WrappedBoard[];
    board?: number;
    selected?: number;
  } = $props();

  const plays = $derived(boards[board].topPlays);
  const play = $derived(plays[selected]);
  const [rx, scoreId] = $derived(play.ref.split(':').map(Number));
  const tabs = $derived(
    boards.map((b, i) => ({ id: String(i), label: `${modeNames[b.mode]} ${relaxNames[b.rx]}` }))
  );
</script>

<h1 class="wrapped-title"><small>{summary.year}</small>{m.wrapped_page_top()}</h1>

{#if tabs.length > 1}
  <WrappedTabs
    {tabs}
    bind:active={
      () => String(board),
      (id) => {
        board = Number(id);
        selected = 0;
      }
    }
  />
{/if}

<CoverStrip
  images={plays.map((p) => coverUrl(p.map.setId, 'card'))}
  labels={plays.map((p) => p.map.title)}
  bind:selected
/>

<div class="wrapped-detail">
  <MapTitle map={play.map} mods={play.mods} href={scoreUrl(scoreId, rx)} />
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_pp()}</small>
    <b>{number(Math.round(play.pp))}</b>
  </div>
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_accuracy()}</small>
    <b>{number(play.accuracy, 2)}%</b>
  </div>
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_set_on()}</small>
    <b>{dayMonth(play.time)}</b>
  </div>
</div>

<Quip quip={quipFor('top', summary)} />
