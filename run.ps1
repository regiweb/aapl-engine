# Прокси HAPP 10809 (CI-007) + один проход автопилота.
$env:HTTPS_PROXY="http://127.0.0.1:10809"
$env:HTTP_PROXY="http://127.0.0.1:10809"
$env:NODE_TLS_REJECT_UNAUTHORIZED="0"
# $env:AUTO_APPROVE="1"   # раскомментируй, чтобы доводить не-gate задачи до Done
node autopilot.mjs
