
document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-copy]");
  if (!button) return;
  const source = document.getElementById(button.dataset.copy);
  const text = source ? source.innerText : button.dataset.copyText || "";
  try { await navigator.clipboard.writeText(text); } catch {
    const area = Object.assign(document.createElement("textarea"), { value: text });
    document.body.append(area); area.select(); document.execCommand("copy"); area.remove();
  }
  const label = button.querySelector("[data-label]");
  const was = label.textContent; label.textContent = "Copied";
  document.getElementById("announce").textContent = "Copied to the clipboard";
  setTimeout(() => { label.textContent = was; }, 2000);
});
const openTarget = () => {
  const target = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
  for (let at = target; at; at = at.parentElement?.closest("details")) { if (at.tagName === "DETAILS") at.open = true; }
  target?.scrollIntoView();
};
addEventListener("hashchange", openTarget);
openTarget();
addEventListener("beforeprint", () => document.querySelectorAll("details:not([open])").forEach((d) => { d.open = true; d.dataset.reclose = ""; }));
addEventListener("afterprint", () => document.querySelectorAll("details[data-reclose]").forEach((d) => { d.open = false; delete d.dataset.reclose; }));
