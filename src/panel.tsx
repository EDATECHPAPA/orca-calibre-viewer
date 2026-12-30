import { atom, Button, CodeView, Heading, Input, Select, Stack, Text, plugin, read, set } from 'orca'
import type { ScanResult } from './protocol'
const path = atom('')
const filter = atom('')
const status = atom('all')
const result = atom<ScanResult | null>(null)
const busy = atom(false)
async function scan() {
  set(busy, true)
  try { set(result, await plugin.request('reports.scan', { path: read(path) })) }
  catch (e) { set(result, { reports: [], errors: [String(e)], truncated: false }) }
  finally { set(busy, false) }
}
export default function Panel() {
  const data = read(result), query = read(filter).toLowerCase(), selected = read(status)
  return <Stack gap="md">
    <Heading>Calibre Viewer</Heading>
    <Input label="Report path (relative to workspace)" value={read(path)} onChange={v => set(path, v)} placeholder="Leave blank to scan workspace" />
    <Button onPress={scan} disabled={read(busy)}>{read(busy) ? 'Scanning…' : 'Scan reports'}</Button>
    <Input label="Filter rules" value={read(filter)} onChange={v => set(filter, v)} />
    <Select label="LVS status" value={selected} onChange={v => set(status, v)} options={[{value:'all',label:'All'}, {value:'CORRECT',label:'Correct'}, {value:'INCORRECT',label:'Incorrect'}, {value:'UNKNOWN',label:'Unknown'}]} />
    {data?.errors.map(e => <Text key={e}>{e}</Text>)}
    {data?.truncated && <Text>Scan limit reached; select a narrower path.</Text>}
    {data && !data.reports.length && <Text>No supported reports found.</Text>}
    {data?.reports.filter(r => r.kind === 'DRC' || selected === 'all' || r.status === selected).map(r => <Stack key={r.path} gap="sm">
      <Heading>{r.path} ({r.kind})</Heading>
      {r.kind === 'LVS' && <Text>Status: {r.status}</Text>}
      {r.mismatches.map((m, i) => <Text key={i}>{m}</Text>)}
      {r.warnings.map((m, i) => <Text key={i}>{m}</Text>)}
      {r.rules.filter(rule => `${rule.name} ${rule.description}`.toLowerCase().includes(query)).map(rule => <Stack key={rule.name} gap="xs">
        <Text>{rule.name}: {rule.count} violations {rule.description}</Text>
        {rule.violations.slice(0, 50).map((v, i) => <CodeView key={i} label={`Violation ${v.id}`} code={v.context} wrap />)}
        {rule.violations.length > 50 && <Text>Showing first 50 violations.</Text>}
      </Stack>)}
    </Stack>)}
  </Stack>
}
