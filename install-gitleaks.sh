cd /tmp
curl -fSL https://github.com/gitleaks/gitleaks/releases/download/v8.21.2/gitleaks_8.21.2_linux_x64.tar.gz -o gl.tgz
tar xzf gl.tgz
install -m 0755 gitleaks /usr/local/bin/gitleaks
ln -sf /usr/local/bin/gitleaks /usr/bin/gitleaks
rm -f gl.tgz gitleaks
/usr/local/bin/gitleaks version
echo DONE