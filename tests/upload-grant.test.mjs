import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { URL } from 'node:url'
import { createContext, SourceTextModule } from 'node:vm'
import ts from 'typescript'

const utilSource = readFileSync(new URL('../src/utils/upload-grant.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(utilSource, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
})

async function loadUploadGrantUtils() {
  const context = createContext({ URL })
  const mod = new SourceTextModule(outputText, { context })
  await mod.link(() => assert.fail('Unexpected import'))
  await mod.evaluate()
  return mod.namespace
}

test('attaches X-Upload-Grant only to server upload endpoints', async () => {
  const { isUploadGrantRequestPath } = await loadUploadGrantUtils()

  for (const url of [
    '/share/text/',
    '/share/file/',
    '/chunk/upload/init/',
    '/chunk/upload/chunk/abc/0',
    '/chunk/upload/complete/abc',
    '/presign/upload/init',
    '/presign/upload/proxy/abc',
    '/presign/upload/confirm/abc',
    '/api/presign/upload/proxy/abc',
    'https://files.example.com/share/file/?foo=1'
  ]) {
    assert.equal(isUploadGrantRequestPath(url), true, url)
  }

  for (const url of [
    '',
    '/',
    '/share/select/',
    '/share/download?code=123',
    '/admin/upload-grants',
    '/admin/login',
    'https://bucket.s3.amazonaws.com/uploads/file.bin?X-Amz-Signature=abc'
  ]) {
    assert.equal(isUploadGrantRequestPath(url), false, url)
  }
})

test('formats upload grant hints and computes grant status', async () => {
  const { formatUploadGrantHint, getUploadGrantStatus } = await loadUploadGrantUtils()

  assert.equal(formatUploadGrantHint('  aB3dE5fG7hI9jK1lM3nO5p  '), 'aB3d...nO5p')
  assert.equal(formatUploadGrantHint('short'), 'short')

  assert.equal(getUploadGrantStatus({ is_active: true, used_count: 0, max_uses: 2 }), 'active')
  assert.equal(getUploadGrantStatus({ is_active: false, used_count: 2, max_uses: 2 }), 'exhausted')
  assert.equal(getUploadGrantStatus({ is_active: false, used_count: 1, max_uses: 2 }), 'expired')
})

test('SendFileView reads grant query parameter and strips it from route', () => {
  const view = readFileSync(new URL('../src/views/SendFileView.vue', import.meta.url), 'utf8')
  assert.ok(view.includes('route.query.grant'))
  assert.ok(view.includes('applyUploadGrant(grant)'))
  assert.ok(view.includes('router.replace'))
  assert.ok(view.includes('@click="clearUploadGrant"'))
})
