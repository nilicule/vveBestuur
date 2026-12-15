import { toonDatum, toonDatumLang } from '../../core/datum.ts'
import { STATUS_LABELS } from '../actiepunten/queries.ts'
import { Tekst, type Nummers } from '../actiepunten/verwijzingen.tsx'
import { PrioBadge, StatusBadge } from '../actiepunten/views.tsx'
import { ALV, BESLUITEN, NieuwFormulier, Regel } from '../lijsten/eenvoudig.tsx'
import { NieuwOnderwerp } from '../lijsten/overig.tsx'
import type { Notulen } from './notulen.ts'
import { SOORT } from './views.tsx'

export const notulenTitel = (n: Notulen) => `${SOORT[n.vergadering.type]} ${toonDatumLang(n.vergadering.datum)}`

/** De notulen als pagina; met `schrijver` ook de formulieren om iets toe te voegen. */
export const NotulenInhoud = (p: { n: Notulen; nummers: Nummers; schrijver: boolean }) => {
  const { n } = p
  const id = n.vergadering.id
  const terug = (anker: string) => `/vergaderingen/${id}#${anker}`
  return (
    <div class="notulen">
      <section id="actielijst">
        <h2>Actielijst</h2>
        {n.acties.length === 0 ? (
          <p class="leeg">Er liepen geen actiepunten.</p>
        ) : (
          n.acties.map((a) => {
            const updates = n.actieUpdates.get(a.id) ?? []
            return (
              <article>
                <h3>
                  <a href={`/actiepunten/${a.nummer}`}>{a.titel}</a>{' '}
                  {a.prio === 1 && <PrioBadge prio={1} />} {a.status !== 'open' && <StatusBadge status={a.status} />}
                </h3>
                <small>{a.eigenaren ?? 'Geen eigenaar'}</small>
                {updates.length === 0 ? (
                  <p class="leeg">Niet besproken.</p>
                ) : (
                  updates.map((u) => (
                    <div class={u.soort === 'tekst' ? undefined : 'systeem'}>
                      <Tekst tekst={u.tekst} nummers={p.nummers} />
                    </div>
                  ))
                )}
              </article>
            )
          })
        )}
      </section>

      <section id="overig">
        <h2>Overige besproken punten</h2>
        {n.overig.length === 0 && <p class="leeg">Geen.</p>}
        {n.overig.map((o) => (
          <article>
            <h3>
              <a href={`/overig/${o.id}`}>{o.punt}</a>
            </h3>
            {o.ingebracht_door && <small>Ingebracht door {o.ingebracht_door}</small>}
            {(n.overigTeksten.get(o.id) ?? []).map((u) => (
              <Tekst tekst={u.tekst} nummers={p.nummers} />
            ))}
          </article>
        ))}
        {p.schrijver && <NieuwOnderwerp vergadering={id} terug={terug('overig')} />}
      </section>

      <section id="besluiten">
        <h2>Besluiten</h2>
        {n.besluiten.length === 0 ? (
          <p class="leeg">Geen.</p>
        ) : (
          <ul class="lijstvlak regels">
            {n.besluiten.map((b) => (
              <Regel k={BESLUITEN} rij={b} nummers={p.nummers} schrijver={p.schrijver} terug={terug('besluiten')} />
            ))}
          </ul>
        )}
        {p.schrijver && <NieuwFormulier k={BESLUITEN} vergadering={id} terug={terug('besluiten')} />}
      </section>

      <section id="alv">
        <h2>Meenemen naar de volgende ALV</h2>
        {n.alv.length === 0 ? (
          <p class="leeg">Geen.</p>
        ) : (
          <ul class="lijstvlak regels">
            {n.alv.map((a) => (
              <Regel k={ALV} rij={a} nummers={p.nummers} schrijver={p.schrijver} terug={terug('alv')} />
            ))}
          </ul>
        )}
        {p.schrijver && <NieuwFormulier k={ALV} vergadering={id} terug={terug('alv')} />}
      </section>

      <section id="afgehandeld">
        <h2>Afgehandelde actiepunten</h2>
        {n.afgehandeld.length === 0 ? (
          <p class="leeg">Geen sinds de vorige vergadering.</p>
        ) : (
          <ul class="lijstvlak regels">
            {n.afgehandeld.map((a) => (
              <li class="regel">
                <time datetime={a.closed_at}>{toonDatum(a.closed_at)}</time>
                <a href={`/actiepunten/${a.nummer}`}>{a.titel}</a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

// --- Markdown ---------------------------------------------------------------

/** Meerdere regels als een lijstpunt, met inspringing voor de vervolgregels. */
const punt = (tekst: string) => `- ${tekst.replaceAll('\n', '\n  ')}`

export function notulenMarkdown(n: Notulen): string {
  const v = n.vergadering
  const uit: string[] = [`# ${notulenTitel(n)}`, '', `Aanwezig: ${v.aanwezigen ?? 'onbekend'}`]
  if (v.notities) uit.push('', v.notities)

  uit.push('', '## Actielijst')
  if (!n.acties.length) uit.push('', 'Er liepen geen actiepunten.')
  for (const a of n.acties) {
    const kenmerken = [
      a.eigenaren ?? 'Geen eigenaar',
      a.prio === 1 && 'prio 1',
      a.status !== 'open' && STATUS_LABELS[a.status].toLowerCase(),
    ].filter(Boolean)
    const updates = n.actieUpdates.get(a.id) ?? []
    uit.push('', `### ${a.titel} (#${a.nummer})`, '', `${kenmerken.join(', ')}.`, '')
    uit.push(...(updates.length ? updates.map((u) => punt(u.tekst)) : ['Niet besproken.']))
  }

  uit.push('', '## Overige besproken punten', '')
  if (!n.overig.length) uit.push('Geen.')
  for (const o of n.overig) {
    uit.push(`### ${o.punt}`, '')
    if (o.ingebracht_door) uit.push(`Ingebracht door ${o.ingebracht_door}.`, '')
    const teksten = n.overigTeksten.get(o.id) ?? []
    if (teksten.length) uit.push(...teksten.map((t) => punt(t.tekst)), '')
  }
  if (n.overig.length) uit.pop()

  const lijst = (kop: string, regels: string[]) => uit.push('', `## ${kop}`, '', ...(regels.length ? regels : ['Geen.']))
  lijst('Besluiten', n.besluiten.map((b) => punt(b.tekst)))
  lijst('Meenemen naar de volgende ALV', n.alv.map((a) => punt(a.tekst)))
  lijst(
    'Afgehandelde actiepunten',
    n.afgehandeld.map((a) => punt(`${a.titel} (#${a.nummer}), afgerond ${toonDatum(a.closed_at)}`)),
  )
  return `${uit.join('\n')}\n`
}
