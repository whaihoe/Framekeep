# Contributing to Framekeep

Use Node 24 from `.nvmrc` and npm. A clean checkout needs no provider keys or running database.

```sh
npm ci
npm run dev
```

Run `npm run format` to format source files and `npm run check` to verify formatting, types, tests and the production build. Run `npm test` for a faster feedback loop. Commit the lockfile with dependency changes. Use a new numbered migration for schema changes.

## Before opening a pull request

- Branch from current main. Keep each change focused and explain the user-visible behavior.
- Put browser and MCP adapters in apps. Put shared behavior in packages and cover it in tests. Keep the pixel routines browser-compatible.
- Follow the [interface guide](docs/design.md). Include desktop and mobile screenshots for visible changes.
- Use synthetic fixtures. Keep secrets, personal images and local project databases out of commits and logs.
- Describe how you tested the change. Update setup instructions and the [roadmap](docs/roadmap.md) when behavior changes.
