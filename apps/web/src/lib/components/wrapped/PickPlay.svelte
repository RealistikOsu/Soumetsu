<script lang="ts">
  import { describe } from '$lib/api/messages';
  import { query } from '$lib/api/query.svelte';
  import { setWrappedPick, wrappedPlays } from '$lib/api/wrapped';
  import { coverUrl } from '$lib/assets';
  import Dialog from '$lib/components/Dialog.svelte';
  import { dayMonth, number } from '$lib/format';
  import { m } from '$lib/paraglide/messages';
  import type { InterestingPlay } from '$lib/wrapped/types';

  // Mounted only while open, so the list is fetched when the dialog opens.
  let {
    year,
    userId,
    current,
    open = $bindable(),
    onpick
  }: {
    year: number;
    userId: number;
    current: InterestingPlay;
    open: boolean;
    onpick: (play: InterestingPlay | null) => void;
  } = $props();

  let search = $state('');
  let term = $state('');
  let timer: ReturnType<typeof setTimeout>;
  const plays = query((signal) => wrappedPlays(year, userId, term, signal));

  function onSearch() {
    clearTimeout(timer);
    timer = setTimeout(() => (term = search.trim()), 250);
  }

  let busy = $state(false);
  let failure = $state<string | null>(null);

  async function choose(ref: string | null) {
    busy = true;
    failure = null;
    try {
      onpick(await setWrappedPick(year, userId, ref));
      open = false;
    } catch (error) {
      failure = describe(error);
    } finally {
      busy = false;
    }
  }
</script>

<Dialog bind:open class="wrapped-dialog">
  <header>
    <h2>{m.wrapped_pick_title()}</h2>
    <button
      class="dialog-close"
      type="button"
      aria-label={m.wrapped_close()}
      onclick={() => (open = false)}
    >
      <i class="fa-solid fa-xmark"></i>
    </button>
  </header>
  {#if failure}<p class="dialog-note">{failure}</p>{/if}
  {#if current.picked}
    <button class="btn" type="button" disabled={busy} onclick={() => choose(null)}>
      {m.wrapped_pick_reset()}
    </button>
  {/if}
  <input
    class="input"
    autocomplete="off"
    type="search"
    placeholder={m.wrapped_pick_search()}
    aria-label={m.wrapped_pick_search()}
    bind:value={search}
    oninput={onSearch}
  />
  {#if plays.state.status === 'ready'}
    {#if plays.state.data.length}
      <ul>
        {#each plays.state.data as play (play.ref)}
          <li>
            <button
              type="button"
              class:active={play.ref === current.ref}
              disabled={busy}
              onclick={() => choose(play.ref)}
            >
              <i style:background-image="url({coverUrl(play.map.setId)})"></i>
              <span>
                <b>{play.map.title}</b>
                <small
                  >[{play.map.version}]{play.mods.length ? ` +${play.mods.join('')}` : ''}</small
                >
              </span>
              <span>
                <b>{number(Math.round(play.pp))}pp</b>
                <small>{number(play.accuracy, 2)}% · {dayMonth(play.time)}</small>
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted">{term ? m.wrapped_pick_no_match() : m.wrapped_pick_empty()}</p>
    {/if}
  {:else if plays.state.status === 'error'}
    <p class="dialog-note">{describe(plays.state.error)}</p>
  {:else}
    <span class="skel" style="width: 100%; height: 240px"></span>
  {/if}
</Dialog>
