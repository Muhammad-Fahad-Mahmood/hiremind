# Render: the API and the built web app in one image. The API serves the site, so the browser talks to one
# origin (the sign-in cookie needs that). Build from the repo root: docker build -f deploy/render/Dockerfile .
FROM node:22-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
RUN npm ci --workspace @hiremind/web --ignore-scripts
COPY apps/web apps/web
# Demo-account buttons only work with seeded data, so the live site hides them.
ENV VITE_SHOW_DEMO_ACCOUNTS=false
RUN npm run build -w @hiremind/web

FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @hiremind/api --omit=dev --ignore-scripts
COPY apps/api apps/api
COPY packages/contracts packages/contracts
COPY --from=web /app/apps/web/dist /app/web
WORKDIR /app/apps/api
# Files go to MongoDB (the free plan's disk is wiped on every restart). The heap cap keeps Node inside 512 MB.
ENV NODE_ENV=production WEB_DIST=/app/web STORAGE_DRIVER=db PORT=10000 NODE_OPTIONS=--max-old-space-size=384
USER node
EXPOSE 10000
CMD ["node", "src/server.js"]
