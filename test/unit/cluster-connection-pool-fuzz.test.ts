/*
 * Copyright Elasticsearch B.V. and contributors
 * SPDX-License-Identifier: Apache-2.0
 */

// Fuzz test for https://github.com/elastic/elastic-transport-js/issues/156:
// `dead` must never reference a connection id missing from `connections`.

import { test } from 'tap'
import { ClusterConnectionPool, BaseConnection, Connection } from '../../'

// pings stay pending until the fuzzer settles them, so their callbacks interleave with other ops
interface Ping { resolve: (res: any) => void, reject: (err: Error) => void }
let pending: Ping[] = []
class PingConnection extends BaseConnection {
  async request (): Promise<any> {
    return await new Promise((resolve, reject) => pending.push({ resolve, reject }))
  }
}

// mulberry32: seeded so failures are reproducible
function prng (seed: number): () => number {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

test('dead is always a subset of connection ids', async t => {
  for (const strategy of ['optimistic', 'ping'] as const) {
    for (let seed = 1; seed <= 200; seed++) {
      pending = []
      const rand = prng(seed)
      const pick = <T>(arr: T[]): T => arr[Math.floor(rand() * arr.length)]
      const node = (): { url: URL, id?: string } => {
        const url = new URL(`http://localhost:${9200 + Math.floor(rand() * 5)}/`)
        return rand() < 0.5 ? { url } : { url, id: `node-${Math.floor(rand() * 5)}` }
      }
      const pool = new ClusterConnectionPool({ Connection: PingConnection as any, resurrectStrategy: strategy })
      // includes removed connections, so stale references get exercised too
      const seen: Connection[] = []
      const log: string[] = []

      for (let step = 0; step < 100; step++) {
        const op = Math.floor(rand() * 6)
        if (op === 0 && seen.length > 0) {
          const c = pick(seen)
          log.push(`markDead(${c.id})`)
          pool.markDead(c)
        } else if (op === 1) {
          const nodes = Array.from({ length: 1 + Math.floor(rand() * 3) }, node)
          log.push(`addConnection(${JSON.stringify(nodes)})`)
          try { pool.addConnection(nodes) } catch { log.push('  threw') }
        } else if (op === 2) {
          const nodes = Array.from({ length: Math.floor(rand() * 4) }, node)
          log.push(`update(${JSON.stringify(nodes)})`)
          try { pool.update(nodes) } catch { log.push('  threw') }
        } else if (op === 3 && seen.length > 0) {
          const c = pick(seen)
          log.push(`removeConnection(${c.id})`)
          pool.removeConnection(c)
        } else if (op === 5 && pending.length > 0) {
          const ping = pending.splice(Math.floor(rand() * pending.length), 1)[0]
          const outcome = pick(['200', '503', 'error'])
          log.push(`settle ping: ${outcome}`)
          if (outcome === 'error') ping.reject(new Error('ping failed'))
          else ping.resolve({ statusCode: Number(outcome), body: '', headers: {} })
          await new Promise(resolve => setImmediate(resolve))
        } else {
          const now = Date.now() + Math.floor(rand() * 2) * 1e9
          log.push(`getConnection(now=${now})`)
          pool.getConnection({ now, requestId: step, name: 'fuzz', context: null })
        }
        for (const c of pool.connections) if (!seen.includes(c)) seen.push(c)

        const ids = pool.connections.map(c => c.id)
        const orphans = pool.dead.filter(id => !ids.includes(id))
        if (orphans.length > 0) {
          t.fail(`${strategy} seed ${seed}: dead ids ${JSON.stringify(orphans)} not in connections ${JSON.stringify(ids)}\n${log.join('\n')}`)
          break
        }
      }
    }
  }
})
