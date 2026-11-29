# Push notifications (FCM direct) — setup

The app sends push through **Firebase Cloud Messaging HTTP v1** directly.
There is no Expo push service, no Expo push token and no dependency on an Expo
account: the device registers its native FCM token, and the server signs a JWT
with a service account to call FCM.

Two files make it work. Neither belongs in git.

## 1. `google-services.json` (mobile, build time)

Firebase → Project settings → your Android app (`com.nileorbit.newsrator`) →
download `google-services.json`.

The APK cannot mint an FCM token without it: `expo-notifications` calls
`FirebaseMessaging.getInstance()`, which throws when the Firebase config is
missing.

**Where it goes in CI:** repository secret `GOOGLE_SERVICES_JSON`.

GitHub → Settings → Secrets and variables → Actions → New repository secret,
name `GOOGLE_SERVICES_JSON`, and **paste the file contents as-is** — no base64
step. The workflow detects whether the value is raw JSON or base64 and decodes
accordingly, so the older base64 form still works if that is easier for you.

`.github/workflows/build-android.yml` writes it to
`apps/mobile/google-services.json` before prebuild, then **fails the build** if
the secret is missing, if the file has no client for `com.nileorbit.newsrator`,
or if prebuild did not copy it to `android/app/`. Shipping an APK that silently
cannot receive push is worse than failing the build.

`apps/mobile/app.config.js` adds `android.googleServicesFile` only when the file
is present, so a local build without the secret still runs (just without push).

## 2. Service-account key (server, runtime)

Firebase → Project settings → Service accounts → **Generate new private key**.

**Where it goes on the server:** `DATA_DIR/secrets/fcm-service-account.json`.

- **Production host** (see `deploy/phone/README.md`): `DATA_DIR` is `/srv/news-data`,
  so the key is `/srv/news-data/secrets/fcm-service-account.json`. Restart the
  server with pm2 after adding it, then look for the `[push]` lines in its log.
- **Docker fallback** (`deploy/gcp/README.md`): put the file in
  `~/news-aggregator/deploy/secrets/` on the host. `docker-compose.yml` mounts that
  directory read-only at `/data/secrets`.

```bash
# Docker fallback, on the VM
cd ~/news-aggregator
mkdir -p deploy/secrets
chmod 700 deploy/secrets
# paste the JSON into the file, then:
chmod 600 deploy/secrets/fcm-service-account.json
docker compose up -d server
docker compose logs server | grep '\[push\]'
```

`FCM_SERVICE_ACCOUNT_FILE` overrides the path. A missing key logs one warning at
boot and disables sending — the server stays up and keeps serving the news feed.

## What the server sends

One FCM v1 request per token, at most 10 in flight:

```json
{
  "message": {
    "token": "<device FCM token>",
    "notification": { "title": "خبر عاجل", "body": "<article title>" },
    "data": { "articleId": "<id>" },
    "android": {
      "priority": "high",
      "notification": { "channel_id": "breaking", "color": "#22C55E" }
    }
  }
}
```

The title shown above is the literal Arabic string the server sends ("breaking
news"). Breaking news uses the `breaking` channel and `high` priority; other news
uses `news` and `normal`. The digest uses its own `digest` channel and football
alerts use `football`. The app creates these channels on launch.

Rules for news pushes (`apps/server/src/push.ts`):

- matches the device preference (`urgent` = breaking only, `all` = everything);
- only articles this refresh **inserted** (first seen now), and never on the first
  refresh after boot, so a backfill never notifies anyone;
- only articles published in the last **90 minutes** (`PUSH_MAX_AGE_MS`). This was 15
  minutes until #76: Google News surfaces items 20-135+ minutes after publication, so
  the old gate dropped most breaking alerts;
- before a breaking push, an AI second opinion may veto a candidate that is not an
  event (`breakingAi.ts`). If the model is unreachable the rule's decision stands;
  `BREAKING_AI=0` turns the check off;
- the same story is not pushed again within 3 hours (`RECENT_PUSH_WINDOW_MS`), even if
  another outlet reports it later;
- one push per article per process.

A token FCM reports as `UNREGISTERED` / `NOT_FOUND` / `INVALID_ARGUMENT` is deleted
from the registry.

Log lines to look for: `[push] breaking sent to N/M devices` and `[push] breaking vetoed by AI`.

## Tokens from the old Expo setup

`ExponentPushToken[...]` records cannot be delivered by FCM and are dropped when
`push-tokens.json` is loaded. Devices re-register their FCM token the next time
the app starts with notifications allowed.
