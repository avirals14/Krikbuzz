FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY server/package.json ./server/
COPY client/package.json ./client/
ENV NODE_LLAMA_CPP_SKIP_DOWNLOAD=true
# The CPU build requires these four native bindings. Use their locked versions
# and skip optional GPU backends and other architectures in the build stage.
RUN node --input-type=commonjs <<'NODE'
const pkg = require('./package.json');
const {packages} = require('./package-lock.json');
const platform = 'linux-' + process.arch;
const bindings = ['@node-llama-cpp/' + platform, '@rolldown/binding-' + platform + '-gnu',
  '@tailwindcss/oxide-' + platform + '-gnu', 'lightningcss-' + platform + '-gnu'];
pkg.dependencies = {...pkg.dependencies};
for (const name of bindings) pkg.dependencies[name] = packages['node_modules/' + name].version;
require('node:fs').writeFileSync('package.json', JSON.stringify(pkg));
NODE
RUN --mount=type=cache,target=/root/.npm npm ci --omit=optional --no-audit --no-fund --fetch-retries=1
COPY shared/ shared/
COPY client/ client/
ARG BUILD_SHA=unknown
RUN VITE_BUILD_SHA=$BUILD_SHA npm run build

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/client/dist ./client/dist
COPY --from=build /app/server/package.json ./server/package.json
COPY package.json ./
RUN node -e "import('node-llama-cpp').then(({getLlama})=>getLlama({gpu:false,build:'never'}))"
COPY shared/ shared/
COPY server/src/ server/src/
ARG BUILD_SHA=unknown
ENV BUILD_SHA=$BUILD_SHA
ENV NODE_ENV=production PORT=3000
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:3000/api/ready').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","server/src/live.js"]
