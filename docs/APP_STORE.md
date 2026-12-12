# Shipping Tourline to the App Store

Tourline is a web app (`src/`, built to `dist/`) wrapped in a native iPhone shell with Capacitor 9
(`ios/`). Purchases use StoreKit 2 through Tourline's own plugin
(`ios/App/App/TourlineStorePlugin.swift`). In the claude.ai page and any browser, purchases run in
**test mode**: nothing is charged and every purchase screen says so.

## What you need

- A Mac with Xcode 16 or later, and Node 24 or later (Capacitor 9 needs it).
- A paid Apple Developer Program membership, with the Paid Apps agreement, tax and banking
  completed in App Store Connect (without them, in-app purchases never load).

## Build and run

```bash
npm install
node scripts/build.mjs
npx cap sync ios
npx cap open ios
```

In Xcode:

1. Select the **App** target, then **Signing & Capabilities**. Choose your team. Change the bundle
   identifier if you like (it is `app.tourline.golf`; it must match App Store Connect).
2. Add the **In-App Purchase** capability.
3. Product, Scheme, Edit Scheme, Run, Options: check **StoreKit Configuration** is set to
   `Tourline.storekit`. With it, purchases work in the simulator and on a device without App Store
   Connect, using Xcode's test store.
4. Run on a real iPhone to test the camera and 240 fps video import.

Run `node scripts/build.mjs` and `npx cap sync ios` again after every change to `src/`.

## Products to create in App Store Connect

Create these with exactly these product IDs (they are in `src/store/catalog.js` and
`ios/App/App/Tourline.storekit`).

| Product ID | Type | Price | Notes |
| --- | --- | --- | --- |
| `tourline.lesson` | Consumable | $4.99 | One lesson |
| `tourline.lesson.indepth` | Consumable | $9.99 | One in-depth lesson |
| `tourline.lesson.upgrade` | Consumable | $4.99 | Upgrades a bought lesson to in-depth |
| `tourline.member.monthly` | Auto-renewable, 1 month | $14.99 | Group "Tourline", level 2 |
| `tourline.member.yearly` | Auto-renewable, 1 year | $99.00 | Level 2, introductory offer: free, 1 week |
| `tourline.pro.monthly` | Auto-renewable, 1 month | $29.99 | Level 1 |
| `tourline.pro.yearly` | Auto-renewable, 1 year | $199.00 | Level 1, introductory offer: free, 1 week |

All four subscriptions go in **one** subscription group, so a golfer can move between Member and Pro
and is never billed for both. Pro is level 1 (the highest).

## What is unlocked by what

- Every upload: a free **swing snapshot** (score and headline fix; 3D replay when both angles were filmed).
- The first lesson: a free **in-depth lesson**.
- **Lesson** ($4.99): the 1 to 3 fixes that matter most, a drill each, a short coach's note.
- **In-depth lesson** ($9.99): all ten positions against tour players, Tiger Woods (2000) and
  Adam Scott, every measurement and motion chart, the full briefing, a 2-week plan and one free
  re-check within 14 days.
- **Member**: 4 lessons per calendar month, progress tracking.
- **Pro**: unlimited in-depth lessons, the putting lab (overhead camera) and launch-monitor data.

## Before you submit

- **Coach briefing.** Inside claude.ai the written briefing comes from Claude through the page.
  In the iPhone app there is no Claude connection, so the briefing falls back to Tourline's own
  rule-based briefing. To use Claude in the app, add a small server of your own that holds an
  Anthropic API key and calls the Messages API, and point `src/coach/briefing.js` at it. Never put
  an API key in the app.
- **Privacy policy and terms.** App Store Connect needs a public URL for the privacy policy, and
  auto-renewing subscriptions need a link to the terms (Apple's standard EULA is fine). The text is
  in the app (Terms of Use, Privacy Policy); host the same text on a web page you control. Have a
  lawyer read both: they are a starting point, not legal advice.
- **App Privacy answers** (App Store Connect): video stays on the device. Purchases: Apple handles
  them. If you add a Claude server, "Other user content" (key frames) is sent for app
  functionality and is not linked to identity or used for tracking. No tracking, no ads.
- **App icon and launch image**: `ios/App/App/Assets.xcassets` still holds Capacitor's placeholder (a blue
  cross on white). Replace AppIcon-512@2x.png (1024 px, no transparency) and the three splash PNGs with
  Lowpoint art before submitting.
- **Screenshots**: 6.9" and 6.5" iPhone. Good candidates: two or three scenes of the first-run story
  ("Your swing.", "You vs. Tiger.", "1 to 3 fixes."), the greeting home, the score reveal, the 3D
  view at the top of the swing, the 2-week plan.
- **Review notes**: explain that the analysis needs a slow-motion golf video, and attach one or two
  short sample clips (your own footage, filmed face on and down the line) in the review
  attachments, so the reviewer can complete a full lesson. Mention that the first lesson is free.
- **Device testing**: check video import from Photos at 240 fps on a real iPhone. The web build was
  tested in desktop Chromium; WebKit's video decoding and WebGL need checking on the device.

## Third-party code and fonts

Check each licence before you ship; keep their notices with the app (an Acknowledgements page or the
App Store description's support URL is enough).

- **GSAP** (animation): free for commercial use under GreenSock's Standard "No Charge" License. It may
  not be used in a product that competes with Webflow's visual animation builder; Tourline does not.
- **three.js** (3D view): MIT. **MediaPipe Tasks Vision** (pose tracking): Apache 2.0.
- **Fonts**: Inter, Instrument Serif and IBM Plex Mono, all SIL Open Font License 1.1. They ship inside the
  app, so no font service is called.
- **Demo swing motion** (home screen): CMU Graphics Lab Motion Capture Database, subject 64, trial 04.
  Free to use, including commercially; the database asks for this credit, which the app shows under
  You > Credits: "The data used in this project was obtained from mocap.cs.cmu.edu. The database was
  created with funding from NSF EIA-0196217." The capture is re-posed (address spine angle, tempo,
  spine angle held through impact) and the club is modelled by tools/mocap_demo_convert.py
  (not shipped in the app; set CMU_BVH_DIR to the folder with 64_04.bvh to rebuild assets/demo-swing.json).
  Do not describe it as a tour player's swing.
- The You > Credits sheet lists all of the above.

## Guideline notes

- Lessons and subscriptions are digital content used in the app, so they must use in-app purchase
  (guideline 3.1.1). The plugin does this; there are no other payment links.
- The plans sheet shows the price and period of every subscription, the trial, auto-renewal terms,
  Restore Purchases, Terms of Use and Privacy Policy links (guideline 3.1.2).
- Test mode only exists outside the native app. In the native app `isTestMode()` is false and every
  purchase goes to StoreKit.
