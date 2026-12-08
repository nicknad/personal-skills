# Engine profiles and execution environments

Primary execution is split by engine:

| Engine | Primary execution | Image |
| --- | --- | --- |
| TLA+ / TLC | Docker | `statechart-tla:1.7.4` |
| Spin | Docker | `statechart-spin:6.5.2` |
| Lean 4 | Docker | `statechart-lean:4.34.1` |
| Coyote | Windows host | none |

Coyote is not containerized. It builds the operator's .NET project with the
host SDK and invokes the host `coyote` CLI. The other three engines run in
pinned images so the host does not need Java, Lean, Spin, or a C compiler.

Host toolchains remain a fallback when Docker is unavailable.

## Base CLI

The skill runs TypeScript with Node 22.18 to 22.x, Node 23.6 or later, Bun
1.1.5 or later, or Deno 2.0 or later.

The Docker images carry Node. The Windows host needs Node only for Coyote and
for host-fallback commands.

## Docker (primary for TLA+, Spin, and Lean)

Build the three images once per machine:

```powershell
docker build -f "<skill dir>\docker\tla.Dockerfile"  -t statechart-tla:1.7.4  "<skill dir>\docker"
docker build -f "<skill dir>\docker\spin.Dockerfile" -t statechart-spin:6.5.2 "<skill dir>\docker"
docker build -f "<skill dir>\docker\lean.Dockerfile" -t statechart-lean:4.34.1 "<skill dir>\docker"
```

Run an engine from the directory that holds its inputs:

```powershell
<skill dir>\docker\run.ps1 -Engine tla  Spec.tla --config Spec.cfg --out out-tla
<skill dir>\docker\run.ps1 -Engine spin verify --engine spin --model model.pml --out out-spin
<skill dir>\docker\run.ps1 -Engine lean Foo.lean MyTheorem --out out-lean
```

The runner mounts the base skill directory read-only at `/skill` and the
current directory at `/work`. Arguments use container paths: a relative path
such as `Spec.tla` resolves under `/work`, and `out-tla` writes to
`/work/out-tla`. A Windows path such as `C:\work\Spec.tla` does not exist
inside the container.

The images pin their base images by digest and verify each engine download
with SHA256:

| Image | Contents | Approx. size |
| --- | --- | --- |
| `statechart-tla:1.7.4` | Node 24, Temurin JDK 25, tla2tools 1.7.4 | 716 MB |
| `statechart-spin:6.5.2` | Node 24, Spin 6.5.2, gcc, libc6-dev | 611 MB |
| `statechart-lean:4.34.1` | Node 24, Lean 4.34.1, Lake | 4.7 GB |

Docker Desktop or Docker Engine must use Linux containers and share the drive
that holds the skill and the inputs. `docker/README.md` has the full build,
run, and doctor commands.

## Coyote profile (Windows host)

- The .NET SDK, version 8 or later, reachable as `dotnet` or through the
  `DOTNET` variable.
- The `coyote` command-line tool, on PATH or through `COYOTE`. Install it
  once into a directory you own:

  ```powershell
  dotnet tool install --tool-path C:\Users\<you>\.coyote-tool Microsoft.Coyote.CLI
  $env:PATH = "C:\Users\<you>\.coyote-tool;$env:PATH"
  ```

  The adapter probes `coyote` on PATH. Put the tool directory on PATH; do not
  rely on `COYOTE` alone.

- NuGet access on the first build of a project, or a warm package cache.

The tool's host is built for one .NET major version; the skill runs it with
`DOTNET_ROLL_FORWARD=Major` in the child environment so a newer runtime can
host it. The generated harness targets `net8.0`, which every supported SDK
can build. See the `statechart-coyote` skill's `references/coyote.md` for what
the engine does and does not control.

Coyote does not run in Docker. A container would not see the host SDK, the
target project's NuGet state, or the host `coyote` tool.

## TLA+ profile (host fallback)

- Java 11 or later, and `tla2tools.jar`.
- With `TLA2TOOLS` and `JAVA` set, the skill uses those paths directly.
- Without them, the first run installs the pinned tla2tools 1.7.4 and a Java
  runtime through `mise`, which needs the network.

Use this path only when Docker is unavailable. The Docker image already pins
both tools.

## Spin profile (host fallback)

- The Spin model checker, `spin` on PATH or under `SPIN_HOME`. Prebuilt
  binaries are at https://spinroot.com/spin/Bin/index.html and the source is
  at https://github.com/nimble-code/Spin. A prebuilt Windows `spin.exe` is a
  Cygwin build: it needs `cygwin1.dll` beside it, or build Spin natively with
  any C compiler and byacc.
- A C compiler (`gcc`, `clang`, or `cc`) on PATH, or named by `CC`. Spin uses
  it to preprocess the model and to compile the generated verifier.

On Windows, the Docker image is simpler than a native Spin build. Use the host
path only when Docker is unavailable.

## Lean profile (host fallback)

- Lean pinned to `v4.34.1`: `LEAN_SYSROOT` pointing at a toolchain, or `lean`
  and `lake` on PATH, or a `mise` install.

The Docker image sets `LEAN_SYSROOT` to the pinned release.

## Doctor

Run `doctor` inside the image for an engine that runs in Docker:

```powershell
<skill dir>\docker\run.ps1 -Engine tla  doctor --engine tla
<skill dir>\docker\run.ps1 -Engine spin doctor --engine spin
<skill dir>\docker\run.ps1 -Engine lean doctor --engine lean
```

Run it on the host for Coyote:

```powershell
node --disable-warning=ExperimentalWarning <skill dir>\scripts\statechart.ts doctor --engine coyote
```

A host `doctor` describes the host, not an image. Doctor never installs
anything.
