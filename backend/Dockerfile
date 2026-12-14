FROM golang:1.24-alpine AS builder
WORKDIR /src

COPY backend/go.mod backend/go.sum ./backend/
WORKDIR /src/backend
RUN go mod download

COPY backend/ ./
COPY docs/openapi.yaml /src/docs/openapi.yaml

RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/dlms-api ./cmd/api
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/dlms-seed ./cmd/seed

FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata && adduser -D -u 10001 dlms
WORKDIR /app

COPY --from=builder /out/dlms-api /app/dlms-api
COPY --from=builder /out/dlms-seed /app/dlms-seed
COPY --from=builder /src/docs/openapi.yaml /app/docs/openapi.yaml

ENV PORT=8080
ENV OPENAPI_SPEC_PATH=/app/docs/openapi.yaml

USER dlms
EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1

CMD ["/app/dlms-api"]
