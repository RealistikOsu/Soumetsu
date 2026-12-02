<script lang="ts">
  import { query } from '$lib/api/query.svelte';
  import { peakRank } from '$lib/api/v1';
  import ProfileGraph from '$lib/components/ProfileGraph.svelte';
  import { dayMonth, monthName, number } from '$lib/format';
  import type { GraphPoint } from '$lib/graph';
  import { modeNames, relaxNames } from '$lib/modes';
  import { m } from '$lib/paraglide/messages';
  import { quipFor } from '$lib/wrapped/quips';
  import type { WrappedSummary } from '$lib/wrapped/types';
  import { inYear } from '$lib/wrapped/year';
  import Quip from './Quip.svelte';

  let {
    summary,
    userId,
    points
  }: {
    summary: WrappedSummary;
    userId: number;
    // The main board's ranked captures inside the year, oldest first; the page is only listed with two or more.
    points: GraphPoint[];
  } = $props();

  const board = $derived(summary.boards[0]);
  const start = $derived(points[0].value);
  const now = $derived(points[points.length - 1].value);

  // The peak endpoint is all-time, so a peak from another year falls back to the best capture in this one.
  const peakQuery = query((signal) =>
    peakRank(userId, board.mode, board.rx, signal).catch(() => null)
  );
  const peak = $derived.by(() => {
    const found = peakQuery.state.status === 'ready' ? peakQuery.state.data : null;
    if (found && inYear(found.time, summary.year)) return { rank: found.rank, time: found.time };
    const best = points.reduce((a, b) => (b.value < a.value ? b : a));
    return { rank: best.value, time: best.time };
  });

  const jump = $derived.by(() => {
    let best = { places: 0, time: 0 };
    for (let i = 1; i < points.length; i++) {
      const places = points[i - 1].value - points[i].value;
      if (places > best.places) best = { places, time: points[i].time };
    }
    return best;
  });
</script>

<h1 class="wrapped-title">
  <small>{modeNames[board.mode]} {relaxNames[board.rx]}</small>{m.wrapped_page_rank()}
</h1>

<div class="wrapped-chart">
  <ProfileGraph {points} inverted bare />
</div>

<div class="wrapped-stats">
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_start()}</small>
    <b>#{number(start)}</b>
  </div>
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_now()}</small>
    <b>#{number(now)}</b>
  </div>
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_peak()}</small>
    <b>#{number(peak.rank)}<span>{` · ${dayMonth(peak.time / 1000)}`}</span></b>
  </div>
  {#if jump.places > 0}
    <div class="wrapped-stat">
      <small>{m.wrapped_stat_biggest_jump()}</small>
      <b>+{number(jump.places)}<span>{` · ${monthName(new Date(jump.time).getMonth())}`}</span></b>
    </div>
  {/if}
</div>

<Quip quip={quipFor('rank', summary, { rankFrom: start, rankTo: now })} />
