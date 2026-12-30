import type { OrcaWorkerApi } from 'orca/worker'
import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import { resolve, relative, join } from 'node:path'
import { parseReport, type Report } from './parser'
import type { ScanResult } from './protocol'

const MAX_VISITED_ENTRIES = 2000
const MAX_REPORTS = 100
const MAX_DEPTH = 8
const MAX_FILE_BYTES = 20_000_000
const AUTO_REPORT_PATTERN =
  /(?:drc|lvs|pex|xrc|xact).*(?:results|summary|report|rpt)|\.(?:drc|lvs|pex|xrc|xact)(?:\.|$)/i

function hasReportContent(report: Report): boolean {
  if (report.rules.length > 0) return true
  if (report.status !== 'UNKNOWN' || report.mismatches.length > 0 || report.warnings.length > 0) return true
  if (
    report.lvs &&
    (report.lvs.discrepancies.length > 0 ||
      report.lvs.objectCounts.length > 0 ||
      report.lvs.erc.checks.length > 0 ||
      Boolean(report.lvs.layoutName) ||
      Boolean(report.lvs.sourceName))
  ) {
    return true
  }
  if (
    report.pex &&
    (report.pex.nets.length > 0 ||
      Object.keys(report.pex.totals).length > 0 ||
      Boolean(report.pex.cellName) ||
      Boolean(report.pex.extractionMode))
  ) {
    return true
  }
  return false
}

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
      if (rel.startsWith('..') || rel.startsWith('/') || rel.startsWith('\\')) {
        throw new Error('Choose a path inside the workspace.')
      }
      let visited = 0
      const walk = async (file: string, depth: number): Promise<void> => {
        if (++visited > MAX_VISITED_ENTRIES || result.reports.length >= MAX_REPORTS) {
          result.truncated = true
          return
        }
        const info = await stat(file)
        if (info.isDirectory()) {
          if (depth > MAX_DEPTH) {
            result.truncated = true
            return
          }
          for (const entry of await readdir(file, { withFileTypes: true })) {
            if (entry.isSymbolicLink() || (entry.isDirectory() && /^(\.git|node_modules|\.orca)$/.test(entry.name))) {
              continue
            }
            await walk(join(file, entry.name), depth + 1)
            if (result.truncated) break
          }
        } else if (info.isFile() && (path || AUTO_REPORT_PATTERN.test(file))) {
          if (info.size > MAX_FILE_BYTES) {
            result.errors.push(`${relative(root, file)}: file exceeds 20 MB`)
            return
          }
          const report = parseReport(await readFile(file, 'utf8'), relative(root, file))
          if (hasReportContent(report)) result.reports.push(report)
        }
      }
      await walk(target, 0)
    } catch (e) {
      result.errors.push(e instanceof Error ? e.message : String(e))
    }
    return result
  })
}
