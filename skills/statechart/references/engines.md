# Engine profiles and toolchain discovery

The skill needs only Node to parse and to render. Every engine below is
optional: `statechart doctor` reports what is installed, and a verify run
fails with a clear message when its engine is missing. Nothing is installed
globally by the skill itself.

## Base profile

Required by every command:

- Node.js 22.18 to 22.x, Node 23.6 or later, Bun 1.1.5 or later, or Deno 2.0
  or later, to run the TypeScript without a build step.

Contains no Java, no .NET SDK, no C compiler, and no Lean. `statechart
doctor`, argument validation, replay of recorded evidence, and the rendering
of existing output all work in the base profile alone.

## Coyote profile (implementation testing)

- The .NET SDK, version 8 or later, reachable as `dotnet` or through the
  `DOTNET` variable.
- The `coyote` command-line tool, on PATH or through `COYOTE`. Install it
  once into a directory you own:

  ```sh
  dotnet tool install --tool-path <dir> Microsoft.Coyote.CLI
  set COYOTE=<dir>/coyote        # or export COYOTE=<dir>/coyote
  ```

- NuGet access on the first build of a project, or a warm package cache.

The tool's host is built for one .NET major version; the skill runs it with
`DOTNET_ROLL_FORWARD=Major` in the child environment so a newer runtime can
host it. The generated harness targets `net8.0`, which every supported SDK
can build. See the `statechart-coyote` skill's `references/coyote.md` for what
the engine does and does not control.

## Spin profile (protocol model checking)

- The Spin model checker, `spin` on PATH or under `SPIN_HOME`. Prebuilt
  binaries are at https://spinroot.com/spin/Bin/index.html and the source is
  at https://github.com/nimble-code/Spin. A prebuilt Windows `spin.exe` is a
  Cygwin build: it needs `cygwin1.dll` beside it, or build Spin natively with
  any C compiler and byacc.
- A C compiler (`gcc`, `clang`, or `cc`) on PATH, or named by `CC`. Spin uses
  it to preprocess the model and to compile the generated verifier.

No Java and no .NET. See the `statechart-spin` skill's `references/promela.md`
for modeling and for the `@SC_EVENT` counterexample convention.

## TLA+ profile (optional compatibility engine)

- Java 11 or later, and `tla2tools.jar`.
- With `TLA2TOOLS` and `JAVA` set, the skill uses those paths directly.
- Without them, the first run installs the pinned tla2tools 1.7.4 and a Java
  runtime through `mise`, which needs the network.

Java lives only in this profile. The default commands never require it.

## Lean profile (proof audit)

- Lean pinned to `v4.34.1`: `LEAN_SYSROOT` pointing at a toolchain, or `lean`
  and `lake` on PATH, or a `mise` install.

## Doctor

```sh
statechart doctor                 # every engine
statechart doctor --engine spin  # one engine
```

The report names the executable it found, its version, what is missing, and
which profile needs it. Doctor never installs anything.
