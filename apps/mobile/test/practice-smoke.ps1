$ErrorActionPreference = 'Stop'
$adb = Join-Path $env:ANDROID_HOME 'platform-tools/adb.exe'
$hierarchy = [System.IO.Path]::GetTempFileName()
$remoteHierarchy = '/sdcard/bangla-mock-practice-ui.xml'

function Invoke-Adb {
  $ErrorActionPreference = 'Continue'
  & $adb @args 2>&1
  if ($LASTEXITCODE -ne 0) { throw "ADB failed: $args" }
}

function Read-Screen {
  $ErrorActionPreference = 'Continue'
  for ($attempt = 0; $attempt -lt 5; $attempt++) {
    $scan = & $adb shell uiautomator dump --compressed $remoteHierarchy 2>&1 | Out-String
    if ($LASTEXITCODE -eq 0 -and $scan -match 'dumped to') {
      Invoke-Adb pull $remoteHierarchy $hierarchy 2>&1 | Out-Null
      return [xml](Get-Content -LiteralPath $hierarchy -Raw -Encoding UTF8)
    }
    Start-Sleep -Milliseconds 300
  }
  throw 'Unable to read the emulator UI.'
}

function Find-Node($xpath, [switch]$Scroll) {
  for ($attempt = 0; $attempt -lt 8; $attempt++) {
    $tree = Read-Screen
    $node = $tree.SelectSingleNode("//node[$xpath]")
    if ($node) { return $node }
    if ($Scroll) {
      $pane = $tree.SelectSingleNode("//node[@scrollable='true']")
      if ($pane) {
        $bounds = [regex]::Matches($pane.bounds, '\d+')
        $x = [int](([int]$bounds[0].Value + [int]$bounds[2].Value) / 2)
        $top = [int]$bounds[1].Value + 95
        $bottom = [int]$bounds[3].Value - 95
        Invoke-Adb shell input swipe $x $bottom $x $top 360
      }
    }
    Start-Sleep -Milliseconds 400
  }
  $visible = ($tree.SelectNodes('//node[@text!=""]') | Select-Object -ExpandProperty text) -join ' | '
  throw "Missing $xpath. Visible: $visible"
}

function Tap-Node($node) {
  $bounds = [regex]::Matches($node.bounds, '\d+')
  $x = [int](([int]$bounds[0].Value + [int]$bounds[2].Value) / 2)
  $y = [int](([int]$bounds[1].Value + [int]$bounds[3].Value) / 2)
  Invoke-Adb shell input tap $x $y
  Start-Sleep -Milliseconds 450
}

function Tap-Text($label, [switch]$Scroll) {
  Tap-Node (Find-Node "@content-desc='$label' or @text='$label'" -Scroll:$Scroll)
}

function Tap-Id($id, [switch]$Scroll) {
  Tap-Node (Find-Node "@resource-id='$id'" -Scroll:$Scroll)
}

function Enter-Field($label, $value) {
  Tap-Node (Find-Node "@class='android.widget.EditText' and @content-desc='$label'")
  Invoke-Adb shell input text $value
  Invoke-Adb shell input keyevent 4
}

$size = (Invoke-Adb shell wm size | Out-String)
$originalOverride = [regex]::Match($size, 'Override size: (\d+x\d+)').Groups[1].Value
$height = [regex]::Match($size, 'Physical size: \d+x(\d+)').Groups[1].Value
$density = [int]([regex]::Matches((Invoke-Adb shell wm density | Out-String), 'density: (\d+)') | Select-Object -Last 1).Groups[1].Value
$font = (Invoke-Adb shell settings get system font_scale | Out-String).Trim()
$sizeChanged = $false
try {
  $entry = Find-Node "@resource-id='tab-index' or @content-desc='আগের অ্যাকাউন্টে প্রবেশ করুন'"
  if ($entry.'resource-id' -eq 'tab-index') {
    Tap-Node $entry
    Tap-Text 'অ্যাকাউন্ট'
    Tap-Text 'সাইন আউট' -Scroll
  }
  Tap-Text 'আগের অ্যাকাউন্টে প্রবেশ করুন'
  Enter-Field 'ইমেইল' 'learner@banglamock.test'
  Enter-Field 'পাসওয়ার্ড' 'BanglaMock-Local-2026'
  Tap-Text 'প্রবেশ করুন'
  Tap-Id 'tab-mocks'
  Find-Node "@text='৫ মিনিট · ৩ প্রশ্ন'" | Out-Null

  $sizeChanged = $true
  $width = [int](360 * $density / 160)
  Invoke-Adb shell wm size "${width}x$height"
  Invoke-Adb shell settings put system font_scale 1.5
  Invoke-Adb shell wm size | Write-Output
  Invoke-Adb shell settings get system font_scale | Write-Output
  Tap-Id 'tab-practice'
  Tap-Text 'গণিত অনুশীলন' -Scroll

  $longPromptShown = $false
  for ($question = 0; $question -lt 3; $question++) {
    $tree = Read-Screen
    if ($tree.SelectSingleNode("//node[starts-with(@text,'একটি পাঠাগারে')]")) { $longPromptShown = $true }
    Find-Node "@text='এখনো উত্তর দেননি'" -Scroll | Out-Null
    if ($question -lt 2) {
      Tap-Id "choice-$question" -Scroll
      Find-Node "(@text='নির্বাচিত') or (@resource-id='choice-$question' and @checked='true')" | Out-Null
      Tap-Text 'পরের প্রশ্ন' -Scroll
    }
  }
  if (!$longPromptShown) { throw 'The long Bangla question was not rendered at the top of a question screen.' }
  Invoke-Adb shell input keyevent 4
  Tap-Id 'tab-index'
  Tap-Text 'অনুশীলন চালিয়ে যান'
  Find-Node "@text='৩ / ৩ প্রশ্ন'" | Out-Null
  Find-Node "@text='২টি প্রশ্নের উত্তর দিয়েছেন'" -Scroll | Out-Null
  Tap-Text 'উত্তর জমা দিন' -Scroll
  Find-Node "@text='১ / ৩ সঠিক'" | Out-Null
  Find-Node "@text='সঠিক উত্তর দিয়েছেন'" -Scroll | Out-Null
  Find-Node "@text='পর্যালোচিত ব্যাখ্যা'" | Out-Null
  Find-Node "@text='ভুল উত্তর দিয়েছেন'" -Scroll | Out-Null
  Find-Node "@text='উত্তর দেননি'" -Scroll | Out-Null

  Invoke-Adb shell am force-stop host.exp.exponent
  Invoke-Adb shell am start -a android.intent.action.VIEW -d "'exp://127.0.0.1:8081?__expo_disable_onboarding=1&__expo_disable_fab=1&__expo_disable_auto_launch=1'" host.exp.exponent
  Tap-Id 'tab-progress'
  Find-Node "@text='১ / ২ সঠিক · ৫০%'" -Scroll | Out-Null
  Tap-Text 'গণিত অনুশীলন' -Scroll
  Find-Node "@text='১ / ৩ সঠিক'" | Out-Null
  Tap-Text 'ভুল ও বাদ দেওয়া প্রশ্ন আবার করুন' -Scroll
  Find-Node "@text='১ / ২ প্রশ্ন'" | Out-Null
  Write-Output 'Android practice passed: sign-in, mock catalog, 360 dp at 1.5x font, long Bangla prompt, back and resume, grading, force-stop and reopen, topic accuracy, and retry.'
} finally {
  if ($sizeChanged) {
    if ($originalOverride) { Invoke-Adb shell wm size $originalOverride }
    else { Invoke-Adb shell wm size reset }
    if ($font -eq 'null') { Invoke-Adb shell settings delete system font_scale | Out-Null }
    else { Invoke-Adb shell settings put system font_scale $font }
  }
  Remove-Item -LiteralPath $hierarchy
}
