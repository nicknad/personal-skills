# syntax=docker/dockerfile:1

# Primary Spin execution image: Node, Spin 6.5.2, and the C compiler Spin
# needs for pan. The skill directory is mounted at /skill; the caller's work
# directory is mounted at /work.

FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates curl gcc libc6-dev make byacc \
    && rm -rf /var/lib/apt/lists/*

ARG SPIN_VERSION=6.5.2
ARG SPIN_SHA256=e46a3bd308c4cd213cc466a8aaecfd5cedc02241190f3cb9a1d1b87e5f37080a
RUN curl -fsSL "https://github.com/nimble-code/Spin/archive/refs/tags/version-${SPIN_VERSION}.tar.gz" \
        -o /tmp/spin.tar.gz \
    && echo "${SPIN_SHA256}  /tmp/spin.tar.gz" | sha256sum -c - \
    && tar -xzf /tmp/spin.tar.gz -C /opt \
    && cd "/opt/Spin-version-${SPIN_VERSION}" \
    && make -j"$(nproc)" \
    && install -m 0755 Src/spin /usr/local/bin/spin \
    && cd / \
    && rm -rf "/opt/Spin-version-${SPIN_VERSION}" /tmp/spin.tar.gz \
    && apt-get purge -y curl make byacc \
    && apt-get autoremove -y \
    && rm -rf /var/lib/apt/lists/*

ENV CC=gcc

WORKDIR /work

CMD ["spin", "-V"]
