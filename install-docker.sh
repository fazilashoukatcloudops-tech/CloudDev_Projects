#!/bin/bash
set -x
echo STEP1_CURL
which curl

echo STEP2_DOWNLOAD
curl -fSL https://download.docker.com/linux/static/stable/x86_64/docker-27.5.1.tgz -o /tmp/docker.tgz
ls -la /tmp/docker.tgz

echo STEP3_EXTRACT
cd /tmp
tar xzf docker.tgz
ls -la /tmp/docker/

echo STEP4_INSTALL_BINARY
install -m 0755 /tmp/docker/docker /usr/local/bin/docker
/usr/local/bin/docker --version

echo STEP5_COMPOSE
mkdir -p /usr/local/lib/docker/cli-plugins
curl -fSL https://github.com/docker/compose/releases/download/v2.32.4/docker-compose-linux-x86_64 -o /usr/local/lib/docker/cli-plugins/docker-compose
chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
/usr/local/bin/docker compose version

echo STEP6_SUDOERS
mkdir -p /etc/sudoers.d
echo "jenkins ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/jenkins
chmod 0440 /etc/sudoers.d/jenkins

echo STEP7_VERIFY
su -s /bin/bash -c "sudo -n /usr/local/bin/docker --version" jenkins
su -s /bin/bash -c "sudo -n /usr/local/bin/docker compose version" jenkins
su -s /bin/bash -c "sudo -n /usr/local/bin/docker ps --format {{.Names}}" jenkins

echo === ALL_DONE ===
