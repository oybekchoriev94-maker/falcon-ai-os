# Call-markaz telefon stansiyasi (Asterisk 20). Sozlama: docs/call-markaz.md
FROM alpine:3.22
RUN apk add --no-cache asterisk asterisk-curl
COPY conf/ /etc/asterisk/
COPY sounds/ /var/lib/asterisk/sounds/falcon/
COPY entrypoint.sh /entrypoint.sh
RUN sed -i 's/\r$//' /entrypoint.sh /etc/asterisk/*.conf && chmod +x /entrypoint.sh \
 && touch /etc/asterisk/stasis.conf /etc/asterisk/acl.conf /etc/asterisk/queuerules.conf && for f in cel features udptl ccss manager http pjproject; do printf '[general]\n' > /etc/asterisk/$f.conf; done \
 && mkdir -p /var/lib/asterisk/keys /var/run/asterisk /var/spool/asterisk /var/log/asterisk \
 && chown -R asterisk:asterisk /etc/asterisk /var/lib/asterisk /var/run/asterisk /var/spool/asterisk /var/log/asterisk
USER asterisk
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD asterisk -rx "core show uptime" | grep -q "System uptime"
ENTRYPOINT ["/entrypoint.sh"]
