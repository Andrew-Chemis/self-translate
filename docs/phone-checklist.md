# Phone checklist

Twelve checks that the screenshot suite cannot make, for a real Android phone in Chrome and an iPhone in Safari. Run them against the deployed app before the final submission, and after any change to audio, the dock, the service worker or the manifest. Note the device, the browser version and pass or fail for each.

1. **Audio order in Compare.** Record a sentence in Your turn, then tap Compare. Your recording plays first and the target second, with no overlap. Tap Compare again while it plays and both stop.
2. **Microphone permission.** On first use the browser asks once. Allow it and record. Deny it in site settings and tap record again: the message says how to turn the microphone back on, and Speak with a typed sentence still works.
3. **Docked bar with the keyboard open.** Open Say it, tap Type it instead and focus the field. The keyboard opens, the field and the Check button stay visible above it, and nothing sits on top of the text.
4. **Ruby rendering.** In Learn, kanji with Japanese selected shows furigana above each word, aligned and not clipped. Switch to Kana and Romaji: the text changes and no ruby remains.
5. **Offline reload.** Load the app once, then turn on airplane mode and reload. The shell opens, the offline banner shows, and a translate attempt says it needs a connection instead of failing silently.
6. **Install to the home screen.** Android: the install prompt or Add to Home screen. iPhone: Share, then Add to Home Screen. The icon is correct, it opens full screen with no browser bar, and the title link goes home.
7. **Dark mode.** Switch the phone between light and dark. The app follows it, text stays readable, and the Say it grade colours stay distinguishable.
8. **320 px width.** Use a narrow device or zoom the browser until the viewport is 320 px. No horizontal scroll, no wrapped button labels, and every control stays at least 44 px tall.
9. **Screen reader quick pass.** Turn on TalkBack or VoiceOver. Walk the Speak screen, open a sample and reach the speed and writing switches. Each control has a name, the switches announce their state, and the sentence is read in the right language.
10. **Say it typed.** Open an example, choose Say it, tap Type it instead, type the answer and check it. The grade appears with no microphone involved, and Try again resets the field.
11. **Speak the language.** On Speak choose Try it in Japanese (then Spanish or Italian), say a short sentence and check what "Heard as" shows. The first word is not clipped, noise or English gives "We didn't catch anything", "Try again" records again, Yes opens the card and plays, and No shows the comparison with "Play it" on screen and nothing hidden under the docked button.
12. **First visit.** Open the address in a private window. The landing page shows at once, Hear it build up plays the sentence in four steps with sound, a tap on one word plays that word, and a sample opens with the tab bar under it. Open the address again: Speak shows, not the landing page.
