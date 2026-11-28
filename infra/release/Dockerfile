# The run image: the Bun runtime of its base, the hello-world skill and the agents program. `bun run release` builds it
# for linux/amd64 from committed files alone, which are its whole context, and refuses an image that adds a path not
# named on a `# Holds` line or owned by a package it installs; a line ending in / holds everything beneath it. It also
# refuses a package that no `# Installs` line names and no named package needs.
#
# Holds /opt/repo-sandbox/skills/hello-world/
# Holds /opt/repo-sandbox/agents/
# Holds /work/
#
# Git, which clones a run's repositories over HTTPS.
# Installs git
#
# The base is pinned by its digest, so a release never changes under a run; the scan covers it.
ARG BASE=oven/bun:1.4.3-slim@sha256:14a223fa35747ec728bce300ef85888bc5f7958164d15bbba6a54b22b52a3288

# The agents program's dependencies, installed from the workspace's lockfile for that one program, with no install
# script run. The lockfile covers every layer of the workspace, so the context holds each layer's `package.json` for the
# install to be checked against it (the release layer's row says the same: agents by path with retry and every
# layer's `package.json` for the lockfile check), and only the program and the packages it runs on are installed.
# Peer dependencies are left out: the program's libraries name only optional ones (a bundler, a protocol SDK, a
# socket library) that it never loads, and the bundler's binary carries weaknesses with fixes that would block the
# release.
FROM ${BASE} AS agents-dependencies
WORKDIR /workspace
COPY . ./
RUN bun install --frozen-lockfile --production --ignore-scripts --omit=peer --filter @repo-sandbox/agents

# The skill and the program as committed, the program with its installed dependencies beside it, owned by root so a run
# cannot change them. With node_modules present, Bun installs nothing when a run starts.
FROM ${BASE}
# The base's own packages, brought up to their fixed versions, since the newest base can lag behind the distribution's
# fixes and a fixable weakness blocks the release, and the installed ones with what they need and nothing they only
# recommend. What the package manager leaves behind (package lists, logs, caches, a replaced config's old copy, a doc
# folder the base never had) is removed, so the image adds no path beyond its held ones and its packages' own.
RUN apt-get update \
    && apt-get upgrade --yes --no-install-recommends \
    && apt-get install --yes --no-install-recommends git \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/* /var/log/apt /var/log/dpkg.log /var/log/alternatives.log /var/cache/ldconfig/aux-cache \
        /etc/*.dpkg-old /usr/share/doc/apt/examples
WORKDIR /opt/repo-sandbox/skills/hello-world
COPY .agents/skills/hello-world/ ./
# The program is a workspace of its own in the image, as it is in the repository: its two packages beside it, and the
# lockfile its dependencies were installed from.
WORKDIR /opt/repo-sandbox/agents
COPY package.json bun.lock bunfig.toml ./
COPY apps/agents/ ./apps/agents/
COPY packages/domain/ ./packages/domain/
COPY packages/retry/ ./packages/retry/
COPY --from=agents-dependencies /workspace/node_modules ./node_modules
COPY --from=agents-dependencies /workspace/apps/agents/node_modules ./apps/agents/node_modules
COPY --from=agents-dependencies /workspace/packages/domain/node_modules ./packages/domain/node_modules
COPY --from=agents-dependencies /workspace/packages/retry/node_modules ./packages/retry/node_modules
# The folder of the runs' workspaces, empty and owned by the user runs are made as, which cannot make it under the
# root-owned `/` itself.
RUN mkdir /work && chown bun:bun /work
USER bun
