export type Point = [number, number]
export type BBox = [number, number, number, number]

export type Violation = {
  id: string
  kind?: 'p' | 'e'
  points: Point[]
  pointCount: number
  pointsTruncated: boolean
  bbox: BBox | null
  context: string
}

export type Rule = {
  name: string
  description: string
  count: number
  parsedViolations: number
  truncatedViolations: number
  bbox: BBox | null
  violations: Violation[]
}

export type LvsStatus = 'CORRECT' | 'INCORRECT' | 'NOT_COMPARED' | 'UNKNOWN'

export type LvsDiscrepancyCategory =
  | 'net'
  | 'instance'
  | 'device'
  | 'port'
  | 'property'
  | 'parameter'
  | 'other'

export type LvsDiscrepancy = {
  id?: string
  category: LvsDiscrepancyCategory
  title: string
  summary: string
  layout?: string
  source?: string
  count?: number
}

export type LvsObjectCount = {
  objectType: string
  category: LvsDiscrepancyCategory
  layout: number
  source: number
  component?: string
  mismatch: boolean
}

export type LvsErcCheck = {
  name: string
  count: number
  description?: string
}

export type LvsErcSummary = {
  totalResults: number
  warningCount: number
  errorCount: number
  checks: LvsErcCheck[]
  messages: string[]
}

export type LvsDetails = {
  layoutName?: string
  sourceName?: string
  discrepancies: LvsDiscrepancy[]
  totalDiscrepancies: number
  discrepanciesTruncated: boolean
  objectCounts: LvsObjectCount[]
  mismatchCounts: {
    nets: number
    instances: number
    devices: number
    ports: number
    properties: number
    other: number
    total: number
  }
  erc: LvsErcSummary
}

export type PexNetSummary = {
  name: string
  totalCapFf?: number
  totalCap?: string
  couplingCapFf?: number
  couplingCap?: string
  groundCapFf?: number
  groundCap?: string
  totalResOhm?: number
  totalRes?: string
  resistorCount?: number
  capacitorCount?: number
}

export type PexTotals = {
  nets?: number
  resistors?: number
  capacitors?: number
  couplingCapacitors?: number
  totalResistance?: string
  totalResistanceOhm?: number
  totalCapacitance?: string
  totalCapacitanceFf?: number
  totalCouplingCapacitance?: string
  totalCouplingCapacitanceFf?: number
}

export type PexDetails = {
  cellName?: string
  extractionMode?: string
  totals: PexTotals
  nets: PexNetSummary[]
  totalNetsParsed: number
  netsTruncated: boolean
}

export type ReportStats = {
  lineCount: number
  totalViolations: number
  retainedViolations: number
  truncated: boolean
  parseMs: number
  inputSampled?: boolean
}

export type ParseOptions = {
  maxViolationsPerRule?: number
  maxTotalViolations?: number
  maxPointsPerViolation?: number
  maxLvsDiscrepancies?: number
  maxPexNets?: number
  maxWarnings?: number
}

export type Report = {
  kind: 'DRC' | 'LVS' | 'PEX'
  path: string
  rules: Rule[]
  status: LvsStatus
  mismatches: string[]
  warnings: string[]
  lvs?: LvsDetails
  pex?: PexDetails
  stats: ReportStats
}

export type ParseLimits = Required<ParseOptions>

export const DEFAULT_PARSE_LIMITS: ParseLimits = {
  maxViolationsPerRule: 200,
  maxTotalViolations: 2000,
  maxPointsPerViolation: 64,
  maxLvsDiscrepancies: 200,
  maxPexNets: 200,
  maxWarnings: 200,
}

export function formatBBox(bbox: BBox | null): string {
  if (!bbox) return '—'
  const [x1, y1, x2, y2] = bbox
  return `[${x1}, ${y1}, ${x2}, ${y2}]`
}

function normalizeLineEndingsIfMacOnly(text: string): string {
  if (text.indexOf('\n') === -1 && text.indexOf('\r') !== -1) {
    return text.replace(/\r/g, '\n')
  }
  return text
}

function sliceTrimmed(text: string, start: number, end: number): string {
  let s = start
  let e = end
  while (s < e && text.charCodeAt(s) <= 32) s++
  while (e > s && text.charCodeAt(e - 1) <= 32) e--
  return s === e ? '' : text.slice(s, e)
}

function parseCoordinateLine(line: string): [number, number] | [number, number, number, number] | null {
  const len = line.length
  if (len < 3) return null
  let i = 0
  const nums: number[] = []
  while (i < len) {
    while (i < len && line.charCodeAt(i) <= 32) i++
    if (i >= len) break
    const start = i
    const c = line.charCodeAt(i)
    if (c === 45 || c === 43) i++ // - or +
    let hasDigit = false
    while (i < len) {
      const ch = line.charCodeAt(i)
      if (ch >= 48 && ch <= 57) {
        hasDigit = true
        i++
      } else if (ch === 46) {
        i++
      } else if (ch === 101 || ch === 69) { // e or E for scientific notation
        if (!hasDigit) return null
        i++
        if (i < len && (line.charCodeAt(i) === 45 || line.charCodeAt(i) === 43)) i++
        let expDigit = false
        while (i < len && line.charCodeAt(i) >= 48 && line.charCodeAt(i) <= 57) {
          expDigit = true
          i++
        }
        if (!expDigit) return null
        break
      } else if (ch <= 32) {
        break
      } else {
        return null
      }
    }
    if (!hasDigit) return null
    if (i < len && line.charCodeAt(i) > 32) return null
    const val = Number(line.slice(start, i))
    if (!Number.isFinite(val)) return null
    nums.push(val)
    if (nums.length > 4) return null
  }
  if (nums.length === 2) return [nums[0], nums[1]]
  if (nums.length === 4) return [nums[0], nums[1], nums[2], nums[3]]
  return null
}

function detectReportKind(text: string, path: string): 'DRC' | 'LVS' | 'PEX' {
  const head = text.length > 16384 ? text.slice(0, 16384) : text
  const tail = text.length > 16384 ? text.slice(-8192) : ''
  const sample = tail ? `${head}\n${tail}` : head

  const strongPexText =
    /\bCALIBRE\s+(?:PEX|xRC|xACT)\b|\bPARASITIC\s+EXTRACTION\b|\bPEX\s+(?:REPORT|SUMMARY|NETLIST|EXTRACTION)\b|\bNET\s+PARASITIC\s+SUMMARY\b|\bTOTAL\s+COUPLING\s+CAPACITANCE\b|\bEXTRACTED\s+(?:CAPACITANCE|RESISTANCE|PARASITIC)\b/i.test(
      sample,
    )
  const strongLvsText =
    /\bCALIBRE\s+LVS\b|\bNETLIST\s+COMPARISON\b|\bOVERALL\s+COMPARISON\s+RESULTS\b|\bCELL\s+COMPARISON\s+RESULTS\b|\bNUMBERS\s+OF\s+OBJECTS\b|\bDISCREPANCY\s+#\d+/i.test(
      sample,
    )

  if (strongPexText && !strongLvsText) return 'PEX'
  if (strongLvsText) return 'LVS'

  if (/\.(?:pex|xrc|xact)(?:\.|$)|(?:^|[\/_-])(?:pex|xrc|xact)(?:[._-]|$)/i.test(path)) return 'PEX'
  if (/\blvs\b/i.test(path)) return 'LVS'
  if (/\bLVS\b/i.test(sample)) return 'LVS'

  // Only treat bare CORRECT/INCORRECT as LVS when text does not look like a DRC database.
  const looksLikeDrc =
    /(?:^|\n)\s*[pe]\s+\d+\s+\d+\b/i.test(head) ||
    /(?:^|\n)\s*RULECHECK\s+\S+.*TOTAL\s+Result\s+Count/i.test(head) ||
    /\.(?:drc)(?:\.|$)|(?:^|[\/_-])drc(?:[._-]|$)/i.test(path)

  if (!looksLikeDrc && /\b(?:INCORRECT|CORRECT|NOT\s+COMPARED)\b/i.test(sample)) return 'LVS'
  return 'DRC'
}

function classifyLvsCategory(text: string): LvsDiscrepancyCategory {
  if (/\b(?:port|pin)s?\b/i.test(text)) return 'port'
  if (/\bnets?\b/i.test(text)) return 'net'
  if (/\binstances?\b|\binst\b/i.test(text)) return 'instance'
  if (/\bdevices?\b|\btransistors?\b|\bmos\b|\bresistors?\b|\bcapacitors?\b/i.test(text)) return 'device'
  if (/\bpropert(?:y|ies)\b/i.test(text)) return 'property'
  if (/\bparameters?\b/i.test(text)) return 'parameter'
  return 'other'
}

function addCategoryCount(
  counts: LvsDetails['mismatchCounts'],
  category: LvsDiscrepancyCategory,
  delta: number,
): void {
  const n = Math.max(0, delta)
  if (category === 'net') counts.nets += n
  else if (category === 'instance') counts.instances += n
  else if (category === 'device') counts.devices += n
  else if (category === 'port') counts.ports += n
  else if (category === 'property' || category === 'parameter') counts.properties += n
  else counts.other += n
  counts.total += n
}

function parseLvsReport(
  text: string,
  path: string,
  limits: ParseLimits,
  startMs: number,
): Report {
  const src = normalizeLineEndingsIfMacOnly(text)
  const discrepancies: LvsDiscrepancy[] = []
  const objectCounts: LvsObjectCount[] = []
  const ercChecks: LvsErcCheck[] = []
  const ercMessages: string[] = []
  const mismatchStrings: string[] = []
  const mismatchSeen = new Set<string>()
  const warningStrings: string[] = []
  const warningSeen = new Set<string>()

  const mismatchCounts: LvsDetails['mismatchCounts'] = {
    nets: 0,
    instances: 0,
    devices: 0,
    ports: 0,
    properties: 0,
    other: 0,
    total: 0,
  }

  let status: LvsStatus = 'UNKNOWN'
  let explicitStatusFound = false
  let fallbackIncorrect = false
  let fallbackCorrect = false
  let fallbackNotCompared = false
  let layoutName: string | undefined
  let sourceName: string | undefined
  let totalDiscrepancies = 0
  let discrepanciesTruncated = false
  let ercTotalFromHeader: number | undefined
  let ercWarningCount = 0
  let ercErrorCount = 0

  let inOverallBanner = 0
  let inObjectsTable = false
  let lastObjectLabel = ''
  let inErcSection = false
  let activeSectionCategory: LvsDiscrepancyCategory | null = null

  let activeDiscrepancy: LvsDiscrepancy | null = null
  let activeDiscrepancyExtra: string[] = []

  const pushMismatchString = (msg: string) => {
    if (!msg || mismatchSeen.has(msg) || mismatchStrings.length >= limits.maxLvsDiscrepancies) return
    mismatchSeen.add(msg)
    if (mismatchStrings.length < limits.maxLvsDiscrepancies) {
      mismatchStrings.push(msg)
    }
  }

  const pushWarningString = (msg: string) => {
    if (!msg || warningSeen.has(msg) || warningStrings.length >= limits.maxWarnings) return
    warningSeen.add(msg)
    if (warningStrings.length < limits.maxWarnings) {
      warningStrings.push(msg)
    }
  }

  const pushDiscrepancy = (item: LvsDiscrepancy, countForTotals = true) => {
    totalDiscrepancies++
    if (countForTotals) {
      addCategoryCount(mismatchCounts, item.category, item.count ?? 1)
    }
    if (discrepancies.length < limits.maxLvsDiscrepancies) {
      discrepancies.push(item)
    } else {
      discrepanciesTruncated = true
    }
    pushMismatchString(item.summary)
  }

  const flushDiscrepancy = () => {
    if (!activeDiscrepancy) return
    const parts: string[] = []
    if (activeDiscrepancy.layout) parts.push(`Layout: ${activeDiscrepancy.layout}`)
    if (activeDiscrepancy.source) parts.push(`Source: ${activeDiscrepancy.source}`)
    if (!parts.length && activeDiscrepancyExtra.length) {
      parts.push(activeDiscrepancyExtra.slice(0, 2).join(' | '))
    }
    const header = activeDiscrepancy.id
      ? `DISCREPANCY #${activeDiscrepancy.id} (${activeDiscrepancy.title})`
      : activeDiscrepancy.title
    activeDiscrepancy.summary = parts.length ? `${header}: ${parts.join(' vs ')}` : header
    if (activeDiscrepancy.category === 'other') {
      activeDiscrepancy.category = classifyLvsCategory(activeDiscrepancy.summary)
    }
    pushDiscrepancy(activeDiscrepancy)
    activeDiscrepancy = null
    activeDiscrepancyExtra = []
  }

  let lineCount = 0
  let pos = 0
  const len = src.length
  while (pos <= len) {
    const end = src.indexOf('\n', pos)
    const lineEnd = end === -1 ? len : end
    const line = sliceTrimmed(src, pos, lineEnd)
    lineCount++
    pos = end === -1 ? len + 1 : end + 1

    if (!line) {
      if (activeDiscrepancy) flushDiscrepancy()
      continue
    }

    // Metadata
    const layoutMatch = line.match(/^(?:LAYOUT\s+(?:CELL\s+)?NAME|LAYOUT\s+PRIMARY)\s*[:=]\s*(.+)$/i)
    if (layoutMatch && !layoutName) {
      layoutName = layoutMatch[1].trim().replace(/^["']|["']$/g, '')
      continue
    }
    const sourceMatch = line.match(/^(?:SOURCE\s+(?:CELL\s+)?NAME|SOURCE\s+PRIMARY)\s*[:=]\s*(.+)$/i)
    if (sourceMatch && !sourceName) {
      sourceName = sourceMatch[1].trim().replace(/^["']|["']$/g, '')
      continue
    }

    // Overall comparison status detection
    if (/^OVERALL\s+COMPARISON\s+RESULTS\b/i.test(line)) {
      flushDiscrepancy()
      inOverallBanner = 6
      inObjectsTable = false
      activeSectionCategory = null
      continue
    }

    if (inOverallBanner > 0) {
      inOverallBanner--
      const bannerMatch = line.match(/\b(NOT\s+COMPARED|INCORRECT|CORRECT)\b/i)
      if (bannerMatch && !explicitStatusFound) {
        const token = bannerMatch[1].toUpperCase().replace(/\s+/g, '_')
        status = token === 'NOT_COMPARED' ? 'NOT_COMPARED' : token === 'INCORRECT' ? 'INCORRECT' : 'CORRECT'
        explicitStatusFound = true
        continue
      }
    }

    if (!explicitStatusFound) {
      const explicitMatch = line.match(
        /(?:NETLIST\s+COMPARISON|COMPARE\s+RESULT|LVS(?:\s+RESULT)?)\s*[:=-]?\s*(NOT\s+COMPARED|INCORRECT|CORRECT)\b/i,
      )
      if (explicitMatch) {
        const token = explicitMatch[1].toUpperCase().replace(/\s+/g, '_')
        status = token === 'NOT_COMPARED' ? 'NOT_COMPARED' : token === 'INCORRECT' ? 'INCORRECT' : 'CORRECT'
        explicitStatusFound = true
      } else if (/^#+\s*(NOT\s+COMPARED|INCORRECT|CORRECT)\s*#+$/i.test(line)) {
        const token = line.replace(/#/g, '').trim().toUpperCase().replace(/\s+/g, '_')
        status = token === 'NOT_COMPARED' ? 'NOT_COMPARED' : token === 'INCORRECT' ? 'INCORRECT' : 'CORRECT'
        explicitStatusFound = true
      } else {
        if (/\bNOT\s+COMPARED\b/i.test(line)) fallbackNotCompared = true
        else if (/\bINCORRECT\b/i.test(line) && !/\b(?:0|NO)\s+INCORRECT\b/i.test(line)) fallbackIncorrect = true
        else if (/\bCORRECT\b/i.test(line)) fallbackCorrect = true
      }
    }

    // Section transitions
    if (/^NUMBERS\s+OF\s+OBJECTS(?:\s+AFTER\s+TRANSFORMATION)?\b/i.test(line)) {
      flushDiscrepancy()
      inObjectsTable = true
      lastObjectLabel = ''
      inErcSection = false
      activeSectionCategory = null
      continue
    }

    if (/^ERC\s+(?:SUMMARY|RESULTS)\b/i.test(line)) {
      flushDiscrepancy()
      inErcSection = true
      inObjectsTable = false
      activeSectionCategory = null
      continue
    }

    const totalErcMatch = line.match(/^TOTAL\s+ERC\s+Results?\s+Generated\s*[:=]\s*(\d+)/i)
    if (totalErcMatch) {
      ercTotalFromHeader = +totalErcMatch[1]
      continue
    }

    // Discrepancy header block: "DISCREPANCY #1  DIFFERENT OBJECTS"
    const discHeader = line.match(/^DISCREPANCY\s+#(\d+)\s+(.+)$/i)
    if (discHeader) {
      flushDiscrepancy()
      inObjectsTable = false
      inErcSection = false
      activeSectionCategory = null
      const title = discHeader[2].trim()
      activeDiscrepancy = {
        id: discHeader[1],
        category: classifyLvsCategory(title),
        title,
        summary: '',
      }
      continue
    }

    // Inside a DISCREPANCY block
    if (activeDiscrepancy) {
      if (/^[-=*#]{3,}$/.test(line)) continue
      if (/^(?:DETAILED\s+|SUMMARY|ERC\s+|INFORMATION|CELL\s+COMPARISON|NUMBERS\s+OF\s+OBJECTS)/i.test(line)) {
        flushDiscrepancy()
        // fall through to process this line as section header
      } else {
        const bothLine = line.match(/^Layout\s*:\s*(.+?)\s+Source\s*:\s*(.+)$/i)
        if (bothLine) {
          activeDiscrepancy.layout = bothLine[1].trim()
          activeDiscrepancy.source = bothLine[2].trim()
          continue
        }
        const layoutLine = line.match(/^Layout(?:\s+(?:Net|Instance|Device|Port|Pin|Object))?\s*[:=]\s*(.+)$/i)
        if (layoutLine) {
          if (activeDiscrepancy.category === 'other') activeDiscrepancy.category = classifyLvsCategory(line)
          activeDiscrepancy.layout = activeDiscrepancy.layout
            ? `${activeDiscrepancy.layout}; ${layoutLine[1].trim()}`
            : layoutLine[1].trim()
          continue
        }
        const sourceLine = line.match(/^Source(?:\s+(?:Net|Instance|Device|Port|Pin|Object))?\s*[:=]\s*(.+)$/i)
        if (sourceLine) {
          if (activeDiscrepancy.category === 'other') activeDiscrepancy.category = classifyLvsCategory(line)
          activeDiscrepancy.source = activeDiscrepancy.source
            ? `${activeDiscrepancy.source}; ${sourceLine[1].trim()}`
            : sourceLine[1].trim()
          continue
        }
        if (activeDiscrepancyExtra.length < 4) activeDiscrepancyExtra.push(line)
        continue
      }
    }

    // Inside NUMBERS OF OBJECTS table
    if (inObjectsTable) {
      if (/^[-=]{3,}$/.test(line) || /^Layout\s+Source\b/i.test(line)) continue
      const namedRow = line.match(
        /^(Ports|Pins|Nets|Instances|Devices|Total\s+Inst(?:ances)?)\s*:\s*(\d+)\s+(\d+)(?:\s+(\*))?(?:\s+(.*))?$/i,
      )
      if (namedRow) {
        const objectType = namedRow[1].trim()
        const layoutCount = +namedRow[2]
        const sourceCount = +namedRow[3]
        const star = Boolean(namedRow[4])
        const component = namedRow[5]?.trim() || undefined
        const mismatch = star || layoutCount !== sourceCount
        const category = classifyLvsCategory(objectType)
        lastObjectLabel = objectType
        if (objectCounts.length < limits.maxLvsDiscrepancies) objectCounts.push({ objectType, category, layout: layoutCount, source: sourceCount, component, mismatch })
        if (mismatch && !/^Total\s+Inst/i.test(objectType)) {
          const label = component ? `${objectType} (${component})` : objectType
          pushDiscrepancy(
            {
              category,
              title: `${label} count mismatch`,
              summary: `${label}: Layout ${layoutCount} vs Source ${sourceCount}`,
              layout: String(layoutCount),
              source: String(sourceCount),
              count: Math.abs(layoutCount - sourceCount) || 1,
            },
            true,
          )
        }
        continue
      }
      const contRow = line.match(/^(\d+)\s+(\d+)(?:\s+(\*))?\s+([A-Za-z_].*)$/)
      if (contRow && /^(?:Instances|Devices)$/i.test(lastObjectLabel)) {
        const layoutCount = +contRow[1]
        const sourceCount = +contRow[2]
        const star = Boolean(contRow[3])
        const component = contRow[4].trim()
        const mismatch = star || layoutCount !== sourceCount
        const category = classifyLvsCategory(lastObjectLabel)
        if (objectCounts.length < limits.maxLvsDiscrepancies) objectCounts.push({
          objectType: lastObjectLabel,
          category,
          layout: layoutCount,
          source: sourceCount,
          component,
          mismatch,
        })
        if (mismatch) {
          pushDiscrepancy(
            {
              category,
              title: `${lastObjectLabel} (${component}) count mismatch`,
              summary: `${lastObjectLabel} (${component}): Layout ${layoutCount} vs Source ${sourceCount}`,
              layout: String(layoutCount),
              source: String(sourceCount),
              count: Math.abs(layoutCount - sourceCount) || 1,
            },
            true,
          )
        }
        continue
      }
      if (/^[A-Z][A-Z0-9\s/()-]{4,}$/.test(line)) {
        inObjectsTable = false
      }
    }

    // Unmatched / Incorrect section headings (e.g. "INCORRECT NETS", "UNMATCHED INSTANCES", "PROPERTY ERRORS")
    const sectionHeader = line.match(
      /^(?:INCORRECT|UNMATCHED|MISSING|BAD)\s+(NETS|INSTANCES|DEVICES|PORTS|PINS|PROPERTIES|PARAMETERS)\b/i,
    )
    if (sectionHeader) {
      inObjectsTable = false
      inErcSection = false
      activeSectionCategory = classifyLvsCategory(sectionHeader[1])
      continue
    }
    if (/^(?:PROPERTY|PARAMETER)\s+ERRORS?\b/i.test(line)) {
      inObjectsTable = false
      inErcSection = false
      activeSectionCategory = 'property'
      continue
    }

    // ERC rulecheck summary lines: "RULECHECK floating_gate .... TOTAL Result Count = 3 (3)"
    const ercRule = line.match(
      /^RULECHECK\s+(\S+)\s+\.*\s*TOTAL\s+Result\s+Count\s*=\s*(\d+)(?:\s*\(\d+\))?(?:\s+(.*))?$/i,
    )
    if (ercRule) {
      const count = +ercRule[2]
      const desc = ercRule[3]?.trim() || undefined
      if (ercChecks.length < limits.maxWarnings) {
        ercChecks.push({ name: ercRule[1], count, description: desc })
      }
      if (count > 0) {
        pushWarningString(`ERC RULECHECK ${ercRule[1]}: ${count} results${desc ? ` (${desc})` : ''}`)
      }
      continue
    }

    // ERC explicit warning / error lines
    if (/\bERC\b.*\b(?:warn|error|fail|violation)|\b(?:warn|error)\b.*\bERC\b/i.test(line)) {
      const isErr = /\berrors?\b/i.test(line)
      const count = Number(line.match(/\b(\d+)\s+(?:errors?|warnings?)\b/i)?.[1] ?? 1)
      if (isErr) ercErrorCount += count
      else ercWarningCount += count
      if (ercMessages.length < limits.maxWarnings) ercMessages.push(line)
      pushWarningString(line)
      continue
    }

    // Inside ERC section simple check lines: "floating_gate: 2 warnings"
    if (inErcSection) {
      if (/^[-=*]{3,}$/.test(line)) continue
      const ercCount = line.match(/^(\d+)\s+(errors?|warnings?)\b/i)
      if (ercCount) {
        if (/^errors?/i.test(ercCount[2])) ercErrorCount += +ercCount[1]
        else ercWarningCount += +ercCount[1]
        continue
      }
      const ercSimple = line.match(/^([A-Za-z_][\w.$-]*)\s*[:=]\s*(\d+)\s*(warnings?|errors?|results?|violations?)\b(.*)$/i)
      if (ercSimple) {
        const count = +ercSimple[2]
        const desc = ercSimple[4]?.trim() || undefined
        if (/^errors?/i.test(ercSimple[3])) ercErrorCount += count
        if (/^warnings?/i.test(ercSimple[3])) ercWarningCount += count
        if (ercChecks.length < limits.maxWarnings) {
          ercChecks.push({ name: ercSimple[1], count, description: desc })
        }
        if (count > 0) {
          pushWarningString(`ERC ${ercSimple[1]}: ${count}${desc ? ` ${desc}` : ''}`)
        }
        continue
      }
      if (/^[A-Z][A-Z0-9\s/()-]{4,}$/.test(line) && !/\bERC\b/i.test(line)) {
        inErcSection = false
      }
    }

    // General summary mismatch lines (e.g. "Pins: 2 mismatches", "Nets: 1 unmatched net", "Devices: 1 mismatch")
    if (
      /\b(pin|port|net|instance|device|propert(?:y|ies)|parameter)s?\b/i.test(line) &&
      /mismatch|unmatch|incorrect|difference|missing/i.test(line)
    ) {
      const category = classifyLvsCategory(line)
      const numMatch = line.match(/\b(\d+)\b/)
      const count = numMatch ? +numMatch[1] : 1
      if (count === 0) continue
      pushDiscrepancy(
        {
          category,
          title: `${category} mismatch`,
          summary: line,
          count,
        },
        true,
      )
      continue
    }

    // Items listed inside an active INCORRECT/UNMATCHED section
    if (activeSectionCategory) {
      if (/^[-=*]{3,}$/.test(line) || /^(?:Layout\s+Source|None|0)$/i.test(line)) continue
      if (/^[A-Z][A-Z0-9\s/()-]{5,}$/.test(line) && !/^(?:LAYOUT|SOURCE)\b/i.test(line)) {
        activeSectionCategory = null
        continue
      }
      pushDiscrepancy(
        {
          category: activeSectionCategory,
          title: `Unmatched ${activeSectionCategory}`,
          summary: line,
          count: 1,
        },
        true,
      )
    }
  }

  flushDiscrepancy()

  if (!explicitStatusFound) {
    if (fallbackNotCompared) status = 'NOT_COMPARED'
    else if (fallbackIncorrect) status = 'INCORRECT'
    else if (fallbackCorrect) status = 'CORRECT'
  }

  const ercChecksSum = ercChecks.reduce((acc, c) => acc + c.count, 0)
  const totalErcResults = ercTotalFromHeader ?? (ercChecksSum || ercWarningCount + ercErrorCount)

  const lvs: LvsDetails = {
    layoutName,
    sourceName,
    discrepancies,
    totalDiscrepancies,
    discrepanciesTruncated,
    objectCounts,
    mismatchCounts,
    erc: {
      totalResults: totalErcResults,
      warningCount: ercWarningCount,
      errorCount: ercErrorCount,
      checks: ercChecks,
      messages: ercMessages,
    },
  }

  return {
    kind: 'LVS',
    path,
    rules: [],
    status,
    mismatches: mismatchStrings,
    warnings: warningStrings,
    lvs,
    stats: {
      lineCount,
      totalViolations: totalDiscrepancies,
      retainedViolations: discrepancies.length,
      truncated: discrepanciesTruncated,
      parseMs: Math.max(0, Math.round((Date.now() - startMs) * 100) / 100),
    },
  }
}

function parseCapToFf(valueStr: string, unit: string): number | undefined {
  const num = Number(valueStr)
  if (!Number.isFinite(num)) return undefined
  switch (unit.toLowerCase()) {
    case 'af': return num * 1e-3
    case 'ff': return num
    case 'pf': return num * 1e3
    case 'nf': return num * 1e6
    case 'uf': return num * 1e9
    case 'mf': return num * 1e12
    case 'f': return num * 1e15
    default: return undefined
  }
}

function parseResToOhm(valueStr: string, unit: string): number | undefined {
  const num = Number(valueStr)
  if (!Number.isFinite(num)) return undefined
  switch (unit.toLowerCase()) {
    case 'uohm':
    case 'uohms': return num * 1e-6
    case 'mohm':
    case 'mohms': return unit.startsWith('M') ? num * 1e6 : num * 1e-3
    case 'ohm':
    case 'ohms':
    case 'ω': return num
    case 'kohm':
    case 'kohms': return num * 1e3
    case 'gohm':
    case 'gohms': return num * 1e9
    default: return undefined
  }
}

const CAP_TOKEN_RE = /(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*(aF|fF|pF|nF|uF|mF|F)\b/i
const RES_TOKEN_RE = /(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*(uOhms?|mOhms?|kOhms?|MOhms?|GOhms?|Ohms?|Ω)\b/i

function parsePexReport(
  text: string,
  path: string,
  limits: ParseLimits,
  startMs: number,
): Report {
  const src = normalizeLineEndingsIfMacOnly(text)
  const totals: PexTotals = {}
  const nets: PexNetSummary[] = []
  const warnings: string[] = []
  const warningSeen = new Set<string>()

  let cellName: string | undefined
  let extractionMode: string | undefined
  let totalNetsParsed = 0
  let netsTruncated = false
  let inNetTable = false
  let tableCols: string[] = []

  const addNet = (net: PexNetSummary) => {
    totalNetsParsed++
    nets.push(net)
    if (nets.length >= limits.maxPexNets * 2) {
      nets.sort((a, b) => (b.totalCapFf ?? -1) - (a.totalCapFf ?? -1))
      nets.length = limits.maxPexNets
      netsTruncated = true
    }
  }

  let lineCount = 0
  let pos = 0
  const len = src.length
  while (pos <= len) {
    const end = src.indexOf('\n', pos)
    const lineEnd = end === -1 ? len : end
    const line = sliceTrimmed(src, pos, lineEnd)
    lineCount++
    pos = end === -1 ? len + 1 : end + 1

    if (!line) continue

    if (/^(?:PEX\s+)?(?:WARNING|ERROR)\b/i.test(line)) {
      if (!warningSeen.has(line) && warnings.length < limits.maxWarnings) {
        warningSeen.add(line)
        warnings.push(line)
      }
      continue
    }

    // Metadata
    const cellMatch = line.match(/^(?:TOP\s+CELL|LAYOUT\s+(?:CELL\s+)?NAME|LAYOUT\s+PRIMARY|CELL\s+NAME|DESIGN)\s*[:=]\s*(.+)$/i)
    if (cellMatch && !cellName) {
      cellName = cellMatch[1].trim().replace(/^["']|["']$/g, '')
      continue
    }
    const modeMatch = line.match(/^(?:EXTRACTION\s+(?:MODE|TYPE)|PEX\s+MODE|PARASITIC\s+MODE)\s*[:=]\s*(.+)$/i)
    if (modeMatch && !extractionMode) {
      extractionMode = modeMatch[1].trim()
      continue
    }

    // Totals (counts)
    const netCountMatch = line.match(/^(?:TOTAL\s+NETS|EXTRACTED\s+NETS|NUMBER\s+OF\s+NETS|NETS\s+EXTRACTED)\s*[:=]\s*(\d+)\b/i)
    if (netCountMatch) {
      totals.nets = +netCountMatch[1]
      continue
    }
    const resCountMatch = line.match(/^(?:TOTAL\s+RESISTORS|EXTRACTED\s+RESISTORS|PARASITIC\s+RESISTORS|NUMBER\s+OF\s+RESISTORS)\s*[:=]\s*(\d+)\b/i)
    if (resCountMatch) {
      totals.resistors = +resCountMatch[1]
      continue
    }
    const ccCountMatch = line.match(/^(?:TOTAL\s+COUPLING\s+CAPACITORS|COUPLING\s+CAPACITORS|EXTRACTED\s+COUPLING\s+CAPACITORS)\s*[:=]\s*(\d+)\b/i)
    if (ccCountMatch) {
      totals.couplingCapacitors = +ccCountMatch[1]
      continue
    }
    const capCountMatch = line.match(/^(?:TOTAL\s+CAPACITORS|EXTRACTED\s+CAPACITORS|PARASITIC\s+CAPACITORS|NUMBER\s+OF\s+CAPACITORS)\s*[:=]\s*(\d+)\b/i)
    if (capCountMatch) {
      totals.capacitors = +capCountMatch[1]
      continue
    }

    // Totals (electrical values)
    const totalResMatch = line.match(/^TOTAL\s+(?:PARASITIC\s+)?RESISTANCE\s*[:=]\s*(.+)$/i)
    if (totalResMatch) {
      const m = totalResMatch[1].match(RES_TOKEN_RE)
      totals.totalResistance = m ? `${m[1]} ${m[2]}` : totalResMatch[1].trim()
      if (m) totals.totalResistanceOhm = parseResToOhm(m[1], m[2])
      continue
    }
    const totalCcMatch = line.match(/^TOTAL\s+COUPLING\s+CAPACITANCE\s*[:=]\s*(.+)$/i)
    if (totalCcMatch) {
      const m = totalCcMatch[1].match(CAP_TOKEN_RE)
      totals.totalCouplingCapacitance = m ? `${m[1]} ${m[2]}` : totalCcMatch[1].trim()
      if (m) totals.totalCouplingCapacitanceFf = parseCapToFf(m[1], m[2])
      continue
    }
    const totalCapMatch = line.match(/^TOTAL\s+(?:PARASITIC\s+)?CAPACITANCE\s*[:=]\s*(.+)$/i)
    if (totalCapMatch) {
      const m = totalCapMatch[1].match(CAP_TOKEN_RE)
      totals.totalCapacitance = m ? `${m[1]} ${m[2]}` : totalCapMatch[1].trim()
      if (m) totals.totalCapacitanceFf = parseCapToFf(m[1], m[2])
      continue
    }

    // Per-net inline format: "NET: clk_main Ctotal = 84.5 fF Cc = 31.2 fF Cg = 53.3 fF Rtotal = 120.4 ohm"
    const inlineNet = line.match(/^NET\s*[:=]?\s*(\S+?)(?::|\s)\s*(.+)$/i)
    if (inlineNet && (CAP_TOKEN_RE.test(inlineNet[2]) || RES_TOKEN_RE.test(inlineNet[2]))) {
      const rest = inlineNet[2]
      const entry: PexNetSummary = { name: inlineNet[1] }
      const ctot = rest.match(/(?:Ctotal|Total\s*Cap|C)\s*=\s*(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*(aF|fF|pF|nF|uF|mF|F)\b/i)
      if (ctot) {
        entry.totalCap = `${ctot[1]} ${ctot[2]}`
        entry.totalCapFf = parseCapToFf(ctot[1], ctot[2])
      }
      const cc = rest.match(/(?:Cc|CC|Coupling\s*Cap)\s*=\s*(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*(aF|fF|pF|nF|uF|mF|F)\b/i)
      if (cc) {
        entry.couplingCap = `${cc[1]} ${cc[2]}`
        entry.couplingCapFf = parseCapToFf(cc[1], cc[2])
      }
      const cg = rest.match(/(?:Cg|CG|Ground\s*Cap)\s*=\s*(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*(aF|fF|pF|nF|uF|mF|F)\b/i)
      if (cg) {
        entry.groundCap = `${cg[1]} ${cg[2]}`
        entry.groundCapFf = parseCapToFf(cg[1], cg[2])
      }
      const rtot = rest.match(/(?:Rtotal|Total\s*Res|R)\s*=\s*(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*(uOhms?|mOhms?|kOhms?|MOhms?|GOhms?|Ohms?|Ω)\b/i)
      if (rtot) {
        entry.totalRes = `${rtot[1]} ${rtot[2]}`
        entry.totalResOhm = parseResToOhm(rtot[1], rtot[2])
      }
      const rcCounts = rest.match(/\((\d+)\s*R\s*,\s*(\d+)\s*C\)/i)
      if (rcCounts) {
        entry.resistorCount = +rcCounts[1]
        entry.capacitorCount = +rcCounts[2]
      }
      if (entry.totalCap !== undefined || entry.totalRes !== undefined || entry.couplingCap !== undefined || entry.groundCap !== undefined) {
        addNet(entry)
        continue
      }
    }

    // Net table header detection
    if (/^NET\s+NAME\b/i.test(line) && /(?:CAP|RES)/i.test(line)) {
      inNetTable = true
      tableCols = line
        .split(/\s{2,}|\t+/)
        .map(h => h.trim().toLowerCase())
      continue
    }

    if (inNetTable) {
      if (/^[-=*]{3,}$/.test(line)) continue
      if (/^(?:SUMMARY|END|TOTAL\s+CPU|LAYER\s+SUMMARY)/i.test(line)) {
        inNetTable = false
        continue
      }
      // Parse row by separating net name + electrical tokens + trailing integer counts
      const parts = line.split(/\s{2,}|\t+/)
      if (parts.length >= 2 && tableCols.length >= 2 && parts.length === tableCols.length) {
        const entry: PexNetSummary = { name: parts[0].trim() }
        for (let i = 1; i < parts.length; i++) {
          const col = tableCols[i]
          const val = parts[i].trim()
          if (col.includes('coupling') || col === 'cc') {
            const m = val.match(CAP_TOKEN_RE)
            entry.couplingCap = m ? `${m[1]} ${m[2]}` : val
            if (m) entry.couplingCapFf = parseCapToFf(m[1], m[2])
          } else if (col.includes('ground') || col === 'cg') {
            const m = val.match(CAP_TOKEN_RE)
            entry.groundCap = m ? `${m[1]} ${m[2]}` : val
            if (m) entry.groundCapFf = parseCapToFf(m[1], m[2])
          } else if (col.includes('cap') && !col.includes('capacitors')) {
            const m = val.match(CAP_TOKEN_RE)
            entry.totalCap = m ? `${m[1]} ${m[2]}` : val
            if (m) entry.totalCapFf = parseCapToFf(m[1], m[2])
          } else if (col.includes('res') && !col.includes('resistors')) {
            const m = val.match(RES_TOKEN_RE)
            entry.totalRes = m ? `${m[1]} ${m[2]}` : val
            if (m) entry.totalResOhm = parseResToOhm(m[1], m[2])
          } else if (col.includes('resistors') || col === 'r count') {
            const n = Number(val)
            if (Number.isFinite(n)) entry.resistorCount = n
          } else if (col.includes('capacitors') || col === 'c count') {
            const n = Number(val)
            if (Number.isFinite(n)) entry.capacitorCount = n
          }
        }
        if (entry.name && (entry.totalCap || entry.totalRes || entry.couplingCap)) {
          addNet(entry)
          continue
        }
      }
      // Fallback whitespace-tolerant row parsing inside net table
      const nameMatch = line.match(/^(\S+)\s+(.+)$/)
      if (nameMatch) {
        const rest = nameMatch[2]
        const caps = [...rest.matchAll(new RegExp(CAP_TOKEN_RE.source, 'gi'))]
        const ress = [...rest.matchAll(new RegExp(RES_TOKEN_RE.source, 'gi'))]
        if (caps.length || ress.length) {
          const entry: PexNetSummary = { name: nameMatch[1] }
          if (caps[0]) {
            entry.totalCap = `${caps[0][1]} ${caps[0][2]}`
            entry.totalCapFf = parseCapToFf(caps[0][1], caps[0][2])
          }
          if (caps[1]) {
            entry.couplingCap = `${caps[1][1]} ${caps[1][2]}`
            entry.couplingCapFf = parseCapToFf(caps[1][1], caps[1][2])
          }
          if (caps[2]) {
            entry.groundCap = `${caps[2][1]} ${caps[2][2]}`
            entry.groundCapFf = parseCapToFf(caps[2][1], caps[2][2])
          }
          if (ress[0]) {
            entry.totalRes = `${ress[0][1]} ${ress[0][2]}`
            entry.totalResOhm = parseResToOhm(ress[0][1], ress[0][2])
          }
          const trailingNums = rest.match(/(\d+)\s+(\d+)\s*$/)
          if (trailingNums) {
            entry.resistorCount = +trailingNums[1]
            entry.capacitorCount = +trailingNums[2]
          }
          addNet(entry)
          continue
        }
      }
    }
  }

  if (nets.length > limits.maxPexNets) {
    nets.sort((a, b) => (b.totalCapFf ?? -1) - (a.totalCapFf ?? -1))
    nets.length = limits.maxPexNets
    netsTruncated = true
  } else {
    nets.sort((a, b) => (b.totalCapFf ?? -1) - (a.totalCapFf ?? -1))
  }

  if (totals.nets === undefined && totalNetsParsed > 0) {
    totals.nets = totalNetsParsed
  }

  const pex: PexDetails = {
    cellName,
    extractionMode,
    totals,
    nets,
    totalNetsParsed,
    netsTruncated,
  }

  return {
    kind: 'PEX',
    path,
    rules: [],
    status: 'UNKNOWN',
    mismatches: [],
    warnings,
    pex,
    stats: {
      lineCount,
      totalViolations: totalNetsParsed,
      retainedViolations: nets.length,
      truncated: netsTruncated,
      parseMs: Math.max(0, Math.round((Date.now() - startMs) * 100) / 100),
    },
  }
}

function parseDrcReport(
  text: string,
  path: string,
  limits: ParseLimits,
  startMs: number,
): Report {
  const src = normalizeLineEndingsIfMacOnly(text)
  const rules: Rule[] = []

  let rule: Rule | undefined
  let ruleMinX = Infinity
  let ruleMinY = Infinity
  let ruleMaxX = -Infinity
  let ruleMaxY = -Infinity
  let ruleHasCoords = false

  let violation: Violation | undefined
  let contextLines: string[] = []
  let vMinX = Infinity
  let vMinY = Infinity
  let vMaxX = -Infinity
  let vMaxY = -Infinity
  let vHasCoords = false

  let remaining = 0
  let totalViolations = 0
  let retainedViolations = 0
  let truncated = false
  let lineCount = 0

  const finishViolation = () => {
    if (violation) {
      if (vHasCoords) {
        violation.bbox = [vMinX, vMinY, vMaxX, vMaxY]
      }
      if (violation.pointsTruncated) {
        const omitted = violation.pointCount - violation.points.length
        contextLines.push(`... (${omitted} more points omitted)`)
      }
      violation.context = contextLines.join('\n')
    }
    violation = undefined
    contextLines = []
    vMinX = Infinity
    vMinY = Infinity
    vMaxX = -Infinity
    vMaxY = -Infinity
    vHasCoords = false
  }

  const finishRule = () => {
    finishViolation()
    if (rule && ruleHasCoords) {
      rule.bbox = [ruleMinX, ruleMinY, ruleMaxX, ruleMaxY]
    }
    ruleMinX = Infinity
    ruleMinY = Infinity
    ruleMaxX = -Infinity
    ruleMaxY = -Infinity
    ruleHasCoords = false
  }

  const startRule = (name: string, count: number, description: string) => {
    finishRule()
    rule = {
      name,
      description,
      count,
      parsedViolations: 0,
      truncatedViolations: 0,
      bbox: null,
      violations: [],
    }
    rules.push(rule)
    remaining = 0
  }

  const addCoord = (x: number, y: number) => {
    if (x < vMinX) vMinX = x
    if (y < vMinY) vMinY = y
    if (x > vMaxX) vMaxX = x
    if (y > vMaxY) vMaxY = y
    vHasCoords = true

    if (x < ruleMinX) ruleMinX = x
    if (y < ruleMinY) ruleMinY = y
    if (x > ruleMaxX) ruleMaxX = x
    if (y > ruleMaxY) ruleMaxY = y
    ruleHasCoords = true
  }

  let pos = 0
  const len = src.length
  while (pos <= len) {
    const end = src.indexOf('\n', pos)
    const lineEnd = end === -1 ? len : end
    const line = sliceTrimmed(src, pos, lineEnd)
    lineCount++
    pos = end === -1 ? len + 1 : end + 1

    if (!line) continue

    // Fast path: coordinate lines inside a polygon/edge violation record
    if (remaining > 0 && rule) {
      const coords = parseCoordinateLine(line)
      if (coords) {
        if (coords.length === 2) {
          addCoord(coords[0], coords[1])
          if (violation) {
            violation.pointCount++
            if (violation.points.length < limits.maxPointsPerViolation) {
              violation.points.push([coords[0], coords[1]])
              contextLines.push(line)
            } else {
              violation.pointsTruncated = true
            }
          }
        } else {
          addCoord(coords[0], coords[1])
          addCoord(coords[2], coords[3])
          if (violation) {
            violation.pointCount += 2
            if (violation.points.length + 2 <= limits.maxPointsPerViolation) {
              violation.points.push([coords[0], coords[1]], [coords[2], coords[3]])
              contextLines.push(line)
            } else {
              violation.pointsTruncated = true
            }
          }
        }
        remaining--
        continue
      }
      // Unexpected non-coordinate line: reset remaining so header/shape matching can proceed
      remaining = 0
    }

    const firstChar = line.charCodeAt(0)

    // Shape record fast check: starts with 'p ' or 'e ' (case-insensitive)
    if (
      rule &&
      (firstChar === 112 || firstChar === 80 || firstChar === 101 || firstChar === 69) &&
      line.length >= 5 &&
      line.charCodeAt(1) <= 32
    ) {
      const shape = line.match(/^([pe])\s+(\d+)\s+(\d+)(?:\s+.*)?$/i)
      if (shape) {
        finishViolation()
        rule.parsedViolations++
        totalViolations++
        remaining = +shape[3]
        if (
          rule.violations.length < limits.maxViolationsPerRule &&
          retainedViolations < limits.maxTotalViolations
        ) {
          const kind = shape[1].toLowerCase() as 'p' | 'e'
          violation = {
            id: shape[2],
            kind,
            points: [],
            pointCount: 0,
            pointsTruncated: false,
            bbox: null,
            context: '',
          }
          contextLines = [`${rule.name} ${line}`]
          rule.violations.push(violation)
          retainedViolations++
        } else {
          rule.truncatedViolations++
          truncated = true
        }
        continue
      }
    }

    // Rule description comment line: "@ ..."
    if (firstChar === 64 && rule) {
      const descPart = line.slice(1).trim()
      if (descPart && rule.description.length < 500) {
        rule.description += (rule.description ? ' ' : '') + descPart
      }
      continue
    }

    // Calibre DRC summary: "RULECHECK M1.SPACE ..... TOTAL Result Count = 42 (42)"
    if ((firstChar === 82 || firstChar === 114) && /^RULECHECK\s+/i.test(line)) {
      const rc = line.match(/^RULECHECK\s+(\S+)\s+\.*\s*TOTAL\s+Result\s+Count\s*=\s*(\d+)(?:\s*\(\d+\))?(?:\s+(.*))?$/i)
      if (rc) {
        startRule(rc[1], +rc[2], rc[3]?.trim() ?? '')
        continue
      }
    }

    // Calibre ASCII databases commonly put the rule name on its own line followed by "count original-count timestamp".
    if (/^[A-Za-z_][\w.$-]*$/.test(line) && pos <= len) {
      const nextEnd = src.indexOf('\n', pos)
      const nextLineEnd = nextEnd === -1 ? len : nextEnd
      const nextLine = sliceTrimmed(src, pos, nextLineEnd)
      const next = nextLine.match(/^(\d+)\s+(\d+)(?:\s+.*)?$/)
      if (next) {
        startRule(line, +next[1], '')
        lineCount++
        pos = nextEnd === -1 ? len + 1 : nextEnd + 1
        continue
      }
    }

    // Simple count summary: "RULE M1.SPACE: 5 violations spacing"
    const summary = line.match(/^(?:RULE\s+)?([\w.$-]+)\s*(?::|\s{2,})\s*(\d+)\s*(?:violations?|results?)\b(.*)$/i)
    if (summary) {
      startRule(summary[1], +summary[2], summary[3].trim())
      continue
    }

    // Standard single-line ASCII results header: "M1.SPACE 2 2 2026"
    const header = line.match(/^(\S+)\s+(\d+)\s+(\d+)(?:\s+.*)?$/)
    if (header && !/^[pe]$/i.test(header[1]) && !/^\d/.test(header[1])) {
      startRule(header[1], +header[2], '')
      continue
    }
  }

  finishRule()

  return {
    kind: 'DRC',
    path,
    rules,
    status: 'UNKNOWN',
    mismatches: [],
    warnings: [],
    stats: {
      lineCount,
      totalViolations,
      retainedViolations,
      truncated,
      parseMs: Math.max(0, Math.round((Date.now() - startMs) * 100) / 100),
    },
  }
}

/** Parse Calibre ASCII DRC, LVS, and PEX reports with bounded memory. */
export function parseReport(text: string, path = '', options?: ParseOptions): Report {
  const startMs = Date.now()
  const limits = {
    maxViolationsPerRule: options?.maxViolationsPerRule ?? DEFAULT_PARSE_LIMITS.maxViolationsPerRule,
    maxTotalViolations: options?.maxTotalViolations ?? DEFAULT_PARSE_LIMITS.maxTotalViolations,
    maxPointsPerViolation: options?.maxPointsPerViolation ?? DEFAULT_PARSE_LIMITS.maxPointsPerViolation,
    maxLvsDiscrepancies: options?.maxLvsDiscrepancies ?? DEFAULT_PARSE_LIMITS.maxLvsDiscrepancies,
    maxPexNets: options?.maxPexNets ?? DEFAULT_PARSE_LIMITS.maxPexNets,
    maxWarnings: options?.maxWarnings ?? DEFAULT_PARSE_LIMITS.maxWarnings,
  }

  const kind = detectReportKind(text, path)
  if (kind === 'LVS') return parseLvsReport(text, path, limits, startMs)
  if (kind === 'PEX') return parsePexReport(text, path, limits, startMs)
  return parseDrcReport(text, path, limits, startMs)
}
