#!/bin/bash
cd "$(dirname "$0")"
echo "正在启动 青岛地铁贴附式标识智能审核与协同平台 (本机后端+自动备份服务)..."
if [ ! -d "node_modules" ]; then
  npm install
fi
(sleep 1 && open "http://localhost:8080" 2>/dev/null || xdg-open "http://localhost:8080" 2>/dev/null) &
node server.js
