import { pickStrings } from "./i18n";
import { playTestTone } from "./tone";

const t = pickStrings(navigator.language);
document.documentElement.lang = t === pickStrings("de") ? "de" : "en";
document.title = t.title;

const title = document.getElementById("title") as HTMLElement;
const button = document.getElementById("test") as HTMLButtonElement;
const status = document.getElementById("status") as HTMLElement;
title.textContent = t.title;
button.textContent = t.testButton;

button.addEventListener("click", async () => {
  button.disabled = true;
  status.textContent = t.playing;
  try {
    await playTestTone();
  } finally {
    status.textContent = t.done;
    button.disabled = false;
  }
});
