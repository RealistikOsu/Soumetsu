<script lang="ts">
  import { query } from '$lib/api/query.svelte';
  import { profileHistory, type ProfileHistory } from '$lib/api/v1';
  import type { WrappedResponse } from '$lib/api/wrapped';
  import { isLazer, modeNames, relaxNames } from '$lib/modes';
  import { m } from '$lib/paraglide/messages';
  import { viewOf, type InterestingPlay } from '$lib/wrapped/types';
  import { inYear } from '$lib/wrapped/year';
  import Backdrop from './Backdrop.svelte';
  import Casino from './Casino.svelte';
  import Commissions from './Commissions.svelte';
  import Daily from './Daily.svelte';
  import Interesting from './Interesting.svelte';
  import Mappers, { type MapperTab } from './Mappers.svelte';
  import ModsModes from './ModsModes.svelte';
  import MostPlayed from './MostPlayed.svelte';
  import Overview from './Overview.svelte';
  import RankJourney from './RankJourney.svelte';
  import Social from './Social.svelte';
  import Staff, { type StaffTab } from './Staff.svelte';
  import TopPlays from './TopPlays.svelte';
  import WrappedShell, { type PageInfo, type WrappedPage } from './WrappedShell.svelte';

  // Mounted once per player and year, so everything picked on the pages starts fresh for another one.
  let {
    loaded,
    year,
    id
  }: {
    loaded: WrappedResponse;
    year: number;
    id: number;
  } = $props();

  // undefined until the owner picks another play; the saved pick then stands in for the loaded one.
  let picked = $state.raw<InterestingPlay | null | undefined>(undefined);
  let board = $state(0);
  const summary = $derived(
    viewOf(
      picked !== undefined ? { ...loaded.summary, interesting: picked } : loaded.summary,
      board
    )
  );

  // The statistics service only runs behind nginx and refuses restricted or long inactive players, so a
  // failure just means there's no rank history to show.
  const rankHistory = query<ProfileHistory | null>((signal) =>
    summary.plays > 0 && !isLazer(summary.rx)
      ? profileHistory('rank', id, summary.mode, summary.rx, signal).catch(() => null)
      : Promise.resolve(null)
  );
  const mainHistory = $derived(
    rankHistory.state.status === 'ready' ? rankHistory.state.data : null
  );
  const rankPoints = $derived(
    mainHistory?.status === 'ready'
      ? mainHistory.points.filter((p) => p.value > 0 && inYear(p.time, year))
      : []
  );

  // Held here rather than in the pages, which remount on every flip, so the cover behind a list page
  // follows what's selected and coming back to a page finds it as it was left.
  const selected = $state({ top: 0, maps: 0, mappers: 0, artists: 0 });

  let mapperChoice = $state<MapperTab | null>(null);
  const mapperTab = $derived<MapperTab>(
    mapperChoice ?? (summary.mappers.length ? 'mappers' : 'artists')
  );
  let staffChoice = $state<StaffTab | null>(null);
  const staffTab = $derived<StaffTab>(
    staffChoice ?? (summary.staff?.nominator ? 'nominator' : 'moderator')
  );

  // Every list differs on another board, so what was picked on them starts over.
  function pickBoard(index: number) {
    board = index;
    selected.top = selected.maps = selected.mappers = selected.artists = 0;
    mapperChoice = null;
  }

  const accents: Record<WrappedPage, string> = {
    overview: 'var(--orange)',
    top: 'var(--pink)',
    interesting: 'var(--orange)',
    maps: 'var(--teal)',
    mappers: 'var(--purple)',
    mods: 'var(--blue-2)',
    rank: 'var(--green)',
    casino: 'var(--yellow)',
    commissions: 'var(--lblue)',
    daily: 'var(--blue)',
    social: 'var(--red)',
    staff: 'var(--text)'
  };

  // Pages with nothing to show are left out, since their lines assume there's data.
  const pages = $derived.by(() => {
    const s = summary;
    const list: [WrappedPage, number | null][] = [['overview', null]];
    if (s.topPlays.length) list.push(['top', s.topPlays[selected.top].map.setId]);
    if (s.interesting) list.push(['interesting', s.interesting.map.setId]);
    if (s.mostPlayed.length) list.push(['maps', s.mostPlayed[selected.maps].map.setId]);
    if (s.mappers.length || s.artists.length) {
      list.push(['mappers', s[mapperTab][selected[mapperTab]].cover]);
    }
    list.push(['mods', null]);
    if (rankPoints.length >= 2) list.push(['rank', null]);
    if (s.casino) list.push(['casino', null]);
    if (s.commissions || s.shop) list.push(['commissions', null]);
    if (s.daily) list.push(['daily', null]);
    if (s.social) list.push(['social', null]);
    if (s.staff) list.push(['staff', null]);
    return list.map(([page, cover]): PageInfo => ({
      id: page,
      accent: page === 'staff' && staffTab === 'moderator' ? 'var(--red)' : accents[page],
      cover
    }));
  });
</script>

<WrappedShell {pages} {year} userId={id}>
  {#snippet bar()}
    {#if loaded.summary.boards.length > 1}
      <select
        class="wrapped-bar-board"
        aria-label={m.wrapped_board()}
        value={board}
        onchange={(event) => pickBoard(Number(event.currentTarget.value))}
      >
        {#each loaded.summary.boards as b, i (i)}
          <option value={i}>{modeNames[b.mode]} {relaxNames[b.rx]}</option>
        {/each}
      </select>
    {/if}
  {/snippet}
  {#snippet backdrop(shown)}
    <Backdrop page={shown} {summary} rank={rankPoints} {staffTab} />
  {/snippet}
  {#snippet children(shown)}
    {#if shown === 'overview'}
      <Overview {summary} user={loaded.user} history={mainHistory} />
    {:else if shown === 'top'}
      <TopPlays {summary} bind:selected={selected.top} />
    {:else if shown === 'interesting' && summary.interesting}
      <Interesting
        {summary}
        play={summary.interesting}
        owner={loaded.owner}
        userId={id}
        onpick={(play) => (picked = play)}
      />
    {:else if shown === 'maps'}
      <MostPlayed {summary} bind:selected={selected.maps} />
    {:else if shown === 'mappers'}
      <Mappers
        {summary}
        bind:tab={() => mapperTab, (t) => (mapperChoice = t)}
        bind:selected={() => selected[mapperTab], (i) => (selected[mapperTab] = i)}
      />
    {:else if shown === 'mods'}
      <ModsModes {summary} />
    {:else if shown === 'rank'}
      <RankJourney {summary} userId={id} points={rankPoints} />
    {:else if shown === 'casino' && summary.casino}
      <Casino {summary} casino={summary.casino} />
    {:else if shown === 'commissions'}
      <Commissions {summary} />
    {:else if shown === 'daily' && summary.daily}
      <Daily {summary} daily={summary.daily} />
    {:else if shown === 'social' && summary.social}
      <Social {summary} social={summary.social} />
    {:else if shown === 'staff' && summary.staff}
      <Staff {summary} staff={summary.staff} bind:tab={() => staffTab, (t) => (staffChoice = t)} />
    {/if}
  {/snippet}
</WrappedShell>
