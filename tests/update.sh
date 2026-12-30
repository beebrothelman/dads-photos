#!/bin/sh
# The app must update itself, silently, and keep what's in it. A newer build waits on this machine; the app finds it, and it
# goes in after the app leaves the screen.
P=media.cj.photos; V() { adb shell dumpsys package $P | grep -m1 versionCode | sed 's/.*versionCode=\([0-9]*\).*/\1/'; }
mkdir -p serve; cp test-build/next.apk serve/dads-photos.apk; S=$(sha256sum serve/dads-photos.apk | cut -d' ' -f1); A=$(V); B=$((A + 1))
echo "{\"code\": $B, \"version\": \"next\", \"sha256\": \"$S\"}" > serve/version.json
(cd serve && python3 -m http.server 8099 >serve.log 2>&1 &) ; sleep 2
adb shell svc data disable; adb shell svc wifi enable; sleep 5; adb shell appops set $P REQUEST_INSTALL_PACKAGES allow; BEFORE=$(adb shell run-as $P md5sum files/mine.json)
adb shell am force-stop $P; adb shell am start -W -n $P/.MainActivity; for i in $(seq 1 30); do adb logcat -d -s DadsPhotos | grep -q "is ready" && break; sleep 4; done
echo "still $(V) while it's on screen"; [ "$(V)" = "$A" ] && echo "PASS doesn't interrupt" || echo "FAIL installed while in use"
adb shell input keyevent 3; for i in $(seq 1 30); do [ "$(V)" = "$B" ] && break; sleep 4; done
[ "$(V)" = "$B" ] && echo "PASS updated itself, $A to $B, no tap" || echo "FAIL still $(V)"
[ "$(adb shell run-as $P md5sum files/mine.json)" = "$BEFORE" ] && echo "PASS names, tags and stories kept" || echo "FAIL data changed"
adb shell am start -W -n $P/.MainActivity | grep -i status; sleep 10; [ -n "$(adb shell pidof $P)" ] && echo "PASS opens after the update" || echo "FAIL doesn't open"
# A bad download must never go in.
echo "{\"code\": $((B + 1)), \"version\": \"bad\", \"sha256\": \"0000\"}" > serve/version.json; adb shell am force-stop $P; adb shell am start -W -n $P/.MainActivity >/dev/null; sleep 40; adb shell input keyevent 3; sleep 15
[ "$(V)" = "$B" ] && adb logcat -d -s DadsPhotos | grep -q "didn't match" && echo "PASS refuses a damaged download" || echo "FAIL damaged download"
adb logcat -d -s DadsPhotos | grep -i update | tail -12
