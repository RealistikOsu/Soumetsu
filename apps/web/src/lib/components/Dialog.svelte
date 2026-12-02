<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    open = $bindable(false),
    class: className = '',
    children
  }: {
    open?: boolean;
    class?: string;
    children: Snippet;
  } = $props();

  let dialog = $state<HTMLDialogElement>();
  // A text selection that starts inside and is let go over the backdrop also fires a click on the backdrop.
  let pressedBackdrop = false;

  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });
</script>

<dialog
  bind:this={dialog}
  class="dialog {className}"
  onclose={() => (open = false)}
  onpointerdown={(event) => (pressedBackdrop = event.target === dialog)}
  onclick={(event) => {
    if (pressedBackdrop && event.target === dialog) open = false;
  }}
>
  {@render children()}
</dialog>
