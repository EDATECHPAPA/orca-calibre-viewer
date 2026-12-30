import type { OrcaWorkerApi } from 'orca/worker'
import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import { resolve, relative, join } from 'node:path'
import { parseReport } from './parser'
import type { ScanResult } from './protocol'

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('reports.scan', async ({ path }) => {
    const result: ScanResult = { reports: [], errors: [], truncated: false }
    try {
      const context = await orca.host.call('workspace.readContext')
      const list = await orca.host.call('workspace.list')
      const ws = list.workspaces.find(w => w.id === context?.workspaceId)
      if (!ws) throw new Error('No focused workspace found.')
      if (ws.hostId && ws.hostId !== 'local') throw new Error('Remote workspaces are not supported by this worker.')
      const root = await realpath(ws.path)
      const target = await realpath(resolve(root, path || '.'))
      const rel = relative(root, target)
      if (rel.startsWith('..') || rel.startsWith('/') || rel.startsWith('\\')) throw new Error('Choose a path inside the workspace.')
      let visited = 0
      const walk = async (file: string, depth: number): Promise<void> => {
        if (++visited > 2000 || result.reports.length >= 100) { result.truncated = true; return }
        const info = await stat(file)
        if (info.isDirectory()) {
          if (depth > 8) { result.truncated = true; return }
          for (const entry of await readdir(file, { withFileTypes: true })) {
            if (entry.isSymbolicLink() || (entry.isDirectory() && /^(\.git|node_modules|\.orca)$/.test(entry.name))) continue
            await walk(join(file, entry.name), depth + 1)
            if (result.truncated) break
          }
        } else if (info.isFile() && (path || /(?:drc|lvs).*(?:results|summary|report|rpt)|\.(?:drc|lvs)(?:\.|$)/i.test(file))) {
          if (info.size > 5_000_000) { result.errors.push(`${relative(root, file)}: file exceeds 5 MB`); return }
          const report = parseReport(await readFile(file, 'utf8'), relative(root, file))
          if (report.rules.length || report.status !== 'UNKNOWN' || report.mismatches.length || report.warnings.length) result.reports.push(report)
        }
      }
      await walk(target, 0)
    } catch (e) { result.errors.push(e instanceof Error ? e.message : String(e)) }
    return result
  })
}
