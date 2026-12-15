// Thema: de server leest de cookie, hier hoeven we hem alleen te zetten.
const thema = document.querySelector('.thema')
if (thema) {
  thema.hidden = false
  thema.addEventListener('change', (e) => {
    const keuze = e.target.value
    const veilig = location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `thema=${keuze}; Path=/; Max-Age=31536000; SameSite=Lax${veilig}`
    document.documentElement.dataset.thema = keuze
  })
}

document.addEventListener('click', async (e) => {
  const knop = e.target.closest('[data-kopieer]')
  if (!knop) return
  const veld = document.getElementById(knop.dataset.kopieer)
  veld.select()
  try {
    await navigator.clipboard.writeText(veld.value)
    knop.textContent = 'Gekopieerd'
  } catch {
    knop.textContent = 'Druk op Cmd/Ctrl+C'
  }
})

// Afdrukknop op de notulen; zonder JavaScript blijft hij verborgen.
for (const knop of document.querySelectorAll('[data-afdrukken]')) {
  knop.hidden = false
  knop.addEventListener('click', () => window.print())
}
