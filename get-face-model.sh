#!/bin/sh
# Fetches the face matching library (MIT, vladmandic/face-api) into the app's pages. Pinned, so every build is the same.
set -e
cd "$(dirname "$0")"; U=android/app/src/main/assets/ui; T=$(mktemp -d)
(cd "$T" && npm pack @vladmandic/face-api@1.7.15 >/dev/null 2>&1 && tar xzf ./*.tgz)
mkdir -p $U/model; cp "$T/package/dist/face-api.js" $U/; cp "$T"/package/model/face_recognition_model* $U/model/; cp "$T/package/LICENSE" $U/model/
[ -n "$1" ] && cp -r "$T/package/demo" "$1"; rm -rf "$T"
