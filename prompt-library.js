(function () {
  "use strict";

  const words = [
    "acorn", "apple", "apron", "balloon", "banana", "basket", "beetle", "biscuit",
    "blanket", "blue", "bottle", "broom", "bubble", "bucket", "bunny", "button",
    "cactus", "camel", "carrot", "cereal", "chair", "cherry", "chicken", "clock",
    "cloud", "coconut", "cookie", "cotton", "crayon", "daisy", "dolphin", "dragon",
    "duck", "elephant", "eraser", "feather", "finger", "fish", "flower", "forest",
    "frog", "garden", "giraffe", "goose", "grape", "guitar", "hamster", "helmet",
    "honey", "igloo", "jacket", "jelly", "juice", "kangaroo", "kettle", "kitten",
    "lantern", "lemon", "lizard", "magnet", "mango", "marble", "mitten", "monkey",
    "mushroom", "napkin", "noodle", "octopus", "onion", "panda", "parrot", "pasta",
    "pencil", "penguin", "pepper", "picnic", "pillow", "puffin", "pumpkin", "puppy",
    "rabbit", "ribbon", "rocket", "shark", "sheep", "slipper", "soccer", "socks",
    "spider", "squirrel", "tiger", "tomato", "tractor", "turtle", "umbrella",
    "walnut", "whale", "window", "yellow", "zebra", "zipper"
  ];
  const sheets = [
    {
      file: "picture-match.jpg",
      size: 3,
      names: ["Cat", "Ball", "Apple", "Duck", "Fish", "Kite", "Sun", "Drum", "Leaf"]
    },
    {
      file: "picture-match-more.jpg",
      size: 4,
      names: [
        "Airplane", "Broccoli", "Carrot", "Elephant", "Grapes", "Hat", "Jam", "Frog",
        "Lemon", "Monkey", "Pumpkin", "Pig", "Rabbit", "Umbrella", "Zebra", "Key"
      ]
    }
  ];
  const builtinPictures = sheets.flatMap(({ file, size, names }) =>
    names.map((name, cell) => ({ id: "picture:" + name, name, source: file, size, cell }))
  );

  const get = (id) => document.getElementById(id);
  const editor = get("prompt-settings");
  const wordForm = get("custom-words");
  const pictureForm = get("custom-picture");
  const list = get("custom-prompts");
  const customWordsKey = "typingArcade:customWords";
  const customPicturesKey = "typingArcade:customPictures";
  const rotationKey = "typingArcade:promptRotation";
  const wordLimit = 100;
  const pictureLimit = 24;
  const maxImageBytes = 10 * 1024 * 1024;
  let editing = null;

  function load(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      return null;
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  function validWord(word) {
    return typeof word === "string" && /^[a-z]{2,20}$/.test(word) && new Set(word).size > 1;
  }

  function validPicture(picture) {
    return picture && typeof picture.name === "string" && /^[a-z]/i.test(picture.name) &&
      picture.name.length <= 40 && typeof picture.source === "string" &&
      picture.source.length <= 100000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(picture.source);
  }

  const loadedWords = load(customWordsKey);
  let customWords = Array.isArray(loadedWords)
    ? Array.from(new Set(loadedWords.filter((word) => validWord(word) && !words.includes(word)))).slice(0, wordLimit)
    : [];
  const loadedPictures = load(customPicturesKey);
  let customPictures = Array.isArray(loadedPictures)
    ? loadedPictures.filter(validPicture).slice(0, pictureLimit)
    : [];
  const savedRotation = load(rotationKey);
  const history = Object.fromEntries(["picture", "hear", "scramble"].map((mode) => {
    const record = savedRotation && savedRotation[mode];
    const seen = record && Array.isArray(record.seen) ? record.seen.filter((id) => typeof id === "string") : [];
    const last = record && Array.isArray(record.last) ? record.last.filter((id) => typeof id === "string") : [];
    return [mode, { seen, last }];
  }));

  function round(mode, count, shuffle) {
    const pictures = mode === "picture";
    const custom = pictures
      ? customPictures.map((picture) => ({ ...picture, id: "custom:" + picture.name.toLowerCase() }))
      : customWords;
    const builtin = pictures ? builtinPictures : words;
    const pool = shuffle(custom).concat(shuffle(builtin));
    const ids = (item) => pictures ? item.id : item;
    const available = new Set(pool.map(ids));
    const record = history[mode];
    const used = new Set(record.seen.filter((id) => available.has(id)));
    const previous = new Set(record.last);
    const selection = [];
    const selected = new Set();
    function take(avoidPrevious) {
      for (const item of pool) {
        if (selection.length >= count) return;
        const id = ids(item);
        if (selected.has(id) || used.has(id) || (avoidPrevious && previous.has(id))) continue;
        selection.push(item);
        selected.add(id);
      }
    }
    take(false);
    if (selection.length < count) {
      used.clear();
      take(true);
      take(false);
    }
    record.seen = Array.from(new Set([...used, ...selected]));
    record.last = Array.from(selected);
    save(rotationKey, history);
    return selection;
  }

  function showMessage(message, stored = true) {
    get("prompt-status").textContent = message + (stored ? "" : " Browser storage is unavailable. This change lasts for this visit.");
  }

  function renderCustomPrompts() {
    list.textContent = "";
    if (!editing) return;
    const pictures = editing === "picture";
    const items = pictures ? customPictures : customWords;
    items.forEach((item, index) => {
      const row = document.createElement("li");
      const name = pictures ? item.name : item;
      if (pictures) {
        const preview = document.createElement("img");
        preview.src = item.source;
        preview.alt = "";
        row.appendChild(preview);
      }
      const label = document.createElement("span");
      label.textContent = name;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary";
      button.textContent = "Remove";
      button.setAttribute("aria-label", "Remove " + name);
      button.addEventListener("click", () => {
        items.splice(index, 1);
        const stored = save(pictures ? customPicturesKey : customWordsKey, items);
        renderCustomPrompts();
        const buttons = list.querySelectorAll("button");
        (buttons[Math.min(index, buttons.length - 1)] || get(pictures ? "new-picture-name" : "new-words")).focus();
        showMessage("Removed " + name + ".", stored);
      });
      row.append(label, button);
      list.appendChild(row);
    });
  }

  function open(mode) {
    editing = ["picture", "hear", "scramble"].includes(mode) ? mode : null;
    editor.hidden = !editing;
    pictureForm.hidden = mode !== "picture";
    wordForm.hidden = mode !== "hear" && mode !== "scramble";
    get("prompt-status").textContent = "";
    get("prompt-help").textContent = mode === "picture"
      ? "Add a picture and give it a name. Its first letter becomes the match."
      : "Add practice words for both spelling games. Use 2–20 English letters per word.";
    renderCustomPrompts();
  }

  wordForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const field = get("new-words");
    const entries = field.value.trim().toLowerCase().split(/[\s,]+/).filter(Boolean);
    const known = new Set(words.concat(customWords));
    const additions = [];
    for (const word of entries) {
      if (customWords.length + additions.length === wordLimit) break;
      if (!validWord(word) || known.has(word)) continue;
      known.add(word);
      additions.push(word);
    }
    if (!additions.length) {
      showMessage(customWords.length === wordLimit
        ? "Remove a word before adding more. The limit is " + wordLimit + "."
        : "Enter a new word with at least two different letters.");
      return;
    }
    customWords.push(...additions);
    const stored = save(customWordsKey, customWords);
    field.value = "";
    renderCustomPrompts();
    const skipped = entries.length - additions.length;
    showMessage("Added " + additions.length + (additions.length === 1 ? " word." : " words.") +
      (skipped ? " Skipped " + skipped + " invalid, duplicate, or excess entries." : ""), stored);
  });

  function compressPicture(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          const size = 160;
          const scale = Math.min(size / image.naturalWidth, size / image.naturalHeight, 1);
          const width = Math.round(image.naturalWidth * scale);
          const height = Math.round(image.naturalHeight * scale);
          canvas.width = size;
          canvas.height = size;
          const context = canvas.getContext("2d");
          context.fillStyle = "#fff1c6";
          context.fillRect(0, 0, size, size);
          context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        } catch (error) {
          reject(error);
        } finally {
          URL.revokeObjectURL(url);
        }
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Invalid image"));
      };
      image.src = url;
    });
  }

  pictureForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = get("new-picture-name").value.trim();
    const file = get("new-picture-file").files[0];
    const button = get("add-picture");
    if (button.disabled) return;
    if (!/^[a-z]/i.test(name) || name.length > 40) {
      showMessage("Use a name that starts with an English letter.");
      return;
    }
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > maxImageBytes) {
      showMessage("Choose a JPEG, PNG, or WebP picture up to 10 MB.");
      return;
    }
    if (customPictures.length === pictureLimit) {
      showMessage("Remove a picture before adding more. The limit is " + pictureLimit + ".");
      return;
    }
    if (customPictures.some((picture) => picture.name.toLowerCase() === name.toLowerCase())) {
      showMessage("A picture with that name is already in your collection.");
      return;
    }
    button.disabled = true;
    try {
      const source = await compressPicture(file);
      if (!validPicture({ name, source })) throw new Error("Invalid compressed image");
      customPictures.push({ name, source });
      const stored = save(customPicturesKey, customPictures);
      pictureForm.reset();
      if (editing === "picture") {
        renderCustomPrompts();
        showMessage("Added " + name + ".", stored);
      }
    } catch {
      if (editing === "picture") showMessage("Couldn't load that picture. Try a different file.");
    } finally {
      button.disabled = false;
    }
  });

  window.promptLibrary = { open, round };
})();
