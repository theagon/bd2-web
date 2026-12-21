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

FROM python:3.12-alpine AS pack
COPY --from=assets /app/web/public/game/ /game/
COPY --from=music /music/ /game/music/
COPY ASSETS-LICENSE.md /ASSETS-LICENSE.md
COPY tools/pack.py /pack.py
RUN python /pack.py

FROM scratch
COPY --from=pack /out/ /
