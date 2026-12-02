<script lang="ts">
  import { query } from '$lib/api/query.svelte';
  import { profile } from '$lib/api/users';
  import { profileHistory, type ProfileHistory } from '$lib/api/v1';
  import { coverUrl } from '$lib/assets';
  import { mapperImage } from '$lib/wrapped/mapper';
  import Avatar from '$lib/components/Avatar.svelte';
  import { number, signed } from '$lib/format';
  import { isLazer, modeNames, relaxNames } from '$lib/modes';
  import { m } from '$lib/paraglide/messages';
  import { quipFor } from '$lib/wrapped/quips';
  import type { WrappedSummary } from '$lib/wrapped/types';
  import { inYear } from '$lib/wrapped/year';
  import Quip from './Quip.svelte';

  let {
    summary,
    user,
    mainHistory
  }: {
    summary: WrappedSummary;
    user: { id: number; username: string };
    // The main board's rank history, which the page already loads for the rank page.
    mainHistory: ProfileHistory | null;
  } = $props();

  let picked = $state(0);
  const board = $derived(summary.boards[picked]);

  const now = query((signal) =>
    profile(user.id, board.mode, board.rx, signal).then((p) => p.stats.global_rank)
  );
  const other = query<ProfileHistory | null>((signal) =>
    picked === 0 || isLazer(board.rx)
      ? Promise.resolve(null)
      : profileHistory('rank', user.id, board.mode, board.rx, signal).catch(() => null)
  );

  const rank = $derived.by(() => {
    if (now.state.status === 'loading') return '\u00a0';
    if (now.state.status === 'error' || !now.state.data) return '-';
    const current = now.state.data;
    const found =
      picked === 0 ? mainHistory : other.state.status === 'ready' ? other.state.data : null;
    const start =
      found?.status === 'ready'
        ? found.points.find((p) => p.value > 0 && inYear(p.time, summary.year))?.value
        : undefined;
    return start && start !== current
      ? `#${number(start)} → #${number(current)}`
      : `#${number(current)}`;
  });

  const boardName = (b: { mode: number; rx: number }) => `${modeNames[b.mode]} ${relaxNames[b.rx]}`;

  const net = $derived(summary.casino?.net ?? 0);
  const best = $derived(summary.topPlays[0]);
</script>

<div class="wrapped-head">
  <Avatar id={user.id} />
  <div>
    <b>{user.username}</b>
    <small>{m.wrapped_your_year()}</small>
  </div>
  {#if summary.boards.length > 1}
    <select class="wrapped-board" aria-label={m.wrapped_board()} bind:value={picked}>
      {#each summary.boards as b, i (i)}
        <option value={i}>{boardName(b)}</option>
      {/each}
    </select>
  {:else}
    <span class="wrapped-board">{boardName(board)}</span>
  {/if}
</div>

<div class="wrapped-stats">
  {#if summary.dedication !== null}
    <div class="wrapped-stat">
      <small>{m.wrapped_stat_dedication()}</small>
      <b>{m.wrapped_dedication_value({ percent: summary.dedication })}</b>
    </div>
  {/if}
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_plays()}</small>
    <b>{number(summary.plays)}</b>
  </div>
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_time()}</small>
    <b>{m.wrapped_hours({ hours: number(Math.round(summary.seconds / 3600)) })}</b>
  </div>
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_accuracy_avg()}</small>
    <b>{number(summary.accuracy, 2)}%</b>
  </div>
  {#if best}
    <div class="wrapped-stat">
      <small>{m.wrapped_stat_best_play()}</small>
      <b>{number(Math.round(best.pp))}<span>{m.wrapped_stat_pp()}</span></b>
    </div>
  {/if}
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_rank()}</small>
    <b>{rank}</b>
  </div>
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_first_places()}</small>
    <b>{number(summary.firstPlaces)}</b>
  </div>
  {#if summary.casino}
    <div class="wrapped-stat">
      <small>{m.wrapped_stat_casino()}</small>
      <b class:neg={net < 0} class:pos={net > 0}>{signed(net)}</b>
    </div>
  {/if}
</div>

<Quip quip={quipFor('overview', summary)} />

<div class="wrapped-rows">
  {#if summary.topPlays.length}
    <div>
      <h4>{m.wrapped_page_top()}</h4>
      <div class="wrapped-mini">
        {#each summary.topPlays.slice(0, 5) as play, i (play.ref)}
          <div
            style:background-image="url({coverUrl(play.map.setId)})"
            title="{play.map.artist} - {play.map.title} [{play.map.version}]"
          >
            <i>{i + 1}</i>
          </div>
        {/each}
      </div>
    </div>
  {/if}
  {#if summary.mappers.length}
    <div>
      <h4>{m.wrapped_favourite_mappers()}</h4>
      <div class="wrapped-mini">
        {#each summary.mappers.slice(0, 5) as mapper, i (i)}
          <div
            class:square={mapper.avatar}
            style:background-image="url({mapperImage(mapper)})"
            title={mapper.name}
          ></div>
        {/each}
      </div>
    </div>
  {/if}
</div>
