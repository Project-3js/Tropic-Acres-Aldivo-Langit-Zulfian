# Override Model 3D (.glb)

Tropic Acres memakai mesh prosedural sebagai default. Untuk mengganti aset tertentu dengan model buatan sendiri:

1. Taruh file `.glb` di folder ini, misalnya `public/models/house.glb`.
2. Daftarkan di `manifest.json`:

```json
{
  "overrides": {
    "house": "house.glb",
    "kiosk": "kiosk.glb"
  }
}
```

Kunci yang didukung: `house`, `well`, `kiosk`, `sprinkler`, `lantern`, `bench`, `mini_pond`, `fruit_rack`, `coconut_cart`.
Model diletakkan di titik asal aset (pusat tapak di permukaan tanah), skala 1 unit = 1 petak.
Jika file gagal dimuat, game otomatis kembali ke mesh prosedural.
