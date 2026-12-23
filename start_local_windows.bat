@echo off
chcp 65001 >nul
echo 正在启动 青岛地铁贴附式标识智能审核与协同平台 (本机后端+自动备份服务)...
if not exist node_modules (
  echo 首次运行正在安装依赖...
  call npm install
)
start "" "http://localhost:8080"
node server.js
pause
