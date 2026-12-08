# Run one statechart engine in its toolchain image.
#
# Usage, from the directory that contains your inputs:
#   <skill dir>\docker\run.ps1 -Engine tla  doctor --engine tla
#   <skill dir>\docker\run.ps1 -Engine tla  Spec.tla --config Spec.cfg --out out-tla
#   <skill dir>\docker\run.ps1 -Engine spin verify --engine spin --model cache-db-race.pml --out out-spin
#   <skill dir>\docker\run.ps1 -Engine lean Foo.lean MyTheorem --out out-lean
#
# The current directory is mounted at /work. Use paths relative to it, or
# paths under /work. The skill directory is mounted read-only at /skill.
#
# Arguments are parsed from $args rather than a param block so the inner
# --engine, --model, and --out flags survive when this script is invoked with
# pwsh -File from CI as well as with & in an interactive shell.

$engine = $null
$rest = @()
for ($i = 0; $i -lt $args.Count; $i++) {
    $arg = $args[$i]
    if ($arg -eq "-Engine") {
        if ($i + 1 -ge $args.Count) {
            [Console]::Error.WriteLine("run.ps1: -Engine needs a value: tla, spin, or lean.")
            exit 2
        }
        $engine = $args[$i + 1]
        $i++
        continue
    }
    if ($arg -eq "--") {
        for ($j = $i + 1; $j -lt $args.Count; $j++) {
            $rest += $args[$j]
        }
        break
    }
    $rest += $arg
}

if (-not $engine) {
    [Console]::Error.WriteLine("usage: run.ps1 -Engine tla|spin|lean -- <statechart arguments>")
    exit 2
}

$images = @{
    tla  = "statechart-tla:1.7.4"
    spin = "statechart-spin:6.5.2"
    lean = "statechart-lean:4.34.1"
}

if (-not $images.ContainsKey($engine)) {
    [Console]::Error.WriteLine("run.ps1: unknown engine '$engine'. Use tla, spin, or lean.")
    exit 2
}

$skillDir = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$workDir = (Get-Location).Path
$image = $images[$engine]

docker info *> $null
if ($LASTEXITCODE -ne 0) {
    [Console]::Error.WriteLine("Docker is not running or not reachable. Start Docker Desktop or Docker Engine and retry.")
    exit 2
}

docker image inspect $image *> $null
if ($LASTEXITCODE -ne 0) {
    [Console]::Error.WriteLine("Image $image is not built. Run the build commands in $skillDir\docker\README.md.")
    exit 2
}

docker run --rm --init `
    -v "${skillDir}:/skill:ro" `
    -v "${workDir}:/work" `
    -w /work `
    $image `
    node --disable-warning=ExperimentalWarning /skill/scripts/statechart.ts @rest
exit $LASTEXITCODE
