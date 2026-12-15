import { auditRegel } from '../../core/audit.ts'
import { vandaag } from '../../core/datum.ts'
import type { Rol } from '../../core/permissies.ts'

export const STATUSSEN = ['open', 'on_hold', 'afgerond'] as const
export type Status = (typeof STATUSSEN)[number]
export const STATUS_LABELS: Record<Status, string> = {
  open: 'Open',
  on_hold: 'On hold',
  afgerond: 'Afgerond',
}
export const isStatus = (w: unknown): w is Status => STATUSSEN.includes(w as Status)

export type Actiepunt = {
  id: number
  nummer: number
  titel: string
  beschrijving: string
  prio: 1 | 2
  status: Status
  created_at: string
  closed_at: string | null
}
export type Eigenaar = { user_id: number | null; naam: string; actief: number }
export type Update = {
  id: number
  datum: string
  tekst: string
  soort: 'tekst' | 'toewijzing' | 'status'
  auteur: string | null
  meeting_id: number | null
  meeting_type: 'bestuur' | 'alv' | null
}
export type Vergadering = { id: number; datum: string; type: 'bestuur' | 'alv' }
export type Persoon = { id: number; naam: string }
/** Gekozen eigenaren uit een formulier. */
export type Keuze = { gebruikers: Persoon[]; vrij: string[] }

const rijen = <T>(r: D1Result | undefined) => (r?.results ?? []) as T[]

// --- Lezen ------------------------------------------------------------------

export type Filter = { eigenaar: string; status: Status | 'lopend' | 'alle'; prio: 1 | 2 | null }
export type LijstRij = Actiepunt & {
  eigenaren: string | null
  laatste_datum: string | null
  laatste_tekst: string | null
}
export type Verdeling = { sleutel: string; naam: string; aantal: number }

export async function lijst(db: D1Database, f: Filter) {
  const waar: string[] = []
  const waarden: unknown[] = []
  if (f.status === 'lopend') waar.push("a.status <> 'afgerond'")
  else if (f.status !== 'alle') {
    waar.push('a.status = ?')
    waarden.push(f.status)
  }
  if (f.prio) {
    waar.push('a.prio = ?')
    waarden.push(f.prio)
  }
  if (f.eigenaar === 'geen')
    waar.push('NOT EXISTS (SELECT 1 FROM action_item_owners o WHERE o.action_item_id = a.id)')
  else if (f.eigenaar) {
    const vrij = f.eigenaar.startsWith('naam:')
    waar.push(
      `EXISTS (SELECT 1 FROM action_item_owners o WHERE o.action_item_id = a.id AND o.${vrij ? 'naam_vrij' : 'user_id'} = ?)`,
    )
    waarden.push(vrij ? f.eigenaar.slice(5) : Number(f.eigenaar))
  }
  const [punten, verdeling] = await db.batch([
    db
      .prepare(
        `SELECT a.*, l.tekst AS laatste_tekst, COALESCE(m.datum, l.datum) AS laatste_datum,
           (SELECT group_concat(COALESCE(u.naam, o.naam_vrij), ', ' ORDER BY o.user_id IS NULL, u.naam)
            FROM action_item_owners o LEFT JOIN users u ON u.id = o.user_id
            WHERE o.action_item_id = a.id) AS eigenaren
         FROM action_items a
         LEFT JOIN action_item_updates l ON l.id = (
           SELECT x.id FROM action_item_updates x LEFT JOIN meetings xm ON xm.id = x.meeting_id
           WHERE x.action_item_id = a.id AND x.soort = 'tekst'
           ORDER BY COALESCE(xm.datum, x.datum) DESC, x.id DESC LIMIT 1)
         LEFT JOIN meetings m ON m.id = l.meeting_id
         ${waar.length ? `WHERE ${waar.join(' AND ')}` : ''}
         ORDER BY ${f.status === 'afgerond' ? 'a.closed_at DESC, a.nummer' : "a.status = 'afgerond', a.prio, a.nummer"}`,
      )
      .bind(...waarden),
    // Werkverdeling: lopende punten per persoon, en de punten zonder eigenaar.
    db.prepare(
      `SELECT CASE WHEN o.id IS NULL THEN 'geen'
                   WHEN o.user_id IS NULL THEN 'naam:' || o.naam_vrij
                   ELSE CAST(o.user_id AS TEXT) END AS sleutel,
              COALESCE(u.naam, o.naam_vrij, 'Niemand') AS naam, COUNT(*) AS aantal
       FROM action_items a
       LEFT JOIN action_item_owners o ON o.action_item_id = a.id
       LEFT JOIN users u ON u.id = o.user_id
       WHERE a.status <> 'afgerond'
       GROUP BY o.user_id, o.naam_vrij
       ORDER BY o.id IS NULL, o.user_id IS NULL, naam COLLATE NOCASE`,
    ),
  ])
  return { punten: rijen<LijstRij>(punten), verdeling: rijen<Verdeling>(verdeling) }
}

const EIGENAREN = `SELECT o.user_id, COALESCE(u.naam, o.naam_vrij) AS naam, COALESCE(u.actief, 1) AS actief
  FROM action_item_owners o LEFT JOIN users u ON u.id = o.user_id
  WHERE o.action_item_id = (SELECT id FROM action_items WHERE nummer = ?)
  ORDER BY o.user_id IS NULL, naam COLLATE NOCASE`

/** Het punt met zijn eigenaren: genoeg om een wijziging te controleren en uit te voeren. */
export async function zoek(db: D1Database, nummer: number) {
  const [punt, eigenaren] = await db.batch([
    db.prepare('SELECT * FROM action_items WHERE nummer = ?').bind(nummer),
    db.prepare(EIGENAREN).bind(nummer),
  ])
  const gevonden = rijen<Actiepunt>(punt)[0]
  return gevonden ? { punt: gevonden, eigenaren: rijen<Eigenaar>(eigenaren) } : null
}

/** Eigenaren van alle punten van een gebruiker, voor de snelle acties op het dashboard. */
export async function eigenarenPerPunt(db: D1Database, userId: number) {
  const { results } = await db
    .prepare(
      `SELECT o.action_item_id AS punt_id, o.user_id, COALESCE(u.naam, o.naam_vrij) AS naam,
              COALESCE(u.actief, 1) AS actief
       FROM action_item_owners o LEFT JOIN users u ON u.id = o.user_id
       WHERE o.action_item_id IN (SELECT action_item_id FROM action_item_owners WHERE user_id = ?)
       ORDER BY o.user_id IS NULL, naam COLLATE NOCASE`,
    )
    .bind(userId)
    .all<Eigenaar & { punt_id: number }>()
  return Map.groupBy(results, (e) => e.punt_id)
}

/** Alles wat de formulieren nodig hebben. */
export async function keuzes(db: D1Database) {
  const [gebruikers, vergaderingen, punten] = await db.batch([
    db.prepare('SELECT id, naam, rol FROM users WHERE actief = 1 ORDER BY naam COLLATE NOCASE'),
    db.prepare('SELECT id, datum, type FROM meetings ORDER BY datum DESC, id DESC LIMIT 12'),
    db.prepare('SELECT nummer, titel FROM action_items'),
  ])
  return {
    gebruikers: rijen<Persoon & { rol: Rol }>(gebruikers),
    vergaderingen: rijen<Vergadering>(vergaderingen),
    nummers: new Map(
      rijen<{ nummer: number; titel: string }>(punten).map((p) => [p.nummer, p.titel]),
    ),
  }
}

export const tijdlijn = async (db: D1Database, puntId: number) =>
  (
    await db
      .prepare(
        `SELECT x.id, COALESCE(m.datum, x.datum) AS datum, x.tekst, x.soort, u.naam AS auteur,
                x.meeting_id, m.type AS meeting_type
         FROM action_item_updates x
         LEFT JOIN meetings m ON m.id = x.meeting_id
         LEFT JOIN users u ON u.id = x.auteur_id
         WHERE x.action_item_id = ?
         ORDER BY COALESCE(m.datum, x.datum) DESC, x.id DESC`,
      )
      .bind(puntId)
      .all<Update>()
  ).results

export const actieveGebruikers = async (db: D1Database) =>
  (await db.prepare('SELECT id, naam FROM users WHERE actief = 1 ORDER BY naam COLLATE NOCASE').all<Persoon>()).results

export const zoekVergadering = (db: D1Database, id: number) =>
  db.prepare('SELECT id, datum, type FROM meetings WHERE id = ?').bind(id).first<Vergadering>()

export const zoekUpdate = (db: D1Database, puntId: number, id: number) =>
  db
    .prepare(
      "SELECT id, tekst, meeting_id FROM action_item_updates WHERE id = ? AND action_item_id = ? AND soort = 'tekst'",
    )
    .bind(id, puntId)
    .first<{ id: number; tekst: string; meeting_id: number | null }>()

// --- Schrijven --------------------------------------------------------------

export type Velden = { titel: string; beschrijving: string; prio: 1 | 2 }

const PUNT_OP_ID = '?'
// In dezelfde batch als de INSERT is het nieuwe punt altijd het hoogste id.
const NIEUWSTE_PUNT = '(SELECT MAX(id) FROM action_items)'

const eigenarenInvoegen = (db: D1Database, keuze: Keuze, puntId: number | null) => {
  const doel = puntId === null ? NIEUWSTE_PUNT : PUNT_OP_ID
  const id = puntId === null ? [] : [puntId]
  return [
    ...keuze.gebruikers.map((g) =>
      db
        .prepare(`INSERT INTO action_item_owners (action_item_id, user_id) VALUES (${doel}, ?)`)
        .bind(...id, g.id),
    ),
    ...keuze.vrij.map((naam) =>
      db
        .prepare(`INSERT INTO action_item_owners (action_item_id, naam_vrij) VALUES (${doel}, ?)`)
        .bind(...id, naam),
    ),
  ]
}

const updateInvoegen = (
  db: D1Database,
  puntId: number | null,
  u: { soort: Update['soort']; tekst: string; auteurId: number; vergadering: Vergadering | null },
) =>
  db
    .prepare(
      `INSERT INTO action_item_updates (action_item_id, meeting_id, datum, tekst, auteur_id, soort)
       VALUES (${puntId === null ? NIEUWSTE_PUNT : PUNT_OP_ID}, ?, ?, ?, ?, ?)`,
    )
    .bind(
      ...(puntId === null ? [] : [puntId]),
      u.vergadering?.id ?? null,
      u.vergadering?.datum ?? vandaag(),
      u.tekst,
      u.auteurId,
      u.soort,
    )

const namen = (k: Keuze) => [...k.gebruikers.map((g) => g.naam), ...k.vrij].join(', ') || 'niemand'

/** Geeft het nummer terug: automatisch het hoogste + 1. */
export async function maakAan(
  db: D1Database,
  auteurId: number,
  v: Velden,
  keuze: Keuze,
  vergadering: Vergadering | null = null,
) {
  const toegewezen = keuze.gebruikers.length + keuze.vrij.length > 0
  const [nieuw] = await db.batch([
    db
      .prepare(
        `INSERT INTO action_items (nummer, titel, beschrijving, prio, created_at)
         SELECT COALESCE(MAX(nummer), 0) + 1, ?, ?, ?, ? FROM action_items
         RETURNING nummer`,
      )
      .bind(v.titel, v.beschrijving, v.prio, vergadering?.datum ?? vandaag()),
    ...eigenarenInvoegen(db, keuze, null),
    ...(toegewezen
      ? [
          updateInvoegen(db, null, {
            soort: 'toewijzing',
            tekst: `Toegewezen aan ${namen(keuze)}.`,
            auteurId,
            vergadering,
          }),
        ]
      : []),
    db
      .prepare(
        `INSERT INTO audit_log (user_id, actie, entiteit, entiteit_id, details)
         VALUES (?, 'aangemaakt', 'actiepunt', ${NIEUWSTE_PUNT}, ?)`,
      )
      .bind(auteurId, JSON.stringify({ titel: v.titel, eigenaren: namen(keuze) })),
  ])
  return rijen<{ nummer: number }>(nieuw)[0]!.nummer
}

export async function bewerk(db: D1Database, auteurId: number, punt: Actiepunt, v: Velden) {
  const gewijzigd = (['titel', 'beschrijving', 'prio'] as const).filter((k) => v[k] !== punt[k])
  if (!gewijzigd.length) return
  await db.batch([
    db
      .prepare('UPDATE action_items SET titel = ?, beschrijving = ?, prio = ? WHERE id = ?')
      .bind(v.titel, v.beschrijving, v.prio, punt.id),
    auditRegel(db, {
      userId: auteurId,
      actie: 'bewerkt',
      entiteit: 'actiepunt',
      entiteitId: punt.id,
      details: Object.fromEntries(gewijzigd.map((k) => [k, { van: punt[k], naar: v[k] }])),
    }),
  ])
}

type Wijziging = { auteurId: number; toelichting: string; vergadering: Vergadering | null }

// Deze functies geven statements terug, zodat de aanroeper alles in een batch() kan zetten.
// Een lege lijst betekent: er verandert niets.

export const updateToevoegen = (
  db: D1Database,
  punt: Actiepunt,
  tekst: string,
  x: Omit<Wijziging, 'toelichting'>,
) => [
  updateInvoegen(db, punt.id, { soort: 'tekst', tekst, ...x }),
  auditRegel(db, {
    userId: x.auteurId,
    actie: 'update_toegevoegd',
    entiteit: 'actiepunt',
    entiteitId: punt.id,
  }),
]

export const bewerkUpdate = (
  db: D1Database,
  auteurId: number,
  update: { id: number; tekst: string },
  tekst: string,
) =>
  db.batch([
    db.prepare('UPDATE action_item_updates SET tekst = ? WHERE id = ?').bind(tekst, update.id),
    auditRegel(db, {
      userId: auteurId,
      actie: 'bewerkt',
      entiteit: 'actiepunt_update',
      entiteitId: update.id,
      details: { van: update.tekst, naar: tekst },
    }),
  ])

const metToelichting = (zin: string, toelichting: string) =>
  toelichting ? `${zin}\n${toelichting}` : zin

/** Zonder echte wijziging blijft alleen de toelichting over, als gewone update. */
const alleenToelichting = (db: D1Database, punt: Actiepunt, x: Wijziging) =>
  x.toelichting ? updateToevoegen(db, punt, x.toelichting, x) : []

export function statusWijzigen(db: D1Database, punt: Actiepunt, status: Status, x: Wijziging) {
  if (status === punt.status) return alleenToelichting(db, punt, x)
  return [
    db
      .prepare('UPDATE action_items SET status = ?, closed_at = ? WHERE id = ?')
      .bind(status, status === 'afgerond' ? (x.vergadering?.datum ?? vandaag()) : null, punt.id),
    updateInvoegen(db, punt.id, {
      soort: 'status',
      tekst: metToelichting(
        `Status gewijzigd van ${STATUS_LABELS[punt.status]} naar ${STATUS_LABELS[status]}.`,
        x.toelichting,
      ),
      ...x,
    }),
    auditRegel(db, {
      userId: x.auteurId,
      actie: 'status_gewijzigd',
      entiteit: 'actiepunt',
      entiteitId: punt.id,
      details: { van: punt.status, naar: status },
    }),
  ]
}

const sleutel = (delen: (number | string)[]) => delen.map(String).sort().join('|')
/** Vergelijkbare vorm van een groep personen, los van volgorde en hoofdletters. */
export const eigenarenSleutel = (eigenaren: Eigenaar[]) =>
  sleutel(eigenaren.map((e) => e.user_id ?? `naam:${e.naam.toLowerCase()}`))
export const keuzeSleutel = (keuze: Keuze) =>
  sleutel([...keuze.gebruikers.map((g) => g.id), ...keuze.vrij.map((n) => `naam:${n.toLowerCase()}`)])

export function toewijzen(
  db: D1Database,
  punt: Actiepunt,
  huidig: Eigenaar[],
  keuze: Keuze,
  x: Wijziging,
) {
  if (eigenarenSleutel(huidig) === keuzeSleutel(keuze)) return alleenToelichting(db, punt, x)
  const van = huidig.map((e) => e.naam).join(', ') || 'niemand'
  const naar = namen(keuze)
  return [
    db.prepare('DELETE FROM action_item_owners WHERE action_item_id = ?').bind(punt.id),
    ...eigenarenInvoegen(db, keuze, punt.id),
    updateInvoegen(db, punt.id, {
      soort: 'toewijzing',
      tekst: metToelichting(`Toegewezen aan ${naar} (was: ${van}).`, x.toelichting),
      ...x,
    }),
    auditRegel(db, {
      userId: x.auteurId,
      actie: 'toegewezen',
      entiteit: 'actiepunt',
      entiteitId: punt.id,
      details: { van, naar },
    }),
  ]
}

/** batch() weigert een lege lijst. */
export const voerUit = async (db: D1Database, statements: D1PreparedStatement[]) => {
  if (statements.length) await db.batch(statements)
}
