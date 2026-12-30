import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './main'

function fixtureHost() {
  return mockHost({
    capabilities: ['workspace:read'],
    results: {
      'workspace.readContext': { workspaceId: 'w', branch: 'main', displayName: 'test', terminals: [] },
      'workspace.list': {
        workspaces: [{ id: 'w', kind: 'folder', name: 'test', path: process.cwd(), branch: null, hostId: 'local' }],
        truncated: false,
      },
    },
  })
}

test('reports missing workspace', async () => {
  const worker = await mountWorker(main, { host: mockHost() })
  const result = await worker.request('reports.scan', { path: '' })
  assert.equal(result.reports.length, 0)
  assert.equal(result.errors.length, 1)
  await worker.deactivate()
})

test('scans a workspace fixture and rejects paths outside it', async () => {
  const worker = await mountWorker(main, { host: fixtureHost() })
  const result = await worker.request('reports.scan', { path: 'tests/fixtures/chip.drc.results' })
  assert.equal(result.reports[0].rules[0].count, 2)
  assert.deepEqual(result.reports[0].rules[0].violations[0].bbox, [10, 20, 30, 40])
  const outside = await worker.request('reports.scan', { path: '/tmp' })
  assert.equal(outside.reports.length, 0)
  assert.equal(outside.errors.length, 1)
  await worker.deactivate()
})

test('auto-discovers DRC, detailed LVS, and PEX fixtures in workspace', async () => {
  const worker = await mountWorker(main, { host: fixtureHost() })
  const result = await worker.request('reports.scan', { path: '' })
  assert.equal(result.errors.length, 0)
  const kinds = new Set(result.reports.map(r => r.kind))
  assert.ok(kinds.has('DRC'), 'expected DRC report')
  assert.ok(kinds.has('LVS'), 'expected LVS report')
  assert.ok(kinds.has('PEX'), 'expected PEX report')

  const detailedLvs = result.reports.find(r => r.path.endsWith('soc_detailed.lvs.report'))
  assert.ok(detailedLvs?.lvs)
  assert.equal(detailedLvs.status, 'INCORRECT')
  assert.equal(detailedLvs.lvs.erc.totalResults, 5)
  assert.ok(detailedLvs.lvs.discrepancies.length >= 4)

  const pex = result.reports.find(r => r.path.endsWith('chip.pex.report'))
  assert.ok(pex?.pex)
  assert.equal(pex.pex.cellName, 'pll_core')
  assert.equal(pex.pex.extractionMode, 'R+C+CC')
  assert.equal(pex.pex.nets.length, 4)

  await worker.deactivate()
})
