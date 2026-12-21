FROM python:3.12-slim AS base
RUN python -m pip install --no-cache-dir --upgrade pip==26.3.1

FROM base AS deps
WORKDIR /srv
COPY apps/telemetry-processor/requirements.txt .
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt

FROM base
WORKDIR /srv
COPY --from=deps /install /usr/local
COPY apps/telemetry-processor/ ./
COPY packages/contracts/topics.json ./
USER 10001
CMD ["uvicorn","main:app","--host","0.0.0.0","--port","8000"]
