<script setup lang="ts">
import type { ProductDimensions } from '#shared/types/product'

const props = defineProps<{ dims: ProductDimensions }>()

const fmt = (n?: number) => {
  if (n == null) return '?'
  const whole = Math.floor(n)
  const frac = Math.round((n - whole) * 16)
  if (!frac) return `${whole}`
  const g = gcd(frac, 16)
  return `${whole}-${frac / g}/${16 / g}`
}
function gcd(a: number, b: number): number { return b ? gcd(b, a % b) : a }
const text = computed(() => `${fmt(props.dims.width?.value)} × ${fmt(props.dims.depth?.value)} × ${fmt(props.dims.height?.value)} in`)
</script>

<template>
  <span class="measure" :aria-label="`Width ${fmt(dims.width?.value)}, depth ${fmt(dims.depth?.value)}, height ${fmt(dims.height?.value)} inches`">{{ text }}</span>
</template>
