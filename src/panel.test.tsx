import { assert, mockHost, mount, test } from 'orca/testing'
import { parseReport } from './parser'
import * as panel from './panel'

test('scans and displays errors', async () => {
  const view = await mount(panel, {
    host: mockHost({
      requests: { 'reports.scan': () => ({ reports: [], errors: ['No workspace'], truncated: false }) },
    }),
  })
  await view.press({ text: 'Scan reports' })
  assert.equal(view.find({ text: 'No workspace' })?.text, 'No workspace')
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  await view.unmount()
})

test('renders DRC, LVS, and PEX views cleanly and filters by report type', async () => {
  const drc = parseReport('M1.SPACE 2 2 2026\n@ spacing\np 1 2\n0 0\n10 20\n', 'chip.drc.results')
  const lvs = parseReport(
    [
      'CALIBRE LVS REPORT',
      'LAYOUT NAME: top_lay',
      'SOURCE NAME: top_src',
      'NETLIST COMPARISON: INCORRECT',
      'DISCREPANCY #1 DIFFERENT NETS',
      'Layout Net: n1',
      'Source Net: n2',
      'ERC WARNING: floating gate',
      ...Array.from({ length: 250 }, (_, i) => `DISCREPANCY #${i + 2} DIFFERENT NETS\n`),
    ].join('\n'),
    'chip.lvs.report',
  )
  const pex = parseReport(
    [
      'CALIBRE PEX REPORT',
      'TOP CELL: pll',
      'EXTRACTION MODE: R+C+CC',
      'Total Nets: 2',
      'Total Capacitance: 1.5 pF',
      'NET: clk Ctotal = 1.2 pF Rtotal = 40 Ohm',
    ].join('\n'),
    'chip.pex.report',
  )

  const view = await mount(panel, {
    host: mockHost({
      requests: { 'reports.scan': () => ({ reports: [drc, lvs, pex], errors: [], truncated: false }) },
    }),
  })
  await view.press({ text: 'Scan reports' })
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.ok(view.find({ label: 'DRC rules for chip.drc.results' }))
  assert.ok(view.find({ label: 'LVS discrepancies for chip.lvs.report' }))
  assert.ok(view.findAll({ type: 'Callout' }).some(node => node.props.title === 'Discrepancies truncated'))
  assert.ok(view.find({ label: 'PEX net parasitics for chip.pex.report' }))

  await view.select({ label: 'Report type' }, 'PEX')
  assert.equal(view.find({ label: 'DRC rules for chip.drc.results' }), null)
  assert.ok(view.find({ label: 'PEX net parasitics for chip.pex.report' }))

  await view.unmount()
})

test('renders large DRC report with bounded CodeView count and pagination', async () => {
  const lines = ['TOP 1000']
  for (let r = 0; r < 10; r++) {
    lines.push(`M1.R${r}`, '120 120 2026', `@ Rule ${r}`)
    for (let v = 0; v < 120; v++) {
      lines.push(`p ${v + 1} 2`, `${v} ${r}`, `${v + 5} ${r + 5}`)
    }
  }
  const largeDrc = parseReport(lines.join('\n'), 'huge.drc.results')

  const view = await mount(panel, {
    host: mockHost({
      requests: { 'reports.scan': () => ({ reports: [largeDrc], errors: [], truncated: false }) },
    }),
  })
  const t0 = Date.now()
  await view.press({ text: 'Scan reports' })
  const renderMs = Date.now() - t0

  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  // Must mount only the first page (20) of the active rule, not all 1,200 violations!
  assert.equal(view.findAll({ type: 'CodeView' }).length, 20)
  assert.ok(renderMs < 2000, `Expected fast panel render < 2000ms, got ${renderMs}ms`)

  await view.press({ text: 'Show more violations' })
  assert.equal(view.findAll({ type: 'CodeView' }).length, 40)

  // Switch active rule in table
  const table = view.find({ label: 'DRC rules for huge.drc.results' })
  assert.ok(table)
  await view.selectRows(table, ['M1.R1::1'])
  assert.ok(view.find({ text: 'M1.R1 (120 violations)' }))
  assert.equal(view.findAll({ type: 'CodeView' }).length, 20)

  await view.unmount()
})
