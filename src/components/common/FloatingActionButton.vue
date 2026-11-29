<script setup>
import IconPlus from "@/assets/icons/IconPlus.vue"

defineProps({
  show: {
    type: Boolean,
    default: true,
  },
  label: { type: String, default: "Add transaction" },
  raised: {
    type: Boolean,
    default: false,
  },
})

defineEmits(["click"])
</script>

<template>
  <Teleport to="body">
    <div v-if="show" :class="['md-fab-position fixed right-6 z-40', raised ? 'md-fab-raised bottom-safe-24' : 'bottom-safe-6']">
      <button
        type="button"
        :aria-label="label"
        @click="$emit('click')"
        class="md-fab flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 transition-transform hover:scale-105 active:scale-95"
      >
        <IconPlus />
      </button>
    </div>
  </Teleport>
</template>
