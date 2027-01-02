# Aziza telefonda. Ovoz: Gapiring (gapi.uz, CC BY 4.0), nutqni aniqlash: Silero VAD (MIT).
# Modellar image ichida: internet o'chsa ham ishlaydi.
FROM python:3.12-slim
RUN pip install --no-cache-dir gapiring==0.2.1 "tokenizers<0.23" "onnxruntime==1.32.0"
ENV HF_HOME=/models/hf HF_HUB_DISABLE_TELEMETRY=1 ORT_DISABLE_TELEMETRY=1 GAPIRING_REV=6d66dbee4024c3a04b0ef7c74f035ff06251d758
RUN python -c "import os,gapiring as g; g.fetch('large', revision=os.environ['GAPIRING_REV'])" \
 && mkdir -p /models/hf/hub/models--islomov--gapi-uz-gapiring-v2/refs && printf %s "$GAPIRING_REV" > /models/hf/hub/models--islomov--gapi-uz-gapiring-v2/refs/main \
 && python -c "import gzip,urllib.request as u; open('/models/silero_vad.onnx','wb').write(gzip.decompress(u.urlopen('https://raw.githubusercontent.com/dkaraush/tinyasr/fcb04d3b46fde69a6f73461a75567f94d613f0f9/models/silero_vad.onnx.gz').read()))" \
 && chmod -R a+rX /models
ENV HF_HUB_OFFLINE=1 PYTHONUNBUFFERED=1
COPY server.py /app/server.py
USER nobody
EXPOSE 9092
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s CMD python -c "import socket;socket.create_connection(('127.0.0.1',9092),3).close()"
CMD ["python", "/app/server.py"]
