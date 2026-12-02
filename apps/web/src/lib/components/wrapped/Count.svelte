<script lang="ts">
  import { number } from '$lib/format';

  let { count, text }: { count: number; text: string } = $props();

  // The phrase is translated whole so the word agrees with the number; only the number is drawn big.
  const parts = $derived(text.split(number(count)));
</script>

{#if parts.length === 2}{#if parts[0]}<span>{parts[0]}</span>{/if}{number(count)}<span
    >{parts[1]}</span
  >{:else}{text}{/if}
