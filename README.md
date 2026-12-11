# Typing Arcade

Six games for touch screens and desktop browsers. Open `index.html` directly or serve the project as a static site. The arcade has no dependencies or build step.

- **Picture Match** pairs familiar pictures with an untimed letter-matching game for early learners.
- **Tap Tap** asks you to tap the center twice before each number or letter in sequence. The first center tap starts the countdown for each level. The default is 30 seconds, and you can set a time from 5 to 300 seconds. Easy starts with five targets and Hard starts with ten.
- **Falling Letters** and **Falling Words** challenge you to catch pieces by typing before they reach the bottom. Each mode has its own local leaderboard.
- **Hear & Spell** reads the word aloud when the browser can access a device voice.
- **Unscramble** asks you to put mixed-up letters back in order.

On touch-only devices, the picker shows Picture Match, Tap Tap, and both spelling games. The falling games appear when the browser detects a mouse or trackpad, or when you press a letter key outside a text field.

Each game opens with its high scores before you press Start. Tap Tap and both falling games fill the screen during play. Tap Tap settings include the target type, difficulty, and countdown. You can also choose whether the three games use the browser's fullscreen mode.

Pause to resume, restart, or exit a game. Save your score with your name from the game-over screen. Scores stay in the current browser, and Tap Tap keeps a separate top ten for each target type, difficulty, and time setting.

Picture Match and both spelling games rotate through their prompt collections before repeating. Parents can open **Settings** in Picture Match to add a named picture, or open **Settings** in either spelling game to paste practice words. Custom prompts are saved in the current browser and appear in upcoming rounds. Use Settings to remove them.

The games and illustrations are bundled for offline play. If the device cannot play a spelling word aloud, Hear & Spell offers a shortcut to Unscramble.

The original typing game used generative AI for UI concepts and JavaScript suggestions. The Picture Match illustrations were generated with OpenAI ImageGen.

## GitHub Pages

In the repository's **Settings → Pages**, select **Deploy from a branch** and choose the publishing branch with **/ (root)**. The root contains `index.html` and all its assets. The `.nojekyll` file tells GitHub Pages to serve the files directly.

Once the version on the publishing branch has deployed, play at [meltoteng.github.io/typing-game](https://meltoteng.github.io/typing-game/).
