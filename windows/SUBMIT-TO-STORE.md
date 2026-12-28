# Putting Suprasuta Questionnaire in the Microsoft Store

The same steps as Markdown Notes. All text to paste is in `STORE-LISTING.md`.

## Before you start
1. **Reserve the name.** Partner Center, Apps and games, New product, "Suprasuta Questionnaire".
2. **Check the identity.** Open Product management, Product identity. *Package/Identity/Name* must be `Narashiman.SuprasutaQuestionnaire`. If it is anything else, tell Claude: the packages must be made again with the real one.
3. **Put the privacy policy online** (`PRIVACY.md`), for example on suprasuta.in. The Store asks for its address.
4. **Screenshots.** At least one, better four to six, 1366 x 768 or larger.

## The submission
1. **Pricing:** all markets, public, free.
2. **Properties:** Education; privacy address; support@suprasuta.in.
3. **Age rating:** answer the questionnaire. The app shows no user content to others, has no purchases and no chat between people.
4. **Packages:** upload both files from `release`: `…-x64.appx` and `…-arm64.appx`. Tick Windows Desktop only. They are not signed on purpose; the Store signs them.
5. **runFullTrust:** paste the reason from `STORE-LISTING.md`.
6. **Listing:** English (United Kingdom). Paste the texts, add the screenshots.
7. **Notes for certification:** paste them. Then Submit. It usually takes one to four working days.

## Later versions
Raise the version in the project's `package.json` (main or minor number), run `npm run store` in this folder, and upload the two new files.
