import { assert, test } from 'orca/testing'
import { DEFAULT_PARSE_LIMITS, formatBBox, parseReport } from './parser'

test('parses DRC geometry and descriptions', () => {
  const r = parseReport('M1.SPACE 2 2 2026\n@ spacing\np 1 3\n-1 2\n4 2\n4 8\n')
  assert.equal(r.kind, 'DRC')
  assert.equal(r.rules[0].count, 2)
  assert.equal(r.rules[0].description, 'spacing')
  assert.deepEqual(r.rules[0].violations[0].bbox, [-1, 2, 4, 8])
  assert.deepEqual(r.rules[0].bbox, [-1, 2, 4, 8])
  assert.equal(r.rules[0].violations[0].pointCount, 3)
  assert.equal(r.rules[0].violations[0].pointsTruncated, false)
})

test('parses LVS without mistaking INCORRECT for CORRECT', () => {
  const r = parseReport('LVS INCORRECT\nPins: 2 mismatches\nERC WARNING: floating gate')
  assert.equal(r.kind, 'LVS')
  assert.equal(r.status, 'INCORRECT')
  assert.equal(r.mismatches.length, 1)
  assert.equal(r.warnings.length, 1)
})

test('handles separate rule headers and CRLF', () => {
  const r = parseReport('M2.WIDTH\r\n1 1 2026\r\n@ narrow\r\np 7 2\r\n1 2\r\n5 6\r\n')
  assert.equal(r.rules[0].name, 'M2.WIDTH')
  assert.deepEqual(r.rules[0].violations[0].bbox, [1, 2, 5, 6])
})

test('handles correct, not compared, and unknown LVS status', () => {
  assert.equal(parseReport('LVS: CORRECT').status, 'CORRECT')
  assert.equal(parseReport('LVS report').status, 'UNKNOWN')
  assert.equal(
    parseReport('OVERALL COMPARISON RESULTS\n#   NOT COMPARED   #\n').status,
    'NOT_COMPARED',
  )
  // Zero incorrect mentions must not flip a CORRECT report to INCORRECT
  const clean = parseReport(
    'OVERALL COMPARISON RESULTS\n#   CORRECT   #\n0 INCORRECT NETS\n',
  )
  assert.equal(clean.status, 'CORRECT')
})

test('does not misclassify DRC report with word correct in description as LVS', () => {
  const r = parseReport('M1.ENCL 1 1 2026\n@ Ensure correct via enclosure\np 1 2\n0 0\n10 10\n')
  assert.equal(r.kind, 'DRC')
  assert.equal(r.rules.length, 1)
  assert.deepEqual(r.rules[0].violations[0].bbox, [0, 0, 10, 10])
})

test('parses Calibre DRC edge records and RULECHECK summaries', () => {
  const text = [
    'M3.MIN_EDGE',
    '1 1 2026-01-01',
    '@ Minimum edge length',
    'e 10 2',
    '1.5 2.5 10.5 2.5',
    '10.5 2.5 10.5 8.5',
    'RULECHECK M4.DENSITY ......... TOTAL Result Count = 14 (14)',
  ].join('\n')
  const r = parseReport(text, 'block.drc.results')
  assert.equal(r.kind, 'DRC')
  assert.equal(r.rules.length, 2)
  assert.equal(r.rules[0].violations[0].kind, 'e')
  assert.equal(r.rules[0].violations[0].pointCount, 4)
  assert.deepEqual(r.rules[0].violations[0].bbox, [1.5, 2.5, 10.5, 8.5])
  assert.equal(r.rules[1].name, 'M4.DENSITY')
  assert.equal(r.rules[1].count, 14)
})

test('deeply parses Calibre LVS netlist comparison details and ERC summary', () => {
  const reportText = [
    'CALIBRE LVS REPORT',
    'LAYOUT NAME: top_soc_layout',
    'SOURCE NAME: top_soc_schematic',
    'OVERALL COMPARISON RESULTS',
    '##########################',
    '#       INCORRECT        #',
    '##########################',
    'NUMBERS OF OBJECTS',
    '------------------',
    '                Layout    Source         Component Type',
    ' Ports:             12        10    *',
    ' Nets:             150       148    *',
    ' Instances:         42        43    *    MN (4 pins)',
    '                    20        20         MP (4 pins)',
    ' Total Inst:        62        63    *',
    '',
    'DISCREPANCY #1     DIFFERENT NETS',
    '---------------------------------',
    'Layout Net: n_clk_tree (3 pins)',
    'Source Net: clk_buf_out (2 pins)',
    '',
    'DISCREPANCY #2     MISSING INSTANCE',
    'Layout Instance: M12 (MN)',
    'Source Instance: ** missing instance **',
    '',
    'DISCREPANCY #3     INCORRECT PROPERTY',
    'Layout Device: R_TERM1 (RES) R=1.25k',
    'Source Device: R_TERM1 (RES) R=1.00k',
    '',
    'ERC SUMMARY REPORT',
    '------------------',
    'RULECHECK floating_gate ............ TOTAL Result Count = 3 (3)',
    'RULECHECK bad_well_tie ............. TOTAL Result Count = 0 (0)',
    'RULECHECK soft_connect_conflict .... TOTAL Result Count = 2 (2)',
    'TOTAL ERC Results Generated: 5',
    'ERC WARNING: floating gate on M4',
    'ERC ERROR: soft connection conflict on vss_analog',
  ].join('\n')

  const r = parseReport(reportText, 'soc.lvs.report')
  assert.equal(r.kind, 'LVS')
  assert.equal(r.status, 'INCORRECT')
  assert.ok(r.lvs)
  assert.equal(r.lvs.layoutName, 'top_soc_layout')
  assert.equal(r.lvs.sourceName, 'top_soc_schematic')

  // Object counts table includes Ports, Nets, MN, MP, Total Inst
  assert.equal(r.lvs.objectCounts.length, 5)
  assert.equal(r.lvs.objectCounts[0].objectType, 'Ports')
  assert.equal(r.lvs.objectCounts[0].mismatch, true)
  assert.equal(r.lvs.objectCounts[3].component, 'MP (4 pins)')
  assert.equal(r.lvs.objectCounts[3].mismatch, false)

  // Discrepancies include object mismatches + 3 DISCREPANCY blocks
  const disc1 = r.lvs.discrepancies.find(d => d.id === '1')
  assert.ok(disc1)
  assert.equal(disc1.category, 'net')
  assert.equal(disc1.layout, 'n_clk_tree (3 pins)')
  assert.equal(disc1.source, 'clk_buf_out (2 pins)')

  const disc2 = r.lvs.discrepancies.find(d => d.id === '2')
  assert.ok(disc2)
  assert.equal(disc2.category, 'instance')

  const disc3 = r.lvs.discrepancies.find(d => d.id === '3')
  assert.ok(disc3)
  assert.equal(disc3.category, 'property')

  assert.ok(r.lvs.mismatchCounts.nets >= 1)
  assert.ok(r.lvs.mismatchCounts.instances >= 1)
  assert.ok(r.lvs.mismatchCounts.ports >= 1)
  assert.ok(r.lvs.mismatchCounts.properties >= 1)
  assert.ok(r.mismatches.length >= 6)

  // ERC summary
  assert.equal(r.lvs.erc.totalResults, 5)
  assert.equal(r.lvs.erc.warningCount, 1)
  assert.equal(r.lvs.erc.errorCount, 1)
  assert.equal(r.lvs.erc.checks.length, 3)
  // Only nonzero ERC rulechecks + explicit warning/error lines land in warnings
  assert.equal(r.warnings.length, 4)
})

test('parses Calibre PEX parasitic extraction reports (tabular and inline)', () => {
  const tabular = [
    'CALIBRE PEX PARASITIC EXTRACTION REPORT',
    'TOP CELL: pll_core',
    'EXTRACTION MODE: R+C+CC',
    'Total Nets: 420',
    'Total Resistors: 18450',
    'Total Capacitors: 32100',
    'Coupling Capacitors: 14200',
    'Total Resistance: 12.4 kOhm',
    'Total Capacitance: 3.42 pF',
    'Total Coupling Capacitance: 1.18 pF',
    'NET PARASITIC SUMMARY',
    'Net Name            Total Cap     Coupling Cap   Ground Cap    Total Res   Resistors  Capacitors',
    '-----------------------------------------------------------------------------------------------',
    'clk_vco             245.5 fF      98.2 fF        147.3 fF      62.4 Ohm    34         72',
    'vdd_pll             1.85 pF       0.25 pF        1.60 pF       2.1 Ohm     120        310',
    'PEX WARNING: Floating metal fill shapes ignored on M5',
  ].join('\n')

  const r = parseReport(tabular, 'pll.pex.report')
  assert.equal(r.kind, 'PEX')
  assert.ok(r.pex)
  assert.equal(r.pex.cellName, 'pll_core')
  assert.equal(r.pex.extractionMode, 'R+C+CC')
  assert.equal(r.pex.totals.nets, 420)
  assert.equal(r.pex.totals.resistors, 18450)
  assert.equal(r.pex.totals.capacitors, 32100)
  assert.equal(r.pex.totals.couplingCapacitors, 14200)
  assert.equal(r.pex.totals.totalResistanceOhm, 12400)
  assert.equal(r.pex.totals.totalCapacitanceFf, 3420)
  assert.equal(r.pex.totals.totalCouplingCapacitanceFf, 1180)
  assert.equal(r.pex.nets.length, 2)
  // Sorted descending by total capacitance: vdd_pll (1850 fF) > clk_vco (245.5 fF)
  assert.equal(r.pex.nets[0].name, 'vdd_pll')
  assert.equal(r.pex.nets[0].totalCapFf, 1850)
  assert.equal(r.pex.nets[0].resistorCount, 120)
  assert.equal(r.pex.nets[1].name, 'clk_vco')
  assert.equal(r.warnings.length, 1)

  const inline = [
    'CALIBRE xRC SUMMARY',
    'NET: data_bus[0] Ctotal = 84.5 fF Cc = 31.2 fF Cg = 53.3 fF Rtotal = 120.4 ohm (18 R, 34 C)',
    'NET: data_bus[1] Ctotal = 112.0 fF Cc = 42.0 fF Cg = 70.0 fF Rtotal = 95.0 ohm',
  ].join('\n')
  const r2 = parseReport(inline, 'block.xrc.rpt')
  assert.equal(r2.kind, 'PEX')
  assert.ok(r2.pex)
  assert.equal(r2.pex.nets.length, 2)
  assert.equal(r2.pex.nets[0].name, 'data_bus[1]')
  assert.equal(r2.pex.nets[1].resistorCount, 18)
  assert.equal(r2.pex.nets[1].capacitorCount, 34)
})

test('bounds PEX net storage while retaining top capacitance nets', () => {
  const lines = ['CALIBRE PEX REPORT', 'NET PARASITIC SUMMARY', 'Net Name   Total Cap   Total Res']
  for (let i = 1; i <= 1000; i++) {
    lines.push(`net_${i}   ${i}.0 fF   ${i * 0.5} Ohm`)
  }
  const r = parseReport(lines.join('\n'), 'huge.pex.report', { maxPexNets: 50 })
  assert.equal(r.kind, 'PEX')
  assert.ok(r.pex)
  assert.equal(r.pex.totalNetsParsed, 1000)
  assert.equal(r.pex.nets.length, 50)
  assert.equal(r.pex.netsTruncated, true)
  assert.equal(r.pex.nets[0].name, 'net_1000')
  assert.equal(r.pex.nets[49].name, 'net_951')
})

test('handles giant polygon with 10,000 vertices without stack overflow and computes exact bbox', () => {
  const lines = ['M1.AREA', '1 1 2026-01-01', '@ Huge polygon', 'p 1 10000']
  for (let i = 0; i < 10000; i++) {
    const x = i === 7777 ? -999.5 : i
    const y = i === 8888 ? 25000.25 : i * 2
    lines.push(`${x} ${y}`)
  }
  const r = parseReport(lines.join('\n'), 'giant.drc.results')
  assert.equal(r.rules.length, 1)
  const v = r.rules[0].violations[0]
  assert.equal(v.pointCount, 10000)
  assert.equal(v.points.length, DEFAULT_PARSE_LIMITS.maxPointsPerViolation)
  assert.equal(v.pointsTruncated, true)
  assert.deepEqual(v.bbox, [-999.5, 0, 9999, 25000.25])
  assert.equal(formatBBox(v.bbox), '[-999.5, 0, 9999, 25000.25]')
})

test('benchmark: parses large DRC ASCII database (10,000 violations / 40,000 coords) quickly with bounded memory', () => {
  const ruleCount = 20
  const violationsPerRule = 500 // 10,000 total violations, 40,000 coordinate lines
  const chunks: string[] = ['TOP_SOC 1000']
  for (let rIdx = 0; rIdx < ruleCount; rIdx++) {
    chunks.push(`M${(rIdx % 8) + 1}.RULE_${rIdx}`)
    chunks.push(`${violationsPerRule} ${violationsPerRule} 2026-01-01`)
    chunks.push(`@ Synthetic stress rule ${rIdx}`)
    for (let vIdx = 0; vIdx < violationsPerRule; vIdx++) {
      const x0 = rIdx * 1000 + vIdx * 10
      const y0 = vIdx * 5
      chunks.push(`p ${vIdx + 1} 4`)
      chunks.push(`${x0} ${y0}`)
      chunks.push(`${x0 + 4} ${y0}`)
      chunks.push(`${x0 + 4} ${y0 + 3}`)
      chunks.push(`${x0} ${y0 + 3}`)
    }
  }
  const payload = chunks.join('\n')

  const t0 = Date.now()
  const report = parseReport(payload, 'stress.drc.results')
  const elapsedMs = Date.now() - t0

  assert.equal(report.kind, 'DRC')
  assert.equal(report.rules.length, ruleCount)
  assert.equal(report.stats.totalViolations, ruleCount * violationsPerRule)
  assert.equal(report.stats.truncated, true)
  assert.ok(
    report.stats.retainedViolations <= DEFAULT_PARSE_LIMITS.maxTotalViolations,
    `retainedViolations (${report.stats.retainedViolations}) exceeded cap`,
  )
  for (let rIdx = 0; rIdx < ruleCount; rIdx++) {
    const rule = report.rules[rIdx]
    assert.equal(rule.parsedViolations, violationsPerRule)
    assert.ok(rule.violations.length <= DEFAULT_PARSE_LIMITS.maxViolationsPerRule)
    // Verify rule bbox includes the LAST violation (vIdx = 499), even though it was omitted from retained violations!
    const expectedMinX = rIdx * 1000
    const expectedMaxX = rIdx * 1000 + (violationsPerRule - 1) * 10 + 4
    const expectedMaxY = (violationsPerRule - 1) * 5 + 3
    assert.deepEqual(rule.bbox, [expectedMinX, 0, expectedMaxX, expectedMaxY])
  }
  assert.ok(elapsedMs < 2000, `Expected large DRC parse < 2000ms, got ${elapsedMs}ms`)
})


test('preserves zero LVS mismatches and explicit ERC error counts', () => {
  const r = parseReport('LVS CORRECT\nNets: 0 mismatches\nERC SUMMARY\n3 errors\n')
  assert.equal(r.lvs?.mismatchCounts.nets, 0)
  assert.equal(r.lvs?.totalDiscrepancies, 0)
  assert.equal(r.lvs?.erc.errorCount, 3)
})

test('preserves ground capacitance only PEX nets', () => {
  const r = parseReport('PEX REPORT\nNET: ground_only Cg = 5 fF\n')
  assert.equal(r.pex?.nets[0].groundCapFf, 5)
})

test('bounds LVS discrepancies and object rows', () => {
  const lines = ['LVS INCORRECT', 'NUMBERS OF OBJECTS', 'Instances: 1 1']
  for (let i = 0; i < 250; i++) lines.push(`1 1 component_${i}`)
  for (let i = 0; i < 250; i++) lines.push(`DISCREPANCY #${i} DIFFERENT NETS`, '')
  const r = parseReport(lines.join('\n'))
  assert.equal(r.lvs?.objectCounts.length, 200)
  assert.equal(r.lvs?.discrepancies.length, 200)
  assert.equal(r.lvs?.totalDiscrepancies, 250)
  assert.equal(r.lvs?.discrepanciesTruncated, true)
})

test('reads a bounded sample of DRC reports larger than 20 MB', async () => {
  const { mkdtemp, open, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { readReportSample, MAX_SAMPLE_BYTES } = await import('./read-report')
  const dir = await mkdtemp(join(tmpdir(), 'calibre-large-'))
  const path = join(dir, 'large.drc')
  try {
    const file = await open(path, 'w')
    await file.write('M1.SPACE 2 2 2026\np 1 1\n1 2\n')
    await file.truncate(21_000_000)
    await file.close()
    const sample = await readReportSample(path)
    assert.equal(sample.sampled, true)
    assert.ok(Buffer.byteLength(sample.text) <= MAX_SAMPLE_BYTES)
    assert.equal(parseReport(sample.text, path).rules[0].name, 'M1.SPACE')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
