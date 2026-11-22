# ViP Yemen — PocketBase (cloud replica on Render)
#
# A tiny, reproducible image: Alpine + the official PocketBase binary, data on
# the mounted persistent disk at /pb_data. No build tools, no shell scripts with
# executables, nothing that depends on the repository.
#
# Build:  docker build -t vip-pb ./pocketbase
# Run:    docker run -p 8090:8090 -v pbdata:/pb_data vip-pb

FROM alpine:3.20

ARG PB_VERSION=0.23.12
ARG TARGETARCH=amd64

RUN apk add --no-cache ca-certificates unzip wget \
  && wget -q -O /tmp/pb.zip \
     "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip" \
  && unzip /tmp/pb.zip -d /usr/local/bin \
  && rm /tmp/pb.zip \
  && chmod +x /usr/local/bin/pocketbase \
  && mkdir -p /pb_data

EXPOSE 8090

# --dir keeps every record and every uploaded file on the persistent disk.
CMD ["/usr/local/bin/pocketbase", "serve", "--http=0.0.0.0:8090", "--dir=/pb_data", "--automigrate"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8090/api/health || exit 1
