import type { Child } from 'hono/jsx'

/** Nummer -> titel van alle bestaande actiepunten. */
export type Nummers = Map<number, string>

// "#16", "punt 16", "actiepunt 16", "samenvoegen met 14"
const VERWIJZING = /(?:#|\b(?:actie)?punt(?:en)?\s+#?|\bsamenvoegen met\s+#?)(\d{1,6})\b/gi

/** Platte tekst met klikbare verwijzingen; onbekende nummers blijven gewone tekst. */
export function Tekst({ tekst, nummers }: { tekst: string; nummers: Nummers }) {
  const delen: Child[] = []
  let positie = 0
  for (const m of tekst.matchAll(VERWIJZING)) {
    const nummer = Number(m[1])
    const titel = nummers.get(nummer)
    if (titel === undefined) continue
    delen.push(
      tekst.slice(positie, m.index),
      <a href={`/actiepunten/${nummer}`} title={titel}>
        {m[0]}
      </a>,
    )
    positie = m.index + m[0].length
  }
  delen.push(tekst.slice(positie))
  return <div class="tekst">{delen}</div>
}
