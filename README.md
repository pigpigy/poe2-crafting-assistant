# PoE2DB 中文站本地镜像（PoE2 only）

把 `https://poe2db.tw/cn/` 的 PoE2 页面与依赖资源抓取为纯静态站点，去掉 NitroPay 广告、Google Analytics、Cloudflare beacon、反广告检测脚本和站点域名跳转脚本；同时缓存悬浮提示（`/hover/`）并提供本地搜索页。

## 目录

- `scripts/mirror.py`：抓取 + 改写 + 构建（仅依赖 Python 3 标准库，可断点续抓）
- `nginx/default.conf`：本地静态站 Nginx 配置
- `docker-compose.yml`：Nginx 容器（映射宿主 `32755 -> 80`）
- `site/`：生成后的静态站点（运行抓取器后出现）
- `cache/`：下载缓存与 SQLite 断点索引（可保留用于增量重跑）

## 本地试跑 / 重建

```bash
# 从零抓取（示例：先只发现页面，不抓悬浮与资源）
python3 scripts/mirror.py --no-hovers --no-assets --no-build --concurrency 24 --delay 0.02

# 完整抓取并构建 site/（已缓存的页面会直接复用）
python3 scripts/mirror.py --concurrency 24 --delay 0.02

# 只用已有缓存重建 site/（不访问网络，适合改完改写规则后重跑）
python3 scripts/mirror.py --build-only

# 只校验已有 site/（广告残留、缺失资源/页面、外链加载）
python3 scripts/mirror.py --verify-only

# 只根据缓存页面重建本地搜索索引
python3 scripts/mirror.py --search-only
```

## 部署（NAS）

```bash
# 在项目目录（含 docker-compose.yml、nginx/、site/）
docker compose up -d
# 浏览：http://<NAS 局域网 IP>:32755/
```

## 说明

- 仅镜像 PoE2 的简体中文站内容（`poe2db.tw/cn/`），不包含一代 `poedb.tw` 与其他语言页面。
- 原站内容署名与许可链接保留在页面底部；原始内容按 CC BY-NC-SA 3.0 等许可发布，本镜像仅建议用于个人局域网离线浏览，不要公开再分发。
- 本地搜索索引来自镜像页面与站点自带自动补全词表，只返回已镜像的页面。
- 静态镜像是抓取时的快照；站点更新后重新执行完整抓取即可。
