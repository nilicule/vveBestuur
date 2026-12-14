import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { alleenLokaal, ROOT, wrangler } from './lib.ts'

alleenLokaal('db:reset:local')

rmSync(join(ROOT, '.wrangler/state/v3/d1'), { recursive: true, force: true })
wrangler(['d1', 'migrations', 'apply', 'DB', '--local'])
await import('./seed.ts')
