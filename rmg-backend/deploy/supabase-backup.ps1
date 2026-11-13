param(
  [string]$OutputDirectory = (Join-Path $env:LOCALAPPDATA 'RMG\backups\supabase'),
  [ValidateRange(1, 3650)][int]$KeepDays = 30
)

$ErrorActionPreference = 'Stop'

if (-not $env:SUPABASE_DB_URL) {
  throw 'Set SUPABASE_DB_URL in this PowerShell session to the Supabase Postgres connection URI, then run this script again.'
}

$pgDump = Get-Command pg_dump -ErrorAction SilentlyContinue
$pgRestore = Get-Command pg_restore -ErrorAction SilentlyContinue
if (-not $pgDump -or -not $pgRestore) {
  throw 'PostgreSQL client tools pg_dump and pg_restore were not found. Install PostgreSQL command-line tools and reopen PowerShell.'
}

$uri = [Uri]$env:SUPABASE_DB_URL
if (@('postgres', 'postgresql') -notcontains $uri.Scheme) { throw 'SUPABASE_DB_URL must use postgres:// or postgresql://.' }
$userInfo = $uri.UserInfo -split ':', 2
if ($userInfo.Count -ne 2) { throw 'The database URL must include its username and password.' }
$dbUser = [Uri]::UnescapeDataString($userInfo[0])
$dbPassword = [Uri]::UnescapeDataString($userInfo[1])
$dbName = [Uri]::UnescapeDataString($uri.AbsolutePath.TrimStart('/'))
if (-not $dbName) { throw 'The database URL is missing its database name.' }

New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
& icacls $OutputDirectory /inheritance:r /grant:r "${identity}:(OI)(CI)F" | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not restrict backup folder permissions to your Windows account.' }

# PostgreSQL reads credentials from a short-lived, user-only passfile so the password is not
# written into the command line, script, backup name, or log.
$passFile = Join-Path $env:TEMP ("rmg-pgpass-{0}.tmp" -f [Guid]::NewGuid().ToString('N'))
$escapePass = { param([string]$Value) $Value.Replace('\', '\\').Replace(':', '\:') }
$passLine = '{0}:{1}:{2}:{3}:{4}' -f (& $escapePass $uri.Host), $uri.Port, $dbName, (& $escapePass $dbUser), (& $escapePass $dbPassword)
Set-Content -LiteralPath $passFile -Value $passLine -NoNewline -Encoding ascii
& icacls $passFile /inheritance:r /grant:r "${identity}:F" | Out-Null
if ($LASTEXITCODE -ne 0) { Remove-Item -LiteralPath $passFile -Force; throw 'Could not protect the temporary database credential file.' }

$env:PGPASSFILE = $passFile
$env:PGSSLMODE = 'require'
$stamp = Get-Date -Format 'yyyy-MM-dd_HHmmss'
$partial = Join-Path $OutputDirectory "supabase-$stamp.dump.partial"
$archive = Join-Path $OutputDirectory "supabase-$stamp.dump"
try {
  & $pgDump.Source --host $uri.Host --port $uri.Port --username $dbUser --dbname $dbName --no-password --format=custom --no-owner --no-acl --file $partial
  if ($LASTEXITCODE -ne 0) { throw "pg_dump failed with exit code $LASTEXITCODE." }
  if (-not (Test-Path -LiteralPath $partial) -or (Get-Item -LiteralPath $partial).Length -lt 1024) {
    throw 'The database archive is missing or unexpectedly small.'
  }
  & $pgRestore.Source --list $partial | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'pg_restore could not read the archive; keeping it out of the backup set.' }
  Move-Item -LiteralPath $partial -Destination $archive
  & icacls $archive /inheritance:r /grant:r "${identity}:F" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not restrict archive permissions.' }

  if ($env:RMG_SUPABASE_BACKUP_REMOTE) {
    $rclone = Get-Command rclone -ErrorAction SilentlyContinue
    if (-not $rclone) { throw 'RMG_SUPABASE_BACKUP_REMOTE is set, but rclone is not installed.' }
    & $rclone.Source copyto $archive $env:RMG_SUPABASE_BACKUP_REMOTE
    if ($LASTEXITCODE -ne 0) { throw 'Encrypted off-site copy failed. The verified local backup is still available.' }
  }

  Get-ChildItem -LiteralPath $OutputDirectory -Filter 'supabase-*.dump' -File |
    Where-Object { $_.LastWriteTimeUtc -lt [DateTime]::UtcNow.AddDays(-$KeepDays) } |
    Remove-Item -Force
  Write-Output "Verified Supabase backup created: $archive"
} catch {
  if (Test-Path -LiteralPath $partial) { Remove-Item -LiteralPath $partial -Force }
  throw
} finally {
  Remove-Item -LiteralPath $passFile -Force -ErrorAction SilentlyContinue
  Remove-Item Env:PGPASSFILE -ErrorAction SilentlyContinue
  Remove-Item Env:PGSSLMODE -ErrorAction SilentlyContinue
}
