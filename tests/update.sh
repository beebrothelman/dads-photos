#!/bin/sh
# The app must update itself, silently, and keep what's in it, over a connection that's slow and keeps dropping (slow.py). A newer
# build waits on this machine. Twice: with the app left open until it's all here, and with the app closed and ended half-way.
P=media.cj.photos; V() { adb shell dumpsys package $P | grep -m1 versionCode | sed 's/.*versionCode=\([0-9]*\).*/\1/'; }
T=$(cd "$(dirname "$0")" && pwd)
open() { adb shell am start -W -n $P/.MainActivity >/dev/null; }
count() { curl -s http://localhost:8099/count; }
half() { adb shell run-as $P ls -l files 2>/dev/null | awk '/update-.*part/ {print $5}'; }
mkdir -p serve; cp test-build/next.apk serve/dads-photos.apk; S=$(sha256sum serve/dads-photos.apk | cut -d' ' -f1); SIZE=$(wc -c < serve/dads-photos.apk); A=$(V); B=$((A + 1))
echo "{\"code\": $B, \"version\": \"next\", \"apk\": \"dads-photos.apk\", \"sha256\": \"$S\"}" > serve/version.json
(cd serve && python3 "$T/slow.py" >serve.log 2>&1 &) ; sleep 2; echo "the app file is $SIZE bytes"
adb shell svc data disable; adb shell svc wifi enable; sleep 5; adb shell appops set $P REQUEST_INSTALL_PACKAGES allow; BEFORE=$(adb shell run-as $P md5sum files/mine.json)
adb logcat -c; adb shell am force-stop $P; open; for i in $(seq 1 45); do adb logcat -d -s DadsPhotos | grep -q "is ready" && break; sleep 4; done
C=$(count); echo "$C"; eval "$C"; [ "$on" -ge 2 ] && [ "$sent" -lt $((SIZE * 12 / 10)) ] && echo "PASS carries on when the connection drops" || echo "FAIL starts over when the connection drops"
[ "$(V)" = "$A" ] && echo "PASS doesn't interrupt" || echo "FAIL installed while in use"
adb shell input keyevent 3; for i in $(seq 1 30); do [ "$(V)" = "$B" ] && break; sleep 4; done
[ "$(V)" = "$B" ] && echo "PASS updated itself, $A to $B, no tap" || echo "FAIL still $(V)"
[ "$(adb shell run-as $P md5sum files/mine.json)" = "$BEFORE" ] && echo "PASS names, tags and stories kept" || echo "FAIL data changed"

# Back to the older one. He opens the app for a moment, closes it, and Android ends it. It has to arrive without the app being opened again.
adb install -r -d test-build/test.apk; adb shell appops set $P REQUEST_INSTALL_PACKAGES allow; adb shell run-as $P rm -f files/update.apk; echo "back to $(V)"; adb logcat -c; count >/dev/null; open
for i in $(seq 1 40); do H=$(half); [ "${H:-0}" -gt 4000000 ] && break; sleep 1; done
adb shell input keyevent 3; sleep 1; adb shell am kill $P; sleep 1; [ -z "$(adb shell pidof $P)" ] || adb shell run-as $P kill -9 "$(adb shell pidof $P)"; sleep 2; echo "ended with $(half) bytes, version $(V), process '$(adb shell pidof $P)'"
adb shell dumpsys jobscheduler $P | grep -E "^ +JOB #" | head -5
[ "$(V)" = "$A" ] && [ "$(half)" -lt "$SIZE" ] && echo "PASS ended half-way" || echo "FAIL the test itself: it wasn't half-way"
for i in $(seq 1 60); do [ "$(V)" = "$B" ] && break; adb shell cmd jobscheduler run -f $P 2 >/dev/null 2>&1; sleep 5; done
C=$(count); echo "$C"; eval "$C"; [ "$(V)" = "$B" ] && [ "$fresh" -le 1 ] && echo "PASS finished by itself while closed" || echo "FAIL not finished while closed, still $(V)"
[ "$(adb shell run-as $P md5sum files/mine.json)" = "$BEFORE" ] && echo "PASS names, tags and stories still kept" || echo "FAIL data changed the second time"
adb shell am start -W -n $P/.MainActivity | grep -i status; sleep 10; [ -n "$(adb shell pidof $P)" ] && echo "PASS opens after the update" || echo "FAIL doesn't open"
adb shell dumpsys jobscheduler $P | grep -qE "JOB #[^ ]*/3:" && echo "PASS the daily check is planned" || { echo "FAIL no daily check"; adb shell dumpsys jobscheduler $P | grep "JOB #"; }
# He taps Update instead, more than once, and says yes in Android's own box.
adb install -r -d test-build/test.apk; adb shell appops set $P REQUEST_INSTALL_PACKAGES allow; adb shell run-as $P rm -f files/update.apk; echo "back to $(V)"; adb logcat -c; open
for i in $(seq 1 45); do adb logcat -d -s DadsPhotos | grep -q "is ready" && break; sleep 4; done
python3 "$T/tap_update.py" && echo "PASS says it's going, and Android asks" || echo "FAIL Android never asked"
for i in $(seq 1 20); do [ "$(V)" = "$B" ] && break; sleep 3; done
[ "$(V)" = "$B" ] && echo "PASS updated by the button, tapped three times" || echo "FAIL the button did nothing, still $(V)"
# A bad download must never go in.
echo "{\"code\": $((B + 1)), \"version\": \"bad\", \"sha256\": \"0000\"}" > serve/version.json; adb shell am force-stop $P; adb shell am start -W -n $P/.MainActivity >/dev/null; for i in $(seq 1 45); do adb logcat -d -s DadsPhotos | grep -q "didn't match" && break; sleep 4; done; adb shell input keyevent 3; sleep 15
[ "$(V)" = "$B" ] && adb logcat -d -s DadsPhotos | grep -q "didn't match" && echo "PASS refuses a damaged download" || echo "FAIL damaged download"
# Only the screens changed: they come on their own, and nothing is installed.
said() { for i in $(seq 1 "$2"); do adb logcat -d -s DadsPhotos | grep -q "$1" && return 0; sleep 3; done; return 1; }
serve() { cp "$2.zip" serve/screens.zip; echo "{\"code\": $1, \"version\": \"s$1\", \"sha256\": \"0000\", \"screens\": {\"file\": \"screens.zip\", \"needs\": $A, \"signature\": \"$(cat "$3.sig")\"}}" > serve/version.json; }
again() { adb shell am force-stop $P; open; }
G=$((B + 2)); serve $G out/screens out/screens; adb logcat -c; again; said "screens $G are here" 20; again
said "screens $G are good" 20 && [ "$(V)" = "$B" ] && echo "PASS new screens, nothing installed" || echo "FAIL new screens"
serve $((G + 1)) test-build/broken test-build/broken; adb logcat -c; again; said "screens $((G + 1)) are here" 20; again
said "screens $((G + 1)) didn't start, so $G again" 40 && said "screens $G started" 10 && echo "PASS screens that don't start are taken back" || echo "FAIL broken screens"
serve $((G + 2)) test-build/broken out/screens; adb logcat -c; again; said "aren't signed" 20 && ! adb logcat -d -s DadsPhotos | grep -q "screens $((G + 2)) are here" && echo "PASS refuses screens signed by anyone else" || echo "FAIL signature"
adb logcat -d -s DadsPhotos | grep -iE "update|screens" | tail -60
