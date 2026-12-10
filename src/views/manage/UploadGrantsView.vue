<template>
  <div class="space-y-6 p-6">
    <p
      v-if="guestUploadOpen === true"
      class="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300"
    >
      {{ t('admin.uploadGrants.guestUploadOpenHint') }}
    </p>

    <section class="theme-panel rounded-2xl border p-5 shadow-sm sm:p-6">
      <h3 class="theme-text-strong text-base font-semibold">
        {{ t('admin.uploadGrants.createTitle') }}
      </h3>
      <form class="mt-4 grid gap-4 sm:grid-cols-4" @submit.prevent="createGrant">
        <label class="block space-y-1.5">
          <span class="theme-text-muted text-xs font-medium">
            {{ t('admin.uploadGrants.ttlLabel') }}
          </span>
          <select
            v-model.number="expiresIn"
            class="w-full rounded-xl border px-3 py-2 text-sm outline-none transition-colors focus:border-zinc-500"
            :class="fieldClass"
          >
            <option v-for="option in ttlOptions" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
        </label>

        <label class="block space-y-1.5">
          <span class="theme-text-muted text-xs font-medium">
            {{ t('admin.uploadGrants.maxUsesLabel') }}
          </span>
          <input
            v-model.number="maxUses"
            type="number"
            min="1"
            step="1"
            required
            class="w-full rounded-xl border px-3 py-2 text-sm outline-none transition-colors focus:border-zinc-500"
            :class="fieldClass"
          />
        </label>

        <label class="block space-y-1.5 sm:col-span-2">
          <span class="theme-text-muted text-xs font-medium">
            {{ t('admin.uploadGrants.noteLabel') }}
          </span>
          <input
            v-model="note"
            type="text"
            maxlength="100"
            :placeholder="t('admin.uploadGrants.notePlaceholder')"
            class="w-full rounded-xl border px-3 py-2 text-sm outline-none transition-colors focus:border-zinc-500"
            :class="fieldClass"
          />
        </label>

        <div class="sm:col-span-4">
          <BaseButton type="submit" :loading="isCreating">
            <template #icon><PlusIcon class="mr-2 h-4 w-4" /></template>
            {{ t('admin.uploadGrants.createButton') }}
          </BaseButton>
        </div>
      </form>
    </section>

    <section
      v-if="createdGrant"
      class="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 shadow-sm sm:p-6"
    >
      <div class="flex items-start justify-between gap-4">
        <div class="space-y-1">
          <h3 class="theme-text-strong text-base font-semibold">
            {{ t('admin.uploadGrants.createdTitle') }}
          </h3>
          <p class="text-xs text-emerald-700 dark:text-emerald-300">
            {{ t('admin.uploadGrants.shownOnceHint') }}
          </p>
        </div>
        <button
          type="button"
          class="theme-text-muted rounded-lg p-1 hover:opacity-80"
          :aria-label="t('common.close')"
          @click="dismissCreatedGrant"
        >
          <XIcon class="h-4 w-4" />
        </button>
      </div>

      <div class="mt-4 space-y-3">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <code class="theme-text-strong break-all rounded-lg px-3 py-2 font-mono text-sm" :class="codeBoxClass">
            {{ createdGrant.code }}
          </code>
          <div class="flex shrink-0 flex-wrap gap-2">
            <BaseButton size="sm" variant="secondary" @click="copyGrantCode(createdGrant.code)">
              <template #icon><CopyIcon class="mr-1.5 h-3.5 w-3.5" /></template>
              {{ t('admin.uploadGrants.copyCode') }}
            </BaseButton>
            <BaseButton size="sm" @click="copyGrantLink(createdGrant.code)">
              <template #icon><LinkIcon class="mr-1.5 h-3.5 w-3.5" /></template>
              {{ t('admin.uploadGrants.copyLink') }}
            </BaseButton>
          </div>
        </div>
        <p class="theme-text-muted break-all font-mono text-xs">
          {{ getGrantLink(createdGrant.code) }}
        </p>
      </div>
    </section>

    <section class="theme-panel overflow-hidden rounded-2xl border shadow-sm">
      <div v-if="isLoading" class="theme-text-muted px-6 py-16 text-center text-sm">
        {{ t('common.loading') }}
      </div>
      <div v-else-if="grants.length === 0" class="theme-text-muted px-6 py-16 text-center text-sm">
        {{ t('admin.uploadGrants.empty') }}
      </div>
      <ul v-else class="divide-y" :class="isDarkMode ? 'divide-white/10' : 'divide-zinc-200/80'">
        <li
          v-for="grant in grants"
          :key="grant.id"
          class="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div class="min-w-0 space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <code class="theme-text-strong font-mono text-sm font-semibold">
                {{ grant.code_hint }}
              </code>
              <span
                class="rounded-full px-2 py-0.5 text-xs font-medium"
                :class="statusBadgeClass(grant)"
              >
                {{ statusLabel(grant) }}
              </span>
              <span class="theme-text-muted text-xs">
                {{ t('admin.uploadGrants.usage', { used: grant.used_count, max: grant.max_uses }) }}
              </span>
            </div>
            <p v-if="grant.note" class="theme-text-muted break-words text-sm">
              {{ grant.note }}
            </p>
            <p class="theme-text-muted text-xs">
              {{ t('admin.uploadGrants.expiresAt', { time: formatTimestamp(grant.expires_at) }) }}
            </p>
          </div>

          <div class="shrink-0">
            <BaseButton
              size="sm"
              variant="danger"
              :loading="deletingId === grant.id"
              @click="revokeGrant(grant.id)"
            >
              <template #icon><Trash2Icon class="mr-1.5 h-3.5 w-3.5" /></template>
              {{ t('admin.uploadGrants.revoke') }}
            </BaseButton>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { CopyIcon, LinkIcon, PlusIcon, RefreshCwIcon, Trash2Icon, XIcon } from 'lucide-vue-next'
import BaseButton from '@/components/common/BaseButton.vue'
import { useAdminHeaderActions, useInjectedDarkMode, useUploadGrants } from '@/composables'
import type { UploadGrantItem } from '@/types'
import { formatTimestamp } from '@/utils/common'
import { getUploadGrantStatus } from '@/utils/upload-grant'

const { t } = useI18n()
const isDarkMode = useInjectedDarkMode()
const {
  grants,
  isLoading,
  isCreating,
  deletingId,
  createdGrant,
  guestUploadOpen,
  expiresIn,
  maxUses,
  note,
  loadGrants,
  createGrant,
  revokeGrant,
  dismissCreatedGrant,
  copyGrantCode,
  copyGrantLink,
  getGrantLink
} = useUploadGrants()

const ttlOptions = computed(() => [
  { value: 900, label: t('admin.uploadGrants.ttlOptions.15m') },
  { value: 3600, label: t('admin.uploadGrants.ttlOptions.1h') },
  { value: 21600, label: t('admin.uploadGrants.ttlOptions.6h') },
  { value: 86400, label: t('admin.uploadGrants.ttlOptions.1d') },
  { value: 604800, label: t('admin.uploadGrants.ttlOptions.7d') },
  { value: 2592000, label: t('admin.uploadGrants.ttlOptions.30d') }
])

const fieldClass = computed(() =>
  isDarkMode.value
    ? 'border-white/10 bg-zinc-950/60 text-zinc-100 placeholder-zinc-500'
    : 'border-zinc-200 bg-white text-zinc-900 placeholder-zinc-400'
)

const codeBoxClass = computed(() =>
  isDarkMode.value ? 'bg-zinc-950/60 border border-white/10' : 'bg-white/80 border border-zinc-200'
)

const statusLabel = (grant: UploadGrantItem) => {
  const status = getUploadGrantStatus(grant)
  return t(`admin.uploadGrants.status.${status}`)
}

const statusBadgeClass = (grant: UploadGrantItem) => {
  const status = getUploadGrantStatus(grant)
  if (status === 'active') {
    return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
  }
  if (status === 'exhausted') {
    return 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
  }
  return 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-400'
}

const headerConfig = computed(() => ({
  subtitle: t('admin.uploadGrants.subtitle'),
  actions: [
    {
      key: 'refresh',
      label: t('admin.uploadGrants.refresh'),
      icon: RefreshCwIcon,
      loading: isLoading.value,
      onClick: () => void loadGrants()
    }
  ]
}))
useAdminHeaderActions(headerConfig)

onMounted(() => {
  void loadGrants()
})
</script>
