import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { chmod, copyFile, mkdir, mkdtemp, readFile, readdir, rm, rmdir, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { crc32 } from 'node:zlib'
import { test } from 'node:test'

const php = process.env.PHP_BIN || 'php'
const limit = 2 * 1024 * 1024
const loopback = '127.0.0.1'
const windows = process.platform === 'win32'

async function freePort() {
  const socket = createServer()
  socket.listen(0, loopback)
  await once(socket, 'listening')
  const { port } = socket.address()
  await new Promise((resolve, reject) => socket.close((error) => error ? reject(error) : resolve()))
  return port
}

function imageAtSize(png, size) {
  const data = Buffer.alloc(size - png.length - 12, 65)
  Buffer.from('Comment\0').copy(data)
  const chunk = Buffer.alloc(data.length + 12)
  chunk.writeUInt32BE(data.length)
  chunk.write('tEXt', 4)
  data.copy(chunk, 8)
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4)
  return Buffer.concat([png.subarray(0, -12), chunk, png.subarray(-12)])
}

test('shared avatar contract over real multipart HTTP', { timeout: 45_000 }, async (t) => {
  const scratch = await mkdtemp(join(tmpdir(), 'hrm-avatar-'))
  let server
  let closed
  t.after(async () => {
    if (server) {
      server.kill()
      await closed
    }
    await rm(scratch, { recursive: true, force: true })
  })
  const web = join(scratch, 'web')
  const hr = join(web, 'avatar')
  const employee = join(hr, 'employee')
  const outside = join(scratch, 'outside')
  const common = join(scratch, 'app', 'common')
  const uploadTmp = join(scratch, 'incoming')
  await Promise.all([employee, outside, common, uploadTmp].map((dir) => mkdir(dir, { recursive: true })))
  await copyFile(new URL('../final-api/app/common/upload.php', import.meta.url), join(common, 'upload.php'))
  for (const file of ['config.php', 'company_avatar_cleanup.php']) {
    await copyFile(new URL(`../final-api/app/common/${file}`, import.meta.url), join(common, file))
  }
  const router = join(scratch, 'router.php')
  await copyFile(new URL('./shared-upload-router.php', import.meta.url), router)
  const images = Object.fromEntries(['png', 'jpeg', 'gif'].map((format) => [
    format,
    execFileSync(php, ['-r', `image${format}(imagecreatetruecolor(2, 2));`]),
  ]))
  const port = await freePort()
  let log = ''
  let startError
  const env = { ...process.env }
  delete env.PHP_CLI_SERVER_WORKERS
  server = spawn(php, ['-d', 'display_errors=0', '-d', 'log_errors=1', '-d', 'upload_max_filesize=2500K', '-d', 'post_max_size=3M',
    '-d', `upload_tmp_dir=${uploadTmp}`, '-S', `${loopback}:${port}`, '-t', web, router], {
    env,
  })
  closed = new Promise((resolve) => server.once('close', resolve))
  server.on('error', (error) => { startError = error })
  server.stderr.on('data', (chunk) => { log += chunk })
  const base = `http://${loopback}:${port}`
  const deadline = Date.now() + 5000
  for (;;) {
    if (startError || server.exitCode !== null || Date.now() >= deadline) {
      assert.fail(`PHP server did not start: ${startError ?? log}`)
    }
    const ready = await fetch(base + '/ready', { signal: AbortSignal.timeout(500) }).catch(() => null)
    if (ready?.ok && await ready.text() === 'ready') break
    await delay(50)
  }

  async function post(params = {}, name, bytes, { field = 'avatar', type = 'application/octet-stream', status = 200, text, maxFileSize } = {}) {
    const form = new FormData()
    if (maxFileSize !== undefined) form.append('MAX_FILE_SIZE', String(maxFileSize))
    if (name !== undefined) form.append(field, new Blob([bytes], { type }), name)
    if (text !== undefined) form.append(field, text)
    // Node's FormData omits filename for an empty string; browsers send filename="" for an unselected input.
    const emptyFile = name === ''
    const response = await fetch(`${base}/?${new URLSearchParams(params)}`, {
      method: 'POST',
      headers: emptyFile ? { 'Content-Type': 'multipart/form-data; boundary=empty-avatar' } : {},
      body: emptyFile ? '--empty-avatar\r\nContent-Disposition: form-data; name="avatar"; filename=""\r\n\r\n\r\n--empty-avatar--\r\n' : form,
      signal: AbortSignal.timeout(5000),
    })
    const body = await response.text()
    assert.equal(response.status, status, body || log)
    return JSON.parse(body)
  }

  async function expectError(error, params, name, bytes, options = {}) {
    assert.deepEqual(await post(params, name, bytes, { status: 422, ...options }), { error })
  }

  async function fetchFile(path) {
    const response = await fetch(base + path, { signal: AbortSignal.timeout(5000) })
    assert.equal(response.status, 200)
    return Buffer.from(await response.arrayBuffer())
  }

  await t.test('confirm validates both scope allowlists without writing', async () => {
    assert.deepEqual(await post(), { result: null })
    assert.deepEqual(await post({}, '', Buffer.alloc(0)), { result: null })
    for (const scope of ['hr', 'employee']) {
      for (const [ext, mime] of [['JPG', 'jpeg'], ['jpeg', 'jpeg'], ['png', 'png']]) {
        assert.deepEqual(await post({ scope }, `Ảnh.đại.diện.${ext}`, images[mime]),
          { result: ext.toLowerCase() === 'png' ? 'png' : 'jpg' })
      }
    }
    assert.deepEqual(await post({}, 'avatar.gif', images.gif), { result: 'gif' })
    await expectError('format', { scope: 'employee' }, 'avatar.gif', images.gif)
    assert.deepEqual(await readdir(hr), ['employee'])
    assert.deepEqual(await readdir(employee), [])
  })

  await t.test('rejects malformed uploads, spoofed content, bad names and every PHP error', async () => {
    await expectError('malformed', {}, 'image.png', images.png, { field: 'avatar[]' })
    await expectError('malformed', {}, undefined, undefined, { text: 'https://example.test/avatar.png' })
    await expectError('format', {}, 'image.png', Buffer.from('harmless text'), { type: 'image/png' })
    await expectError('format', {}, 'image.jpg', images.png)
    await expectError('format', {}, 'image.php.png', images.png)
    await expectError('format', {}, '../image.png', images.png)
    await expectError('format', {}, 'image.png', images.png.subarray(0, 33))
    await expectError('format', {}, 'cropped.jpg', images.jpeg.subarray(0, -2))
    await expectError('format', {}, 'image.png', Buffer.alloc(0))
    for (const [code, error] of [[1, 'size'], [2, 'size'], [3, 'partial'], [4, 'malformed'],
      [6, 'storage'], [7, 'storage'], [8, 'rejected'], [99, 'malformed']]) {
      await expectError(error, { error: code }, undefined, undefined, { status: error === 'storage' ? 500 : 422 })
    }
  })

  await t.test('uses real size, handles both PHP limits, and revalidates at persist', async () => {
    const exact = imageAtSize(images.png, limit)
    const saved = await post({ mode: 'persist' }, 'exact.png', exact)
    assert.match(saved.result, /^[a-f0-9]{32}\.png$/)
    assert.deepEqual(await fetchFile('/avatar/' + saved.result), exact)
    await expectError('size', { mode: 'reported-size' }, 'large.png', imageAtSize(images.png, limit + 1))
    await expectError('size', {}, 'php-form-limit.png', images.png, { maxFileSize: 1 })
    await expectError('size', {}, 'php-upload-limit.png', Buffer.alloc(2600 * 1024))
    await expectError('size', {}, 'php-post-limit.png', Buffer.alloc(3 * 1024 * 1024))
    await expectError('format', { mode: 'recheck' }, 'recheck.png', images.png)
    assert.deepEqual(await readdir(hr), [saved.result, 'employee'].sort())
    await rm(join(hr, saved.result))
  })

  await t.test('persists both scopes and never overwrites a colliding basename', async () => {
    await writeFile(join(hr, 'shared.png'), images.png)
    assert.deepEqual(await post({ mode: 'collision' }), { result: false })
    assert.deepEqual(await readFile(join(hr, 'shared.png')), images.png)
    for (const [scope, prefix, ext, format] of [
      ['hr', '/avatar/', 'GIF', 'gif'], ['hr', '/avatar/', 'jpeg', 'jpeg'],
      ['employee', '/avatar/employee/', 'jpg', 'jpeg'], ['employee', '/avatar/employee/', 'png', 'png'],
    ]) {
      const params = { scope, mode: 'persist' }
      const first = await post(params, `shared.${ext}`, images[format])
      const second = await post(params, `shared.${ext}`, images[format])
      assert.notEqual(first.result, second.result)
      assert.deepEqual(await fetchFile(prefix + first.result), images[format])
      assert.deepEqual(await fetchFile(prefix + second.result), images[format])
      const directory = scope === 'hr' ? hr : employee
      await rm(join(directory, first.result))
      await rm(join(directory, second.result))
    }
  })

  await t.test('rollback removes only the new file and post-commit cleanup respects scoped references', async () => {
    await writeFile(join(employee, 'shared.png'), images.png)
    for (const [scope, id] of [['hr', 1], ['hr', 2], ['employee', 1]]) {
      await post({ mode: 'reference', scope, id, old: 'shared.png' })
    }
    const failed = await post({ mode: 'rollback', old: 'shared.png' }, 'new.png', images.png)
    assert.equal(failed.stored, 'shared.png')
    assert.equal(failed.result.cleanup, 'removed')
    assert.deepEqual(await readdir(hr), ['employee', 'shared.png'])
    const hrSave = await post({ mode: 'commit', old: 'shared.png' }, 'new.png', images.png)
    assert.equal(hrSave.result.cleanup, 'retained')
    assert.equal(hrSave.stored, hrSave.result.new)
    assert.deepEqual(await readFile(join(hr, 'shared.png')), images.png)
    const employeeSave = await post({ mode: 'commit', scope: 'employee', old: 'shared.png' }, 'new.png', images.png)
    assert.equal(employeeSave.result.cleanup, 'removed')
    assert.equal(employeeSave.stored, employeeSave.result.new)
    assert.deepEqual(await readdir(employee), [employeeSave.result.new])
    assert.deepEqual(await readFile(join(hr, 'shared.png')), images.png)
    for (const [old, result] of [[undefined, 'none'], ['no-file.png', 'missing'], ['../shared.png', 'pending']]) {
      const params = old === undefined ? { mode: 'cleanup' } : { mode: 'cleanup', old }
      assert.deepEqual(await post(params), { result })
    }
    await rm(join(employee, employeeSave.result.new))
  })

  await t.test('cleanup pending after commit preserves the committed avatar', async () => {
    const unexpectedDirectory = join(hr, 'old-directory.png')
    await mkdir(unexpectedDirectory)
    const data = await post({ mode: 'commit', old: 'old-directory.png' }, 'new.png', images.png)
    assert.equal(data.result.cleanup, 'pending')
    assert.equal(data.stored, data.result.new)
    assert.deepEqual(await fetchFile('/avatar/' + data.stored), images.png)
    await rmdir(unexpectedDirectory)
  })

  await t.test('HR cleanup preserves legacy employee references just like company deletion', async () => {
    const name = 'legacy-employee.png'
    await writeFile(join(hr, name), images.png)
    await post({ mode: 'reference', scope: 'employee', id: 2, old: name })
    assert.deepEqual(await post({ mode: 'company-cleanup', old: name }), { result: 'retained' })
    assert.deepEqual(await post({ mode: 'cleanup', old: name }), { result: 'retained' })
    assert.deepEqual(await fetchFile('/avatar/' + name), images.png)
  })

  await t.test('generated HR basenames work with the existing company avatar cleanup helper', async () => {
    const orphan = await post({ mode: 'persist' }, 'new.png', images.png)
    assert.match(orphan.result, /^[a-f0-9]{32}\.png$/)
    assert.deepEqual(await post({ mode: 'company-cleanup', old: orphan.result }), { result: 'removed' })
    assert.ok(!(await readdir(hr)).includes(orphan.result))
    const referenced = await post({ mode: 'persist' }, 'new.png', images.png)
    await post({ mode: 'reference', scope: 'hr', id: 3, old: referenced.result })
    assert.deepEqual(await post({ mode: 'company-cleanup', old: referenced.result }), { result: 'retained' })
    assert.deepEqual(await fetchFile('/avatar/' + referenced.result), images.png)
  })

  await t.test('fails closed for unwritable or redirected storage', async () => {
    const params = { mode: 'persist', scope: 'employee' }
    const identity = windows ? execFileSync('whoami', { encoding: 'utf8' }).trim() : null
    const setReadonly = async (readOnly) => {
      if (windows) {
        execFileSync('icacls', [employee, ...(readOnly ? ['/deny', `${identity}:(WD,AD)`] : ['/remove:d', identity])])
      } else {
        await chmod(employee, readOnly ? 0o555 : 0o755)
      }
    }
    await setReadonly(true)
    try {
      await expectError('storage', params, 'valid.png', images.png, { status: 500 })
    } finally {
      await setReadonly(false)
    }
    await rmdir(employee)
    await symlink(outside, employee, windows ? 'junction' : 'dir')
    await writeFile(join(outside, 'outside.png'), images.png)
    try {
      await expectError('storage', params, 'valid.png', images.png, { status: 500 })
      assert.deepEqual(await post({ mode: 'cleanup', scope: 'employee', old: 'outside.png' }), { result: 'pending' })
      assert.deepEqual(await readdir(outside), ['outside.png'])
      assert.deepEqual(await readFile(join(outside, 'outside.png')), images.png)
    } finally {
      if (windows) await rmdir(employee)
      else await rm(employee)
    }
  })
})
