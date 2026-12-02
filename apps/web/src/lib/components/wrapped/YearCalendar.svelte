<script lang="ts">
  let { year, colours }: { year: number; colours: Record<string, string> } = $props();

  const DAY = 86_400_000;

  // Weeks run down the columns from Monday, so 1 January sits on its own weekday's row.
  const cells = $derived.by(() => {
    const start = Date.UTC(year, 0, 1);
    const lead = (new Date(start).getUTCDay() + 6) % 7;
    const days = (Date.UTC(year + 1, 0, 1) - start) / DAY;
    return [
      ...Array.from({ length: lead }, () => null),
      ...Array.from({ length: days }, (_, i) =>
        new Date(start + i * DAY).toISOString().slice(0, 10)
      )
    ];
  });
</script>

<div class="wrapped-calendar">
  <div>
    {#each cells as date, i (i)}
      <i class:blank={!date} style:background={date ? colours[date] : undefined}></i>
    {/each}
  </div>
</div>
