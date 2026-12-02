<script lang="ts" module>
  import type { Page } from '$lib/wrapped/quips';

  // One staff page holds both staff quips behind its tabs.
  export type WrappedPage = Exclude<Page, 'staffNominator' | 'staffModerator'> | 'staff';

  export interface PageInfo {
    id: WrappedPage;
    accent: string;
    cover: number | null;
  }
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { replaceState } from '$app/navigation';
  import { coverUrl } from '$lib/assets';
  import { m } from '$lib/paraglide/messages';

  let {
    pages,
    year,
    userId,
    children,
    backdrop,
    bar
  }: {
    pages: PageInfo[];
    year: number;
    userId: number;
    children: Snippet<[WrappedPage]>;
    backdrop?: Snippet<[WrappedPage]>;
    // Controls that sit in the top bar next to Share.
    bar?: Snippet;
  } = $props();

  const titles: Record<WrappedPage, () => string> = {
    overview: m.wrapped_page_overview,
    top: m.wrapped_page_top,
    interesting: m.wrapped_page_interesting,
    maps: m.wrapped_page_maps,
    mappers: m.wrapped_page_mappers,
    mods: m.wrapped_page_mods,
    rank: m.wrapped_page_rank,
    casino: m.wrapped_page_casino,
    commissions: m.wrapped_page_commissions,
    daily: m.wrapped_page_daily,
    social: m.wrapped_page_social,
    staff: m.wrapped_page_staff
  };

  // Kept by id, so a page that turns up late (rank history loads after the rest) doesn't shift the one shown.
  let current = $state(location.hash.slice(1));
  let direction = $state(1);
  let copied = $state(false);
  let touch: { x: number; y: number } | null = null;
  let strip = $state<HTMLElement>();

  const index = $derived(
    Math.max(
      0,
      pages.findIndex((p) => p.id === current)
    )
  );
  const shown = $derived(pages[index]);

  const pad = (n: number) => String(n).padStart(2, '0');

  // Only the strip scrolls: scrollIntoView would also drag the window down to it on a long phone page.
  $effect(() => {
    void index;
    const thumb = strip?.querySelector<HTMLElement>('.active');
    if (!strip || !thumb) return;
    const right = thumb.offsetLeft + thumb.offsetWidth;
    if (thumb.offsetLeft < strip.scrollLeft) strip.scrollLeft = thumb.offsetLeft;
    else if (right > strip.scrollLeft + strip.clientWidth) {
      strip.scrollLeft = right - strip.clientWidth;
    }
  });

  function go(to: number) {
    if (to < 0 || to >= pages.length || to === index) return;
    direction = Math.sign(to - index);
    current = pages[to].id;
    replaceState(`#${current}`, {});
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (
      event.target instanceof Element &&
      event.target.closest('input, select, textarea, dialog, [role="tablist"]')
    )
      return;
    if (event.key === 'ArrowLeft') go(index - 1);
    else if (event.key === 'ArrowRight') go(index + 1);
  }

  // Strips that scroll sideways, the rank chart's scrubbing and the pick dialog keep their own swipes.
  function ontouchstart(event: TouchEvent) {
    const [finger] = event.touches;
    const onStrip =
      event.target instanceof Element &&
      event.target.closest('.wrapped-thumbs, .wrapped-covers, .wrapped-tabs, .chart, dialog');
    touch =
      event.touches.length === 1 && !onStrip ? { x: finger.clientX, y: finger.clientY } : null;
  }

  function ontouchend(event: TouchEvent) {
    if (!touch) return;
    const [finger] = event.changedTouches;
    const dx = finger.clientX - touch.x;
    const dy = finger.clientY - touch.y;
    touch = null;
    if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy)) go(index + (dx < 0 ? 1 : -1));
  }

  // The clipboard can be refused (no permission, or an insecure origin); the button then just stays as it is.
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${location.origin}/wrapped/${year}/${userId}`);
    } catch {
      return;
    }
    copied = true;
    setTimeout(() => (copied = false), 2000);
  }
</script>

<svelte:window {onkeydown} {ontouchstart} {ontouchend} />

<div class="wrapped" style:--acc={shown.accent}>
  {#key shown.cover}
    {#if shown.cover}
      <div
        class="wrapped-cover"
        style:background-image="url({coverUrl(shown.cover, 'cover')})"
      ></div>
    {/if}
  {/key}
  <div class="wrapped-shade"></div>
  {#key shown.id}
    <div class="wrapped-backdrop">{@render backdrop?.(shown.id)}</div>
  {/key}

  <header class="wrapped-bar">
    <a class="logo" href="/"><img src="/img/logo.png" alt="RealistikOsu" /></a>
    <span>{m.wrapped_title({ year })}</span>
    <div class="wrapped-actions">
      {@render bar?.()}
      <button class="btn btn-blue" type="button" onclick={copyLink}>
        {copied ? m.wrapped_copied() : m.wrapped_share()}
      </button>
      <a class="btn" href="/u/{userId}" aria-label={m.wrapped_close()}>
        <i class="fa-solid fa-xmark"></i>
      </a>
    </div>
  </header>

  <div class="wrapped-body">
    {#key shown.id}
      <div class="wrapped-page" style:--dir={direction}>
        <span class="wrapped-mark" aria-hidden="true">{pad(index)}</span>
        {@render children(shown.id)}
      </div>
    {/key}

    <nav class="wrapped-switch">
      <div class="wrapped-thumbs" bind:this={strip}>
        {#each pages as p, i (p.id)}
          <button
            type="button"
            class:active={i === index}
            style:background={p.accent}
            aria-label={titles[p.id]()}
            aria-current={i === index ? 'page' : undefined}
            onclick={() => go(i)}
          ></button>
        {/each}
      </div>
      <div class="wrapped-count">
        <button
          type="button"
          aria-label={m.wrapped_prev()}
          disabled={index === 0}
          onclick={() => go(index - 1)}><i class="fa-solid fa-chevron-left"></i></button
        >
        {pad(index)} / {pad(pages.length - 1)}
        <button
          type="button"
          aria-label={m.wrapped_next()}
          disabled={index === pages.length - 1}
          onclick={() => go(index + 1)}><i class="fa-solid fa-chevron-right"></i></button
        >
      </div>
    </nav>
  </div>
</div>
