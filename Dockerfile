FROM node:20-slim
WORKDIR /app
RUN corepack enable
COPY . .
# Only public Clerk build settings; never pass secret keys or DATABASE_URL as build args.
ARG VITE_CLERK_PUBLISHABLE_KEY
ARG VITE_CLERK_PROXY_URL
ARG CLERK_EXPECTED_ISSUER
RUN sh scripts/render-panel-build.sh
ENV NODE_ENV=production
ENV PORT=10000
EXPOSE 10000
CMD ["node", "server.js"]
