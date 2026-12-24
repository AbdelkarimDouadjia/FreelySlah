FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
# fail here, not later with "vite: not found", if npm ci left an incomplete tree
RUN npm ci && npm ls --depth=0 >/dev/null
COPY . .
# Public, build-time values (Firebase web config is not secret)
ARG VITE_API_URL
ARG VITE_SOCKET_URL
ARG VITE_FIREBASE_API_KEY
ARG VITE_FIREBASE_AUTH_DOMAIN
ARG VITE_FIREBASE_PROJECT_ID
ARG VITE_FIREBASE_STORAGE_BUCKET
ARG VITE_FIREBASE_MESSAGING_SENDER_ID
ARG VITE_FIREBASE_APP_ID
ARG VITE_FIREBASE_MEASUREMENT_ID
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
# When the API or the socket server has its own address, the page policy must allow it too
ARG VITE_API_URL
ARG VITE_SOCKET_URL
RUN for url in "$VITE_API_URL" "$VITE_SOCKET_URL"; do \
      origin=$(printf '%s' "$url" | grep -oE '^https?://[A-Za-z0-9.:-]+' || true); \
      [ -z "$origin" ] || sed -i -E "s#(connect|img|media)-src 'self'#& $origin#g; s#connect-src 'self'#& ws${origin#http}#" /etc/nginx/conf.d/default.conf; \
    done
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
