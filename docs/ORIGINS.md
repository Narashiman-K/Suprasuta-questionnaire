# Where everything in the app comes from

Checked on 30 December 2026. A test fails when a new picture, sound or voice appears in the app without a line here.

| What | Where | Origin | May it be sold inside the app? |
|---|---|---|---|
| Recorded guidance, 32 sentences in 6 voices | `web/public/spoken` | Our own sentences, spoken by the Kokoro model | Yes. Kokoro is Apache 2.0 |
| The narrator model and its voices | Fetched from Hugging Face when asked; voices packed with the app | hexgrad, Kokoro-82M; converted by onnx-community | Yes, Apache 2.0, with the notice |
| Pronunciation dictionaries | `server/words` | hexgrad, Misaki | Yes, Apache 2.0, with the notice |
| Pronunciation rules | `server/pronounce.ts` | Our own. Endings and stress follow the method described in Misaki | Yes |
| Writing MP4 files | `mp4-muxer` | Vanilagy | Yes, MIT |
| Speech recognition | Fetched from Hugging Face when asked | OpenAI, Whisper; converted by onnx-community | Yes, MIT or Apache 2.0 |
| Gaze pictures, thirteen | `web/src/scenes.ts`, `web/src/settle.tsx` | Drawn by our own code. The owner showed pictures he liked; no picture of others was copied into the app | Yes. The owner should confirm that none of the shapes is somebody's protected design |
| Bell and seven soft notes | `web/src/speak.ts`, `web/src/settle.tsx` | Made by our own code | Yes |
| Sounds a person adds, such as "7 Chakras" | On that person's device only | Theirs | Not part of the app |
| 132 puzzles | `web/src/puzzles.ts`, `quizzes.ts`, `games.ts` | Made by our own code and words | Yes |
| Lesson and scenario for the first start | `shared/sample.ts` | Written for this app | Yes |
| Ideas from 13 books on memory and habits | `web/src/brain-content.ts` | Methods described in our own words, with title and author. No sentence was copied | Yes. Ideas are free; the wording is ours |
| App icon and shop pictures | `windows/assets`, `web/public-online` | Made for Suprasuta | Yes |
| Letters | None packed | The fonts of the device | Yes |
| Code of others | `THIRD-PARTY-NOTICES.txt` in the Windows app | See there | Yes. The build stops when a part has a GPL or non-commercial licence |

Removed on 30 December 2026, because they stood in the way of selling the app: eSpeak NG (GPL 3), and the unofficial connection to the online voices of Microsoft Edge.

Names of exams and companies that a person types or adds belong to their owners. The app says "practice", never "official", and ships no real exam questions.
