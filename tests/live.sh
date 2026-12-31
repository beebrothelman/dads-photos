#!/bin/sh
# before.apk is the release he has now. It must find the newest release on GitHub and take it, whole or only its screens, with no taps.
P=media.cj.photos; V() { adb shell dumpsys package $P | grep -m1 versionCode | sed 's/.*versionCode=\([0-9]*\).*/\1/'; }
WANT=$(awk -F. '{print $1*10000+$2*100+$3}' VERSION)
adb wait-for-device; adb shell settings put global hide_error_dialogs 1; sleep 60; adb shell svc data disable; adb shell svc wifi enable; sleep 8
adb install before.apk; echo "installed $(V), waiting for $WANT"; adb shell appops set $P REQUEST_INSTALL_PACKAGES allow
for try in 1 2 3; do
  adb shell am force-stop $P; adb shell am start -W -n $P/.MainActivity >/dev/null
  for i in $(seq 1 40); do adb logcat -d -s DadsPhotos | grep -qE "is ready|are here" && break; sleep 4; done
  adb shell input keyevent 3; for i in $(seq 1 20); do [ "$(V)" = "$WANT" ] && break 2; adb logcat -d -s DadsPhotos | grep -q "screens $WANT are here" && { adb shell am force-stop $P; adb shell am start -W -n $P/.MainActivity >/dev/null; sleep 20; adb logcat -d -s DadsPhotos | grep -q "screens $WANT are good" && break 2; }; sleep 4; done
done
adb logcat -d -s DadsPhotos | grep -iE "update|screens" | tail -15
{ [ "$(V)" = "$WANT" ] || adb logcat -d -s DadsPhotos | grep -q "screens $WANT are good"; } && echo "PASS updated itself from GitHub to $WANT" || { echo "FAIL still $(V)"; exit 1; }
adb shell am start -W -n $P/.MainActivity | grep -i status; sleep 10; [ -n "$(adb shell pidof $P)" ] && echo "PASS opens" || { echo "FAIL doesn't open"; exit 1; }
