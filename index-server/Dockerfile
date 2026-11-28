# HyperSearch-Index – läuft ohne Zusatzpakete (SQLite ist in Node eingebaut)
FROM node:24-slim
WORKDIR /app
COPY package.json config.json ./
COPY src ./src
ENV NODE_ENV=production DATA_DIR=/data PORT=8080
RUN mkdir -p /data && chown node:node /data
VOLUME ["/data"]
EXPOSE 8080
USER node
CMD ["node", "--no-warnings", "src/server.js"]
