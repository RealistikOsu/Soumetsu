<script lang="ts">
  import { page } from '$app/state';
  import { isApiError } from '$lib/api/errors';
  import { describe } from '$lib/api/messages';
  import { query } from '$lib/api/query.svelte';
  import { profileHistory, type ProfileHistory } from '$lib/api/v1';
  import { wrapped } from '$lib/api/wrapped';
  import NotFound from '$lib/components/NotFound.svelte';
  import Mosaic from '$lib/components/wrapped/Mosaic.svelte';
  import Overview from '$lib/components/wrapped/Overview.svelte';
  import WrappedShell, {
    type PageInfo,
    type WrappedPage
  } from '$lib/components/wrapped/WrappedShell.svelte';
  import { isLazer } from '$lib/modes';
  import { m } from '$lib/paraglide/messages';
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
  const main = $derived(loaded?.summary.boards[0] ?? null);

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
  const rankCaptures = $derived(
    mainHistory?.status === 'ready'
      ? mainHistory.points.filter((p) => p.value > 0 && inYear(p.time, year)).length
      : 0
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
    if (!loaded) return [];
    const s = loaded.summary;
    const list: [WrappedPage, number | null][] = [['overview', null]];
    if (s.topPlays.length) list.push(['top', s.topPlays[0].map.setId]);
    if (s.interesting) list.push(['interesting', s.interesting.map.setId]);
    if (s.mostPlayed.length) list.push(['maps', s.mostPlayed[0].map.setId]);
    if (s.mappers.length || s.artists.length) {
      list.push(['mappers', (s.mappers[0] ?? s.artists[0]).cover]);
    }
    list.push(['mods', null]);
    if (rankCaptures >= 2) list.push(['rank', null]);
    if (s.casino) list.push(['casino', null]);
    if (s.commissions || s.shop) list.push(['commissions', null]);
    if (s.daily) list.push(['daily', null]);
    if (s.social) list.push(['social', null]);
    if (s.staff) list.push(['staff', null]);
    return list.map(([page, cover]): PageInfo => ({ id: page, accent: accents[page], cover }));
  });

  const sets = $derived.by(() => {
    const all = loaded?.summary.mostPlayed.map((p) => p.map.setId) ?? [];
    return all.filter((set, i) => all.indexOf(set) === i);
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
{:else if loaded}
  <WrappedShell {pages} {year} userId={id} share={loaded.share}>
    {#snippet backdrop(shown)}
      {#if shown === 'overview'}<Mosaic {sets} />{/if}
    {/snippet}
    {#snippet children(shown)}
      {#if shown === 'overview'}
        <Overview summary={loaded.summary} user={loaded.user} {mainHistory} />
      {/if}
    {/snippet}
  </WrappedShell>
{:else}
  <div class="wrapped"></div>
{/if}
