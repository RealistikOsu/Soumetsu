<script lang="ts">
  import { m } from '$lib/paraglide/messages';
  import type { Line, Quip } from '$lib/wrapped/quips';

  let { quip }: { quip: Quip } = $props();

  // Quip keys are picked at runtime, so they go through the messages by name.
  const text = (line: Line) =>
    (m as unknown as Record<string, (params: Line['params']) => string>)[line.key](line.params);
</script>

<p class="wrapped-quip">
  {text(quip)}
  {#if quip.extra}<small>{text(quip.extra)}</small>{/if}
</p>
