// The map's viewport has its own document so its zoom and pointer controls stay inside the card.
if (!window.Nina?.Base) await customElements.whenDefined("nina-chat-card");
const mapURL = new URL("./mapper.html", import.meta.url);

class NinaMapperCard extends window.Nina.Base {
  setConfig(config) {
    if (this.root) return;
    this.c = config || {};
    const body = this.frame("weather", 2, "mdi:map-marker-path", "Office map",
      this.c.settings ? "Walk survey · Local drafts" : "Visitor directions");
    const full = !this.c.compact || this.c.expanded;
    const url = new URL(mapURL);
    if (this.c.settings) url.hash = "survey";
    else if (!full) url.hash = "compact";
    const view = document.createElement("iframe");
    view.title = "Interactive office map";
    view.width = "100%";
    view.height = full ? "740" : "312";
    view.setAttribute("frameborder", "0");
    view.allow = "accelerometer 'self'; gyroscope 'self'";
    view.src = url.href;
    body.append(view);
    const tools = document.createElement("div");
    tools.className = "row";
    const link = document.createElement("button");
    link.type = "button";
    link.onclick = () => window.open(this.c.settings ? url.href : mapURL.href, "_blank", "noopener");
    link.textContent = "Open full map and survey ↗";
    tools.append(link);
    body.append(tools);
    this.view = view;
  }
  getCardSize() { return this.c?.compact && !this.c.expanded ? 4 : 9; }
  connectedCallback() {
    this.observer = new IntersectionObserver(entries => {
      if (!entries[0].isIntersecting) this.view?.contentWindow?.postMessage("mapper:pause",location.origin);
    });
    this.observer.observe(this);
  }
  disconnectedCallback() {
    this.observer?.disconnect();
    super.disconnectedCallback?.();
  }
}
if (!customElements.get("nina-mapper-card")) customElements.define("nina-mapper-card",NinaMapperCard);
