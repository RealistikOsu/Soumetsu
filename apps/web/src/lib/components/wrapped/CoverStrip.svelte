<script lang="ts">
  import { coverUrl } from '$lib/assets';

  let {
    sets,
    labels,
    selected = $bindable(0)
  }: {
    sets: number[];
    labels: string[];
    selected?: number;
  } = $props();
</script>

<div class="wrapped-covers">
  {#each sets as set, i (i)}
    <button
      type="button"
      class:active={i === selected}
      style:background-image="url({coverUrl(set, 'card')})"
      aria-label={labels[i]}
      aria-pressed={i === selected}
      onclick={() => (selected = i)}
    >
      <i>{i + 1}</i>
    </button>
  {/each}
</div>
