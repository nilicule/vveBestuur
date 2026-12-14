// Gebruik: npm run create-admin -- --local   of   npm run create-admin -- --remote
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { isEmail, normaliseerEmail } from '../src/core/formulier.ts'
import { hashWachtwoord, wachtwoordFout } from '../src/core/wachtwoord.ts'
import { query, sql, stop, voerUit, type Doel } from './lib.ts'

const args = process.argv.slice(2)
if (args.length !== 1 || !['--local', '--remote'].includes(args[0]!))
  stop('Kies een database: npm run create-admin -- --local   (of --remote)')
const doel = args[0] as Doel

let verberg = false
const rl = createInterface({
  input: process.stdin,
  output: new Writable({
    write(stuk, _, klaar) {
      if (!verberg) process.stdout.write(stuk)
      klaar()
    },
  }),
  terminal: process.stdin.isTTY,
})
const regels = rl[Symbol.asyncIterator]()

async function vraag(tekst: string, geheim = false): Promise<string> {
  process.stdout.write(tekst)
  verberg = geheim
  const { value, done } = await regels.next()
  verberg = false
  if (geheim) process.stdout.write('\n')
  if (done) stop('Afgebroken.')
  return value as string
}

console.log(`Nieuwe beheerder in de ${doel === '--remote' ? 'REMOTE' : 'lokale'} database\n`)
const email = normaliseerEmail(await vraag('E-mailadres: '))
if (!isEmail(email)) stop('Dat is geen geldig e-mailadres.')
const naam = (await vraag('Naam: ')).trim()
if (!naam) stop('Vul een naam in.')
const wachtwoord = await vraag('Wachtwoord (minstens 12 tekens, niet zichtbaar): ', true)
const fout = wachtwoordFout(wachtwoord)
if (fout) stop(fout)
if ((await vraag('Herhaal wachtwoord: ', true)) !== wachtwoord) stop('De wachtwoorden zijn niet gelijk.')
rl.close()

if (query(`SELECT id FROM users WHERE email = ${sql(email)}`, doel).length)
  stop(`${email} heeft al een account.`)

const { hash, salt, iteraties } = await hashWachtwoord(wachtwoord)
voerUit(
  `INSERT INTO users (email, naam, rol, password_hash, salt, hash_iteraties)
   VALUES (${[email, naam, 'admin', hash, salt, iteraties].map(sql).join(', ')});
   INSERT INTO audit_log (actie, entiteit, entiteit_id, details)
   SELECT 'admin_aangemaakt', 'user', id, '{"via":"create-admin"}' FROM users WHERE email = ${sql(email)};`,
  doel,
)
console.log(`✓ ${email} kan nu inloggen als beheerder.`)
