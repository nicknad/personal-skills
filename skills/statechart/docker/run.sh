#!/usr/bin/env sh
# Run one statechart engine in its toolchain image.
#
# Usage, from the directory that contains your inputs:
#   <skill dir>/docker/run.sh tla doctor --engine tla
#   <skill dir>/docker/run.sh tla Spec.tla --config Spec.cfg --out out-tla
#   <skill dir>/docker/run.sh spin verify --engine spin --model cache-db-race.pml --out out-spin
#   <skill dir>/docker/run.sh lean Foo.lean MyTheorem --out out-lean
#
# The current directory is mounted at /work. Use paths relative to it, or
# paths under /work. The skill directory is mounted read-only at /skill.

set -eu

engine=${1:-}
if [ -z "$engine" ]; then
    echo "usage: $0 tla|spin|lean -- <statechart arguments>" >&2
    exit 2
fi
shift
if [ "${1:-}" = "--" ]; then
    shift
fi

case "$engine" in
    tla) image="statechart-tla:1.7.4" ;;
    spin) image="statechart-spin:6.5.2" ;;
    lean) image="statechart-lean:4.34.1" ;;
    *)
        echo "unknown engine: $engine" >&2
        exit 2
        ;;
esac

skill_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)

if ! docker info >/dev/null 2>&1; then
    echo "Docker is not running or not reachable. Start Docker and retry." >&2
    exit 2
fi

if ! docker image inspect "$image" >/dev/null 2>&1; then
    echo "image $image is not built; run the build commands in $skill_dir/docker/README.md" >&2
    exit 2
fi

user_arg=""
if [ "$(uname -s)" = "Linux" ]; then
    user_arg="--user=$(id -u):$(id -g)"
fi

exec docker run --rm --init $user_arg \
    -e HOME=/tmp \
    -v "$skill_dir:/skill:ro" \
    -v "$PWD:/work" \
    -w /work \
    "$image" \
    node --disable-warning=ExperimentalWarning /skill/scripts/statechart.ts "$@"
