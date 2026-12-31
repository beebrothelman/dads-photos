# Dad's Photos

An Android app for the photos on one phone: clean up a day's photos or the whole library, tags, people, a timeline, stories,
remixes that make themselves, videos, and taking someone out of the background.

**Your photos stay yours.** This repository holds only the app's code. The app goes online for two things by itself: to look here for a newer
version of itself, and, if you connect it, to show and tidy the photos in your own OneDrive. Those go straight between Microsoft and
your phone. Clearing one moves it to OneDrive's recycle bin, where it stays for 30 days. Report a problem sends only your words and
the app's version, and only when you tap Send.

## Install it once
On the phone, open the [latest release](../../releases/latest), download `dads-photos.apk` and open it. The app then keeps itself up
to date: changes to the screens are there the next time it opens, and the rare bigger change comes over Wi-Fi. Android 11 or newer.

## Change it
Step by step, for someone who has never done this: [DAD.md](DAD.md).

Ask Claude: connect this repository and say what you'd like to be different. Raise `VERSION` and push to `main`: the app is built and
tried on a virtual phone, and if every check passes it's released and the phone updates itself, usually within a day. `CLAUDE.md` has
what Claude needs to know.
