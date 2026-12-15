import { toonDatum, toonDatumLang } from '../../core/datum.ts'
import {
  eigenarenSleutel,
  type Actiepunt,
  type Eigenaar,
  type Persoon,
  type Update,
} from '../actiepunten/queries.ts'
import { Tekst, type Nummers } from '../actiepunten/verwijzingen.tsx'
import { huidigeKeuze, PersonenKeuze, PrioBadge, StatusKeuze, type Gekozen } from '../actiepunten/views.tsx'
import { ALV, BESLUITEN, NieuwFormulier } from '../lijsten/eenvoudig.tsx'
import { NieuwOnderwerp } from '../lijsten/overig.tsx'
import type { Stop, VergaderingRij } from './queries.ts'

export const SOORT = { bestuur: 'Bestuursvergadering', alv: 'ALV' }

const aantalPunten = (n: number) =>
  n === 0 ? 'Geen actiepunten besproken' : n === 1 ? '1 actiepunt besproken' : `${n} actiepunten besproken`

export const VergaderingLijst = ({ vergaderingen }: { vergaderingen: VergaderingRij[] }) =>
  vergaderingen.length === 0 ? (
    <p class="leeg">Er zijn nog geen vergaderingen.</p>
  ) : (
    <ul class="lijstvlak">
      {vergaderingen.map((v) => (
        <li class="vergadering">
          <h3>
            <a href={`/vergaderingen/${v.id}`}>{toonDatumLang(v.datum)}</a>{' '}
            {v.type === 'alv' && <span class="badge">ALV</span>}
          </h3>
          <span>
            {aantalPunten(v.besproken)}
            {v.besluiten > 0 && (v.besluiten === 1 ? ', 1 besluit' : `, ${v.besluiten} besluiten`)}
          </span>
          <small>{v.aanwezigen ?? 'Aanwezigen onbekend'}</small>
        </li>
      ))}
    </ul>
  )

// --- Formulier --------------------------------------------------------------

export type VergaderingInvoer = { datum: string; type: string; notities: string }

export const VergaderingFormulier = (p: {
  invoer: VergaderingInvoer
  gebruikers: Persoon[]
  huidig: Eigenaar[]
  gekozen: Gekozen
  knop: string
  terug: string
}) => (
  <form method="post" class="kaart">
    <label>
      Datum
      <input type="date" name="datum" value={p.invoer.datum} required />
    </label>
    <label>
      Soort
      <select name="type">
        {Object.entries(SOORT).map(([waarde, label]) => (
          <option value={waarde} selected={p.invoer.type === waarde}>
            {label}
          </option>
        ))}
      </select>
    </label>
    <PersonenKeuze legenda="Aanwezig" gebruikers={p.gebruikers} huidig={p.huidig} gekozen={p.gekozen} />
    <label>
      Notities
      <textarea name="notities" rows={4} maxlength={10000} placeholder="Mag leeg blijven">
        {p.invoer.notities}
      </textarea>
    </label>
    <div class="rij">
      <button>{p.knop}</button>
      <a href={p.terug}>Annuleren</a>
    </div>
  </form>
)

// --- Doorlopen --------------------------------------------------------------

export const Doorlopen = (p: {
  vergadering: VergaderingRij
  stops: Stop[]
  punt: Actiepunt
  eigenaren: Eigenaar[]
  updates: Update[]
  gebruikers: Persoon[]
  nummers: Nummers
  /** Waar "Overslaan" naartoe gaat. */
  verder: string
  /** Mag besluiten, ALV-punten en overige punten vastleggen. */
  lijsten?: boolean
  invoer?: { tekst: string; status: string; gekozen: Gekozen }
}) => {
  const basis = `/vergaderingen/${p.vergadering.id}/doorlopen`
  const hier = `${basis}?punt=${p.punt.nummer}`
  const nu = p.updates.filter((u) => u.meeting_id === p.vergadering.id)
  const eerder = p.updates.filter((u) => u.meeting_id !== p.vergadering.id).slice(0, 4)
  return (
    <>
      <nav class="voortgang" aria-label="Actiepunten in deze vergadering">
        <p>
          <a href={`/vergaderingen/${p.vergadering.id}`}>
            {SOORT[p.vergadering.type]} {toonDatumLang(p.vergadering.datum)}
          </a>
          <span>
            {p.stops.filter((s) => s.besproken).length} van {p.stops.length} besproken
          </span>
        </p>
        <div class="ramenrij">
          {p.stops.map((s) => (
            <a
              href={`${basis}?punt=${s.nummer}`}
              class={s.besproken ? 'raam aan' : 'raam'}
              title={s.titel}
              aria-label={`${s.titel}${s.besproken ? ' (besproken)' : ''}`}
              aria-current={s.nummer === p.punt.nummer ? 'step' : undefined}
            />
          ))}
        </div>
      </nav>

      {(p.punt.prio === 1 || p.punt.beschrijving) && (
        <div class="inleiding">
          {p.punt.prio === 1 && <PrioBadge prio={1} />}
          {p.punt.beschrijving && <Tekst tekst={p.punt.beschrijving} nummers={p.nummers} />}
        </div>
      )}

      <form method="post" action={`${basis}/${p.punt.nummer}`} class="kaart bespreken">
        <input type="hidden" name="was_status" value={p.punt.status} />
        <input type="hidden" name="was_eigenaren" value={eigenarenSleutel(p.eigenaren)} />
        <div class="bespreken-tekst">
          {nu.length > 0 && (
            <div>
              <strong>Deze vergadering</strong>
              {nu.map((u) => (
                <div class={u.soort === 'tekst' ? undefined : 'systeem'}>
                  <Tekst tekst={u.tekst} nummers={p.nummers} />
                  {u.soort === 'tekst' && (
                    <a
                      href={`/actiepunten/${p.punt.nummer}/updates/${u.id}/bewerken?terug=${encodeURIComponent(hier)}`}
                    >
                      Bewerken
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
          <label>
            {nu.length > 0 ? 'Nog een update' : 'Update'}
            <textarea name="tekst" rows={5} maxlength={10000} autofocus>
              {p.invoer?.tekst ?? ''}
            </textarea>
          </label>
        </div>
        <div class="bespreken-keuzes">
          <StatusKeuze status={(p.invoer?.status as Actiepunt['status']) ?? p.punt.status} />
          <PersonenKeuze
            legenda="Eigenaren"
            gebruikers={p.gebruikers}
            huidig={p.eigenaren}
            gekozen={p.invoer?.gekozen ?? huidigeKeuze(p.eigenaren)}
          />
        </div>
        <div class="rij knoppen">
          <button>Opslaan en volgende</button>
          <a href={p.verder}>Overslaan</a>
          <a href={`/actiepunten/nieuw?vergadering=${p.vergadering.id}`}>Nieuw actiepunt</a>
          <a href={`/vergaderingen/${p.vergadering.id}`}>Stoppen</a>
        </div>
        <section class="eerder">
          <h2>Eerder</h2>
          {eerder.length === 0 ? (
            <p class="leeg">Nog geen eerdere updates.</p>
          ) : (
            <ol class="tijdlijn">
              {eerder.map((u) => (
                <li class={u.soort === 'tekst' ? undefined : 'systeem'}>
                  <time datetime={u.datum}>{toonDatum(u.datum)}</time>
                  <Tekst tekst={u.tekst} nummers={p.nummers} />
                </li>
              ))}
            </ol>
          )}
          <a href={`/actiepunten/${p.punt.nummer}`}>Hele tijdlijn</a>
        </section>
      </form>

      {p.lijsten && (
        <section class="ook-vastleggen" aria-label="Ook vastleggen in deze vergadering">
          <h2>Ook vastleggen</h2>
          <div class="drie">
            <NieuwFormulier k={BESLUITEN} vergadering={p.vergadering.id} terug={hier} />
            <NieuwFormulier k={ALV} vergadering={p.vergadering.id} terug={hier} />
            <NieuwOnderwerp vergadering={p.vergadering.id} terug={hier} />
          </div>
        </section>
      )}
    </>
  )
}
