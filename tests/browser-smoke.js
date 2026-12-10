// Run this function in a browser on the Foundation page (DevTools evaluate_script).
async function foundationSmokeTest() {
  const results = []
  const check = (condition, message) => {
    if (!condition) throw new Error(message)
    results.push(message)
  }
  const settle = () => new Promise((resolve) => requestAnimationFrame(resolve))
  const input = (selector, value) => {
    const element = document.querySelector(selector)
    element.value = value
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const openButton = [...document.querySelectorAll('button')].find((button) =>
    button.textContent.includes('Mở hộp thoại mẫu'),
  )
  openButton.focus()
  openButton.click()
  await settle()
  const dialog = document.querySelector('dialog[open]')
  const buttons = [...dialog.querySelectorAll('button')]
  check(dialog.open && document.activeElement === buttons[0], 'modal opens with focus')
  buttons[0].dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Tab', shiftKey: true, bubbles: true, cancelable: true,
  }))
  check(document.activeElement === buttons.at(-1), 'Shift+Tab wraps to last modal control')
  buttons.at(-1).dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Tab', bubbles: true, cancelable: true,
  }))
  check(document.activeElement === buttons[0], 'Tab wraps to first modal control')
  dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
  await settle()
  check(!dialog.open && document.activeElement === openButton, 'cancel closes and returns focus')
  openButton.click()
  await settle()
  dialog.click()
  await settle()
  check(!dialog.open, 'backdrop closes modal')

  const message = document.querySelector('#sample-message').value
  input('#sample-message', '')
  await settle()
  check(document.querySelector('#sample-message').getAttribute('aria-invalid') === 'true' &&
    !!document.querySelector('#sample-message-error'), 'empty input exposes field error')
  input('#sample-message', message)

  input('#component-search', 'no-match-for-component')
  await settle()
  check(!!document.querySelector('#components .empty-state'), 'search renders empty state')
  input('#component-search', '')
  await settle()
  check(!document.querySelector('#components .empty-state'), 'clearing search restores rows')
  const next = document.querySelector('[aria-label="Trang sau"]')
  next.click()
  await settle()
  check(document.querySelector('.pagination').textContent.includes('Trang 2 /'), 'pagination advances')
  document.querySelector('[aria-label="Trang trước"]').click()
  await settle()
  check(document.documentElement.scrollWidth <= innerWidth, 'page does not overflow horizontally')
  return results
}
