FROM node:24-alpine

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY server.cjs ./

ENV PORT=9000
EXPOSE 9000

CMD ["node", "server.cjs"]
