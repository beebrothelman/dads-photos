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
timeout 1700 python3 "$T/phone.py" out/shots
pkill -f onedrive.py; timeout 700 sh "$T/update.sh" > out/update.txt 2>&1
timeout 30 adb exec-out screencap -p > out/shots/99-after-update.png
timeout 30 adb logcat -d -b crash > out/crash.txt
timeout 60 adb logcat -d | grep -iE 'DadsPhotos|AndroidRuntime|DEBUG  |Transformer|media.cj.photos|PackageInstaller|datatransport|chromium|lowmemory' | tail -500 > out/log.txt
pkill -f "http.server 8099"        # anything left running keeps the whole test from ending
exit 0
