# Working on Dad's Photos

One person uses this app, on his own phone, for photos he can't replace. He installed it once and it updates itself, so a mistake here
reaches him without anyone looking. Be careful, keep words plain, and explain what you changed in a sentence or two.

## Never
- Change `applicationId` (`media.cj.photos`), the signing key (the secret `DAD_PHOTO_APP_KEY`) or the key alias. A phone refuses updates signed
  with another key, and he would lose his names, tags and stories by reinstalling.
- Break or remove `Update.java`, its daily job, or the address in `BuildConfig.HOME`. It's the only way to reach his phone. If the
  repository moves, GitHub forwards the old address as long as nobody creates a new repository under the old name.
- Delete photos without a tap on a button that says so, or anything but Android's own trash. Originals are never edited.
- Send photos, faces, tags or stories anywhere, put any in this repository, or put a password or key in the code. The repository and
  the app file are public.
- Release past a failed check, or weaken a check to get past it.

## Shipping
Raise `VERSION` (the last number for a fix), push to `main`. `.github/workflows/release.yml` builds, runs `tests/phone.py` and
`tests/update.sh` on a virtual phone, and publishes only if everything passes (about 25 minutes). Then `tests/live.sh` checks that the release before it really updates itself from GitHub. A bad release can't be taken back
from his phone: fix it and ship a higher version.

## Where things are
- `android/app/src/main/java/media/cj/photos`: `MainActivity` (the screen, and `Phone`, what the pages can ask for), `Pics` (reading
  photos), `Look` (faces, topics, sharpness, on the phone; answers in `look.db`), `Film` (videos), `Update`.
- `android/app/src/main/assets/ui`: the screens (`app.js`), remixes (`remix.js`), the eraser (`erase.js`). Face matching is
  `@vladmandic/face-api` (MIT), fetched by `get-face-model.sh`.
- What he adds (names, tags, years, stories) is in the app's private `mine.json`. When its shape changes, old files must still open:
  `fresh()` in `app.js` fills in what's missing.
- `RAW` is every photo, `ALL` is what may be shown: people and photos he hid are left out everywhere but Organize > Hidden.
- Remixes ask nothing of him, on purpose. The big clean-up only clears what's on the page he's looking at.
- Test photos are made from the face library's own samples by `tests/make_photos.py`. Never use real family photos.
