<script lang="ts" module>
  export type StaffTab = 'nominator' | 'moderator';
</script>

<script lang="ts">
  import { coverUrl } from '$lib/assets';
  import { dayMonth, fromIso, monthName, number } from '$lib/format';
  import { m } from '$lib/paraglide/messages';
  import { quipFor } from '$lib/wrapped/quips';
  import type { StaffSummary, WrappedSummary } from '$lib/wrapped/types';
  import Count from './Count.svelte';
  import Quip from './Quip.svelte';

  let {
    summary,
    staff,
    tab = $bindable()
  }: {
    summary: WrappedSummary;
    staff: StaffSummary;
    tab: StaffTab;
  } = $props();

  const tabs = $derived((['nominator', 'moderator'] as const).filter((t) => staff[t]));
  const nominator = $derived(staff.nominator);
  const moderator = $derived(staff.moderator);

  // A UTC calendar day, so it's shown as one whatever the viewer's zone.
  const busiestDay = $derived(
    nominator?.busiestDay ? dayMonth(fromIso(`${nominator.busiestDay.date}T00:00:00Z`), 'UTC') : ''
  );
  const nominatorCounts = $derived(
    nominator
      ? [
          { label: m.wrapped_stat_sets_ranked(), value: nominator.ranked, colour: 'var(--green)' },
          { label: m.wrapped_stat_sets_loved(), value: nominator.loved, colour: 'var(--pink)' },
          { label: m.wrapped_stat_unranked(), value: nominator.unranked, colour: 'var(--muted)' }
        ].filter((c) => c.value > 0)
      : []
  );
  const moderatorCounts = $derived(
    moderator
      ? [
          { label: m.wrapped_stat_restrictions(), value: moderator.restrictions },
          { label: m.wrapped_stat_rollbacks(), value: moderator.rollbacks },
          {
            label: m.wrapped_stat_comments_wiped(),
            value: moderator.commentsWiped,
            unit: (count: number) => m.wrapped_players({ count })
          },
          { label: m.wrapped_stat_names_changed(), value: moderator.renames },
          { label: m.wrapped_stat_accounts_edited(), value: moderator.edits }
        ].filter((c) => c.value > 0)
      : []
  );
</script>

<h1 class="wrapped-title"><small>{summary.year}</small>{m.wrapped_page_staff()}</h1>

<div class="wrapped-tabs" role="tablist">
  {#each tabs as t (t)}
    <button
      type="button"
      role="tab"
      class:active={t === tab}
      aria-selected={t === tab}
      onclick={() => (tab = t)}
    >
      {t === 'nominator' ? m.wrapped_tab_nominator() : m.wrapped_tab_moderator()}
    </button>
  {/each}
</div>

{#if tab === 'nominator' && nominator}
  <div class="wrapped-stats">
    {#each nominatorCounts as c (c.label)}
      <div class="wrapped-stat" style:--acc={c.colour}>
        <small>{c.label}</small>
        <b>{number(c.value)}</b>
      </div>
    {/each}
    {#if nominator.busiestDay}
      {@const day = nominator.busiestDay}
      <div class="wrapped-stat" style:--acc="var(--yellow)">
        <small>{m.wrapped_stat_busiest_day()}</small>
        <b
          ><Count count={day.sets} text={m.wrapped_sets_count({ count: day.sets })} /><span
            >{` · ${busiestDay}`}</span
          ></b
        >
      </div>
    {/if}
  </div>
  {#if nominator.topMap}
    <div class="wrapped-rows">
      <div>
        <h4>{m.wrapped_most_played_ranked()}</h4>
        <div class="wrapped-ranked">
          <div style:background-image="url({coverUrl(nominator.topMap.map.setId)})"></div>
          <span>
            <b>{nominator.topMap.map.title}</b>
            {m.wrapped_plays_count({ count: nominator.topMap.plays })}
          </span>
        </div>
      </div>
    </div>
  {/if}
  <Quip quip={quipFor('staffNominator', summary)} />
{:else if moderator}
  <div class="wrapped-stats">
    {#each moderatorCounts as c (c.label)}
      <div class="wrapped-stat">
        <small>{c.label}</small>
        <b
          >{#if c.unit}<Count count={c.value} text={c.unit(c.value)} />{:else}{number(
              c.value
            )}{/if}</b
        >
      </div>
    {/each}
    {#if moderator.busiestMonth !== null}
      <div class="wrapped-stat">
        <small>{m.wrapped_stat_busiest_month()}</small>
        <b>{monthName(moderator.busiestMonth)}</b>
      </div>
    {/if}
  </div>
  <Quip quip={quipFor('staffModerator', summary)} />
{/if}
