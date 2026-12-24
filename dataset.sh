#!/usr/bin/env bash
set -euo pipefail
archive=${1:-data/raw/twiggy.zip}
mkdir -p data/raw
if [[ ! -f "$archive" ]]; then
  curl -fLsS --retry 2 https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip -o "$archive"
fi
echo "c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f  $archive" | sha256sum -c -
unzip -oq "$archive" 'twiggy_genie_v1/*.json' -d data/raw
node scripts/check-dataset.mjs
