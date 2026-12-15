import { toonDatum, toonDatumLang } from '../../core/datum.ts'
import { STATUS_LABELS, STATUSSEN } from '../actiepunten/queries.ts'
import { PrioBadge, StatusBadge } from '../actiepunten/views.tsx'
import { SOORT } from '../vergaderingen/views.tsx'
import {
  BEGIN,
  fragment,
  type LijstTreffer,
  type OverigTreffer,
  type Treffer,
  type VergaderingTreffer,
  type ZoekFilter,
} from './queries.ts'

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
      placeholder="Zoek in actiepunten, besluiten, vergaderingen en meer"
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

const OverigRegel = ({ treffers }: { treffers: OverigTreffer[] }) => {
  const eerste = treffers[0]!
  const url = `/overig/${eerste.topic_id}`
  const eigen = treffers.find((t) => t.soort === 'overig')
  const updates = treffers.filter((t) => t.soort === 'overig_update')
  const rest = updates.length - MAX_PER_PUNT
  return (
    <li class="treffer">
      <h3>
        <a href={url}>{eigen ? <Gemarkeerd tekst={eigen.gemarkeerde_titel} heel /> : eerste.punt}</a>
      </h3>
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

const LijstRegel = ({ t }: { t: LijstTreffer }) => (
  <li class="treffer">
    <p>
      {t.meeting_id ? (
        <a href={`/vergaderingen/${t.meeting_id}`}>
          <time datetime={t.datum}>{toonDatum(t.datum)}</time>
        </a>
      ) : (
        <time datetime={t.datum}>{toonDatum(t.datum)}</time>
      )}{' '}
      {t.afgehandeld && <span class="badge">Afgehandeld</span>} <Gemarkeerd tekst={t.tekst} />
    </p>
  </li>
)

const Groep = (p: { titel: string; aantal: number; link?: string; children: unknown }) =>
  p.aantal === 0 ? null : (
    <section class="groep">
      <div class="kopregel">
        <h2>
          {p.titel} <small>{p.aantal}</small>
        </h2>
        {p.link && <a href={p.link}>Hele lijst</a>}
      </div>
      <ul class="lijstvlak">{p.children}</ul>
    </section>
  )

export const Resultaten = (p: {
  punten: Treffer[][]
  vergaderingen: VergaderingTreffer[]
  overig: OverigTreffer[][]
  besluiten: LijstTreffer[]
  alv: LijstTreffer[]
  afgekapt: boolean
}) =>
  p.punten.length + p.vergaderingen.length + p.overig.length + p.besluiten.length + p.alv.length === 0 ? (
    <p class="leeg">Niets gevonden. Probeer een korter woord, of zet een filter op Alle.</p>
  ) : (
    <>
      {p.afgekapt && (
        <p class="leeg">Er zijn meer treffers dan hier passen. Voeg een woord of filter toe.</p>
      )}
      <Groep titel="Actiepunten" aantal={p.punten.length}>
        {p.punten.map((t) => (
          <PuntTreffer treffers={t} />
        ))}
      </Groep>
      <Groep titel="Besluiten" aantal={p.besluiten.length} link="/besluiten">
        {p.besluiten.map((t) => (
          <LijstRegel t={t} />
        ))}
      </Groep>
      <Groep titel="Overige punten" aantal={p.overig.length}>
        {p.overig.map((t) => (
          <OverigRegel treffers={t} />
        ))}
      </Groep>
      <Groep titel="ALV-punten" aantal={p.alv.length} link="/alv">
        {p.alv.map((t) => (
          <LijstRegel t={t} />
        ))}
      </Groep>
      <Groep titel="Vergaderingen" aantal={p.vergaderingen.length}>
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
      </Groep>
    </>
  )
