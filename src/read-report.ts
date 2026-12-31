import { open } from 'node:fs/promises'

// Keep the input and all subsequent parser allocations independent of file size.
export const MAX_SAMPLE_BYTES = 10_000_000

export async function readReportSample(path: string): Promise<{ text: string; sampled: boolean }> {
  const file = await open(path, 'r')
  try {
    const buffer = Buffer.allocUnsafe(MAX_SAMPLE_BYTES + 1)
    let length = 0
    while (length < buffer.length) {
      const { bytesRead } = await file.read(buffer, length, Math.min(64 * 1024, buffer.length - length), null)
      if (!bytesRead) break
      length += bytesRead
    }
    const sampled = length > MAX_SAMPLE_BYTES
    let text = buffer.subarray(0, Math.min(length, MAX_SAMPLE_BYTES)).toString('utf8')
    if (sampled) text = text.slice(0, Math.max(0, text.lastIndexOf('\n') + 1))
    return { text, sampled }
  } finally {
    await file.close()
  }
}
