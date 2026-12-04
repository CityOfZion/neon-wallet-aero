import { format } from 'date-fns'
import inquirer from 'inquirer'
import isEqual from 'lodash/isEqual'

import type { TChangelogNote } from './utils'
import {
  DEV_BRANCH_NAME,
  getCurrentVersion,
  getProductionVersion,
  getReleaseCandidateBranchName,
  LOCALES_PATH,
  MAIN_BRANCH_NAME,
  readChangelog,
  runCommand,
  runCommandWithOutput,
  verifyIfBranchIsDev,
  verifyIfGitIsClean,
  writeChangelog,
} from './utils'

async function bumpVersion() {
  const { value: selectedBumpType } = await inquirer.prompt([
    {
      type: 'select',
      message: 'Select the bump type',
      name: 'value',
      loop: false,
      default: 'patch',
      choices: [
        { value: 'patch', name: 'Patch' },
        { value: 'minor', name: 'Minor' },
        { value: 'major', name: 'Major' },
      ],
    },
  ])

  const stdout = await runCommand(`npm version ${selectedBumpType} --no-git-tag-version --no-commit-hooks`)

  const bumpedVersion = stdout.trim().replace(/^v/, '')

  // Directly commit the changes to the dev branch because it is important to keep the dev branch updated
  await runCommand('git add package.json package-lock.json')
  await runCommand(`git commit -m "Bump version to ${bumpedVersion}" --no-verify`)
  await runCommand(`git push origin ${DEV_BRANCH_NAME} --no-verify`)

  return bumpedVersion
}

// The changelog entry of the version is used as the "What's New" section of the GitHub release description
async function createOrUpdateChangelog(version: string) {
  const changelog = await readChangelog()

  const lastChangelogIndex = changelog.notes.findIndex(item => item.version === version)
  const lastChangelog = changelog.notes[lastChangelogIndex]

  const { value } = await inquirer.prompt([
    {
      type: 'editor',
      message: 'Enter the release notes',
      name: 'value',
      default: JSON.stringify(
        lastChangelog ?? {
          version,
          date: format(new Date(), 'dd MMMM yyyy'),
          changes: [],
          url: `https://github.com/CityOfZion/neon-wallet-aero/releases/tag/v${version}`,
        },
        null,
        2
      ),
      postfix: '.json',
    },
  ])

  const updatedChangelog: TChangelogNote = JSON.parse(value)

  if (!Array.isArray(updatedChangelog.changes) || updatedChangelog.changes.length === 0) {
    throw new Error('The release notes must have at least one change.')
  }

  if (isEqual(lastChangelog, updatedChangelog)) return

  if (lastChangelogIndex >= 0) {
    changelog.notes.splice(lastChangelogIndex, 1)
  }

  changelog.notes.unshift(updatedChangelog)

  await writeChangelog(changelog)

  try {
    // Translates the English changelog changes into the other locales' changelog.json
    console.log('Translating changelog to other locales…')
    await runCommandWithOutput('npm run translate')
    await runCommand(`npx prettier --write "${LOCALES_PATH}/*/changelog.json"`)
  } catch {
    const { value: didTranslate } = await inquirer.prompt([
      {
        type: 'confirm',
        message:
          'It was not possible to translate the changelog automatically. Please translate it manually and confirm once done. Did you translate it already?',
        name: 'value',
      },
    ])

    if (!didTranslate) {
      throw new Error('Changelog translation is required to proceed.')
    }
  }

  // Directly commit the changes to the dev branch because it is important to keep the dev branch updated
  await runCommand(`git add ${LOCALES_PATH}`)
  await runCommand(`git commit -m "Update changelog for version ${version}" --no-verify`)
  await runCommand(`git push origin ${DEV_BRANCH_NAME} --no-verify`)
}

async function exit(code: number, branchName?: string, removeReleaseCandidateBranch?: boolean) {
  await runCommand('git merge --abort').catch(() => {})
  await runCommand(`git checkout ${DEV_BRANCH_NAME}`).catch(() => {})

  if (branchName) {
    await runCommand('git branch -D release-temp').catch(() => {})

    if (removeReleaseCandidateBranch) {
      await runCommand(`git branch -D ${branchName}`).catch(() => {})
    }
  }

  process.exit(code)
}

async function main() {
  let branchName: string | undefined

  try {
    await verifyIfGitIsClean()
    await verifyIfBranchIsDev()

    // Fetch the dev branch latest changes
    await runCommand('git pull')

    console.log('Installing dependencies…')
    await runCommandWithOutput('npm install')

    // Fetch the latest main branch
    await runCommand(`git fetch origin ${MAIN_BRANCH_NAME}:${MAIN_BRANCH_NAME}`)

    const { value: shouldGenerateBuild } = await inquirer.prompt([
      {
        type: 'confirm',
        message: 'Do you want to generate the build? (skip it when only updating the release candidate, e.g. notes)',
        name: 'value',
        default: true,
      },
    ])

    const productionVersion = await getProductionVersion()
    const currentVersion = await getCurrentVersion()
    const isFirstReleaseCandidate = productionVersion === currentVersion

    // It means this is the first release candidate and we need to bump the version
    const version = isFirstReleaseCandidate ? await bumpVersion() : currentVersion

    await createOrUpdateChangelog(version)

    branchName = getReleaseCandidateBranchName(version)

    // Create a new branch for the release candidate
    await runCommand(`git branch ${branchName}`).catch(() => {})

    // Create a temp branch for the release candidate. This branch is important when we are not running this script for
    // the first time so we need to update the current release candidate branch. `-B` resets a leftover temp branch from a
    // previous failed run instead of failing
    await runCommand('git checkout -B release-temp')

    // Merge the latest main into the release candidate branch. Merging (instead of rebasing) keeps the commit hashes,
    // so main and dev share the same history and the next release does not replay already released commits
    console.log('Merging the latest main into the release candidate branch')

    // `--allow-unrelated-histories` is only needed on the first release, while main does not share history with dev yet
    await runCommand(`git merge ${MAIN_BRANCH_NAME} --no-edit --allow-unrelated-histories`).catch(async () => {
      await inquirer.prompt([
        {
          type: 'confirm',
          name: 'value',
          message:
            'Looks like there are merge conflicts. Resolve them in another terminal, commit the merge (git commit --no-edit) and press enter to continue',
        },
      ])
    })

    await runCommand(`git checkout ${branchName}`)

    // Overwrite the release candidate branch with the new changes
    await runCommand('git reset --hard release-temp')

    // Push the release candidate branch to the remote
    await runCommand(`git push origin ${branchName} --force --no-verify`)

    if (shouldGenerateBuild) {
      // Pushing the `v<version>-rc` tag triggers the CircleCI release candidate build. The tag is moved (forced) on
      // every run, so each build points to the latest release candidate
      const tagName = `v${version}-rc`
      await runCommand(`git tag -f ${tagName} ${branchName}`)
      await runCommand(`git push origin ${tagName} --force --no-verify`)

      console.log(
        `Release candidate ${version} pushed. The CircleCI build artifact will be available in the build job.`
      )
    } else {
      console.log(`Release candidate ${version} pushed without generating the build.`)
    }

    console.log('Everything is ready! Cleaning up…')
    await exit(0, branchName, false)
  } catch (error) {
    console.error('\nAn error occurred:\n')
    console.error(error)
    await exit(1, branchName, true)
  }
}

process.on('SIGINT', async () => {})

main()
