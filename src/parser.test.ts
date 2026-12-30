import { assert, test } from 'orca/testing'
import { parseReport } from './parser'
test('parses DRC geometry and descriptions', () => {
  const r = parseReport('M1.SPACE 2 2 2026\n@ spacing\np 1 3\n-1 2\n4 2\n4 8\n')
  assert.equal(r.rules[0].count, 2)
  assert.equal(r.rules[0].description, 'spacing')
  assert.deepEqual(r.rules[0].violations[0].bbox, [-1, 2, 4, 8])
})
test('parses LVS without mistaking INCORRECT for CORRECT', () => {
  const r = parseReport('LVS INCORRECT\nPins: 2 mismatches\nERC WARNING: floating gate')
  assert.equal(r.status, 'INCORRECT'); assert.equal(r.mismatches.length, 1); assert.equal(r.warnings.length, 1)
})
test('handles separate rule headers and CRLF', () => {
  const r = parseReport('M2.WIDTH\r\n1 1 2026\r\n@ narrow\r\np 7 2\r\n1 2\r\n5 6\r\n')
  assert.equal(r.rules[0].name, 'M2.WIDTH')
  assert.deepEqual(r.rules[0].violations[0].bbox, [1, 2, 5, 6])
})
test('handles correct and unknown LVS status', () => {
  assert.equal(parseReport('LVS: CORRECT').status, 'CORRECT')
  assert.equal(parseReport('LVS report').status, 'UNKNOWN')
})
