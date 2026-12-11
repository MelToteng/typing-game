(function () {
  "use strict";

  const get = (id) => document.getElementById(id);
  const modes = {
    picture: ["Picture Match", "Pick the letter that looks the same."],
    tap: ["Tap Tap", "Tap Center twice before each number or letter."],
    letters: ["Falling Letters", "Press a matching letter before it reaches the bottom."],
    words: ["Falling Words", "Type a falling word and press Enter before it lands."],
    hear: ["Hear & Spell", "Play the word as often as you need, then spell it."],
    scramble: ["Unscramble", "Put the mixed-up letters in order to make a word."]
  };
  const guides = {
    tap: "Center → Center → 1 → Center → Center → 2. The first Center tap starts the timer each level. Letter rounds start at A.",
    letters: "Press the key that matches a falling letter. The game ends after 10 misses.",
    words: "Type a falling word and press Enter before it lands. The game ends after 10 misses.",
    hear: "Press Play word to listen. Type what you heard and press Check."
  };
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const words = [
    "apple", "balloon", "banana", "button", "carrot", "cookie", "duck", "fish",
    "frog", "garden", "giraffe", "jacket", "kitten", "lantern", "lemon", "mango",
    "mitten", "monkey", "panda", "pencil", "pumpkin", "rabbit", "rocket", "soccer",
    "tiger", "turtle", "window", "zebra"
  ];
  const prompts = window.promptLibrary;
  const colors = ["#ffdb73", "#c9b5ff", "#a5e7d7", "#f8bfd8", "#b4d9ff"];
  const scoreKeys = { letters: "scoreHistory", words: "fallingWordScores" };
  const fullscreenModes = new Set(["tap", "letters", "words"]);
  const game = get("game");
  const fallingCards = document.querySelectorAll(".card-letters, .card-words");
  const picker = document.querySelector(".picker");
  const coarsePointer = window.matchMedia("(any-pointer: coarse)");
  const finePointer = window.matchMedia("(any-pointer: fine)");
  const visitScores = new Map();
  const maxMisses = 10;
  const canvas = get("field");
  const context = canvas.getContext("2d");
  const choices = Array.from(get("match-choices").querySelectorAll("button"));
  const speech = window.speechSynthesis;
  const tapBoard = get("tap-board");
  const tapTargets = get("tap-targets");
  const tapCenter = get("tap-center");
  const tapSetup = get("tap-setup");
  const tapStyle = getComputedStyle(tapBoard);
  const tapTargetSize = parseFloat(tapStyle.getPropertyValue("--tap-target-size"));
  const tapCenterSize = parseFloat(tapStyle.getPropertyValue("--tap-center-size"));
  const tapGap = parseFloat(tapStyle.getPropertyValue("--tap-gap"));
  const tapDifficulties = { easy: { start: 5, step: 1 }, hard: { start: 10, step: 3 } };
  let touchOnly = false;
  let keyboardSeen = false;
  let tapRound = null;
  let mode = null;
  let arcade;
  let picture;
  let spelling;
  let pictureTimer = 0;
  let tapTimer = 0;
  let paused = false;
  let lastPlayFocus = null;
  let result = null;
  let playing = false;
  let wasFullscreen = false;
  let frame = null;
  let lastFrame = null;
  let utterance = null;
  let speechTimer = 0;

  function shuffled(items) {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const other = Math.floor(Math.random() * (i + 1));
      [result[i], result[other]] = [result[other], result[i]];
    }
    return result;
  }

  function randomItem(items) {
    return items[Math.floor(Math.random() * items.length)];
  }

  function updateInputModes() {
    const hasTouch = coarsePointer.matches || navigator.maxTouchPoints > 0;
    touchOnly = hasTouch && !finePointer.matches && !keyboardSeen;
    picker.classList.toggle("is-touch-only", touchOnly);
    fallingCards.forEach((card) => { card.hidden = touchOnly; });
    if (touchOnly && scoreKeys[mode]) openMode(null);
  }

  function openMode(nextMode) {
    if (touchOnly && scoreKeys[nextMode]) return;
    const previousMode = mode;
    mode = nextMode;
    setPlaying(false);
    clearRun();

    get("home").hidden = Boolean(mode);
    game.hidden = !mode;
    game.closest(".shell").classList.toggle("is-playing", Boolean(mode));
    if (!mode) {
      const previousCard = document.querySelector('[data-mode="' + previousMode + '"]');
      (previousCard && !previousCard.hidden ? previousCard : get("home-title")).focus();
      return;
    }

    const isArcade = Boolean(scoreKeys[mode]);
    get("game-title").textContent = modes[mode][0];
    get("game-instructions").textContent = modes[mode][1];
    get("guide-copy").textContent = guides[mode] || "";
    get("game-guide").hidden = !guides[mode];
    get("game-guide").open = false;
    get("picture").hidden = mode !== "picture";
    get("tap").hidden = mode !== "tap";
    get("arcade").hidden = !isArcade;
    get("spelling").hidden = mode !== "hear" && mode !== "scramble";
    get("fullscreen-option").hidden = !fullscreenModes.has(mode);
    get("lobby-settings").hidden = false;
    tapSetup.hidden = mode !== "tap";
    prompts.open(mode);
    showSettings(false);
    updateLobby();
    get("game-title").focus();
  }

  function clearRun() {
    cancelFrame();
    clearTimeout(pictureTimer);
    clearTimeout(tapTimer);
    stopSpeech();
    tapRound = null;
    paused = false;
    lastPlayFocus = null;
    hideRoundMenu();
    resetScoreResult();
  }

  function setPlaying(value) {
    playing = value;
    const fullscreen = playing && fullscreenModes.has(mode);
    game.classList.toggle("is-live", playing);
    game.classList.toggle("is-immersive", fullscreen);
    document.body.classList.toggle("immersive-active", fullscreen);
    get("game-lobby").hidden = playing;
    get("game-stage").hidden = !playing;
    if (!fullscreen && document.fullscreenElement === game) {
      document.exitFullscreen().catch(() => {});
    }
    updatePauseControl();
  }

  function showSettings(open) {
    get("settings-panel").hidden = !open;
    get("lobby-settings").setAttribute("aria-expanded", String(open));
  }

  function updateLobby(message) {
    if (!mode || playing) return;
    const invalidTime = mode === "tap" && !tapSetup.checkValidity();
    const noCanvas = Boolean(scoreKeys[mode]) && !context;
    get("game-start").disabled = invalidTime || noCanvas;
    get("lobby-status").textContent = message || (invalidTime
      ? "Enter a whole number from 5 to 300 seconds."
      : noCanvas ? "This browser couldn't open the playfield." : "");
    renderScores();
  }

  function enterFullscreen() {
    if (!fullscreenModes.has(mode) || !get("fullscreen-toggle").checked ||
        !game.requestFullscreen || document.fullscreenElement) return;
    game.requestFullscreen().then(() => {
      if (!playing && document.fullscreenElement === game) document.exitFullscreen().catch(() => {});
    }).catch(() => {});
  }

  function startGame() {
    if (!mode || (scoreKeys[mode] && !context) || (mode === "tap" && !tapSetup.checkValidity())) return;
    clearRun();
    setPlaying(true);
    if (mode === "tap") {
      const settings = tapSettings();
      const total = tapDifficulties[settings.difficulty].start;
      if (total > tapCapacity(settings.type, tapLayout())) {
        setPlaying(false);
        showSettings(true);
        updateLobby("There’s no room for " + total + " targets. Try Easy or enlarge the window.");
        get("game-start").focus();
        return;
      }
      startTapLevel(settings, 1, total, 0);
    } else if (scoreKeys[mode]) {
      resetArcade();
      runArcade();
    } else if (mode === "picture") {
      startPictures();
      choices[0].focus();
    } else {
      startSpelling();
      get(mode === "hear" ? "play-word" : "spelling-answer").focus();
    }
    enterFullscreen();
  }

  function tapLayout() {
    const width = tapBoard.clientWidth;
    const height = tapBoard.clientHeight;
    const pitch = tapTargetSize + tapGap;
    const columns = Math.floor((width - tapGap) / pitch);
    const rows = Math.floor((height - tapGap) / pitch);
    const startX = width / 2 - (columns - 1) * pitch / 2;
    const startY = height / 2 - (rows - 1) * pitch / 2;
    const centerClearance = (tapCenterSize + tapTargetSize) / 2 + tapGap;
    const slots = [];

    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const x = startX + column * pitch;
        const y = startY + row * pitch;
        if (Math.abs(x - width / 2) < centerClearance &&
            Math.abs(y - height / 2) < centerClearance) continue;
        slots.push({ x, y });
      }
    }
    return { slots, key: columns + "x" + rows, width, height };
  }

  function spreadTapSlots(layout) {
    const groups = [[], [], [], []];
    shuffled(layout.slots.map((slot, index) => index)).forEach((index) => {
      const slot = layout.slots[index];
      const quadrant = (slot.x >= layout.width / 2 ? 1 : 0) + (slot.y >= layout.height / 2 ? 2 : 0);
      groups[quadrant].push(index);
    });
    const order = [];
    for (const group of shuffled(groups)) {
      const outer = group.findIndex((index) => {
        const { x, y } = layout.slots[index];
        return Math.abs(x - layout.width / 2) >= layout.width / 4 ||
          Math.abs(y - layout.height / 2) >= layout.height / 4;
      });
      if (group.length) order.push(group.splice(Math.max(0, outer), 1)[0]);
    }
    const count = tapTargets.children.length;
    return shuffled(order.concat(shuffled(groups.flat()).slice(0, Math.max(0, count - order.length)))).slice(0, count);
  }

  function tapCapacity(type, layout) {
    return type === "letters" ? Math.min(alphabet.length, layout.slots.length) : layout.slots.length;
  }

  function tapLabel(index) {
    return tapRound.type === "letters" ? alphabet[index] : String(index + 1);
  }

  function startTapLevel(settings, level, total, score) {
    clearTimeout(tapTimer);
    tapRound = {
      ...settings, level, total, score, next: 0, centerTaps: 0, placement: "", blocked: false,
      remaining: settings.seconds * 1000, deadline: null, started: false, ended: false
    };
    tapTargets.textContent = "";
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < total; index++) {
      const button = document.createElement("button");
      button.className = "tap-target";
      button.type = "button";
      button.dataset.index = index;
      button.textContent = tapLabel(index);
      fragment.appendChild(button);
    }
    tapTargets.appendChild(fragment);
    get("tap-time").hidden = false;
    showTapTime(tapRound.remaining);
    updatePauseControl();
    renderScores();
    resizeTapBoard();
    if (!tapRound.blocked) tapCenter.focus({ preventScroll: true });
  }

  function showTapTime(remaining) {
    const display = Math.ceil(remaining / 1000) + "s";
    const clock = get("tap-time");
    if (clock.textContent !== display) clock.textContent = display;
  }

  function freezeTapClock() {
    clearTimeout(tapTimer);
    if (tapRound.deadline === null) return;
    tapRound.remaining = Math.max(0, tapRound.deadline - performance.now());
    tapRound.deadline = null;
    showTapTime(tapRound.remaining);
  }

  function startTapClock() {
    if (paused || !tapRound.started || tapRound.deadline !== null || tapRound.blocked ||
        tapRound.ended || tapRound.next === tapRound.total) return;
    tapRound.deadline = performance.now() + tapRound.remaining;
    tickTapClock();
  }

  function checkTapDeadline() {
    if (tapRound.deadline === null || performance.now() < tapRound.deadline) return false;
    freezeTapClock();
    finishTapRun("Time’s up!");
    return true;
  }

  function tickTapClock() {
    if (checkTapDeadline()) return;
    const remaining = tapRound.deadline - performance.now();
    showTapTime(remaining);
    tapTimer = setTimeout(tickTapClock, Math.max(1, remaining % 1000 || 1000));
  }

  function finishTapRun(message) {
    tapRound.ended = true;
    get("tap-buttons").hidden = true;
    get("tap-overlay").hidden = false;
    get("tap-next").hidden = true;
    get("tap-message").textContent = message;
    get("tap-instruction").textContent = message;
    finishScore({ score: tapRound.score, level: tapRound.level }, message, message === "Round complete!");
  }

  function renderTapPrompt(message) {
    const centerReady = tapRound.centerTaps === 2;
    tapCenter.dataset.taps = tapRound.centerTaps;
    get("tap-progress").textContent =
      "Level " + tapRound.level + " · " + tapRound.next + " / " + tapRound.total;
    get("tap-instruction").textContent = message || (centerReady
      ? "Tap " + tapLabel(tapRound.next) + "."
      : "Tap Center twice (" + tapRound.centerTaps + "/2).");

    const easy = tapRound.difficulty === "easy";
    tapCenter.classList.toggle("is-next", easy && !centerReady);
    tapTargets.firstElementChild.classList.toggle("is-next", easy && centerReady);
  }

  function resizeTapBoard() {
    if (mode !== "tap" || !playing || !tapRound) return;
    const layout = tapLayout();
    if (tapRound.ended || checkTapDeadline()) return;

    const remaining = tapRound.total - tapRound.next;
    const finished = remaining === 0;
    const blocked = remaining > layout.slots.length;
    const overlay = get("tap-overlay");
    const message = get("tap-message");
    const next = get("tap-next");
    const active = document.activeElement;
    const buttons = get("tap-buttons");
    buttons.hidden = blocked || finished;
    overlay.hidden = !blocked && !finished;

    if (finished) {
      const canAdvance = tapCapacity(tapRound.type, layout) > tapRound.total;
      get("tap-progress").textContent = "Level " + tapRound.level + " · " + tapRound.total + " / " + tapRound.total;
      if (!canAdvance) {
        if (!paused) finishTapRun("Round complete!");
        return;
      }
      get("tap-instruction").textContent = "Every target matched!";
      message.textContent = "Level complete!";
      next.hidden = false;
      return;
    }

    next.hidden = true;
    if (blocked) {
      freezeTapClock();
      get("tap-progress").textContent =
        "Level " + tapRound.level + " · " + tapRound.next + " / " + tapRound.total;
      get("tap-instruction").textContent = "Paused · progress saved for this round";
      message.textContent = "Rotate or enlarge the window to fit the remaining targets.";
      if (!paused && !tapRound.blocked && buttons.contains(active)) message.focus();
      tapRound.blocked = true;
      return;
    }

    const targets = Array.from(tapTargets.children);
    if (tapRound.placement !== layout.key) {
      const order = spreadTapSlots(layout);
      targets.forEach((button, index) => { button.dataset.slot = order[index]; });
      tapRound.placement = layout.key;
    }
    targets.forEach((button) => {
      const slot = layout.slots[Number(button.dataset.slot)];
      button.style.left = slot.x + "px";
      button.style.top = slot.y + "px";
    });
    if (!paused && tapRound.blocked && active === message) tapCenter.focus({ preventScroll: true });
    tapRound.blocked = false;
    startTapClock();
    renderTapPrompt();
  }

  function tapSettings() {
    return {
      type: tapSetup.elements["tap-type"].value,
      difficulty: tapSetup.elements["tap-difficulty"].value,
      seconds: get("tap-seconds").valueAsNumber
    };
  }

  function nextTapLevel() {
    if (paused || !tapRound || tapRound.ended || tapRound.next !== tapRound.total) return;
    const { type, difficulty, level, total, seconds, score } = tapRound;
    const count = Math.min(total + tapDifficulties[difficulty].step, tapCapacity(type, tapLayout()));
    if (count > total) startTapLevel({ type, difficulty, seconds }, level + 1, count, score);
    else resizeTapBoard();
  }

  function playTap(button) {
    if (mode !== "tap" || paused || !tapRound || tapRound.ended || tapRound.blocked ||
        tapRound.next === tapRound.total || checkTapDeadline()) return;

    if (button === tapCenter) {
      if (!tapRound.started) {
        tapRound.started = true;
        startTapClock();
      }
      if (tapRound.centerTaps < 2) tapRound.centerTaps++;
      renderTapPrompt();
      return;
    }
    if (tapRound.centerTaps < 2) {
      renderTapPrompt("Center first (" + tapRound.centerTaps + "/2 taps).");
      return;
    }
    if (Number(button.dataset.index) !== tapRound.next) {
      renderTapPrompt("Try " + tapLabel(tapRound.next) + " next.");
      return;
    }

    const hadFocus = document.activeElement === button;
    button.remove();
    tapRound.next++;
    tapRound.score++;
    tapRound.centerTaps = 0;
    if (tapRound.next === tapRound.total) {
      freezeTapClock();
      resizeTapBoard();
      animate(get("tap-message"), "is-celebrating");
      if (!tapRound.ended) get("tap-next").focus({ preventScroll: true });
    } else {
      renderTapPrompt();
      animate(get("tap-progress"), "is-hit");
      if (hadFocus) tapCenter.focus({ preventScroll: true });
    }
  }

  function startPictures() {
    resetScoreResult();
    picture = {
      prompts: prompts.round("picture", 6, shuffled), index: 0, score: 0, matched: false,
      firstTry: true, advanceAt: null, advanceIn: 0, focusChoice: false
    };
    showPicture();
  }

  function showPicture() {
    const finished = picture.index === picture.prompts.length;
    get("picture-round").hidden = finished;
    get("picture-progress").textContent = finished
      ? "6 of 6 matched"
      : "Picture " + (picture.index + 1) + " of 6";
    get("picture-feedback").textContent = finished
      ? "★ Great job! " + picture.score + " of 6 matched on the first try."
      : "";
    if (finished) {
      finishScore({ score: picture.score }, "Round complete", true, picture.score + " of 6 matched on the first try.");
      return;
    }

    const { name, source, size, cell } = picture.prompts[picture.index];
    const initial = name[0].toUpperCase();
    const image = get("match-image");
    picture.matched = false;
    picture.firstTry = true;
    image.setAttribute("aria-label", name);
    image.style.backgroundImage = 'url("' + source + '")';
    image.style.backgroundSize = size ? (size * 100) + "%" : "contain";
    image.style.backgroundPosition = size
      ? (cell % size) * 100 / (size - 1) + "% " + Math.floor(cell / size) * 100 / (size - 1) + "%"
      : "center";
    get("match-target").textContent = initial;

    const distractors = shuffled(alphabet.filter((letter) => letter !== initial)).slice(0, 2);
    shuffled([initial, ...distractors]).forEach((letter, index) => {
      choices[index].textContent = letter;
      choices[index].disabled = false;
    });
  }

  function matchPicture(letter) {
    if (!playing || paused || picture.matched || picture.index === picture.prompts.length) return;

    if (letter !== picture.prompts[picture.index].name[0].toUpperCase()) {
      picture.firstTry = false;
      get("picture-feedback").textContent = "Try another letter!";
      return;
    }

    picture.focusChoice = choices.includes(document.activeElement);
    picture.matched = true;
    if (picture.firstTry) picture.score++;
    get("picture-feedback").textContent = "✓ You found it!";
    animate(get("picture-feedback"), "is-hit");
    choices.forEach((choice) => { choice.disabled = true; });
    picture.advanceIn = 800;
    schedulePictureAdvance();
  }

  function schedulePictureAdvance() {
    picture.advanceAt = performance.now() + picture.advanceIn;
    pictureTimer = setTimeout(() => {
      picture.advanceAt = null;
      picture.index++;
      showPicture();
      const focus = document.activeElement;
      if (picture.index < picture.prompts.length &&
          ((picture.focusChoice && focus === document.body) || focus === get("game-pause"))) choices[0].focus();
    }, picture.advanceIn);
  }

  function startSpelling() {
    if (paused) return;
    resetScoreResult();
    spelling = { prompts: prompts.round(mode, 10, shuffled), index: 0, score: 0, answered: false };
    get("hear-prompt").hidden = mode !== "hear";
    get("scramble-prompt").hidden = mode !== "scramble";
    get("spelling-prompt").hidden = false;
    showSpellingWord();
  }

  function showSpellingWord() {
    spelling.answered = false;
    get("spelling-progress").textContent = "Word " + (spelling.index + 1) + " of 10";
    get("spelling-next").hidden = true;
    get("spelling-feedback").textContent = "";
    const answer = get("spelling-answer");
    answer.value = "";
    answer.disabled = false;
    get("spell-check").disabled = false;

    if (mode === "hear") {
      get("play-word").textContent = "▶ Play word";
      get("play-word").disabled = false;
      get("audio-status").textContent = "";
      get("switch-scramble").hidden = true;
      if (!speech || !window.SpeechSynthesisUtterance) showAudioFailure();
    } else {
      const word = spelling.prompts[spelling.index];
      const letters = shuffled(word.toUpperCase().split(""));
      if (letters.join("") === word.toUpperCase()) {
        const different = letters.findIndex((letter) => letter !== letters[0]);
        [letters[0], letters[different]] = [letters[different], letters[0]];
      }

      const prompt = get("scramble-prompt");
      prompt.textContent = "";
      prompt.setAttribute("aria-label", "Mixed-up letters: " + letters.join(", "));
      letters.forEach((letter) => {
        const tile = document.createElement("span");
        tile.textContent = letter;
        tile.setAttribute("aria-hidden", "true");
        prompt.appendChild(tile);
      });
    }
  }

  function stopSpeech() {
    clearTimeout(speechTimer);
    if (utterance) {
      utterance = null;
      speech.cancel();
    }
  }

  function showAudioFailure() {
    get("audio-status").textContent = "This browser couldn't play the word. You can try again or play Unscramble.";
    get("switch-scramble").hidden = false;
  }

  function playWord() {
    if (!playing || paused || mode !== "hear" || spelling.answered) return;
    if (!speech || !window.SpeechSynthesisUtterance) {
      showAudioFailure();
      return;
    }

    stopSpeech();
    try {
      const voices = speech.getVoices();
      const localVoices = voices.filter((voice) => voice.localService && /^en(?:[-_]|$)/i.test(voice.lang));
      const voice = localVoices.find((candidate) => candidate.default) || localVoices[0];
      if (voices.length && !voice) {
        showAudioFailure();
        return;
      }

      const request = new window.SpeechSynthesisUtterance(spelling.prompts[spelling.index]);
      if (voice) request.voice = voice;
      request.lang = voice ? voice.lang : "en";
      request.rate = 0.8;
      utterance = request;
      request.onend = () => {
        if (utterance !== request) return;
        clearTimeout(speechTimer);
        utterance = null;
      };
      const fail = () => {
        if (utterance !== request) return;
        stopSpeech();
        showAudioFailure();
      };
      request.onerror = fail;
      speechTimer = setTimeout(fail, 6000);
      get("audio-status").textContent = "";
      get("switch-scramble").hidden = true;
      get("play-word").textContent = "▶ Replay word";
      speech.speak(request);
    } catch {
      stopSpeech();
      showAudioFailure();
    }
  }

  function checkSpelling(event) {
    event.preventDefault();
    if (!playing || paused || (mode !== "hear" && mode !== "scramble") || spelling.answered) return;
    const field = get("spelling-answer");
    const answer = field.value.trim().toLowerCase();
    if (!answer) {
      field.focus();
      return;
    }

    stopSpeech();
    const word = spelling.prompts[spelling.index];
    const correct = answer === word;
    spelling.answered = true;
    if (correct) spelling.score++;
    field.disabled = true;
    get("spell-check").disabled = true;
    get("play-word").disabled = true;
    get("spelling-feedback").textContent = correct ? "✓ That's right!" : "The word was " + word + ".";
    if (correct) animate(get("spelling-feedback"), "is-hit");
    const next = get("spelling-next");
    next.hidden = false;
    next.textContent = spelling.index + 1 === spelling.prompts.length ? "See score →" : "Next word →";
    next.focus();
  }

  function nextSpellingWord() {
    if (!playing || paused || !spelling.answered || spelling.index >= spelling.prompts.length) return;
    spelling.index++;
    if (spelling.index === spelling.prompts.length) {
      get("spelling-progress").textContent = "Round complete!";
      get("spelling-prompt").hidden = true;
      get("spelling-next").hidden = true;
      get("spelling-feedback").textContent = spelling.score + " out of 10 words correct.";
      finishScore({ score: spelling.score }, "Round complete", true, spelling.score + " out of 10 words correct.");
      return;
    }

    showSpellingWord();
    get(mode === "hear" ? "play-word" : "spelling-answer").focus();
  }

  function resetArcade() {
    resetScoreResult();
    arcade = { phase: "idle", score: 0, level: 1, misses: 0, pieces: [], spawnIn: 0 };
    get("word-form").hidden = mode !== "words";
    get("arcade").classList.toggle("is-words", mode === "words");
    get("word-answer").value = "";
    get("word-feedback").textContent = "";
    updateHud();
    resizeField();
    if (context) drawField();
    showArcadePhase();
  }

  function updateHud() {
    get("arcade-score").textContent = arcade.score;
    get("arcade-level").textContent = arcade.level;
    get("arcade-misses").textContent = arcade.misses + " / " + maxMisses;
  }

  function showArcadePhase() {
    const running = arcade.phase === "running";
    get("arcade-quit").disabled = !running;
    get("word-answer").disabled = !running;
    get("word-submit").disabled = !running;
  }

  function runArcade() {
    if (!context || arcade.phase === "running") return;
    arcade.phase = "running";
    showArcadePhase();
    get(mode === "words" ? "word-answer" : "field").focus();
    frame = requestAnimationFrame(tick);
  }

  function cancelFrame() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    lastFrame = null;
  }

  function pauseArcade() {
    arcade.phase = "paused";
    cancelFrame();
    showArcadePhase();
  }

  function endArcade() {
    if (arcade.phase !== "running" && arcade.phase !== "paused") return;
    arcade.phase = "over";
    cancelFrame();
    showArcadePhase();
    finishScore({ score: arcade.score, level: arcade.level, missed: arcade.misses }, "Game over");
  }

  function resizeField() {
    if (!playing || !scoreKeys[mode] || !context) return;
    const previousHeight = canvas.height;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    if (canvas.width === width && previousHeight === height) return;
    canvas.width = width;
    canvas.height = height;
    arcade.pieces.forEach((piece) => {
      piece.y = piece.y / (previousHeight || height) * height;
    });
    drawField();
  }

  function spawnPiece() {
    const isWord = mode === "words";
    const text = randomItem(isWord ? words : alphabet);
    context.font = isWord ? "bold 20px sans-serif" : "bold 25px sans-serif";
    arcade.pieces.push({
      text,
      color: randomItem(colors),
      x: Math.random(),
      y: 0,
      width: isWord ? Math.ceil(context.measureText(text).width) + 28 : 42,
      speed: isWord ? 56 + arcade.level * 10 : 80 + arcade.level * 12
    });
  }

  function drawField() {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#675e91";
    context.fillRect(0, canvas.height - 2, canvas.width, 2);
    context.textAlign = "center";
    context.textBaseline = "middle";
    const isWord = mode === "words";
    context.font = isWord ? "bold 20px sans-serif" : "bold 25px sans-serif";

    for (const piece of arcade.pieces) {
      const width = Math.min(piece.width, canvas.width);
      const left = piece.x * (canvas.width - width);
      context.fillStyle = piece.color;
      if (isWord) {
        context.fillRect(left, piece.y - 17, width, 34);
      } else {
        context.beginPath();
        context.arc(left + width / 2, piece.y, width / 2, 0, Math.PI * 2);
        context.fill();
      }
      context.fillStyle = "#18182f";
      context.fillText(piece.text, left + width / 2, piece.y, width);
    }
  }

  function tick(now) {
    frame = null;
    const seconds = lastFrame === null ? 0 : Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;
    arcade.spawnIn -= seconds;
    if (arcade.spawnIn <= 0) {
      spawnPiece();
      arcade.spawnIn = mode === "words" ? 1.6 : 1;
    }

    for (let i = arcade.pieces.length - 1; i >= 0; i--) {
      const piece = arcade.pieces[i];
      piece.y += piece.speed * seconds;
      if (piece.y + (mode === "words" ? 17 : 21) < canvas.height) continue;
      arcade.pieces.splice(i, 1);
      arcade.misses++;
      updateHud();
      if (arcade.misses === maxMisses) {
        endArcade();
        drawField();
        return;
      }
    }

    drawField();
    frame = requestAnimationFrame(tick);
  }

  function hitPiece(text) {
    let lowest = -1;
    arcade.pieces.forEach((piece, index) => {
      if (piece.text === text && (lowest === -1 || piece.y > arcade.pieces[lowest].y)) {
        lowest = index;
      }
    });
    if (lowest === -1) return false;

    arcade.pieces.splice(lowest, 1);
    arcade.score += 10;
    arcade.level = 1 + Math.floor(arcade.score / 100);
    updateHud();
    animate(get("arcade-score"), "is-hit");
    return true;
  }

  function currentScoreBoard() {
    if (mode !== "tap") return { key: scoreKeys[mode] || "typingArcade:" + mode };
    const { type, difficulty, seconds } = tapRound || tapSettings();
    if (!Number.isInteger(seconds) || seconds < 5 || seconds > 300) return { key: null };
    const label = (type === "numbers" ? "Numbers" : "Letters") +
      (difficulty === "easy" ? " · Easy" : " · Hard") + " · " + seconds + " seconds per level";
    return { key: "typingArcade:tap:" + type + ":" + difficulty + ":" + seconds, label };
  }

  function readScores(key) {
    if (!key) return [];
    if (visitScores.has(key)) return visitScores.get(key);
    try {
      const stored = JSON.parse(window.localStorage.getItem(key));
      if (Array.isArray(stored)) {
        return stored.filter((entry) => entry && typeof entry.name === "string" && Number.isFinite(entry.score));
      }
    } catch {
      // Scores are optional when storage is unavailable.
    }
    return [];
  }

  function topScores(entries) {
    const when = (entry) => {
      const timestamp = typeof entry.date === "string" ? Date.parse(entry.date) : NaN;
      return Number.isFinite(timestamp) ? timestamp : Infinity;
    };
    return entries.slice().sort((a, b) => b.score - a.score || when(a) - when(b)).slice(0, 10);
  }

  function pointsLabel(score) {
    return score + (score === 1 ? " point" : " points");
  }

  function renderScores() {
    const { key, label } = currentScoreBoard();
    const entries = topScores(readScores(key));
    const settings = get("score-settings");
    settings.hidden = !label;
    settings.textContent = label || "";
    const list = get("scores");
    list.textContent = "";
    get("scores-empty").hidden = entries.length > 0;
    entries.forEach((entry) => {
      const item = document.createElement("li");
      item.textContent = entry.name + " · " + pointsLabel(entry.score);
      if (Number.isFinite(entry.level)) item.textContent += " · Level " + entry.level;
      if (Number.isFinite(entry.missed)) item.textContent += " · " + entry.missed + " missed";
      list.appendChild(item);
    });
  }

  function resetScoreResult() {
    result = null;
    get("score-form").hidden = true;
    get("player-name").value = "";
    get("save-status").textContent = "";
    get("save-score").disabled = false;
    get("player-name").disabled = false;
    updatePauseControl();
  }

  function finishScore(stats, title, celebrate, summary = pointsLabel(stats.score)) {
    if (result) return;
    result = { ...stats, key: currentScoreBoard().key, saved: false };
    get("score-form").hidden = false;
    updatePauseControl();
    showRoundMenu(title, summary);
    if (celebrate) animate(get("round-title"), "is-celebrating");
  }

  function saveScore(event) {
    event.preventDefault();
    if (!result || result.saved) return;
    result.saved = true;
    const field = get("player-name");
    const { key, score, level, missed } = result;
    const entry = {
      name: field.value.trim() || "Anonymous",
      score,
      level,
      missed,
      date: new Date().toISOString()
    };
    const existing = readScores(key);
    const entries = topScores([...existing, entry]);

    let status = "This score is outside the top 10.";
    if (entries.includes(entry)) {
      try {
        const history = scoreKeys[mode] ? [...existing, entry] : entries;
        window.localStorage.setItem(key, JSON.stringify(history));
        visitScores.delete(key);
        status = "Score saved.";
      } catch {
        visitScores.set(key, entries);
        status = "Score saved for this visit.";
      }
    }
    get("save-status").textContent = status;
    get("save-score").disabled = true;
    field.disabled = true;
    renderScores();
    get("save-status").focus({ preventScroll: true });
  }

  function animate(element, className) {
    if (element.classList.contains(className)) {
      element.classList.remove(className);
      void element.offsetWidth;
    }
    element.classList.add(className);
  }

  function updatePauseControl() {
    const button = get("game-pause");
    button.hidden = !playing || Boolean(result);
  }

  function roundPanel() {
    return get(scoreKeys[mode] ? "arcade" : mode === "picture" || mode === "tap" ? mode : "spelling");
  }

  function showRoundMenu(title, summary = "") {
    get("round-title").classList.remove("is-celebrating");
    get("round-title").textContent = title;
    get("round-summary").textContent = summary;
    get("round-summary").hidden = !summary;
    get("round-resume").hidden = Boolean(result);
    get("round-restart").className = result ? "primary" : "secondary";
    get("round-modal").hidden = false;
    get("game-header").inert = true;
    get("game-stage").inert = true;
    get("round-title").focus({ preventScroll: true });
  }

  function hideRoundMenu() {
    get("round-modal").hidden = true;
    get("game-header").inert = false;
    get("game-stage").inert = false;
  }

  function pauseRound() {
    if (!playing || paused || result || (mode === "tap" && checkTapDeadline())) return;
    const panel = roundPanel();
    if (panel.contains(document.activeElement)) lastPlayFocus = document.activeElement;
    paused = true;
    if (mode === "tap") freezeTapClock();
    if (mode === "hear") stopSpeech();
    if (scoreKeys[mode]) pauseArcade();
    if (mode === "picture" && picture.advanceAt !== null) {
      picture.advanceIn = Math.max(0, picture.advanceAt - performance.now());
      clearTimeout(pictureTimer);
    }
    showRoundMenu("Paused");
  }

  function resumeRound() {
    if (!paused || result) return;
    const restore = lastPlayFocus;
    paused = false;
    hideRoundMenu();
    updatePauseControl();
    enterFullscreen();
    if (scoreKeys[mode]) {
      runArcade();
      return;
    }
    if (mode === "tap") resizeTapBoard();
    if (mode === "picture" && picture.advanceAt !== null) schedulePictureAdvance();
    if (result) return;
    if (restore && restore.isConnected && !restore.disabled && !restore.closest("[hidden]")) {
      restore.focus({ preventScroll: true });
    } else if (mode === "tap" && !get("tap-buttons").hidden) {
      tapCenter.focus({ preventScroll: true });
    } else if (mode === "picture" && !picture.matched) {
      choices[0].focus({ preventScroll: true });
    } else if (mode === "hear" || mode === "scramble") {
      get(spelling.answered ? "spelling-next" : mode === "hear" ? "play-word" : "spelling-answer")
        .focus({ preventScroll: true });
    } else {
      get("game-pause").focus({ preventScroll: true });
    }
  }

  document.querySelectorAll("[data-mode]").forEach((button) => {
    button.addEventListener("click", () => openMode(button.dataset.mode));
  });
  choices.forEach((button) => {
    button.addEventListener("click", () => matchPicture(button.textContent));
  });
  tapSetup.addEventListener("change", () => updateLobby());
  get("tap-seconds").addEventListener("input", () => updateLobby());
  tapSetup.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!playing) startGame();
  });
  tapCenter.addEventListener("click", () => playTap(tapCenter));
  tapTargets.addEventListener("click", (event) => {
    const button = event.target.closest(".tap-target");
    if (button) playTap(button);
  });
  get("tap-next").addEventListener("click", nextTapLevel);
  get("back").addEventListener("click", () => openMode(null));
  get("game-start").addEventListener("click", startGame);
  get("lobby-settings").addEventListener("click", () => {
    showSettings(get("settings-panel").hidden);
  });
  get("play-word").addEventListener("click", playWord);
  get("switch-scramble").addEventListener("click", () => {
    if (!paused) openMode("scramble");
  });
  get("spelling-form").addEventListener("submit", checkSpelling);
  get("spelling-next").addEventListener("click", nextSpellingWord);
  get("game-pause").addEventListener("click", pauseRound);
  get("round-resume").addEventListener("click", resumeRound);
  get("round-restart").addEventListener("click", startGame);
  get("round-exit").addEventListener("click", () => openMode(null));
  game.addEventListener("focusin", (event) => {
    if (playing && !paused && !result && roundPanel().contains(event.target)) lastPlayFocus = event.target;
  });
  get("arcade-quit").addEventListener("click", endArcade);
  get("score-form").addEventListener("submit", saveScore);
  get("word-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!playing || mode !== "words" || arcade.phase !== "running") return;
    const field = get("word-answer");
    const answer = field.value.trim().toLowerCase();
    if (!answer) return;
    get("word-feedback").textContent = hitPiece(answer) ? "✓ Caught it!" : "No match. Try another word.";
    field.value = "";
    field.focus();
  });

  document.addEventListener("keydown", (event) => {
    const overlay = get("round-modal");
    if (!overlay.hidden && event.key === "Tab") {
      const controls = Array.from(overlay.querySelectorAll("button:not(:disabled), input:not(:disabled)"))
        .filter((element) => !element.closest("[hidden]"));
      const first = controls[0];
      const last = controls[controls.length - 1];
      const active = document.activeElement;
      if ((event.shiftKey && (active === first || active === get("round-title"))) || (!event.shiftKey && active === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
      return;
    }
    if (playing && mode === "tap" && event.repeat && (event.key === "Enter" || event.key === " ") &&
        event.target.closest(".tap-buttons")) {
      event.preventDefault();
      return;
    }
    if (event.isComposing || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === "Escape" && playing && !result) {
      event.preventDefault();
      if (paused) resumeRound();
      else pauseRound();
      return;
    }
    if (event.target.matches("input, textarea, select, [contenteditable]")) return;
    if (event.key === " " && event.shiftKey && playing && scoreKeys[mode] && !result) {
      event.preventDefault();
      if (paused) resumeRound();
      else pauseRound();
      return;
    }
    if (!/^[a-z]$/i.test(event.key)) return;
    if (!keyboardSeen && event.isTrusted) {
      keyboardSeen = true;
      updateInputModes();
    }
    if (!playing || paused || result) return;
    const letter = event.key.toUpperCase();
    if (mode === "picture") matchPicture(letter);
    if (mode === "letters" && arcade.phase === "running") hitPiece(letter);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pauseRound();
  });
  document.addEventListener("fullscreenchange", () => {
    const fullscreen = document.fullscreenElement === game;
    if (!fullscreen && wasFullscreen && playing) pauseRound();
    wasFullscreen = fullscreen;
    resizeField();
    resizeTapBoard();
  });
  window.addEventListener("resize", resizeField);
  window.addEventListener("resize", resizeTapBoard);
  [coarsePointer, finePointer].forEach((query) => {
    if (query.addEventListener) query.addEventListener("change", updateInputModes);
    else query.addListener(updateInputModes);
  });
  updateInputModes();
})();
