# Orkinos Yüzme Spor Kulübü — Yoklama ve Kayıt Sistemi

Statik web sistemi. GitHub Pages'te çalışır, veriler Firebase Firestore'da tutulur
(bu yüzden kulüp sahibi ve tüm hocalar aynı verileri görür).

## 1. GitHub'a yükleme
1. Zip'i bilgisayarda açın (Çıkar / Extract).
2. GitHub'da yeni repository açın.
3. **Add file → Upload files** ile açılan klasörün **içindeki dosyaları** yükleyin
   (klasörün kendisini değil): `index.html`, `app.js`, `style.css`, `firebase-config.js`, `firestore.rules`, `README.md`.
4. Logo (`logo.jpg`) zip içinde hazır geliyor, ayrıca yüklemenize gerek yok.
5. **Settings → Pages → Branch: main / (root) → Save**.
6. Birkaç dakika sonra çıkan adresi açın.

## 2. ÖNEMLİ: Firestore kuralları (test modu süresi dolar!)
Firebase "test modu" yaklaşık 30 gün sonra kapanır ve sistem çalışmayı bırakır.
Şimdi kalıcı kuralları yükleyin:
1. Firebase konsolu → **Firestore Database → Rules** sekmesi.
2. İçindekileri silip `firestore.rules` dosyasının içeriğini yapıştırın.
3. **Publish** düğmesine basın.

## 3. İlk giriş
Siteyi açar açmaz **Yönetici** sekmesinde şifre belirleme ekranı çıkar.
Şifreyi **siz** belirleyin. Başkası önce açıp şifre belirlemesin diye bunu yayınladıktan hemen sonra yapın.

## 4. Kullanım
- **Yönetim:** yeni/eski öğrenci, öğrenci düzenleme, gruplar, hocalar, şifre.
- **İzleme:** bildirimler, öğrenci tablosu (satıra dokununca yoklama geçmişi), hocalar ve günleri, istatistik.
- **Hoca girişi:** her hocanın kendi giriş numarası ve şifresi vardır (Yönetim → Hocalar'dan oluşturulur).
  Hoca yalnızca kendi gruplarını, öğrencilerini ve yoklamasını görür.
- Yoklamada "Yoklamayı tamamla" denince **gelenlerin** seansı 1 düşer, gelmeyenlerin düşmez.
  Tamamlanmış yoklama düzenlenirse seanslar otomatik düzelir.
- Kalan seansı 1'e düşenler İzleme → Bildirimler'de listelenir (SMS sonradan eklenecek;
  her öğrencide `smsSent` işareti şimdiden tutuluyor).

## Güvenlik notu
Sistem Firebase Authentication kullanmaz; şifreler tarayıcıda özetlenip (SHA-256 + tuz) Firestore'da saklanır.
Küçük bir kulüp için pratiktir ama veritabanı adresini bilen biri teknik olarak verilere ulaşabilir.
Kişisel veri (telefon, yaş) tuttuğunuz için ileride Firebase Authentication'a geçmek iyi olur.
