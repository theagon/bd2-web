FROM python:3.12-slim AS music
RUN apt-get update && apt-get install -y --no-install-recommends libopenmpt0 vorbis-tools
COPY bd2-web-original/Data/Music/ /modules/
COPY tools/music.py /music.py
RUN python /music.py

FROM python:3.12-alpine AS assets
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY bd2-web-original/tools/bd2/ bd2-web-original/tools/bd2/
COPY bd2-web-original/Data/ bd2-web-original/Data/
COPY tools/export.py tools/
RUN python -B tools/export.py

FROM node:22-alpine AS dependencies
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund

FROM dependencies AS build
COPY tsconfig.json .
COPY web/ web/
RUN npx tsc && npx vite build web

FROM dependencies AS tests
RUN apk add --no-cache chromium font-dejavu
ENV CHROMIUM_PATH=/usr/bin/chromium
COPY --from=build /app/web/ web/
COPY playwright.config.ts .
COPY tests/ tests/
CMD ["npm","test"]

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/web/dist/ /srv/game/
COPY --from=assets /app/web/public/game/ /srv/game/game/
COPY --from=music /music/ /srv/game/game/music/
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/game/world.json || exit 1
