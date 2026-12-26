// The visitor's phone: the route of the guest session's claims (her card's grant: mapper-card.js), its steps and
// its walk on each floor (route-draw.js). The session ends after an hour; the page says when.
import { draw, esc } from "./route-draw.js";
const $ = (id) => document.getElementById(id);

async function main() {
  const r = await fetch("/api/guest", { credentials: "same-origin" }).then((x) => x.json()).catch(() => null);
  const route = r?.claims?.route;
  if (r?.scope !== "mapper" || !route) {
    $("note").innerHTML = `<span class="err">These directions have ended. Ask Nina at reception again.</span>`;
    return;
  }
  document.title = `To ${route.to}`;
  $("to").textContent = `To ${route.to}`;
  const until = r.expires ? new Date(r.expires) : null;
  $("ends").textContent = [route.floor, route.step_free ? "step-free" : "", until ? `until ${until.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""].filter(Boolean).join(" · ");
  $("steps").innerHTML = (route.say || []).map((s) => `<li>${esc(s)}</li>`).join("");
  const box = $("floors");
  (route.legs || []).forEach((leg, n) => {
    const h = document.createElement("h2"), cv = document.createElement("canvas");
    h.textContent = route.floors?.[leg.floor]?.name || "";
    box.append(h, cv);
    draw(cv, route, n);
  });
  $("note").textContent = "From " + (route.from || "reception") + ". Follow the signs too; ask anyone on the way.";
  if (until) setTimeout(() => location.reload(), Math.max(1000, until - Date.now() + 1000));
}
main();
