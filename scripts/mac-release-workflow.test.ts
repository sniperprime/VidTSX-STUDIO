/**
 * The macOS release job (.github/workflows/release.yml) cannot be run on a
 * developer's machine, so its safety rules are pinned here: when it publishes,
 * which steps see a signing secret, and that it never makes a second draft.
 */

import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'

const workflow = readFileSync(join(__dirname, '..', '.github', 'workflows', 'release.yml'), 'utf8').replace(/\r\n/g, '\n')
const macJob = workflow.slice(workflow.indexOf('\n  macos:\n'))
const [header, ...steps] = macJob.split(/\n(?= {6}- )/)

const SIGNED = "steps.signing.outputs.ready == 'true'"
const step = (name: string): string => {
  const found = steps.find((text) => text.includes(`- name: ${name}\n`))
  if (!found) throw new Error(`no step named ${name}`)
  return found
}

describe('macOS release job', () => {
  it('starts after the windows job, and also when that job failed', () => {
    expect(header).toContain('needs: windows\n')
    expect(header).toContain('if: ${{ !cancelled() }}\n')
  })

  it('gives signing secrets only to the check and to steps that sign', () => {
    const secret = /secrets\.(CSC_|APPLE_)/
    expect(header).not.toMatch(secret)
    const withSecrets = steps.filter((text) => secret.test(text))
    expect(withSecrets.length).toBe(3)
    for (const text of withSecrets) {
      expect(text.includes('id: signing') || text.includes(`if: ${SIGNED}`)).toBe(true)
    }
  })

  it('never lets electron-builder publish', () => {
    const builds = macJob.match(/exec electron-builder[^\n]*/g) ?? []
    expect(builds.length).toBe(2)
    for (const line of builds) expect(line).toContain('--publish never')
  })

  it('uploads only a signed build of a version tag, to the draft the windows job made', () => {
    const upload = step('Add the Mac files to the release draft')
    expect(upload).toContain(SIGNED)
    expect(upload).toContain("startsWith(github.ref, 'refs/tags/v')")
    expect(upload).toContain("needs.windows.result == 'success'")
    expect(upload).toContain('--json isDraft')
    expect(macJob).not.toContain('gh release create')
  })

  it('notarizes and checks the DMG before it is uploaded', () => {
    const check = step('Notarize the DMG and check the signatures')
    for (const command of ['notarytool submit "$dmg" --wait', 'stapler staple "$dmg"', 'stapler validate "$dmg"']) {
      expect(check).toContain(command)
    }
    expect(steps.indexOf(check)).toBeLessThan(steps.indexOf(step('Add the Mac files to the release draft')))
  })
})
