# ---- Diplomacy turn resolver: single-image build (server serves built client) ----
FROM node:22-bookworm AS base
WORKDIR /app

# install deps first (better caching)
COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
RUN npm install

# build the client
COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=8787
ENV DB_PATH=/data/diplomacy.sqlite
ENV CLIENT_DIST=/app/packages/client/dist
VOLUME /data
EXPOSE 8787

CMD ["npm", "run", "start"]
