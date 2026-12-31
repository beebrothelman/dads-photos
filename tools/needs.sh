#!/bin/sh
# Which installed version can take the newest screens on their own? The one from the last release that changed anything else in the
# app. Prints that version's number. Everything under android/ counts, apart from the four files that Screens.java can replace.
code() { echo "$1" | sed 's/^v//' | awk -F. '{print $1*10000+$2*100+$3}'; }
FIRST=504          # Screens.java came with 0.5.4
now=$(code "$(cat VERSION)"); need=$now
for t in $(git tag --list 'v*' --sort=-v:refname); do
  c=$(code "$t"); [ "$c" -ge "$FIRST" ] && [ "$c" -lt "$now" ] || continue
  U=android/app/src/main/assets/ui
  git diff --quiet "$t" HEAD -- android get-face-model.sh ":!$U/index.html" ":!$U/app.js" ":!$U/remix.js" ":!$U/erase.js" || break
  need=$c
done
echo "$need"
