# Build the Vite bundle
FROM node:20-alpine AS build
WORKDIR /app
# Blocks runtime values are public (OIDC client id, tenant key); no secrets here.
ENV VITE_BLOCKS_API_URL=https://blocksapi.slsblx.com \
    VITE_BLOCKS_OIDC_URL=https://iam.seliseblocks.com \
    VITE_BLOCKS_OIDC_CLIENT_ID=8c00b080-dfc5-4912-ab6e-116de0930ac6 \
    VITE_BLOCKS_X_BLOCKS_KEY=D82e2178d9a4947649050f02e4491b1e3 \
    VITE_BLOCKS_OIDC_SCOPE="openid profile"
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Serve the static bundle (HashRouter needs no SPA fallback)
FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
RUN printf 'server {\n  listen 80 default_server;\n  listen 8080 default_server;\n  root /usr/share/nginx/html;\n  index index.html;\n  location / { try_files $uri $uri/ =404; }\n}\n' > /etc/nginx/conf.d/default.conf
EXPOSE 80 8080
