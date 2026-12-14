// Wordt ook door de Node-scripts gebruikt, dus alleen WebCrypto en geen Worker-imports.

/** Workers staat maximaal 100.000 iteraties toe. */
export const HASH_ITERATIES = 100_000
export const MIN_WACHTWOORD = 12
export const MAX_WACHTWOORD = 200

export type WachtwoordHash = { hash: string; salt: string; iteraties: number }

const naarBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const vanBase64 = (tekst: string) => Uint8Array.from(atob(tekst), (c) => c.charCodeAt(0))

async function pbkdf2(wachtwoord: string, salt: Uint8Array<ArrayBuffer>, iteraties: number) {
  const sleutel = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(wachtwoord.normalize('NFKC')),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iteraties },
    sleutel,
    256,
  )
  return new Uint8Array(bits)
}

export async function hashWachtwoord(wachtwoord: string): Promise<WachtwoordHash> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hash = await pbkdf2(wachtwoord, salt, HASH_ITERATIES)
  return { hash: naarBase64(hash), salt: naarBase64(salt), iteraties: HASH_ITERATIES }
}

/**
 * Zonder opgeslagen hash (onbekend account) wordt er toch gerekend, zodat de
 * responstijd niet verraadt of een e-mailadres bestaat.
 */
export async function controleerWachtwoord(
  wachtwoord: string,
  opgeslagen: WachtwoordHash | null,
): Promise<boolean> {
  const salt = opgeslagen ? vanBase64(opgeslagen.salt) : new Uint8Array(16)
  const berekend = await pbkdf2(wachtwoord, salt, opgeslagen?.iteraties ?? HASH_ITERATIES)
  const verwacht = opgeslagen ? vanBase64(opgeslagen.hash) : new Uint8Array(32)
  const gelijk =
    berekend.byteLength === verwacht.byteLength &&
    crypto.subtle.timingSafeEqual(berekend, verwacht)
  return opgeslagen !== null && gelijk
}

/** Geeft een foutmelding, of null als het wachtwoord voldoet. */
export function wachtwoordFout(wachtwoord: string): string | null {
  if (wachtwoord.length < MIN_WACHTWOORD)
    return `Kies een wachtwoord van minstens ${MIN_WACHTWOORD} tekens.`
  if (wachtwoord.length > MAX_WACHTWOORD)
    return `Kies een wachtwoord van hoogstens ${MAX_WACHTWOORD} tekens.`
  return null
}
