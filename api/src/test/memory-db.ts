import { randomUUID } from 'node:crypto'

/*
 * A small in-memory stand-in for the Supabase query builder. Unlike
 * fake-supabase.ts, it really applies eq, neq, in, is, not, gt, gte, lt, lte, ilike and
 * or filters to seeded rows, so a test fails when a route forgets a filter
 * (for example "not the sample course" or "this account only"). Embedded
 * selects are not joined: seed the embedded value on the row itself.
 *
 * Database functions are plain JavaScript handlers passed in `rpc`.
 */

export type Row = Record<string, any>
type Result = { data: any; error: any; count?: number | null }
type Predicate = (row: Row) => boolean

export type MemoryDb = ReturnType<typeof createMemoryDb>

export function createMemoryDb(seed: Record<string, Row[]> = {}, options: { unique?: Record<string, string[][]> } = {}) {
  const tables: Record<string, Row[]> = {}
  for (const [name, rows] of Object.entries(seed)) tables[name] = rows.map((row) => ({ ...row }))
  const calls: Array<{ table: string; op: string; payload?: any }> = []
  const rpcCalls: Array<{ name: string; args: any }> = []
  const rpcHandlers: Record<string, (args: any, db: MemoryDb) => { data?: any; error?: any }> = {}
  /** Table names whose next operation fails with this error (for 503 tests). */
  const failures = new Map<string, any>()

  const rowsOf = (table: string) => (tables[table] ||= [])

  function like(value: unknown, pattern: string) {
    const source = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.')
    return new RegExp(`^${source}$`, 'i').test(String(value ?? ''))
  }

  function parseOr(expression: string): Predicate {
    const parts = expression.split(',').map((part) => part.split('.'))
    const isValue = (row: Row, column: string, value: string) =>
      value === 'null' ? row[column] == null : value === 'true' ? row[column] === true : value === 'false' ? row[column] === false : String(row[column]) === value
    const tests = parts.map(([column, operator, ...rest]) => {
      const value = rest.join('.')
      if (operator === 'eq') return (row: Row) => String(row[column]) === value
      if (operator === 'is') return (row: Row) => isValue(row, column, value)
      if (operator === 'not' && rest[0] === 'is') return (row: Row) => !isValue(row, column, rest.slice(1).join('.'))
      throw new Error(`or() operator not supported: ${operator}`)
    })
    return (row) => tests.some((test) => test(row))
  }

  function from(table: string) {
    let op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select'
    let payload: any
    let head = false
    let wantCount = false
    let single: 'maybe' | 'one' | null = null
    let returning = false
    let offset = 0
    let to = Infinity
    const filters: Predicate[] = []
    const orders: Array<{ column: string; ascending: boolean }> = []

    const matches = (row: Row) => filters.every((filter) => filter(row))

    const execute = (): Result => {
      const failure = failures.get(table)
      if (failure) return { data: null, error: failure }
      calls.push({ table, op, payload })
      const rows = rowsOf(table)
      if (op === 'insert' || op === 'upsert') {
        const list: Row[] = (Array.isArray(payload) ? payload : [payload]).map((row: Row): Row => ({ id: randomUUID(), created_at: new Date().toISOString(), ...row }))
        const inserted: Row[] = []
        for (const row of list) {
          const clash = (options.unique?.[table] || []).find((columns) => rows.some((existing) => columns.every((column) => existing[column] === row[column] && row[column] != null)))
          if (clash) {
            if (op === 'upsert') continue
            return { data: null, error: { code: '23505', message: `duplicate key on ${table}` } }
          }
          rows.push(row)
          inserted.push(row)
        }
        return finish(returning ? inserted : null, inserted.length)
      }
      if (op === 'update') {
        const hit = rows.filter(matches)
        for (const row of hit) Object.assign(row, payload)
        return finish(returning ? hit : null, hit.length)
      }
      if (op === 'delete') {
        const hit = rows.filter(matches)
        tables[table] = rows.filter((row) => !hit.includes(row))
        return finish(returning ? hit : null, hit.length)
      }
      let found = rows.filter(matches)
      for (const { column, ascending } of [...orders].reverse()) {
        found = [...found].sort((a, b) => (String(a[column] ?? '') < String(b[column] ?? '') ? -1 : String(a[column] ?? '') > String(b[column] ?? '') ? 1 : 0) * (ascending ? 1 : -1))
      }
      const count = found.length
      found = found.slice(offset, to === Infinity ? undefined : to + 1)
      if (head) return { data: null, error: null, count: wantCount ? count : null }
      return finish(found, count)
    }

    const finish = (data: Row[] | null, count: number): Result => {
      if (single && data) {
        if (single === 'one' && data.length !== 1) return { data: null, error: { code: 'PGRST116', message: 'no rows' } }
        return { data: data[0] ?? null, error: null }
      }
      return { data, error: null, count }
    }

    const builder: any = {
      select(_columns?: string, opts?: { count?: string; head?: boolean }) {
        if (op === 'select') { head = Boolean(opts?.head); wantCount = Boolean(opts?.count) } else returning = true
        return builder
      },
      insert(value: any) { op = 'insert'; payload = value; return builder },
      upsert(value: any) { op = 'upsert'; payload = value; return builder },
      update(value: any) { op = 'update'; payload = value; return builder },
      delete() { op = 'delete'; return builder },
      eq(column: string, value: unknown) { filters.push((row) => row[column] === value); return builder },
      neq(column: string, value: unknown) { filters.push((row) => row[column] !== value); return builder },
      in(column: string, values: unknown[]) { filters.push((row) => values.includes(row[column])); return builder },
      is(column: string, value: unknown) { filters.push((row) => (value === null ? row[column] == null : row[column] === value)); return builder },
      not(column: string, operator: string, value: unknown) {
        if (operator === 'is') filters.push((row) => (value === null ? row[column] != null : row[column] !== value))
        else if (operator === 'in') {
          const list = String(value).replace(/^\(|\)$/g, '').split(',').map((part) => part.replace(/^"|"$/g, ''))
          filters.push((row) => !list.includes(String(row[column])))
        } else throw new Error(`not() operator not supported: ${operator}`)
        return builder
      },
      gte(column: string, value: any) { filters.push((row) => row[column] >= value); return builder },
      gt(column: string, value: any) { filters.push((row) => row[column] > value); return builder },
      lte(column: string, value: any) { filters.push((row) => row[column] <= value); return builder },
      lt(column: string, value: any) { filters.push((row) => row[column] < value); return builder },
      ilike(column: string, pattern: string) { filters.push((row) => like(row[column], pattern)); return builder },
      or(expression: string) { filters.push(parseOr(expression)); return builder },
      order(column: string, opts?: { ascending?: boolean }) { orders.push({ column, ascending: opts?.ascending !== false }); return builder },
      limit(count: number) { to = offset + count - 1; return builder },
      range(start: number, end: number) { offset = start; to = end; return builder },
      maybeSingle() { single = 'maybe'; return Promise.resolve().then(execute) },
      single() { single = 'one'; return Promise.resolve().then(execute) },
      then(resolve: (value: Result) => unknown, reject?: (reason: unknown) => unknown) { return Promise.resolve().then(execute).then(resolve, reject) },
    }
    return builder
  }

  const db = {
    tables,
    calls,
    rpcCalls,
    rpcHandlers,
    failures,
    from,
    async rpc(name: string, args: any) {
      rpcCalls.push({ name, args })
      const handler = rpcHandlers[name]
      if (!handler) return { data: null, error: { code: 'XX000', message: `no handler for ${name}` } }
      const result = handler(args, db as MemoryDb)
      return { data: result.data ?? null, error: result.error ?? null }
    },
    rows: rowsOf,
    wrote: (table: string, op: string) => calls.filter((call) => call.table === table && call.op === op),
  }
  return db
}
