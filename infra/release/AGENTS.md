# release: builds the run image, scans it, publishes it to the application registry and records the release

Stack: TypeScript, Effect 4, Docker.

- `Dockerfile` lists on its `# Holds` lines every path the image adds beyond what its packages own, and on its `# Installs` lines the packages it adds beyond their dependencies; a build with any other is refused.
- The image is made from the committed files alone, so uncommitted changes to them stop the build before it starts.
- A blocking scan finding stops the build before anything is pushed; only a pushed image is recorded.

## Verify

- `bun run verify`
