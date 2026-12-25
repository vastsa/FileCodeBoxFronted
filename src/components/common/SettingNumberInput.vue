<template>
  <div class="space-y-2">
    <label
      :for="id"
      class="block text-sm font-medium"
      :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
    >
      {{ label }}
    </label>
    <div class="flex items-center space-x-2">
      <input
        type="number"
        :id="id"
        :aria-invalid="!!error"
        :aria-describedby="error ? `${id}-error` : undefined"
        :value="Number.isFinite(modelValue) ? modelValue : ''"
        :min="min"
        :max="max"
        step="1"
        class="w-24 rounded-xl border px-4 py-2.5 shadow-sm outline-none transition-all duration-200 ease-in-out focus:border-zinc-500 focus:ring-2 focus:ring-zinc-500"
        :class="[
          isDarkMode
            ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
            : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
        ]"
        @input="handleInput"
      />
      <span :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']">{{ suffix }}</span>
    </div>
    <p
      v-if="error"
      :id="`${id}-error`"
      role="alert"
      class="text-sm"
      :class="isDarkMode ? 'text-red-300' : 'text-red-700'"
    >
      {{ error }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { inject, useId } from 'vue'

defineProps<{
  label: string
  modelValue: number
  suffix: string
  min?: number
  max?: number
  error?: string
}>()

const isDarkMode = inject('isDarkMode')
const id = useId()

const emit = defineEmits<{
  'update:modelValue': [value: number]
}>()

const handleInput = (event: Event) => {
  emit('update:modelValue', (event.target as HTMLInputElement).valueAsNumber)
}
</script>
