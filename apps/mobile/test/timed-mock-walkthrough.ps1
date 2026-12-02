param(
  [string]$Recording = '.expo/timed-mock-android.mp4',
  [int]$MetroPort = 8081,
  [int]$FixtureMinutes = 2,
  [string]$AppId = 'host.exp.exponent',
  [string]$EvidenceDirectory = '',
  [int]$DemoReversePort = 0,
  [switch]$RestartWhileOffline,
  [string]$LearnerPassword = 'BanglaMock-Local-2026',
  [switch]$VerifyReplayOnly,
  [ValidateSet('Expiry', 'Manual')] [string]$Scenario = 'Expiry'
)

$ErrorActionPreference = 'Stop'
$adb = Join-Path $env:ANDROID_HOME 'platform-tools/adb.exe'
$hierarchy = [System.IO.Path]::GetTempFileName()
$remoteVideo = '/sdcard/timed-mock-walkthrough.mp4'
$expUrl = "'exp://127.0.0.1:${MetroPort}?__expo_disable_onboarding=1&__expo_disable_fab=1&__expo_disable_auto_launch=1'"
$uiDriver = @'
import sys
from pathlib import Path
import uiautomator2

device = uiautomator2.connect()
device.jsonrpc.setConfigurator({"waitForIdleTimeout": 0})
Path(sys.argv[1]).write_text(device.dump_hierarchy(compressed=True), encoding="utf-8")
'@

function Android {
  $ErrorActionPreference = 'Continue'
  & $adb @args 2>&1
  if ($LASTEXITCODE -ne 0) { throw "ADB failed: $args" }
}

function Read-Ui {
  $ErrorActionPreference = 'Continue'
  for ($try = 0; $try -lt 4; $try++) {
    $diagnostic = $uiDriver | & python - $hierarchy 2>&1 | Out-String
    if ($LASTEXITCODE -eq 0) {
      return [xml](Get-Content -LiteralPath $hierarchy -Raw -Encoding UTF8)
    }
    Start-Sleep -Milliseconds 250
  }
  throw "Could not read Android UI. $diagnostic"
}

function Find-Ui($selector, [switch]$Scroll, [int]$Tries = 8) {
  for ($try = 0; $try -lt $Tries; $try++) {
    $tree = Read-Ui
    $node = $tree.SelectSingleNode("//node[$selector]")
    if ($node) { return $node }
    if ($Scroll) {
      $pane = $tree.SelectSingleNode("//node[@scrollable='true']")
      if ($pane) {
        $b = [regex]::Matches($pane.bounds, '\d+')
        $x = [int](([int]$b[0].Value + [int]$b[2].Value) / 2)
        $from = [int]$b[3].Value - 100
        $to = [int]($from - ([int]$b[3].Value - [int]$b[1].Value) / 3)
        Android shell input swipe $x $from $x $to 420
      }
    }
    Start-Sleep -Milliseconds 250
  }
  $visible = ($tree.SelectNodes('//node[@text!=""]') | Select-Object -ExpandProperty text) -join ' | '
  throw "Missing $selector. Visible: $visible"
}

function Tap($node) {
  $b = [regex]::Matches($node.bounds, '\d+')
  Android shell input tap ([int](([int]$b[0].Value + [int]$b[2].Value) / 2)) ([int](([int]$b[1].Value + [int]$b[3].Value) / 2))
  Start-Sleep -Milliseconds 300
}

function Tap-Text($label, [switch]$Scroll) {
  Tap (Find-Ui "@content-desc='$label' or @text='$label'" -Scroll:$Scroll)
}

function Tap-Id($id, [switch]$Scroll) {
  Tap (Find-Ui "@resource-id='$id'" -Scroll:$Scroll)
}

function Enter-Field($label, $value) {
  Tap (Find-Ui "@class='android.widget.EditText' and @content-desc='$label'")
  Android shell input text $value
  Android shell input keyevent 4
}

function Capture($name) {
  if (!$EvidenceDirectory) { return }
  New-Item -ItemType Directory -Path $EvidenceDirectory -Force | Out-Null
  $remote = "/sdcard/prep-qa-$name.png"
  Android shell screencap -p $remote
  Android pull $remote (Join-Path $EvidenceDirectory "$name.png") | Out-Null
}

function Restore-Connection {
  if ($DemoReversePort) {
    Android reverse "tcp:$DemoReversePort" "tcp:$DemoReversePort" | Out-Null
  } else {
    if ($wifi -eq '1') { Android shell svc wifi enable } else { Android shell svc wifi disable }
    if ($data -eq '1') { Android shell svc data enable } else { Android shell svc data disable }
  }
}

function Resume-Mock {
  Android shell am force-stop $AppId
  if ($AppId -eq 'host.exp.exponent') {
    Android shell am start -a android.intent.action.VIEW -d $expUrl $AppId | Out-Null
  } else {
    Android shell am start -n "$AppId/.MainActivity" | Out-Null
  }
  Tap-Text 'মক চালিয়ে যান'
  Find-Ui "@text='২ / ৩ প্রশ্ন'" | Out-Null
}

$wifi = (Android shell settings get global wifi_on | Out-String).Trim()
$data = (Android shell settings get global mobile_data | Out-String).Trim()
$changedNetwork = $false
$recorder = $null
$recordingPid = $null
try {
  $entry = Find-Ui "@resource-id='tab-index' or @content-desc='আগের অ্যাকাউন্টে প্রবেশ করুন'"
  if ($entry.'resource-id' -eq 'tab-index') {
    Tap $entry
    $account = Find-Ui "@content-desc='অ্যাকাউন্ট' or @content-desc='আগের অ্যাকাউন্টে প্রবেশ করুন'"
    if ($account.'content-desc' -eq 'অ্যাকাউন্ট') {
      Tap $account
      Tap-Text 'সাইন আউট' -Scroll
    }
  }
  Tap-Text 'আগের অ্যাকাউন্টে প্রবেশ করুন'
  Enter-Field 'ইমেইল' 'learner@banglamock.test'
  Enter-Field 'পাসওয়ার্ড' $LearnerPassword
  Tap-Text 'প্রবেশ করুন'
  Find-Ui "@resource-id='tab-mocks'" | Out-Null

  if ($Recording) {
    $directory = Split-Path -Parent $Recording
    if ($directory) { New-Item -ItemType Directory -Path $directory -Force | Out-Null }
    $existing = (& $adb shell pidof screenrecord | Out-String).Trim()
    if ($existing) { throw 'The emulator already has an active screen recording.' }
    $recorder = Start-Process -FilePath $adb -ArgumentList @('shell', 'screenrecord', '--size', '720x1440', '--bit-rate', '700000', '--time-limit', '180', $remoteVideo) -WindowStyle Hidden -PassThru
    Start-Sleep -Milliseconds 700
    $recordingPid = (& $adb shell pidof screenrecord | Out-String).Trim()
    if ($recordingPid -notmatch '^\d+$') { throw 'The Android screen recorder did not start.' }
  }
  Tap-Id 'tab-mocks'
  Tap-Text 'গণিত প্রস্তুতি মক'
  Find-Ui "contains(@text,'সময়ের আগে') or contains(@text,'সময় শেষ হওয়ার আগে')" | Out-Null
  Tap-Text 'সময় ধরে মক শুরু করুন'
  $startedAt = Get-Date
  Find-Ui "@text='১ / ৩ প্রশ্ন'" | Out-Null
  Find-Ui "@text='পরের প্রশ্ন' or @content-desc='পরের প্রশ্ন'" | Out-Null
  Capture 'timed-mock'
  Tap-Id 'choice-0' -Scroll
  Find-Ui "@text='এই উত্তর সার্ভার নিশ্চিত করেছে'" | Out-Null
  Find-Ui "@text='১ / ৩ প্রশ্ন'" | Out-Null
  Find-Ui "contains(@content-desc,'সেকেন্ড')" | Out-Null
  Capture 'timed-mock-scrolled'
  Tap-Text 'পরের প্রশ্ন' -Scroll
  Find-Ui "@text='২ / ৩ প্রশ্ন'" | Out-Null

  $changedNetwork = $true
  if ($DemoReversePort) {
    Android reverse --remove "tcp:$DemoReversePort"
    # Removing the listener leaves an existing HTTP connection usable until the app closes it.
    Resume-Mock
  } else {
    Android shell svc wifi disable
    Android shell svc data disable
  }
  Tap-Id 'choice-1' -Scroll
  Tap-Id 'choice-0' -Scroll
  Find-Ui "@text='এই ফোনে সংরক্ষিত · ২টি পরিবর্তন অপেক্ষায়'" | Out-Null
  Capture 'timed-mock-offline'
  if ($RestartWhileOffline -or $Scenario -eq 'Expiry') {
    Resume-Mock
    Find-Ui "@text='এই ফোনে সংরক্ষিত · ২টি পরিবর্তন অপেক্ষায়'" | Out-Null
    Capture 'timed-mock-resumed'
  }
  if ($Scenario -eq 'Manual') {
    Restore-Connection
    Find-Ui "@text='সার্ভারে নিশ্চিত · ২টি প্রশ্ন'" -Tries 12 | Out-Null
    if ($VerifyReplayOnly) {
      Write-Output 'Two offline edits were queued and replayed before expiry. The server confirmed two questions.'
      return
    }
    Tap-Text 'মক জমা দিন' -Scroll
    Find-Ui "@text='মক জমা দেবেন?'" -Scroll | Out-Null
    Find-Ui "contains(@text,'১টি প্রশ্নের উত্তর বাকি।')" -Scroll | Out-Null
    Capture 'timed-mock-confirm'
    Tap-Text 'নিশ্চিত করে জমা দিন' -Scroll
    Find-Ui "@text='২ / ৩ সঠিক'" | Out-Null
    Capture 'timed-mock-result'
    Write-Output 'Timed mock Android manual submission passed: both offline edits replayed before expiry, the final choice was confirmed, the review scored it, and confirmation reported one omitted question.'
    return
  }
  for ($wait = [math]::Ceiling(60 * $FixtureMinutes - ((Get-Date) - $startedAt).TotalSeconds); $wait -gt 0; $wait -= 5) {
    Start-Sleep -Seconds ([math]::Min($wait, 5))
  }
  Find-Ui "contains(@text,'সময় শেষ। ফলাফল সার্ভার থেকে আসবে')" | Out-Null

  Restore-Connection
  Find-Ui "@text='১ / ৩ সঠিক'" -Tries 12 | Out-Null
  Capture 'timed-mock-expiry-result'
  Find-Ui "@text='উত্তরটি সময়ের পরে পৌঁছেছে। নম্বরে যোগ হয়নি।'" -Scroll | Out-Null
  Find-Ui "@text='এই ফোনে বেছে নিয়েছিলেন · ১০ টাকা'" | Out-Null
  Start-Sleep -Seconds 2
  Write-Output 'Timed mock Android walkthrough passed: scoring rule, confirmed answer, two offline edits, offline force-close and resume, expiry, reconnect, 1/3 result, and the unscored device choice.'
} finally {
  if ($changedNetwork) {
    Restore-Connection
  }
  if ($recorder) {
    if (!$recorder.HasExited -and $recordingPid -match '^\d+$') { Android shell kill -2 $recordingPid }
    if (!$recorder.WaitForExit(8000)) { throw 'The Android recording could not be finalized.' }
    Android pull $remoteVideo $Recording | Out-Null
  }
  Remove-Item -LiteralPath $hierarchy
}
