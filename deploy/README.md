# VPS deployment

The frontend is a static Expo web export served by an unprivileged Nginx container. Supabase remains the managed backend for authentication and the database; no Supabase service-role key is copied to this server.

## Build and deploy

From the project root, build the static site:

```sh
npm ci
npm run typecheck
npm run build:web
```

Build and upload a web bundle from Windows PowerShell:

```sh
npm ci
npm run typecheck
npm run build:web
Compress-Archive -Path .\dist\* -DestinationPath .\web-dist-update.zip -Force
scp .\web-dist-update.zip .\deploy\update-web.sh root@YOUR_VPS:/opt/apps/tobedone/
ssh root@YOUR_VPS "bash /opt/apps/tobedone/update-web.sh"
```

Replace `YOUR_VPS` with the server address. The update script stages and validates the static bundle, saves the current `dist` directory as a rollback copy, recreates only the `tobedone-web` service, checks the local Nginx response, and rolls back if the health check fails. It does not restart other services.

The container is named `tobedone-web`, listens on port `8080` inside Docker, and joins the existing `ezbookkeeping-edge` network so a Cloudflare Tunnel on that network can reach it. It does not publish a host port or alter any existing container. Confirm the Nginx health with:

```sh
docker exec tobedone-web wget -qO- http://127.0.0.1:8080/ | head
```

## Cloudflare Tunnel route

The Cloudflare route is configured: public hostname `tbd.ratn.fyi` on the existing `finance-vps` tunnel points to `http://tobedone-web:8080`. The `tobedone-web` container is attached to that tunnel's `ezbookkeeping-edge` Docker network, and Cloudflare created the CNAME record. Keep this route when updating the web build; do not replace or recreate the existing tunnel container.

## Supabase URL configuration

The currently configured Supabase project has Site URL `https://tbd.ratn.fyi` and these exact redirect URLs: `https://tbd.ratn.fyi`, `http://localhost:8081`, and `tobedone://auth/callback`. Configure the same URLs on another project if you switch backends. Production confirmation and password-reset email delivery may require a custom SMTP provider.

## Updating the web build

Rebuild `dist/` with `npm run build:web`, copy the complete new `dist/` folder to the same VPS path, and restart with `docker compose up -d`. The build step adds the PWA manifest and home screen icons after Expo exports the web bundle. Keep `.env` out of the deployment archive; Expo's public Supabase URL and publishable/anon key are compiled into the browser bundle by design.
