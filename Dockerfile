# Clerk Assist hosted test site for Google Cloud Run. Synthetic test filings only.
# One container serves the API and the built frontend. Data lives in memory and resets on restart.

FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
# better-sqlite3 ships prebuilt binaries for linux-x64, so its compile-from-source install script is skipped.
RUN npm ci --ignore-scripts
COPY backend backend
COPY frontend frontend
COPY seed seed
RUN cd backend && npm run build:hosted && cd ../frontend && npm run build
RUN npm prune --omit=dev

FROM node:24-slim
ENV NODE_ENV=production HOSTED=1 PORT=8080
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/backend/package.json backend/
COPY --from=build /app/backend/dist backend/dist
COPY --from=build /app/backend/src/checks/checker.js backend/src/checks/
COPY --from=build /app/frontend/dist frontend/dist
COPY --from=build /app/seed/rules_corpus.json /app/seed/filings.jsonl seed/
USER node
EXPOSE 8080
CMD ["node", "backend/dist/cloud-run.js"]
