/*
 * Copyright Elasticsearch B.V. and contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { debuglog } from 'node:util'

// Read `DEBUG` by name and never enumerate `process.env`: bundlers need to see
// statically which environment variables are used.
const viaDEBUG = /(^|[,\s])(elasticsearch|\*)($|[,\s])/.test(process.env.DEBUG ?? '')

export default viaDEBUG
  ? (...args: unknown[]) => console.error('elasticsearch', ...args)
  : debuglog('elasticsearch')
