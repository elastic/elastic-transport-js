/*
 * Copyright Elasticsearch B.V. and contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { test } from 'tap'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = join(__dirname, '..', '..')
const cjsEntry = JSON.stringify(join(root, 'index.js'))
const esmEntry = JSON.stringify(pathToFileURL(join(root, 'esm', 'index.js')).href)

const load: Record<string, string> = {
  CommonJS: `Promise.resolve(require(${cjsEntry}))`,
  ESM: `import(${esmEntry})`
}

function run (script: string, vars: NodeJS.ProcessEnv = {}) {
  const env = { ...process.env }
  // NODE_OPTIONS holds the loaders of the test runner, FORCE_COLOR changes the output
  for (const key of Object.keys(env)) {
    if (/^(DEBUG|NODE_DEBUG|NODE_OPTIONS|FORCE_COLOR)$/i.test(key)) delete env[key]
  }
  const { status, stdout, stderr } = spawnSync(process.execPath, ['-e', script], {
    env: { ...env, ...vars },
    encoding: 'utf8'
  })
  return { status, stdout, stderr }
}

for (const [format, entry] of Object.entries(load)) {
  const serialize = `${entry}.then(({ Serializer }) => { new Serializer().serialize({ hello: 'world' }) })`

  for (const vars of [
    { DEBUG: 'elasticsearch' },
    { DEBUG: '*' },
    { DEBUG: 'foo,elasticsearch' },
    { DEBUG: 'foo elasticsearch' },
    { NODE_DEBUG: 'elasticsearch' }
  ]) {
    test(`${format}: prints debug logs to stderr with ${JSON.stringify(vars)}`, t => {
      const { status, stdout, stderr } = run(serialize, vars)
      t.equal(status, 0)
      t.equal(stdout, '')
      t.match(stderr, /elasticsearch.*Serializing \{ hello: 'world' \}/i)
      t.end()
    })
  }

  for (const vars of [{}, { DEBUG: 'elasticsearch-test' }]) {
    test(`${format}: prints nothing with ${JSON.stringify(vars)}`, t => {
      t.same(run(serialize, vars), { status: 0, stdout: '', stderr: '' })
      t.end()
    })
  }

  test(`${format}: does not enumerate process.env when loaded`, t => {
    const { status, stdout, stderr } = run(`
      process.env = new Proxy(process.env, {
        ownKeys (target) {
          console.log(new Error('process.env enumerated').stack)
          return Reflect.ownKeys(target)
        }
      })
      ${entry}
    `)
    t.equal(status, 0, stderr)
    t.equal(stdout, '')
    t.end()
  })
}

test('does not load the debug package', t => {
  const { status, stdout, stderr } = run(`
    require(${cjsEntry})
    console.log(Object.keys(require.cache).filter(file => /node_modules[\\\\/]debug[\\\\/]/.test(file)).length)
  `)
  t.equal(status, 0, stderr)
  t.equal(stdout.trim(), '0')
  t.end()
})
