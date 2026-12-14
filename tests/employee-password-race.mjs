import { execFile, spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

const fixturePath = 'tests/employee-password-fixture.php'

function bounded(promise, milliseconds, message) {
  let timer
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), milliseconds) }),
  ]).finally(() => clearTimeout(timer))
}

// Do not block Node's HTTP/event loop while observing MySQL. Never include fixture stderr/inputs in errors.
function observe(php, env, connectionId) {
  return new Promise((resolve, reject) => {
    const child = execFile(php, [fixturePath, 'waiting'], {
      env, timeout: 3000, killSignal: 'SIGKILL', maxBuffer: 8192, windowsHide: true,
    }, (error, stdout) => {
      if (error) { reject(new Error('Lock observer failed or timed out.')); return }
      try { resolve(JSON.parse(stdout)) } catch { reject(new Error('Invalid lock observer response.')) }
    })
    child.stdin.on('error', () => {})
    child.stdin.end(JSON.stringify({ connection_id: connectionId }) + '\n')
  })
}

function startLocker(php, env, mutation) {
  const child = spawn(php, [fixturePath, 'hold-mutation'], {
    env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, timeout: 20000, killSignal: 'SIGKILL',
  })
  let result = null
  const exited = new Promise((resolve) => child.once('close', (code, signal) => {
    result = { code, signal }; resolve(result)
  }))
  child.stdin.on('error', () => {})
  child.stderr.on('data', () => {})
  const ready = new Promise((resolve, reject) => {
    let output = '', received = false
    child.once('error', () => reject(new Error('Unable to start row-lock fixture.')))
    child.once('close', () => { if (!received) reject(new Error('Row-lock fixture exited before readiness.')) })
    child.stdout.on('data', (data) => {
      output += data.toString()
      if (received) return
      if (output.length > 4096) { reject(new Error('Invalid row-lock fixture response.')); return }
      if (!output.includes('\n')) return
      try {
        const value = JSON.parse(output.slice(0, output.indexOf('\n')))
        if (!value.locked || !Number.isInteger(value.connection_id) || value.connection_id < 1 || value.employee_id !== 101) throw new Error()
        received = true; resolve(value)
      } catch { reject(new Error('Invalid row-lock fixture response.')) }
    })
  })
  child.stdin.write(JSON.stringify({ mutation }) + '\n')
  return {
    ready, get exited() { return result }, pid: child.pid,
    async finish(commit) {
      if (!result && !child.stdin.destroyed) child.stdin.end(commit ? 'release\n' : 'rollback\n')
      let forced = false
      try { await bounded(exited, 3000, 'Row-lock fixture did not exit.'); }
      catch {
        forced = true
        child.kill('SIGKILL') // This exact child only; disconnect rolls back an unfinished transaction.
        await bounded(exited, 2000, 'Unable to terminate owned row-lock fixture.')
      }
      if (forced || result.code !== 0) throw new Error('Row-lock fixture terminated unexpectedly.')
    },
  }
}

/** Real HTTP/MySQL race; callbacks keep assertion and per-suite reset responsibilities at the call site. */
export async function passwordRace({ php, env, mutation, save, settle, reset, verify, onBlocked,
  waitTimeout = 5000, readyTimeout = 3000 }) {
  const locker = startLocker(php, env, mutation)
  let saving, outcome, commit = false, failure
  try {
    const ready = await bounded(locker.ready, readyTimeout, 'Row-lock fixture readiness timed out.')
    // Attach both handlers immediately so a rejected HTTP request cannot become unhandled during polling.
    saving = Promise.resolve().then(save).then(
      (value) => { outcome = { value }; return outcome },
      (error) => { outcome = { error }; return outcome },
    )
    const deadline = performance.now() + waitTimeout
    let waiting = false
    while (performance.now() < deadline) {
      if (locker.exited) throw new Error('Row-lock fixture exited while waiting for HTTP UPDATE.')
      if (outcome?.error) throw outcome.error
      const observed = await observe(php, env, ready.connection_id)
      if (observed.waiting) {
        waiting = true
        if (observed.blocker_connection_id !== ready.connection_id || observed.employee_id !== 101
            || !Number.isInteger(observed.waiter_connection_id)) throw new Error('Unexpected row-lock owner or row.')
        break
      }
      if (outcome) throw outcome.error ?? new Error('HTTP request finished without the expected row-lock wait.')
      await delay(25)
    }
    if (!waiting) throw new Error('Real HTTP UPDATE is not waiting on the intended fixture row.')
    await onBlocked?.({ pid: locker.pid })
    commit = true
  } catch (error) { failure = error }

  const cleanupErrors = []
  try { await locker.finish(commit) } catch (error) { cleanupErrors.push(error) }
  let safeToReset = locker.exited !== null
  if (saving) {
    try {
      outcome = await bounded(saving, 16000, 'Pending HTTP password request did not settle.')
      failure ??= outcome.error
    } catch (error) { cleanupErrors.push(error) }
    // An aborted fetch does not cancel PHP/MySQL: a same-worker GET is the completion barrier.
    try { await settle() } catch (error) { safeToReset = false; cleanupErrors.push(error) }
  }
  if (!failure && cleanupErrors.length === 0) {
    try { await verify?.(outcome.value) } catch (error) { failure = error }
  }
  // Never reset while the child or HTTP worker may still be modifying this fixture.
  if (safeToReset) {
    try { await reset() } catch (error) { cleanupErrors.push(error) }
  }
  if (cleanupErrors.length) throw new AggregateError([...(failure ? [failure] : []), ...cleanupErrors], 'Password race cleanup failed.')
  if (failure) throw failure
  return outcome.value
}
