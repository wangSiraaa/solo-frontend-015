#!/usr/bin/env bash
# 在无 root 的 Debian 12 arm64/x64 环境下，为 Playwright Chromium 准备运行时系统库：
# 通过 apt-get download 拉取 deb 并解压到 ~/.local/chrome-libs，运行时由 verify/lib/env.mjs
# 自动加入 LD_LIBRARY_PATH。已存在则跳过。
set -euo pipefail

LIBS_ROOT="${HOME}/.local/chrome-libs"
if [ -d "${LIBS_ROOT}/root/usr/lib" ] || [ -d "${LIBS_ROOT}/root/lib" ]; then
  echo "chrome-libs 已存在: ${LIBS_ROOT}"
  exit 0
fi

mkdir -p /tmp/apt/lists/partial /tmp/apt/archives/partial /tmp/apt/cache "${LIBS_ROOT}/debs" "${LIBS_ROOT}/root"
apt-get -o Dir::State::Lists=/tmp/apt/lists -o Dir::Cache=/tmp/apt/cache \
        -o Dir::Cache::archives=/tmp/apt/archives update -qq

PKGS="libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libasound2 libatk1.0-0 \
libatk-bridge2.0-0 libatspi2.0-0 libcups2 libdbus-1-3 libgbm1 libnspr4 libnss3 \
libxkbcommon0 libdrm2 libwayland-client0 libwayland-server0 libxrender1 libxtst6 \
libxext6 libxi6 libxcb1 libxcb-dri3-0 libxcb-present0 libxcb-sync1 libxcb-shm0 \
libxcb-xfixes0 libxshmfence1 libglib2.0-0 libfontconfig1 libfreetype6 libharfbuzz0b \
libpixman-1-0 libpng16-16 libexpat1 libffi8 libpcre2-8-0 libuuid1 libsqlite3-0 \
libxcb-render0 libxcb-randr0 libxcb-shape0 libxcb-xkb1 libxkbcommon-x11-0"

cd "${LIBS_ROOT}/debs"
for p in ${PKGS}; do
  apt-get -o Dir::State::Lists=/tmp/apt/lists download "$p" >/dev/null 2>&1 || echo "WARN 下载失败(可能已存在): $p"
done
for d in *.deb; do dpkg-deb -x "$d" "${LIBS_ROOT}/root/"; done
echo "chrome-libs 准备完成: ${LIBS_ROOT}/root"
