#!/bin/bash
# One-time setup on the phone for deploys from GitHub Actions. Run as root:
#   sudo bash deploy/phone/setup-deploy-user.sh
#
# Creates a `deploy` user whose ONLY ability is to run /usr/local/sbin/news-deploy:
# its SSH key is pinned to that command (no shell, no port forwarding), and sudo
# allows that one script and nothing else. Idempotent.
set -euo pipefail
cd "$(dirname "$0")"

install -o root -g root -m 755 news-deploy /usr/local/sbin/news-deploy

id deploy >/dev/null 2>&1 || useradd -m -s /bin/sh deploy
# Android chroot: only members of aid_inet may open network sockets.
getent group aid_inet >/dev/null && usermod -aG aid_inet deploy

echo 'deploy ALL=(root) NOPASSWD: /usr/local/sbin/news-deploy' > /etc/sudoers.d/news-deploy
chmod 440 /etc/sudoers.d/news-deploy
visudo -cf /etc/sudoers.d/news-deploy

KEY=/root/news-deploy-key
[ -f "$KEY" ] || ssh-keygen -q -t ed25519 -N '' -C 'github-actions-news-deploy' -f "$KEY"
install -d -o deploy -g deploy -m 700 /home/deploy/.ssh
printf 'command="sudo /usr/local/sbin/news-deploy $SSH_ORIGINAL_COMMAND",no-pty,no-port-forwarding,no-agent-forwarding,no-X11-forwarding %s\n' \
  "$(cat "$KEY.pub")" > /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

echo
echo "Done. Put the PRIVATE key below into the GitHub secret PHONE_DEPLOY_KEY"
echo "(repo Settings > Secrets and variables > Actions), then delete $KEY:"
echo "  sudo cat $KEY"
