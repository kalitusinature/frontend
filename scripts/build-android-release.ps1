$ErrorActionPreference = 'Stop'

$portalRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$androidRoot = Join-Path $portalRoot 'android-twa'
$manifestPath = Join-Path $androidRoot 'twa-manifest.json'
$signingDirectory = Join-Path $env:LOCALAPPDATA 'Kalitusi\AndroidSigning'
$keystorePath = Join-Path $signingDirectory 'kalitusi-staff-release.jks'
$encryptedPasswordPath = Join-Path $signingDirectory 'release-password.dpapi'
$applicationId = 'com.kalitusi.staffportal'
$keyAlias = 'android'

$javaHome = $env:JAVA_HOME
if (-not $javaHome) {
    $javaHome = [Environment]::GetEnvironmentVariable('JAVA_HOME', 'User')
}
$androidSdkRoot = $env:ANDROID_SDK_ROOT
if (-not $androidSdkRoot) {
    $androidSdkRoot = [Environment]::GetEnvironmentVariable('ANDROID_SDK_ROOT', 'User')
}
if (-not $androidSdkRoot) {
    $androidSdkRoot = [Environment]::GetEnvironmentVariable('ANDROID_HOME', 'User')
}

if (-not (Test-Path $manifestPath)) {
    throw "TWA manifest not found: $manifestPath"
}

$manifest = Get-Content -Raw $manifestPath | ConvertFrom-Json
if ($manifest.packageId -ne $applicationId -or $manifest.host -ne 'admin.kalitusi.com') {
    throw "Unexpected TWA identity or host in $manifestPath."
}

if (-not $javaHome -or -not (Test-Path (Join-Path $javaHome 'bin\keytool.exe'))) {
    throw 'Set JAVA_HOME to a JDK 17+ installation before building.'
}
if (-not $androidSdkRoot -or -not (Test-Path $androidSdkRoot)) {
    throw 'Set ANDROID_SDK_ROOT to the installed Android SDK before building.'
}
$env:JAVA_HOME = $javaHome
$env:ANDROID_HOME = $androidSdkRoot
$env:ANDROID_SDK_ROOT = $androidSdkRoot

New-Item -ItemType Directory -Path $signingDirectory -Force | Out-Null
$keyPassword = $null
$passwordText = $null
$passwordPointer = [IntPtr]::Zero
$previousPassword = $env:KALITUSI_SIGNING_PASSWORD

try {
    if (Test-Path $encryptedPasswordPath) {
        $encryptedPassword = Get-Content -Raw $encryptedPasswordPath
        $keyPassword = ConvertTo-SecureString $encryptedPassword
    }
    else {
        $randomBytes = New-Object byte[] 32
        $randomGenerator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try {
            $randomGenerator.GetBytes($randomBytes)
        }
        finally {
            $randomGenerator.Dispose()
        }

        $passwordText = [Convert]::ToBase64String($randomBytes).TrimEnd('=').Replace('+', 'A').Replace('/', 'B')
        [Array]::Clear($randomBytes, 0, $randomBytes.Length)
        $keyPassword = ConvertTo-SecureString $passwordText -AsPlainText -Force
        $keyPassword | ConvertFrom-SecureString | Set-Content -Path $encryptedPasswordPath -NoNewline
        $passwordText = $null
    }

    $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($keyPassword)
    $passwordText = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    $env:KALITUSI_SIGNING_PASSWORD = $passwordText

    $bubblewrapDirectory = Join-Path $env:USERPROFILE '.bubblewrap'
    $bubblewrapConfigPath = Join-Path $bubblewrapDirectory 'config.json'
    New-Item -ItemType Directory -Path $bubblewrapDirectory -Force | Out-Null
    if (Test-Path $bubblewrapConfigPath) {
        $bubblewrapConfig = Get-Content -Raw $bubblewrapConfigPath | ConvertFrom-Json
    }
    else {
        $bubblewrapConfig = [pscustomobject]@{}
    }
    $bubblewrapConfig | Add-Member -NotePropertyName jdkPath -NotePropertyValue $env:JAVA_HOME -Force
    $bubblewrapConfig | Add-Member -NotePropertyName androidSdkPath -NotePropertyValue $env:ANDROID_SDK_ROOT -Force
    $bubblewrapConfig |
        ConvertTo-Json |
        Set-Content -Path $bubblewrapConfigPath -Encoding ascii

    $keytool = Join-Path $javaHome 'bin\keytool.exe'
    if (-not (Test-Path $keystorePath)) {
        & $keytool -genkeypair -v `
            -keystore $keystorePath `
            -alias $keyAlias `
            -keyalg RSA `
            -keysize 3072 `
            -validity 10000 `
            -dname 'CN=Kalitusi Staff App, OU=Operations, O=Kalitusi Nature Resort, L=Kampala, ST=Central, C=UG' `
            -storepass:env KALITUSI_SIGNING_PASSWORD `
            -keypass:env KALITUSI_SIGNING_PASSWORD
        if ($LASTEXITCODE -ne 0) {
            throw "Could not create the release signing key (exit code $LASTEXITCODE)."
        }
    }

    Push-Location $androidRoot
    try {
        $env:KALITUSI_SIGNING_PASSWORD = $previousPassword
        & (Join-Path $androidRoot 'gradlew.bat') assembleRelease --stacktrace
        if ($LASTEXITCODE -ne 0) {
            throw "Gradle release build failed (exit code $LASTEXITCODE)."
        }
    }
    finally {
        Pop-Location
    }

    $buildToolsRoot = Join-Path $env:ANDROID_SDK_ROOT 'build-tools'
    $buildTools = Get-ChildItem -Path $buildToolsRoot -Directory |
        Sort-Object { [version]($_.Name -replace '-.*$', '') } -Descending |
        Select-Object -First 1
    if (-not $buildTools) {
        throw "Android Build Tools are missing under $buildToolsRoot."
    }
    $apksigner = Join-Path $buildTools.FullName 'apksigner.bat'
    $aapt = Join-Path $buildTools.FullName 'aapt.exe'
    $zipalign = Join-Path $buildTools.FullName 'zipalign.exe'
    if (-not (Test-Path $apksigner) -or -not (Test-Path $aapt) -or -not (Test-Path $zipalign)) {
        throw "apksigner, aapt, or zipalign is missing from $($buildTools.FullName)."
    }

    $unsignedApkPath = Join-Path $androidRoot 'app\build\outputs\apk\release\app-release-unsigned.apk'
    if (-not (Test-Path $unsignedApkPath)) {
        throw "Gradle did not produce the release APK at $unsignedApkPath."
    }
    $alignedApkPath = Join-Path $androidRoot 'app-release-aligned.apk'
    & $zipalign -f -p 4 $unsignedApkPath $alignedApkPath
    if ($LASTEXITCODE -ne 0) {
        throw "Could not zip-align the release APK (exit code $LASTEXITCODE)."
    }

    $signedApkPath = Join-Path $androidRoot 'app-release-signed.apk'
    $env:KALITUSI_SIGNING_PASSWORD = $passwordText
    & $apksigner sign `
        --ks $keystorePath `
        --ks-key-alias $keyAlias `
        --ks-pass env:KALITUSI_SIGNING_PASSWORD `
        --key-pass env:KALITUSI_SIGNING_PASSWORD `
        --out $signedApkPath `
        $alignedApkPath
    if ($LASTEXITCODE -ne 0) {
        throw "Could not sign the release APK (exit code $LASTEXITCODE)."
    }

    $env:KALITUSI_SIGNING_PASSWORD = $previousPassword
    $apk = Get-Item -Path $signedApkPath -ErrorAction Stop
    $signatureOutput = & $apksigner verify --verbose --print-certs $apk.FullName 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "Release APK signature verification failed: $signatureOutput"
    }
    $fingerprintMatch = [regex]::Match(
        ($signatureOutput -join "`n"),
        'Signer #1 certificate SHA-256 digest:\s*([A-Fa-f0-9:]{64,95})'
    )
    if (-not $fingerprintMatch.Success) {
        throw 'Could not extract the release signer SHA-256 certificate fingerprint.'
    }
    $fingerprintHex = $fingerprintMatch.Groups[1].Value -replace ':', ''
    if ($fingerprintHex.Length -ne 64) {
        throw 'The signing certificate fingerprint did not contain 32 bytes.'
    }
    $fingerprint = [regex]::Replace($fingerprintHex.ToUpperInvariant(), '..(?!$)', '$0:')

    $packageOutput = & $aapt dump badging $apk.FullName 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "Could not inspect APK package metadata: $packageOutput"
    }
    $packageMatch = [regex]::Match(($packageOutput -join "`n"), "^package: name='([^']+)'")
    if (-not $packageMatch.Success -or $packageMatch.Groups[1].Value -ne $applicationId) {
        throw "APK package ID did not match $applicationId."
    }

    $releaseDirectory = Join-Path $portalRoot 'release'
    New-Item -ItemType Directory -Path $releaseDirectory -Force | Out-Null
    $apkOutputPath = Join-Path $releaseDirectory 'kalitusi-staff-1.0.1.apk'
    Copy-Item -Path $apk.FullName -Destination $apkOutputPath -Force

    $assetLinksDirectory = Join-Path $portalRoot 'public\.well-known'
    New-Item -ItemType Directory -Path $assetLinksDirectory -Force | Out-Null
    $assetLinks = @(
        @{
            relation = @('delegate_permission/common.handle_all_urls')
            target = @{
                namespace = 'android_app'
                package_name = $applicationId
                sha256_cert_fingerprints = @($fingerprint)
            }
        }
    )
    $assetLinks |
        ConvertTo-Json -Depth 5 |
        Set-Content -Path (Join-Path $assetLinksDirectory 'assetlinks.json') -Encoding ascii

    Write-Output 'Signed release APK verified.'
    Write-Output "APK: $apkOutputPath"
    Write-Output "Package ID: $applicationId"
    Write-Output "Release SHA-256 fingerprint: $fingerprint"
    Write-Output "Asset Links: $(Join-Path $assetLinksDirectory 'assetlinks.json')"
}
finally {
    if ($passwordPointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    }
    if ($null -ne $keyPassword) {
        $keyPassword.Dispose()
    }
    $passwordText = $null
    $env:KALITUSI_SIGNING_PASSWORD = $previousPassword
}
