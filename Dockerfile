FROM nginx:alpine AS resources
WORKDIR /assets
COPY assets/ ./
ARG BD2_ASSET_BASE_URL=""
RUN set -eu; \
    file=$(awk 'NR == 1 {print $2}' SHA256SUMS); \
    if [ ! -f "$file" ]; then \
        if [ -z "$BD2_ASSET_BASE_URL" ]; then \
            echo "Missing assets/$file. Copy the asset pack into assets/ or use the complete ZIP." >&2; exit 1; \
        fi; \
        curl -fsSL --proto '=https' --retry 3 "$BD2_ASSET_BASE_URL/$file" -o "$file"; \
    fi; \
    sha256sum -c SHA256SUMS; \
    mkdir /out; tar -xzf "$file" -C /out; \
    test -s /out/game/world.json

FROM node:22-alpine AS dependencies
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund

FROM dependencies AS dev
COPY --from=resources /out/ /app/public/
COPY tsconfig.json .
EXPOSE 5173
HEALTHCHECK --interval=10s --timeout=3s --start-period=4s CMD wget -q -O /dev/null http://127.0.0.1:5173/game/world.json || exit 1
CMD ["npm","run","dev","--","--host","0.0.0.0","--strictPort"]

FROM dependencies AS build
COPY tsconfig.json .
COPY web/ web/
COPY server/ server/
ARG BD2_REVISION=""
RUN VITE_REVISION="$BD2_REVISION" npm run build

FROM build AS checks
COPY playwright.config.ts .
COPY tests/ tests/
CMD ["npm","run","test:core"]

FROM dependencies AS tests
RUN apk add --no-cache chromium font-dejavu
ENV CHROMIUM_PATH=/usr/bin/chromium
COPY --from=build /app/web/ web/
COPY --from=build /app/server/ server/
COPY playwright.config.ts .
COPY tests/ tests/
CMD ["npm","test"]

FROM node:22-alpine AS scores
WORKDIR /app
COPY server/ ./server/
ENV NODE_ENV=production PORT=8081 SCORES_DATA_DIR=/data
VOLUME /data
EXPOSE 8081
HEALTHCHECK --interval=10s --timeout=3s --start-period=2s CMD wget -q -O /dev/null http://127.0.0.1:8081/api/health || exit 1
CMD ["node","server/server.mjs"]

FROM nginx:alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY LICENSE THIRD_PARTY_NOTICES.md ASSETS-LICENSE.md /srv/game/
COPY --from=build /app/web/dist/ /srv/game/
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/game/world.json || exit 1

FROM runtime AS game
COPY --from=resources /out/game/ /srv/game/game/
