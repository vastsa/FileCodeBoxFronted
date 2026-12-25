import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import * as pinia from 'pinia'
import * as vue from 'vue'
import { renderToString } from 'vue/server-renderer'
import { loadUiModule } from './load-ui-module.mjs'

const preview = loadUiModule('utils/content-preview.ts')
const { useFileDataStore } = loadUiModule('stores/fileData.ts', { pinia })
const useInjectedDarkMode = () => vue.ref(false)
const file = {
  code: 'aBc42', type: 'file', name: 'image.JPG', text: '/share/download', size: 100,
  expired_count: -1, remaining_downloads: null
}

function retrieve(detail = file) {
  const store = useFileDataStore(pinia.createPinia())
  const selectFile = mock.fn(async () => ({ code: 200, detail }))
  const { useRetrieveFlow } = loadUiModule('composables/useRetrieveFlow.ts', {
    pinia,
    '@/services': { FileService: { selectFile } },
    '@/stores/alertStore': { useAlertStore: () => ({ showAlert() {} }) },
    '@/stores/fileData': { useFileDataStore: () => store },
    '@/utils/clipboard': {},
    '@/utils/common': loadUiModule('utils/common.ts'),
    '@/utils/content-preview': { ...preview, renderMarkdownPreview: async (text) => text },
    '@/utils/download-action': {}
  })
  return { ...useRetrieveFlow(), selectFile }
}

const icon = () => null
const modalImports = {
  '@/composables': { useInjectedDarkMode },
  '@/utils/content-preview': preview,
  '@/utils/share-url': { buildDownloadUrl: (url) => url, buildReceivedRecordQrValue: () => '' },
  'qrcode.vue': { default: icon },
  'lucide-vue-next': { FileIcon: icon, CalendarIcon: icon, HardDriveIcon: icon, DownloadIcon: icon, XIcon: icon }
}
const detailModal = loadUiModule('components/common/FileDetailModal.vue', modalImports, true).default
const mediaModal = loadUiModule('components/common/MediaPreviewModal.vue', modalImports, true).default
const render = (modal, record) => renderToString(
  vue.createSSRApp(modal, { visible: true, record }).provide('isDarkMode', false)
)

test('limited and unknown quotas, including old history, and PDF attachments are download-only', async () => {
  for (const detail of [
    { ...file, expired_count: 1, remaining_downloads: 1 },
    { ...file, expired_count: 2 },
    { ...file, remaining_downloads: 1 },
    { ...file, expired_count: 0 },
    { ...file, expired_count: undefined, remaining_downloads: undefined },
    { ...file, name: 'manual.PDF' }
  ]) {
    const flow = retrieve(detail)
    flow.code.value = file.code
    await flow.handleSubmit()
    const record = JSON.parse(JSON.stringify(flow.records.value[0]))
    flow.viewDetails(record)
    flow.showFilePreview()
    assert.equal(flow.showMediaPreview.value, false)
    const html = await render(detailModal, record)
    assert.match(html, /fileDetail.download/)
    assert.doesNotMatch(html, /fileRecord.preview/)
    assert.doesNotMatch(await render(mediaModal, record), /<(?:img|video|audio|iframe)\b/)
  }
})

test('unlimited media preview remains available after restoring a record', async () => {
  for (const [name, element] of [['pic.JPG', 'img'], ['clip.mp4', 'video'], ['song.mp3', 'audio']]) {
    const flow = retrieve({ ...file, name })
    flow.code.value = file.code
    await flow.handleSubmit()
    flow.viewDetails(JSON.parse(JSON.stringify(flow.records.value[0])))
    flow.showFilePreview()
    assert.equal(flow.showMediaPreview.value, true)
    const record = flow.previewMediaRecord.value
    assert.match(await render(detailModal, record), /fileRecord.preview/)
    assert.match(await render(mediaModal, record), new RegExp(`<${element} src="/share/download"`))
  }
})

test('the actual record type, not the filename Text, determines the detail action', async () => {
  for (const [name, type] of [['Text', 'file'], ['Note', 'text']]) {
    const flow = retrieve({ ...file, name, type })
    flow.code.value = file.code
    await flow.handleSubmit()
    const html = await render(detailModal, flow.selectedRecord.value)
    assert.equal(html.includes('fileDetail.download'), type === 'file')
    assert.equal(html.includes('fileDetail.previewContent'), type === 'text')
  }
})

test('typed and pasted codes preserve case; native submit, repeat paste and auto-submit do not race', async () => {
  const flow = retrieve()
  const composables = { useRetrieveFlow: () => flow, useInjectedDarkMode, useSiteBackground: () => ({}) }
  const children = ['PageHeader', 'RetrieveForm', 'PageFooter', 'SideDrawer', 'FileDetailModal', 'FileRecordList', 'ContentPreviewModal', 'MediaPreviewModal']
  const view = loadUiModule('views/RetrievewFileView.vue', {
    vue: { ...vue, onMounted() {} },
    'vue-router': { useRoute: () => ({}), useRouter: () => ({}) },
    '@/composables': composables,
    ...Object.fromEntries(children.map((name) => [`@/components/common/${name}.vue`, {}]))
  }).default
  view.setup({}, { expose() {} })
  const form = loadUiModule('components/common/RetrieveForm.vue', {
    vue: { ...vue, useId: () => 'keypad' },
    '@/composables': composables
  }).default.setup({
    get modelValue() { return flow.code.value },
    inputStatus: flow.inputStatus.value
  }, {
    expose() {},
    emit(event, value) {
      assert.equal(event, 'update:modelValue')
      flow.code.value = value
    }
  })
  form.handleInput({ target: { value: 'z' } }, 0)
  assert.equal(flow.code.value, 'z')
  const paste = (text) => form.handlePaste({ preventDefault() {}, clipboardData: { getData: () => text } }, 1)
  paste(' aB c42\n')
  const pending = flow.handleSubmit()
  paste('other')
  assert.equal(flow.code.value, 'aBc42')
  await pending
  await vue.nextTick()
  assert.equal(flow.selectFile.mock.callCount(), 1)
  assert.equal(flow.selectFile.mock.calls[0].arguments[0], 'aBc42')
  paste('abcde')
  await vue.nextTick()
  assert.equal(flow.selectFile.mock.calls[1].arguments[0], 'abcde')
})
