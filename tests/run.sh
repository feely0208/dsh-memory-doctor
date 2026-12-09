#!/bin/bash
set -uo pipefail
cd "$(dirname "$0")/.."
node tests/test.mjs && node tests/digest.test.mjs && node tests/audit.test.mjs && node tests/explain.test.mjs && node tests/knowledge.test.mjs && node tests/proof.test.mjs
