import crypto from 'crypto'
import fs from 'fs/promises'
import path from 'path'

import { getChangelogNote, getCurrentVersion } from './utils'

const RELEASE_DIR = path.resolve(import.meta.dirname, '../release')
const OUTPUT_PATH = path.resolve(import.meta.dirname, '../release-notes.md')

// Same pattern used in the Neon Wallet Desktop GitHub releases
async function main() {
  const version = await getCurrentVersion()

  const changelogNote = await getChangelogNote(version)
  if (!changelogNote) {
    throw new Error(`There is no changelog entry for version ${version} in changelog.json`)
  }

  const zipFileName = (await fs.readdir(RELEASE_DIR)).find(fileName => fileName.endsWith(`-${version}.zip`))
  if (!zipFileName) {
    throw new Error(`The build for version ${version} was not found in ${RELEASE_DIR}`)
  }

  const fileBuffer = await fs.readFile(path.join(RELEASE_DIR, zipFileName))
  const checksum = crypto.createHash('sha256').update(fileBuffer).digest('hex')

  const notes = [
    '## **Build checksums:**',
    '',
    '### **Chrome Extension**:',
    `&emsp;Checksum: \`${checksum}\``,
    `&emsp;Command: \`sha256sum ${zipFileName}\``,
    '',
    "## What's New",
    '',
    ...changelogNote.changes.map(change => `- **${change}**`),
    '',
  ].join('\n')

  await fs.writeFile(OUTPUT_PATH, notes, 'utf-8')

  console.log(notes)
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
