<script setup lang="ts">
const route = useRoute()
const { loggedIn } = useUserSession()
const back = computed(() => safeRedirect(route.query.redirect, '/plans'))
const googleHref = computed(() => `/auth/google?redirect=${encodeURIComponent(back.value)}`)

const errors: Record<string, string> = {
  google: 'Google sign-in didn\'t finish. Try again, or pick a different Google account.',
  email: 'That Google account has no verified email address. Pick another account.'
}
const error = computed(() => errors[String(route.query.error ?? '')])

if (loggedIn.value) await navigateTo(back.value, { replace: true })
useSeoMeta({ title: 'Sign in', robots: 'noindex' })
</script>

<template>
  <div class="min-h-dvh flex flex-col">
    <AppHeader />
    <main class="mx-auto w-full max-w-[440px] px-5 py-16 flex-1">
      <h1 class="stamp text-[40px]">Sign in to save plans</h1>
      <p class="mt-3 text-graphite">Your plans, sizes and shopping lists stay in your account, on every device.</p>

      <p v-if="error" role="alert" class="mt-6 flex gap-2 rounded-[10px] border-[1.5px] border-pencil/40 bg-pencil/5 p-3 text-[15px]">
        <span aria-hidden="true" class="mt-0.5 size-4 shrink-0 rounded-full bg-pencil text-center text-[11px] font-bold leading-4 text-white">!</span>
        {{ error }}
      </p>

      <UButton :to="googleHref" external size="xl" block class="mt-8 min-h-12 justify-center gap-3">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        Continue with Google
      </UButton>
      <p class="mt-4 text-[13.5px] text-graphite">We only get your name, email and profile picture from Google.</p>
    </main>
  </div>
</template>
