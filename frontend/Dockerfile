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
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
