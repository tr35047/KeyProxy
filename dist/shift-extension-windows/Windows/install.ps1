[CmdletBinding()]
param(
    [ValidatePattern('^[a-p]{32}$')]
    [string[]]$ChromiumExtensionId = @()
)

$ErrorActionPreference = 'Stop'
$hostName = 'com.bms_z.shift_raw_input'
$installDir = Join-Path $env:LOCALAPPDATA 'BMS-Z\ShiftRawInput'
$source = Join-Path $PSScriptRoot 'ShiftNativeHost.exe'
$exe = Join-Path $installDir 'ShiftNativeHost.exe'
$chromiumManifest = Join-Path $installDir 'chromium.json'
$firefoxManifest = Join-Path $installDir 'firefox.json'
$utf8 = New-Object System.Text.UTF8Encoding($false)

if (!(Test-Path -LiteralPath $source -PathType Leaf)) {
    throw 'ShiftNativeHost.exe is missing. Extract the full ZIP and run Windows\install.cmd.'
}

New-Item -ItemType Directory -Path $installDir -Force | Out-Null
if (!(Test-Path -LiteralPath $exe) -or (Get-FileHash -LiteralPath $source).Hash -ne (Get-FileHash -LiteralPath $exe).Hash) {
    Copy-Item -LiteralPath $source -Destination $exe -Force
}

$extensionIds = @('nebokcikpkebaklhkdoimcopakdjanio') + $ChromiumExtensionId
$chromium = @{
    name = $hostName
    description = 'Windows Raw Input for left and right Shift and Alt'
    path = $exe
    type = 'stdio'
    allowed_origins = @($extensionIds | Select-Object -Unique | ForEach-Object { "chrome-extension://$_/" })
}
$firefox = @{
    name = $hostName
    description = $chromium.description
    path = $exe
    type = 'stdio'
    allowed_extensions = @('shift-raw-input@bms-z.local')
}
[IO.File]::WriteAllText($chromiumManifest, ($chromium | ConvertTo-Json), $utf8)
[IO.File]::WriteAllText($firefoxManifest, ($firefox | ConvertTo-Json), $utf8)

$manifests = [ordered]@{
    'Google\Chrome' = $chromiumManifest
    'Microsoft\Edge' = $chromiumManifest
    'Chromium' = $chromiumManifest
    'Mozilla' = $firefoxManifest
}
foreach ($browser in $manifests.Keys) {
    $registry = "HKCU:\Software\$browser\NativeMessagingHosts\$hostName"
    New-Item -Path $registry -Force | Out-Null
    Set-Item -LiteralPath $registry -Value $manifests[$browser]
}
Write-Host 'Installed.'
