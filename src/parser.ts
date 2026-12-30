export type Point = [number, number]
export type Violation = { id: string; points: Point[]; bbox: number[] | null; context: string }
export type Rule = { name: string; description: string; count: number; violations: Violation[] }
export type Report = { kind: 'DRC' | 'LVS'; path: string; rules: Rule[]; status: 'CORRECT' | 'INCORRECT' | 'UNKNOWN'; mismatches: string[]; warnings: string[] }

/** Parse the text formats; unknown lines are deliberately not inferred as violations. */
export function parseReport(text: string, path = ''): Report {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const isLvs = /\bLVS\b|\b(?:INCORRECT|CORRECT)\b|NETLIST COMPARISON/i.test(text) || /lvs/i.test(path)
  const report: Report = { kind: isLvs ? 'LVS' : 'DRC', path, rules: [], status: 'UNKNOWN', mismatches: [], warnings: [] }
  if (isLvs) {
    if (/\bINCORRECT\b/i.test(text)) report.status = 'INCORRECT'
    else if (/\bCORRECT\b/i.test(text)) report.status = 'CORRECT'
    report.mismatches = lines.map(x => x.trim()).filter(x => /\b(pin|port|net|instance|device)s?\b/i.test(x) && /mismatch|unmatch|incorrect|difference/i.test(x)).slice(0, 200)
    report.warnings = lines.map(x => x.trim()).filter(x => /\bERC\b.*\bwarn|\bwarn.*\bERC\b/i.test(x)).slice(0, 200)
    return report
  }
  let rule: Rule | undefined, violation: Violation | undefined
  let remaining = 0
  const finish = () => { if (violation?.points.length) { const xs = violation.points.map(p => p[0]), ys = violation.points.map(p => p[1]); violation.bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] } }
  for (let index = 0; index < lines.length; index++) {
    const raw = lines[index]
    const line = raw.trim()
    // Calibre ASCII databases commonly put the rule name on its own line.
    const next = lines[index + 1]?.trim().match(/^(\d+)\s+(\d+)(?:\s+.*)?$/)
    if (/^[A-Za-z_][\w.$-]*$/.test(line) && next) { finish(); rule = { name: line, count: +next[1], description: '', violations: [] }; report.rules.push(rule); violation = undefined; index++; continue }
    // Standard ASCII results: rule name, then "count original-count timestamp".
    const header = line.match(/^(\S+)\s+(\d+)\s+(\d+)(?:\s+.*)?$/)
    const summary = line.match(/^(?:RULE\s+)?([\w.$-]+)\s*(?::|\s{2,})\s*(\d+)\s*(?:violations?|results?)\b(.*)$/i)
    if (summary) { finish(); rule = { name: summary[1], count: +summary[2], description: summary[3].trim(), violations: [] }; report.rules.push(rule); violation = undefined; continue }
    if (header && !/^[pe]$/i.test(header[1]) && !/^\d/.test(header[1])) { finish(); rule = { name: header[1], count: +header[2], description: '', violations: [] }; report.rules.push(rule); violation = undefined; continue }
    if (!rule) continue
    const shape = line.match(/^([pe])\s+(\d+)\s+(\d+)(?:\s+.*)?$/i)
    if (shape) { finish(); violation = { id: shape[2], points: [], bbox: null, context: `${rule.name} ${line}` }; rule.violations.push(violation); remaining = +shape[3]; continue }
    const point = line.match(/^(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)$/)
    if (point && violation && remaining > 0) { violation.points.push([+point[1], +point[2]]); violation.context += `\n${line}`; remaining--; continue }
    if (line.startsWith('@')) rule.description += (rule.description ? ' ' : '') + line.slice(1).trim()
  }
  finish()
  return report
}
