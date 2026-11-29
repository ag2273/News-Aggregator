# Server on the phone

Since 2026-11-29 the server runs on an Android phone with Debian in a chroot (Linux Deploy), without systemd. The phone opens no ports to the internet: everything goes through the Cloudflare Tunnel `news-phone`.

| Hostname | Goes to |
| --- | --- |
| `news.nileorbit.com` | `http://localhost:3001` (the server) |
| `ssh.nileorbit.com` | `ssh://localhost:22` |

## Where things are

- **Code:** `/var/lib/picoclaw/news-aggregator`, owned by the `picoclaw` user.
- **Environment:** `/var/lib/picoclaw/news-aggregator/server.env`, loaded by `start.sh`.
- **Data:** `/srv/news-data`. Secrets are in `/srv/news-data/secrets`.
- **Process:** pm2 runs `news-server` as `picoclaw`. Control it with:
  `sudo -u picoclaw PM2_HOME=/var/lib/picoclaw/.pm2 pm2 <cmd>`
- **Boot:** `/etc/rc.local/50-services start|stop|status` starts sshd, cloudflared and pm2.
- **Tunnel:** config in `/etc/cloudflared/config.yml`, log in `/var/log/homeserver/cloudflared.log`.
- **Al Jazeera:** blocked in Egypt, so it is fetched through the Worker at `relay.nileorbit.com`. See `apps/server/src/fetchRelay.ts`.
- **Network access:** a user that needs the network must be in the `aid_inet` group. Android refuses sockets to any other user.

## Deploys

Every push to `main` runs `.github/workflows/deploy.yml`:

1. A GitHub runner runs the tests and builds `dist`.
2. It sends `dist` as a tarball to the `deploy` user over `ssh.nileorbit.com`.
3. On the phone, `/usr/local/sbin/news-deploy <sha>` takes the tarball and:
   - checks out the commit,
   - runs `pnpm install`, but only when the lockfile changed,
   - swaps in the new `dist` and runs `pm2 restart`,
   - restores the previous build if `/health` does not answer within 90 seconds.

Its log is `/var/log/homeserver/news-deploy.log`.

**First-time setup** (once, on the phone):

```
cd /var/lib/picoclaw/news-aggregator && git pull
sudo bash deploy/phone/setup-deploy-user.sh
sudo cat /root/news-deploy-key        # copy into the GitHub secret PHONE_DEPLOY_KEY
sudo rm /root/news-deploy-key
```

The `deploy` user can do one thing only: run `news-deploy`. Its key is pinned to that command, it has no shell, and sudo allows only that script.

## Going back to Google Cloud

The old server is still on the Google Cloud VM. It is stopped (`docker stop`) but not deleted. To switch back:

1. Copy `/srv/news-data` from the phone into the `news-aggregator_server-data` volume on the VM.
2. Run `sudo docker start news-aggregator-server-1`.
3. In Cloudflare, point `news.nileorbit.com` back to an A record for the VM's external IP, with the proxy off.
