#!/usr/bin/env bash
set -euo pipefail
export SOURCE_DATE_EPOCH=1797508800
mkdir -p dist
python -m pip wheel --no-build-isolation --no-deps --no-cache-dir -w dist ./sdk/python
npm ci --prefix sdk/typescript --ignore-scripts --no-audit --no-fund
npm run build --prefix sdk/typescript
(cd sdk/typescript && npm pack --ignore-scripts --pack-destination ../../dist)
