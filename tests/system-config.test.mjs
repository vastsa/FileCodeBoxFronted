import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import * as vue from 'vue'
import { loadUiModule, readSource } from './load-ui-module.mjs'

const constants = loadUiModule('constants/index.ts')
const storage = loadUiModule('utils/config-storage.ts', { '@/constants': constants })
const units = loadUiModule('utils/config-form.ts')
const day = 86400
const MB = 1024 ** 2

function editor() {
  const remote = {
    ...storage.DEFAULT_CONFIG_STATE,
    name: 'Remote', file_storage: 's3', s3_secret_access_key: 'unchanged', webdav_password: 'hidden',
    upload_size: 1536 * MB, storage_limit: 1536 * MB + 1, max_save_seconds: 0
  }
  const getConfig = mock.fn(async () => ({ code: 200, detail: remote }))
  const updateConfig = mock.fn(async () => ({ code: 200 }))
  const cache = mock.fn()
  const showAlert = mock.fn()
  const readStoredConfig = mock.fn(() => storage.DEFAULT_PUBLIC_CONFIG)
  const { useSystemConfig } = loadUiModule('composables/useSystemConfig.ts', {
    '@/services': { ConfigService: { getConfig, updateConfig } },
    '@/stores/alertStore': { useAlertStore: () => ({ showAlert }) },
    '@/stores/configStore': { useConfigStore: () => ({ applyRemoteConfig: cache, updateConfig: cache }) },
    '@/utils/common': loadUiModule('utils/common.ts'),
    '@/utils/config-storage': { ...storage, readStoredConfig },
    '@/utils/config-form': units
  })
  return { ...useSystemConfig(), getConfig, updateConfig, cache, showAlert, readStoredConfig }
}

test('remote failure blocks edits even after a successful load; retry never uses public cache', async () => {
  const e = editor()
  e.getConfig.mock.mockImplementationOnce(async () => { throw new Error('offline') })
  await e.refreshConfig()
  assert.equal(e.loadFailed.value, true)
  assert.equal(e.isConfigLoaded.value, false)
  assert.equal(e.showAlert.mock.calls[0].arguments[1], 'error')
  e.config.value.name = 'Unsafe'
  assert.equal(await e.submitConfig(), false)
  await e.refreshConfig()
  assert.equal(e.loadFailed.value, false)
  assert.equal(e.config.value.name, 'Remote')
  e.getConfig.mock.mockImplementationOnce(async () => ({ code: 200, detail: storage.DEFAULT_PUBLIC_CONFIG }))
  await e.refreshConfig()
  e.config.value.name = 'Still unsafe'
  assert.equal(e.isConfigLoaded.value, false)
  assert.equal(await e.submitConfig(), false)
  assert.equal(e.updateConfig.mock.callCount(), 0)
  assert.equal(e.readStoredConfig.mock.callCount(), 0)
})

test('exact units, normalized defaults and array edits only patch changed fields', async () => {
  for (const bytes of [0, 1, 1023, 1024, 1536 * MB, 1536 * MB + 1, Number.MAX_SAFE_INTEGER]) {
    const { value, unit } = units.bytesToFileSizeForm(bytes)
    assert.equal(units.fileSizeFormToBytes(value, unit), bytes)
  }
  const e = editor()
  await e.refreshConfig()
  assert.deepEqual([e.fileSize.value, e.sizeUnit.value], [1536, 'MB'])
  assert.deepEqual([e.storage_limit.value, e.storageLimitUnit.value], [1536 * MB + 1, 'B'])
  assert.deepEqual([e.saveTime.value, e.saveTimeUnit.value], [7, '天'])
  e.fileSize.value = 1.5
  e.sizeUnit.value = 'GB'
  assert.equal(e.isDirty.value, false)
  e.config.value.name = 'Updated'
  assert.equal(await e.submitConfig(), true)
  assert.deepEqual(e.updateConfig.mock.calls[0].arguments[0], { name: 'Updated' })
  e.config.value.allowed_file_types.push('.jpg')
  assert.equal(await e.submitConfig(), true)
  assert.deepEqual(e.updateConfig.mock.calls[1].arguments[0], { allowed_file_types: ['*', '.jpg'] })
  assert.equal(e.isDirty.value, false)
  for (const call of e.cache.mock.calls) {
    for (const key of ['s3_secret_access_key', 'webdav_password', 'admin_token']) {
      assert.equal(key in call.arguments[0], false)
    }
  }
})

test('storage secrets are write-only and a successful save uses the server snapshot', async () => {
  const e = editor()
  await e.refreshConfig()
  assert.equal(e.config.value.s3_secret_access_key, '')
  assert.equal(e.config.value.has_s3_secret_access_key, true)
  e.config.value.clear_s3_secret_access_key = true
  e.config.value.webdav_password = 'new-password'
  e.updateConfig.mock.mockImplementationOnce(async () => ({
    code: 200, detail: { ...storage.DEFAULT_CONFIG_STATE, file_storage: 's3', name: 'Canonical', has_webdav_password: true }
  }))
  assert.equal(await e.submitConfig(), true)
  assert.deepEqual(e.updateConfig.mock.calls[0].arguments[0], {
    clear_s3_secret_access_key: true, webdav_password: 'new-password'
  })
  assert.equal(e.config.value.webdav_password, '')
  assert.equal(e.config.value.name, 'Canonical')
  assert.equal(e.config.value.has_s3_secret_access_key, false)
  assert.equal(e.config.value.clear_s3_secret_access_key, false)
  assert.equal(e.isDirty.value, false)
})

test('invalid limits cannot be saved; zero means 7 days or unlimited storage, not an empty field', async () => {
  const e = editor()
  await e.refreshConfig()
  e.config.value.name = 'Valid change'
  for (const [ref, values] of [
    [e.fileSize, ['', 0, -1, NaN, Infinity, 0.1, Number.MAX_SAFE_INTEGER]],
    [e.storage_limit, ['', -1, NaN, Infinity, 1.5]],
    [e.saveTime, ['', -1, NaN, 0.5, Number.MAX_SAFE_INTEGER]],
    [e.adminSessionDays, [NaN, 0, 1.5, 366]]
  ]) {
    const initial = ref.value
    for (const value of values) {
      ref.value = value
      assert.equal(await e.submitConfig(), false, `unexpectedly accepted ${value}`)
    }
    ref.value = initial
  }
  for (const field of ['error_count', 'error_minute', 'upload_count', 'upload_minute']) {
    for (const value of [0, NaN, -1, 1.5]) {
      e.config.value[field] = value
      assert.equal(await e.submitConfig(), false)
    }
    e.config.value[field] = 1
  }
  assert.equal(e.updateConfig.mock.callCount(), 0)
  e.config.value.name = 'Remote'
  e.saveTime.value = 1
  await e.submitConfig()
  e.saveTime.value = 0
  e.storage_limit.value = 0
  assert.equal(await e.submitConfig(), true)
  assert.deepEqual(e.updateConfig.mock.calls[1].arguments[0], { max_save_seconds: 7 * day, storage_limit: 0 })
})

test('password is optional, rejects short/default values, and clears only after a successful patch', async () => {
  const e = editor()
  await e.refreshConfig()
  for (const password of ['', '1234567', '        ', 'FileCodeBox' + '2023']) {
    e.config.value.admin_token = password
    assert.equal(await e.submitConfig(), false)
  }
  assert.equal(e.updateConfig.mock.callCount(), 0)
  e.config.value.admin_token = 'test-123'
  e.updateConfig.mock.mockImplementationOnce(async () => ({ code: 400 }))
  assert.equal(await e.submitConfig(), false)
  assert.equal(e.isDirty.value, true)
  assert.equal(await e.submitConfig(), true)
  assert.deepEqual(e.updateConfig.mock.calls[1].arguments[0], { admin_token: 'test-123' })
  assert.equal(e.config.value.admin_token, '')
  assert.equal(e.isDirty.value, false)
})

test('settings and time labels exist at their actual paths in both languages', () => {
  const source = readSource('views/manage/SystemSettingsView.vue') + readSource('composables/useSystemConfig.ts')
  for (const locale of ['en-US', 'zh-CN']) {
    const messages = loadUiModule(`i18n/locales/${locale}.ts`).default
    for (const [, key] of source.matchAll(/\bt\('([^']+)'\)/g)) {
      assert.ok(key.split('.').reduce((obj, name) => obj?.[name], messages), `${locale}: ${key}`)
    }
    for (const name of ['forever', 'day', 'hour', 'minute', 'second']) assert.ok(messages.utils.time[name])
  }
})

test('failed remote logout clears local state and the actual layout navigates to login', async () => {
  const actions = []
  const session = loadUiModule('composables/useAdminSession.ts', {
    '@/services': { AuthService: { logout: async () => { throw new Error('offline') } } },
    '@/stores/adminStore': { useAdminStore: () => ({ logout: () => actions.push('clear') }) }
  })
  const layout = loadUiModule('layout/AdminLayout/AdminLayout.vue', {
    vue: { ...vue, onMounted() {}, onUnmounted() {} },
    'vue-router': { useRoute: () => ({}), useRouter: () => ({ push: (url) => actions.push(url) }) },
    '@/constants': constants,
    '@/composables': session,
    '@/components/common/BaseButton.vue': {},
    '@/composables/useAdminHeaderActions': { provideAdminHeaderActions: () => vue.ref(null) }
  }).default
  const { handleLogout } = layout.setup({}, { expose() {} })
  await handleLogout()
  assert.deepEqual(actions, ['clear', constants.ROUTES.LOGIN])
})
