# Build from the repo root: docker build -f apps/api/Dockerfile .
FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @hiremind/api --omit=dev --ignore-scripts
COPY apps/api apps/api
# The seed script reads the prototype data set; the API serves the OpenAPI contract.
COPY apps/web/src/data apps/web/src/data
COPY packages/contracts packages/contracts
WORKDIR /app/apps/api
ENV NODE_ENV=production
EXPOSE 4000
# Uploaded files (local storage driver), shared with the worker container through a volume
RUN mkdir -p /data/uploads && chown node /data/uploads
ENV STORAGE_DIR=/data/uploads
USER node
CMD ["node", "src/server.js"]
