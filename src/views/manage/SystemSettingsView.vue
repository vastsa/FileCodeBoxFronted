<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { RefreshCwIcon, SaveIcon } from 'lucide-vue-next'
import SettingNumberInput from '@/components/common/SettingNumberInput.vue'
import SettingSwitch from '@/components/common/SettingSwitch.vue'
import { useAdminHeaderActions, useInjectedDarkMode, useSystemConfig } from '@/composables'

const isDarkMode = useInjectedDarkMode()
const { t } = useI18n()
const {
  config,
  isRefreshing,
  isSaving,
  isDirty,
  isConfigLoaded,
  loadFailed,
  canSave,
  errors,
  fileSize,
  sizeUnit,
  storage_limit,
  storageLimitUnit,
  saveTime,
  saveTimeUnit,
  adminSessionDays,
  refreshConfig,
  submitConfig,
  toggleConfigFlag
} = useSystemConfig()

const updateAllowedFileTypes = (event: Event) => {
  const target = event.target as HTMLInputElement
  config.value.allowed_file_types = target.value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

const errorClass = computed(() => (isDarkMode.value ? 'text-red-300' : 'text-red-700'))
const status = computed(() => {
  if (loadFailed.value) return t('manage.settings.loadFailed')
  if (!isConfigLoaded.value) return t('common.loading')
  return isDirty.value ? t('manage.settings.unsavedChanges') : t('manage.settings.allChangesSaved')
})

const headerConfig = computed(() => ({
  status: status.value,
  statusTone: isDirty.value || loadFailed.value ? ('warning' as const) : ('muted' as const),
  actions: [
    {
      key: 'refresh',
      label: isRefreshing.value
        ? t('manage.settings.refreshing')
        : t('manage.settings.refreshConfig'),
      icon: RefreshCwIcon,
      loading: isRefreshing.value,
      disabled: isRefreshing.value || isSaving.value || isDirty.value,
      onClick: (): void => {
        void refreshConfig()
      }
    },
    {
      key: 'save',
      label: isSaving.value ? t('manage.settings.saving') : t('manage.settings.saveChanges'),
      icon: SaveIcon,
      variant: 'primary' as const,
      loading: isSaving.value,
      disabled: !canSave.value,
      onClick: (): void => {
        void submitConfig()
      }
    }
  ]
}))
useAdminHeaderActions(headerConfig)

onMounted(() => {
  void refreshConfig()
})
</script>

<template>
  <div class="settings-page p-6">
    <div v-if="!isConfigLoaded" class="theme-panel theme-text space-y-3 rounded-2xl border p-6">
      <p :role="loadFailed ? 'alert' : 'status'">{{ status }}</p>
      <button
        v-if="loadFailed"
        type="button"
        class="theme-control min-h-11 rounded-xl border px-4 text-sm font-medium focus-visible:outline"
        @click="refreshConfig"
      >
        {{ t('manage.settings.retry') }}
      </button>
    </div>
    <fieldset
      v-else
      :disabled="isSaving"
      class="theme-panel min-w-0 space-y-6 rounded-2xl border p-6 backdrop-blur-xl"
    >
      <!-- 基本设置 -->
      <section class="space-y-4">
        <h3 class="text-lg font-medium mb-4" :class="[isDarkMode ? 'text-white' : 'text-zinc-800']">
          {{ t('admin.settings.basicSettings') }}
        </h3>

        <!-- 网基本信息 -->
        <div class="grid grid-cols-1 gap-6">
          <div class="space-y-2">
            <label
              class="block text-sm font-medium"
              :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
            >
              {{ t('admin.settings.siteName') }}
            </label>
            <input
              type="text"
              v-model="config.name"
              class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
              :class="[
                isDarkMode
                  ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                  : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
              ]"
            />
          </div>

          <div class="space-y-2">
            <label
              class="block text-sm font-medium"
              :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
            >
              {{ t('admin.settings.websiteDescription') }}
            </label>
            <input
              type="text"
              v-model="config.description"
              class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
              :class="[
                isDarkMode
                  ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                  : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
              ]"
            />
          </div>

          <div class="space-y-2">
            <label
              for="admin-password"
              class="block text-sm font-medium"
              :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
            >
              {{ t('admin.settings.adminPassword') }}
            </label>
            <div class="relative">
              <input
                type="password"
                id="admin-password"
                minlength="8"
                autocomplete="new-password"
                :aria-invalid="!!errors.admin_token"
                aria-describedby="password-hint"
                v-model="config.admin_token"
                :placeholder="t('admin.settings.passwordPlaceholder')"
                class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                :class="[
                  isDarkMode
                    ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                    : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
                ]"
              />
              <p
                id="password-hint"
                class="mt-2 text-sm"
                aria-live="polite"
                :class="errors.admin_token ? errorClass : 'theme-text-muted'"
              >
                {{ errors.admin_token || t('admin.settings.passwordNote') }}
              </p>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div>
              <SettingNumberInput
                v-model="adminSessionDays"
                :error="errors.admin_session_expire"
                :label="t('admin.settings.sessionDuration')"
                :suffix="t('common.day')"
                :min="1"
                :max="365"
              />
              <p
                v-if="!errors.admin_session_expire"
                class="mt-2 text-xs"
                :class="[isDarkMode ? 'text-zinc-400' : 'text-zinc-500']"
              >
                {{ t('admin.settings.sessionDurationHelp') }}
              </p>
            </div>

            <SettingSwitch
              :label="t('admin.settings.showAdminAddress')"
              :model-value="config.show_admin_addr"
              :enabled-text="t('common.enabled')"
              :disabled-text="t('common.disabled')"
              @toggle="toggleConfigFlag('show_admin_addr')"
            />
          </div>

          <div class="space-y-2">
            <label
              class="block text-sm font-medium"
              :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
            >
              {{ t('admin.settings.keywords') }}
            </label>
            <input
              type="text"
              v-model="config.keywords"
              class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
              :class="[
                isDarkMode
                  ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                  : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
              ]"
            />
          </div>

          <!-- 主题选择 -->
          <div class="space-y-2">
            <label
              class="block text-sm font-medium"
              :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
            >
              {{ t('manage.settings.themeSelection') }}
            </label>
            <select
              v-model="config.themes_select"
              class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border appearance-none bg-no-repeat bg-right focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none cursor-pointer"
              :class="[
                isDarkMode
                  ? 'border-white/10 bg-zinc-950/45 text-white hover:border-white/20'
                  : 'border-zinc-200/80 bg-white/80 text-zinc-950 hover:border-zinc-300'
              ]"
              style="
                background-image: url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2220%22%20height%3D%2220%22%20viewBox%3D%220%200%2020%2020%22%20fill%3D%22none%22%3E%3Cpath%20d%3D%22M7%208l3%203%203-3%22%20stroke%3D%22%236B7280%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E');
              "
            >
              <option v-for="item in config.themes_choices" :value="item.key" :key="item.key">
                {{ item.name }} (by {{ item.author }} V{{ item.version }})
              </option>
            </select>
          </div>
          <div class="space-y-2">
            <label
              for="site-background"
              class="block text-sm font-medium"
              :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
            >
              {{ t('manage.settings.backgroundImage') }}
            </label>
            <input
              id="site-background"
              type="url"
              v-model.trim="config.background"
              :placeholder="t('manage.settings.backgroundImagePlaceholder')"
              class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
              :class="[
                isDarkMode
                  ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                  : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
              ]"
            />
            <p class="mt-2 text-xs" :class="[isDarkMode ? 'text-zinc-400' : 'text-zinc-500']">
              {{ t('manage.settings.backgroundImageHelp') }}
            </p>
          </div>
          <div class="space-y-2">
            <label
              class="block text-sm font-medium"
              :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
            >
              {{ t('manage.settings.robotsFile') }}
            </label>
            <textarea
              v-model="config.robots_text"
              rows="3"
              class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border resize-none focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
              :class="[
                isDarkMode
                  ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                  : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
              ]"
            ></textarea>
          </div>
        </div>

        <!-- 通知设置 -->
        <div class="grid grid-cols-1 gap-6 mt-8">
          <div class="space-y-2">
            <label
              class="block text-sm font-medium"
              :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
            >
              {{ t('manage.settings.notificationTitle') }}
            </label>
            <input
              type="text"
              v-model="config.notify_title"
              class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
              :class="[
                isDarkMode
                  ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                  : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
              ]"
            />
          </div>

          <div class="space-y-2">
            <label
              class="block text-sm font-medium"
              :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
            >
              {{ t('manage.settings.notificationContent') }}
            </label>
            <textarea
              v-model="config.notify_content"
              rows="3"
              class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border resize-none focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
              :class="[
                isDarkMode
                  ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                  : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
              ]"
            ></textarea>
          </div>
        </div>

        <!-- 存储设置 -->
        <div class="space-y-4">
          <h3
            class="text-lg font-medium mb-4"
            :class="[isDarkMode ? 'text-white' : 'text-zinc-800']"
          >
            {{ t('manage.settings.storageSettings') }}
          </h3>
          <!-- 通知设置 -->
          <div class="space-y-2">
            <label
              class="block text-sm font-medium"
              :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
            >
              {{ t('manage.settings.storagePath') }}
            </label>
            <input
              type="text"
              :placeholder="t('manage.settings.storagePathPlaceholder')"
              v-model="config.storage_path"
              class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
              :class="[
                isDarkMode
                  ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                  : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
              ]"
            />
          </div>

          <div class="space-y-4">
            <div class="space-y-2">
              <label
                class="block text-sm font-medium"
                :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
              >
                {{ t('manage.settings.storageMethod') }}
              </label>
              <select
                v-model="config.file_storage"
                class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border appearance-none bg-no-repeat bg-right focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none cursor-pointer"
                :class="[
                  isDarkMode
                    ? 'border-white/10 bg-zinc-950/45 text-white hover:border-white/20'
                    : 'border-zinc-200/80 bg-white/80 text-zinc-950 hover:border-zinc-300'
                ]"
                style="
                  background-image: url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2220%22%20height%3D%2220%22%20viewBox%3D%220%200%2020%2020%22%20fill%3D%22none%22%3E%3Cpath%20d%3D%22M7%208l3%203%203-3%22%20stroke%3D%22%236B7280%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E');
                "
              >
                <option value="local">{{ t('manage.settings.localStorage') }}</option>
                <option value="s3">{{ t('manage.settings.s3Storage') }}</option>
                <option value="webdav">{{ t('manage.settings.webdavStorage') }}</option>
              </select>
            </div>
            <SettingSwitch
              v-if="config.file_storage === 'local'"
              :label="t('manage.settings.chunkUploadNote')"
              :model-value="config.enable_chunk"
              :enabled-text="t('common.enabled')"
              :disabled-text="t('common.disabled')"
              @toggle="toggleConfigFlag('enable_chunk')"
            />
            <div v-if="config.file_storage === 'webdav'" class="space-y-4">
              <!-- 通知设置 -->
              <div class="space-y-2">
                <label
                  class="block text-sm font-medium"
                  :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
                >
                  Webdav URL
                </label>
                <input
                  type="text"
                  :placeholder="t('manage.settings.webdavUrlPlaceholder')"
                  v-model="config.webdav_url"
                  class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                  :class="[
                    isDarkMode
                      ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                      : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
                  ]"
                />
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div class="space-y-2">
                  <label
                    class="block text-sm font-medium"
                    :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
                  >
                    Webdav Username
                  </label>
                  <input
                    type="text"
                    :placeholder="t('manage.settings.webdavUsernamePlaceholder')"
                    v-model="config.webdav_username"
                    class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                    :class="[
                      isDarkMode
                        ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                        : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
                    ]"
                  />
                </div>

                <div class="space-y-2">
                  <label
                    class="block text-sm font-medium"
                    :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
                  >
                    Webdav Password
                  </label>
                  <input
                    type="password"
                    :placeholder="t('manage.settings.webdavPasswordPlaceholder')"
                    v-model="config.webdav_password"
                    class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                    :class="[
                      isDarkMode
                        ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                        : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
                    ]"
                  />
                </div>
              </div>
            </div>
            <!-- S3 配置 -->
            <div v-if="config.file_storage === 's3'" class="space-y-4">
              <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div class="space-y-2">
                  <label
                    class="block text-sm font-medium"
                    :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
                  >
                    {{ t('manage.settings.s3AccessKeyId') }}
                  </label>
                  <input
                    type="text"
                    v-model="config.s3_access_key_id"
                    class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                    :class="[
                      isDarkMode
                        ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                        : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
                    ]"
                  />
                </div>

                <div class="space-y-2">
                  <label
                    class="block text-sm font-medium"
                    :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
                  >
                    {{ t('manage.settings.s3SecretAccessKey') }}
                  </label>
                  <input
                    type="password"
                    v-model="config.s3_secret_access_key"
                    class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                    :class="[
                      isDarkMode
                        ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                        : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
                    ]"
                  />
                </div>

                <div class="space-y-2">
                  <label
                    class="block text-sm font-medium"
                    :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
                  >
                    {{ t('manage.settings.s3BucketName') }}
                  </label>
                  <input
                    type="text"
                    v-model="config.s3_bucket_name"
                    class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                    :class="[
                      isDarkMode
                        ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                        : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
                    ]"
                  />
                </div>

                <div class="space-y-2">
                  <label
                    class="block text-sm font-medium"
                    :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
                  >
                    {{ t('manage.settings.s3EndpointUrl') }}
                  </label>
                  <input
                    type="text"
                    v-model="config.s3_endpoint_url"
                    class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                    :class="[
                      isDarkMode
                        ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                        : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
                    ]"
                  />
                </div>

                <div class="space-y-2">
                  <label
                    class="block text-sm font-medium"
                    :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
                  >
                    {{ t('manage.settings.s3RegionName') }}
                  </label>
                  <input
                    type="text"
                    v-model="config.s3_region_name"
                    :placeholder="t('manage.settings.autoPlaceholder')"
                    class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                    :class="[
                      isDarkMode
                        ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                        : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
                    ]"
                  />
                </div>

                <div class="space-y-2">
                  <label
                    class="block text-sm font-medium"
                    :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
                  >
                    {{ t('manage.settings.s3SignatureVersion') }}
                  </label>
                  <select
                    v-model="config.s3_signature_version"
                    class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                    :class="[
                      isDarkMode
                        ? 'border-white/10 bg-zinc-950/45 text-white hover:border-white/20'
                        : 'border-zinc-200/80 bg-white/80 text-zinc-950 hover:border-zinc-300'
                    ]"
                  >
                    <option value="s3v2">{{ t('manage.settings.s3v2') }}</option>
                    <option value="s3v4">{{ t('manage.settings.s3v4') }}</option>
                  </select>
                </div>

                <div class="space-y-2">
                  <label
                    class="block text-sm font-medium"
                    :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
                  >
                    {{ t('manage.settings.s3AddressingStyle') }}
                  </label>
                  <select
                    v-model="config.s3_addressing_style"
                    class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                    :class="[
                      isDarkMode
                        ? 'border-white/10 bg-zinc-950/45 text-white hover:border-white/20'
                        : 'border-zinc-200/80 bg-white/80 text-zinc-950 hover:border-zinc-300'
                    ]"
                  >
                    <option value="auto">{{ t('manage.settings.s3AddressingAuto') }}</option>
                    <option value="path">{{ t('manage.settings.s3AddressingPath') }}</option>
                    <option value="virtual">{{ t('manage.settings.s3AddressingVirtual') }}</option>
                  </select>
                </div>

                <div class="space-y-2">
                  <label
                    class="block text-sm font-medium"
                    :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
                  >
                    {{ t('manage.settings.s3Hostname') }}
                  </label>
                  <input
                    type="text"
                    v-model="config.s3_hostname"
                    class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                    :class="[
                      isDarkMode
                        ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                        : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
                    ]"
                  />
                </div>

                <SettingSwitch
                  :label="t('manage.settings.enableProxy')"
                  :model-value="config.s3_proxy"
                  :enabled-text="t('common.enabled')"
                  :disabled-text="t('common.disabled')"
                  @toggle="toggleConfigFlag('s3_proxy')"
                />

                <SettingSwitch
                  :label="t('manage.settings.chunkUploadNote')"
                  :model-value="config.enable_chunk"
                  :enabled-text="t('common.enabled')"
                  :disabled-text="t('common.disabled')"
                  @toggle="toggleConfigFlag('enable_chunk')"
                />
              </div>
            </div>
          </div>
        </div>

        <!-- 上传限制 -->
        <div class="mt-8">
          <h3
            class="text-lg font-medium mb-4"
            :class="[isDarkMode ? 'text-white' : 'text-zinc-800']"
          >
            {{ t('manage.settings.uploadLimits') }}
          </h3>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
            <SettingNumberInput
              v-model="config.upload_minute"
              :min="1"
              :error="errors.upload_minute"
              :label="t('manage.settings.uploadPerMinute')"
              :suffix="t('common.minute')"
            />

            <SettingNumberInput
              v-model="config.upload_count"
              :min="1"
              :error="errors.upload_count"
              :label="t('manage.settings.uploadCountLimit')"
              :suffix="t('common.files')"
            />

            <div class="space-y-2">
              <label
                for="upload-size"
                class="block text-sm font-medium"
                :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
              >
                {{ t('manage.settings.fileSizeLimit') }}
              </label>
              <div class="flex items-center space-x-2">
                <input
                  type="number"
                  id="upload-size"
                  v-model.number="fileSize"
                  min="0"
                  step="any"
                  :aria-invalid="!!errors.upload_size"
                  :aria-describedby="errors.upload_size ? 'upload-size-error' : undefined"
                  class="min-w-0 w-48 rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                  :class="[
                    isDarkMode
                      ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                      : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
                  ]"
                />
                <select
                  v-model="sizeUnit"
                  :aria-label="t('manage.settings.sizeUnit')"
                  class="rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                  :class="[
                    isDarkMode
                      ? 'border-white/10 bg-zinc-950/45 text-white hover:border-white/20'
                      : 'border-zinc-200/80 bg-white/80 text-zinc-950 hover:border-zinc-300'
                  ]"
                >
                  <option value="B">B</option>
                  <option value="KB">{{ t('manage.settings.fileSizeUnits.kb') }}</option>
                  <option value="MB">{{ t('manage.settings.fileSizeUnits.mb') }}</option>
                  <option value="GB">{{ t('manage.settings.fileSizeUnits.gb') }}</option>
                </select>
              </div>
              <p
                v-if="errors.upload_size"
                id="upload-size-error"
                role="alert"
                class="text-sm"
                :class="errorClass"
              >
                {{ errors.upload_size }}
              </p>
            </div>

            <div class="space-y-2 md:col-span-2">
              <label
                class="block text-sm font-medium"
                :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
              >
                {{ t('manage.settings.allowedFileTypes') }}
              </label>
              <input
                type="text"
                :value="config.allowed_file_types.join(', ')"
                @input="updateAllowedFileTypes"
                class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                :class="[
                  isDarkMode
                    ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                    : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
                ]"
                :placeholder="t('manage.settings.allowedFileTypesPlaceholder')"
              />
              <p class="text-xs" :class="[isDarkMode ? 'text-zinc-400' : 'text-zinc-500']">
                {{ t('manage.settings.allowedFileTypesHelp') }}
              </p>
            </div>

            <div class="space-y-2">
              <label
                class="block text-sm font-medium mb-2"
                :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
              >
                {{ t('manage.settings.expirationType') }}
              </label>
              <div class="flex flex-wrap gap-3">
                <label
                  v-for="style in ['day', 'hour', 'minute', 'forever', 'count']"
                  :key="style"
                  class="relative inline-flex items-center group cursor-pointer"
                >
                  <input
                    type="checkbox"
                    :value="style"
                    v-model="config.expire_style"
                    class="peer sr-only"
                  />
                  <div
                    class="px-4 py-2 rounded-full border-2 transition-all duration-200 select-none"
                    :class="[
                      config.expire_style.includes(style)
                        ? isDarkMode
                          ? 'bg-zinc-600 border-zinc-600 text-white'
                          : 'bg-zinc-600 border-zinc-600 text-white'
                        : isDarkMode
                          ? 'bg-white/[0.06] border-white/10 text-zinc-300 hover:border-white/20 hover:bg-white/10'
                          : 'bg-white/70 border-zinc-200/80 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50'
                    ]"
                  >
                    {{ t(`manage.settings.expiration.${style}`) }}
                  </div>
                </label>
              </div>
            </div>

            <div class="space-y-2">
              <label
                class="block text-sm font-medium"
                :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
              >
                {{ t('manage.settings.codeGenerateType') }}
              </label>
              <select
                v-model="config.code_generate_type"
                class="w-full rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                :class="[
                  isDarkMode
                    ? 'border-white/10 bg-zinc-950/45 text-white hover:border-white/20'
                    : 'border-zinc-200/80 bg-white/80 text-zinc-950 hover:border-zinc-300'
                ]"
              >
                <option value="number">{{ t('manage.settings.codeGenerateNumber') }}</option>
                <option value="secret">{{ t('manage.settings.codeGenerateSecret') }}</option>
              </select>
              <p class="text-xs" :class="[isDarkMode ? 'text-zinc-400' : 'text-zinc-500']">
                {{ t('manage.settings.codeGenerateTypeHelp') }}
              </p>
            </div>

            <div class="space-y-2">
              <label
                for="save-time"
                class="block text-sm font-medium"
                :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
              >
                {{ t('manage.settings.maxSaveTime') }}
              </label>
              <div class="flex items-center space-x-2">
                <input
                  type="number"
                  id="save-time"
                  v-model.number="saveTime"
                  min="0"
                  step="1"
                  :aria-invalid="!!errors.max_save_seconds"
                  aria-describedby="save-time-hint"
                  class="w-24 rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                  :class="[
                    isDarkMode
                      ? 'border-white/10 bg-zinc-950/45 text-white placeholder-zinc-500 hover:border-white/20'
                      : 'border-zinc-200/80 bg-white/80 text-zinc-950 placeholder-zinc-400 hover:border-zinc-300'
                  ]"
                />
                <select
                  v-model="saveTimeUnit"
                  :aria-label="t('manage.settings.timeUnit')"
                  class="rounded-md shadow-sm px-4 py-2.5 transition-all duration-200 ease-in-out border focus:ring-2 focus:ring-zinc-500 focus:border-zinc-500 outline-none"
                  :class="[
                    isDarkMode
                      ? 'border-white/10 bg-zinc-950/45 text-white hover:border-white/20'
                      : 'border-zinc-200/80 bg-white/80 text-zinc-950 hover:border-zinc-300'
                  ]"
                >
                  <option value="秒">{{ t('common.second') }}</option>
                  <option value="分">{{ t('common.minute') }}</option>
                  <option value="时">{{ t('common.hour') }}</option>
                  <option value="天">{{ t('common.day') }}</option>
                </select>
              </div>
              <p
                id="save-time-hint"
                aria-live="polite"
                class="text-sm"
                :class="errors.max_save_seconds ? errorClass : 'theme-text-muted'"
              >
                {{ errors.max_save_seconds || t('manage.settings.saveTimeHelp') }}
              </p>
            </div>

            <div class="space-y-2">
              <label
                for="storage-limit"
                class="block text-sm font-medium"
                :class="[isDarkMode ? 'text-zinc-300' : 'text-zinc-700']"
              >
                {{ t('admin.settings.storage_limit') }}
              </label>
              <div class="flex items-center space-x-2">
                <input
                  v-model.number="storage_limit"
                  id="storage-limit"
                  :aria-invalid="!!errors.storage_limit"
                  aria-describedby="storage-limit-hint"
                  type="number"
                  min="0"
                  step="any"
                  class="min-w-0 w-48 rounded-md border px-4 py-2.5 shadow-sm outline-none transition-all duration-200 focus:border-zinc-500 focus:ring-2 focus:ring-zinc-500"
                  :class="[
                    isDarkMode
                      ? 'border-white/10 bg-zinc-950/45 text-white hover:border-white/20'
                      : 'border-zinc-200/80 bg-white/80 text-zinc-950 hover:border-zinc-300'
                  ]"
                />
                <select
                  v-model="storageLimitUnit"
                  :aria-label="t('manage.settings.sizeUnit')"
                  class="rounded-md border px-4 py-2.5 shadow-sm outline-none transition-all duration-200 focus:border-zinc-500 focus:ring-2 focus:ring-zinc-500"
                  :class="[
                    isDarkMode
                      ? 'border-white/10 bg-zinc-950/45 text-white hover:border-white/20'
                      : 'border-zinc-200/80 bg-white/80 text-zinc-950 hover:border-zinc-300'
                  ]"
                >
                  <option value="B">B</option>
                  <option value="KB">KB</option>
                  <option value="MB">MB</option>
                  <option value="GB">GB</option>
                </select>
              </div>
              <p
                id="storage-limit-hint"
                aria-live="polite"
                class="text-sm"
                :class="errors.storage_limit ? errorClass : 'theme-text-muted'"
              >
                {{ errors.storage_limit || t('admin.settings.storageLimitHelp') }}
              </p>
            </div>

            <SettingSwitch
              :label="t('manage.settings.guestUpload')"
              :model-value="config.open_upload"
              :enabled-text="t('common.enabled')"
              :disabled-text="t('common.disabled')"
              @toggle="toggleConfigFlag('open_upload')"
            />
          </div>
        </div>

        <!-- 错误限制 -->
        <div class="mt-8">
          <h3
            class="text-lg font-medium mb-4"
            :class="[isDarkMode ? 'text-white' : 'text-zinc-800']"
          >
            {{ t('manage.settings.errorLimits') }}
          </h3>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
            <SettingNumberInput
              v-model="config.error_minute"
              :min="1"
              :error="errors.error_minute"
              :label="t('manage.settings.errorPerMinute')"
              :suffix="t('common.minute')"
            />

            <SettingNumberInput
              v-model="config.error_count"
              :min="1"
              :error="errors.error_count"
              :label="t('manage.settings.errorCountLimit')"
              :suffix="t('common.times')"
            />
          </div>
        </div>
      </section>
    </fieldset>
  </div>
</template>
<style scoped>
.settings-page :deep(input:not([type='checkbox'])),
.settings-page :deep(select),
.settings-page :deep(textarea) {
  background-color: rgb(var(--color-surface-input) / 0.8) !important;
  border-color: rgb(var(--color-border)) !important;
  color: rgb(var(--color-text-strong)) !important;
}

.settings-page :deep(input::placeholder),
.settings-page :deep(textarea::placeholder) {
  color: rgb(var(--color-text-subtle)) !important;
}

.settings-page :deep(input:hover),
.settings-page :deep(select:hover),
.settings-page :deep(textarea:hover) {
  border-color: rgb(var(--color-border-strong)) !important;
}

.settings-page :deep(label),
.settings-page :deep(h3) {
  color: rgb(var(--color-text)) !important;
}
</style>
