<script lang="ts">
  import { page } from '$app/state';
  import { isApiError } from '$lib/api/errors';
  import { describe } from '$lib/api/messages';
  import { query } from '$lib/api/query.svelte';
  import { wrapped } from '$lib/api/wrapped';
  import NotFound from '$lib/components/NotFound.svelte';
  import WrappedView from '$lib/components/wrapped/WrappedView.svelte';
  import { m } from '$lib/paraglide/messages';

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
  {#key `${year}/${id}`}
    <WrappedView {loaded} {year} {id} />
  {/key}
{:else}
  <div class="wrapped"></div>
{/if}
