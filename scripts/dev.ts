// Toont de testaccounts en start daarna `wrangler dev`. Extra argumenten gaan mee,
// bijvoorbeeld: npm run dev -- --port 8788
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { ROOT } from './lib.ts'
import { toonAccounts } from './seed-data.ts'

console.log('\nInloggen met een testaccount:\n')
toonAccounts()
console.log('\nWerkt dat niet? Zet de testdata terug met: npm run db:reset:local\n')

const server = spawn(join(ROOT, 'node_modules/.bin/wrangler'), ['dev', ...process.argv.slice(2)], {
  cwd: ROOT,
  stdio: 'inherit',
})
// Ctrl+C bereikt wrangler rechtstreeks; wij wachten tot die netjes is afgesloten.
process.on('SIGINT', () => {})
process.on('SIGTERM', () => server.kill('SIGTERM'))
server.on('exit', (code) => process.exit(code ?? 0))
