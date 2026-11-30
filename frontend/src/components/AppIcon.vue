<template>
  <svg class="app-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="paths[name] || paths.book" />
  </svg>
</template>

<script setup>
defineProps({ name: { type: String, default: 'book' } })
const paths = {
  book: 'M12 6v15M3 3h5a4 4 0 0 1 4 3 4 4 0 0 1 4-3h5v15h-5a4 4 0 0 0-4 3 4 4 0 0 0-4-3H3Z',
  grid: 'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
  folder: 'M3 6V4h6l2 3h10v13H3Z',
  list: 'M8 5h13M8 12h13M8 19h13M3 5h.01M3 12h.01M3 19h.01',
  panel: 'M3 4h18v16H3ZM9 4v16M5.5 8h1M5.5 12h1',
  plus: 'M12 5v14M5 12h14',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  back: 'M19 12H5m6-6-6 6 6 6',
  search: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14m5 12 6 6',
  edit: 'm15 4 5 5M4 20l5-1L21 7l-5-5L4 14Z',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  up: 'm6 15 6-6 6 6',
  down: 'm6 9 6 6 6-6',
  close: 'm6 6 12 12M6 18 18 6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  share: 'M14 3h7v7M21 3l-11 11M10 3H3v18h18v-7',
  image: 'M3 3h18v18H3Zm0 14 6-6 5 5 3-3 4 4M16 7h.01',
  check: 'm5 12 4 4L19 6',
  settings: 'M4 7h16M4 17h16M8 4v6M16 14v6',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m0 4v5l3 2',
  commit: 'M12 3v6M12 15v6M9 12h6M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  history: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2',
  undo: 'M9 7 4 12l5 5M4 12h9a6 6 0 0 1 6 6',
  diff: 'M8 3v18M16 3v18M8 8h4M12 16h4',
  shield: 'M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6Z',
  branch: 'M6 3v12M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 7a3 3 0 1 0 0-6 3 3 0 0 0 0 6M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6M18 9v3a3 3 0 0 1-3 3H6'
}
</script>
