<img width="333" height="507" alt="image" src="https://github.com/user-attachments/assets/900b0480-b601-4abc-b17b-bd73951f8509" />

# Suno Link Grabber 3.4

Ekstensi Chrome untuk menerbitkan lagu dalam daftar My Songs dan mengumpulkan tautan yang diberikan Suno melalui Copy link. Hasil bisa disalin atau diunduh sebagai TXT.

## Pasang

Ekstrak suno-link-grabber.zip. Di chrome://extensions aktifkan Developer mode, klik Load unpacked, lalu pilih folder suno-scraper yang berisi manifest.json. Jika memasang di folder baru, nonaktifkan versi lama agar hanya satu panel berjalan. Muat ulang tab Suno.

Lagu dengan tombol **Upgrade for full song** dilewati otomatis. Tes 1 lagu memilih lagu pertama yang bisa diproses. Jumlah lagu premium yang dilewati muncul di ringkasan.

## Gunakan

1. Buka My Songs dalam tampilan List. Pilih folder yang ingin diproses dan gulir ke awal daftar.
2. Klik Tes 1 lagu. Setelah Anda menyetujui konfirmasi, ekstensi menerbitkan lagu pertama jika masih privat. Pengaturan komentar, remix, dan profil mengikuti pilihan Suno di dialog itu.
3. Klik Mulai untuk memproses daftar secara berurutan. Untuk lagu baru, ekstensi membuka menu titik tiga, memilih Publish, menekan Publish pada dialog, lalu memilih Share dan Copy link. Untuk lagu berlabel Published, ekstensi langsung memakai Share.
4. Biarkan tab aktif. Klik Stop untuk menghentikan langkah selanjutnya. Lagu yang sudah diterbitkan tetap publik.
5. Klik Download TXT untuk menyimpan satu URL per baris. Hapus mengosongkan hasil lokal.

Buka **Pengaturan jeda** di panel untuk mengatur klik menu/Share/Copy link, konfirmasi Publish, serta waktu antarlagu. Masing-masing dapat diatur dari 0,5 sampai 30 detik dengan kenaikan 0,5 detik. Perubahan tersimpan otomatis dan berlaku saat Anda berikutnya menekan Mulai atau Tes 1 lagu.

Panel menunjukkan langkah aktif dan judul lagu. Dengan pengaturan awal, tombol menu, Share, dan Copy link harus siap selama 1,5 detik sebelum diklik. Tombol konfirmasi Publish harus siap selama 3 detik. Ekstensi menekan konfirmasi satu kali, lalu menunggu hingga 45 detik sampai ada label Published pada kartu berbagi atau baris lagu tersebut beserta tombol Share. Jika waktu habis, panel menampilkan judul lagu untuk diperiksa. Secara bawaan ada jeda minimal 2 detik sebelum memproses lagu berikutnya. Stop selama jeda konfirmasi membatalkan klik yang masih menunggu.

Setelah Copy link berhasil, ekstensi menutup dialog lagu tersebut. Jika panel meminta Anda menutup dialog, klik × di Suno. Proses berlanjut otomatis dan tautan yang sudah tersimpan tetap dihitung berhasil.

Panel menampilkan langkah yang gagal bila tombol atau tautan tidak terdeteksi. Tutup dialog yang masih terbuka, periksa status Published di Suno, lalu coba lagi. Hasil yang sudah tersimpan tetap tersedia. Versi ini mengenali label antarmuka Suno dalam bahasa Inggris. Proses menggunakan tombol di halaman dan menyimpan tautan secara lokal.
