# ViP Yemen — PocketBase image for Render (vi-p-yemen-v3)
# Disk: /pb/pb_data   ·   Port: 8090   ·   Health: /api/health
FROM alpine:latest
RUN apk add --no-cache ca-certificates curl unzip
ADD https://github.com/pocketbase/pocketbase/releases/download/v0.23.0/pocketbase_0.23.0_linux_amd64.zip /tmp/pb.zip
RUN unzip /tmp/pb.zip -d /pb/ && rm /tmp/pb.zip
COPY entrypoint.sh /pb/entrypoint.sh
RUN chmod +x /pb/entrypoint.sh
EXPOSE 8090
CMD ["/bin/sh", "/pb/entrypoint.sh"]
