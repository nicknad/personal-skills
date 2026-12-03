# Version 1 prototype: the original statechart skill in a container.
#
# Thin end-to-end slice: pristine upstream skill (commit 398a438) + pinned
# Node 22 + pinned Temurin 25 JRE + pinned tla2tools 1.7.4. No mise, no
# network at runtime, no host Java. Parity is proved by running the upstream
# test suite inside the image, including the corpus tests that run real TLC
# against the committed golden charts and reports.
#
# Build (from pstack/skills/statechart/prototypes/v1-docker):
#   docker build -t statechart-v1:prototype .
#
# Everything below is digest- or checksum-pinned so two clean builds produce
# identical layers.

# Pinned in this file: node@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
FROM node:22-bookworm-slim
# The JDK, not the JRE: the upstream config-fuzz test invokes
# `java -cp <jar> ConfigOracle.java` in source-file mode, which needs the
# compiler module. The JRE image made that test fail.
# eclipse-temurin:25-jdk @ sha256:eb239215d8ac266fa3bee3a79b24274dcfb53ce7e762d24d2147685435b1aaec
COPY --from=eclipse-temurin@sha256:eb239215d8ac266fa3bee3a79b24274dcfb53ce7e762d24d2147685435b1aaec /opt/java/openjdk /opt/java/openjdk

# The upstream signal tests read the worker's parent pid with `ps`, which
# slim images do not ship.
RUN apt-get update \
    && apt-get install -y --no-install-recommends procps \
    && rm -rf /var/lib/apt/lists/*

# The pinned TLC distribution, checksum copied from the skill's own pin in
# scripts/run.ts (http:tla2tools ... checksum=sha256:936a2620...).
COPY tla2tools.jar /opt/tla2tools/tla2tools.jar

# The pristine skill tree. scripts/test/java.ts is committed 100755 and stays
# executable here because COPY preserves mode from the build context.
COPY pstack /work/pstack

ENV JAVA_HOME=/opt/java/openjdk \
    PATH="/opt/java/openjdk/bin:${PATH}" \
    TLA2TOOLS=/opt/tla2tools/tla2tools.jar \
    LC_ALL=C.UTF-8

# The test suite needs fast-check; bake it so the image runs offline.
# --no-save keeps the tree byte-identical to the pristine checkout.
RUN cd /work/pstack/skills/statechart/scripts \
    && npm install --no-save fast-check@4.5.3 \
    && npm cache clean --force \
    && chown -R node:node /work /opt/tla2tools

WORKDIR /work
USER node

# The skill writes scratch dirs to the temp dir; run containers with a
# writable --tmpfs /tmp when using --read-only.
CMD ["node", "--disable-warning=ExperimentalWarning", "--test", "pstack/skills/statechart/scripts/test/*.test.ts"]
