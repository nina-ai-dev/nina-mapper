package mapper

import (
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"
)

// drive is a fake Google Drive: folders and files by id, each with its appProperties nina mark, its parent and
// its bytes; the calls seen, as "METHOD /path".
type drive struct {
	t     *testing.T
	files map[string]*file
	seen  []string
	next  int
	fail  string // a call that answers 500 ("GET /files": every query)
}

type file struct {
	name, mark, parent, mime string
	body                     []byte
}

func (d *drive) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	step := r.Method + " " + r.URL.Path
	d.seen = append(d.seen, step)
	if r.Header.Get("Authorization") != "Bearer at-1" {
		http.Error(w, `{"error":{"message":"no token"}}`, 401)
		return
	}
	if d.fail != "" && strings.HasPrefix(step, d.fail) {
		http.Error(w, `{"error":{"message":"Drive is down"}}`, 500)
		return
	}
	id := func() string { d.next++; return "F" + strconv.Itoa(d.next) }
	switch {
	case step == "GET /files":
		q := r.URL.Query().Get("q")
		for fid, f := range d.files {
			if strings.Contains(q, "value='"+f.mark+"'") && (!strings.Contains(q, "' in parents") || strings.Contains(q, "'"+f.parent+"' in parents")) {
				json.NewEncoder(w).Encode(map[string]any{"files": []any{map[string]string{"id": fid}}})
				return
			}
		}
		io.WriteString(w, `{"files":[]}`)
	case step == "POST /files": // a folder
		var m struct {
			Name, MimeType string
			AppProperties  map[string]string
		}
		json.NewDecoder(r.Body).Decode(&m)
		fid := id()
		d.files[fid] = &file{name: m.Name, mark: m.AppProperties["nina"], mime: m.MimeType}
		io.WriteString(w, `{"id":"`+fid+`"}`)
	case step == "POST /upload/files" || strings.HasPrefix(step, "PATCH /upload/files/"):
		_, ps, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
		mr := multipart.NewReader(r.Body, ps["boundary"])
		part, _ := mr.NextPart()
		var m struct {
			Name          string
			Parents       []string
			AppProperties map[string]string
		}
		json.NewDecoder(part).Decode(&m)
		part, _ = mr.NextPart()
		body, _ := io.ReadAll(part)
		fid := strings.TrimPrefix(r.URL.Path, "/upload/files/")
		if r.Method == "POST" {
			fid = id()
			d.files[fid] = &file{mark: m.AppProperties["nina"], parent: m.Parents[0]}
		}
		f := d.files[fid]
		if f == nil {
			http.Error(w, `{"error":{"message":"no such file"}}`, 404)
			return
		}
		f.name, f.body = m.Name, body
		io.WriteString(w, `{"id":"`+fid+`"}`)
	case r.Method == "GET" && strings.HasPrefix(r.URL.Path, "/files/") && r.URL.Query().Get("alt") == "media":
		f := d.files[strings.TrimPrefix(r.URL.Path, "/files/")]
		if f == nil {
			http.Error(w, `{"error":{"message":"no such file"}}`, 404)
			return
		}
		w.Write(f.body)
	default:
		d.t.Errorf("unexpected Drive call %s %s", r.Method, r.URL)
		http.Error(w, `{"error":{"message":"unexpected"}}`, 400)
	}
}

func setup(t *testing.T, cfg string) (*G, *fake, *drive) {
	t.Helper()
	d := &drive{t: t, files: map[string]*file{}}
	s := httptest.NewServer(d)
	t.Cleanup(s.Close)
	f := &fake{t: t, files: map[string]string{}, env: map[string]string{"NINA_PLUGIN_CONFIG": cfg}, access: "at-1"}
	g := New(f)
	g.DriveAPI, g.DriveUploadAPI = s.URL, s.URL+"/upload"
	return g, f, d
}

func fixture(t *testing.T) []byte {
	b, err := os.ReadFile("testdata/routes.json")
	if err != nil {
		t.Fatal(err)
	}
	return b
}

var site = siteFile("Garden offices", bld("Main", "Ground"))

// bld: an editor building document, as far as the merge reads it: its building zone and its floors (storeys).
func bld(name string, floors ...string) string {
	z := `{"id":"building","class":"building","name":"` + name + `","part_of":""}`
	for k, f := range floors {
		z += `,{"id":"storey` + strconv.Itoa(k+1) + `","class":"storey","name":"` + f + `","part_of":"building"}`
	}
	return `{"levels":[],"zones":[` + z + `],"editor":{"version":1}}`
}

func siteFile(name string, buildings ...string) string {
	return `{"format":"nina.site/1","name":"` + name + `","buildings":[` + strings.Join(buildings, ",") + `]}`
}

// told: the data of the plugin event of kind told last (nil: none)
func told(f *fake, kind string) map[string]any {
	for k := len(f.told) - 1; k >= 0; k-- {
		var e struct {
			Kind string         `json:"kind"`
			Data map[string]any `json:"data"`
		}
		if a, ok := strings.CutPrefix(f.told[k], "plugin_event "); ok && json.Unmarshal([]byte(a), &e) == nil && e.Kind == kind {
			return e.Data
		}
	}
	return nil
}

func call(t *testing.T, g *G, f *fake, path, body, kind string) map[string]any {
	t.Helper()
	n := len(f.told)
	code, b := g.UI("POST", path, []byte(body))
	if code != 200 {
		t.Fatalf("%s: %d %s", path, code, b)
	}
	if len(f.told) == n {
		t.Fatalf("%s: its page not told", path)
	}
	m := told(f, kind)
	var a map[string]any
	json.Unmarshal(b, &a)
	if m == nil || len(m) != len(a) && !(len(b) == len(`{"told":true}`) && a["told"] == true) {
		t.Fatalf("%s: told %v, answered %s", path, m, b)
	}
	return m
}

func TestNoMapYet(t *testing.T) {
	g, f, _ := setup(t, `{}`)
	if _, err := g.Tool("directions", []byte(`{"to": "Studio"}`)); err == nil || !strings.Contains(err.Error(), "no directions yet") {
		t.Fatalf("%v", err)
	}
	if m := call(t, g, f, "/ui/map/state", "", "mapper_state"); !strings.Contains(m["error"].(string), "no directions yet") {
		t.Fatalf("%v", m)
	}
	if m := call(t, g, f, "/ui/map/plan", "", "mapper_plan"); !strings.Contains(m["error"].(string), "no directions yet") {
		t.Fatalf("her page's map: %v", m)
	}
	if m := call(t, g, f, "/ui/map/open", "", "mapper_site"); m["error"] != "no office map saved to Nina yet" {
		t.Fatalf("%v", m)
	}
}

func TestSavedThenSaid(t *testing.T) {
	g, f, d := setup(t, `{}`)
	if m := call(t, g, f, "/ui/map/save/site", site, "mapper_saved"); m["done"] != true || m["what"] != "site" {
		t.Fatalf("site: %v", m)
	}
	if m := call(t, g, f, "/ui/map/save/routes", string(fixture(t)), "mapper_saved"); m["done"] != true || m["places"] != 8.0 {
		t.Fatalf("routes: %v", m)
	}
	// her folder "Maps", the two files in it, each by its mark
	var folder, siteF, routesF *file
	for _, x := range d.files {
		switch x.mark {
		case "maps":
			folder = x
		case "map-site":
			siteF = x
		case "map-routes":
			routesF = x
		}
	}
	if folder == nil || folder.name != "Maps" || folder.mime != folderMime || siteF == nil || siteF.name != "Garden offices (site).json" ||
		routesF == nil || routesF.name != "Garden offices (directions).json" || string(routesF.body) != string(fixture(t)) || siteF.parent != routesF.parent {
		t.Fatalf("in her Drive: %+v %+v %+v", folder, siteF, routesF)
	}
	// saved again: replaced, not a second file
	call(t, g, f, "/ui/map/save/routes", string(fixture(t)), "mapper_saved")
	if len(d.files) != 3 || !strings.Contains(strings.Join(d.seen, ","), "PATCH /upload/files/") {
		t.Fatalf("saved again: %d files, %q", len(d.files), d.seen)
	}

	// her page's map before anyone asks: the places, once each, and both floors their routes cross
	pm := call(t, g, f, "/ui/map/plan", "", "mapper_plan")
	pls, _ := pm["places"].([]any)
	fl, _ := pm["floors"].(map[string]any)
	names := map[string]int{}
	for _, x := range pls {
		names[x.(map[string]any)["name"].(string)]++
	}
	if pm["from"] != "Reception" || len(pls) != 8 || names["Studio"] != 1 || names["Boardroom"] != 1 || len(fl) != 2 || fl["b0l0"] == nil || fl["b0l1"] == nil {
		t.Fatalf("her page's map: %d places %v, floors %d", len(pls), names, len(fl))
	}

	s, err := g.Tool("directions", []byte(`{"to": "the studio"}`))
	want := "Directions from Reception to Studio (Ground floor), step-free, as the office checked them (say them as they are): " +
		"1. From Reception, go out into the Gallery. 2. Turn left along the Gallery about 9 m. 3. Turn left into Studio."
	if err != nil || !strings.HasPrefix(s, want) || !strings.Contains(s, "QR code") {
		t.Fatalf("%q %v", s, err)
	}
	r := told(f, "mapper_route")
	floors, _ := r["floors"].(map[string]any)
	if r["to"] != "Studio" || r["from"] != "Reception" || r["step_free"] != true || len(r["say"].([]any)) != 3 || len(floors) != 1 || floors["b0l0"] == nil {
		t.Fatalf("her card: %v", r)
	}
	// a room by its number (Cedar's other word), the shortest by stairs, step-free by the lift
	if s, _ := g.Tool("directions", []byte(`{"to": "Room 214"}`)); !strings.Contains(s, "to Cedar (Ground floor)") {
		t.Fatalf("by its number: %q", s)
	}
	if s, _ := g.Tool("directions", []byte(`{"to": "boardroom"}`)); !strings.Contains(s, "Take the stairs up to First floor.") || strings.Contains(s, "step-free") {
		t.Fatalf("the shortest: %q", s)
	}
	s, _ = g.Tool("directions", []byte(`{"to": "boardroom", "step_free": true}`))
	if !strings.Contains(s, "step-free") || !strings.Contains(s, "Take Lift A up to First floor.") {
		t.Fatalf("step-free: %q", s)
	}
	if r := told(f, "mapper_route"); len(r["floors"].(map[string]any)) != 2 || len(r["legs"].([]any)) != 2 {
		t.Fatalf("two floors on her card: %v", r)
	}
	// a place not on the map: its places named, never a way guessed
	if s, _ := g.Tool("directions", []byte(`{"to": "the canteen"}`)); !strings.HasPrefix(s, `No directions to "the canteen"`) || !strings.Contains(s, "Boardroom") || strings.Contains(s, "1. ") {
		t.Fatalf("unknown: %q", s)
	}
	// her card opened late: the last route again
	n := len(f.told)
	g.UI("POST", "/ui/route", nil)
	if len(f.told) != n+1 || told(f, "mapper_route")["to"] != "Boardroom" {
		t.Fatalf("the last route: %q", f.told[n:])
	}
	// the editor opens what is saved
	m := call(t, g, f, "/ui/map/open", "", "mapper_site")
	if m["site"].(map[string]any)["name"] != "Garden offices" || m["routes"].(map[string]any)["from"] != "Reception" {
		t.Fatalf("opened: %v", m)
	}
	if m := call(t, g, f, "/ui/map/state", "", "mapper_state"); m["site"] != "Garden offices" || m["places"] != 8.0 {
		t.Fatalf("state: %v", m)
	}
}

func TestSeveralOfOneName(t *testing.T) {
	g, f, _ := setup(t, `{}`)
	pine := `"name":"Pine","words":[],"building":"Garden offices","floor":"Ground floor"`
	if !strings.Contains(string(fixture(t)), pine) {
		t.Fatal("the fixture changed")
	}
	two := strings.Replace(string(fixture(t)), pine, `"name":"Studio","words":[],"building":"Garden offices","floor":"First floor"`, 1)
	call(t, g, f, "/ui/map/save/routes", two, "mapper_saved")
	s, _ := g.Tool("directions", []byte(`{"to": "studio"}`))
	if !strings.HasPrefix(s, "Several places on the office map are called that: Studio") || strings.Contains(s, "1. ") {
		t.Fatalf("%q", s)
	}
}

func TestOnlyTheEditorsFiles(t *testing.T) {
	g, f, d := setup(t, `{}`)
	for path, body := range map[string]string{
		"/ui/map/save/site":   `{"format":"other","name":"x"}`,
		"/ui/map/save/routes": `{"format":"nina.routes/1","site":"x","from":"Reception","routes":[{"name":"Studio","say":[]}]}`,
	} {
		if m := call(t, g, f, path, body, "mapper_saved"); m["error"] == nil || m["done"] != nil {
			t.Fatalf("%s: %v", path, m)
		}
	}
	big := `{"format":"nina.site/1","name":"x","pad":"` + strings.Repeat("x", maxDoc) + `"}`
	if m := call(t, g, f, "/ui/map/save/site", big, "mapper_saved"); !strings.Contains(m["error"].(string), "larger") {
		t.Fatalf("too large: %v", m)
	}
	if len(d.files) != 0 {
		t.Fatalf("kept: %v", d.files)
	}
	if code, _ := g.UI("POST", "/ui/maps", nil); code != 404 {
		t.Fatal("an unknown call answered")
	}
}

func TestDriveAwayTheLastServe(t *testing.T) {
	g, f, d := setup(t, `{}`)
	call(t, g, f, "/ui/map/save/routes", string(fixture(t)), "mapper_saved")
	g.readAt = g.readAt.Add(-2 * stale)
	d.fail = "GET /files"
	if s, err := g.Tool("directions", []byte(`{"to": "Library"}`)); err != nil || !strings.Contains(s, "into Library") {
		t.Fatalf("%q %v", s, err)
	}
	// a token refused once: a new one, the call again
	g2, f2, d2 := setup(t, `{}`)
	_ = d2
	f2.access, f2.renewTo = "old", "at-1"
	if m := call(t, g2, f2, "/ui/map/save/site", site, "mapper_saved"); m["done"] != true {
		t.Fatalf("renewed: %v %q", m, f2.specs)
	}
}

func TestTheSettingsFolder(t *testing.T) {
	g, _, _ := setup(t, `{"maps_folder": "https://drive.google.com/drive/folders/1AbCdEfGhIjK?usp=sharing"}`)
	if g.folder != "1AbCdEfGhIjK" {
		t.Fatalf("%q", g.folder)
	}
	for _, s := range []string{"", "not a folder", "short"} {
		if folderID(s) != "" {
			t.Fatalf("%q read as a folder", s)
		}
	}
}

func TestNorm(t *testing.T) {
	for in, want := range map[string]string{"The Studio!": "studio", "room 214": "214", "Lift  A": "lift a", "to the Boardroom": "boardroom"} {
		if got := norm(in); got != want {
			t.Fatalf("%q: %q", in, got)
		}
	}
}

// An upload extends the site she keeps: by building, the upload's in place of hers of that name, new ones added,
// hers left out kept; a building that would lose a floor of hers refused; another site's file replaces hers.
func TestMergedByBuilding(t *testing.T) {
	g, f, d := setup(t, `{}`)
	kept := func() doc {
		for _, x := range d.files {
			if x.mark == "map-site" {
				return doc{f, x.body}
			}
		}
		t.Fatal("no site file in her Drive")
		return doc{}
	}
	names := func(k doc) string {
		var out []string
		for j := 0; j < k.n("buildings"); j++ {
			out = append(out, buildingName(k, i("buildings", j)))
		}
		return strings.Join(out, ",")
	}
	if m := call(t, g, f, "/ui/map/save/site", siteFile("Campus", bld("North", "Ground"), bld("South", "Ground")), "mapper_saved"); m["done"] != true {
		t.Fatalf("first: %v", m)
	}
	m := call(t, g, f, "/ui/map/save/site", siteFile("Campus", bld("North", "Ground", "First"), bld("East", "Ground")), "mapper_saved")
	if m["done"] != true || fmt.Sprint(m["replaced"]) != "[North]" || fmt.Sprint(m["added"]) != "[East]" || fmt.Sprint(m["kept"]) != "[South]" {
		t.Fatalf("extended: %v", m)
	}
	k := kept()
	if names(k) != "North,South,East" || !floorNames(k, "buildings.0")["First"] || k.s("format") != "nina.site/1" || k.s("name") != "Campus" {
		t.Fatalf("kept: %s %s", names(k), k.b)
	}
	m = call(t, g, f, "/ui/map/save/site", siteFile("Campus", bld("North", "Ground")), "mapper_saved")
	if m["done"] == true || !strings.Contains(m["error"].(string), "no floor First") || !floorNames(kept(), "buildings.0")["First"] {
		t.Fatalf("a floor lost: %v", m)
	}
	for _, bad := range []string{siteFile("Campus"), siteFile("Campus", bld("")), siteFile("Campus", bld("A", "G"), bld("A", "G"))} {
		if m := call(t, g, f, "/ui/map/save/site", bad, "mapper_saved"); m["done"] == true {
			t.Fatalf("taken: %s", bad)
		}
	}
	m = call(t, g, f, "/ui/map/save/site", siteFile("Riverside", bld("Tower", "Ground")), "mapper_saved")
	if m["done"] != true || m["other"] != true || names(kept()) != "Tower" {
		t.Fatalf("another site: %v %s", m, names(kept()))
	}
}
