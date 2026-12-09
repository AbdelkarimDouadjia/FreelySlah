# Node 24 LTS: the dependencies declare node >= 20.19 (API) and >= 22/24.12 (web build)
FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
# `npm ls` fails the build if npm ci left an incomplete tree (npm can crash and still exit 0)
RUN npm ci --omit=dev && npm ls --omit=dev --depth=0 >/dev/null && npm cache clean --force
COPY . .
RUN mkdir -p /app/uploads /app/private_uploads && chown -R node:node /app/uploads /app/private_uploads && chmod 700 /app/private_uploads
USER node
EXPOSE 8800
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8800/api/health || exit 1
CMD ["node", "server.js"]
