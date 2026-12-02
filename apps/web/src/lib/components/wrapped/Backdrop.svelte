<script lang="ts">
  import Avatar from '$lib/components/Avatar.svelte';
  import { signed } from '$lib/format';
  import type { GraphPoint } from '$lib/graph';
  import type { WrappedSummary } from '$lib/wrapped/types';
  import Mosaic from './Mosaic.svelte';
  import type { StaffTab } from './Staff.svelte';
  import type { WrappedPage } from './WrappedShell.svelte';
  import YearCalendar from './YearCalendar.svelte';

  // Each page's background is drawn from its own numbers.
  let {
    page,
    summary,
    rank,
    staffTab
  }: {
    page: WrappedPage;
    summary: WrappedSummary;
    rank: GraphPoint[];
    staffTab: StaffTab;
  } = $props();

  const unique = (list: number[]) => list.filter((item, i) => list.indexOf(item) === i);

  // Staggered so the rows of combos don't line up into columns.
  const OFFSETS = [-82, -38, -101, -166, -12, -59, -130, -24, -91, -147, -6, -70];
  const words = $derived(
    Array(6)
      .fill(summary.mods.map((mod) => mod.combo || 'NM').join(' '))
      .join(' ')
  );

  // Rank 1 at the top, stretched edge to edge.
  const rankLine = $derived.by(() => {
    if (rank.length < 2) return null;
    const values = rank.map((p) => p.value);
    const best = Math.min(...values);
    const worst = Math.max(...values);
    const from = rank[0].time;
    const to = Math.max(rank[rank.length - 1].time, from + 1);
    const coords = rank.map((p) => [
      ((p.time - from) / (to - from)) * 1000,
      60 + ((p.value - best) / Math.max(worst - best, 1)) * 320
    ]);
    const line = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const ends = [coords[0][0], coords[coords.length - 1][0]].map((x) => x.toFixed(1));
    return { line, area: `${ends[0]},400 ${line} ${ends[1]},400` };
  });

  const commissionDays = $derived(
    Object.fromEntries((summary.commissions?.dates ?? []).map((date) => [date, 'var(--acc)']))
  );
  const dailyDays = $derived(
    Object.fromEntries(
      (summary.daily?.dates ?? []).map((d) => [
        d.date,
        d.client === 'lazer' ? 'var(--teal)' : 'var(--acc)'
      ])
    )
  );

  const commenters = $derived.by(() => {
    const people = summary.social?.commenters ?? [];
    return people.length ? Array.from({ length: 60 }, (_, i) => people[i % people.length]) : [];
  });

  // Fives are struck through, like on a wall.
  const tally = $derived.by(() => {
    const count = Math.min(summary.staff?.moderator?.restrictions ?? 0, 300);
    return Array.from({ length: Math.ceil(count / 5) }, (_, i) => Math.min(5, count - i * 5));
  });
</script>

{#if page === 'overview'}
  <Mosaic sets={unique(summary.mostPlayed.map((p) => p.map.setId))} />
{:else if page === 'mods'}
  <div class="wrapped-words" aria-hidden="true">
    {#each OFFSETS as offset, i (i)}
      <div style:margin-left="{offset}px">{words}</div>
    {/each}
  </div>
{:else if page === 'rank' && rankLine}
  <svg
    class="wrapped-rankline"
    viewBox="0 0 1000 400"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <polygon points={rankLine.area} />
    <polyline points={rankLine.line} />
  </svg>
{:else if page === 'casino' && summary.casino}
  <div class="wrapped-big" aria-hidden="true">{signed(summary.casino.net)}</div>
{:else if page === 'commissions'}
  <YearCalendar year={summary.year} colours={commissionDays} />
{:else if page === 'daily'}
  <YearCalendar year={summary.year} colours={dailyDays} />
{:else if page === 'social' && summary.social}
  <div class="wrapped-avatars" aria-hidden="true">
    {#if commenters.length}
      <div>
        {#each commenters as id, i (i)}<Avatar {id} />{/each}
      </div>
    {/if}
    {#if summary.social.clan}<b>[{summary.social.clan.tag}]</b>{/if}
  </div>
{:else if page === 'staff' && staffTab === 'nominator' && summary.staff?.nominator}
  <Mosaic sets={summary.staff.nominator.sets} />
{:else if page === 'staff' && staffTab === 'moderator'}
  <div class="wrapped-tally" aria-hidden="true">
    {#each tally as marks, i (i)}
      <span>
        {#each { length: Math.min(marks, 4) }, j (j)}<i></i>{/each}
        {#if marks === 5}<b></b>{/if}
      </span>
    {/each}
  </div>
{/if}
