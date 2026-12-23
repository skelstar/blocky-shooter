FROM node:24-alpine
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev
COPY server/server.js server/bots.js ./
COPY index.html ../
COPY sounds ../sounds
USER node
EXPOSE 3000
CMD ["node", "server.js"]
