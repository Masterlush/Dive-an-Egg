#!/usr/bin/env bash
# Builds minimal libnss3/libnssutil3/libnspr4 ABI stubs so a headless Chromium
# binary (e.g. @sparticuz/chromium) can start in a sandbox that has no system NSS
# packages and no package-manager access. Test-only: cert validation is stubbed out.
#
#   ./tools/offline-browser/build.sh      # -> tools/offline-browser/out/*.so
#   LD_LIBRARY_PATH=$PWD/tools/offline-browser/out node test.mjs
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$here/out"
gcc -shared -fPIC -O1 -o "$here/out/libnss3.so"     "$here/nss_stub.c" -Wl,--version-script="$here/nss.map"
gcc -shared -fPIC -O1 -o "$here/out/libnssutil3.so" "$here/nss_stub.c" -Wl,--version-script="$here/util.map"
gcc -shared -fPIC -O1 -o "$here/out/libnspr4.so"    "$here/nspr.c"
echo "built stubs in $here/out"
