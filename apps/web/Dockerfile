# Build from the repo root: docker build -f apps/web/Dockerfile .
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
RUN npm ci --workspace @hiremind/web --ignore-scripts
COPY apps/web apps/web
ARG VITE_LIVE_MODULES=""
ENV VITE_LIVE_MODULES=$VITE_LIVE_MODULES
RUN npm run build -w @hiremind/web

FROM nginx:1.27-alpine
COPY infra/nginx/web.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
