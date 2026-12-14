import { toonDatum, toonDatumLang } from '../../core/datum.ts'
import { STATUS_LABELS, STATUSSEN } from '../actiepunten/queries.ts'
import { PrioBadge, StatusBadge } from '../actiepunten/views.tsx'
import { SOORT } from '../vergaderingen/views.tsx'
import { BEGIN, fragment, type Treffer, type VergaderingTreffer, type ZoekFilter } from './queries.ts'

const Gemarkeerd = ({ tekst, heel }: { tekst: string; heel?: boolean }) => (
  <>
    {fragment(tekst, 80, heel ? Infinity : 260).map((d) =>
      d.raak ? <mark>{d.tekst}</mark> : d.tekst,
    )}
  </>
)

export const ZoekVeld = ({ q = '', focus }: { q?: string; focus?: boolean }) => (
  <div class="zoekveld">
    <input
      type="search"
      name="q"
      value={q}
      maxlength={200}
      aria-label="Zoeken"
      placeholder="Zoek in actiepunten, updates en vergaderingen"
      autofocus={focus}
    />
    <button>Zoeken</button>
  </div>
)

const Keuze = (p: { label: string; naam: string; waarde: string; opties: [string, string][] }) => (
  <label>
    {p.label}
    <select name={p.naam}>
      <option value="">Alle</option>
      {p.opties.map(([waarde, label]) => (
        <option value={waarde} selected={p.waarde === waarde}>
          {label}
        </option>
      ))}
    </select>
  </label>
)

export const ZoekFormulier = (p: {
  q: string
  filter: ZoekFilter
  eigenaren: { sleutel: string; naam: string }[]
}) => (
  <form action="/zoeken" class="kaart zoeken" role="search">
    <ZoekVeld q={p.q} focus={!p.q} />
    <div class="zoekfilters">
      <label>
        Vanaf
        <input type="date" name="van" value={p.filter.van} />
      </label>
      <label>
        Tot en met
        <input type="date" name="tot" value={p.filter.tot} />
      </label>
      <Keuze
        label="Eigenaar"
        naam="eigenaar"
        waarde={p.filter.eigenaar}
        opties={[
          ...p.eigenaren.map((e): [string, string] => [e.sleutel, e.naam]),
          ['geen', 'Niemand'],
        ]}
      />
      <Keuze
        label="Status"
        naam="status"
        waarde={p.filter.status}
        opties={STATUSSEN.map((s) => [s, STATUS_LABELS[s]])}
      />
      <Keuze
        label="Prio"
        naam="prio"
        waarde={p.filter.prio ? String(p.filter.prio) : ''}
        opties={[
          ['1', '1'],
          ['2', '2'],
        ]}
      />
      <Keuze label="Vergadering" naam="type" waarde={p.filter.type} opties={Object.entries(SOORT)} />
    </div>
  </form>
)

const MAX_PER_PUNT = 3

const PuntTreffer = ({ treffers }: { treffers: Treffer[] }) => {
  const punt = treffers[0]!
  const url = `/actiepunten/${punt.nummer}`
  const eigen = treffers.find((t) => t.soort === 'actiepunt')
  const updates = treffers.filter((t) => t.soort === 'update')
  const rest = updates.length - MAX_PER_PUNT
  return (
    <li class="treffer">
      <h3>
        <a href={url}>{eigen ? <Gemarkeerd tekst={eigen.gemarkeerde_titel} heel /> : punt.titel}</a>{' '}
        {punt.prio === 1 && <PrioBadge prio={1} />}{' '}
        {punt.status !== 'open' && <StatusBadge status={punt.status} />}
      </h3>
      {eigen?.tekst.includes(BEGIN) && (
        <p>
          <Gemarkeerd tekst={eigen.tekst} />
        </p>
      )}
      {updates.slice(0, MAX_PER_PUNT).map((u) => (
        <p>
          <a href={`${url}#update-${u.ref_id}`}>
            <time datetime={u.datum}>{toonDatum(u.datum)}</time>
          </a>{' '}
          <Gemarkeerd tekst={u.tekst} />
        </p>
      ))}
      {rest > 0 && (
        <p>
          <a href={url}>{rest === 1 ? 'Nog 1 update' : `Nog ${rest} updates`} met deze zoekterm</a>
        </p>
      )}
    </li>
  )
}

export const Resultaten = (p: {
  punten: Treffer[][]
  vergaderingen: VergaderingTreffer[]
  afgekapt: boolean
}) =>
  p.punten.length + p.vergaderingen.length === 0 ? (
    <p class="leeg">Niets gevonden. Probeer een korter woord, of zet een filter op Alle.</p>
  ) : (
    <>
      {p.afgekapt && (
        <p class="leeg">Er zijn meer treffers dan hier passen. Voeg een woord of filter toe.</p>
      )}
      {p.punten.length > 0 && (
        <section>
          <h2>
            Actiepunten <small>{p.punten.length}</small>
          </h2>
          <ul class="lijstvlak">
            {p.punten.map((t) => (
              <PuntTreffer treffers={t} />
            ))}
          </ul>
        </section>
      )}
      {p.vergaderingen.length > 0 && (
        <section>
          <h2>
            Vergaderingen <small>{p.vergaderingen.length}</small>
          </h2>
          <ul class="lijstvlak">
            {p.vergaderingen.map((v) => (
              <li class="treffer">
                <h3>
                  <a href={`/vergaderingen/${v.id}`}>
                    {SOORT[v.type]} {toonDatumLang(v.datum)}
                  </a>
                </h3>
                <p>
                  <Gemarkeerd tekst={v.tekst} />
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
