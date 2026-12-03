# Weekly backup of the studio: the database (members, classes, bookings, recipes...) and the Storage images.
# Started from the desktop shortcut. The database password is typed in the window, passed to pg_dump / psql through
# the environment of this process only, and never written anywhere. Restore: RESTORE.md next to this file.
# The output holds personal data: it stays in the user's own folder, outside the project and outside OneDrive.
param(
  [string]$ToolsDir = "$env:LOCALAPPDATA\StudioBackup\pgsql\bin",
  [string]$OutRoot = "$env:USERPROFILE\StudioBackups",
  [string]$ConfigFile = "$env:LOCALAPPDATA\StudioBackup\connection.txt",
  # the next four are for testing against a local database
  [switch]$NoUi,
  [string]$ConnectionString,
  [string]$ImagesBaseUrl,
  [string]$ScreenshotTo
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$utf8 = New-Object System.Text.UTF8Encoding($true)
$script:progress = $null

function Show-Text([string]$text, [string]$icon = 'Information') {
  if ($NoUi) { Write-Output $text; return }
  $options = [System.Windows.Forms.MessageBoxOptions]'RtlReading, RightAlign'
  # an invisible topmost owner keeps the message in front of other windows
  $owner = New-Object System.Windows.Forms.Form
  $owner.TopMost = $true
  [void][System.Windows.Forms.MessageBox]::Show($owner, $text, 'גיבוי הסטודיו', 'OK', $icon, 'Button1', $options)
  $owner.Dispose()
}

function New-Window([int]$width, [int]$height) {
  $form = New-Object System.Windows.Forms.Form
  $form.Text = 'גיבוי הסטודיו'
  $form.ClientSize = New-Object System.Drawing.Size($width, $height)
  $form.StartPosition = 'CenterScreen'
  $form.FormBorderStyle = 'FixedDialog'
  $form.MaximizeBox = $false
  $form.RightToLeft = 'Yes'
  $form.RightToLeftLayout = $true
  $form.Font = New-Object System.Drawing.Font('Segoe UI', 10)
  return $form
}

function Add-Control($form, [string]$type, [string]$text, [int]$x, [int]$y, [int]$w, [int]$h) {
  $c = New-Object "System.Windows.Forms.$type"
  $c.Text = $text
  $c.SetBounds($x, $y, $w, $h)
  $form.Controls.Add($c)
  return $c
}

# Asks for the connection line (remembered, it holds no password) and the password (never remembered).
function Read-Details([string]$saved) {
  $form = New-Window 520 230
  [void](Add-Control $form 'Label' 'שורת החיבור של Supabase, נשמרת לפעם הבאה:' 20 15 480 22)
  $line = Add-Control $form 'TextBox' $saved 20 40 480 28
  $line.RightToLeft = 'No'
  [void](Add-Control $form 'Label' 'סיסמת מסד הנתונים (לא נשמרת):' 20 85 480 22)
  $pass = Add-Control $form 'TextBox' '' 20 110 480 28
  $pass.RightToLeft = 'No'
  $pass.UseSystemPasswordChar = $true
  $ok = Add-Control $form 'Button' 'התחלת גיבוי' 20 170 150 36
  $ok.DialogResult = 'OK'
  $cancel = Add-Control $form 'Button' 'ביטול' 185 170 100 36
  $cancel.DialogResult = 'Cancel'
  $form.AcceptButton = $ok
  $form.CancelButton = $cancel
  # the shortcut starts PowerShell minimized, so the window has to bring itself up
  $form.TopMost = $true
  $form.Add_Shown({ $form.WindowState = 'Normal'; $form.Activate(); if ($line.Text) { [void]$pass.Focus() } else { [void]$line.Focus() } })
  if ($ScreenshotTo) {
    $form.Show(); [System.Windows.Forms.Application]::DoEvents()
    $bmp = New-Object System.Drawing.Bitmap($form.Width, $form.Height)
    $form.DrawToBitmap($bmp, (New-Object System.Drawing.Rectangle(0, 0, $form.Width, $form.Height)))
    $bmp.Save($ScreenshotTo); $form.Close(); return $null
  }
  if ($form.ShowDialog() -ne 'OK') { return $null }
  return @{ Line = $line.Text.Trim(); Password = $pass.Text }
}

function Set-Step([string]$text) {
  if ($NoUi) { Write-Output "... $text"; return }
  if (-not $script:progress) {
    $script:progress = New-Window 420 90
    $script:progress.ControlBox = $false
    $script:progress.TopMost = $true
    $label = Add-Control $script:progress 'Label' '' 20 30 380 30
    $label.Name = 'step'
    $script:progress.Show()
    $script:progress.WindowState = 'Normal'
  }
  $script:progress.Controls['step'].Text = $text
  [System.Windows.Forms.Application]::DoEvents()
}

function Close-Progress { if ($script:progress) { $script:progress.Close(); $script:progress = $null } }

# Runs one of the PostgreSQL tools and keeps the window alive while it works.
function Invoke-Tool([string]$name, [string[]]$arguments) {
  $info = New-Object System.Diagnostics.ProcessStartInfo
  $info.FileName = Join-Path $ToolsDir "$name.exe"
  $info.Arguments = ($arguments | ForEach-Object { '"' + ($_ -replace '"', '\"') + '"' }) -join ' '
  $info.UseShellExecute = $false
  $info.CreateNoWindow = $true
  $info.RedirectStandardError = $true
  $info.StandardErrorEncoding = [System.Text.Encoding]::UTF8
  $process = [System.Diagnostics.Process]::Start($info)
  $errors = $process.StandardError.ReadToEndAsync()
  while (-not $process.WaitForExit(100)) { if (-not $NoUi) { [System.Windows.Forms.Application]::DoEvents() } }
  if ($process.ExitCode -ne 0) { throw "$name`: $($errors.Result.Trim())" }
}

function ConvertTo-FriendlyError([string]$message) {
  if ($message -match 'password authentication failed') { return 'הסיסמה שגויה. כדאי לנסות שוב.' }
  if ($message -match 'Tenant or user not found|could not translate host name') { return "שורת החיבור לא נכונה. להעתיק אותה שוב מ-Supabase.`n`n$message" }
  if ($message -match 'timeout|could not connect|Connection refused') { return "לא הצלחנו להתחבר. לבדוק את האינטרנט ולנסות שוב.`n`n$message" }
  return "הגיבוי נכשל. לצלם את ההודעה ולשלוח.`n`n$message"
}

$work = $null
try {
  foreach ($tool in 'pg_dump', 'psql') {
    if (-not (Test-Path (Join-Path $ToolsDir "$tool.exe"))) { throw "הקובץ $tool.exe לא נמצא ב-$ToolsDir" }
  }

  $saved = ''
  if (Test-Path $ConfigFile) { $saved = ([System.IO.File]::ReadAllText($ConfigFile)).Trim() }
  $password = $env:PGPASSWORD
  if (-not $NoUi) {
    $details = Read-Details $saved
    if (-not $details) { exit 0 }
    $ConnectionString = $details.Line
    $password = $details.Password
  }

  $pattern = '^postgres(?:ql)?://(?<user>[^:@/]+)(?::(?<pw>.*))?@(?<host>[^@/:]+):(?<port>\d+)/(?<db>[^?\s]+)'
  if ($ConnectionString -notmatch $pattern) { throw 'שורת החיבור לא נראית נכון. היא אמורה להתחיל ב-postgresql://' }
  $user = $Matches.user; $server = $Matches.host; $port = $Matches.port; $database = $Matches.db
  if (-not $ImagesBaseUrl) {
    if ($server -notlike '*.pooler.supabase.com' -or $port -ne '5432' -or $user -notmatch '^postgres\.(?<ref>[a-z0-9]+)$') {
      throw 'זו לא השורה של Session pooler. צריך שורה עם pooler.supabase.com:5432'
    }
    $ImagesBaseUrl = "https://$($Matches.ref).supabase.co/storage/v1/object/public"
    $env:PGSSLMODE = 'require'
  }
  if (-not $password) { throw 'לא הוקלדה סיסמה.' }

  $env:PGPASSWORD = $password
  $env:PGCLIENTENCODING = 'UTF8'
  $env:PGCONNECT_TIMEOUT = '20'
  $connect = @('-h', $server, '-p', $port, '-U', $user, '-d', $database, '-w')

  $stamp = Get-Date -Format 'yyyy-MM-dd_HH-mm-ss'
  $work = Join-Path $OutRoot "${stamp}_INCOMPLETE"
  $dbDir = Join-Path $work 'database'
  $imageDir = Join-Path $work 'images'
  New-Item -ItemType Directory -Force $dbDir, $imageDir | Out-Null

  Set-Step 'מתחברים למסד הנתונים...'
  $usersFile = Join-Path $work 'users.tmp'
  Invoke-Tool 'psql' ($connect + @('-X', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', 'select count(*) from auth.users', '-o', $usersFile))
  $usersInDb = [int]([System.IO.File]::ReadAllText($usersFile).Trim())
  Remove-Item $usersFile

  # the line is saved only once it has worked, and without a password
  New-Item -ItemType Directory -Force (Split-Path $ConfigFile) | Out-Null
  [System.IO.File]::WriteAllText($ConfigFile, "postgresql://$user@${server}:$port/$database")

  Set-Step 'מגבים את הנתונים...'
  $dataFile = Join-Path $dbDir 'data.sql'
  # one run, so everything comes from the same moment
  Invoke-Tool 'pg_dump' ($connect + @('--data-only', '--column-inserts', '--no-owner', '--table=public.*',
      '--table=auth.users', '--table=auth.identities', "--file=$dataFile"))
  Invoke-Tool 'pg_dump' ($connect + @('--schema-only', '--no-owner', '--schema=public', "--file=$(Join-Path $dbDir 'schema.sql')"))

  $rows = @{}
  $complete = $false
  foreach ($text in [System.IO.File]::ReadLines($dataFile, [System.Text.Encoding]::UTF8)) {
    if ($text -match '^INSERT INTO (?<table>(?:public|auth)\.[^ ]+) ') { $rows[$Matches.table] = 1 + $rows[$Matches.table] }
    elseif ($text -like '*PostgreSQL database dump complete*') { $complete = $true }
  }
  if (-not $complete) { throw 'קובץ הנתונים נקטע באמצע.' }
  if ($usersInDb -gt 0 -and -not $rows['auth.users']) { throw 'חשבונות המשתמשות לא נכנסו לגיבוי.' }
  if ($usersInDb -gt 0 -and -not $rows['public.profiles']) { throw 'פרטי המתאמנות לא נכנסו לגיבוי.' }

  Set-Step 'מורידים את התמונות...'
  $listFile = Join-Path $work 'images.tmp'
  Invoke-Tool 'psql' ($connect + @('-X', '-A', '-t', '-F', "`t", '-v', 'ON_ERROR_STOP=1', '-c',
      'select bucket_id, name from storage.objects order by 1, 2', '-o', $listFile))
  $images = @([System.IO.File]::ReadAllLines($listFile, [System.Text.Encoding]::UTF8) |
      Where-Object { $_ -and $_ -notlike '*.emptyFolderPlaceholder' })
  Remove-Item $listFile

  $client = New-Object System.Net.WebClient
  $downloaded = 0
  $failed = @()
  $bad = [System.IO.Path]::GetInvalidFileNameChars()
  foreach ($image in $images) {
    $bucket, $name = $image -split "`t", 2
    $parts = @($bucket) + ($name -split '/')
    # a stored name must never point outside the images folder
    $unsafe = @($parts | Where-Object { -not $_ -or $_ -eq '.' -or $_ -eq '..' -or $_.IndexOfAny($bad) -ge 0 })
    if ($unsafe.Count) { $failed += "$bucket/$name"; continue }
    $target = $imageDir
    foreach ($part in $parts) { $target = Join-Path $target $part }
    New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
    $url = $ImagesBaseUrl + '/' + (($parts | ForEach-Object { [Uri]::EscapeDataString($_) }) -join '/')
    try {
      $client.DownloadFile($url, $target)
      if ((Get-Item -LiteralPath $target).Length -eq 0) { throw 'empty file' }
      $downloaded++
    } catch { $failed += "$bucket/$name" }
    Set-Step "מורידים את התמונות... $downloaded מתוך $($images.Count)"
  }

  $summary = @("גיבוי מ-$(Get-Date -Format 'dd/MM/yyyy HH:mm')", '', 'שורות לפי טבלה:')
  $summary += $rows.Keys | Sort-Object | ForEach-Object { "  $_ : $($rows[$_])" }
  $summary += @('', "תמונות: $downloaded מתוך $($images.Count)")
  if ($failed.Count) { $summary += @('תמונות שלא ירדו:') + ($failed | ForEach-Object { "  $_" }) }
  [System.IO.File]::WriteAllLines((Join-Path $work 'summary.txt'), [string[]]$summary, $utf8)

  Close-Progress
  $counts = "משתמשות: $([int]$rows['auth.users'])`nאימונים: $([int]$rows['public.classes'])`nהרשמות: $([int]$rows['public.bookings'])`nתמונות: $downloaded מתוך $($images.Count)"
  if ($failed.Count) {
    Show-Text "הנתונים נשמרו, אבל חלק מהתמונות לא ירדו. כדאי להריץ שוב.`n`n$counts`n`n$work" 'Warning'
    exit 2
  }
  $final = Join-Path $OutRoot $stamp
  Rename-Item -LiteralPath $work -NewName $stamp
  Show-Text "הגיבוי הסתיים.`n`n$counts`n`nנשמר בתיקייה:`n$final"
} catch {
  Close-Progress
  # a run that failed leaves nothing behind that could be mistaken for a backup
  if ($work -and (Test-Path -LiteralPath $work)) { Remove-Item -LiteralPath $work -Recurse -Force }
  Show-Text (ConvertTo-FriendlyError $_.Exception.Message) 'Error'
  exit 1
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
