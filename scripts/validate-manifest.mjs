import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = process.cwd()
const manifestPath = resolve(root, 'orca-plugin.json')
const pkgPath = resolve(root, 'package.json')

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))

const errors = []

if (manifest.manifestVersion !== 2) errors.push('manifestVersion must be 2')
if (typeof manifest.id !== 'string' || !manifest.id.trim()) errors.push('id is required')
if (typeof manifest.id === 'string' && manifest.id.startsWith('orca-')) {
  errors.push('manifest id must NOT start with "orca-"')
}
if (typeof manifest.name !== 'string' || !manifest.name.trim()) errors.push('name is required')
if (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+/.test(manifest.version)) {
  errors.push('version must be semver')
}
if (manifest.version !== pkg.version) {
  errors.push(`version mismatch: orca-plugin.json (${manifest.version}) != package.json (${pkg.version})`)
}
if (typeof manifest.main !== 'string' || !existsSync(resolve(root, manifest.main))) {
  errors.push(`main entry does not exist: ${manifest.main}`)
}
const panels = manifest.contributes?.panels
if (!Array.isArray(panels) || panels.length === 0) {
  errors.push('contributes.panels must declare at least one panel')
} else {
  for (const panel of panels) {
    if (typeof panel.entry !== 'string' || !existsSync(resolve(root, panel.entry))) {
      errors.push(`panel entry does not exist: ${panel.entry}`)
    }
  }
}

if (errors.length > 0) {
  for (const err of errors) console.error(`Manifest validation error: ${err}`)
  process.exit(1)
}

console.log(`Manifest OK: ${manifest.id} v${manifest.version}`)
