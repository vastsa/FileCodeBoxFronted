import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { transpileModule, ScriptTarget, ModuleKind } from 'typescript'

test('a multi-file ZIP keeps every same-name file without renaming unique inputs', async () => {
  // JSZip reads browser File objects through FileReader. Emulate that API in Node.
  class FileReader {
    readAsArrayBuffer(file) {
      file.arrayBuffer().then((result) => this.onload({ target: { result } }))
    }
  }
  const previous = globalThis.FileReader
  globalThis.FileReader = FileReader
  try {
    const JSZip = (await import('jszip')).default
    const source = readFileSync(new URL('../src/utils/file-processing.ts', import.meta.url), 'utf8')
    const code = transpileModule(source, {
      compilerOptions: { target: ScriptTarget.ES2022, module: ModuleKind.CommonJS }
    }).outputText
    const exports = {}
    vm.runInNewContext(code, { exports, require: () => JSZip, File })
    const zip = await exports.packFilesAsZip([
      new File(['first'], 'report.txt'),
      new File(['second'], 'report.txt'),
      new File(['original suffix'], 'report (2).txt'),
      new File(['third'], 'report.txt'),
      new File(['dotfile'], '.env'),
      new File(['other dotfile'], '.env')
    ])
    const archive = await JSZip.loadAsync(await zip.arrayBuffer())
    const entries = Object.keys(archive.files)
    assert.deepEqual(entries, [
      'report.txt',
      'report (3).txt',
      'report (2).txt',
      'report (4).txt',
      '.env',
      '.env (2)'
    ])
    assert.deepEqual(await Promise.all(entries.map((name) => archive.file(name).async('string'))), [
      'first',
      'second',
      'original suffix',
      'third',
      'dotfile',
      'other dotfile'
    ])
  } finally {
    if (previous === undefined) delete globalThis.FileReader
    else globalThis.FileReader = previous
  }
})
