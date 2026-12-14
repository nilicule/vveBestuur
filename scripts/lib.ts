import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

export const ROOT = resolve(import.meta.dirname, '..')

export function stop(bericht: string): never {
  console.error(`\n✗ ${bericht}\n`)
  process.exit(1)
}

/** Voor scripts die data wissen of testdata laden: die accepteren geen enkel argument. */
export function alleenLokaal(script: string) {
  const args = process.argv.slice(2)
  if (args.some((a) => a.startsWith('--remote')))
    stop(`${script} draait nooit tegen de remote database.`)
  if (args.length) stop(`${script} kent geen argumenten (kreeg: ${args.join(' ')}).`)
}

export function wrangler(args: string[], opties: { stil?: boolean } = {}): string {
  const r = spawnSync(join(ROOT, 'node_modules/.bin/wrangler'), args, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['inherit', opties.stil ? 'pipe' : 'inherit', opties.stil ? 'pipe' : 'inherit'],
  })
  if (r.status !== 0) {
    if (opties.stil) console.error(r.stdout, r.stderr)
    stop(`wrangler ${args.slice(0, 3).join(' ')} is mislukt.`)
  }
  return r.stdout ?? ''
}

export type Doel = '--local' | '--remote'

export function query<T>(sql: string, doel: Doel): T[] {
  const uit = wrangler(['d1', 'execute', 'DB', doel, '--json', '--command', sql], { stil: true })
  return (JSON.parse(uit) as [{ results: T[] }])[0].results
}

/** Via een tijdelijk bestand, zodat hashes niet in de proceslijst belanden. */
export function voerUit(sql: string, doel: Doel) {
  const map = mkdtempSync(join(tmpdir(), 'vve-'))
  try {
    const bestand = join(map, 'script.sql')
    writeFileSync(bestand, sql, { mode: 0o600 })
    const r = spawnSync(
      join(ROOT, 'node_modules/.bin/wrangler'),
      ['d1', 'execute', 'DB', doel, '--yes', '--file', bestand],
      { cwd: ROOT, encoding: 'utf8', stdio: ['inherit', 'pipe', 'pipe'] },
    )
    if (r.status !== 0) {
      console.error(r.stdout, r.stderr)
      process.exitCode = 1
      throw new Error('SQL uitvoeren is mislukt; zie hierboven.')
    }
  } finally {
    rmSync(map, { recursive: true, force: true })
  }
}

export function sql(waarde: string | number | null): string {
  if (waarde === null) return 'NULL'
  if (typeof waarde === 'number') return String(waarde)
  return `'${waarde.replaceAll("'", "''")}'`
}
