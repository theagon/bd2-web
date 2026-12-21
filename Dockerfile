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
RUN npm run build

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
COPY --from=resources /out/game/ /srv/game/game/
COPY --from=resources /out/ASSETS-LICENSE.md /srv/game/ASSETS-LICENSE.md
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/game/world.json || exit 1
