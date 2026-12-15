import type { Rol } from '../src/core/permissies.ts'

// Verzonnen voorbeelddata. Geen echte VvE-gegevens in dit bestand zetten: de repo is openbaar.

/** Testaccounts; bestaan alleen in de lokale database. */
export const GEBRUIKERS: { email: string; naam: string; rol: Rol; wachtwoord: string }[] = [
  { email: 'admin@test.local', naam: 'Anna de Beheer', rol: 'admin', wachtwoord: 'admin-test-1234' },
  { email: 'bestuur1@test.local', naam: 'Bram Voorbeeld', rol: 'bestuur', wachtwoord: 'bestuur1-test-1234' },
  { email: 'bestuur2@test.local', naam: 'Carla Proef', rol: 'bestuur', wachtwoord: 'bestuur2-test-1234' },
  { email: 'lezer@test.local', naam: 'Dirk Lezer', rol: 'lezer', wachtwoord: 'lezer-test-1234' },
]

export function toonAccounts() {
  for (const g of GEBRUIKERS) console.log(`  ${g.email.padEnd(22)} ${g.wachtwoord}`)
}

/** Maanden geleden -> vergadering. Alles is relatief aan vandaag, zodat de data vers blijft. */
export const VERGADERINGEN = [
  { id: 1, maandenTerug: 11, type: 'bestuur', aanwezig: ['admin', 'bestuur1', 'bestuur2'] },
  { id: 2, maandenTerug: 9, type: 'bestuur', aanwezig: ['admin', 'bestuur1'] },
  { id: 3, maandenTerug: 7, type: 'alv', aanwezig: ['admin', 'bestuur1', 'bestuur2', 'Kantoor Voorbeeldbeheer'] },
  { id: 4, maandenTerug: 5, type: 'bestuur', aanwezig: ['admin', 'bestuur2'] },
  { id: 5, maandenTerug: 3, type: 'bestuur', aanwezig: ['admin', 'bestuur1', 'bestuur2'] },
  { id: 6, maandenTerug: 1, type: 'bestuur', aanwezig: ['bestuur1', 'bestuur2'] },
] as const

type Punt = {
  nummer: number
  titel: string
  beschrijving?: string
  prio: 1 | 2
  status?: 'on_hold' | 'afgerond'
  /** Vergadering waarin het punt ontstond. */
  sinds: number
  /** Vergadering waarin het punt is afgerond. */
  klaar?: number
  wie: string[]
  updates: [vergadering: number, tekst: string][]
}

export const PUNTEN: Punt[] = [
  { nummer: 1, titel: 'Liftonderhoud opnieuw aanbesteden', prio: 1, sinds: 1, wie: ['bestuur1', 'bestuur2'],
    beschrijving: 'Het contract met Liftservice Van Dalen loopt af. Drie offertes opvragen.\nHangt samen met de meterkast, zie #14.',
    updates: [[1, 'Van Dalen gebeld, offerte volgt.'], [2, 'Offerte Van Dalen binnen: € 2.400 per jaar.'], [4, 'Tweede offerte van Hefwerk Zuid ontvangen, € 2.150 per jaar.'], [6, 'Voorkeur voor Hefwerk Zuid. Voorwaarden laten nakijken.']] },
  { nummer: 4, titel: 'Lekkage dak trappenhuis B', prio: 1, sinds: 1, wie: ['admin'],
    updates: [[1, 'Dakwerken Noord heeft een noodreparatie gedaan.'], [2, 'Nog steeds vochtplekken op de bovenste verdieping.'], [4, 'Inspectie ingepland.']] },
  { nummer: 7, titel: 'Verlichting galerij vervangen door led', prio: 2, sinds: 1, wie: ['bestuur2'],
    updates: [[1, 'Aantal armaturen geteld: 36.'], [5, 'Proefarmatuur hangt op de tweede verdieping.']] },
  { nummer: 9, titel: 'Huishoudelijk reglement actualiseren', prio: 2, status: 'on_hold', sinds: 1, wie: ['bestuur1'],
    updates: [[1, 'Concept rondgestuurd.'], [3, 'Wacht op juridisch advies, voorlopig on hold.']] },
  { nummer: 11, titel: 'Schilderwerk kozijnen voorzijde', prio: 2, status: 'afgerond', sinds: 1, klaar: 5, wie: ['admin', 'Schildersbedrijf Kwast'],
    updates: [[2, 'Opdracht gegeven aan Schildersbedrijf Kwast.'], [4, 'Gestart met de begane grond.'], [5, 'Opgeleverd en gecontroleerd.']] },
  { nummer: 14, titel: 'Meterkast begane grond keuren', prio: 1, sinds: 2, wie: ['Elektra Proefstroom'],
    beschrijving: 'Keuring is nodig voordat de lift wordt vervangen, zie punt 1.',
    updates: [[2, 'Elektra Proefstroom komt langs.'], [5, 'Keuring uitgesteld, nieuwe datum volgt.']] },
  { nummer: 16, titel: 'Fietsenstalling opruimen', prio: 2, sinds: 2, wie: ['bestuur2'],
    updates: [[2, 'Brief aan bewoners opgesteld.'], [4, 'Labels aan alle fietsen gehangen.'], [5, '12 fietsen zonder eigenaar.'], [6, 'Fietsen worden volgende week opgehaald.']] },
  { nummer: 18, titel: 'Camera bij de hoofdingang', prio: 2, status: 'on_hold', sinds: 2, wie: ['admin'],
    updates: [[3, 'Leden willen eerst duidelijkheid over privacy.']] },
  { nummer: 21, titel: 'Opstalverzekering vergelijken', prio: 1, status: 'afgerond', sinds: 2, klaar: 4, wie: ['bestuur1'],
    updates: [[2, 'Twee verzekeraars benaderd.'], [4, 'Overgestapt, besparing van € 600 per jaar.']] },
  { nummer: 23, titel: 'Achterstallige bijdragen innen', prio: 1, sinds: 3, wie: ['admin', 'Kantoor Voorbeeldbeheer'],
    updates: [[3, 'Twee appartementen met meer dan drie maanden achterstand.'], [5, 'Een betalingsregeling getroffen.'], [6, 'Regeling loopt goed, de andere eigenaar heeft niet gereageerd.']] },
  { nummer: 26, titel: 'Laadpalen in de parkeerkelder', prio: 2, sinds: 3, wie: ['bestuur1'],
    beschrijving: 'Verkennen wat er mogelijk is. Mogelijk samenvoegen met 14.',
    updates: [[3, 'Vraag van de ALV: wat kost het en wie betaalt?']] },
  { nummer: 29, titel: 'Nieuwe plattegrond vluchtroutes', prio: 2, status: 'afgerond', sinds: 4, klaar: 6, wie: ['bestuur2'],
    updates: [[4, 'Tekening aangevraagd.'], [6, 'Plattegronden hangen op elke verdieping.']] },
  { nummer: 31, titel: 'Riolering laten doorspuiten', prio: 1, sinds: 5, wie: ['bestuur2', 'bestuur1'],
    updates: [[5, 'Rioolservice Test maakt een afspraak.'], [6, 'Gepland voor volgende maand.']] },
  { nummer: 33, titel: 'Schoonmaakcontract evalueren', prio: 2, sinds: 5, wie: [],
    updates: [[5, 'Klachten over trappenhuis A. Wie pakt dit op?']] },
  { nummer: 35, titel: 'Sleutelplan bijwerken', prio: 2, sinds: 6, wie: ['bestuur1'], updates: [] },
]

/** Besluiten: [vergadering, tekst]. */
export const BESLUITEN: [number, string][] = [
  [1, 'Het onderhoudscontract van de lift wordt opnieuw aanbesteed, zie #1.'],
  [2, 'Schildersbedrijf Kwast krijgt de opdracht voor de kozijnen aan de voorzijde.'],
  [3, 'De ALV stemt in met de begroting en een reservering van € 15.000 voor het dak.'],
  [4, 'De opstalverzekering gaat over naar Polis & Partners.'],
  [6, 'Fietsen zonder label worden na vier weken verwijderd.'],
]

/** Punten voor de ALV: [vergadering, tekst, afgehandeld in vergadering]. */
export const ALV_PUNTEN: [number, string, number?][] = [
  [1, 'Begroting en hoogte van de reservering voor het dak.', 3],
  [2, 'Voorstel camera bij de hoofdingang, met privacyregels.', 3],
  [5, 'Laadpalen in de parkeerkelder: wie betaalt wat?'],
  [6, 'Nieuw huishoudelijk reglement ter goedkeuring.'],
]

/** Overige besproken punten. */
export const OVERIG: { vergadering: number; punt: string; door?: string; updates: [number, string][] }[] = [
  { vergadering: 2, punt: 'Overlast duiven op de galerij', door: 'Bewoner nummer 12',
    updates: [[2, 'Pinnen op de dakrand worden onderzocht.'], [4, 'Pinnen geplaatst, overlast duidelijk minder.']] },
  { vergadering: 5, punt: 'Kerstboom in de hal', updates: [[5, 'Bram regelt een kleine boom, kosten uit de algemene pot.']] },
  { vergadering: 6, punt: 'Website van de VvE', door: 'Carla Proef',
    updates: [[6, 'Idee: een eenvoudige pagina met contactgegevens en de huisregels.']] },
]
