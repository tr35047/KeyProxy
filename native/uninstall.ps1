$ErrorActionPreference = 'Stop'
$hostName = 'com.bms_z.shift_raw_input'
$installDir = Join-Path $env:LOCALAPPDATA 'BMS-Z\ShiftRawInput'
$chromiumManifest = Join-Path $installDir 'chromium.json'
$firefoxManifest = Join-Path $installDir 'firefox.json'
$manifests = [ordered]@{
    'Google\Chrome' = $chromiumManifest
    'Microsoft\Edge' = $chromiumManifest
    'Chromium' = $chromiumManifest
    'Mozilla' = $firefoxManifest
}
foreach ($browser in $manifests.Keys) {
    $registry = "HKCU:\Software\$browser\NativeMessagingHosts\$hostName"
    if ((Test-Path -LiteralPath $registry) -and (Get-Item -LiteralPath $registry).GetValue('') -eq $manifests[$browser]) {
        Remove-Item -LiteralPath $registry
    }
}
foreach ($file in @((Join-Path $installDir 'ShiftNativeHost.exe'), $chromiumManifest, $firefoxManifest)) {
    if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
}
Write-Host 'Uninstalled.'
