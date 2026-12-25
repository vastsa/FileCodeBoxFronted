import { readFileSync } from 'node:fs'
import { URL } from 'node:url'
import { compileFunction } from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'

export const readSource = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')

// Run the actual composable or SFC setup with explicitly supplied services, without Vite or a DOM.
export function loadUiModule(path, imports = {}, inlineTemplate = false) {
  const source = readSource(path)
  const script = path.endsWith('.vue')
    ? compileScript(parse(source).descriptor, { id: 'test', inlineTemplate }).content
    : source
  const { outputText } = ts.transpileModule(script, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  })
  const dependencies = {
    vue,
    'vue-i18n': { useI18n: () => ({ t: (key) => key }) },
    'lucide-vue-next': {},
    ...imports
  }
  const exports = {}
  compileFunction(outputText, ['require', 'exports'], { filename: path })((name) => {
    if (!(name in dependencies)) throw new Error(`Unexpected import in ${path}: ${name}`)
    return dependencies[name]
  }, exports)
  return exports
}
