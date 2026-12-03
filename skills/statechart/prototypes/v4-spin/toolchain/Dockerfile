# Version 4 toolchain: pinned Spin 6.5.2 + gcc for pan, on a slim base.
#
# Build:
#   docker build -t statechart-spin:prototype .
#
# The tag reference is Spin 6.5.2 (latest stable release line). The sha256
# below is recorded after first fetch; rebuilds verify it.

FROM debian:bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates wget gcc make byacc libc6-dev \
    && rm -rf /var/lib/apt/lists/*

ARG SPIN_VERSION=6.5.2
ARG SPIN_SHA256=e46a3bd308c4cd213cc466a8aaecfd5cedc02241190f3cb9a1d1b87e5f37080a
RUN wget -q "https://github.com/nimble-code/Spin/archive/refs/tags/version-${SPIN_VERSION}.tar.gz" -O /tmp/spin.tar.gz \
    && echo "${SPIN_SHA256}  /tmp/spin.tar.gz" | sha256sum -c - \
    && tar -xzf /tmp/spin.tar.gz -C /opt \
    && rm /tmp/spin.tar.gz \
    && cd /opt/Spin-version-${SPIN_VERSION} \
    && make -j "$(nproc)" \
    && cp Src/spin /usr/local/bin/spin \
    && make clean >/dev/null \
    && rm -rf /opt/Spin-${SPIN_VERSION} \
    && apt-get purge -y wget byacc make \
    && apt-get autoremove -y \
    && rm -rf /var/lib/apt/lists/*

RUN useradd -ms /bin/bash checker
USER checker
WORKDIR /work

CMD ["spin", "--version"]
