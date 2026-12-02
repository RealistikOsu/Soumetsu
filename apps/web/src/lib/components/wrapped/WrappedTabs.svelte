<script lang="ts" generics="T extends string">
  import { tick } from 'svelte';

  let {
    tabs,
    active = $bindable()
  }: {
    tabs: { id: T; label: string }[];
    active: T;
  } = $props();

  let list = $state<HTMLElement>();

  // Arrows move between the tabs here; the shell leaves them alone inside a tablist.
  async function onkeydown(event: KeyboardEvent) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const at = tabs.findIndex((t) => t.id === active);
    active = tabs[(at + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length].id;
    await tick();
    list?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  }
</script>

<div class="wrapped-tabs" role="tablist" tabindex="-1" bind:this={list} {onkeydown}>
  {#each tabs as t (t.id)}
    <button
      type="button"
      role="tab"
      class:active={t.id === active}
      aria-selected={t.id === active}
      tabindex={t.id === active ? 0 : -1}
      onclick={() => (active = t.id)}
    >
      {t.label}
    </button>
  {/each}
</div>
