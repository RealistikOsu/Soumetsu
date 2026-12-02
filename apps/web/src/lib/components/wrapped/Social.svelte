<script lang="ts">
  import { number } from '$lib/format';
  import { m } from '$lib/paraglide/messages';
  import { quipFor } from '$lib/wrapped/quips';
  import type { SocialSummary, WrappedSummary } from '$lib/wrapped/types';
  import Quip from './Quip.svelte';

  let { summary, social }: { summary: WrappedSummary; social: SocialSummary } = $props();

  const counts = $derived(
    [
      { label: m.wrapped_stat_comments_written(), value: social.commentsWritten },
      { label: m.wrapped_stat_comments_received(), value: social.commentsReceived },
      { label: m.wrapped_stat_name_changes(), value: social.nameChanges },
      { label: m.wrapped_stat_maps_uploaded(), value: social.mapsUploaded }
    ].filter((c) => c.value > 0)
  );
</script>

<h1 class="wrapped-title"><small>{summary.year}</small>{m.wrapped_page_social()}</h1>

<div class="wrapped-stats">
  {#if social.clan}
    <div class="wrapped-stat wrapped-stat-wide">
      <small>{m.wrapped_stat_clan()}</small>
      <b><a href="/c/{social.clan.id}">[{social.clan.tag}] {social.clan.name}</a></b>
    </div>
  {/if}
  {#each counts as c (c.label)}
    <div class="wrapped-stat">
      <small>{c.label}</small>
      <b>{number(c.value)}</b>
    </div>
  {/each}
</div>

<Quip quip={quipFor('social', summary)} />
