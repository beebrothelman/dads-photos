# Working on Dad's Photos

One person uses this app, on his own phone, for photos he can't replace. He installed it once and it updates itself, so a mistake here
reaches him without anyone looking. Be careful, keep words plain, and explain what you changed in a sentence or two.

## Never
- Change `applicationId` (`media.cj.photos`), the signing key (the secret `DAD_PHOTO_APP_KEY`) or the key alias. A phone refuses updates signed
  with another key, and he would lose his names, tags and stories by reinstalling.
- Break or remove `Update.java`, its daily job, or the address in `BuildConfig.HOME`. It's the only way to reach his phone. A tap on Update must open Android's own box (`byHand()`). If the
  repository moves, GitHub forwards the old address as long as nobody creates a new repository under the old name.
- Delete photos without a tap on a button that says so, or into anything but Android's own trash and OneDrive's own recycle bin (a plain
  `DELETE`; never `permanentDelete`). Originals are never edited, and nothing is uploaded to OneDrive.
- Send photos, faces, tags or stories anywhere (his OneDrive photos come straight from Microsoft to his phone, and that's all), put any in this repository, or put a password or key in the code. The repository and
  the app file are public.
- Release past a failed check, or weaken a check to get past it.

## Shipping
Two kinds of change, worked out by `tools/needs.sh`. **Only the four screen files** (`index.html`, `app.js`, `remix.js`, `erase.js`): they reach him as
`screens.zip`, signed with the app's key, and are there the next time he opens the app; nothing is installed (`Screens.java`). **Anything else under
`android/`**: the whole app is installed again, which is slow and which he finds confusing. So make changes in the screens when you can, and don't touch
the Java for something they can do. Screens may run in an older app: before using something new on `Phone`, check it's there, as `app.js` does with `Phone.started`.

Raise `VERSION` (the last number for a fix), push to `main`. `.github/workflows/release.yml` builds, runs `tests/phone.py` and
`tests/update.sh` on a virtual phone, and publishes only if everything passes (about 25 minutes). Then `tests/live.sh` checks that the release before it really updates itself from GitHub. A bad release can't be taken back
from his phone: fix it and ship a higher version.

If this session can't push to `main`, push a branch, open a pull request, and merge it once its checks pass and he has said to release. The merge ships it.

## Who's asking
Jason and his dad both work on this, each with his own Claude, and so may Jason's bug fixer. Start with `git pull`, and read the last few commits.
If it's his dad, or you can't tell: he isn't a programmer and wants it short. Ask at most one question at a time, in plain words, with no code, file
names or git terms. Show him a picture of the screen when the look changes. Do the committing, version and release yourself once he says yes, then
tell him the version number to look for at the bottom of Home. His setup steps are in `DAD.md`. Everything under Never holds whoever asks. If he
wants something on that list, explain why not, and suggest he talks to Jason.

## Where things are
- `android/app/src/main/java/media/cj/photos`: `MainActivity` (the screen, and `Phone`, what the pages can ask for), `Pics` (reading
  photos), `Look` (faces, topics, sharpness, on the phone; answers in `look.db`), `Film` (videos), `Update`,
  `Judge` (what a photo is of and how good it looks), `Cloud` (his own OneDrive: sign-in in the browser, the list in `cloud.db`, small pictures, the recycle bin).
- `android/app/src/main/assets/ui`: the screens (`app.js`), remixes (`remix.js`), the eraser (`erase.js`). Face matching is
  `@vladmandic/face-api` (MIT), fetched by `get-face-model.sh`.
- What he adds (names, tags, years, stories) is in the app's private `mine.json`. When its shape changes, old files must still open:
  `fresh()` in `app.js` fills in what's missing.
- Similar shots, within five minutes of each other (`like()` in `app.js`). Same view: `Same.java` counts matching spots, 30 or more
  (`ENOUGH`); change it only with `tests/same.py` passing. Same subject from another side: `Judge.java` compares what the photos are of, 0 to
  100; 70 within a minute, 75 after, 80 with faces, and 62 to the group's first photo. The people must match too. In a report's `pairs`:
  time, seconds apart, fingerprint difference / spots, subject.
- Which one is kept: `score()` in `app.js`, out of 100. Sharpness and light are measured, faces come from ML Kit, and Picture is a model
  trained on people's ratings. Models and where they came from: `assets/models/README.md`.
- The clean-up has one rule, the same for a day and for everything (Jason found it confusing twice, Dec 31 2026): a red bin will be deleted, a
  tick stays, and a tap opens the photo full screen (`full()`) with Delete and Keep, and the ones like it in a strip. One page (`walls()`): what goes
  first, what stays below, one button that says how many (`goBar()`). Every photo that goes must be on the page. The word is Delete, never Clear.
  No second way to choose, no extra screens.
- What he changes there is kept as he makes it (`keepPicks()`, `M.picks`) and told after a pause, finished or not (`unfinished()`): on Jan 1 2027 a day of his
  feedback was lost because it waited for the Delete button. Once he has cleaned up it's noted for good, with his reason if he gave one (`noteChoices()`). He's asked why both when he deletes one the app would keep and when he keeps one it would delete. `learned()` works out small,
  capped nudges to the weights and to how alike is alike. Notes hold scores and his words, never which photo. They go to C&J Media too:
  read them with its connector's `photo_choices` before changing `score()` or `like()`, and look for ten or more that agree.
- Report a problem (`Desk.java`): once Jason's one-time link has been opened on the phone, the words go to his C&J Media, whose fixer
  answers in the app (`server/photos_api.py` and `BUG-REPORTS.md` in his private repo z440-apps). The address and the phone's key come from
  that link; keep both out of this repository. Words only: a picture goes only by the phone's share list, which he sends himself.
- OneDrive photos have ids below zero, made from their OneDrive id so they never change. A photo that's on the phone and in OneDrive shows
  once; `p.two` is the OneDrive one, and clearing the phone's clears that too unless he turned it off (`M.both`).
- The Microsoft registration (`Cloud.CLIENT`) belongs to Jason's Microsoft account. The id is public by design; there is no secret.
- `Screens.java`: new screens are on trial until the page calls `Phone.started()`. If it doesn't within 45 seconds on screen, the last good ones come back.
- `RAW` is every photo, `ALL` is what may be shown: people and photos he hid are left out everywhere but Organize > Hidden.
- Remixes ask nothing of him, on purpose. The big clean-up only clears what's on the page he's looking at.
- Test photos are made from the face library's own samples by `tests/make_photos.py`. Never use real family photos. `tests/onedrive.py` stands in for
  Microsoft; tests never use a real account.
