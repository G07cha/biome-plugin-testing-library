# Releasing

1. Make sure `main` is green (run `pnpm bench` and `pnpm coverage` locally if in doubt).
2. Add a `## <version>` section to `CHANGELOG.md` and bump `version` in `package.json`.
3. Commit, tag and push:

   ```sh
   git commit -am "Release <version>"
   git tag v<version>
   git push origin main v<version>
   ```

The `Release` workflow checks that the tag matches `package.json`, runs the full check suite, publishes to npm with
provenance (`0.x` and prerelease versions under the `beta` dist-tag), and creates a GitHub prerelease with the
changelog section as notes. It needs an `npm` environment with an `NPM_TOKEN` secret allowed to publish
`biome-plugin-testing-library`.

Widening the Biome peer range: bump the pinned `@biomejs/biome` and `@biomejs/runtime`, run `pnpm test` (which
includes the package tests), `pnpm bench` and `pnpm coverage`, then extend `peerDependencies` (D5).
