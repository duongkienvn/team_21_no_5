import assert from 'node:assert/strict'

// Read only the plain text MIME part. Keep credentials out of assertion diagnostics.
export function mailbox(messages) {
  let count = 0
  return (recipient, expected) => {
    assert.equal(messages.length, ++count)
    const mail = messages.at(-1)
    assert.equal(mail.recipient, recipient)
    assert.ok(mail.accepted)
    const content =
      /Content-Transfer-Encoding: base64\r\n(?:[^\r\n]+\r\n)*\r\n([a-zA-Z0-9+/=\r\n]+)/i.exec(
        mail.raw,
      )
    assert.ok(content)
    const text = Buffer.from(content[1], 'base64').toString()
    assert.ok(text.includes(expected), 'Expected mail content for ' + recipient)
    return text
  }
}

export function token(text, origin, path) {
  const link = text.match(/https?:\/\/\S+/)?.[0]
  assert.ok(link?.startsWith(origin + path + '?token='))
  const value = new URL(link).searchParams.get('token')
  assert.ok(/^[0-9a-f]{64}$/.test(value))
  return value
}
