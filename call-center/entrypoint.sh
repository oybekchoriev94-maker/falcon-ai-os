#!/bin/sh
# .env qiymatlaridan SIP sozlamasini yasaydi. Parollar faqat konteyner ichida.
set -eu
D=/etc/asterisk
fail() { echo "[call-markaz] XATO: $1" >&2; exit 1; }
# Qiymat konfiguratsiya qatorini buzmasin
clean() { case "$2" in *[!A-Za-z0-9._+@:/-]*) fail "$1 da ruxsat etilmagan belgi bor";; esac; }

: "${CC_EVENTS_TOKEN:?CC_EVENTS_TOKEN kerak (Kiosk ekranlari → Telefon stansiyasi)}"
: "${CC_OPERATORS:?CC_OPERATORS kerak, masalan 101:parol 102:parol}"
CC_EVENTS_URL=${CC_EVENTS_URL:-https://localhost/api/calls/events}
# Platforma shu kompyuterning o'zida, sertifikati ichki (Caddy "tls internal") —
# imzosi tekshirilmaydi. Platforma boshqa serverda bo'lsa CC_EVENTS_TLS_CHECK=1 qiling.
case "${CC_EVENTS_TLS_CHECK:=0}" in 0|1) ;; *) fail "CC_EVENTS_TLS_CHECK 0 yoki 1 bo'lsin";; esac
clean CC_EVENTS_TOKEN "$CC_EVENTS_TOKEN"; clean CC_EVENTS_URL "$CC_EVENTS_URL"
# Aziza: bo'sh bo'lsa "1" tugmasi to'g'ridan-to'g'ri xodimga ulaydi
clean CC_AZIZA "${CC_AZIZA:-}"
umask 077

{
  echo "[global]"
  echo "type=global"
  echo "user_agent=Falcon"
  echo
  echo "[transport-udp]"
  echo "type=transport"
  echo "protocol=udp"
  echo "bind=0.0.0.0:${CC_SIP_PORT:-5060}"
  if [ -n "${CC_EXTERNAL_IP:-}" ]; then
    clean CC_EXTERNAL_IP "$CC_EXTERNAL_IP"
    echo "external_media_address=$CC_EXTERNAL_IP"
    echo "external_signaling_address=$CC_EXTERNAL_IP"
    for n in 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 127.0.0.0/8; do echo "local_net=$n"; done
  fi
} > $D/pjsip.conf

: > $D/queue_members.conf
for op in $CC_OPERATORS; do
  ext=${op%%:*}; pass=${op#*:}
  case "$ext" in 1[0-9][0-9]) ;; *) fail "xodim raqami 100-199 oralig'ida bo'lsin";; esac
  [ ${#pass} -ge 12 ] || fail "$ext paroli kamida 12 belgi bo'lsin"
  clean "$ext paroli" "$pass"
  cat >> $D/pjsip.conf <<X

[$ext]
type=endpoint
context=ichki
disallow=all
allow=alaw,ulaw
auth=$ext
aors=$ext
direct_media=no
rtp_symmetric=yes
force_rport=yes
rewrite_contact=yes
callerid=$ext <$ext>
; Faqat klinika ichki tarmog'i va Tailscale (100.64.0.0/10)
deny=0.0.0.0/0
permit=10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,127.0.0.0/8,100.64.0.0/10

[$ext]
type=auth
auth_type=userpass
username=$ext
password=$pass

[$ext]
type=aor
max_contacts=2
remove_existing=yes
qualify_frequency=30
X
  echo "member => PJSIP/$ext" >> $D/queue_members.conf
done

TRUNK=
if [ -n "${CC_SIP_HOST:-}" ]; then
  : "${CC_SIP_USER:?CC_SIP_USER kerak}" "${CC_SIP_PASSWORD:?CC_SIP_PASSWORD kerak}"
  clean CC_SIP_HOST "$CC_SIP_HOST"; clean CC_SIP_USER "$CC_SIP_USER"; clean CC_SIP_PASSWORD "$CC_SIP_PASSWORD"
  TRUNK=operator
  cat >> $D/pjsip.conf <<X

[operator]
type=registration
transport=transport-udp
outbound_auth=operator
server_uri=sip:$CC_SIP_HOST
client_uri=sip:$CC_SIP_USER@$CC_SIP_HOST
contact_user=$CC_SIP_USER
retry_interval=30
forbidden_retry_interval=120
max_retries=100000
expiration=300
line=yes
endpoint=operator

[operator]
type=auth
auth_type=userpass
username=$CC_SIP_USER
password=$CC_SIP_PASSWORD

[operator]
type=aor
contact=sip:$CC_SIP_HOST
; Router liniyani yopib qo'ymasin
qualify_frequency=25

[operator]
type=endpoint
transport=transport-udp
context=kiruvchi
disallow=all
allow=alaw,ulaw
outbound_auth=operator
aors=operator
from_user=$CC_SIP_USER
from_domain=${CC_SIP_HOST%%:*}
direct_media=no
rtp_symmetric=yes
force_rport=yes
rewrite_contact=yes

[operator]
type=identify
endpoint=operator
match=${CC_SIP_HOST%%:*}
X
fi

cat > $D/globals.conf <<X
EVENTS_URL=$CC_EVENTS_URL
EVENTS_TOKEN=$CC_EVENTS_TOKEN
AZIZA=${CC_AZIZA:-}
AZIZA_URL=${CC_EVENTS_URL%/events}/aziza
EVENTS_TLS_CHECK=$CC_EVENTS_TLS_CHECK
TRUNK=$TRUNK
TRUNK_HOST=${CC_SIP_HOST:-}
TRUNK_NUMBER=${CC_SIP_USER:-}
X
echo "[call-markaz] tayyor: tashqi liniya ${TRUNK:-ULANMAGAN}, Aziza ${CC_AZIZA:-O'CHIQ}"
exec asterisk -f -C $D/asterisk.conf
