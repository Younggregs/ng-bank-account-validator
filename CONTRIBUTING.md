# Contributing to ng-bank-account-validator

Thank you for considering contributing to ng-bank-account-validator! I welcome contributions of all kinds, including bug fixes, feature additions, and documentation improvements.

## Getting Started

1. **Fork the Repository** – Click the "Fork" button on the GitHub repo.
2. **Clone the Repository** – Clone your fork locally:
   ```sh
   git clone https://github.com/Younggregs/ng-bank-account-validator.git
   cd ng-bank-account-validator
   ```
3. **Install Dependencies** – Run:
   ```sh
   npm install
   ```
4. **Create a New Branch** – Use a meaningful name:
   ```sh
   git checkout -b feature-new-function
   ```

## Making Changes

Use Node.js 22.13+ on the 22.x line, or Node.js 24 or 26 for ESLint 10.
The published package still supports Node.js 22 and newer.

- Run `npm run lint` and `npm run format:check` to check the repository.
- Use `npm run lint:fix` and `npm run format` to apply automatic fixes.
- Review the resulting diff before committing.
- Follow the project's coding style.
- Ensure your changes do not break existing functionality.
- Run `npm run check:tests` to type-check the test suite. Jest transpiles each file independently.
- Run `npm run test:coverage` to test all source files and check the 95% global minimum for statements, branches, functions and lines.
- Write clear commit messages:
  ```sh
  git commit -m "Add new feature for X"
  ```

## Reviewing CI coverage

CI checks Node.js 22, 24 and 26. Each job reports coverage in the run summary.
Download the corresponding coverage artifact within seven days and open
`lcov-report/index.html` for file-level results. Reports remain available
when Jest produces coverage but a threshold fails.

Run `npm run test:coverage` followed by `node scripts/coverage-summary.mjs`
to reproduce the table locally.

## Checking the npm package

Run `npm run check:package` to build and pack the library, check the file
list and install the tarball offline in a temporary project. This verifies
CommonJS and ESM at runtime and compiles TypeScript consumers using Node16,
NodeNext and Bundler resolution. The temporary project is removed afterwards.

The expected package contains the README, license, manifest and compiled
JavaScript and declaration files for each source module. If the check detects
stale files in `dist`, inspect the unexpected files before removing them.

Run `npm run check:release` for the full local release checks, including
lint, formatting, type checks and test coverage. npm runs this command through
`prepublishOnly` before publishing. Neither check command publishes a release.

## Recording release notes

For a user-facing change, run `npm run changeset` and commit the generated
Markdown file in `.changeset/` with your PR. Describe what changed and any
migration steps. Choose `patch` for compatible fixes, `minor` for compatible
features or `major` for breaking changes. Internal tooling and documentation
edits can skip this step. CI tries applying pending notes in a disposable checkout.

## Preparing a release

1. Start a release branch from an up-to-date local `main` with a clean working tree.
2. Run `npm run release:status` to preview the next version and included notes.
   If there are no pending notes, stop here.
3. Run `npm run release:prepare` once. Changesets combines the notes into one
   version bump using the highest requested change level, updates `package.json`,
   writes `CHANGELOG.md` and removes the consumed notes. npm updates the lockfile.
4. Review the changelog and both package files. Run `npm run check:release`,
   then commit the generated changes including the deleted notes in a release PR.

These commands do not create tags or publish to npm. Publishing remains a
separate maintainer action after review.

## Submitting a Pull Request (PR)

1. **Push Your Changes**:
   ```sh
   git push origin feature-new-function
   ```
2. **Open a PR**:
   - Go to the GitHub repository.
   - Click "New Pull Request".
   - Provide a clear title and description.

## Reporting Issues

If you find a bug or have a feature request, [open an issue](https://github.com/Younggregs/ng-bank-account-validator/issues) with details.

---

Happy coding! 👽
