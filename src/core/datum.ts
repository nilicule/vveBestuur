// Datums zijn tekst (JJJJ-MM-DD), technische tijdstippen unix-seconden.
const ZONE = 'Europe/Amsterdam'
const iso = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE })
const kort = new Intl.DateTimeFormat('nl-NL', { timeZone: ZONE, dateStyle: 'medium' })

/** De datum (JJJJ-MM-DD) in Nederland; een Worker zelf draait in UTC. */
export const vandaag = (nu = new Date()) => iso.format(nu)

/** Datum (JJJJ-MM-DD) van een aantal dagen geleden. */
export const dagenTerug = (dagen: number) => vandaag(new Date(Date.now() - dagen * 86_400_000))

export const toonTijdstip = (unix: number) => kort.format(unix * 1000)
// Midden op de dag, zodat de tijdzone de datum niet kan verschuiven.
export const toonDatum = (datum: string) => kort.format(new Date(`${datum}T12:00:00Z`))

const lang = new Intl.DateTimeFormat('nl-NL', { timeZone: ZONE, dateStyle: 'long' })
export const toonDatumLang = (datum: string) => lang.format(new Date(`${datum}T12:00:00Z`))

/** Een bestaande datum als JJJJ-MM-DD. */
export const isDatum = (d: string) =>
  /^20\d\d-\d\d-\d\d$/.test(d) && new Date(`${d}T00:00:00Z`).toJSON()?.slice(0, 10) === d
