# Putting the web version online

The web version is the same app, with its server running inside the browser. The website itself only hands out the program files and has three small helpers: two for online voices in other languages and one, off unless the learner allows it, for AI services that do not answer a browser directly. It has no database and keeps nothing.

## 1. Vercel
1. In Vercel, open the project linked to the GitHub repository. Everything it needs is in `vercel.json`, so there is nothing to choose.
2. After the first push, Vercel builds it and shows an address such as `https://suprasuta-questionnaire.vercel.app`.
3. The sign-ins below need that exact address. The current one is https://questionnaire.suprasuta.in/. If you later add your own address, add it in both places too.

## 2. OneDrive (recommended for phone and computer together)
1. Open https://entra.microsoft.com, then App registrations, then New registration.
2. Name: Suprasuta Questionnaire. Account types: any organisational directory **and personal Microsoft accounts**.
3. Redirect URI: choose **Single-page application** and enter the address from step 1 with a slash at the end.
4. Copy the *Application (client) ID*. It is not a secret. No client secret is needed; do not make one.
5. In Vercel: Settings, Environment Variables, add `VITE_MICROSOFT_CLIENT_ID` with that value, then redeploy.

The app asks Microsoft for permission to read and save files in your OneDrive, because your learning folder may be anywhere in it. It opens only the folder you choose, and searches once for `questionnaire.db` to find it.

## 3. Google Drive (optional)
1. Open https://console.cloud.google.com, make a project, and enable the *Google Drive API*.
2. Set up the consent screen (External), then make an OAuth client ID of type *Web application*. Authorised redirect URI: the address with a slash at the end.
3. In Vercel add `VITE_GOOGLE_CLIENT_ID`, then redeploy.

Google's ordinary permission shows an app only the files that the app itself made. So let the web version make the folder first, rather than copying one into Google Drive by hand. Files that the Windows app adds through Google Drive for desktop may stay invisible to the web version. Seeing everything needs Google's restricted permission (`VITE_GOOGLE_SCOPE=https://www.googleapis.com/auth/drive`), which Google allows only for testers or after its own review. Google's sign-in also lasts an hour at a time; the app renews it when it is opened.

## 4. One learning everywhere
- **Windows app:** Settings, This Windows app, Use a different folder, and choose a folder inside your OneDrive. Or move the learning folder there while the app is closed, then point the app at it.
- **Phone or another computer:** open the website, agree to the disclaimer, press *Sign in with Microsoft*, and press *Use this folder* beside the learning it finds. Sign in with the profile and password you already have.
- **Same computer, Chrome or Edge:** press *Choose a folder* and pick the same folder the Windows app uses.
- **iPhone, Safari and Firefox** cannot open a folder. Use the cloud drive there, or *Copy it in from files*.

AI keys are locked to each device. To use them everywhere, open AI on the device that has them, press *Share my keys, locked*, and type the code it shows on the other device. The code never enters the shared folder.

## How devices stay in step
Each device works on its own copy and exchanges changes with `data/questionnaire.db` in the folder: every 15 to 20 seconds, when you leave or return to the page, and when you close the app. If two devices changed different things, both changes are kept. If both changed the very same field, the device that syncs last decides. If something was deleted on one device but changed on another, it is kept.

## Trying it on this computer
`npm run build:web`, then `npm run web`, then open http://localhost:4790
