FROM node:22.23.5-alpine
WORKDIR /app
COPY package*.json ./
RUN --mount=type=cache,id=qa-control-center-ghcr-npm,target=/root/.npm,sharing=locked npm ci
COPY prisma.config.ts ./
COPY prisma ./prisma
