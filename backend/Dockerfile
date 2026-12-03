FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=builder /app/dist ./dist
# Configuration (secrets included) is supplied at runtime via env_file / environment, never baked into the image.
USER node
EXPOSE 3000
# Run node directly (not via npm) so it receives SIGTERM from `docker stop`.
CMD ["node", "dist/server.js"]
