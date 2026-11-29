# السيرفر على الموبايل

من يوم 2026-11-29 السيرفر شغال على موبايل OnePlus عليه Debian جوه chroot (Linux Deploy)، ومن غير systemd. الموبايل مش فاتح ولا بورت للنت، وكل حاجة بتعدّي من Cloudflare Tunnel اسمه `news-phone`:

| الدومين | بيروح فين |
| --- | --- |
| `news.nileorbit.com` | `http://localhost:3001` (السيرفر) |
| `ssh.nileorbit.com` | `ssh://localhost:22` |

## مكان كل حاجة

- الكود: `/var/lib/picoclaw/news-aggregator`، وصاحبه اليوزر `picoclaw`.
- المتغيرات: `/var/lib/picoclaw/news-aggregator/server.env`، وبيقراها `start.sh`.
- الداتا: `/srv/news-data`، والأسرار في `/srv/news-data/secrets`.
- العملية: شغالة بـ pm2 تحت اسم `news-server`، ومن اليوزر `picoclaw`. التحكم فيها بالأمر ده:
  `sudo -u picoclaw PM2_HOME=/var/lib/picoclaw/.pm2 pm2 <cmd>`
- التشغيل مع الإقلاع: `/etc/rc.local/50-services start|stop|status`. السكريبت ده بيشغّل sshd وcloudflared وpm2.
- الـ Tunnel: إعداداته في `/etc/cloudflared/config.yml`، ولوجه في `/var/log/homeserver/cloudflared.log`.
- الجزيرة محجوبة في مصر، فبتيجي عن طريق Worker على `relay.nileorbit.com`. التفاصيل في `apps/server/src/fetchRelay.ts`.
- اليوزرز اللي هيعدّوا على أي حاجة بالنت لازم يكونوا في الجروب `aid_inet`، لأن أندرويد بيمنع الـ sockets عن أي يوزر برّه الجروب ده.

## الـ deploy

أول ما يحصل push على `main`، الـ workflow اللي في `.github/workflows/deploy.yml` بيعمل كده:
1. يشغّل التستات ويعمل build للـ `dist` على runner بتاع GitHub.
2. يبعت الـ `dist` كـ tarball لليوزر `deploy` عن طريق `ssh.nileorbit.com`.
3. على الموبايل، `/usr/local/sbin/news-deploy <sha>` بياخد الـ tarball ويعمل الآتي:
   - يعمل `git checkout` للـ commit.
   - يعمل `pnpm install`، بس لو الـ lockfile اتغيّر.
   - يحط الـ `dist` الجديد ويعمل `pm2 restart`.
   - لو `/health` ماردّش في 90 ثانية، يرجّع النسخة اللي قبلها.

اللوج بتاعه في `/var/log/homeserver/news-deploy.log`.

**إعداد لأول مرة**، وبيتعمل مرة واحدة بس من على الموبايل:
```
cd /var/lib/picoclaw/news-aggregator && git pull
sudo bash deploy/phone/setup-deploy-user.sh
sudo cat /root/news-deploy-key        # انسخه في GitHub secret اسمه PHONE_DEPLOY_KEY
sudo rm /root/news-deploy-key
```
اليوزر `deploy` مش بيقدر يعمل غير حاجة واحدة بس، وهي تشغيل `news-deploy`. المفتاح بتاعه مربوط بالأمر ده، ومعندوش shell، وsudo مسموحله بالسكريبت ده بس.

## لو احتجنا نرجع لـ Google Cloud

السيرفر القديم موجود على الـ VM (`35.193.198.82`) وواقف (`docker stop`)، بس متمسحش. عشان نرجع له:
1. ننسخ `/srv/news-data` من الموبايل للـ volume بتاع `news-aggregator_server-data`.
2. نشغّل `sudo docker start news-aggregator-server-1`.
3. في Cloudflare نرجّع `news.nileorbit.com` لـ A record على `35.193.198.82`، من غير البروكسي.
