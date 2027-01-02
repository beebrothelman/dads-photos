#!/bin/sh
# Run from the folder that holds out/, test-build/ and photos/. Copies the test photos to the virtual phone (its storage takes a
# while to settle), installs the app, drives it with phone.py, then has it update itself with update.sh.
T=$(dirname "$0")
adb wait-for-device; adb shell settings put global hide_error_dialogs 1; sleep 100
for i in 1 2 3 4 5 6; do adb push photos/DCIM photos/Pictures photos/Download /sdcard/ && break; sleep 10; done
adb shell content call --method scan_volume --uri content://media --arg external_primary; sleep 5
adb install -r test-build/test.apk
pkill -f onedrive.py; python3 "$T/onedrive.py" photos > out/onedrive.txt 2>&1 < /dev/null &
sleep 3
rm -f out/update.txt out/shots/result.txt
timeout 1700 python3 "$T/phone.py" out/shots
if grep -q "^ALL PASSED" out/shots/result.txt; then pkill -f onedrive.py; timeout 1700 sh "$T/update.sh" > out/update.txt 2>&1
else      # it has failed already, so say why and don't spend another quarter of an hour
  echo "--- can the phone reach this machine?"; timeout 20 adb shell ping -c 2 -W 3 10.0.2.2 | tail -3; timeout 20 adb shell "echo | nc -w 3 10.0.2.2 8098 && echo port open || echo port closed"; curl -s -m 5 http://localhost:8098/test | tail -c 300
  echo "--- the app's own log"; timeout 30 adb logcat -d -s DadsPhotos | tail -60; pkill -f onedrive.py
fi
timeout 30 adb exec-out screencap -p > out/shots/99-after-update.png
timeout 30 adb logcat -d -b crash > out/crash.txt
timeout 60 adb logcat -d | grep -iE 'DadsPhotos|AndroidRuntime|DEBUG  |Transformer|media.cj.photos|PackageInstaller|datatransport|chromium|lowmemory' | tail -500 > out/log.txt
pkill -f slow.py        # anything left running keeps the whole test from ending
exit 0
