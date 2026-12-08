# syntax=docker/dockerfile:1
FROM node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY scripts/build.mjs scripts/prepare-media.mjs ./scripts/
COPY src/ ./src/
COPY public/ ./public/

ARG ARCITECH_FORM_ENDPOINT=""
RUN npm run build

FROM nginx/nginx-unprivileged:stable-alpine
COPY --from=build /app/dist/ /site/
COPY <<'NGINX' /etc/nginx/conf.d/default.conf
server {
    listen 8080;
    server_name _;
    root /site;
    index index.html;
    absolute_redirect off;

    location / {
        try_files $uri $uri/ =404;
    }
}
NGINX

EXPOSE 8080
