# ViPYemen — production PocketBase service for Render.
FROM alpine:3.20

ARG PB_VERSION=0.23.12
ARG TARGETARCH=amd64

RUN apk add --no-cache ca-certificates unzip wget \
  && wget -q -O /tmp/pb.zip \
     "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip" \
  && unzip /tmp/pb.zip -d /usr/local/bin \
  && rm -f /tmp/pb.zip \
  && chmod 0755 /usr/local/bin/pocketbase \
  && mkdir -p /pb_data /pb_public

COPY entrypoint.sh /usr/local/bin/vipyemen-entrypoint
RUN chmod 0755 /usr/local/bin/vipyemen-entrypoint

ENV PB_DATA_DIR=/pb_data PB_PUBLIC_DIR=/pb_public
EXPOSE 8090
VOLUME ["/pb_data"]

ENTRYPOINT ["/usr/local/bin/vipyemen-entrypoint"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8090/api/health || exit 1
