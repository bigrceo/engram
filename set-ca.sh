#!/usr/bin/env bash
# Put $UNFORGET live on the site in ~30 s (no code change):
#   ./set-ca.sh 0x<token address> ['https://<buy page>']
# Writes TOKEN / BUY_URL into the Worker vars and redeploys. The nav shows the CA chip (click = copy),
# the footer shows the CA + Buy link, and the Monday split starts counting the 1.5x holder bonus.
set -euo pipefail
cd "$(dirname "$0")"
CA="${1:?usage: ./set-ca.sh 0x... [buy-url]}"; BUY="${2:-https://dexscreener.com/robinhood/$1}"
[[ "$CA" =~ ^0x[0-9a-fA-F]{40}$ ]] || { echo "Not an EVM address: $CA"; exit 1; }
[[ "$BUY" =~ ^https:// ]] || { echo "buy url must be https"; exit 1; }
node -e '
const fs=require("fs"),p="worker/wrangler.jsonc";let s=fs.readFileSync(p,"utf8");
const set=(k,v)=>{const re=new RegExp(`"${k}": "[^"]*"`);s=re.test(s)?s.replace(re,`"${k}": "${v}"`):s.replace(/"vars": \{/,`"vars": { "${k}": "${v}",`)};
set("TOKEN",process.argv[1]);set("BUY_URL",process.argv[2]);fs.writeFileSync(p,s);' "$CA" "$BUY"
(cd worker && npx -y wrangler@4 deploy 2>&1 | grep -E "Version|https" )
gh variable set TOKEN -R bigrceo/unforget -b "$CA" >/dev/null 2>&1 || echo "(gh not logged in: set repo variable TOKEN=$CA by hand for the holder bonus)"
curl -s "$(grep -o 'https://unforget[^"]*workers.dev' cli/unforget.mjs | head -1)/api/stats" | grep -o '"token":"[^"]*"'
echo "CA live: $CA"
