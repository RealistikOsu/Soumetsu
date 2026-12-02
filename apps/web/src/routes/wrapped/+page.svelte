<script lang="ts">
  import { goto } from '$app/navigation';
  import { session } from '$lib/auth/session.svelte';
  import { wrappedYear } from '$lib/wrapped/year';

  // Wait for the session to load, or a logged-in player would be sent to log in.
  $effect(() => {
    if (!session.ready) return;
    if (session.user) {
      goto(`/wrapped/${wrappedYear(new Date())}/${session.user.id}`, { replaceState: true });
    } else {
      goto('/login?redir=%2Fwrapped', { replaceState: true });
    }
  });
</script>
