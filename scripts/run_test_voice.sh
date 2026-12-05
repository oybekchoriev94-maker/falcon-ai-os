#!/usr/bin/env bash
set -e
edge-tts --voice uz-UZ-MadinaNeural --text "Bemor Alisher Berdiyev telefon toqson uch besh yuz ellik besh yigirma bir nol toqqiz Barno Musayeva qabuliga yozmoqchiman" --write-media /tmp/test_reception.mp3
curl -s -X POST https://falconmedai.uz/api/reception/voice-register -F 'audio=@/tmp/test_reception.mp3'
