"use strict";

// The example sentences of the region translation form follow the name and the article as they
// are typed. The server renders the same sentences for the saved name (region_translation_usage),
// so this only keeps them current while editing.
(() => {
  const FRAMES = [
    ["Ir", "a"],
    ["Volver", "de"],
    ["Estar", "en"],
  ];
  const CONTRACTIONS = { a: "al", de: "del" };

  const withArticle = (preposition, name, article) => {
    if (!article) {
      return `${preposition} ${name}`;
    }
    if (article === "el") {
      return `${CONTRACTIONS[preposition] || `${preposition} el`} ${name}`;
    }
    return `${preposition} ${article} ${name}`;
  };

  const form = document.querySelector("form.region-form[data-unsaved-guard]");
  const usage = document.querySelector("[data-usage]");
  const name = form && form.querySelector("input[name='name']");
  if (!form || !usage || !name) {
    return;
  }
  const list = usage.querySelector("ul");

  const update = () => {
    const text = name.value.trim();
    const checked = form.querySelector("input[name='article']:checked");
    const article = checked ? checked.value : "";
    usage.hidden = text === "";
    list.replaceChildren(
      ...FRAMES.map(([lead, preposition]) => {
        const item = document.createElement("li");
        item.lang = "es";
        item.textContent = `${lead} ${withArticle(preposition, text, article)}`;
        return item;
      }),
    );
  };

  form.addEventListener("input", update);
  form.addEventListener("change", update);
  if (!usage.hidden) {
    update();
  }
})();
