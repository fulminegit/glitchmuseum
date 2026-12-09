#!/usr/bin/env bash
set -euo pipefail

destination="$1"
mkdir -p "$destination"
cd "$destination"
base="https://github.com/fulminegit/glitchmuseum/releases/download/v0.4.0"
for file in glitchmuseum-0.4.0-py3-none-any.whl glitchmuseum-0.4.0.tar.gz; do
  curl --fail --silent --show-error --location --output "$file" "$base/$file"
done
sha256sum --check <<'DIGESTS'
35540be2134021aac84df3700ec37621b361ef34bb39cd1748d5c48cbc9db347  glitchmuseum-0.4.0-py3-none-any.whl
a5ac61702372e8cadf669a068dd58c087b5c436ebc5173538268e563e5b8ee0b  glitchmuseum-0.4.0.tar.gz
DIGESTS
