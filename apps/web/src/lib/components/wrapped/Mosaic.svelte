<script lang="ts">
  import { coverUrl } from '$lib/assets';

  let { sets }: { sets: number[] } = $props();

  const GAP = 4;
  // The tilt lifts one side of the grid by about this share of its width.
  const TILT = Math.tan((5 * Math.PI) / 180);

  let width = $state(0);
  let height = $state(0);

  // The grid hangs 40px past each side, so this is the 700px phone breakpoint.
  const columns = $derived(width <= 780 ? 4 : 8);
  // Enough rows to reach the bottom of the page even where the tilt pulls the grid up.
  const tiles = $derived.by(() => {
    if (!sets.length || !width) return [];
    const tile = (width - (columns - 1) * GAP) / columns;
    const rows = Math.ceil((height + width * TILT) / ((tile * 9) / 16 + GAP)) + 1;
    return Array.from({ length: rows * columns }, (_, i) => sets[i % sets.length]);
  });
</script>

<div
  class="wrapped-mosaic"
  style:grid-template-columns="repeat({columns}, 1fr)"
  bind:clientWidth={width}
  bind:clientHeight={height}
>
  {#each tiles as set, i (i)}
    <div style:background-image="url({coverUrl(set)})"></div>
  {/each}
</div>
