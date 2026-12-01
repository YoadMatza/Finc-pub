# Caddy with the DuckDNS DNS-01 module, so the certificate for the DuckDNS name is obtained without
# opening port 80. Multi-arch (amd64 on the PC, arm64 on the Raspberry Pi) because both base images are.
# Pinned by digest and plugin version (security audit 2026-11-09, L1): this image holds the TLS key and the
# DuckDNS token. Refresh the digests deliberately: docker buildx imagetools inspect caddy:2 --format '{{.Manifest.Digest}}'
FROM caddy:2-builder@sha256:cda07fe9d82728c7ac44d844306d435e98131423dc7b114f05a8a8ecfff94707 AS builder
RUN xcaddy build --with github.com/caddy-dns/duckdns@v0.5.0

FROM caddy:2@sha256:4851e54a46b206517c574821bb5cc67f170d2156041e9fbc4c9193b45e84a75b
COPY --from=builder /usr/bin/caddy /usr/bin/caddy
# Not root (security research P2-03): Caddy listens on a high port and needs no privileges. New volumes take this
# ownership from the image; the caddy-perms service in docker-compose.yml fixes older volumes and the log folder.
# The base image gives the binary the file capability to bind low ports; with cap_drop ALL and no-new-privileges
# that capability makes exec fail, and port 7443 does not need it: a plain copy drops it.
RUN cp /usr/bin/caddy /usr/bin/caddy.plain && mv /usr/bin/caddy.plain /usr/bin/caddy \
    && mkdir -p /data/caddy /config/caddy && chown -R 10001:10001 /data /config
USER 10001:10001
