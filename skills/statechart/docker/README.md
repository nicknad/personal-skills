# Statechart toolchain images

Primary execution is split by engine:

| Engine | Primary execution | Image |
| --- | --- | --- |
| TLA+ / TLC | Docker | `statechart-tla:1.7.4` |
| Spin | Docker | `statechart-spin:6.5.2` |
| Lean 4 | Docker | `statechart-lean:4.34.1` |
| Coyote | Windows host | none |

Coyote stays on the Windows host because it builds the operator's .NET
project with the host SDK and invokes the host `coyote` CLI. Do not run
Coyote in these images.

## Build

Run from the repository root:

```powershell
docker build -f skills/statechart/docker/tla.Dockerfile  -t statechart-tla:1.7.4  skills/statechart/docker
docker build -f skills/statechart/docker/spin.Dockerfile -t statechart-spin:6.5.2 skills/statechart/docker
docker build -f skills/statechart/docker/lean.Dockerfile -t statechart-lean:4.34.1 skills/statechart/docker
```

Each image pins its base images by digest and its engine download by SHA256:

| Image | Contents | Approx. size |
| --- | --- | --- |
| `statechart-tla:1.7.4` | Node 24, Temurin JDK 25, tla2tools 1.7.4 | 716 MB |
| `statechart-spin:6.5.2` | Node 24, Spin 6.5.2, gcc, libc6-dev | 611 MB |
| `statechart-lean:4.34.1` | Node 24, Lean 4.34.1, Lake | 4.7 GB |

Each engine gets its own image so a TLA+ run does not pull Lean and Spin
toolchains, and a Spin run does not carry Java. The images do not contain the
skill. The runner mounts the current
`skills/statechart` directory read-only at `/skill`, so the CLI is always
the version in this repository.

## Run

From the directory that contains your inputs, use the runner. `<skill dir>` is the base statechart skill directory, such as `C:\Users\<you>\repos\personal-skills\skills\statechart`:

```powershell
# TLA+
<skill dir>\docker\run.ps1 -Engine tla doctor --engine tla
<skill dir>\docker\run.ps1 -Engine tla Spec.tla --config Spec.cfg --out out-tla

# Spin
<skill dir>\docker\run.ps1 -Engine spin doctor --engine spin
<skill dir>\docker\run.ps1 -Engine spin verify --engine spin --model cache-db-race.pml --out out-spin

# Lean
<skill dir>\docker\run.ps1 -Engine lean doctor --engine lean
<skill dir>\docker\run.ps1 -Engine lean Foo.lean MyTheorem --out out-lean
```

On macOS or Linux:

```sh
<skill dir>/docker/run.sh tla doctor --engine tla
<skill dir>/docker/run.sh spin verify --engine spin --model cache-db-race.pml --out out-spin
<skill dir>/docker/run.sh lean Foo.lean MyTheorem --out out-lean
```

The current directory is mounted at `/work`. Pass paths relative to it or
under `/work`:

```text
Spec.tla              -> /work/Spec.tla
out-tla               -> /work/out-tla
```

A Windows path such as `C:\work\Spec.tla` does not exist inside the
container. `--out` must be new or empty, as with the host command.

## Equivalent explicit command

The runner is a convenience wrapper around this shape:

```powershell
docker run --rm --init `
  -v "C:\Users\<you>\repos\personal-skills\skills\statechart:/skill:ro" `
  -v "C:\work:/work" `
  -w /work `
  statechart-tla:1.7.4 `
  node --disable-warning=ExperimentalWarning /skill/scripts/statechart.ts `
  Spec.tla --config Spec.cfg --out out-tla
```

## Doctor inside the image

`statechart doctor` on the Windows host describes the host, not the image.
Run it inside the image to check the engine actually used:

```powershell
<skill dir>\docker\run.ps1 -Engine tla doctor --engine tla
<skill dir>\docker\run.ps1 -Engine spin doctor --engine spin
<skill dir>\docker\run.ps1 -Engine lean doctor --engine lean
```

## Coyote

Coyote is not containerized. Run it on the Windows host with the .NET SDK
and the Coyote CLI:

```powershell
node --disable-warning=ExperimentalWarning `
  C:\Users\<you>\repos\personal-skills\skills\statechart\scripts\statechart.ts `
  verify --engine coyote `
  --project src\MyService.Tests\MyService.Tests.csproj `
  --test FullyQualifiedNameSuffix `
  --iterations 100 `
  --out statechart-output
```

## Requirements

- Docker Desktop or Docker Engine with Linux containers.
- Docker must be able to share the drive that holds the skill and inputs. If
  Docker reports "user declined directory sharing", enable the drive in
  Docker Desktop under **Settings > Resources > File sharing**.
- Host Node is only needed for Coyote and for non-container commands.
- Lean package builds may need network access for Lake dependencies.

## Fallback

If Docker is unavailable, the host toolchains documented in
`references/engines.md` still work. They are the fallback, not the primary
path.
