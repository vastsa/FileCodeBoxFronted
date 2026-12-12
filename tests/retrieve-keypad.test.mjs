import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compileScript, parse } from 'vue/compiler-sfc'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('the optional retrieval keypad preserves the native input and form submission', () => {
  const { descriptor, errors } = parse(read('../src/components/common/RetrieveForm.vue'))
  assert.deepEqual(errors, [])
  const { bindings } = compileScript(descriptor, { id: 'retrieve-keypad' })
  const walk = (node) => [node, ...(node.children ?? []).flatMap(walk)]
  const nodes = walk(descriptor.template.ast)
  const attr = (node, name) => node?.props?.find((p) => p.name === name)?.value?.content
  const directive = (node, name, arg) =>
    node?.props?.find((p) => p.name === name && p.arg?.content === arg)?.exp?.content
  const input = nodes.find((node) => node.tag === 'input')
  const fieldset = nodes.find((node) => node.tag === 'fieldset')
  const buttons = nodes.filter((node) => node.tag === 'button')

  assert.ok(bindings.appendKeypadKey)
  assert.ok(bindings.eraseKeypadKey)
  assert.equal(attr(input, 'inputmode'), 'text')
  assert.match(directive(input, 'on', 'paste'), /^handlePaste/)
  assert.equal(directive(fieldset, 'show'), 'keypadOpen')
  assert.equal(directive(fieldset, 'bind', 'disabled'), 'inputStatusLocked')

  const disclosure = buttons.find((node) => directive(node, 'bind', 'aria-expanded'))
  assert.equal(directive(disclosure, 'bind', 'aria-expanded'), 'keypadOpen')
  assert.equal(directive(disclosure, 'bind', 'aria-controls'), directive(fieldset, 'bind', 'id'))
  assert.equal(attr(disclosure, 'type'), 'button')

  const keyButton = buttons.find((node) => directive(node, 'for') === 'key in keypadKeys')
  assert.equal(attr(keyButton, 'type'), 'button')
  assert.equal(directive(keyButton, 'on', 'click'), 'appendKeypadKey(key)')
  assert.equal(buttons.filter((node) => attr(node, 'type') === 'submit').length, 1)
})

test('retrieval keypad controls are translated in every supported language', () => {
  const keys = ['label', 'show', 'hide', 'toLetters', 'toDigits', 'delete']
  for (const locale of ['en-US', 'zh-CN', 'ko-KR']) {
    const section = read(`../src/i18n/locales/${locale}.ts`).match(/keypad: \{([^}]+)\}/)?.[1]
    assert.ok(section, `${locale} has a keypad translation section`)
    for (const key of keys) assert.match(section, new RegExp(`\\b${key}: '[^']+'`))
  }
})
