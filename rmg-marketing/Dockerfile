FROM node:24-alpine AS build
WORKDIR /site
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /site
COPY --from=build /site/dist ./dist
COPY server ./server
RUN mkdir /data && chown node /data
USER node
ENV DB_PATH=/data/leads.db
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8787/health || exit 1
CMD ["node", "server/server.mjs"]
