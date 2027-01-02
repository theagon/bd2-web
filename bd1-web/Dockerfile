FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json .
COPY web/ web/
RUN npm run build

FROM nginx:alpine AS game
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/web/dist/ /srv/game/
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/game/world.json || exit 1
