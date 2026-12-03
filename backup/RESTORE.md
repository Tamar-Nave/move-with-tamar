# גיבוי ושחזור

## איך מגבים (פעם בשבוע)

לחיצה כפולה על **Studio Backup** בשולחן העבודה, הקלדת סיסמת מסד הנתונים, **התחלת גיבוי**, והמתנה להודעה "הגיבוי הסתיים".

- הגיבויים נשמרים ב-`C:\Users\<user>\StudioBackups\<תאריך_שעה>`.
- תיקייה שהשם שלה נגמר ב-`_INCOMPLETE`: חלק מהתמונות לא ירדו. להריץ שוב.
- **יש בגיבוי פרטים אישיים.** לא להעלות לענן, לא לשלוח ולא להכניס לפרויקט.
- גיבויים ישנים לא נמחקים לבד.

## מה יש בתיקייה

| קובץ | תוכן |
|---|---|
| `database/data.sql` | כל השורות בטבלאות `public`, וגם `auth.users` ו-`auth.identities` |
| `database/schema.sql` | מבנה `public`, לעיון (השחזור משתמש במיגרציות) |
| `images/<bucket>/...` | תמונות המתכונים ותמונות הפרופיל |
| `summary.txt` | כמה שורות בכל טבלה וכמה תמונות |

**לא בגיבוי:** הסודות של ה-Worker ב-Cloudflare (מפתחות ההתראות), הגדרות Supabase (אימות, תבניות מייל, SMTP), ואימות דו-שלבי (אחרי שחזור מגדירים אותו מחדש). הקוד עצמו נמצא ב-git במחשב.

## שחזור לפרויקט Supabase חדש

לא לשחזר על הפרויקט החי. אם נמחקו רק כמה שורות, להעתיק מ-`data.sql` את שורות ה-`INSERT` הרלוונטיות בלבד ולבדוק לפני הרצה.

1. ליצור פרויקט חדש ב-Supabase.
2. להריץ ב-SQL Editor את כל הקבצים ב-`supabase/migrations`, לפי הסדר.
3. ב-PowerShell, עם שורת ה-Session pooler של הפרויקט **החדש** (בלי הסיסמה; היא תתבקש):

```powershell
$psql = "$env:LOCALAPPDATA\StudioBackup\pgsql\bin\psql.exe"
$new = "postgresql://postgres.<ref>@<host>.pooler.supabase.com:5432/postgres"
& $psql $new -X -v ON_ERROR_STOP=1 -f C:\dev\move-with-tamar\backup\restore-empty.sql
& $psql $new -X -v ON_ERROR_STOP=1 --single-transaction -c "set session_replication_role = replica" -f "<תיקיית הגיבוי>\database\data.sql"
```

4. להעלות את התמונות ל-Storage, לאותם buckets ובאותם שמות.
5. כתובות התמונות בנתונים מצביעות על הפרויקט הישן: להחליף את מזהה הפרויקט ב-`profiles.avatar_url` וב-`recipes.image_url`.
6. להגדיר Auth ו-SMTP, לעדכן את `.env.local` ואת סודות ה-Worker, לפרוס, ולהריץ את `supabase/checks/schema_check.sql`.

נבדק מקומית ב-29.11.2026 (`.local-tests/backup-test.mjs`: גיבוי ושחזור, כל הטבלאות זהות). **על Supabase אמיתי השחזור עוד לא נוסה.**
