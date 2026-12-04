# 🧱 BrickLab — 3D LEGO Stüdyosu

Tarayıcıda çalışan, iki modlu LEGO yapım stüdyosu.

- **Serbest Mod** — parça seç, renk ver, kendi modelini kur
- **Kitapçık Modu** (`booklet.html`) — gerçek LDraw/OMR seti (6650-1, CCAL 2.0, yazar: Victor Di Rienzo): kutu → poşet → kase → sayfa çevirerek yapım

## Kullanım

Sahne: sürükle → döndür · tıkla → yerleştir · `R` → çevir · `Shift`+tık → sil

## Yeni parça eklemek

`data/parts.json` dosyasına bir satır ekle:

```json
{ "id": "3039", "label": "Eğimli 2×4", "w": 2, "d": 4, "type": "brick" }
