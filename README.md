# Calibre Viewer

An Orca worker-panel plugin for browsing local workspace Calibre ASCII DRC, LVS, and PEX reports. Requires Orca 1.4.247 or later and the `workspace:read` capability; its trusted worker reads files with the operating system permissions of the Orca user.

Open the Calibre Viewer panel, leave the path blank to scan the focused workspace, or enter a workspace-relative report path, then select **Scan reports**. Filter by report type (`DRC`, `LVS`, `PEX`), rule/net/discrepancy search query, and LVS status (`CORRECT`, `INCORRECT`, `NOT_COMPARED`, `UNKNOWN`). Violation geometry and bounding boxes (`bbox`) are shown in a virtualized rule table with paginated selectable `CodeView` records. Automatic discovery matches common DRC, LVS, and PEX/xRC/xACT filenames; select an individual file when its name does not match. Scans are limited to 2,000 entries, 100 reports, eight directory levels, and 20 MB per file. Remote workspaces are not supported.

## Supported Report Formats

- **DRC ASCII Databases & Summaries**: Two-line and single-line rule headers, `RULECHECK ... TOTAL Result Count` summaries, `@` rule descriptions, polygon (`p`) and edge (`e`) coordinate records, incremental O(1)-memory bounding boxes across all coordinates, and bounded sample retention (200 violations/rule, 2,000 violations/report, 64 points/violation) for large multi-MB databases.
- **LVS Netlist Comparison & ERC**: Overall comparison status (`CORRECT`, `INCORRECT`, `NOT_COMPARED`, `UNKNOWN`), Layout/Source cell names, `NUMBERS OF OBJECTS` layout-vs-source count tables (ports, nets, instances, devices), structured `DISCREPANCY #N` blocks, unmatched/incorrect sections, and `ERC SUMMARY REPORT` (`RULECHECK` counts, warnings, and errors).
- **PEX / xRC / xACT Parasitic Extraction**: Top cell & extraction mode (`R+C+CC`, `RC`, etc.), aggregate totals (nets, resistors, capacitors, coupling capacitors, total resistance/capacitance/coupling capacitance with unit normalization), tabular and inline per-net parasitic summaries ranked by total capacitance, and PEX warnings.

## Verification

Run local Orca plugin checks:

```sh
orca plugin validate . --json
orca plugin check . --json
orca plugin test . --json
```

Run standalone CI checks (manifest validation, TypeScript strict check, and parser unit tests/benchmarks):

```sh
npm run ci
```
