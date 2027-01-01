// Package mapper is Nina's office map as a plugin (nina-live wasmplug/ABI.md): the directions from where her screen
// stands to the office's rooms, as its staff drew the floors and checked the words in the map editor (walk/, served
// by her panel at /plugins/mapper/mapper.html, a page apart from her screens), kept in her Google Drive.
//
// Nina's tool `directions` finds the place asked for and answers its steps, word for word as the office checked them;
// her screen's card draws the route and offers it to the visitor's phone (a QR code: her panel's guest session for an
// hour, web/phone.html). The editor saves through the card calls below; the module has no map logic of its own: the
// routes are computed in the editor (walk/route.js) and published there.
//
// Her panel answers a card's plugin_call with her own state, never the plugin's body: each answer reaches the page
// as a plugin event on her stream ({"ev": "plugin", "plugin": "mapper", "event": kind, ...}), which her event log
// keeps too. The map is the office's, never a person's: nothing of who asked is in it.
package mapper

import (
	"errors"
	"strconv"
	"strings"
	"time"
)

const (
	routesFormat = "nina.routes/1"
	siteFormat   = "nina.site/1"
	maxDoc       = 900 << 10 // a site file or its directions, as one card call carries it (the module's in-buffer: 1 MB)
	stale        = 10 * time.Minute
)

// G is the plugin: its settings, the published directions as last read from her Drive.
type G struct {
	H                        Host
	DriveAPI, DriveUploadAPI string // tests: a fake Drive

	folder string    // the setting maps_folder: a folder's id or link ("": her folder "Maps")
	routes []byte    // nina.routes/1 as last read or saved (nil: none yet)
	readAt time.Time // when
	last   []byte    // the last route told to her screens (a card that opens late asks for it)
}

// New reads its settings (NINA_PLUGIN_CONFIG).
func New(h Host) *G {
	g := &G{H: h}
	if c := strings.TrimSpace(h.Env("NINA_PLUGIN_CONFIG")); c != "" {
		g.folder = folderID(doc{h, []byte(c)}.s("maps_folder"))
	}
	return g
}

// folderID: a Drive folder's id from its link (…/folders/ID…) or the id itself ("" neither).
func folderID(s string) string {
	s = strings.TrimSpace(s)
	if k := strings.Index(s, "/folders/"); k >= 0 {
		s = s[k+len("/folders/"):]
	}
	if k := strings.IndexAny(s, "/?#"); k >= 0 {
		s = s[:k]
	}
	if len(s) < 10 {
		return ""
	}
	for k := 0; k < len(s); k++ {
		c := s[k]
		if !('a' <= c && c <= 'z' || 'A' <= c && c <= 'Z' || '0' <= c && c <= '9' || c == '-' || c == '_') {
			return ""
		}
	}
	return s
}

func (g *G) Start() error       { return nil }
func (g *G) Tick(now time.Time) {}
func (g *G) d(b []byte) doc     { return doc{g.H, b} }
func (g *G) published() doc     { return g.d(g.routes) }
func boolJSON(b bool) string    { return strconv.FormatBool(b) }
func (g *G) say(line string)    { g.H.Log("mapper: " + line) }
func (g *G) card(kind string, data []byte) {
	if err := g.H.Tell("plugin_event", obj("kind", kind, "data=", string(data))); err != nil {
		g.say("its card not told: " + err.Error())
	}
}

// load: the published directions, read again from her Drive when older than ten minutes (a save here is at once).
func (g *G) load() error {
	if g.routes != nil && time.Since(g.readAt) < stale {
		return nil
	}
	b, err := g.read(routesMark)
	if err != nil {
		if g.routes != nil { // her Drive away a moment: the last ones serve
			g.say("directions not read again: " + err.Error())
			return nil
		}
		return err
	}
	if b == nil {
		return errors.New("the office map has no directions yet: upload the map in her Settings (Office map)")
	}
	if g.d(b).s("format") != routesFormat {
		return errors.New("the office map's directions file is not one the editor saved (" + routesFormat + ")")
	}
	g.routes, g.readAt = b, time.Now()
	return nil
}

// Tool: her tasks' one tool, directions.
func (g *G) Tool(name string, args []byte) (string, error) {
	if name != "directions" {
		return "", errors.New("no tool " + name)
	}
	a := g.d(args)
	s, err := g.directions(a.s("to"), a.s("step_free") == "true")
	if err != nil {
		g.say(name + ": " + err.Error())
		return "", errors.New(name + ": " + err.Error())
	}
	return s, nil
}

// norm: a place's name as matched: lower case, letters and digits, single spaces; "the", "room" and "to" left out.
func norm(s string) string {
	var b []byte
	for _, w := range strings.FieldsFunc(strings.ToLower(s), func(r rune) bool {
		return !('a' <= r && r <= 'z' || '0' <= r && r <= '9' || r > 127)
	}) {
		if w == "the" || w == "room" || w == "to" {
			continue
		}
		if len(b) > 0 {
			b = append(b, ' ')
		}
		b = append(b, w...)
	}
	return string(b)
}

// place: one destination of the published directions, its routes' indexes (the shortest first).
type place struct {
	name, floor, building string
	routes                []int
}

// places: the destinations, in the file's order: one by its name, building and floor (its routes: the shortest, then
// a step-free one).
func (g *G) places() []place {
	p := g.published()
	var out []place
	for k := 0; k < p.n("routes"); k++ {
		r := i("routes", k)
		name, building := p.s(r+".name"), p.s(r+".building")
		found := false
		for j := range out {
			if out[j].name == name && out[j].building == building && out[j].floor == p.s(r+".floor") {
				out[j].routes, found = append(out[j].routes, k), true
			}
		}
		if !found {
			out = append(out, place{name: name, floor: p.s(r + ".floor"), building: building, routes: []int{k}})
		}
	}
	return out
}

// match: the places a visitor's words name: by name or one of its other words, exactly, else in part.
func (g *G) match(to string) []place {
	q := norm(to)
	if q == "" {
		return nil
	}
	all := g.places()
	p := g.published()
	var exact, part []place
	for _, pl := range all {
		names := []string{norm(pl.name)}
		r := i("routes", pl.routes[0])
		for w := 0; w < p.n(r+".words"); w++ {
			names = append(names, norm(p.s(i(r+".words", w))))
		}
		hit, near := false, false
		for _, n := range names {
			if n == "" {
				continue
			}
			hit = hit || n == q
			near = near || len(q) >= 3 && (strings.Contains(n, q) || strings.Contains(q, n) && len(n) >= 3)
		}
		if hit {
			exact = append(exact, pl)
		} else if near {
			part = append(part, pl)
		}
	}
	if len(exact) > 0 {
		return exact
	}
	return part
}

func (pl place) where(several bool) string {
	w := pl.floor
	if several && pl.building != "" {
		w = pl.building + ", " + w
	}
	return pl.name + " (" + w + ")"
}

// directions: the tool: the steps to the place asked for, told to her screen's card as well.
func (g *G) directions(to string, stepFree bool) (string, error) {
	if strings.TrimSpace(to) == "" {
		return "", errors.New("to: the place they asked for")
	}
	if err := g.load(); err != nil {
		return "", err
	}
	p := g.published()
	all := g.places()
	several := false
	for _, pl := range all {
		several = several || pl.building != all[0].building
	}
	found := g.match(to)
	switch {
	case len(found) == 0:
		names := make([]string, 0, 24)
		for k, pl := range all {
			if k == 24 {
				names = append(names, "…")
				break
			}
			names = append(names, pl.name)
		}
		return "No directions to \"" + to + "\" on the office map. Its places: " + strings.Join(names, ", ") +
			". Ask which they mean, or offer help from reception; never guess a way.", nil
	case len(found) > 1:
		names := make([]string, len(found))
		for k, pl := range found {
			names[k] = pl.where(true)
		}
		return "Several places on the office map are called that: " + strings.Join(names, "; ") + ". Ask which one they mean.", nil
	}
	pl := found[0]
	k := pl.routes[0]
	if stepFree {
		k = -1
		for _, r := range pl.routes {
			if p.s(i("routes", r)+".step_free") == "true" {
				k = r
				break
			}
		}
		if k < 0 {
			return "The office map has no step-free way to " + pl.where(several) + ": say so, and offer help from reception.", nil
		}
	}
	r := i("routes", k)
	var steps []string
	for s := 0; s < p.n(r+".say"); s++ {
		steps = append(steps, strconv.Itoa(s+1)+". "+p.s(i(r+".say", s)))
	}
	if len(steps) == 0 {
		return "", errors.New("the office map's directions to " + pl.name + " have no words")
	}
	g.show(r, pl)
	free := ""
	if p.s(r+".step_free") == "true" {
		free = ", step-free"
	}
	return "Directions from " + p.s("from") + " to " + pl.where(several) + free + ", as the office checked them (say them as they are): " +
		strings.Join(steps, " ") + " Her screen shows the route, with a QR code the visitor can scan to follow it on their phone for an hour.", nil
}

// show: the route at r told to her screens: its words, its walk on each floor and those floors' grids.
func (g *G) show(r string, pl place) {
	p := g.published()
	floors := []byte{'{'}
	seen := map[string]bool{}
	for l := 0; l < p.n(r+".legs"); l++ {
		f := p.s(i(r+".legs", l) + ".floor")
		if f == "" || seen[f] || !p.has("floors."+f) {
			continue
		}
		seen[f] = true
		if len(floors) > 1 {
			floors = append(floors, ',')
		}
		floors = append(append(q(floors, f), ':'), p.s("floors."+f)...)
	}
	floors = append(floors, '}')
	say, legs := p.s(r+".say"), p.s(r+".legs")
	g.last = obj("site", p.s("site"), "from", p.s("from"), "to", pl.name, "building", pl.building, "floor", pl.floor,
		"step_free=", boolJSON(p.s(r+".step_free") == "true"), "say=", say, "legs=", legs, "floors=", string(floors))
	g.card("mapper_route", g.last)
}

// UI: its pages' calls (nina_ui; each a POST through her panel, each answered on her stream as well):
//
//	/ui/route            the last route again (her card, opened late)
//	/ui/map/state        what is published: {site, from, places, saved} or {error}           → mapper_state
//	/ui/map/plan         her page's map: {site, from, places: [{name, building, floor}], floors} or {error} → mapper_plan
//	/ui/map/open         the site file and its directions, for the editor                    → mapper_site
//	/ui/map/save/site    body: the editor's site file (nina.site/1), merged into hers by building → mapper_saved
//	/ui/map/save/routes  body: its directions (nina.routes/1); Nina says them from now on     → mapper_saved
func (g *G) UI(method, path string, body []byte) (int, []byte) {
	if method != "POST" && method != "GET" {
		return 405, obj("error", "a card call is a POST")
	}
	switch path {
	case "/ui/route":
		if g.last == nil {
			return 200, []byte(`{"none":true}`)
		}
		g.card("mapper_route", g.last)
		return 200, []byte(`{"told":true}`)
	case "/ui/map/state":
		return g.answer("mapper_state", g.state())
	case "/ui/map/plan":
		return g.answer("mapper_plan", g.plan())
	case "/ui/map/open":
		return g.answer("mapper_site", g.open())
	case "/ui/map/save/site":
		return g.answer("mapper_saved", g.saveSite(body))
	case "/ui/map/save/routes":
		return g.answer("mapper_saved", g.saveRoutes(body))
	}
	return 404, obj("error", "no such card call: "+method+" "+path)
}

// answer: told to her stream, where the page reads it; the call's own answer is the same when short, else only
// {"told": true} (an opened map is larger than the module's out-buffer, and her panel answers the page with her
// state anyway).
func (g *G) answer(kind string, b []byte) (int, []byte) {
	g.card(kind, b)
	if len(b) > 16<<10 {
		return 200, []byte(`{"told":true}`)
	}
	return 200, b
}

// fail, plain: a card's error in plain words (plain), the error itself in her log first.
func (g *G) fail(err error) []byte { return obj("error", g.plain(err)) }
func (g *G) plain(err error) string {
	if p := plain(err); p != err.Error() {
		g.say(err.Error())
		return p
	}
	return err.Error()
}

// plain: what her card says of an error, in the person's words; the error itself goes to her log (say). The user,
// 2027-01-01: "dial tcp [2001:…]:443: network is unreachable" and Google's invalid_grant on her Settings page.
func plain(err error) string {
	m := err.Error()
	low := strings.ToLower(m)
	switch {
	case strings.Contains(low, "invalid_grant"), strings.Contains(low, "consent_required"), strings.Contains(low, "sign in again"),
		strings.Contains(low, "no google sign-in"), strings.Contains(low, "holds no google sign-in"):
		return "Nina's Google sign-in needs renewing: sign in again in her Settings (Google), and this card asks again."
	case strings.Contains(low, "dial tcp"), strings.Contains(low, "unreachable"), strings.Contains(low, "no such host"),
		strings.Contains(low, "i/o timeout"), strings.Contains(low, "connection refused"), strings.Contains(low, "connection reset"),
		strings.Contains(low, "deadline exceeded"), strings.Contains(low, "tls handshake"):
		return "Google Drive can't be reached just now (is the internet on?). Nina tries again the next time this card opens."
	}
	return m
}

func (g *G) state() []byte {
	if err := g.load(); err != nil {
		return g.fail(err)
	}
	p := g.published()
	return obj("site", p.s("site"), "from", p.s("from"), "saved", p.s("saved"), "places=", strconv.Itoa(len(g.places())))
}

// plan: what her page shows before anyone asks the way: the places Nina knows and the floors their routes cross.
func (g *G) plan() []byte {
	if err := g.load(); err != nil {
		return g.fail(err)
	}
	p := g.published()
	places := []byte{'['}
	for k, pl := range g.places() {
		if k > 0 {
			places = append(places, ',')
		}
		places = append(places, obj("name", pl.name, "building", pl.building, "floor", pl.floor)...)
	}
	places = append(places, ']')
	floors := []byte{'{'}
	seen := map[string]bool{}
	for k := 0; k < p.n("routes"); k++ {
		r := i("routes", k)
		for l := 0; l < p.n(r+".legs"); l++ {
			f := p.s(i(r+".legs", l) + ".floor")
			if f == "" || seen[f] || !p.has("floors."+f) {
				continue
			}
			seen[f] = true
			if len(floors) > 1 {
				floors = append(floors, ',')
			}
			floors = append(append(q(floors, f), ':'), p.s("floors."+f)...)
		}
	}
	floors = append(floors, '}')
	return obj("site", p.s("site"), "from", p.s("from"), "places=", string(places), "floors=", string(floors))
}

func (g *G) open() []byte {
	site, err := g.read(siteMark)
	if err != nil {
		return g.fail(err)
	}
	if site == nil {
		return obj("error", "no office map saved to Nina yet")
	}
	routes, err := g.read(routesMark)
	if err != nil {
		return g.fail(err)
	}
	if routes == nil {
		routes = []byte("null")
	}
	return obj("site=", string(site), "routes=", string(routes))
}

func (g *G) saveSite(body []byte) []byte {
	d := g.d(body)
	if len(body) > maxDoc {
		return obj("what", "site", "error", "the site file is larger than Nina keeps ("+strconv.Itoa(maxDoc>>10)+" KB): download it instead")
	}
	if d.s("format") != siteFormat || d.s("name") == "" {
		return obj("what", "site", "error", "not a site file of the editor's ("+siteFormat+", with its name)")
	}
	old, err := g.read(siteMark)
	if err != nil {
		return obj("what", "site", "error", g.plain(err))
	}
	merged, m, err := g.merge(old, body)
	if err != nil {
		return obj("what", "site", "error", g.plain(err))
	}
	if len(merged) > maxDoc {
		return obj("what", "site", "error", "the site with the buildings Nina keeps is larger than she keeps ("+strconv.Itoa(maxDoc>>10)+" KB)")
	}
	if err := g.keep(siteMark, d.s("name")+" (site).json", merged); err != nil {
		return obj("what", "site", "error", g.plain(err))
	}
	g.say("the office map's site file kept in her Drive: " + strconv.Itoa(len(m.added)) + " buildings added, " +
		strconv.Itoa(len(m.replaced)) + " replaced, " + strconv.Itoa(len(m.kept)) + " kept")
	return obj("what", "site", "done=", "true", "added=", strs(m.added), "replaced=", strs(m.replaced), "kept=", strs(m.kept),
		"other=", strconv.FormatBool(m.other))
}

// merged: what an upload did to the site Nina keeps, by building name.
type merged struct {
	added, replaced, kept []string
	other                 bool // another site's file: it replaced hers
}

// merge: the uploaded site file into the one she keeps (old; nil: none yet). The tree is site → buildings → floors:
// a building of the upload takes the place of hers of the same name, a new one is added, hers the upload leaves out
// stay as they are. A building is the editor's own document (its floors' grids, spaces, doors and ids together), so it
// is merged whole: an uploaded building that lacks a floor of hers is refused, never a floor lost. Another site's
// file (another name) is that site, and replaces hers.
func (g *G) merge(old, up []byte) ([]byte, merged, error) {
	var m merged
	u := g.d(up)
	nu := u.n("buildings")
	if nu == 0 {
		return nil, m, errors.New("the site file has no buildings")
	}
	names, upIdx := make([]string, nu), map[string]int{}
	for k := 0; k < nu; k++ {
		names[k] = buildingName(u, i("buildings", k))
		if names[k] == "" {
			return nil, m, errors.New("building " + strconv.Itoa(k+1) + " of the site file has no name")
		}
		if _, dup := upIdx[names[k]]; dup {
			return nil, m, errors.New("two buildings named " + names[k] + " in the site file")
		}
		upIdx[names[k]] = k
	}
	o := g.d(old)
	if old == nil || o.s("name") != u.s("name") {
		m.added, m.other = names, old != nil
		return up, m, nil
	}
	var parts []string
	used := map[int]bool{}
	for k := 0; k < o.n("buildings"); k++ {
		path := i("buildings", k)
		name := buildingName(o, path)
		j, ok := upIdx[name]
		if !ok {
			parts, m.kept = append(parts, o.s(path)), append(m.kept, name)
			continue
		}
		have := floorNames(u, i("buildings", j))
		for f := range floorNames(o, path) {
			if !have[f] {
				return nil, m, errors.New("the file's " + name + " has no floor " + f + ", which Nina keeps: open her map " +
					"(Download the map she keeps), add to it in the map editor, save it, and upload that")
			}
		}
		parts, m.replaced, used[j] = append(parts, u.s(i("buildings", j))), append(m.replaced, name), true
	}
	for k := 0; k < nu; k++ {
		if !used[k] {
			parts, m.added = append(parts, u.s(i("buildings", k))), append(m.added, names[k])
		}
	}
	kv := []string{"format", siteFormat, "name", u.s("name"), "buildings=", "[" + strings.Join(parts, ",") + "]"}
	if u.has("geography") {
		kv = append(kv, "geography=", u.s("geography"))
	} else if o.has("geography") {
		kv = append(kv, "geography=", o.s("geography"))
	}
	return obj(kv...), m, nil
}

// buildingName: the name of the building zone of the editor's building document at path ("" none).
func buildingName(d doc, path string) string {
	for k := 0; k < d.n(path+".zones"); k++ {
		z := i(path+".zones", k)
		if d.s(z+".class") == "building" {
			return d.s(z + ".name")
		}
	}
	return ""
}

// floorNames: the names of the building's floors (its storey zones).
func floorNames(d doc, path string) map[string]bool {
	out := map[string]bool{}
	for k := 0; k < d.n(path+".zones"); k++ {
		z := i(path+".zones", k)
		if d.s(z+".class") == "storey" {
			out[d.s(z+".name")] = true
		}
	}
	return out
}

func (g *G) saveRoutes(body []byte) []byte {
	d := g.d(body)
	if len(body) > maxDoc {
		return obj("what", "routes", "error", "the directions are larger than Nina keeps ("+strconv.Itoa(maxDoc>>10)+" KB)")
	}
	if d.s("format") != routesFormat || d.s("site") == "" || d.s("from") == "" {
		return obj("what", "routes", "error", "not directions of the editor's ("+routesFormat+", with its site and her place)")
	}
	for k := 0; k < d.n("routes"); k++ {
		r := i("routes", k)
		if d.s(r+".name") == "" || d.n(r+".say") == 0 {
			return obj("what", "routes", "error", "a direction without its place or its words (number "+strconv.Itoa(k+1)+")")
		}
	}
	if err := g.keep(routesMark, d.s("site")+" (directions).json", body); err != nil {
		return obj("what", "routes", "error", g.plain(err))
	}
	g.routes, g.readAt = append([]byte(nil), body...), time.Now()
	g.say("the office map's directions kept in her Drive: " + strconv.Itoa(len(g.places())) + " places")
	return obj("what", "routes", "done=", "true", "places=", strconv.Itoa(len(g.places())))
}
