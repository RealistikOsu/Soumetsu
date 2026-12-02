<script lang="ts">
  import type { Game } from '$lib/api/casino';
  import { gameTitle, multiplier } from '$lib/casino';
  import { number, signed } from '$lib/format';
  import { m } from '$lib/paraglide/messages';
  import { quipFor } from '$lib/wrapped/quips';
  import type { CasinoSummary, WrappedSummary } from '$lib/wrapped/types';
  import Quip from './Quip.svelte';

  let { summary, casino }: { summary: WrappedSummary; casino: CasinoSummary } = $props();
</script>

<h1 class="wrapped-title"><small>{summary.year}</small>{m.wrapped_page_casino()}</h1>

<div class="wrapped-stats">
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_coins_bet()}</small>
    <b>{number(casino.bet)}</b>
  </div>
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_net()}</small>
    <b class:neg={casino.net < 0} class:pos={casino.net > 0}>{signed(casino.net)}</b>
  </div>
  {#if casino.biggest}
    <div class="wrapped-stat">
      <small>{m.wrapped_stat_biggest_win()}</small>
      <b
        >{number(casino.biggest.payout)}<span
          >{` · ${multiplier(casino.biggest.multiplier)} ${gameTitle(casino.biggest.game as Game)}`}</span
        ></b
      >
    </div>
  {/if}
  <div class="wrapped-stat">
    <small>{m.wrapped_stat_games()}</small>
    <b>{number(casino.games)}</b>
  </div>
</div>

<div class="wrapped-games">
  {#each casino.perGame as game (game.game)}
    <div>
      <b>{gameTitle(game.game as Game)}</b>
      <span>{`${m.wrapped_games_count({ count: game.games })} · `}</span><span
        class:up={game.net > 0}
        class:down={game.net < 0}>{signed(game.net)}</span
      >
    </div>
  {/each}
</div>

<Quip quip={quipFor('casino', summary)} />
