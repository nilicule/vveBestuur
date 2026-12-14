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
