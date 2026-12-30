import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { profileHarness } from './hr-profile-harness.mjs'

export function passwordChangeHarness(frontend) {
  return profileHarness(frontend, {
    router: resolve('tests/hr-password-change-router.php'),
    setup: ({ root }) => {
      cpSync('final-api/vendor', join(root, 'vendor'), { recursive: true })
      const path = join(root, 'app', 'common', 'db.php')
      // Arm real native session-handler failures only after the fixture PDO confirms commit.
      writeFileSync(path, readFileSync(path, 'utf8').replace('return $result;', 'PasswordFixtureSession::$armed = true; return $result;'))
    },
  })
}
