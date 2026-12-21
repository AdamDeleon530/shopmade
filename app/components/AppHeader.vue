<script setup lang="ts">
const { loggedIn, user, clear } = useUserSession()
const route = useRoute()
const signInHref = computed(() => `/sign-in?redirect=${encodeURIComponent(route.fullPath)}`)

async function signOut() {
  await clear()
  await navigateTo('/')
}

const menu = computed(() => [
  [{ label: user.value?.email ?? '', type: 'label' as const }],
  [
    { label: 'My plans', to: '/plans' },
    { label: 'Sign out', onSelect: signOut }
  ]
])
</script>

<template>
  <header class="mx-auto w-full max-w-[1180px] px-5 pt-6 flex items-center justify-between gap-4">
    <AppWordmark />
    <nav class="flex items-center gap-1" aria-label="Account">
      <slot />
      <UDropdownMenu v-if="loggedIn" :items="menu" :content="{ align: 'end' }">
        <UButton variant="ghost" color="neutral" class="min-h-11 gap-2" :aria-label="`Account menu for ${user?.name || user?.email}`">
          <UAvatar :src="user?.avatarUrl ?? undefined" :alt="user?.name || user?.email" size="sm" />
          <span class="hidden sm:inline">{{ user?.name?.split(' ')[0] || 'Account' }}</span>
        </UButton>
      </UDropdownMenu>
      <UButton v-else :to="signInHref" variant="outline" color="neutral" class="min-h-11">Sign in</UButton>
    </nav>
  </header>
</template>
