<script setup>
defineProps({ name: { type: String, default: 'info' } })
// One stroke vocabulary, adapted from the supplied UI kit. No icon dependency.
const paths = {
  org: 'M9 3h6v5H9z M3 16h6v5H3z M15 16h6v5h-6z M12 8v4M6 16v-4h12v4',
  users:
    'M15 21v-2a6 6 0 0 0-12 0v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 3a4 4 0 0 1 0 8 M21 21v-2a6 6 0 0 0-4-5.65',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 7v5l3 2',
  calendar: 'M3 5h18v16H3z M7 3v4M17 3v4M3 10h18 M7 14h2m3 0h2m3 0h1M7 18h2m3 0h2',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  'eye-off':
    'm3 3 18 18 M9.5 5.3A12 12 0 0 1 12 5c6 0 10 7 10 7a19 19 0 0 1-3.1 3.8 M6.2 6.2A21 21 0 0 0 2 12s4 7 10 7a12 12 0 0 0 5.8-1.5 M10 10a3 3 0 0 0 4 4',
  logo: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 17h6 M17 14v6',
  home: 'm3 10 9-7 9 7v10h-6v-6H9v6H3z',
  building: 'M4 3h16v18H4z M8 7h2m4 0h2M8 11h2m4 0h2m-6 10v-6h4v6',
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  layers: 'm3 7 9-5 9 5-9 5z M3 12l9 5 9-5 M3 17l9 5 9-5',
  connection: 'M8 12h8 M3 8v8h5V8z M16 8v8h5V8z',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-2a8 8 0 0 1 16 0v2',
  shield: 'm12 3-9 4v5c0 5 4 8 9 10 5-2 9-5 9-10V7z m-4 9 3 3 5-6',
  chevron: 'm9 18 6-6-6-6',
  down: 'm6 9 6 6 6-6',
  search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0 m-1 5.5 5 5',
  plus: 'M12 5v14M5 12h14',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  back: 'M20 12H5m6 6-6-6 6-6',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 11v5m0-8h.01',
  check: 'm5 12 4 4 10-10',
  warning: 'M12 3 2 21h20z M12 9v5m0 3h.01',
  close: 'm6 6 12 12M6 18 18 6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  logout: 'M10 4H5v16h5m4-13 5 5-5 5m-5-5h10',
  image: 'M3 3h18v18H3z m0 13 5-5 5 5 3-3 5 5 M16 7h.01',
  refresh: 'M20 7a9 9 0 1 0 1 7 M20 3v5h-5',
}
</script>

<template>
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path :d="paths[name] || paths.info" />
  </svg>
</template>
