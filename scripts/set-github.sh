#!/bin/bash
# Connects the site editor (desiweb.org/admin/edit) to GitHub, so Publish can save changes to the site.
# Saves the key into Vercel without showing it on screen or saving it anywhere else.
# Run from Terminal:  bash "/Users/jt/Desktop/desiweb/website/scripts/set-github.sh"
#
# Make the key first (2 minutes): https://github.com/settings/personal-access-tokens/new
#   Token name:         desiweb site editor
#   Expiration:         1 year (or No expiration)
#   Repository access:  Only select repositories -> designweb
#   Permissions -> Repository permissions:
#       Contents:         Read and write
#       Commit statuses:  Read-only
#   Tap "Generate token", then copy it (starts with github_pat_).
cd "$(dirname "$0")/.." || exit 1
REPO="ykshowyourwork/designweb"

while true; do
  read -r -s -p "Paste the GitHub key (typing is hidden): " TOKEN
  echo
  TOKEN="$(printf %s "$TOKEN" | tr -d '[:space:]')"
  if [[ ! "$TOKEN" =~ ^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$ ]]; then
    echo "  That doesn't look like a GitHub key (it starts with github_pat_). Try again."
    continue
  fi
  CODE=$(curl -s -o /tmp/desiweb-gh-check.json -w "%{http_code}" -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" "https://api.github.com/repos/$REPO")
  CAN_PUSH=$(grep -o '"push": *true' /tmp/desiweb-gh-check.json)
  rm -f /tmp/desiweb-gh-check.json
  if [[ "$CODE" != "200" ]]; then
    echo "  GitHub didn't accept it for $REPO (code $CODE). Check the key picks the designweb repo, then try again."
    continue
  fi
  if [[ -z "$CAN_PUSH" ]]; then
    echo "  The key can read the repo but can't save to it. Set Contents to 'Read and write', then try again."
    continue
  fi
  break
done

for env in production preview; do
  vercel env rm GITHUB_TOKEN "$env" --yes >/dev/null 2>&1
  printf %s "$TOKEN" | vercel env add GITHUB_TOKEN "$env" >/dev/null 2>&1 || { echo "  Could not save it ($env). Is the Vercel CLI signed in? Run: vercel login"; exit 1; }
done
unset TOKEN
echo "  Saved. GitHub said the key works."
echo
echo "Done. Tell Claude \"github key is in\" and it will redeploy and test the editor."
