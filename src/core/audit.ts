export type AuditRegel = {
  userId: number | null
  actie: string
  entiteit: string
  entiteitId?: number | null
  details?: Record<string, unknown>
}

/**
 * Geeft een statement terug, zodat de auditregel mee kan in dezelfde batch() als de wijziging.
 * Is de wijziging voorwaardelijk, geef dan dezelfde voorwaarde mee (met gewone ?-parameters)
 * en zet de auditregel voor de wijziging in de batch.
 */
export const auditRegel = (
  db: D1Database,
  r: AuditRegel,
  als: { sql: string; waarden: unknown[] } = { sql: '1', waarden: [] },
): D1PreparedStatement =>
  db
    .prepare(
      `INSERT INTO audit_log (user_id, actie, entiteit, entiteit_id, details)
       SELECT ?, ?, ?, ?, ? WHERE ${als.sql}`,
    )
    .bind(
      r.userId,
      r.actie,
      r.entiteit,
      r.entiteitId ?? null,
      r.details ? JSON.stringify(r.details) : null,
      ...als.waarden,
    )
