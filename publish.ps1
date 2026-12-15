# Nahraje Provisor na GitHub a pripravi GitHub Pages.
# Pouziti:  .\publish.ps1  (nebo: .\publish.ps1 -Repo "uzivatel/provisor")
# Prihlaseni k GitHubu probehne v prohlizeci pres Git Credential Manager -
# vase heslo ani token se nikdy neuklada do projektu.

param(
  [string]$Repo = "",
  [switch]$SkipPush,
  [switch]$Yes
)

$ErrorActionPreference = 'Stop'

function Refresh-Path {
  $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
  $user = [Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = "$machine;$user"
}

if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Refresh-Path }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  Write-Host "Git neni nainstalovany. Spustte: winget install Git.Git" -ForegroundColor Red
  exit 1
}

Set-Location $PSScriptRoot

if (-not $Repo) {
  $Repo = Read-Host "GitHub repozitar jako uzivatel/repo (napr. jan-novak/provisor)"
}
$Repo = $Repo.Trim().TrimEnd('/')
if ($Repo -notmatch '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$') {
  Write-Host "Neplatny format. Ocekavam uzivatel/repozitar." -ForegroundColor Red
  exit 1
}
$owner, $name = $Repo.Split('/', 2)
$url = "https://github.com/$Repo.git"

Write-Host "`n== Repozitar $Repo ==" -ForegroundColor Cyan
Write-Host "Pokud jeste neexistuje, zalozte prazdny VEREJNY repozitar na https://github.com/new (bez README)." -ForegroundColor Yellow
if (-not $Yes) { Read-Host "Enter pro pokracovani" }

if (-not (Test-Path '.git')) { git init -b main | Out-Null }

# Identitu nastavime jen lokalne v tomto repozitari a jen pokud chybi.
if (-not (git config user.name)) { git config user.name $owner }
if (-not (git config user.email)) { git config user.email "$owner@users.noreply.github.com" }

git add -A
$staged = git diff --cached --name-only
if ($staged) {
  git commit -m "Provisor: Buffettuv zpravodaj (akcie, fondy, odporuceni se zdroji)" | Out-Null
  Write-Host "Commit vytvoren ($($staged.Count) souboru)."
} else {
  Write-Host "Nic noveho k commitu."
}

$existing = $null
$prevEap = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
$remotes = @(git remote 2>$null)
if ($LASTEXITCODE -eq 0 -and $remotes -contains 'origin') { $existing = git remote get-url origin }
$ErrorActionPreference = $prevEap
if ($existing) { git remote set-url origin $url } else { git remote add origin $url }

if ($SkipPush) {
  Write-Host "`nDry-run: push preskocen." -ForegroundColor Yellow
  exit 0
}

Write-Host "`nNahravam na GitHub. Prohlizec se muze otevrit pro vase prihlaseni..." -ForegroundColor Cyan
git push -u origin main
if ($LASTEXITCODE -ne 0) {
  Write-Host "`nPush se nepovedl. Zkontrolujte nazev repozitare a prihlaseni." -ForegroundColor Red
  exit 1
}

Write-Host @"

Hotovo, kod je na GitHubu.

Posledni krok (jednou, v prohlizeci):
  1. https://github.com/$Repo/settings/pages
  2. Source: GitHub Actions
  3. Actions -> Publikovat na GitHub Pages -> Run workflow (nebo pockejte na automaticke spusteni)

Stranka pak bude na:
  https://$owner.github.io/$name/

Kazdy s odkazem uvidi stejny report jako vy. Data se obnovuji automaticky
kazdych 30 minut ve vsedni dny (workflow v .github/workflows/pages.yml).
"@ -ForegroundColor Green
