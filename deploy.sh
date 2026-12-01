#!/usr/bin/env bash
# Build the site, deploy the Worker (API + MCP), publish the static site to gh-pages (engramlayer.xyz).
set -euo pipefail
cd "$(dirname "$0")"
(cd web && npm run build >/dev/null)
(cd worker && npx wrangler deploy 2>&1 | grep -E "Deployed|https" || true)
tmp=$(mktemp -d); git worktree add -q "$tmp" gh-pages
find "$tmp" -mindepth 1 -maxdepth 1 ! -name .git ! -name CNAME -exec rm -rf {} +
cp -R web/dist/. "$tmp"/; cp web/dist/index.html "$tmp"/404.html
(cd "$tmp" && git add -A && git commit -qm "Site: $(git -C .. log -1 --format=%h 2>/dev/null || date +%F)" && git push -q origin gh-pages) || echo "gh-pages: nothing to publish"
git worktree remove --force "$tmp"
