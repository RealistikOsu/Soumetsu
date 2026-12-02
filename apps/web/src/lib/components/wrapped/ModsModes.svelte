<script lang="ts">
  import { number } from '$lib/format';
  import { modeNames, relaxNames } from '$lib/modes';
  import { m } from '$lib/paraglide/messages';
  import { quipFor } from '$lib/wrapped/quips';
  import type { WrappedSummary } from '$lib/wrapped/types';
  import Quip from './Quip.svelte';

  let { summary }: { summary: WrappedSummary } = $props();

  const colours = [
    'var(--blue)',
    'var(--pink)',
    'var(--purple)',
    'var(--teal)',
    'var(--lblue)',
    'var(--green)'
  ];

  const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

  const clients = $derived(
    relaxNames
      .map((name, rx) => ({
        name,
        rx,
        plays: summary.boards.filter((b) => b.rx === rx).reduce((sum, b) => sum + b.plays, 0)
      }))
      .filter((c) => c.plays > 0)
      .toSorted((a, b) => b.plays - a.plays)
  );
  const total = $derived(clients.reduce((sum, c) => sum + c.plays, 0));

  const favourite = $derived(summary.mods[0]);
  const modes = $derived(
    summary.modes
      .map((plays, mode) => ({ mode, plays }))
      .filter((p) => p.plays > 0)
      .toSorted((a, b) => b.plays - a.plays)
  );
  const modeTotal = $derived(modes.reduce((sum, p) => sum + p.plays, 0));
  // Same cut-off as the line about it: a mode that took a real share of plays wasn't just tried.
  const least = $derived.by(() => {
    const last = modes.at(-1);
    return modes.length > 1 && last && last.plays / modeTotal < 0.05 ? last : null;
  });
</script>

<h1 class="wrapped-title"><small>{summary.year}</small>{m.wrapped_page_mods()}</h1>

<div class="wrapped-split">
  {#each clients as c (c.rx)}
    {@const share = percent(c.plays, total)}
    <div style:width="{(c.plays / total) * 100}%" style:background={colours[c.rx]} title={c.name}>
      {#if share >= 15}{c.name} {share}%{/if}
    </div>
  {/each}
</div>
<div class="wrapped-legend">
  {#each clients as c (c.rx)}
    <span><i style:background={colours[c.rx]}></i>{c.name} {number(c.plays)}</span>
  {/each}
</div>

<div class="wrapped-stats">
  {#if favourite}
    <div class="wrapped-stat">
      <small>{m.wrapped_stat_favourite_mods()}</small>
      <b>{favourite.combo || m.wrapped_no_mods()}</b>
    </div>
    <div class="wrapped-stat">
      <small>{m.wrapped_stat_on()}</small>
      <b>{percent(favourite.plays, summary.plays)}%<span>{` ${m.wrapped_of_plays()}`}</span></b>
    </div>
  {/if}
  {#if modes.length}
    <div class="wrapped-stat">
      <small>{m.wrapped_stat_modes()}</small>
      <b>{modeNames[modes[0].mode]}<span>{` · ${number(modes[0].plays)}`}</span></b>
    </div>
  {/if}
  {#if least}
    <div class="wrapped-stat">
      <small>{m.wrapped_stat_tried_once()}</small>
      <b
        >{modeNames[least.mode]}<span>{` · ${m.wrapped_plays_count({ count: least.plays })}`}</span
        ></b
      >
    </div>
  {/if}
</div>

<Quip quip={quipFor('mods', summary)} />
