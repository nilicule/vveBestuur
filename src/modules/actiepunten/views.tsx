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

export const Overzicht = (p: {
  punten: LijstRij[]
  verdeling: Verdeling[]
  filter: Filter
  magSchrijven: boolean
}) => (
  <>
    {p.magSchrijven && (
      <p>
        <a class="knop" href="/actiepunten/nieuw">
          Nieuw actiepunt
        </a>
      </p>
    )}
    <nav class="filters" aria-label="Filters">
      <div class="rij">
        <span class="filternaam">Persoon</span>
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
      <div class="rij">
        <span class="filternaam">Status</span>
        {(['lopend', ...STATUSSEN, 'alle'] as const).map((s) => (
          <Chip href={filterUrl(p.filter, { status: s })} aan={p.filter.status === s}>
            {s === 'lopend' ? 'Niet afgerond' : s === 'alle' ? 'Alle' : STATUS_LABELS[s]}
          </Chip>
        ))}
      </div>
      <div class="rij">
        <span class="filternaam">Prio</span>
        {([null, 1, 2] as const).map((n) => (
          <Chip href={filterUrl(p.filter, { prio: n })} aan={p.filter.prio === n}>
            {n ?? 'Alle'}
          </Chip>
        ))}
      </div>
    </nav>
    {p.punten.length === 0 ? (
      <p>Geen actiepunten met deze filters.</p>
    ) : (
      <div class="tabel">
        <table>
          <thead>
            <tr>
              <th>Actiepunt</th>
              <th>Wie</th>
              <th>Prio</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {p.punten.map((a) => (
              <tr>
                <td>
                  <a href={`/actiepunten/${a.nummer}`}>{a.titel}</a>
                  <div class="laatste">
                    {a.laatste_tekst
                      ? `${toonDatum(a.laatste_datum!)}: ${a.laatste_tekst.split('\n')[0]}`
                      : 'Nog geen updates'}
                  </div>
                </td>
                <td>{a.eigenaren ?? <small>niemand</small>}</td>
                <td>
                  <PrioBadge prio={a.prio} />
                </td>
                <td>
                  <StatusBadge status={a.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </>
)

// --- Formulieronderdelen ----------------------------------------------------

export type Gekozen = { ids: number[]; vrij: string }

const EigenarenKeuze = (p: { gebruikers: Persoon[]; huidig: Eigenaar[]; gekozen: Gekozen }) => {
  // Een gedeactiveerde eigenaar blijft zichtbaar zolang die nog aan het punt hangt.
  const oud = p.huidig
    .filter((e) => e.user_id !== null && !p.gebruikers.some((g) => g.id === e.user_id))
    .map((e) => ({ id: e.user_id!, naam: `${e.naam} (gedeactiveerd)` }))
  return (
    <>
      <fieldset>
        <legend>Eigenaren</legend>
        {[...p.gebruikers, ...oud].map((g) => (
          <label class="vink">
            <input type="checkbox" name="gebruiker" value={g.id} checked={p.gekozen.ids.includes(g.id)} />
            {g.naam}
          </label>
        ))}
      </fieldset>
      <label>
        Iemand anders <small>meerdere namen scheiden met een komma</small>
        <input name="vrij" value={p.gekozen.vrij} maxlength={500} />
      </label>
    </>
  )
}

const VergaderingKeuze = (p: { vergaderingen: Vergadering[]; gekozen?: string }) => (
  <label>
    Vergadering
    <select name="vergadering">
      <option value="">Geen (datum van vandaag)</option>
      {p.vergaderingen.map((v) => (
        <option value={v.id} selected={String(v.id) === p.gekozen}>
          {toonDatum(v.datum)} · {v.type === 'alv' ? 'ALV' : 'bestuur'}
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
    {p.eigenaren && <EigenarenKeuze {...p.eigenaren} huidig={[]} />}
    <div class="rij">
      <button>Opslaan</button>
      <a href={p.terug}>Annuleren</a>
    </div>
  </form>
)

export const UpdateFormulier = (p: { tekst: string; terug: string }) => (
  <form method="post" class="kaart">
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

// --- Detail -----------------------------------------------------------------

/** Ingevulde waarden die na een fout terug in het formulier moeten. */
export type Concept = { tekst?: string; vergadering?: string; toelichting?: string; gekozen?: Gekozen }

export const Detail = (p: {
  punt: Actiepunt
  eigenaren: Eigenaar[]
  updates: Update[]
  gebruikers: Persoon[]
  vergaderingen: Vergadering[]
  nummers: Nummers
  magSchrijven: boolean
  magToewijzen: boolean
  concept: Concept
}) => {
  const basis = `/actiepunten/${p.punt.nummer}`
  const gekozen = p.concept.gekozen ?? {
    ids: p.eigenaren.flatMap((e) => e.user_id ?? []),
    vrij: p.eigenaren.filter((e) => e.user_id === null).map((e) => e.naam).join(', '),
  }
  return (
    <>
      <p class="rij">
        <PrioBadge prio={p.punt.prio} />
        <StatusBadge status={p.punt.status} />
        <span>
          {p.eigenaren.length
            ? p.eigenaren.map((e) => e.naam + (e.actief ? '' : ' (gedeactiveerd)')).join(', ')
            : 'Nog niet toegewezen'}
        </span>
        {p.punt.closed_at && <small>afgesloten op {toonDatum(p.punt.closed_at)}</small>}
        {p.magSchrijven && <a href={`${basis}/bewerken`}>Bewerken</a>}
        <small title="Verwijs in een tekst naar dit punt met #nummer">#{p.punt.nummer}</small>
      </p>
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
              <button>Toevoegen</button>
            </form>
          )}
          {p.updates.length === 0 && <p>Nog geen updates.</p>}
          <ol class="tijdlijn">
            {p.updates.map((u) => (
              <li class={u.soort === 'tekst' ? undefined : 'systeem'}>
                <div class="wanneer">
                  <time datetime={u.datum}>{toonDatum(u.datum)}</time>
                  {u.meeting_id && (u.meeting_type === 'alv' ? ' · ALV' : ' · bestuursvergadering')}
                  {u.auteur && ` · ${u.auteur}`}
                  {p.magSchrijven && u.soort === 'tekst' && (
                    <>
                      {' · '}
                      <a href={`${basis}/updates/${u.id}/bewerken`}>bewerken</a>
                    </>
                  )}
                </div>
                <Tekst tekst={u.tekst} nummers={p.nummers} />
              </li>
            ))}
          </ol>
        </section>

        {p.magSchrijven && (
          <aside>
            <h2>Status</h2>
            <form method="post" action={`${basis}/status`} class="kaart">
              <label>
                Status
                <select name="status">
                  {STATUSSEN.map((s) => (
                    <option value={s} selected={s === p.punt.status}>
                      {STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Toelichting <small>mag leeg</small>
                <input name="toelichting" maxlength={2000} />
              </label>
              <VergaderingKeuze vergaderingen={p.vergaderingen} />
              <button>Status opslaan</button>
            </form>
            {p.magToewijzen && (
              <>
                <h2>Toewijzen</h2>
                <form method="post" action={`${basis}/eigenaren`} class="kaart">
                  <EigenarenKeuze gebruikers={p.gebruikers} huidig={p.eigenaren} gekozen={gekozen} />
                  <label>
                    Toelichting <small>mag leeg</small>
                    <input
                      name="toelichting"
                      value={p.concept.toelichting ?? ''}
                      maxlength={2000}
                      placeholder="Overgenomen van…"
                    />
                  </label>
                  <VergaderingKeuze vergaderingen={p.vergaderingen} />
                  <button>Toewijzen</button>
                </form>
              </>
            )}
          </aside>
        )}
      </div>
    </>
  )
}
