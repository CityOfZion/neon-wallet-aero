import {
  DEV_BRANCH_NAME,
  getChangelogNote,
  getCurrentVersion,
  getProductionVersion,
  getReleaseCandidateBranchName,
  MAIN_BRANCH_NAME,
  runCommand,
  verifyBranchExists,
  verifyIfBranchIsDev,
  verifyIfGitIsClean,
} from './utils'

async function exit(code: number) {
  await runCommand(`git checkout ${DEV_BRANCH_NAME}`).catch(() => {})
  process.exit(code)
}

async function main() {
  try {
    await verifyIfGitIsClean()
    await verifyIfBranchIsDev()

    // Fetch the dev branch latest changes
    await runCommand('git pull')

    // Fetch the latest main branch
    await runCommand(`git fetch origin ${MAIN_BRANCH_NAME}:${MAIN_BRANCH_NAME}`)

    const productionVersion = await getProductionVersion()
    const currentVersion = await getCurrentVersion()

    const releaseCandidateBranchName = getReleaseCandidateBranchName(currentVersion)
    const releaseCandidateBranchExists = await verifyBranchExists(releaseCandidateBranchName)

    if (productionVersion === currentVersion || !releaseCandidateBranchExists) {
      console.log(
        'You have to create a release candidate first. Please run the command `npm run create-release:candidate`'
      )
      process.exit(0)
    }

    // The CI uses the changelog entry to build the GitHub release description
    const changelogNote = await getChangelogNote(currentVersion)
    if (!changelogNote) {
      console.log(
        `There is no changelog entry for version ${currentVersion}. Please run the command \`npm run create-release:candidate\``
      )
      process.exit(0)
    }

    // The tag of a published release must never be moved
    const isDraftRelease = await runCommand(`gh release view v${currentVersion} --json isDraft --jq .isDraft`).catch(
      () => ''
    )
    if (isDraftRelease.trim() === 'false') {
      console.log(`The release v${currentVersion} is already published on GitHub.`)
      process.exit(0)
    }

    // Reuse the PR when the script runs again for the same version (e.g. after a fix in the release candidate)
    const existingPrUrl = await runCommand(`gh pr view ${releaseCandidateBranchName} --json url --jq .url`).catch(
      () => ''
    )

    if (existingPrUrl.trim()) {
      console.log(`PR already exists: ${existingPrUrl.trim()}`)
    } else {
      console.log('Creating the PR…')
      const prUrl = await runCommand(
        `gh pr create --base ${MAIN_BRANCH_NAME} --head ${releaseCandidateBranchName} --body "" --title "Release ${currentVersion}"`
      )
      console.log(`PR created: ${prUrl.trim()}`)
    }

    // Pushing the tag triggers the CircleCI production build, which creates the GitHub release as a draft.
    // The tag is moved (forced) when the script runs again, so the CI recreates the draft with the latest build
    const tagName = `v${currentVersion}`
    console.log(`Pushing the tag ${tagName}…`)
    await runCommand(`git tag -f ${tagName} ${releaseCandidateBranchName}`)
    await runCommand(`git push origin ${tagName} --force --no-verify`)

    console.log(
      `The CI is building the extension. The draft release ${tagName} will be available on GitHub to be published.`
    )
    console.log('Everything is ready! Cleaning up…')
    await exit(0)
  } catch (error) {
    console.error('\nAn error occurred:\n')
    console.error(error)
    await exit(1)
  }
}

process.on('SIGINT', async () => {})

main()
