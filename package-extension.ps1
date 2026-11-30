$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$dist = Join-Path $root 'dist'
$stage = Join-Path $dist 'shift-extension-windows'
$chromium = Join-Path $stage 'Chrome-Edge'
$firefox = Join-Path $stage 'Firefox'
$native = Join-Path $stage 'Windows'
$source = Join-Path $root 'extension'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$key = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAu0RLcyJaYq1dN4OKtXN/Kkbyyfln5tloSbq15yOLu+IUG1bUKTTrDz6FpupCfcvAiH9H4jQOXek4vinYdAOdTi1h2Yej8IVVWQ0EhlrXrQ5yX10ypjyteOFwi5iIVTXLKQH8K8UTy4JA5kal16vA7LYXeOySEYg3gRUPswZ/Lyxcr9DtdnVzvVn5Ap/T/IFBmvmrDG2EIXnexRigHVaUF4SqHF0TOV092wrVixCOeBNag+K8Ujg60UdTiZluIFEP58GfIAOuWE8M31CETmJnZv2xnGXTH0ieu/LrafI9+MVf0j2P6B7am6XEOCBWlWqZtOrZr9PM5Hc5C0t8qq3tnQIDAQAB'

New-Item -ItemType Directory -Force -Path $chromium,$firefox,$native | Out-Null
$baseManifest = Get-Content -LiteralPath (Join-Path $source 'manifest.base.json') -Raw -Encoding UTF8
$chromeConfig = $baseManifest | ConvertFrom-Json
$chromeConfig | Add-Member -NotePropertyName key -NotePropertyValue $key
$chromeConfig | Add-Member -NotePropertyName background -NotePropertyValue @{service_worker = 'worker.js'}
[IO.File]::WriteAllText((Join-Path $chromium 'manifest.json'), ($chromeConfig | ConvertTo-Json -Depth 8), $utf8)
$firefoxConfig = $baseManifest | ConvertFrom-Json
$firefoxConfig | Add-Member -NotePropertyName background -NotePropertyValue @{scripts = @('common.js', 'background.js')}
$firefoxConfig | Add-Member -NotePropertyName browser_specific_settings -NotePropertyValue @{
    gecko = @{id = 'shift-raw-input@bms-z.local'; strict_min_version = '142.0'; data_collection_permissions = @{required = @('none')}}
}
[IO.File]::WriteAllText((Join-Path $firefox 'manifest.json'), ($firefoxConfig | ConvertTo-Json -Depth 8), $utf8)

$page = Get-Content -LiteralPath (Join-Path $root 'shift-diagnostic-v4.html') -Raw -Encoding UTF8
$page = $page.Replace('<meta name="shift-input" content="browser">', '<meta name="shift-input" content="extension">')
foreach ($target in @($chromium, $firefox)) {
    foreach ($file in @('common.js', 'background.js', 'content.js', 'myo2-shift.js', 'popup.html', 'popup.js')) {
        Copy-Item -LiteralPath (Join-Path $source $file) -Destination $target -Force
    }
    foreach ($file in @('shift-native-page.js', 'shift-diagnostic-page.js')) {
        Copy-Item -LiteralPath (Join-Path $root $file) -Destination $target -Force
    }
    [IO.File]::WriteAllText((Join-Path $target 'shift-diagnostic-v4.html'), $page, $utf8)
}
Copy-Item -LiteralPath (Join-Path $source 'worker.js') -Destination $chromium -Force
foreach ($file in @('install.cmd', 'uninstall.cmd', 'install.ps1', 'uninstall.ps1')) {
    Copy-Item -LiteralPath (Join-Path $root "native\$file") -Destination $native -Force
}

$compiler = @('Framework64', 'Framework') | ForEach-Object {
    Join-Path $env:WINDIR "Microsoft.NET\$_\v4.0.30319\csc.exe"
} | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (!$compiler) { throw '.NET Framework C# compiler was not found.' }
$diagnostic = Get-Content -LiteralPath (Join-Path $root 'shift-diagnostic-windows.ps1') -Raw -Encoding UTF8
$shared = [regex]::Match($diagnostic, '(?s)Add-Type.*?-TypeDefinition @"\r?\n(?<code>.*?)\r?\n"@')
if (!$shared.Success) { throw 'Could not find the Raw Input source.' }
$tempSource = Join-Path ([IO.Path]::GetTempPath()) ('shift-raw-input-' + [guid]::NewGuid() + '.cs')
$exe = Join-Path $native 'ShiftNativeHost.exe'
try {
    [IO.File]::WriteAllText($tempSource, $shared.Groups['code'].Value, [Text.UTF8Encoding]::new($true))
    & $compiler /nologo /target:winexe /platform:anycpu /optimize+ /reference:System.Windows.Forms.dll /reference:System.Drawing.dll "/out:$exe" $tempSource (Join-Path $root 'native\NativeHost.cs')
    if ($LASTEXITCODE -ne 0) { throw 'Native host compilation failed.' }
} finally {
    if (Test-Path -LiteralPath $tempSource) { Remove-Item -LiteralPath $tempSource }
}
$guide = Join-Path $root '左右Shift-Native-Messaging安装与对接.md'
Copy-Item -LiteralPath $guide -Destination (Join-Path $stage 'README.md') -Force
$archive = Join-Path $dist 'shift-extension-windows.zip'
Compress-Archive -Path $stage -DestinationPath $archive -Force
$chromiumArchive = Join-Path $dist 'shift-chrome-edge.zip'
$firefoxArchive = Join-Path $dist 'shift-firefox.zip'
$firefoxXpi = Join-Path $dist 'shift-firefox-unsigned.xpi'
Compress-Archive -Path (Join-Path $chromium '*') -DestinationPath $chromiumArchive -Force
Compress-Archive -Path (Join-Path $firefox '*') -DestinationPath $firefoxArchive -Force
Move-Item -LiteralPath $firefoxArchive -Destination $firefoxXpi -Force
Write-Output $archive,$chromiumArchive,$firefoxXpi
