# syntax=docker/dockerfile:1

# Primary TLA+ execution image: Node, Temurin JDK 25, and tla2tools 1.7.4.
# The skill directory is mounted at /skill; the caller's work directory is
# mounted at /work. Nothing in this image installs at run time.

FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f

# The JDK, not the JRE: the corpus fuzz oracle runs java in source-file mode.
COPY --from=eclipse-temurin:25-jdk@sha256:eb239215d8ac266fa3bee3a79b24274dcfb53ce7e762d24d2147685435b1aaec /opt/java/openjdk /opt/java/openjdk

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl procps \
    && rm -rf /var/lib/apt/lists/*

ARG TLA2TOOLS_VERSION=1.7.4
ARG TLA2TOOLS_SHA256=936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88
RUN mkdir -p /opt/tla2tools \
    && curl -fsSL "https://github.com/tlaplus/tlaplus/releases/download/v${TLA2TOOLS_VERSION}/tla2tools.jar" \
        -o /opt/tla2tools/tla2tools.jar \
    && echo "${TLA2TOOLS_SHA256}  /opt/tla2tools/tla2tools.jar" | sha256sum -c - \
    && chmod 0444 /opt/tla2tools/tla2tools.jar

ENV JAVA_HOME=/opt/java/openjdk \
    JAVA=/opt/java/openjdk/bin/java \
    PATH="/opt/java/openjdk/bin:${PATH}" \
    TLA2TOOLS=/opt/tla2tools/tla2tools.jar \
    LC_ALL=C.UTF-8

WORKDIR /work

CMD ["node", "--version"]
