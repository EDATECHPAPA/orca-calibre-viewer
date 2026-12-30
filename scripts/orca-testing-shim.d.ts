declare module 'orca/testing' {
  export function test(name: string, fn: () => unknown): Promise<void>
  export function describe(name: string, fn: () => unknown): Promise<void>
  export function beforeEach(fn: () => unknown): void
  export function afterEach(fn: () => unknown): void
  export const assert: {
    (value: unknown, message?: string): asserts value
    ok(value: unknown, message?: string): asserts value
    equal<T>(actual: unknown, expected: T, message?: string): asserts actual is T
    notEqual(actual: unknown, expected: unknown, message?: string): void
    deepEqual<T>(actual: unknown, expected: T, message?: string): asserts actual is T
    notDeepEqual(actual: unknown, expected: unknown, message?: string): void
    match(value: string, pattern: RegExp, message?: string): void
    throws(fn: () => unknown, expected?: RegExp | Error | ((error: unknown) => boolean)): void
    rejects(
      promise: Promise<unknown> | (() => Promise<unknown>),
      expected?: RegExp | Error | ((error: unknown) => boolean),
    ): Promise<void>
    fail(message?: string): never
  }
}
