<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useInjectedDarkMode } from '@/composables'

defineProps<{ label: string; configured?: boolean }>()
const value = defineModel<string>({ required: true })
const clear = defineModel<boolean>('clear')
const { t } = useI18n()
const dark = useInjectedDarkMode()
</script>

<template>
  <div class="space-y-2">
    <label class="block text-sm font-medium" :class="dark ? 'text-zinc-300' : 'text-zinc-700'">
      {{ label }}
      <input
        v-model="value"
        type="password"
        autocomplete="new-password"
        :disabled="clear"
        :placeholder="configured && !clear ? t('manage.settings.secretSet') : ''"
        class="mt-2 w-full rounded-md border px-4 py-2.5 shadow-sm focus:ring-2 focus:ring-zinc-500 disabled:opacity-60"
        :class="dark ? 'border-white/10 bg-zinc-950/45 text-white' : 'border-zinc-200/80 bg-white/80 text-zinc-950'"
      />
    </label>
    <label v-if="configured" class="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
      <input v-model="clear" type="checkbox" @change="value = ''" />
      {{ t('manage.settings.clearSecret') }}
    </label>
  </div>
</template>
