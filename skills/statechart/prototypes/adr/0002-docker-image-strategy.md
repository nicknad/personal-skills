# ADR 0002 — Docker image strategy

Date: 2026-12-03
Status: proposed

## Context

Versions 1–4 need different toolchains (Java+TLC, none, .NET+Coyote, Spin+gcc).
Two strategies: one fat image carrying every toolchain, or one image per
version/profile. Two sub-choices were also open: JDK vs prebuilt artifacts
in the runtime stage, and JRE vs JDK for V1.

## Measured evidence (all runs in this session)

| Image | Size | Notes |
| --- | --- | --- |
| node:22-bookworm-slim (base) | ~216 MB | shared by baseline and V1 |
| V1 with temurin **JRE** | 620 MB | suite ran but config-fuzz failed: `java -cp jar ConfigOracle.java` needs source-file mode (JDK compiler) |
| V1 with temurin **JDK** + procps | **716 MB** | upstream suite passes unchanged, exit 0 (524 tests, 506 pass, 18 lean skips) |
| Spin toolchain (Spin 6.5.2 + gcc + libc6-dev) | 402 MB | gcc must stay: pan is compiled per model |
| baseline (Node only) | ~240 MB | needs procps: the signal tests call `ps` |

- Two clean builds of the identical V1 context produce **byte-identical
  content layers** (11/11 layer digests equal); image IDs differ only by
  config timestamps. Pinning by the image digest of one canonical build is
  therefore sound; full image-ID reproducibility needs SOURCE_DATE_EPOCH
  work that docker does not do by default.
- Bind-mounted Windows trees are unusable as test inputs
  (`core.autocrlf` poisons shebangs → `env: node\r`); the tree must be baked
  from a `git -c core.autocrlf=false` archive.
- A fat image (Node + JDK + .NET SDK + Coyote + Spin + gcc) would be
  ~716 + ~700 (dotnet SDK) + ~400 (spin) ≈ 1.8 GB, forces one digest to
  change on any version's toolchain bump, and violates least-privilege
  per product.

## Decision

One image per version profile, all sharing digest- or checksum-pinned
bases: V1 = node-slim + temurin JDK + tla2tools.jar + procps; V4 =
bookworm-slim + Spin + gcc; V3 keeps the .NET SDK on the host or in a
per-repo image because it must build *the user's* project, not ours.
JDK (not JRE, not prebuilt) in V1: the upstream suite exercises
source-file java and the size delta is 96 MB.

## Consequences

- Operators pull N images; each is small, offline-capable, and its digest
  moves only when its own toolchain moves.
- The host-Docker requirement is the trade: environments without Docker
  fall back to the mise path (V1's image is the original code, so nothing
  is lost).
- SBOM/signing: syft+cosign were not run in this session; the layers are
  digest-pinned, but supply-chain attestation remains open work.
