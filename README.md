# Diagonal Duel

A two-player strategy board game for iOS and Android. Players take turns placing pieces on an 8×8 board, and the first to line up **four in a row** – horizontally, vertically or diagonally – wins. Play a computer opponent at any of 101 difficulty levels, a friend on the same device, or a rated online opponent.

<p><img src="docs/screenshots/home.png" alt="Home screen" width="19%"> <img src="docs/screenshots/play-computer.png" alt="Choosing a computer level" width="19%"> <img src="docs/screenshots/board.png" alt="Game board with valid moves shown" width="19%"> <img src="docs/screenshots/game.png" alt="A game in progress, with chips showing whose turn it is" width="19%"> <img src="docs/screenshots/how-to-play.png" alt="How to play" width="19%"></p>

## Why it exists

Most board games need two people in the same room at the same time. Diagonal Duel is a short four-in-a-row game that works whenever you want to play: against the computer at any difficulty from 0 to 100, pass-and-play on one device, or online against another player, where each move has a time limit (a day by default) so neither player has to be online at the same moment.

## The rules

- The board is 8×8 and the two players alternate turns, one piece per turn.
- A piece can only be placed on a square that is **connected to the pieces already in play**: any square in the first row or first column, or a square that touches an existing piece diagonally up-left, directly above, or directly left of it. Pieces therefore grow out from the top-left corner, and "Show Valid Moves" highlights the legal squares.
- Four of your pieces in a straight line – row, column or diagonal – wins.

## Game modes

- **Play Computer** – choose a level from 0 to 100. Beating the computer earns leaderboard points equal to the level.
- **2 Player Game** – pass-and-play on one device.
- **Play Online** – matchmaking against another registered player. Games are asynchronous: each move has a time limit (default one day), and the home list shows games where it is your turn, their turn, and completed. You can give up a game with the **Resign** button (after a confirmation); the opponent wins at once. **Friends:** challenge a friend by username (choose the time per move, they have a week to answer) or send an **invite link** to someone not in the list (the share sheet sends a link plus an 8-character code; the friend taps the link, or enters the code under **Join with a Code**), answer challenges you were sent, and ask for a **Rematch** when an online game ends. Invite links use the app's own `diagonalduel://` address, so they only open on phones that have the app. Friend games are rated like any other online game. The list shows your games in progress and your 20 most recent finished ones, with a **Load More** button for older ones; the win-loss-draw figures on the profile count every finished game. Online games change both players' Elo rating, and push notifications tell you when it is your turn, a match is found, a game ends, or your time is running out.
- **Leaderboard** – top players by online rating and by computer points.
- **How to Play, accounts (including in-app account deletion) and a support screen.**

## Stack

- React Native 0.88 / Expo SDK 58, TypeScript, Expo Router, over-the-air updates (EAS Update) and error reporting (Sentry)
- Talks to a Django REST API (private repository) for accounts, matchmaking, game state and leaderboards

## Error reporting and privacy

Problems that nobody would otherwise see are reported through one function, `report(error, { where })` in `lib/errorReporting.ts`; the old `console.error` calls all go through it. Offline, a server answer in the 400s and a sign-in that has run out are expected and not reported; everything else is. A screen that fails to draw shows a "Something went wrong" page with a Try again button instead of a blank screen (the root layout's `ErrorBoundary`).

Reports go to Sentry (`lib/sentry.ts`) only in a release build that has `EXPO_PUBLIC_SENTRY_DSN` set; in development, and without the variable, errors print to the console. Each report carries the app version, the over-the-air update it runs (`update_id`) and its channel, so a bad update shows up as its own group. Before anything is sent (`lib/sentryScrub.ts`) the user, request data, headers, cookies and console lines are removed, and invite codes are masked; no screenshots, no tracing. The privacy policy page (`site/privacy.html`) says so. To check a build end to end, press and hold "Thank you for playing Diagonal Duel!" on the Support screen: it sends one test report.

## Asking for a rating

After a win the app can ask the store for its rating dialog (`features/review/reviewPrompt.ts`). A win is a game won against the computer (signed in or not) or the first solve of a daily puzzle; wins in online games are not counted yet. It asks only when the player has won at least 3 times, the first of those was at least 5 days ago, and it has not asked in the last 120 days or three times already; it waits 1.5 seconds after the win so the win is seen first. The state is four numbers on the phone (`reviewPrompt` in AsyncStorage: first win, win count, when it asked); nothing is sent anywhere, and the store decides whether the dialog really appears. Nothing happens in development builds. `expo-store-review` is a native module, so this ships with a store build, not an over-the-air update.

## How the computer opponent works

`features/game/models/GameAI.tsx` blends three kinds of move, with probabilities that depend on the level:

- an **alpha-beta search with iterative deepening**, capped at about 550 ms per move, scored by `GameAI.scorePosition`, which evaluates every four- and five-cell window in rows, columns and both diagonals, adds a bonus for central squares, and counts neighbouring own pieces and open squares;
- a **one-move heuristic** pick;
- a **random legal move**.

The mix is a function of the level. At level 0 about 80% of moves are the one-move heuristic pick, 10% searched and 10% random. The searched share grows with the level and reaches 100% at level 100, while the random share is largest (about 30%) around level 50.

## Daily puzzles

The bank of daily puzzles (proven forced wins in 1, 2 or 3 moves) is generated by a script and checked by the tests; see [docs/puzzles.md](docs/puzzles.md).

## Website and invites

`site/` is published to GitHub Pages: a home page and the invite page that a shared challenge link opens (it shows the code, a button that opens the app on the join screen, and the App Store link for a friend who does not have the game yet). See [docs/growth.md](docs/growth.md).

## Running it

```bash
npm install
npm start            # expo start
npm run android      # or npm run ios / npm run web
```

Computer and 2-player modes run entirely on the device. Accounts, online play and the leaderboard need the backend.

### Choosing a backend

By default the app talks to the hosted production server. To point it at another server (the backend is a private repository), copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL` to your computer's address, for example `http://192.168.0.10:8000/` (the Android emulator can use `http://10.0.2.2:8000/`), then restart `npm start`. No source edits are needed. `.env` is gitignored; values prefixed `EXPO_PUBLIC_` are bundled into the app, so never put secrets in it.

### Tests and checks

```bash
npm test             # run the Jest suite once (npm run test:watch to watch)
npm run typecheck    # tsc --noEmit
npm run lint         # ESLint (expo config); errors fail CI, warnings do not
```

GitHub Actions (`.github/workflows/ci.yml`) runs the type check, lint, the tests, `expo-doctor` (package versions against the Expo SDK) and JavaScript bundle exports for Android and iOS (`npx expo export --platform <android|ios>`) on every pull request and on pushes to `master`. It does not build or release the app; EAS builds are separate.

The tests cover the game rules (`validateMove`, `checkWinner`, valid-move highlighting, resetting a game), the `Game` model (turn order, board rebuilding, parsing the server's payload), the computer opponent (it always plays a legal move, takes an immediate win and blocks an immediate loss), backend URL selection, the network helper (statuses and error messages), sign-in, registration and sign-out (the service and the auth context), and the game board component (cells, taps, valid-move dots, winning line), and push registration (permission asked once per install, token sent to and removed from the backend, failures never blocking sign-in or sign-out).

## Design decisions

- **The game logic lives in the client for offline modes and on the server for online play.** The server re-checks every online move, so the client is not trusted.
- **Asynchronous online games** with per-move time limits, so players don't need to be online at the same time.
- **Push notifications are optional and never in the way.** The app asks for notification permission once, the first time someone starts an online game, and registers its Expo push token with the backend (on later sign-ins and launches it re-registers quietly if permission was granted). A notification arriving while the app is open refreshes the games straight away. Registration errors are logged and ignored, and the 15-second polling and the check on opening the app still work without push. Tapping a notification opens that game.
- **Adjustable AI strength** by mixing search, heuristic and random moves instead of just limiting search depth.

## Limitations

- Push notifications need a physical device and an EAS build that includes `expo-notifications`. Android additionally needs Firebase credentials (`google-services.json` and an FCM key uploaded to EAS); without them Android simply does not register and the app behaves as before. iOS simulators cannot receive remote push.
- The rules, `Game` model, computer opponent, auth and the board are tested, but the screens, the game and leaderboard network services and the polling context are not.
- A full board with no four in a row is a draw (`isDraw` on the client, `Draw` stored by the server). Draws do not award computer-opponent points.
- The same win/valid-move rules are implemented twice (client in TypeScript, server in Python), so they must be kept in sync by hand.

## License

MIT. See [LICENSE](LICENSE).
