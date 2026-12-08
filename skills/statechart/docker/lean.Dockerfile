# syntax=docker/dockerfile:1

# Primary Lean 4 execution image: Node and the pinned Lean v4.34.1 release.
# The skill directory is mounted at /skill; the caller's work directory is
# mounted at /work.

FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates curl git libgmp10 unzip \
    && rm -rf /var/lib/apt/lists/*

ARG LEAN_VERSION=4.34.1
ARG LEAN_SHA256=3013aba02bb8bf31b1cf8c9d956d60fb95bb1c10920dfe91abcaa59cb461ddac
RUN curl -fsSL "https://github.com/leanprover/lean4/releases/download/v${LEAN_VERSION}/lean-${LEAN_VERSION}-linux.zip" \
        -o /tmp/lean.zip \
    && echo "${LEAN_SHA256}  /tmp/lean.zip" | sha256sum -c - \
    && mkdir -p /opt/lean /tmp/lean-unpack \
    && unzip -q /tmp/lean.zip -d /tmp/lean-unpack \
    && dir="$(find /tmp/lean-unpack -mindepth 1 -maxdepth 1 -type d | head -n 1)" \
    && cp -a "$dir"/. /opt/lean/ \
    && rm -rf /tmp/lean.zip /tmp/lean-unpack \
    && test -x /opt/lean/bin/lean \
    && test -x /opt/lean/bin/lake

ENV LEAN_SYSROOT=/opt/lean \
    PATH="/opt/lean/bin:${PATH}"

WORKDIR /work

CMD ["lean", "--version"]
