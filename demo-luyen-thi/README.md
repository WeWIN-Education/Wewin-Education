# WeWIN English Practice

Production: https://exam.wewin.edu.vn/

110 practice tests: Starters, Movers and Flyers 06–25 and 40–49, plus two editions of KET (A2 Key for Schools) Mock 01–10. There are 520 individual Listening Part tracks and the original 10 KET full-test recordings. The 18 November KET edition has separate IDs (`ket-20261118-01` through `ket-20261118-10`), visibly dated titles, its own source-aligned keys, student PDFs and audio. All 80 previous tests and results remain intact. Each KET edition has 300 objective Reading questions, 250 Listening questions and 20 separately saved Writing tasks; email/story tasks require 25/35 words and teacher assessment. Movers 40–49 keep 29 objective Reading questions and six separately assessed short Writing answers per paper. Audio files are decoded and checked for duration and source identity during import; the 18 November batch has not undergone a word-by-word speech audit.

The KET introduction shows the test summary and start action; it has no candidate materials/download panel. The imported content pack retains ten individual question PDFs, the combined 190-page question PDF, full Listening recordings and Speaking discussion pictures. Teacher answer keys, writing models, listening scripts, examiner guide and editable data are retained behind the authenticated teacher/admin materials endpoint, with no materials panel in Management. Source answer data and teacher documents are never copied into the public build. The 834 intermediate TTS clips are intentionally excluded; the 60 final supplied recordings are imported and checked for decodability and matching duration. Reimport using `python tools/import_ket.py <pack-directory>`; input SHA-256 hashes are validated before importing, and existing YLE papers are preserved.

## Learning experience

The Cambridge workspace now uses a sticky brand header, desktop sidebar and a native mobile navigation drawer. Overview highlights a resumable draft, level choices and recent results. The practice library has illustrated rows, live search, level filters and real draft/submitted states. Personal results are at `?screen=history`; detailed test results and the English exam workspace keep their existing routes. No XP, streaks or daily missions are displayed.

Teachers/admins can use the read-only “Nhật ký bài làm” in Management to filter attempts by student and status, page through start/submission times and open a saved result. Teachers are restricted to assigned classes in SQL and the API. The journal derives from existing attempts, with no database schema changes; it does not invent historic login/logout or device/IP records.

Parent registration retains the eight Google Form fields and three required fields. A verified Google submission or valid WeWIN account unlocks practice. Parent and staff screens use Vietnamese; test navigation and student results use English. AI explanations use Vietnamese, with corrected sentences and samples in English.

Listening Part 1 supports dragging or tapping a name and a person to draw a line. The example is locked and unused names remain available. Colouring parts use interactive picture regions, including distractors, a palette, writing, erasing and undo. Object descriptions and answers are not shown before submission. Audio supports replay, pause and seeking. There is no forced test timer.

Objective answers are marked on the server. Reading and Listening each contribute 50 points, giving a WeWIN practice score out of 100. Open writing is assessed separately. This is not an official Cambridge score, shield conversion or CEFR placement decision.

Guests can practise, write and receive objective results. AI Writing and public rankings require a student account issued by WeWIN. The first submitted attempt per student, test and content version determines the ranking; retakes remain in history without replacing it. Public rankings expose a nickname and scores only. Ties share a rank.

Movers Part 6 uses six practice marks; Flyers Part 7 uses a five-mark formative rubric and a 20-word prompt. OpenAI sees the original task images and submitted writing. Feedback includes completion, grammar/spelling corrections, vocabulary suggestions, an estimated practice mark and a sample. It is generated after submission, cached per attempt, and limited to 10 new reviews per student per UTC day by default. Assigned teachers can adjust feedback with an auditable reason. Failures retain writing and allow bounded retries.

Class staffing supports a lead teacher, multiple co-teachers and teaching assistants. All assigned staff have equal rights to assign tests and view class results; membership is enforced for assignments, attempts, history, activity and writing reviews. Admins edit the whole team using searchable multi-select fields and can record the source class code. The legacy `class-teacher` API remains supported. The additive staffing migration runs once per repository instance, checks readiness first and uses a PostgreSQL advisory lock to serialize first-time setup; existing classes, students, results and lead-teacher assignments remain intact.

## Accounts and deployment

Vercel Node functions use Neon PostgreSQL. Accounts are provisioned by an administrator, with no public signup. Student, teacher and administrator permissions are checked on server requests. Teachers see assigned classes only. Passwords use salted scrypt; opaque sessions are stored as hashes and delivered in HttpOnly cookies. Administrator-created accounts use the configured default password and do not require a first-login password change.

Set `DATABASE_URL`, `OPENAI_API_KEY` and `LEAD_GATE_SECRET` as production secrets in Vercel. Optional configuration is in `.env.example`. Never commit real `.env` files. The AI default is `gpt-5.6-terra`, using Responses structured output and `store: false`. Environment changes require redeployment.

Install with `npm ci`; run `npm test` and `npm run build`. Vercel deploys `dist/` and the two functions in `api/`. The build uses a client-file allowlist. Source answer modules, private JSON, server modules, teacher PDFs and secrets are excluded from static output. The API function bundles private scoring data separately.

Set the public `GA_MEASUREMENT_ID` in the Production environment of `wewin-luyen-thi` and redeploy to enable GA4. The build writes it into the public HTML. Collection requires the exact origin `https://exam.wewin.edu.vn`. The isolated tag receives fixed page names and paths, origin-only external referrals, and allowlisted event fields. Vocab and each StoryLand edition count as one screen; changes within them, test parts, filters and dialogs do not count as new views. Sign-in and staff screens are excluded. Google Analytics reports can isolate Exam with `Host name = exam.wewin.edu.vn`.

The app sends `exam_started` and `exam_completed` only for database-confirmed transitions, including assignments, and `main_site_click` for links to the main WEWIN website. The app uses an opaque sandbox for the tag because the shared stream enables Enhanced Measurement. Keep the tag out of the main document. Run `node --test tools/analytics.test.mjs` to check routing and payload rules without sending data to Google.

For a new database run `npm run migrate` with a private `.env.local`, then `tools/bootstrap-admin.mjs` using the environment variables in that script. Do not rerun initial provisioning against an existing installation. Schema migration uses additive, idempotent DDL.

This version requires its server API. Static files alone on cPanel do not provide accounts, marking, AI or registration verification. WordPress can link its “Luyện thi” menu to production. A cPanel migration requires an equivalent Node backend and private environment configuration.

## Local verification

Shadowing is available from the learning menu at `?screen=shadowing`. It includes seven WEWIN StoryLand videos with timed English passages and Vietnamese translations. Each lesson has an independent saved score and a shareable link. Clip groups stay within the short recording limit. Mobile devices record first, then transcribe in a Web Worker using a locally served Whisper model. Desktop browsers can use live Web Speech recognition and fall back to the same model if they receive no words. The model downloads only when needed (about 54 MB on first use). The site saves scores in local storage and releases each replay when replaced or when the learner leaves. No voice file or transcript is submitted to Exam's backend. `node --test tools/shadowing.test.mjs` checks scoring, capture on mobile, recognition restarts and microphone cleanup.

`npm run dev` starts an isolated PostgreSQL-compatible fixture database at http://127.0.0.1:8780. Accounts: `local.admin`, `local.teacher`, `local.student`; password `Local-Test-2026!`. Google submissions and AI are explicitly simulated locally, without production records. `--production-services` explicitly opts into configured real services.

`npm test` validates all 3,340 objective answers, public data sanitisation, PostgreSQL constraints, role/ownership rules, first-attempt ranking, submission idempotency, review caching and teacher audit. `npm run test:starters` checks Starters 06–15 and Hard 16–25 with 80 Part tracks. `node tools/test-flyers-hard.mjs` and `npm run test:movers-hard` check the other advanced sets and their 100 QA-approved Part tracks. Existing scoring, catalog, audio and lead tests remain in `tools/test-*.mjs`.

`npm run test:ui` checks progress deduplication, content versions, resumable draft actions and escaped learner data. `npm run test:client` smoke-tests complete frontend rendering and route actions with stubbed browser primitives and services; it is not a visual/browser test. Role-scoped activity access and filters are covered by real PostgreSQL tests in `npm test`. The visual system is documented in `design-system/wewin-cambridge/MASTER.md`.

`python tools/prepare_flyers_hard.py` imports Hard Flyers 16–25 from the external source PDFs, answer key and supplied Part MP3s, checking all 50 audio files against the PASS QA manifest. It writes an intermediate `flyers-hard.mjs` and question-page images locally. Then `python tools/prepare_platform.py` regenerates the combined private/public test data and cropped interaction pictures. If the source pack is in another folder, pass `--hard-pack-dir <path>` to the latter. These are local editorial steps. Generated JSON and media are committed so Vercel needs neither Python nor PDFs.

The ten Hard Flyers mocks are marked as advanced practice inside the Flyers catalog. Each has 43 auto-marked Reading questions and 25 Listening questions; the story task remains separate Writing feedback. Speaking pages, answer keys and source PDFs stay out of the public site. The fifty Part MP3s passed the supplied audio QA report and are copied byte-for-byte.

The ten Hard Movers mocks are marked the same way in the Movers catalog. Each has 29 auto-marked Reading questions and 25 Listening questions; the six-answer Part 6 task remains separate AI writing feedback. Speaking pages, answer keys and source PDFs stay out of the public site. The fifty supplied Part MP3s passed the audio QA manifest and are copied byte-for-byte; Full Test mixes are not published.

Starters 06–15 and Hard 16–25 each contain 25 auto-marked Reading & Writing questions and 20 Listening questions. Part 1 matches names to characters, Part 4 uses the same uncropped colouring picture with target regions aligned to the objects, and all four individual MP3s play by Part. Hard Starter audio was checked against its PASS manifest. Full Test mixes, Speaking, PDFs and answer keys are not published.

`python tools/package_demo.py` packages the built public files with a backend requirement note. It excludes PDFs, answers, secrets and legacy static answer modules.

## Image delivery

`npm run prepare:images` creates WebP files for active pictures and independent crops for every atlas object and story panel. It preserves editorial originals and coordinates. Content images use responsive widths up to 1440 pixels without upscaling; logos and mascots have smaller limits. Question pages retain higher compression quality so text stays legible. `media.mjs` provides dimensions, srcset and lazy loading, and maps AI image URLs to the same published WebP files.

The build copies only the generated image manifest and the 280 referenced audio files. Original PNG/JPG sheets and unused extraction images are not published. After changing test media, regenerate content, run `npm run prepare:images`, then `npm run build` and `npm run test:media`. Commit the WebP outputs and manifest so Vercel does not need an image encoder. `generated/image-optimization-report.json` records actual byte totals.

The globe button in the header and parent registration dialog switches interface copy between Vietnamese and English, persisting `wewin-language` locally. Localisation translates authored UI literals only; exam text, images, audio, answers, names and Google Form option values retain their original data. Switching language preserves the active screen and unsaved interface fields.

Guest registration grants a fixed 24 hours from confirmed registration. Guest sessions expire after 3 hours without input; background session GETs never renew activity. Guests re-authenticate with their registered phone number and default password 123 within the original 24 hours. After that, they must complete registration again. Guest identities and session hashes are stored in PostgreSQL separately from student accounts, and never qualify for AI or public rankings. Former 30-day v1 lead cookies are rejected. The client verifies on focus/visibility and locks stale sessions, while all protected APIs enforce expiry independently.
