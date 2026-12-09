FROM node:20-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY . .
RUN mkdir -p /app/uploads /app/private_uploads && chown -R node:node /app/uploads /app/private_uploads && chmod 700 /app/private_uploads
USER node
EXPOSE 8800
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8800/api/health || exit 1
CMD ["node", "server.js"]
