FROM node:22-bookworm-slim

ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1

RUN useradd -m -u 1000 user

WORKDIR /app

COPY package.json package-lock.json tsconfig.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
COPY shared/package.json ./shared/

RUN npm ci --no-audit --no-fund

COPY backend ./backend
COPY frontend ./frontend
COPY shared ./shared
COPY public ./public
COPY tests ./tests

RUN npm run build && mkdir -p /app/backend/data && chown -R user:user /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=7860

USER user

EXPOSE 7860

CMD ["npm", "start"]
