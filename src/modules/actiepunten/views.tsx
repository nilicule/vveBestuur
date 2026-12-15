import type { Child } from 'hono/jsx'
import { toonDatum } from '../../core/datum.ts'
import {
  STATUS_LABELS,
  STATUSSEN,
  type Actiepunt,
  type Eigenaar,
  type Filter,
  type LijstRij,
  type Persoon,
  type Status,
  type Update,
  type Verdeling,
  type Vergadering,
} from './queries.ts'
import { Ramen, RamenUitleg, StilBadge, type Ritme } from './ritme.tsx'
import { Tekst, type Nummers } from './verwijzingen.tsx'

export const StatusBadge = ({ status }: { status: Status }) => (
  <span class={`badge status-${status}`}>{STATUS_LABELS[status]}</span>
)
export const PrioBadge = ({ prio }: { prio: 1 | 2 }) => (
  <span class={`badge prio-${prio}`}>Prio {prio}</span>
)

// --- Overzicht --------------------------------------------------------------

const filterUrl = (f: Filter, wijziging: Partial<Filter>) => {
  const n = { ...f, ...wijziging }
  const q = new URLSearchParams()
  if (n.eigenaar) q.set('eigenaar', n.eigenaar)
  if (n.status !== 'lopend') q.set('status', n.status)
  if (n.prio) q.set('prio', String(n.prio))
  return q.size ? `/actiepunten?${q}` : '/actiepunten'
}

const Chip = ({ href, aan, children }: { href: string; aan: boolean; children: Child }) => (
  <a class="chip" href={href} aria-current={aan ? 'true' : undefined}>
    {children}
  </a>
)

/** Een taak als lijstregel, met optioneel een blok snelle acties eronder. */
export const TaakRij = (p: {
  punt: LijstRij
  ritme: Ritme
  toonEigenaren?: boolean
  children?: Child
}) => (
  <li class="taak">
    <div>
      <h3>
        <a href={`/actiepunten/${p.punt.nummer}`}>{p.punt.titel}</a>
      </h3>
      <div class="laatste">
        {p.punt.laatste_tekst ? (
          <>
            <time datetime={p.punt.laatste_datum!}>{toonDatum(p.punt.laatste_datum!)}</time>{' '}
            {p.punt.laatste_tekst.split('\n')[0]}
          </>
        ) : (
          'Nog geen updates'
        )}
      </div>
      <div class="labels">
        {p.toonEigenaren && <span class="eigenaren">{p.punt.eigenaren ?? 'Niemand toegewezen'}</span>}
        {p.punt.prio === 1 && <PrioBadge prio={1} />}
        {p.punt.status !== 'open' && <StatusBadge status={p.punt.status} />}
        <StilBadge punt={p.punt} ritme={p.ritme} />
      </div>
    </div>
    {p.punt.status !== 'afgerond' && <Ramen ritme={p.ritme} />}
    {p.children}
  </li>
)

export const Overzicht = (p: {
  punten: LijstRij[]
  verdeling: Verdeling[]
  filter: Filter
  ritmeVan: (punt: LijstRij) => Ritme
  magSchrijven: boolean
}) => (
  <>
    {p.magSchrijven && (
      <a class="knop" href="/actiepunten/nieuw">
        Nieuw actiepunt
      </a>
    )}
    <nav class="filters" aria-label="Filters">
      <div class="rij">
        <span class="filternaam">Wie</span>
        <div class="keuzes">
          <Chip href={filterUrl(p.filter, { eigenaar: '' })} aan={!p.filter.eigenaar}>
            Iedereen
          </Chip>
          {p.verdeling.map((v) => (
            <Chip
              href={filterUrl(p.filter, { eigenaar: v.sleutel })}
              aan={p.filter.eigenaar === v.sleutel}
            >
              {v.naam} <small>{v.aantal}</small>
            </Chip>
          ))}
        </div>
      </div>
      <div class="rij">
        <span class="filternaam">Status</span>
        <div class="keuzes">
          {(['lopend', ...STATUSSEN, 'alle'] as const).map((s) => (
            <Chip href={filterUrl(p.filter, { status: s })} aan={p.filter.status === s}>
              {s === 'lopend' ? 'Niet afgerond' : s === 'alle' ? 'Alle' : STATUS_LABELS[s]}
            </Chip>
          ))}
        </div>
      </div>
      <div class="rij">
        <span class="filternaam">Prio</span>
        <div class="keuzes">
          {([null, 1, 2] as const).map((n) => (
            <Chip href={filterUrl(p.filter, { prio: n })} aan={p.filter.prio === n}>
              {n ?? 'Alle'}
            </Chip>
          ))}
        </div>
      </div>
    </nav>
    {p.punten.length === 0 ? (
      <p class="leeg">Geen actiepunten met deze filters.</p>
    ) : (
      <>
        <ul class="lijstvlak">
          {p.punten.map((a) => (
            <TaakRij punt={a} ritme={p.ritmeVan(a)} toonEigenaren />
          ))}
        </ul>
        <RamenUitleg />
      </>
    )}
  </>
)

// --- Formulieronderdelen ----------------------------------------------------

export type Gekozen = { ids: number[]; vrij: string }

export const PersonenKeuze = (p: {
  legenda: string
  gebruikers: Persoon[]
  huidig: Eigenaar[]
  gekozen: Gekozen
}) => {
  // Wie gedeactiveerd is, blijft zichtbaar zolang die nog gekozen is.
  const oud = p.huidig
    .filter((e) => e.user_id !== null && !p.gebruikers.some((g) => g.id === e.user_id))
    .map((e) => ({ id: e.user_id!, naam: `${e.naam} (gedeactiveerd)` }))
  return (
    <>
      <fieldset>
        <legend>{p.legenda}</legend>
        {[...p.gebruikers, ...oud].map((g) => (
          <label class="vink">
            <input type="checkbox" name="gebruiker" value={g.id} checked={p.gekozen.ids.includes(g.id)} />
            {g.naam}
          </label>
        ))}
      </fieldset>
      <label>
        Iemand anders <small>Scheid meerdere namen met een komma</small>
        <input name="vrij" value={p.gekozen.vrij} maxlength={500} />
      </label>
    </>
  )
}

export const VergaderingKeuze = (p: {
  vergaderingen: Vergadering[]
  gekozen?: string
  leeg?: string
}) => (
  <label>
    Vergadering
    <select name="vergadering">
      <option value="">{p.leeg ?? 'Geen (datum van vandaag)'}</option>
      {p.vergaderingen.map((v) => (
        <option value={v.id} selected={String(v.id) === p.gekozen}>
          {toonDatum(v.datum)} ({v.type === 'alv' ? 'ALV' : 'bestuur'})
        </option>
      ))}
    </select>
  </label>
)

export type PuntInvoer = { titel: string; beschrijving: string; prio: string }

export const PuntFormulier = (p: {
  invoer: PuntInvoer
  eigenaren?: { gebruikers: Persoon[]; gekozen: Gekozen }
  terug: string
}) => (
  <form method="post" class="kaart">
    <label>
      Titel
      <input name="titel" value={p.invoer.titel} maxlength={200} required autofocus />
    </label>
    <label>
      Beschrijving
      <textarea name="beschrijving" rows={5} maxlength={10000}>
        {p.invoer.beschrijving}
      </textarea>
    </label>
    <label>
      Prio
      <select name="prio">
        {['1', '2'].map((n) => (
          <option value={n} selected={p.invoer.prio === n}>
            {n}
          </option>
        ))}
      </select>
    </label>
    {p.eigenaren && <PersonenKeuze legenda="Eigenaren" {...p.eigenaren} huidig={[]} />}
    <div class="rij">
      <button>Opslaan</button>
      <a href={p.terug}>Annuleren</a>
    </div>
  </form>
)

export const UpdateFormulier = (p: { tekst: string; terug: string }) => (
  <form method="post" class="kaart">
    <input type="hidden" name="terug" value={p.terug} />
    <label>
      Update
      <textarea name="tekst" rows={6} maxlength={10000} required autofocus>
        {p.tekst}
      </textarea>
    </label>
    <div class="rij">
      <button>Opslaan</button>
      <a href={p.terug}>Annuleren</a>
    </div>
  </form>
)

// --- Snelle acties (dashboard) ----------------------------------------------

export const StatusKeuze = ({ status }: { status: Status }) => (
  <label>
    Status
    <select name="status">
      {STATUSSEN.map((s) => (
        <option value={s} selected={s === status}>
          {STATUS_LABELS[s]}
        </option>
      ))}
    </select>
  </label>
)

export const huidigeKeuze = (eigenaren: Eigenaar[]): Gekozen => ({
  ids: eigenaren.flatMap((e) => e.user_id ?? []),
  vrij: eigenaren.filter((e) => e.user_id === null).map((e) => e.naam).join(', '),
})

export const SnelleActies = (p: {
  punt: Actiepunt
  eigenaren: Eigenaar[]
  gebruikers: Persoon[]
  terug: string
}) => {
  const basis = `/actiepunten/${p.punt.nummer}`
  const Terug = () => <input type="hidden" name="terug" value={p.terug} />
  return (
    <details class="snel" name="snel">
      <summary>Bijwerken</summary>
      <div class="snelvak">
        <form method="post" action={`${basis}/updates`}>
          <Terug />
          <label>
            Nieuwe update
            <textarea name="tekst" rows={4} maxlength={10000} required />
          </label>
          <button>Update toevoegen</button>
        </form>
        <form method="post" action={`${basis}/status`}>
          <Terug />
          <StatusKeuze status={p.punt.status} />
          <button class="stil">Status opslaan</button>
        </form>
        <form method="post" action={`${basis}/eigenaren`}>
          <Terug />
          <PersonenKeuze legenda="Eigenaren"
            gebruikers={p.gebruikers}
            huidig={p.eigenaren}
            gekozen={huidigeKeuze(p.eigenaren)}
          />
          <button class="stil">Toewijzen</button>
        </form>
      </div>
    </details>
  )
}

// --- Detail -----------------------------------------------------------------

/** Ingevulde waarden die na een fout terug in het formulier moeten. */
export type Concept = { tekst?: string; vergadering?: string; toelichting?: string; gekozen?: Gekozen }

export const Detail = (p: {
  punt: Actiepunt
  eigenaren: Eigenaar[]
  updates: Update[]
  ritme: Ritme
  gebruikers: Persoon[]
  vergaderingen: Vergadering[]
  nummers: Nummers
  magSchrijven: boolean
  magToewijzen: boolean
  concept: Concept
}) => {
  const basis = `/actiepunten/${p.punt.nummer}`
  const gekozen = p.concept.gekozen ?? huidigeKeuze(p.eigenaren)
  return (
    <>
      <div class="feiten">
        <PrioBadge prio={p.punt.prio} />
        <StatusBadge status={p.punt.status} />
        <StilBadge punt={p.punt} ritme={p.ritme} />
        <span>
          {p.eigenaren.length
            ? p.eigenaren.map((e) => e.naam + (e.actief ? '' : ' (gedeactiveerd)')).join(', ')
            : 'Niemand toegewezen'}
        </span>
        {p.punt.closed_at && <small>Afgesloten op {toonDatum(p.punt.closed_at)}</small>}
        {p.magSchrijven && <a href={`${basis}/bewerken`}>Bewerken</a>}
        <small title="Verwijs in een tekst naar dit punt met #nummer">#{p.punt.nummer}</small>
      </div>
      {p.punt.beschrijving && <Tekst tekst={p.punt.beschrijving} nummers={p.nummers} />}

      <div class={p.magSchrijven ? 'kolommen' : undefined}>
        <section>
          <h2>Tijdlijn</h2>
          {p.magSchrijven && (
            <form method="post" action={`${basis}/updates`} class="kaart">
              <label>
                Nieuwe update
                <textarea name="tekst" rows={3} maxlength={10000} required>
                  {p.concept.tekst ?? ''}
                </textarea>
              </label>
              <VergaderingKeuze vergaderingen={p.vergaderingen} gekozen={p.concept.vergadering} />
              <button>Update toevoegen</button>
            </form>
          )}
          {p.updates.length === 0 && <p class="leeg">Nog geen updates.</p>}
          <ol class="tijdlijn">
            {p.updates.map((u) => {
              const datum = <time datetime={u.datum}>{toonDatum(u.datum)}</time>
              return (
                <li id={`update-${u.id}`} class={u.soort === 'tekst' ? undefined : 'systeem'}>
                  <div>{u.meeting_id ? <a href={`/vergaderingen/${u.meeting_id}`}>{datum}</a> : datum}</div>
                  <div>
                    <Tekst tekst={u.tekst} nummers={p.nummers} />
                    <div class="door">
                      {u.auteur && <span>{u.auteur}</span>}
                      {u.meeting_type === 'alv' && <span>ALV</span>}
                      {p.magSchrijven && u.soort === 'tekst' && (
                        <a href={`${basis}/updates/${u.id}/bewerken`}>Bewerken</a>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
        </section>

        {p.magSchrijven && (
          <aside>
            <form method="post" action={`${basis}/status`} class="kaart">
              <StatusKeuze status={p.punt.status} />
              <label>
                Toelichting
                <input name="toelichting" maxlength={2000} placeholder="Mag leeg blijven" />
              </label>
              <VergaderingKeuze vergaderingen={p.vergaderingen} />
              <button>Status opslaan</button>
            </form>
            {p.magToewijzen && (
              <form method="post" action={`${basis}/eigenaren`} class="kaart">
                <PersonenKeuze legenda="Eigenaren" gebruikers={p.gebruikers} huidig={p.eigenaren} gekozen={gekozen} />
                <label>
                  Toelichting
                  <input
                    name="toelichting"
                    value={p.concept.toelichting ?? ''}
                    maxlength={2000}
                    placeholder="Bijvoorbeeld: overgenomen van…"
                  />
                </label>
                <VergaderingKeuze vergaderingen={p.vergaderingen} />
                <button>Toewijzen</button>
              </form>
            )}
          </aside>
        )}
      </div>
    </>
  )
}
