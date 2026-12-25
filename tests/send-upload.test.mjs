import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { compileFunction } from 'node:vm'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'
import { effectScope, reactive } from 'vue'

// Exercise the Vue composables and upload services together, replacing HTTP and UI dependencies.
const require = createRequire(import.meta.url)
const modules = new Map()
function load(path, imports = {}) {
  if (!modules.has(path)) {
    const source = readFileSync(new URL(`../src/${path}.ts`, import.meta.url), 'utf8')
    const { outputText } = transpileModule(source, {
      compilerOptions: {
        target: ScriptTarget.ES2022,
        module: ModuleKind.CommonJS,
        esModuleInterop: true
      }
    })
    modules.set(
      path,
      compileFunction(outputText, ['require', 'exports', 'document'], { filename: path })
    )
  }
  const exports = {}
  modules.get(path)((id) => imports[id] ?? require(id), exports, { getElementById: () => null })
  return exports
}

function deferred() {
  let resolve
  const promise = new Promise((done) => {
    resolve = done
  })
  return { promise, resolve }
}

const processing = load('utils/file-processing')
const expiration = load('utils/send-record')
const md5 = (bytes) => `md5:${createHash('md5').update(bytes).digest('hex')}`
const textFile = (text = 'abcdefg', name = 'a.txt') =>
  new File([text], name, { type: 'text/plain' })
const success = { code: 200, detail: { code: '12345', name: 'a.txt' } }
const chunkInit = (uploaded_chunks = []) => ({
  code: 200,
  detail: { upload_id: 'chunk1', chunk_size: 3, total_chunks: 3, uploaded_chunks }
})
const presignInit = (mode, upload_id = 'session') => ({
  code: 200,
  detail: {
    upload_id,
    mode,
    upload_url: mode === 'direct' ? 'https://s3.invalid/object' : '/proxy'
  }
})

function setup(t, { chunk = true, pack = processing.packFilesAsZip } = {}) {
  const config = reactive({
    upload_size: 1000,
    allowed_file_types: ['txt', 'application/zip'],
    expire_style: ['day'],
    max_save_seconds: 0,
    open_upload: 1,
    enable_chunk: chunk
  })
  const alerts = []
  const deleted = []
  const records = []
  const api = { delete: async (url) => deleted.push(url) }
  const external = {}
  const deps = {
    './client': api,
    './shared': load('services/shared'),
    './upload-client': load('services/upload-client', { axios: external })
  }
  const file = load('services/file', deps)
  const tools = { ...processing, packFilesAsZip: pack }
  const strategy = load('services/upload-strategy', {
    './file': file,
    '@/utils/file-processing': tools
  })
  const imports = {
    '@/services': { ...file, ...strategy, ...load('services/presign-upload', deps) },
    '@/utils/common': load('utils/common'),
    '@/utils/file-processing': tools,
    '@/utils/clipboard-paste': load('utils/clipboard-paste'),
    '@/utils/send-record': expiration,
    '@/utils/convert': { getStorageUnit: String },
    '@/utils/sent-record-actions': {
      createSentRecordActions: () => ({ copyLink: async () => {} })
    },
    '@/stores/adminStore': { useAdminStore: () => ({ hasToken: false }) },
    '@/stores/alertStore': { useAlertStore: () => ({ showAlert: (msg) => alerts.push(msg) }) },
    '@/stores/configStore': {
      useConfigStore: () => ({ config, uploadSizeLimit: config.upload_size })
    },
    '@/stores/fileData': {
      useFileDataStore: () => ({ addShareDataRecord: (r) => records.push(r) })
    },
    'vue-i18n': { useI18n: () => ({ t: (key, args) => key + (args?.days ?? '') }) }
  }
  imports['./usePresignedUpload'] = load('composables/usePresignedUpload', imports)
  imports['./useSendSubmit'] = load('composables/useSendSubmit', imports)
  const { useSendFlow } = load('composables/useSendFlow', imports)
  const scope = effectScope()
  t.after(() => scope.stop())
  const flow = scope.run(useSendFlow)
  return {
    flow,
    api,
    external,
    config,
    deleted,
    records,
    alerts,
    scope,
    ...imports['./usePresignedUpload']
  }
}

function paste(flow, { text = '', file, target } = {}) {
  let prevented = false
  flow.handlePaste({
    target,
    clipboardData: {
      items: [
        { kind: 'string', type: 'text/html' },
        { kind: 'file', getAsFile: () => file }
      ],
      getData: (type) => (type === 'text/plain' ? text : '<b>HTML</b>')
    },
    preventDefault: () => {
      prevented = true
    }
  })
  return prevented
}

test('editable targets keep native paste, plain text beats files/HTML and preserves whitespace', (t) => {
  const { flow } = setup(t)
  for (const tag of ['input', 'select', 'textarea', '[contenteditable]']) {
    const target = { closest: (selector) => selector.split(', ').includes(tag) }
    assert.equal(paste(flow, { text: 'x', target }), false)
  }
  assert.equal(paste(flow, { target: { isContentEditable: true }, text: 'x' }), false)
  assert.equal(paste(flow), false)
  assert.equal(flow.sendType.value, 'file')
  assert.equal(paste(flow, { text: '  a\n ', file: textFile() }), true)
  assert.equal(paste(flow, { text: '\t ' }), true)
  assert.equal(flow.sendType.value, 'text')
  assert.equal(flow.textContent.value, '  a\n \t ')
  assert.equal(flow.selectedFile.value, null)
  assert.equal(paste(flow, { file: textFile() }), true)
  assert.equal(flow.sendType.value, 'file')
  assert.equal(flow.selectedFile.value.name, 'a.txt')
  const view = readFileSync(new URL('../src/views/SendFileView.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(view, /@paste\.prevent/)
})

test('invalid picker, drop and clipboard replacements leave no old or invalid file selected', (t) => {
  const { flow } = setup(t)
  const bad = textFile('bad', 'bad.exe')
  for (const select of [
    () => flow.handleFileSelected(bad),
    () => flow.handleFileDrop({ dataTransfer: { files: [textFile(), bad] } }),
    () => flow.handleFilesSelected([textFile(), textFile('a'.repeat(1001))]),
    () => paste(flow, { file: textFile('') })
  ]) {
    flow.handleFilesSelected([textFile(), textFile()])
    select()
    assert.equal(flow.selectedFile.value, null)
    assert.deepEqual(flow.selectedFiles.value, [])
  }
})

test('submission rechecks every source and ZIP type before packing, then actual ZIP size', async (t) => {
  let packed = 0
  const { flow, api, config, alerts } = setup(t, {
    pack: async () => {
      packed++
      return new File(['a'.repeat(1001)], 'files.zip', { type: 'application/zip' })
    }
  })
  let requests = 0
  api.post = async () => {
    requests++
  }
  flow.handleFileSelected(textFile())
  config.upload_size = 2
  await flow.handleSubmit()
  assert.equal(flow.selectedFile.value, null)
  config.upload_size = 1000
  flow.handleFileSelected(textFile())
  config.allowed_file_types = ['png']
  await flow.handleSubmit()
  assert.equal(flow.selectedFile.value, null)
  const files = [textFile(), textFile()]
  config.allowed_file_types = ['*']
  flow.handleFilesSelected(files)
  config.allowed_file_types = ['txt']
  await flow.handleSubmit()
  assert.equal(alerts.at(-1), 'send.messages.fileTypeNotAllowed')
  assert.equal(packed, 0)
  config.allowed_file_types = ['txt', 'application/zip']
  flow.handleFilesSelected(files)
  await flow.handleSubmit()
  assert.equal(packed, 1)
  assert.equal(alerts.at(-1), 'send.messages.fileSizeExceeded')
  assert.equal(requests, 0)
})

test('nonpositive expiration limits enforce and display the seven-day default', async (t) => {
  const { flow, alerts } = setup(t)
  for (const limit of [0, -1]) {
    assert.ok(expiration.isExpirationWithinLimit('day', '7', limit))
    assert.ok(!expiration.isExpirationWithinLimit('hour', '169', limit))
    assert.ok(expiration.isExpirationWithinLimit('count', '100', limit))
    assert.ok(expiration.isExpirationWithinLimit('forever', '', limit))
  }
  assert.ok(!expiration.isExpirationWithinLimit('minute', '2', 60))
  flow.handleFileSelected(textFile())
  flow.expirationValue.value = '8'
  await flow.handleSubmit()
  assert.equal(alerts.at(-1), 'send.messages.expirationTooLong7')
})

test('incremental hash includes the middle, uses bounded reads and never falls back to metadata', async () => {
  const bytes = Buffer.alloc(10 * 1024 * 1024 + 1)
  const hashes = []
  for (const middle of [1, 2]) {
    bytes[5 * 1024 * 1024] = middle
    const file = new File([bytes], 'same.bin', { lastModified: 123 })
    const sizes = []
    const slice = file.slice.bind(file)
    file.slice = (...args) => {
      const part = slice(...args)
      sizes.push(part.size)
      return part
    }
    file.arrayBuffer = () => assert.fail('must not read the entire file at once')
    const hash = await processing.calculateFileHash(file)
    assert.equal(hash, md5(bytes))
    assert.deepEqual(sizes, [5242880, 5242880, 1])
    hashes.push(hash)
  }
  assert.notEqual(hashes[0], hashes[1])
  const file = textFile()
  file.slice = () => {
    throw new Error('unreadable')
  }
  await assert.rejects(processing.calculateFileHash(file), /unreadable/)
})

test('only the submitted file is hashed; server chunk_size controls resumed slices and progress', async (t) => {
  const { flow, api, records, scope, deleted } = setup(t)
  const old = textFile('old')
  const reads = []
  old.slice = () => reads.push('stale')
  flow.handleFileSelected(old)
  flow.handleFileSelected(textFile())
  const parts = []
  let hash
  api.post = async (url, data, config) => {
    if (url.endsWith('/init/')) {
      hash = data.get('file_hash')
      return chunkInit([1, 1, -1, 20])
    }
    if (url.includes('/complete/')) return success
    const part = data.get('chunk')
    config.onUploadProgress({ loaded: part.size + 10, total: part.size + 10 })
    parts.push([url, await part.text(), flow.uploadedBytes.value])
    return { code: 200 }
  }
  const task = flow.handleSubmit()
  flow.handleFileSelected(old)
  assert.equal(paste(flow, { text: 'late' }), false)
  await task
  assert.deepEqual(reads, [])
  assert.equal(hash, md5('abcdefg'))
  assert.deepEqual(parts, [
    ['/chunk/upload/chunk/chunk1/0', 'abc', 6],
    ['/chunk/upload/chunk/chunk1/2', 'g', 7]
  ])
  assert.equal(records.length, 1)
  scope.stop()
  assert.deepEqual(deleted, [])
})

test('network failure keeps completed chunks for retry; explicit abandon releases them once', async (t) => {
  const { flow, api, deleted } = setup(t)
  api.post = async (url) => {
    if (url.endsWith('/init/')) return chunkInit([0])
    throw new Error('offline')
  }
  flow.handleFileSelected(textFile())
  await flow.handleSubmit()
  assert.equal(flow.canCancelUpload.value, true)
  assert.deepEqual(deleted, [])
  flow.handleCancelUpload()
  flow.handleCancelUpload()
  assert.deepEqual(deleted, ['/chunk/upload/chunk1'])
  assert.equal(flow.selectedFile.value, null)
})

test('empty failed sessions release quota; cancelling a live chunk aborts the POST and prevents complete', async (t) => {
  const { flow, api, deleted, records } = setup(t)
  const started = deferred()
  let first = true
  api.post = async (url, data, config) => {
    if (url.endsWith('/init/')) return chunkInit()
    if (url.includes('/complete/')) return success
    if (first) throw new Error('offline')
    started.resolve(config.signal)
    return new Promise((_, reject) =>
      config.signal.addEventListener('abort', () => reject(new Error('aborted')))
    )
  }
  flow.handleFileSelected(textFile())
  await flow.handleSubmit()
  assert.deepEqual(deleted, ['/chunk/upload/chunk1'])
  first = false
  const task = flow.handleSubmit()
  const signal = await started.promise
  flow.handleCancelUpload()
  assert.ok(signal.aborted)
  await task
  assert.equal(deleted.length, 2)
  assert.equal(records.length, 0)
})

test('unmount during chunk completion never races a successful share with DELETE', async (t) => {
  const { flow, api, deleted, scope } = setup(t)
  const completing = deferred()
  const result = deferred()
  api.post = async (url) => {
    if (url.endsWith('/init/')) return chunkInit([0, 1, 2])
    completing.resolve()
    return result.promise
  }
  flow.handleFileSelected(textFile())
  const task = flow.handleSubmit()
  await completing.promise
  assert.equal(flow.canCancelUpload.value, false)
  scope.stop()
  result.resolve(success)
  await task
  assert.deepEqual(deleted, [])
})

test('S3 PUT uses the original File with no manual length header or eager hash; confirm failure cleans up', async (t) => {
  const { flow, api, external, deleted, records } = setup(t, { chunk: false })
  const file = textFile()
  const puts = []
  let reads = 0
  file.slice = () => {
    reads++
  }
  api.post = async (url) => (url.endsWith('/init') ? presignInit('direct') : { code: 500 })
  external.put = async (...args) => puts.push(args)
  flow.handleFileSelected(file)
  await flow.handleSubmit()
  assert.equal(reads, 0)
  assert.equal(puts[0][0], 'https://s3.invalid/object')
  assert.equal(puts[0][1], file)
  assert.deepEqual(puts[0][2].headers, { 'Content-Type': 'application/octet-stream' })
  assert.ok(puts[0][2].signal instanceof globalThis.AbortSignal)
  assert.deepEqual(deleted, ['/presign/upload/session'])
  assert.equal(records.length, 0)
})

for (const mode of ['direct', 'proxy']) {
  test(`unmount aborts ${mode} PUT and frees only the unfinished session`, async (t) => {
    const { flow, api, external, deleted, scope, alerts } = setup(t, { chunk: false })
    const started = deferred()
    api.post = async () => presignInit(mode)
    external.put = api.put = async (url, data, { signal }) => {
      started.resolve(signal)
      return new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(new Error('aborted')))
      )
    }
    flow.handleFileSelected(textFile())
    const task = flow.handleSubmit()
    const signal = await started.promise
    scope.stop()
    assert.ok(signal.aborted)
    await task
    assert.deepEqual(deleted, ['/presign/upload/session'])
    assert.deepEqual(alerts, [])
  })
}

test('a superseded late presign init is released without clobbering or deleting a newer success', async (t) => {
  const { api, deleted, usePresignedUpload } = setup(t)
  const late = deferred()
  api.post = async (_, request) =>
    request.file_name === 'old.txt' ? late.promise : presignInit('proxy', 'new')
  api.put = async () => success
  const upload = usePresignedUpload()
  const old = upload.uploadFile(textFile('old', 'old.txt'))
  assert.equal(await upload.uploadFile(textFile()), '12345')
  late.resolve(presignInit('proxy', 'old'))
  assert.equal(await old, null)
  assert.equal(upload.uploadedCode.value, '12345')
  await upload.cancelUpload()
  upload.reset()
  assert.deepEqual(deleted, ['/presign/upload/old'])
})

test('cancellation during confirm waits for the result and never deletes a published share', async (t) => {
  const { api, external, deleted, usePresignedUpload } = setup(t)
  const confirming = deferred()
  const result = deferred()
  api.post = async (url) => {
    if (url.endsWith('/init')) return presignInit('direct')
    confirming.resolve()
    return result.promise
  }
  external.put = async () => {}
  const upload = usePresignedUpload()
  const task = upload.uploadFile(textFile())
  await confirming.promise
  const cancel = upload.cancelUpload()
  result.resolve(success)
  await Promise.all([task, cancel])
  assert.deepEqual(deleted, [])
})

test('cancelling during chunk init releases the late session without sending data', async (t) => {
  const { flow, api, deleted } = setup(t)
  const started = deferred()
  const result = deferred()
  const requests = []
  api.post = async (url) => {
    requests.push(url)
    started.resolve()
    return result.promise
  }
  flow.handleFileSelected(textFile())
  const task = flow.handleSubmit()
  await started.promise
  flow.handleCancelUpload()
  result.resolve(chunkInit([1]))
  await task
  assert.deepEqual(requests, ['/chunk/upload/init/'])
  assert.deepEqual(deleted, ['/chunk/upload/chunk1'])
})

test('lost publish responses only release sessions confirmed as still pending', async (t) => {
  const { flow, api, deleted } = setup(t, { chunk: false })
  api.post = async () => presignInit('proxy')
  api.put = async () => {
    throw Object.assign(new Error('lost response'), { isAxiosError: true })
  }
  flow.handleFileSelected(textFile())
  api.get = async () => ({ code: 404 })
  await flow.handleSubmit()
  assert.deepEqual(deleted, [])
  api.get = async () => ({ code: 200, detail: { upload_id: 'session' } })
  await flow.handleSubmit()
  assert.deepEqual(deleted, ['/presign/upload/session'])
})
