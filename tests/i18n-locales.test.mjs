import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, URL } from 'node:url'
import ts from 'typescript'

const srcDir = fileURLToPath(new URL('../src/', import.meta.url))
const localesDir = join(srcDir, 'i18n', 'locales')
const locales = ['zh-CN', 'en-US', 'ko-KR']

const loadLocale = (locale) => {
  const source = readFileSync(join(localesDir, `${locale}.ts`), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  })
  const module = { exports: {} }
  new Function('module', 'exports', outputText)(module, module.exports)
  return module.exports.default
}

const flatten = (messages, prefix = '', out = new Map()) => {
  for (const [key, value] of Object.entries(messages)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (value && typeof value === 'object') flatten(value, path, out)
    else out.set(path, value)
  }
  return out
}

const sourceFiles = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return path === localesDir ? [] : sourceFiles(path)
    return /\.(vue|ts)$/.test(name) ? [path] : []
  })

const messages = Object.fromEntries(locales.map((locale) => [locale, flatten(loadLocale(locale))]))

test('every translation key used in the source exists in every locale', () => {
  const usedKeys = new Set()
  for (const file of sourceFiles(srcDir)) {
    for (const match of readFileSync(file, 'utf8').matchAll(/\bt\(\s*['"`]([\w.]+)['"`]/g)) {
      usedKeys.add(match[1])
    }
  }
  assert.ok(usedKeys.size > 0)
  for (const locale of locales) {
    const missing = [...usedKeys].filter((key) => !messages[locale].has(key))
    assert.deepEqual(missing, [], `${locale} is missing used keys`)
  }
})

test('the Korean locale covers every Chinese key and keeps placeholders', () => {
  for (const [key, zhValue] of messages['zh-CN']) {
    assert.ok(messages['ko-KR'].has(key), `ko-KR is missing ${key}`)
    const placeholders = (value) => [...String(value).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    assert.deepEqual(
      placeholders(messages['ko-KR'].get(key)),
      placeholders(zhValue),
      `ko-KR placeholders differ for ${key}`
    )
  }
})

test('the Korean locale contains no untranslated Chinese text', () => {
  const untranslated = [...messages['ko-KR']]
    .filter(([, value]) => /[一-鿿]/.test(String(value)))
    .map(([key]) => key)
  assert.deepEqual(untranslated, [])
})
