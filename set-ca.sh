#!/usr/bin/env bash
# Put $ENGRAM's contract address on the site: ./set-ca.sh 0x<token on Elysium>
# Writes it into web/index.html (window.__CA, read by the nav and footer) and the Worker vars, rebuilds, redeploys both.
set -euo pipefail
cd "$(dirname "$0")"
CA="${1:?usage: ./set-ca.sh 0x...}"
[[ "$CA" =~ ^0x[0-9a-fA-F]{40}$ ]] || { echo "Not an EVM address: $CA"; exit 1; }
perl -0pi -e "s#<script>window.__CA=[^<]*</script>#<script>window.__CA=\"$CA\"</script>#" web/index.html
perl -0pi -e "s#\"vars\": \{[^}]*\}#\"vars\": { \"TICKER\": \"\\\$ENGRAM\", \"TOKEN\": \"$CA\" }#" worker/wrangler.jsonc
./deploy.sh
echo "CA live: $CA"
