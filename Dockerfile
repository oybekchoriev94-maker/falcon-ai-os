FROM node:22-alpine3.22 AS builder
WORKDIR /app
COPY package*.json knexfile.js ./
RUN npm ci --production

FROM node:22-alpine3.22
WORKDIR /app
RUN apk add --no-cache tini curl postgresql16-client gzip font-dejavu \
  && test -f /usr/share/fonts/dejavu/DejaVuSans-Bold.ttf
COPY --from=builder /app/node_modules ./node_modules
COPY server.js package.json knexfile.js ./
COPY backend/ ./backend/
COPY middleware/ ./middleware/
COPY public/ ./public/
COPY ai/ ./ai/
COPY migrations/ ./migrations/
COPY scripts/ ./scripts/
# Volume ulanadigan papkalar imijda BO'LISHI shart: aks holda Docker ularni root nomidan yaratadi va
# `app` foydalanuvchisi yoza olmaydi (ovozli diktantlar jimgina saqlanmay qolgan edi).
RUN mkdir -p /backup /logs /app/logs /app/voice-recordings /app/ocr-documents \
      /app/public/uploads /app/public/reports && \
    addgroup -S app && adduser -S app -G app && \
    chown -R app:app /app /backup /logs
USER app
ENV NODE_ENV=production PORT=3000
VOLUME ["/backup"]
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD node scripts/healthcheck.cjs || exit 1
EXPOSE 3000
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "server.js"]
