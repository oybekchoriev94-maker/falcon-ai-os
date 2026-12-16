#!/bin/sh
# Lokal rejim uchun avtomatik zaxira (docker-compose.local.yml → `backup` xizmati).
#
# Har BACKUP_INTERVAL_HOURS soatda:
#   1. pg_dump (custom format) -> /backups
#   2. pg_restore --list bilan YAROQLILIGINI tekshiradi
#   3. nusxani /copy ga ko'chiradi (BACKUP_COPY_DIR — tashqi disk / boshqa kompyuter papkasi)
#   4. BACKUP_RETENTION_DAYS kundan eskilarini o'chiradi
#   5. last-backup.json yozadi — Admin → "Tizim holati" shuni ko'rsatadi
#
# Eslatma: scripts/backup-pg.sh production VPS uchun (host'dan docker exec qiladi);
# bu skript esa konteyner ichida ishlaydi va Windows'da ham ishlaydi.
set -u

DIR=/backups
COPY=/copy
RET="${BACKUP_RETENTION_DAYS:-14}"
HOURS="${BACKUP_INTERVAL_HOURS:-24}"

echo "[backup] ishga tushdi: har ${HOURS} soatda, ${RET} kun saqlanadi"

while true; do
  ts="$(date +%Y%m%d_%H%M%S)"
  now="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  f="$DIR/falcon_${ts}.dump"

  if pg_dump -h db -U falcon -d falcon_ai_os -Fc -f "$f" && pg_restore --list "$f" > /dev/null 2>&1; then
    size="$(stat -c%s "$f")"
    printf '{"ok":true,"timestamp":"%s","file":"%s","size_bytes":%s,"duration_ms":0,"retention_days":%s}\n' \
      "$now" "$f" "$size" "$RET" > "$DIR/last-backup.json"
    echo "[backup] OK: $(basename "$f") ($((size / 1024)) KB)"
    if cp "$f" "$COPY/"; then
      echo "[backup] nusxa olindi: $COPY"
    else
      echo "[backup] XATO: nusxani $COPY ga ko'chirib bo'lmadi (tashqi disk ulanganmi?)"
    fi
    find "$DIR" "$COPY" -maxdepth 1 -name 'falcon_*.dump' -mtime "+$RET" -delete
  else
    rm -f "$f"
    printf '{"ok":false,"timestamp":"%s","error":"backup failed"}\n' "$now" > "$DIR/last-backup.json"
    echo "[backup] XATO: zaxira olinmadi"
  fi

  sleep "$((HOURS * 3600))"
done
