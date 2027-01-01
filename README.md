<div align="center">

<img src="https://files.catbox.moe/1n320t.png" alt="Survival Helper Banner" width="100%">

# SURVIVAL HELPER
### by zepardon decode

**One addon. Banyak fitur. Survival jadi lebih praktis.**

</div>

---

## 📖 Tentang Survival Helper

**Survival Helper** adalah sebuah add-on Minecraft Bedrock yang menggabungkan beberapa fitur praktis ke dalam satu add-on. Add-on ini dirancang untuk membantu aktivitas survival sehari-hari—mulai dari eksplorasi, mining, farming, pengelolaan inventory, hingga combat.

Alih-alih memasang banyak add-on terpisah, kamu bisa menggunakan berbagai fitur pendukung dalam satu paket. Beberapa fitur berjalan otomatis, sementara fitur lainnya dapat diaktifkan atau digunakan melalui command yang tersedia.

## ✨ Fitur-Fitur

### 🧭 Eksplorasi dan navigasi

- **Minimap:** Menampilkan peta area di sekitar pemain, termasuk kontur/jenis permukaan dengan warna berbeda. Minimap juga dapat menandai pemain lain, mob, waypoint, dan lokasi kematian.
- **Pilihan zoom minimap:** Tersedia jarak dekat (33 blok), sedang (66 blok), jauh (132 blok), dan opsi untuk mematikan minimap.
- **Informasi HUD:** Menampilkan waktu dalam game, status siang/malam, jumlah hari, koordinat, arah hadap, serta jarak menuju world spawn.
- **Konversi koordinat dimensi:** HUD membantu menghitung perkiraan koordinat pasangan Overworld-Nether menggunakan rasio 8:1.
- **Waypoint:** Simpan hingga 10 lokasi dengan nama, lihat daftar, hapus waypoint, dan dapatkan penunjuk arah serta jarak ke waypoint terdekat pada minimap/HUD.
- **Penanda kematian:** Lokasi kematian terakhir disimpan dan dapat dilihat kembali. Penanda lokasi tersebut juga muncul di minimap.

### ⛏️ Mining dan pengumpulan resource

- **Vein Miner:** Hancurkan satu ore untuk menambang ore sejenis yang saling terhubung di sekitarnya. Jenis alat dan tier pickaxe tetap diperhitungkan.
- **Tree Capitator:** Tebang bagian log yang terhubung dengan menghancurkan satu log menggunakan axe.
- **Replant pohon:** Saat Tree Capitator bekerja, add-on dapat menanam kembali sapling/fungus jika tersedia di inventory dan kondisi tanah memungkinkan.
- **ShapeMiner:** Saat jongkok dan menggunakan pickaxe atau shovel, kamu bisa menambang area dengan bentuk tertentu. Tersedia bentuk terowongan 1×2, ruangan 3×3, tangga turun, garis 8 blok, tangga naik, sumur 3×3, terowongan 3×3, dinding 5×3, dan mode mati.
- **Preview ShapeMiner:** Area blok yang akan ditambang ditandai partikel saat pemain jongkok dan membidik blok yang sesuai.
- **Perlindungan area dekat lava:** ShapeMiner melewati blok yang menempel langsung pada lava.
- **Biaya hunger dan durability:** Mining tambahan menggunakan durability alat dan memiliki biaya hunger. Fitur mining tidak berjalan dalam Creative Mode.

### 🌾 Farming dan inventory

- **Panen area sekaligus:** Gunakan hoe untuk memanen tanaman sejenis yang saling terhubung. Fitur ini mendukung wheat, carrot, potato, beetroot, dan nether wart.
- **Tanam ulang otomatis:** Tanaman yang dipanen akan ditanam kembali jika bibit/hasil panen yang diperlukan tersedia.
- **Auto Refill:** Ketika item pada slot aktif habis setelah digunakan, add-on mencoba mengisi slot tersebut dengan item sejenis dari inventory.
- **Sort Inventory:** Rapikan inventory pemain tanpa mengubah hotbar.
- **Sort Chest:** Bidik chest, barrel, atau shulker box lalu gunakan command sort untuk menggabungkan stack sejenis dan mengurutkan item.
- **Magnet Item:** Menarik item drop di sekitar pemain ke arah pemain. Item yang baru saja dijatuhkan tidak langsung ditarik, dan pemain dapat jongkok untuk menghentikan tarikan sementara.

### ⚔️ Combat dan survival

- **Health Bar Mob:** Setelah mob terkena serangan pemain, nama dan health bar mob akan muncul sementara di atasnya.
- **Combat ala Java:** Menambahkan jeda serangan dan mekanisme serangan area untuk senjata yang didukung. Serangan saat sprint dan critical hit saat jatuh memiliki perilaku khusus.
- **Axe ala Java:** Menyesuaikan bonus damage serangan axe.
- **Totem dari inventory:** Jika pemain akan menerima damage fatal dan tidak sedang memegang totem di tangan, satu totem dari inventory dapat digunakan otomatis untuk menyelamatkan pemain.
- **Saturation ala Java:** Menambahkan perilaku pemulihan yang terinspirasi dari sistem saturation Java Edition.
- **Glow Ore:** Memberi partikel penanda pada ore yang terekspos di sekitar pemain, sehingga lebih mudah terlihat saat mining. Fitur ini menggunakan partikel dan tidak memerlukan Vibrant Visuals.
- **Dynamic Light:** Sumber cahaya tertentu yang dipegang di main-hand atau off-hand akan menerangi area sekitar pemain saat bergerak.
- **Off-hand swap:** Tukar item main-hand dan off-hand dengan jongkok dua kali secara cepat. Bisa juga menggunakan command khusus.

### 🧰 Utility dan quality of life

- **Perbaiki anvil:** Jongkok sambil memegang iron ingot, lalu tap anvil yang rusak untuk memperbaikinya satu tingkat.
- **Double Door:** Pintu ganda yang bersebelahan akan ikut membuka atau menutup bersama.
- **Auto merge chest:** Saat chest, barrel, atau shulker box dibuka/diinteraksikan, stack item sejenis di dalamnya akan digabung jika memungkinkan.

## 🎮 Daftar Command

Ketik command berikut melalui chat Minecraft. Command menggunakan namespace `srv:`.

| Command | Fungsi |
|---|---|
| `/srv:map` | Mengganti zoom minimap: dekat → sedang → jauh → mati. |
| `/srv:wpadd <nama>` | Menyimpan waypoint di posisi pemain saat ini. |
| `/srv:wpdel <nama>` | Menghapus waypoint berdasarkan nama. |
| `/srv:wplist` | Menampilkan daftar waypoint yang tersimpan. |
| `/srv:death` | Menampilkan koordinat kematian terakhir. |
| `/srv:glow` | Mengaktifkan atau mematikan Glow Ore. |
| `/srv:magnet` | Mengaktifkan atau mematikan Magnet Item. |
| `/srv:sort` | Merapikan chest yang sedang dibidik; jika tidak membidik wadah yang didukung, merapikan inventory pemain. |
| `/srv:offhand` | Menukar item main-hand dengan off-hand. |

**Kontrol tambahan:**

- Jongkok + gunakan pickaxe/shovel pada blok yang sesuai untuk mengganti mode ShapeMiner.
- Jongkok + hancurkan blok untuk menjalankan ShapeMiner dengan mode yang sedang dipilih.
- Jongkok dua kali dengan cepat untuk menukar main-hand dan off-hand.
- Jongkok + pegang iron ingot + tap anvil rusak untuk memperbaikinya.
- Gunakan hoe pada tanaman yang sudah matang untuk panen area dan tanam ulang.

## 📥 Cara Download dan Install

### Download

Klik link berikut untuk mengunduh add-on secara langsung dari GitHub Releases:

**[⬇️ Download Survival Helper v1.0.0 (.mcaddon)](https://github.com/zcorporationagency/survival_helper/releases/download/v1.0.0/Survival_Helper_v1.0.0.mcaddon)**

Atau, jika ingin memilih versi tertentu:

1. Buka halaman [**Releases Survival Helper**](https://github.com/zcorporationagency/survival_helper/releases).
2. Pilih versi yang ingin digunakan.
3. Buka bagian **Assets**, lalu klik file **`Survival_Helper_v1.0.0.mcaddon`**.

> **Penting:** Jangan pilih `Source code (zip)` atau `Source code (tar.gz)`. Itu adalah arsip source repository, bukan file add-on yang siap diimpor ke Minecraft. File yang harus diunduh adalah **`Survival_Helper_v1.0.0.mcaddon`** pada bagian **Assets**.

### Install

1. Setelah file `.mcaddon` selesai diunduh, buka file tersebut. Minecraft akan terbuka dan mulai mengimpor add-on.
2. Setelah proses import selesai, buka pengaturan world yang ingin digunakan.
3. Aktifkan kedua pack berikut:
   - **Behavior Pack:** Survival Helper
   - **Resource Pack:** Survival Helper
4. Masuk ke world dan nikmati fitur Survival Helper.

> **Catatan untuk maintainer:** Link di atas mengarah ke asset bernama `Survival_Helper_v1.0.0.mcaddon` pada Release dengan tag `v1.0.0`. Saat membuat release berikutnya, unggah file `.mcaddon` asli sebagai **Release asset**. Jika nama file atau tag berubah, perbarui link download di README sesuai nama asset dan tag release yang baru.
## ⚙️ Catatan Penggunaan

- Add-on ini dibuat untuk **Minecraft Bedrock Edition**.
- Aktifkan Behavior Pack dan Resource Pack pada world yang sama agar fitur dan tampilan berjalan sebagaimana mestinya.
- Beberapa fitur menggunakan sistem script dan custom command. Pastikan versi Minecraft yang digunakan mendukung API yang diperlukan oleh add-on.
- Fitur tertentu memiliki batas kerja untuk menjaga performa, misalnya jumlah ore yang diproses Glow Ore dan jumlah blok/tanaman yang diproses fitur mining atau farming.
- Hasil fitur dapat dipengaruhi kondisi world, ketersediaan item, jenis alat, durability, hunger, dan batasan game.

## 👤 Credits

**Survival Helper**  
Created by **zepardon decode**

---

<div align="center">

**Terima kasih sudah menggunakan Survival Helper!**

Jika menemukan bug atau punya saran, silakan buat issue di repository GitHub.

</div>
