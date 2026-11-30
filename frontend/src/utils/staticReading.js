(() => {
  const groups = [...document.querySelectorAll('[data-reading-group]')]
  function updateHeight(group) {
    const list = group.querySelector('.entry-list')
    const entries = [...list.querySelectorAll('.entry-item')]
    const fullHeight = list.scrollHeight
    const height = entries.length > 10
      ? entries.slice(0, 10).reduce((total, entry) => total + entry.offsetHeight, 0)
      : fullHeight
    const collapsed = group.classList.contains('collapsed')
    list.classList.toggle('is-scrollable', !collapsed && fullHeight > height + 1)
    list.classList.toggle('no-pointer', collapsed)
    list.inert = collapsed
    list.style.maxHeight = collapsed ? '0px' : `${height}px`
    group.querySelector('.group-header').setAttribute('aria-expanded', String(!collapsed))
  }
  groups.forEach((group) => {
    const header = group.querySelector('.group-header')
    const toggle = () => {
      group.classList.toggle('collapsed')
      updateHeight(group)
    }
    header.addEventListener('click', toggle)
    header.addEventListener('keydown', (event) => {
      if (!['Enter', ' '].includes(event.key)) return
      event.preventDefault()
      toggle()
    })
    updateHeight(group)
  })
  window.addEventListener('resize', () => groups.forEach(updateHeight))
  document.fonts?.ready.then(() => groups.forEach(updateHeight))
})()
