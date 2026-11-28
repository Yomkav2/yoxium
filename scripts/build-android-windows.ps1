$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$manifest = Join-Path $projectRoot 'src-tauri\Cargo.toml'
$cargoToml = [System.IO.File]::ReadAllText($manifest)
$config = Join-Path $env:TEMP 'yoxium-android-build-config.json'
$configJson = '{"build":{"beforeBuildCommand":""}}'

Push-Location $projectRoot
try {
    $env:ANDROID_HOME = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { $env:ANDROID_SDK_ROOT }
    $env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
    $env:NDK_HOME = if ($env:NDK_HOME) { $env:NDK_HOME } else { Join-Path $env:ANDROID_HOME 'ndk\26.3.11579264' }
    $env:GRADLE_USER_HOME = if ($env:GRADLE_USER_HOME) { $env:GRADLE_USER_HOME } else { Join-Path $env:USERPROFILE '.gradle' }
    $env:CARGO_TARGET_DIR = if ($env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR } else { Join-Path $projectRoot 'src-tauri\target' }

    foreach ($requiredPath in @($env:ANDROID_HOME, $env:NDK_HOME, $env:JAVA_HOME, $env:CARGO_HOME, $env:RUSTUP_HOME)) {
        if (-not $requiredPath -or -not (Test-Path -LiteralPath $requiredPath)) {
            throw "Android build prerequisite path is missing: $requiredPath"
        }
    }

    $bun = Get-Command bun -ErrorAction Stop
    $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
    if (-not (Test-Path -LiteralPath $vswhere)) {
        throw 'Visual Studio Build Tools are required. Install the C++ Build Tools workload first.'
    }
    $vsPath = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if (-not $vsPath) {
        throw 'The MSVC C++ x64 toolset was not found.'
    }
    $vcvars = Join-Path $vsPath 'VC\Auxiliary\Build\vcvars64.bat'
    $vcEnvironment = cmd.exe /c "call `"$vcvars`" >nul && set"
    foreach ($line in $vcEnvironment) {
        $separator = $line.IndexOf('=')
        if ($separator -gt 0) {
            [Environment]::SetEnvironmentVariable($line.Substring(0, $separator), $line.Substring($separator + 1), 'Process')
        }
    }

    & $bun.Source install --frozen-lockfile
    if ($LASTEXITCODE -ne 0) { throw 'bun install failed.' }
    & $bun.Source run build
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }

    $androidCrateType = [regex]::Replace(
        $cargoToml,
        '(?m)^crate-type = \["staticlib", "rlib"\]\r?$',
        'crate-type = ["staticlib", "cdylib", "rlib"]',
        1
    )
    if ($androidCrateType -eq $cargoToml) {
        throw 'Could not temporarily enable the Android cdylib crate type.'
    }
    [System.IO.File]::WriteAllText($manifest, $androidCrateType, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText($config, $configJson, [System.Text.UTF8Encoding]::new($false))
    $env:RUSTFLAGS = "$env:RUSTFLAGS -C link-arg=-Wl,-z,max-page-size=16384".Trim()

    & (Join-Path $projectRoot 'node_modules\.bin\tauri.cmd') android build --target aarch64 --apk --ci -c $config
    if ($LASTEXITCODE -ne 0) { throw 'Tauri Android build failed.' }

    $apk = Join-Path $projectRoot 'src-tauri\gen\android\app\build\outputs\apk\universal\release\app-universal-release.apk'
    if (-not (Test-Path -LiteralPath $apk)) { throw "Android build did not produce the expected APK: $apk" }
    $builds = Join-Path $projectRoot 'builds'
    New-Item -ItemType Directory -Force -Path $builds | Out-Null
    $destination = Join-Path $builds 'yoxium.apk'
    Copy-Item -LiteralPath $apk -Destination $destination -Force
    Write-Output "Android APK: $destination"
}
finally {
    [System.IO.File]::WriteAllText($manifest, $cargoToml, [System.Text.UTF8Encoding]::new($false))
    Remove-Item -LiteralPath $config -Force -ErrorAction SilentlyContinue
    Pop-Location
}
