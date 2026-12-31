# Contributing to Framekeep

Use Node 24 from `.nvmrc` and npm. A clean checkout needs no provider keys or running database.

```sh
npm ci
npm run dev
```

Run `npm run format` to format source files and `npm run check` to verify formatting, types, tests and the production build. Run `npm test` for a faster feedback loop. Commit the lockfile with dependency changes. Use a new numbered migration for schema changes.

## Before opening a pull request

- Start from current main and use a short branch such as `fix/screen-fit` or `feat/reference-picker`. Push the branch and open a PR into main. Wait for the verify job and resolve review comments before merging. Keep each change focused and explain the user-visible behavior.
- Put browser and MCP adapters in apps. Put shared behavior in packages and cover it in tests. Keep the pixel routines browser-compatible.
- Follow the [interface guide](docs/design.md). Attach synthetic desktop and mobile screenshots to the review for visible changes. Keep image files out of Git.
- Use synthetic fixtures. Keep secrets, personal images and local project databases out of commits and logs.
- Describe how you tested the change. Update setup instructions and the [roadmap](docs/roadmap.md) when behavior changes.

## Source-only pushes

Keep local projects in .data and generated files in outputs. The app demo is drawn from code. Run `git config --local core.hooksPath .githooks` in a fresh clone to check the staged tree before committing and outgoing commits before transfer. Check any existing hook configuration first. The hook checks intermediate commits too. Deleting a file in a later commit still leaves its contents in the earlier one. The hook also blocks direct pushes to main. The verify job checks every incoming commit after upload. Only the reviewed contents of docs/canvas.png are allowed as image media. Keep credentials outside the checkout. See [security reporting](SECURITY.md) for accidental disclosure. The source check in `npm run check` scans the staged tree.
