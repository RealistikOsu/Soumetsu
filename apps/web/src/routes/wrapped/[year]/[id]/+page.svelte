<script lang="ts">
  import { page } from '$app/state';
  import { isApiError } from '$lib/api/errors';
  import { describe } from '$lib/api/messages';
  import { query } from '$lib/api/query.svelte';
  import { profileHistory, type ProfileHistory } from '$lib/api/v1';
  import { wrapped } from '$lib/api/wrapped';
  import NotFound from '$lib/components/NotFound.svelte';
  import Backdrop from '$lib/components/wrapped/Backdrop.svelte';
  import Casino from '$lib/components/wrapped/Casino.svelte';
  import Commissions from '$lib/components/wrapped/Commissions.svelte';
  import Daily from '$lib/components/wrapped/Daily.svelte';
  import Interesting from '$lib/components/wrapped/Interesting.svelte';
  import Mappers, { type MapperTab } from '$lib/components/wrapped/Mappers.svelte';
  import ModsModes from '$lib/components/wrapped/ModsModes.svelte';
  import MostPlayed from '$lib/components/wrapped/MostPlayed.svelte';
  import Overview from '$lib/components/wrapped/Overview.svelte';
  import RankJourney from '$lib/components/wrapped/RankJourney.svelte';
  import Social from '$lib/components/wrapped/Social.svelte';
  import Staff, { type StaffTab } from '$lib/components/wrapped/Staff.svelte';
  import TopPlays from '$lib/components/wrapped/TopPlays.svelte';
  import WrappedShell, {
    type PageInfo,
    type WrappedPage
  } from '$lib/components/wrapped/WrappedShell.svelte';
  import { isLazer } from '$lib/modes';
  import { m } from '$lib/paraglide/messages';
  import type { InterestingPlay } from '$lib/wrapped/types';
  import { inYear } from '$lib/wrapped/year';

  const valid = $derived(
    /^\d+$/.test(page.params.year ?? '') && /^\d+$/.test(page.params.id ?? '')
  );
  const year = $derived(Number(page.params.year));
  const id = $derived(Number(page.params.id));
  const share = $derived(page.url.searchParams.get('share'));

  const data = query((signal) =>
    valid ? wrapped(year, id, share, signal) : Promise.resolve(null)
  );
  const loaded = $derived(data.state.status === 'ready' ? data.state.data : null);
  // undefined until the owner picks another play; the saved pick then stands in for the loaded one.
  let picked = $state.raw<InterestingPlay | null | undefined>(undefined);
  const summary = $derived(
    loaded && picked !== undefined ? { ...loaded.summary, interesting: picked } : loaded?.summary
  );
  const main = $derived(summary?.boards[0] ?? null);

  // The statistics service only runs behind nginx and refuses restricted or long inactive players, so a
  // failure just means there's no rank history to show.
  const rankHistory = query<ProfileHistory | null>((signal) =>
    main && !isLazer(main.rx)
      ? profileHistory('rank', id, main.mode, main.rx, signal).catch(() => null)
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
    mapperChoice ?? (summary?.mappers.length ? 'mappers' : 'artists')
  );
  let staffChoice = $state<StaffTab | null>(null);
  const staffTab = $derived<StaffTab>(
    staffChoice ?? (summary?.staff?.nominator ? 'nominator' : 'moderator')
  );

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
    if (!summary) return [];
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

  const missing = $derived(
    !valid ||
      (data.state.status === 'error' &&
        isApiError(data.state.error) &&
        data.state.error.status === 404)
  );
</script>

<svelte:head>
  <title>{m.wrapped_title({ year: page.params.year ?? '' })} · RealistikOsu</title>
</svelte:head>

{#if missing}
  <NotFound />
{:else if data.state.status === 'error'}
  <div class="wrapped wrapped-message">
    <p>{describe(data.state.error)}</p>
  </div>
{:else if loaded && loaded.summary.plays === 0}
  <div class="wrapped wrapped-message">
    <p>{m.wrapped_empty()}</p>
    <a class="btn" href="/u/{id}">{m.wrapped_close()}</a>
  </div>
{:else if loaded && summary}
  <WrappedShell {pages} {year} userId={id} share={loaded.share}>
    {#snippet backdrop(shown)}
      <Backdrop page={shown} {summary} rank={rankPoints} {staffTab} />
    {/snippet}
    {#snippet children(shown)}
      {#if shown === 'overview'}
        <Overview {summary} user={loaded.user} {mainHistory} />
      {:else if shown === 'top'}
        <TopPlays {summary} bind:selected={selected.top} />
      {:else if shown === 'interesting' && summary.interesting}
        <Interesting
          {summary}
          play={summary.interesting}
          owner={loaded.share !== null}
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
        <Staff
          {summary}
          staff={summary.staff}
          bind:tab={() => staffTab, (t) => (staffChoice = t)}
        />
      {/if}
    {/snippet}
  </WrappedShell>
{:else}
  <div class="wrapped"></div>
{/if}
