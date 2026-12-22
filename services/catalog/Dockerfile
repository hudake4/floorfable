FROM node:24-slim AS build
WORKDIR /service
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev --ignore-scripts

FROM node:24-slim
WORKDIR /service
ENV NODE_ENV=production
COPY --from=build /service/package.json ./
COPY --from=build /service/node_modules ./node_modules
COPY --from=build /service/dist ./dist
COPY migrations ./migrations
COPY sources.json ./
USER node
# The same image runs all three: dist/api-main.js, dist/worker-main.js and dist/migrate-main.js.
CMD ["node", "dist/api-main.js"]
