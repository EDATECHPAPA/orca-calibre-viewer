import type { Report } from './parser'
export type ScanResult = { reports: Report[]; errors: string[]; truncated: boolean }
declare module 'orca' {
  interface PluginRequests { 'reports.scan': { input: { path: string }; output: ScanResult } }
}
