import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { test } from 'node:test'

test('runtime CSS preserves every Quiet Workspace design token', () => {
  const kit = JSON.parse(readFileSync(new URL('../docs/ui/design-tokens.json', import.meta.url)))
  const css = readFileSync(new URL('../final-frontend/src/assets/tokens.css', import.meta.url), 'utf8')
  const tokens = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2]]))
  const normalize = (value) => value.toLowerCase().replace(/\s/g, '')
  for (const [key, value] of Object.entries(kit.cssVariables)) {
    assert.equal(normalize(tokens[key] || ''), normalize(value), key)
  }
})

test('Tailwind maps semantic colours to variables rather than duplicating hex values', () => {
  const css = readFileSync(new URL('../final-frontend/src/assets/main.css', import.meta.url), 'utf8')
  assert.match(css, /@theme inline/)
  assert.match(css, /--color-primary:\s*var\(--primary\)/)
  assert.doesNotMatch(css, /#[\da-f]{3,8}\b/i)
  for (const name of readdirSync(new URL('../final-frontend/src/assets', import.meta.url)).filter((name) => name.endsWith('.css') && name !== 'tokens.css')) {
    assert.doesNotMatch(readFileSync(new URL(`../final-frontend/src/assets/${name}`, import.meta.url), 'utf8'), /#[\da-f]{3,8}\b/i, name)
  }
})

test('Quiet Workspace text combinations meet WCAG AA normal-text contrast', () => {
  const { cssVariables: tokens } = JSON.parse(readFileSync(new URL('../docs/ui/design-tokens.json', import.meta.url)))
  const luminance = (hex) => {
    hex = hex.replace('#', '')
    if (hex.length === 3) hex = [...hex].map((c) => c + c).join('')
    const c = hex.match(/../g).map((v) => parseInt(v, 16) / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]
  }
  for (const [text, bg] of [['ink','bg'],['muted','surface'],['surface','primary'],['sidebar-text','sidebar'],['success','success-bg'],['warning','warning-bg'],['danger','danger-bg']]) {
    const a = luminance(tokens[text]), b = luminance(tokens[bg])
    assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05) >= 4.5, `${text}/${bg}`)
  }
  const primitives = readFileSync(new URL('../final-frontend/src/assets/primitives.css', import.meta.url), 'utf8')
  assert.match(primitives, /\.control::placeholder\s*\{\s*color:\s*var\(--muted\)/)
})
