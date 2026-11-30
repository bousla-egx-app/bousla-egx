# One container: builds the React app, then FastAPI serves it together with the API on $PORT.
FROM node:20-slim AS web
WORKDIR /web
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM python:3.11-slim
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ .
COPY --from=web /web/dist /app/static
ENV STATIC_DIR=/app/static DATABASE_URL=sqlite:////tmp/bousla.db
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-7860}"]
