import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './main'
test('reports missing workspace', async () => {
  const worker = await mountWorker(main, { host: mockHost() })
  const result = await worker.request('reports.scan', { path: '' })
  assert.equal(result.reports.length, 0)
  assert.equal(result.errors.length, 1)
  await worker.deactivate()
})
test('scans a workspace fixture and rejects paths outside it', async () => {
  const host = mockHost({ capabilities: ['workspace:read'], results: {
    'workspace.readContext': { workspaceId: 'w', branch: 'main', displayName: 'test', terminals: [] },
    'workspace.list': { workspaces: [{ id: 'w', kind: 'folder', name: 'test', path: process.cwd(), branch: null, hostId: 'local' }], truncated: false }
  } })
  const worker = await mountWorker(main, { host })
  const result = await worker.request('reports.scan', { path: 'tests/fixtures/chip.drc.results' })
  assert.equal(result.reports[0].rules[0].count, 2)
  assert.deepEqual(result.reports[0].rules[0].violations[0].bbox, [10, 20, 30, 40])
  const outside = await worker.request('reports.scan', { path: '/tmp' })
  assert.equal(outside.reports.length, 0)
  assert.equal(outside.errors.length, 1)
  await worker.deactivate()
})
