<script lang="ts">
  import type { WrappedMap } from '$lib/wrapped/types';

  let { map, mods, href }: { map: WrappedMap; mods?: string[]; href?: string } = $props();
</script>

<div class="wrapped-map">
  {#if href}<a {href}>{map.title}</a>{:else}<b>{map.title}</b>{/if}
  <small>{map.artist} · [{map.version}]</small>
  {#if mods?.length}
    <div class="wrapped-mods">
      {#each mods as mod (mod)}<span>{mod}</span>{/each}
    </div>
  {/if}
</div>
