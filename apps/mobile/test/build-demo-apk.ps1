param([string]$Architectures = 'x86_64,arm64-v8a', [int]$Workers = 1)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot/../../..").Path
if (!$env:JAVA_HOME -or !$env:ANDROID_HOME) { throw 'Set JAVA_HOME (JDK 17) and ANDROID_HOME first.' }
$env:APP_ENV = 'local'
$env:PREP_DEMO_APK = '1'
$env:EXPO_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54331'
$env:EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'local-publishable-integration-test'
$env:EXPO_PUBLIC_API_URL = 'http://127.0.0.1:54332'
$env:EXPO_PUBLIC_SITE_URL = 'http://127.0.0.1:54332'

Push-Location "$root/apps/mobile"
try {
  node ../../node_modules/expo/bin/cli prebuild --platform android --no-install
  if ($LASTEXITCODE -ne 0) { throw 'Expo prebuild failed.' }
  Push-Location android
  try {
    .\gradlew.bat :app:assembleDebug "-PreactNativeArchitectures=$Architectures" "--max-workers=$Workers" --init-script ../test/gradle-memory.init.gradle --init-script ../test/gradle-bundled-debug.init.gradle
    if ($LASTEXITCODE -ne 0) { throw 'The local APK build failed.' }
  } finally { Pop-Location }
  New-Item -ItemType Directory -Path "$root/.expo/release" -Force | Out-Null
  $apk = "$root/.expo/release/bangla-mock-prep-demo.apk"
  Copy-Item -LiteralPath 'android/app/build/outputs/apk/debug/app-debug.apk' -Destination $apk
  Get-FileHash -Algorithm SHA256 -LiteralPath $apk
} finally { Pop-Location }
