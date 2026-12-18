# tinyasr (Telegram, GPL-3.0) — o'zbekcha STT, CPU'da. Alohida konteyner: bizning ilova
# unga faqat HTTP orqali murojaat qiladi (litsenziya sababli bu ataylab alohida).
#
# DIQQAT: tinyasr va uning modellari GPL-3.0-or-later. Bu konteynerni boshqalarga tarqatsangiz
# (masalan, klinikaga topshirsangiz) — manba kodi (shu papka + tinyasr) ham berilishi kerak.
ARG TINYASR_REF=fcb04d3b46fde69a6f73461a75567f94d613f0f9

# Rust'ni rustup bilan o'rnatamiz (katta `rust` image'ini Docker Hub'dan tortish ba'zi tarmoqlarda to'xtab qoladi).
# tinyasr "edition 2024" talab qiladi -> Rust >= 1.85.
FROM python:3.12-slim AS build
ARG TINYASR_REF
RUN apt-get update && apt-get install -y --no-install-recommends curl git gcc libc6-dev ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV RUSTUP_HOME=/opt/rustup CARGO_HOME=/opt/cargo PATH=/opt/cargo/bin:$PATH
RUN curl -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable
WORKDIR /src
# Faqat kerakli fayllar (butun repo ~1.3 GB model); kerak: kod + 3 ta model fayl.
RUN git init . \
 && git remote add origin https://github.com/dkaraush/tinyasr.git \
 && git config extensions.partialClone origin \
 && git sparse-checkout set --no-cone /src /include /Cargo.toml /README.md /LICENSE \
      /models/uz.tzf.gz /models/en-ru-uk.tzf.gz /models/silero_vad.onnx.gz \
 && git fetch --depth 1 --filter=blob:none origin "$TINYASR_REF" \
 && git checkout FETCH_HEAD
RUN cargo build --release --features c-api
# Kutubxona faqat staticlib beradi — Python ctypes uchun umumiy (.so) qilib o'raymiz.
RUN gcc -shared -o /libtinyasr.so -Wl,--whole-archive target/release/libtinyasr.a -Wl,--no-whole-archive -lpthread -ldl -lm
RUN mkdir /models \
 && gunzip -c models/uz.tzf.gz        > /models/uz.tzf \
 && gunzip -c models/en-ru-uk.tzf.gz  > /models/en-ru-uk.tzf \
 && gunzip -c models/silero_vad.onnx.gz > /models/silero_vad.onnx \
 && git log -1 --format=%H > /models/COMMIT

FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/* \
 && pip install --no-cache-dir fastapi "uvicorn[standard]" python-multipart
COPY --from=build /libtinyasr.so /app/libtinyasr.so
COPY --from=build /models /models
COPY server.py orthography.py /app/
WORKDIR /app
ENV TINYASR_LIB=/app/libtinyasr.so MODELS_DIR=/models PORT=8082
EXPOSE 8082
CMD ["python", "server.py"]
