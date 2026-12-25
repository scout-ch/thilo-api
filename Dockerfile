###############################################################################################
# THILO API - BUILD
###############################################################################################
FROM node:26-slim AS thilo-api-build

WORKDIR /srv/app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN NODE_ENV=production npm run build && npm prune --omit=dev --no-audit --no-fund

###############################################################################################
# THILO API - PRODUCTION
###############################################################################################
FROM node:26-slim AS thilo-api-production

ENV NODE_ENV=production
WORKDIR /srv/app

COPY --from=thilo-api-build --chown=node:node /srv/app ./
COPY docker/custom_entrypoint.sh docker/set_env_secrets.sh /docker/
# Checkouts on Windows may carry CRLF line endings
RUN sed -i 's/\r$//' /docker/*.sh && chmod +x /docker/*.sh

USER node
EXPOSE 1337

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 1337) + '/_health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"

ENTRYPOINT [ "/docker/custom_entrypoint.sh" ]
CMD [ "node_modules/.bin/strapi", "start" ]
