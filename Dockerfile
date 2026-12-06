FROM node:22-alpine
WORKDIR /app
COPY package.json package.json
COPY deploy/server.mjs deploy/server.mjs
COPY web/ web/
EXPOSE 8080
CMD ["node", "deploy/server.mjs"]
