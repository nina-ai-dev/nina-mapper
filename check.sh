#!/usr/bin/env bash
# Run from any directory. The old pinned shell supplies its Python environment.
# The compiler and Python implementation must both support Metis spec 21.
set -euo pipefail
cd "$(dirname "$0")"
if [[ -z "${METIS_PY:-}" ]]; then
    source "${PINNED:-$HOME/.cache/nina-sitl/pinned}/env.sh"
fi
export METISC="${MAPPER_METISC:-$PWD/../../metis-lang/src/metisc}"
export METIS="${METIS:-$(dirname "$METIS_PY")/metis}"
export PYTHONPATH="${MAPPER_METISPY:-$PWD/../../metispy}${PYTHONPATH:+:$PYTHONPATH}"
"$METISC" --rows sim/world.llp
"$METISC" --rules sim/world.llp >/dev/null
"$METISC" --rules belief/inspect.llp >/dev/null

scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
reject_extension() {
    local expected="$1"
    if "$METISC" --rules sim/world.llp --extension "$scratch/bad.llp" >"$scratch/out" 2>&1 ||
        ! grep -Fq "$expected" "$scratch/out"; then
        cat "$scratch/out" >&2
        echo "Expected compiler refusal mentioning $expected" >&2
        exit 1
    fi
    echo "Expected refusal verified ($expected)"
}
cat >"$scratch/bad.llp" <<'CASE'
catalog incomplete 1.
extends wayfinding_review.
provenance hand "fixture" "2026-12-15".
type unchecked < review_item open.
CASE
reject_extension 'no row of verified_by'
cat >"$scratch/bad.llp" <<'CASE'
catalog ambiguous 1.
extends wayfinding_review.
provenance hand "fixture" "2026-12-15".
type confusing < passage_change open.
requires_scope(X, directory_steward) :- X : confusing.
CASE
reject_extension '2 rows of requires_scope'

"$METIS_PY" ../nina-narratives/ontology/pysim.py sim
(cd belief && go test -count=1 -v ./... && go vet ./...)
"$METIS_PY" -m unittest discover -s example
"$METIS_PY" ../nina-narratives/ontology/providers.py --strict contract
