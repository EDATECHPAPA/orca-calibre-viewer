import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
test('scans and displays errors', async () => {
  const view = await mount(panel, { host: mockHost({ requests: { 'reports.scan': () => ({ reports: [], errors: ['No workspace'], truncated: false }) } }) })
  await view.press({ text: 'Scan reports' })
  assert.equal(view.find({ text: 'No workspace' })?.text, 'No workspace')
  assert.deepEqual(view.errors, [])
  await view.unmount()
})
