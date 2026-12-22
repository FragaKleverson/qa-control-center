FROM node:22.23.5-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN --mount=type=cache,id=qa-control-center-e2e-npm,target=/root/.npm,sharing=locked npm ci
COPY . .
ARG VITE_API_BASE_URL
RUN test -n "$VITE_API_BASE_URL" && npm run build

FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
