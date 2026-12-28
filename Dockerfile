# Pixlane: zero-dependency static studio server.
FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=4173 \
    HOST=0.0.0.0

WORKDIR /app

# Only the runtime files: server, studio, CLI. No npm install needed.
COPY server.js ./server.js
COPY public ./public
COPY bin ./bin

# Run as the unprivileged node user shipped with the image.
USER node

EXPOSE 4173

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:4173/api/health || exit 1

CMD ["node", "server.js"]
