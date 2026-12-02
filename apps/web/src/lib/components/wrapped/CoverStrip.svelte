<script lang="ts">
  let {
    images,
    labels,
    square = false,
    selected = $bindable(0)
  }: {
    images: string[];
    labels: string[];
    square?: boolean;
    selected?: number;
  } = $props();
</script>

<div class="wrapped-covers" class:square>
  {#each images as image, i (i)}
    <button
      type="button"
      class:active={i === selected}
      style:background-image="url({image})"
      aria-label={labels[i]}
      aria-pressed={i === selected}
      onclick={() => (selected = i)}
    >
      <i>{i + 1}</i>
    </button>
  {/each}
</div>
