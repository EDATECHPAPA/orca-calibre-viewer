import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = process.cwd()
const workDir = mkdtempSync(join(tmpdir(), 'calibre-viewer-ci-'))

try {
  const tscBin = resolve(
    root,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'tsc.cmd' : 'tsc',
  )

  execFileSync(
    tscBin,
    [
      '--strict',
      '--target', 'ES2022',
      '--module', 'CommonJS',
      '--moduleResolution', 'Node',
      '--esModuleInterop',
      '--skipLibCheck',
      '--outDir', workDir,
      resolve(root, 'src/parser.ts'),
      resolve(root, 'src/parser.test.ts'),
      resolve(root, 'scripts/orca-testing-shim.d.ts'),
    ],
    { stdio: 'inherit' },
  )

  const preloadPath = join(workDir, 'orca-testing-preload.cjs')
  writeFileSync(
    preloadPath,
    [
      "const Module = require('node:module');",
      "const nodeTest = require('node:test');",
      "const assert = require('node:assert/strict');",
      'const origLoad = Module._load;',
      'Module._load = function (request, parent, isMain) {',
      "  if (request === 'orca/testing') {",
      '    return {',
      '      test: nodeTest.test,',
      '      describe: nodeTest.describe,',
      '      beforeEach: nodeTest.beforeEach,',
      '      afterEach: nodeTest.afterEach,',
      '      assert,',
      '    };',
      '  }',
      '  return origLoad.call(this, request, parent, isMain);',
      '};',
    ].join('\n'),
  )

  execFileSync(
    process.execPath,
    ['--require', preloadPath, '--test', join(workDir, 'parser.test.js')],
    { stdio: 'inherit' },
  )
} finally {
  rmSync(workDir, { recursive: true, force: true })
}
