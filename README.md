# Krou.Smart — កម្មវិធីគ្រប់គ្រងបន្ទុកថ្នាក់វិទ្យាល័យ (PWA)

កម្មវិធីសម្រាប់ **គ្រូបន្ទុកថ្នាក់**, **គ្រូបង្រៀន** និង **ប្រធាន/អនុប្រធានថ្នាក់** (ថ្នាក់ទី ៧ ដល់ ១២) គាំទ្រទាំង Offline/Local និង **Supabase Cloud + Real-time Sync**។

## ១. ចាប់ផ្ដើមដំណើរការលើកុំព្យូទ័រផ្សេង (Clone ពី GitHub)

```bash
git clone <YOUR_GITHUB_REPO_URL>
cd krou-smart
npm install
```

បង្កើតឯកសារ `.env` ពី `.env.example` រួចបញ្ចូល Supabase URL & Publishable Key របស់អ្នក៖

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
```

Build និងដំណើរការកម្មវិធី៖

```bash
npm run build
npm start
```

បើកនៅលើ Browser៖ `http://localhost:5173`

## ២. បើកដំណើរការ Supabase Database, Storage & Real-time

1. ចូល **Supabase Dashboard → SQL Editor** ហើយរត់ឯកសារ `supabase/FULL_SETUP_ALL_IN_ONE.sql` តែម្ដង (ឬរត់ `001` ដល់ `007` តាមលំដាប់ក្នុង `supabase/migrations/`):
   - `001_init_homeroom_schema.sql`
   - `002_krou_smart_multi_role.sql`
   - `003_school_master_scores_config.sql`
   - `004_student_extended_fields.sql`
   - `005_teacher_multi_class.sql`
   - `006_enable_supabase_realtime.sql` *(បើក `supabase_realtime` publication និង RLS សម្រាប់ Real-time Sync)*
   - `007_storage_student_media.sql` *(បង្កើត Bucket `student-media` សម្រាប់រូបភាពសិស្ស និងឯកសារលំហាត់)*
2. ចូល **Authentication → URL Configuration** → កំណត់ Site URL = `http://localhost:5173` (ឬ Domain របស់អ្នក) និង Redirect URLs = `http://localhost:5173/**` ។
3. បើកកម្មវិធី → បង្កើតគណនី (Sign Up) ឬ ចូលគណនី (Sign In) → រាល់កុំព្យូទ័រ និងទូរស័ព្ទដែលចូលគណនី Supabase ដូចគ្នា នឹងធ្វើសមកាលកម្មទិន្នន័យ Real-time ដោយស្វ័យប្រវត្តិ។
