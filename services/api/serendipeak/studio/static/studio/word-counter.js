"use strict";

// A textarea marked data-word-counter gets a visible count of words against its data-word-limit;
// one marked data-char-counter gets a count of characters against its data-char-limit. The count
// never stops or cuts the text: a longer text is kept as typed or pasted and the server judges
// it, so the count only saves a round trip.
//
// The visible count is not a live region, since announcing every keystroke would drown the
// editor. A hidden status announces only when the text crosses the limit, after a pause.
// The script shares its global scope with the other classic scripts of the page, so it keeps its
// names to itself.
(() => {
  const countWords = (text) => {
    const trimmed = text.trim();
    return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
  };

  // The server counts characters as Unicode code points of the trimmed text, which is not the
  // number of UTF-16 units a string reports for an accent written as two code points or an emoji.
  const countCharacters = (text) => [...text.trim()].length;

  const MODES = {
    words: { count: countWords, unit: "words", subject: "description" },
    characters: { count: countCharacters, unit: "characters", subject: "summary" },
  };

  const ANNOUNCE_AFTER_MS = 800;

  const enhance = (textarea, mode, limitValue) => {
    const limit = Number(limitValue);
    if (!Number.isInteger(limit) || limit <= 0) {
      return;
    }

    const counter = document.createElement("p");
    counter.className = "field__counter";
    counter.id = `${textarea.id}_counter`;
    const status = document.createElement("p");
    status.className = "visually-hidden";
    status.setAttribute("role", "status");
    textarea.after(counter, status);

    const described = textarea.getAttribute("aria-describedby");
    textarea.setAttribute("aria-describedby", described ? `${described} ${counter.id}` : counter.id);

    let over = null;
    let announcing;
    const update = () => {
      const total = mode.count(textarea.value);
      const isOver = total > limit;
      counter.classList.toggle("field__counter--over", isOver);
      counter.textContent = isOver
        ? `${total} of ${limit} ${mode.unit}: ${total - limit} over the limit.`
        : `${total} of ${limit} ${mode.unit}.`;

      if (over !== null && over !== isOver) {
        clearTimeout(announcing);
        announcing = setTimeout(() => {
          status.textContent = isOver
            ? `The ${mode.subject} is over the ${limit} ${mode.unit.slice(0, -1)} limit.`
            : `The ${mode.subject} is within the ${limit} ${mode.unit.slice(0, -1)} limit.`;
        }, ANNOUNCE_AFTER_MS);
      }
      over = isOver;
    };

    textarea.addEventListener("input", update);
    update();
  };

  document
    .querySelectorAll("textarea[data-word-counter]")
    .forEach((textarea) => enhance(textarea, MODES.words, textarea.dataset.wordLimit));
  document
    .querySelectorAll("textarea[data-char-counter]")
    .forEach((textarea) => enhance(textarea, MODES.characters, textarea.dataset.charLimit));
})();
