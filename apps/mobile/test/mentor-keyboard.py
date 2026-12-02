"""Check the latest synthetic mock result at 360 dp with 150% font scaling."""
from pathlib import Path
from time import sleep

import uiautomator2
from uiautomator2.exceptions import UiObjectNotFoundError

device = uiautomator2.connect()
device.jsonrpc.setConfigurator({"waitForIdleTimeout": 0})
width, height = device.window_size()
evidence = Path(".expo/ui-android-360")
evidence.mkdir(parents=True, exist_ok=True)


def find(label, *, scroll=0):
    for _ in range(18 if scroll else 10):
        for candidate in (device(description=label), device(text=label)):
            if not candidate.exists:
                continue
            try:
                bounds = candidate.info["visibleBounds"]
            except UiObjectNotFoundError:
                continue
            if bounds["bottom"] - bounds["top"] >= 45 and bounds["top"] + 35 < height * .91:
                return candidate
        if scroll:
            lower, upper = int(height * .76), int(height * .48)
            start, end = (lower, upper) if scroll > 0 else (upper, lower)
            device.swipe(width // 2, start, width // 2, end, .32)
        sleep(.24)
    raise AssertionError(f"Could not find {label!r}")


progress_tab = device(resourceId="tab-progress")
already_in_review = device(text="উত্তর পর্যালোচনা").exists
if not already_in_review:
    for _ in range(30):
        if progress_tab.exists:
            break
        sleep(.5)
    else:
        raise AssertionError("The signed-in learner tabs did not load.")
    progress_tab.click()
    find("গণিত প্রস্তুতি মক", scroll=True).click()

approved_explanation = "তিনটি সংখ্যার যোগফল ২১। ২১ ÷ ৩ = ৭।"
find("উত্তর নেই", scroll=-1 if already_in_review else 1).click()
find("শুরুর পাতায় ফিরুন", scroll=1)
find(approved_explanation)
mentor_button = "এই প্রশ্ন নিয়ে মেন্টরকে জিজ্ঞেস করুন"
for _ in range(3):
    sleep(.6)
    if not device(description=mentor_button).exists:
        break
    device(description=mentor_button).click()
field = find("এই প্রশ্ন নিয়ে আপনার জিজ্ঞাসা", scroll=1)
field.click()
device.shell("input text force%ssoft%sfallback")

for _ in range(16):
    focused = device(focused=True, className="android.widget.EditText")
    if focused.exists:
        info = focused.info
        bounds = info["visibleBounds"]
        screenshot = device.screenshot().convert("RGB")
        keyboard_top = None
        # The API 32 fixture's Gboard uses a lavender surface, distinct from the app's paper margin.
        for y in range(height // 2, int(height * .85)):
            red, green, blue = screenshot.getpixel((4, y))
            if blue > red and blue > green and min(red, green, blue) > 215:
                keyboard_top = y
                break
        if (keyboard_top and info.get("text") == "force soft fallback"
                and bounds["bottom"] - bounds["top"] >= 90 and bounds["bottom"] < keyboard_top):
            screenshot.save(evidence / "review-mentor-keyboard.png")
            break
    sleep(.25)
else:
    raise AssertionError("The mentor input is covered by the emulator's on-screen keyboard.")

device.press("back")
find("বাংলায় জিজ্ঞেস করুন", scroll=True).click()
find("অনুমোদিত ব্যাখ্যা", scroll=True)
find(approved_explanation)
find("মেন্টরকে আবার জিজ্ঞেস করুন", scroll=True)
device.screenshot(str(evidence / "review-mentor-fallback.png"))
print("360 dp / 150%: unanswered review, visible input with keyboard open, approved fallback, and retry passed")
