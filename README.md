# Calibre Viewer

An Orca worker-panel plugin for browsing local workspace Calibre ASCII DRC and LVS reports. Requires Orca 1.4.246 or later and the `workspace:read` capability; its trusted worker reads files with the operating system permissions of the Orca user.

Open the Calibre Viewer panel, leave the path blank to scan the focused workspace, or enter a workspace-relative report path, then select **Scan reports**. Filter DRC rules by name or description and LVS reports by status. Violation geometry is shown as selectable text for copying. Automatic discovery uses DRC/LVS names; select an individual file when its name does not match. Scans are limited to 2,000 entries, 100 reports, eight directory levels and 5 MB per file. Remote workspaces are not supported.

The parser recognizes common ASCII DRC rule headers, polygon/edge point records, and simple count summaries, plus LVS comparison status, mismatch lines and ERC warnings. Calibre formats vary by version and configuration; unsupported records are not interpreted, and counts may exceed the displayed geometry. PEX parsing is not yet implemented.

Run `orca plugin validate . --json`, `orca plugin check . --json`, and `orca plugin test . --json` to verify the plugin.
