<script lang="ts">
  import { coverUrl } from '$lib/assets';

  let { sets }: { sets: number[] } = $props();

  // Repeated until the tilted grid runs past every edge of a tall phone screen.
  const tiles = $derived(
    sets.length ? Array.from({ length: 96 }, (_, i) => sets[i % sets.length]) : []
  );
</script>

<div class="wrapped-mosaic">
  {#each tiles as set, i (i)}
    <div style:background-image="url({coverUrl(set)})"></div>
  {/each}
</div>
