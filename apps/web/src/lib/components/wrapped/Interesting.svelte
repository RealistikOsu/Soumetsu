<script lang="ts">
  import { scoreUrl } from '$lib/api/lazerScores';
  import { coverUrl } from '$lib/assets';
  import { dayMonth, decimal, length, number } from '$lib/format';
  import { m } from '$lib/paraglide/messages';
  import { quipFor } from '$lib/wrapped/quips';
  import type { InterestingPlay, Signal, WrappedSummary } from '$lib/wrapped/types';
  import Count from './Count.svelte';
  import MapTitle from './MapTitle.svelte';
  import PickPlay from './PickPlay.svelte';
  import Quip from './Quip.svelte';

  let {
    summary,
    play,
    owner,
    userId,
    onpick
  }: {
    summary: WrappedSummary;
    play: InterestingPlay;
    owner: boolean;
    userId: number;
    onpick: (play: InterestingPlay | null) => void;
  } = $props();

  let picking = $state(false);

  const [rx, scoreId] = $derived(play.ref.split(':').map(Number));
  const href = $derived(scoreUrl(scoreId, rx));

  const labels: Record<Signal['kind'], () => string> = {
    ar: m.wrapped_stat_ar,
    od: m.wrapped_stat_od,
    cs: m.wrapped_stat_cs,
    length: m.wrapped_stat_length,
    rare: m.wrapped_stat_passed_by,
    harder: m.wrapped_stat_usual,
    first: m.wrapped_stat_leaderboard
  };

  const setting = (value: number) => `${value < 0 ? '−' : ''}${decimal(Math.abs(value))}`;
</script>

<h1 class="wrapped-title"><small>{summary.year}</small>{m.wrapped_page_interesting()}</h1>

<div class="wrapped-detail wrapped-detail-card">
  <a
    class="wrapped-card"
    {href}
    aria-label={play.map.title}
    style:background-image="url({coverUrl(play.map.setId, 'card')})"
  ></a>
  <MapTitle map={play.map} mods={play.mods} {href} />
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_accuracy()}</small>
    <b>{number(play.accuracy, 2)}%</b>
  </div>
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_set_on()}</small>
    <b>{dayMonth(play.time)}</b>
  </div>
</div>

{#if play.signals.length}
  <div class="wrapped-stats">
    {#each play.signals as signal (signal.kind)}
      <div class="wrapped-stat">
        <small>{labels[signal.kind]()}</small>
        <b>
          {#if signal.kind === 'ar' || signal.kind === 'od' || signal.kind === 'cs'}
            {signal.kind.toUpperCase()} {setting(signal.value)}
          {:else if signal.kind === 'length'}
            {length(signal.seconds)}
          {:else if signal.kind === 'rare'}
            <Count count={signal.passes} text={m.wrapped_players({ count: signal.passes })} />
          {:else if signal.kind === 'harder'}
            +{decimal(signal.stars)}★
          {:else}
            #1
          {/if}
        </b>
      </div>
    {/each}
  </div>
{/if}

<Quip quip={quipFor('interesting', summary)} />

{#if owner}
  <p class="wrapped-owner">
    {play.picked ? m.wrapped_picked_own() : m.wrapped_picked_auto()}
    <button type="button" onclick={() => (picking = true)}>{m.wrapped_pick_another()}</button>
    <small>{m.wrapped_pick_only_you()}</small>
  </p>
  {#if picking}
    <PickPlay year={summary.year} {userId} current={play} bind:open={picking} {onpick} />
  {/if}
{/if}
