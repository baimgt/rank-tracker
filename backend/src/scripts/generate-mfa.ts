import { generateTotpSecret, totpUri } from '../middleware/totp'

const email = process.argv[2] || process.env.ADMIN_EMAIL || 'admin@domain.com'
const secret = generateTotpSecret()
const uri = totpUri(secret, email)

console.log('\n=== RankCast Admin MFA (TOTP) ===\n')
console.log('1. Tambahkan baris berikut ke file .env server Anda:\n')
console.log('ADMIN_EMAIL=' + email)
console.log('ADMIN_PASSWORD=<isi-password-admin-kuat>')
console.log('ADMIN_MFA_SECRET=' + secret)
console.log('\n2. Di aplikasi Authenticator (Google Authenticator / Authy / Microsoft Authenticator):')
console.log('   Pilih "Tambah akun" -> "Masukkan kunci penyiapan (Setup key)"')
console.log('   Nama akun : RankCast Admin (' + email + ')')
console.log('   Kunci     : ' + secret)
console.log('   Jenis     : Berbasis waktu (Time-based / TOTP, 6 digit, 30 dtk)')
console.log('\n3. Atau impor langsung URI otpauth:// berikut:')
console.log(uri + '\n')
