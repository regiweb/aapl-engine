# Прокси HAPP 10809 (CI-007) + прогон PULSE-агрегатора.
# Запуск из этой папки:  .\pulse.ps1        (.md + .html)
#                        .\pulse.ps1 --md   (только .md)
$env:HTTPS_PROXY="http://127.0.0.1:10809"
$env:HTTP_PROXY="http://127.0.0.1:10809"
$env:NODE_TLS_REJECT_UNAUTHORIZED="0"
node pulse.mjs $args
