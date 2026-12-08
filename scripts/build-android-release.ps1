param(
    [string]$ReleaseNotes = 'Kalitusi Admin update.',
    [switch]$Mandatory,
    [int]$MinimumSupportedVersionCode = 1,
    [switch]$DisableAnnouncement,
    [switch]$AllowPublishedVersionRebuild
)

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
$releaseVersionName = [string]$manifest.appVersionName
$releaseVersionCode = [int]$manifest.appVersionCode
if ($releaseVersionName -notmatch '^[0-9]+(\.[0-9A-Za-z-]+)*$' -or $releaseVersionCode -lt 1) {
    throw "Invalid Android release version in $manifestPath."
}
$gradleBuildPath = Join-Path $androidRoot 'app\build.gradle'
$gradleBuildContents = Get-Content -Raw $gradleBuildPath
$gradleVersionCodeMatch = [regex]::Match($gradleBuildContents, '(?m)^\s*versionCode\s+(\d+)\s*$')
$gradleVersionNameMatch = [regex]::Match($gradleBuildContents, '(?m)^\s*versionName\s+"([^"]+)"\s*$')
if (-not $gradleVersionCodeMatch.Success -or
    [int]$gradleVersionCodeMatch.Groups[1].Value -ne $releaseVersionCode -or
    -not $gradleVersionNameMatch.Success -or
    $gradleVersionNameMatch.Groups[1].Value -ne $releaseVersionName) {
    throw 'The Android Gradle version must match the TWA release manifest.'
}
if ($MinimumSupportedVersionCode -lt 1 -or $MinimumSupportedVersionCode -gt $releaseVersionCode) {
    throw 'MinimumSupportedVersionCode must be between 1 and the release versionCode.'
}
$versionManifestPath = Join-Path $portalRoot 'public\version.json'
if (Test-Path $versionManifestPath) {
    $currentRelease = Get-Content -Raw $versionManifestPath | ConvertFrom-Json
    if ($releaseVersionCode -lt [int]$currentRelease.versionCode) {
        throw "versionCode $releaseVersionCode is lower than the published versionCode $($currentRelease.versionCode)."
    }
    if ($releaseVersionCode -eq [int]$currentRelease.versionCode -and -not $AllowPublishedVersionRebuild) {
        throw "versionCode $releaseVersionCode must be higher than the published versionCode $($currentRelease.versionCode)."
    }
}

if (-not $javaHome -or -not (Test-Path (Join-Path $javaHome 'bin\java.exe')) -or
    -not (Test-Path (Join-Path $javaHome 'bin\javac.exe'))) {
    throw 'Set JAVA_HOME to a JDK 17+ installation before building.'
}
if (-not $androidSdkRoot -or -not (Test-Path $androidSdkRoot)) {
    throw 'Set ANDROID_SDK_ROOT to the installed Android SDK before building.'
}
if (-not (Test-Path $keystorePath) -or -not (Test-Path $encryptedPasswordPath)) {
    throw "The existing Kalitusi release signing key or its protected password is missing from $signingDirectory. Refusing to generate a replacement signing identity."
}
$env:JAVA_HOME = $javaHome
$env:ANDROID_HOME = $androidSdkRoot
$env:ANDROID_SDK_ROOT = $androidSdkRoot

$keyPassword = $null
$passwordText = $null
$passwordPointer = [IntPtr]::Zero
$previousPassword = $env:KALITUSI_SIGNING_PASSWORD

try {
    $encryptedPassword = Get-Content -Raw $encryptedPasswordPath
    $keyPassword = ConvertTo-SecureString $encryptedPassword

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
    $previousSignerFingerprint = $null
    if (Test-Path $signedApkPath) {
        $previousSignatureOutput = & $apksigner verify --verbose --print-certs $signedApkPath 2>&1
        if ($LASTEXITCODE -ne 0) {
            throw "The existing signed release APK could not be verified: $previousSignatureOutput"
        }
        $previousFingerprintMatch = [regex]::Match(
            ($previousSignatureOutput -join "`n"),
            'Signer #1 certificate SHA-256 digest:\s*([A-Fa-f0-9:]{64,95})'
        )
        if (-not $previousFingerprintMatch.Success) {
            throw 'Could not read the signer fingerprint from the existing release APK.'
        }
        $previousSignerFingerprint = $previousFingerprintMatch.Groups[1].Value -replace ':', ''
    }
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
    if ($previousSignerFingerprint -and $fingerprintHex -ine $previousSignerFingerprint) {
        throw 'The new APK signer differs from the existing release APK signer.'
    }
    $fingerprint = [regex]::Replace($fingerprintHex.ToUpperInvariant(), '..(?!$)', '$0:')

    $packageOutput = & $aapt dump badging $apk.FullName 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "Could not inspect APK package metadata: $packageOutput"
    }
    $packageMatch = [regex]::Match(($packageOutput -join "`n"), "^package: name='([^']+)'")
    $versionCodeMatch = [regex]::Match(($packageOutput -join "`n"), "versionCode='(\d+)'")
    $versionNameMatch = [regex]::Match(($packageOutput -join "`n"), "versionName='([^']+)'")
    if (-not $packageMatch.Success -or $packageMatch.Groups[1].Value -ne $applicationId) {
        throw "APK package ID did not match $applicationId."
    }
    if (-not $versionCodeMatch.Success -or [int]$versionCodeMatch.Groups[1].Value -ne $releaseVersionCode -or
        -not $versionNameMatch.Success -or $versionNameMatch.Groups[1].Value -ne $releaseVersionName) {
        throw 'APK version metadata does not match the TWA release manifest.'
    }

    $releaseDirectory = Join-Path $portalRoot 'release'
    New-Item -ItemType Directory -Path $releaseDirectory -Force | Out-Null
    $apkFileName = "kalitusi-staff-$releaseVersionName-$releaseVersionCode.apk"
    $apkOutputPath = Join-Path $releaseDirectory $apkFileName
    Copy-Item -Path $apk.FullName -Destination $apkOutputPath -Force

    $downloadsDirectory = Join-Path $portalRoot 'public\downloads'
    New-Item -ItemType Directory -Path $downloadsDirectory -Force | Out-Null
    $publicApkPath = Join-Path $downloadsDirectory $apkFileName
    Copy-Item -Path $apk.FullName -Destination $publicApkPath -Force
    $releaseInfo = [ordered]@{
        schemaVersion = 1
        enabled = -not $DisableAnnouncement
        versionName = $releaseVersionName
        versionCode = $releaseVersionCode
        apkUrl = "https://downloads.admin.kalitusi.com/app/$apkFileName"
        apkSha256 = (Get-FileHash -Path $publicApkPath -Algorithm SHA256).Hash.ToLowerInvariant()
        apkSizeBytes = [long](Get-Item -Path $publicApkPath).Length
        releaseNotes = $ReleaseNotes.Trim()
        releaseDate = [DateTime]::UtcNow.ToString('yyyy-MM-dd')
        mandatory = [bool]$Mandatory
        minimumSupportedVersionCode = $MinimumSupportedVersionCode
    }
    $releaseJson = $releaseInfo | ConvertTo-Json -Depth 4
    [System.IO.File]::WriteAllText(
        $versionManifestPath,
        $releaseJson + [Environment]::NewLine,
        (New-Object -TypeName System.Text.UTF8Encoding -ArgumentList $false)
    )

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
    Write-Output "Cloud release APK: $publicApkPath"
    Write-Output "Update manifest: $versionManifestPath"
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
