"""Exercise the mentor UI against PREP_ANDROID_MENTOR_FIXTURE on one emulator."""

import time

import uiautomator2


device = uiautomator2.connect()
device.jsonrpc.setConfigurator({"waitForIdleTimeout": 0})
width, height = device.window_size()


def visible(label, scroll=False):
    node = device(text=label)
    for attempt in range(14):
        if node.exists:
            return node
        if scroll and attempt >= 3:
            device.swipe(width / 2, height * 0.81, width / 2, height * 0.51, 0.3)
        time.sleep(0.4)
    raise AssertionError(f"Could not find {label!r}")


def tap(label, scroll=False):
    visible(label, scroll).click()
    time.sleep(0.25)


def tab(name):
    device(resourceId=f"tab-{name}").click(timeout=12)


signed_out = device(text="আগের অ্যাকাউন্টে প্রবেশ করুন")
signed_in = device(resourceId="tab-index")
for _ in range(45):
    if signed_out.exists or signed_in.exists:
        break
    time.sleep(0.4)
if signed_in.exists:
    tab("index")
    account = device(text="অ্যাকাউন্ট")
    if account.wait(timeout=3):
        account.click()
        tap("সাইন আউট", scroll=True)
tap("আগের অ্যাকাউন্টে প্রবেশ করুন")
for label, value in [("ইমেইল", "learner@banglamock.test"), ("পাসওয়ার্ড", "BanglaMock-Local-2026")]:
    device(className="android.widget.EditText", description=label).click(timeout=8)
    device.shell(["input", "text", value])
    device.press("back")
tap("প্রবেশ করুন")

tab("practice")
tap("গণিত")
device(resourceId="choice-0").click(timeout=8)
tap("উত্তর জমা দিন", scroll=True)
visible("ফলাফল ও ব্যাখ্যা")
tap("এই প্রশ্ন নিয়ে মেন্টরকে জিজ্ঞেস করুন", scroll=True)
follow_up = device(className="android.widget.EditText", description="এই প্রশ্ন নিয়ে আপনার জিজ্ঞাসা")


def enter_follow_up(text):
    for _ in range(6):
        if follow_up.exists:
            break
        device.swipe(width / 2, height * 0.40, width / 2, height * 0.72, 0.3)
    follow_up.set_text(text, timeout=4)
    device.press("back")
    time.sleep(0.3)


enter_follow_up("Why does this step work?")
tap("Banglish-এ জিজ্ঞেস করুন", scroll=True)
visible("Ei dhapta approved solution theke dekhun.", scroll=True)
enter_follow_up("force soft fallback")
tap("বাংলায় জিজ্ঞেস করুন", scroll=True)
visible("অনুমোদিত ব্যাখ্যা", scroll=True)
visible("মেন্টরকে আবার জিজ্ঞেস করুন", scroll=True)

device.press("back")
tab("mocks")
tap("গণিত প্রস্তুতি মক")
tap("সময় ধরে মক শুরু করুন")
tap("মক জমা দিন", scroll=True)
tap("নিশ্চিত করে জমা দিন", scroll=True)
visible("ফলাফল ও ব্যাখ্যা")
tap("এই প্রশ্ন নিয়ে মেন্টরকে জিজ্ঞেস করুন", scroll=True)
tap("বাংলায় জিজ্ঞেস করুন", scroll=True)
visible("পর্যালোচনার ধাপটি দেখুন।", scroll=True)
print("Mentor Android smoke passed: practice follow-up, Banglish answer, approved fallback and retry, and completed mock Bangla answer.")
