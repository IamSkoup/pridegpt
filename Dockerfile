FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY build.js ./
COPY client ./client
RUN mkdir -p public && npm run build
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3-venv fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN python3 -m venv /opt/docs && /opt/docs/bin/pip install --no-cache-dir -r requirements.txt
COPY --from=build /app/node_modules ./node_modules
COPY public ./public
COPY --from=build /app/public ./public
COPY server ./server
COPY package.json providers.json ./
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4317 PRIDE_PYTHON=/opt/docs/bin/python
USER node
EXPOSE 4317
CMD ["node","server/main.js"]