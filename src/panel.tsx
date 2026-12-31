import {
  atom,
  Badge,
  Button,
  Callout,
  Card,
  CodeView,
  Heading,
  Input,
  KeyValue,
  Row,
  Select,
  Stack,
  Table,
  Text,
  plugin,
  read,
  set,
  update,
  type KeyValueItem,
  type TableRow,
  type Tone,
} from 'orca'
import { formatBBox, type Report } from './parser'
import type { ScanResult } from './protocol'

const RULES_PAGE_SIZE = 100
const VIOLATIONS_PAGE_SIZE = 20
const PEX_NETS_PAGE_SIZE = 50
const DISCREPANCIES_PAGE_SIZE = 50
const WARNINGS_RENDER_LIMIT = 50

const path = atom('')
const filter = atom('')
const reportKind = atom('all')
const status = atom('all')
const result = atom<ScanResult | null>(null)
const busy = atom(false)
const selectedRuleByReport = atom<Record<string, string>>({})
const rulesLimitByReport = atom<Record<string, number>>({})
const violationsLimitByRule = atom<Record<string, number>>({})
const pexNetsLimitByReport = atom<Record<string, number>>({})
const discrepanciesLimitByReport = atom<Record<string, number>>({})

async function scan() {
  set(busy, true)
  try {
    const next = await plugin.request('reports.scan', { path: read(path) })
    set(result, next)
    set(selectedRuleByReport, {})
    set(rulesLimitByReport, {})
    set(violationsLimitByRule, {})
    set(pexNetsLimitByReport, {})
    set(discrepanciesLimitByReport, {})
  } catch (e) {
    set(result, { reports: [], errors: [String(e)], truncated: false })
  } finally {
    set(busy, false)
  }
}

function statusTone(s: Report['status']): Tone {
  if (s === 'CORRECT') return 'success'
  if (s === 'INCORRECT') return 'danger'
  if (s === 'NOT_COMPARED') return 'warning'
  return 'neutral'
}

function kindTone(k: Report['kind']): Tone {
  if (k === 'DRC') return 'warning'
  if (k === 'PEX') return 'accent'
  return 'neutral'
}

function renderDrcReport(r: Report, query: string) {
  const filteredRules = r.rules.filter(rule =>
    `${rule.name} ${rule.description}`.toLowerCase().includes(query),
  )
  const rulesLimit = read(rulesLimitByReport)[r.path] ?? RULES_PAGE_SIZE
  const visibleRules = filteredRules.slice(0, rulesLimit)
  const selectedName = read(selectedRuleByReport)[r.path]
  const activeRule =
    filteredRules.find(rule => rule.name === selectedName) ?? filteredRules[0]

  const summaryItems: KeyValueItem[] = [
    { label: 'Rules', value: r.rules.length },
    { label: 'Violations parsed', value: r.stats.totalViolations },
    { label: 'Retained in view', value: r.stats.retainedViolations },
    { label: 'Parse time', value: `${r.stats.parseMs} ms` },
  ]

  const ruleRows: TableRow[] = visibleRules.map((rule, idx) => ({
    key: `${rule.name}::${idx}`,
    cells: {
      name: rule.name,
      count: rule.count,
      retained: rule.violations.length,
      bbox: formatBBox(rule.bbox),
      description: rule.description || '—',
    },
  }))

  const activeIdx = activeRule ? visibleRules.indexOf(activeRule) : -1
  const selectedKeys = activeRule && activeIdx >= 0 ? [`${activeRule.name}::${activeIdx}`] : []
  const ruleKey = activeRule ? `${r.path}::${activeRule.name}` : ''
  const vLimit = ruleKey ? (read(violationsLimitByRule)[ruleKey] ?? VIOLATIONS_PAGE_SIZE) : VIOLATIONS_PAGE_SIZE
  const visibleViolations = activeRule ? activeRule.violations.slice(0, vLimit) : []

  return (
    <Stack gap="sm">
      <KeyValue label="DRC summary" items={summaryItems} />
      {r.stats.inputSampled && (
        <Callout tone="warning" title="Large report sampled">Only the first 10 MB of this file was read. Counts, rules, and bounding boxes may be incomplete.</Callout>
      )}
      {r.stats.truncated && (
        <Callout tone="warning" title="Bounded sample active">
          Parsed {r.stats.totalViolations} violations; retained {r.stats.retainedViolations} in memory for fast rendering. Rule bounding boxes reflect all parsed coordinates.
        </Callout>
      )}
      <Table
        label={`DRC rules for ${r.path}`}
        columns={[
          { key: 'name', label: 'Rule', width: 'md' },
          { key: 'count', label: 'Count', align: 'end', width: 'xs' },
          { key: 'retained', label: 'Sample', align: 'end', width: 'xs', hideBelow: 'sm' },
          { key: 'bbox', label: 'Rule BBox', width: 'md', hideBelow: 'md' },
          { key: 'description', label: 'Description' },
        ]}
        rows={ruleRows}
        selectionMode="single"
        selected={selectedKeys}
        maxHeight="md"
        hasMore={filteredRules.length > visibleRules.length}
        emptyText="No rules match the current filter."
        onSelectionChange={({ keys }) => {
          const picked = keys[0]
          if (!picked) return
          const ruleName = picked.slice(0, picked.lastIndexOf('::'))
          update(selectedRuleByReport, prev => ({ ...prev, [r.path]: ruleName }))
        }}
        onLoadMore={() => {
          update(rulesLimitByReport, prev => ({ ...prev, [r.path]: rulesLimit + RULES_PAGE_SIZE }))
        }}
      />
      {activeRule && (
        <Stack gap="xs">
          <Row gap="sm" align="center" wrap>
            <Heading level={3}>
              {`${activeRule.name} (${activeRule.count} violations)`}
            </Heading>
            {activeRule.bbox && <Badge tone="neutral">BBox {formatBBox(activeRule.bbox)}</Badge>}
            {activeRule.truncatedViolations > 0 && (
              <Badge tone="warning">{activeRule.truncatedViolations} omitted</Badge>
            )}
          </Row>
          {activeRule.description && <Text muted>{activeRule.description}</Text>}
          {visibleViolations.map((v, i) => (
            <CodeView
              key={`${v.id}-${i}`}
              label={`Violation ${v.id}${v.kind ? ` (${v.kind === 'e' ? 'edge' : 'polygon'})` : ''} · bbox ${formatBBox(v.bbox)} · ${v.pointCount} pts`}
              code={v.context}
              maxHeight="sm"
              wrap
            />
          ))}
          {activeRule.violations.length > visibleViolations.length && (
            <Row gap="sm" align="center">
              <Text muted>
                {`Showing ${visibleViolations.length} of ${activeRule.violations.length} retained violations.`}
              </Text>
              <Button
                size="sm"
                variant="outline"
                onPress={() => {
                  update(violationsLimitByRule, prev => ({
                    ...prev,
                    [ruleKey]: vLimit + VIOLATIONS_PAGE_SIZE,
                  }))
                }}
              >
                Show more violations
              </Button>
            </Row>
          )}
        </Stack>
      )}
    </Stack>
  )
}

function renderLvsReport(r: Report, query: string) {
  const lvs = r.lvs
  const summaryItems: KeyValueItem[] = [
    { label: 'Status', value: r.status, tone: statusTone(r.status) },
  ]
  if (lvs?.layoutName) summaryItems.push({ label: 'Layout', value: lvs.layoutName, code: true })
  if (lvs?.sourceName) summaryItems.push({ label: 'Source', value: lvs.sourceName, code: true })
  if (lvs) {
    summaryItems.push(
      {
        label: 'Discrepancies',
        value: lvs.totalDiscrepancies,
        tone: lvs.totalDiscrepancies > 0 ? 'danger' : 'success',
      },
      {
        label: 'Breakdown',
        value: `Nets ${lvs.mismatchCounts.nets} · Inst ${lvs.mismatchCounts.instances} · Dev ${lvs.mismatchCounts.devices} · Ports ${lvs.mismatchCounts.ports} · Prop ${lvs.mismatchCounts.properties}`,
      },
      {
        label: 'ERC Results',
        value: `${lvs.erc.totalResults} (${lvs.erc.warningCount} warn / ${lvs.erc.errorCount} err)`,
        tone: lvs.erc.errorCount > 0 ? 'danger' : lvs.erc.totalResults > 0 ? 'warning' : 'success',
      },
    )
  }

  const filteredDiscrepancies = (lvs?.discrepancies ?? []).filter(d =>
    `${d.category} ${d.title} ${d.summary} ${d.layout ?? ''} ${d.source ?? ''}`
      .toLowerCase()
      .includes(query),
  )
  const dLimit = read(discrepanciesLimitByReport)[r.path] ?? DISCREPANCIES_PAGE_SIZE
  const visibleDiscrepancies = filteredDiscrepancies.slice(0, dLimit)

  const objectRows: TableRow[] = (lvs?.objectCounts ?? []).slice(0, 200).map((obj, idx) => ({
    key: `${obj.objectType}-${idx}`,
    cells: {
      objectType: obj.component ? `${obj.objectType} (${obj.component})` : obj.objectType,
      layout: obj.layout,
      source: obj.source,
      status: obj.mismatch ? 'MISMATCH' : 'OK',
    },
  }))

  const discrepancyRows: TableRow[] = visibleDiscrepancies.map((d, idx) => ({
    key: `${d.id ?? idx}-${idx}`,
    cells: {
      category: d.category,
      summary: d.summary,
      layout: d.layout ?? '—',
      source: d.source ?? '—',
    },
  }))

  const ercRows: TableRow[] = (lvs?.erc.checks ?? []).map((c, idx) => ({
    key: `${c.name}-${idx}`,
    cells: {
      name: c.name,
      count: c.count,
      description: c.description ?? '—',
    },
  }))

  return (
    <Stack gap="sm">
      <Text>Status: {r.status}</Text>
      <KeyValue label="LVS comparison summary" items={summaryItems} />
      {lvs?.discrepanciesTruncated && (
        <Callout tone="warning" title="Discrepancies truncated">Showing the first {lvs.discrepancies.length} of {lvs.totalDiscrepancies} discrepancies.</Callout>
      )}
      {r.stats.inputSampled && (
        <Callout tone="warning" title="Large report sampled">Only the first 10 MB of this file was read; results may be incomplete.</Callout>
      )}
      {objectRows.length > 0 && (
        <Table
          label={`LVS object counts for ${r.path}`}
          columns={[
            { key: 'objectType', label: 'Object / Component' },
            { key: 'layout', label: 'Layout', align: 'end', width: 'xs' },
            { key: 'source', label: 'Source', align: 'end', width: 'xs' },
            { key: 'status', label: 'Match', width: 'xs' },
          ]}
          rows={objectRows}
          maxHeight="sm"
        />
      )}
      {discrepancyRows.length > 0 ? (
        <Table
          label={`LVS discrepancies for ${r.path}`}
          columns={[
            { key: 'category', label: 'Type', width: 'xs' },
            { key: 'summary', label: 'Discrepancy' },
            { key: 'layout', label: 'Layout', width: 'sm', hideBelow: 'md' },
            { key: 'source', label: 'Source', width: 'sm', hideBelow: 'md' },
          ]}
          rows={discrepancyRows}
          maxHeight="md"
          hasMore={filteredDiscrepancies.length > visibleDiscrepancies.length}
          onLoadMore={() => {
            update(discrepanciesLimitByReport, prev => ({
              ...prev,
              [r.path]: dLimit + DISCREPANCIES_PAGE_SIZE,
            }))
          }}
        />
      ) : (
        r.mismatches
          .filter(m => m.toLowerCase().includes(query))
          .slice(0, DISCREPANCIES_PAGE_SIZE)
          .map((m, i) => <Text key={i}>{m}</Text>)
      )}
      {ercRows.length > 0 && (
        <Table
          label={`ERC summary for ${r.path}`}
          columns={[
            { key: 'name', label: 'ERC Check', width: 'md' },
            { key: 'count', label: 'Count', align: 'end', width: 'xs' },
            { key: 'description', label: 'Details' },
          ]}
          rows={ercRows}
          maxHeight="sm"
        />
      )}
      {r.warnings.slice(0, WARNINGS_RENDER_LIMIT).map((w, i) => (
        <Text key={i} tone="warning">
          {w}
        </Text>
      ))}
      {r.warnings.length > WARNINGS_RENDER_LIMIT && (
        <Text muted>Showing first {WARNINGS_RENDER_LIMIT} of {r.warnings.length} warnings.</Text>
      )}
    </Stack>
  )
}

function renderPexReport(r: Report, query: string) {
  const pex = r.pex
  const summaryItems: KeyValueItem[] = []
  if (pex?.cellName) summaryItems.push({ label: 'Cell', value: pex.cellName, code: true })
  if (pex?.extractionMode) summaryItems.push({ label: 'Mode', value: pex.extractionMode })
  if (pex?.totals.nets !== undefined) summaryItems.push({ label: 'Total Nets', value: pex.totals.nets })
  if (pex?.totals.resistors !== undefined) summaryItems.push({ label: 'Resistors', value: pex.totals.resistors })
  if (pex?.totals.capacitors !== undefined) summaryItems.push({ label: 'Capacitors', value: pex.totals.capacitors })
  if (pex?.totals.couplingCapacitors !== undefined) {
    summaryItems.push({ label: 'Coupling Caps', value: pex.totals.couplingCapacitors })
  }
  if (pex?.totals.totalCapacitance) {
    summaryItems.push({ label: 'Total Cap', value: pex.totals.totalCapacitance })
  }
  if (pex?.totals.totalCouplingCapacitance) {
    summaryItems.push({ label: 'Total Coupling Cap', value: pex.totals.totalCouplingCapacitance })
  }
  if (pex?.totals.totalResistance) {
    summaryItems.push({ label: 'Total Res', value: pex.totals.totalResistance })
  }

  const filteredNets = (pex?.nets ?? []).filter(n => n.name.toLowerCase().includes(query))
  const nLimit = read(pexNetsLimitByReport)[r.path] ?? PEX_NETS_PAGE_SIZE
  const visibleNets = filteredNets.slice(0, nLimit)

  const netRows: TableRow[] = visibleNets.map((n, idx) => ({
    key: `${n.name}-${idx}`,
    cells: {
      name: n.name,
      totalCap: n.totalCap ?? '—',
      couplingCap: n.couplingCap ?? '—',
      groundCap: n.groundCap ?? '—',
      totalRes: n.totalRes ?? '—',
      rc:
        n.resistorCount !== undefined || n.capacitorCount !== undefined
          ? `${n.resistorCount ?? 0}R / ${n.capacitorCount ?? 0}C`
          : '—',
    },
  }))

  return (
    <Stack gap="sm">
      {r.stats.inputSampled && (
        <Callout tone="warning" title="Large report sampled">Only the first 10 MB of this file was read; results may be incomplete.</Callout>
      )}
      {summaryItems.length > 0 && <KeyValue label="PEX extraction summary" items={summaryItems} />}
      {pex?.netsTruncated && (
        <Callout tone="warning" title="Top parasitic nets shown">
          Parsed {pex.totalNetsParsed} nets; retained top {pex.nets.length} nets by total capacitance.
        </Callout>
      )}
      {netRows.length > 0 && (
        <Table
          label={`PEX net parasitics for ${r.path}`}
          columns={[
            { key: 'name', label: 'Net', width: 'md' },
            { key: 'totalCap', label: 'Total Cap', align: 'end', width: 'sm' },
            { key: 'couplingCap', label: 'Coupling Cap', align: 'end', width: 'sm', hideBelow: 'sm' },
            { key: 'groundCap', label: 'Ground Cap', align: 'end', width: 'sm', hideBelow: 'md' },
            { key: 'totalRes', label: 'Total Res', align: 'end', width: 'sm' },
            { key: 'rc', label: 'Elements', align: 'end', width: 'xs', hideBelow: 'md' },
          ]}
          rows={netRows}
          maxHeight="md"
          hasMore={filteredNets.length > visibleNets.length}
          emptyText="No nets match the current filter."
          onLoadMore={() => {
            update(pexNetsLimitByReport, prev => ({ ...prev, [r.path]: nLimit + PEX_NETS_PAGE_SIZE }))
          }}
        />
      )}
      {r.warnings.slice(0, WARNINGS_RENDER_LIMIT).map((w, i) => (
        <Text key={i} tone="warning">
          {w}
        </Text>
      ))}
    </Stack>
  )
}

export default function Panel() {
  const data = read(result)
  const query = read(filter).trim().toLowerCase()
  const selectedKind = read(reportKind)
  const selectedStatus = read(status)

  const visibleReports = (data?.reports ?? []).filter(r => {
    if (selectedKind !== 'all' && r.kind !== selectedKind) return false
    if (r.kind === 'LVS' && selectedStatus !== 'all' && r.status !== selectedStatus) return false
    return true
  })

  return (
    <Stack gap="md">
      <Heading>Calibre Viewer</Heading>
      <Input
        label="Report path (relative to workspace)"
        value={read(path)}
        onChange={v => set(path, v)}
        placeholder="Leave blank to scan workspace"
      />
      <Button onPress={scan} disabled={read(busy)}>
        {read(busy) ? 'Scanning…' : 'Scan reports'}
      </Button>
      <Input label="Filter rules" value={read(filter)} onChange={v => set(filter, v)} placeholder="Rule, net, or discrepancy" />
      <Row gap="sm" wrap>
        <Select
          label="Report type"
          value={selectedKind}
          onChange={v => set(reportKind, v)}
          options={[
            { value: 'all', label: 'All types' },
            { value: 'DRC', label: 'DRC' },
            { value: 'LVS', label: 'LVS' },
            { value: 'PEX', label: 'PEX' },
          ]}
        />
        <Select
          label="LVS status"
          value={selectedStatus}
          onChange={v => set(status, v)}
          options={[
            { value: 'all', label: 'All' },
            { value: 'CORRECT', label: 'Correct' },
            { value: 'INCORRECT', label: 'Incorrect' },
            { value: 'NOT_COMPARED', label: 'Not compared' },
            { value: 'UNKNOWN', label: 'Unknown' },
          ]}
        />
      </Row>
      {data?.errors.map(e => (
        <Text key={e} tone="danger">
          {e}
        </Text>
      ))}
      {data?.truncated && (
        <Callout tone="warning" title="Scan limit reached">
          Scan limit reached; select a narrower path.
        </Callout>
      )}
      {data && !visibleReports.length && <Text>No supported reports found.</Text>}
      {visibleReports.map(r => (
        <Card key={r.path} title={`${r.path} (${r.kind})`}>
          <Stack gap="sm">
            <Row gap="xs" align="center" wrap>
              <Badge tone={kindTone(r.kind)}>{r.kind}</Badge>
              {r.kind === 'LVS' && <Badge tone={statusTone(r.status)}>{r.status}</Badge>}
            </Row>
            {r.kind === 'DRC' && renderDrcReport(r, query)}
            {r.kind === 'LVS' && renderLvsReport(r, query)}
            {r.kind === 'PEX' && renderPexReport(r, query)}
          </Stack>
        </Card>
      ))}
    </Stack>
  )
}
