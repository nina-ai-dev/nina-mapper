// The module in Nina's own module host (nina-live wasmplug), as she loads it: its settings in its environment, her
// Google sign-in by the token facility, Drive answered by a fake here (its files in memory), what it tells her kept.
// NINA_TEST_WASM: a module built already (CI's TinyGo one).
package moduletest

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/nina-ai-dev/nina-live/wasmplug"
)

var wasm []byte

func TestMain(m *testing.M) {
	if f := os.Getenv("NINA_TEST_WASM"); f != "" {
		var err error
		if wasm, err = os.ReadFile(f); err != nil {
			panic(err)
		}
		os.Exit(m.Run())
	}
	dir, err := os.MkdirTemp("", "nmp-wasm")
	if err != nil {
		panic(err)
	}
	out := filepath.Join(dir, "nina-mapper.wasm")
	cmd := exec.Command("go", "build", "-buildmode=c-shared", "-o", out, "../cmd/nina-mapper")
	cmd.Env = append(os.Environ(), "GOOS=wasip1", "GOARCH=wasm", "CGO_ENABLED=0")
	cmd.Stderr = os.Stderr
	if err := cmd.Run(); err != nil {
		panic("building the module: " + err.Error())
	}
	if wasm, err = os.ReadFile(out); err != nil {
		panic(err)
	}
	code := m.Run()
	os.RemoveAll(dir)
	os.Exit(code)
}

// drive: Google Drive's REST as the map uses it: files by id with their nina mark, every call kept.
type drive struct {
	seen  []string
	marks map[string]string // id → its appProperties nina
	body  map[string][]byte
}

func (d *drive) RoundTrip(r *http.Request) (*http.Response, error) {
	path := strings.TrimPrefix(strings.TrimPrefix(r.URL.Path, "/upload"), "/drive/v3")
	if strings.HasPrefix(r.URL.Path, "/upload") {
		path = "/upload" + path
	}
	step := r.Method + " " + path
	d.seen = append(d.seen, step)
	code, body := 200, ""
	switch {
	case r.URL.Host != "www.googleapis.com" || r.Header.Get("Authorization") != "Bearer at-1":
		code = 401
	case step == "GET /files":
		body = `{"files":[]}`
		for id, mark := range d.marks {
			if strings.Contains(r.URL.Query().Get("q"), "value='"+mark+"'") {
				body = `{"files":[{"id":"` + id + `"}]}`
			}
		}
	case step == "POST /files":
		d.marks["MAPS"] = "maps"
		body = `{"id":"MAPS"}`
	case step == "POST /upload/files":
		_, ps, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
		mr := multipart.NewReader(r.Body, ps["boundary"])
		part, _ := mr.NextPart()
		var meta struct{ AppProperties map[string]string }
		json.NewDecoder(part).Decode(&meta)
		part, _ = mr.NextPart()
		b, _ := io.ReadAll(part)
		id := strings.ToUpper(meta.AppProperties["nina"])
		d.marks[id], d.body[id] = meta.AppProperties["nina"], b
		body = `{"id":"` + id + `"}`
	case r.Method == "GET" && r.URL.Query().Get("alt") == "media" && d.body[strings.TrimPrefix(path, "/files/")] != nil:
		body = string(d.body[strings.TrimPrefix(path, "/files/")])
	default:
		code = 404
	}
	return &http.Response{StatusCode: code, Body: io.NopCloser(strings.NewReader(body)), Header: http.Header{"Content-Type": {"application/json"}}, Request: r}, nil
}

func TestTheMapInHerHost(t *testing.T) {
	d := &drive{marks: map[string]string{}, body: map[string][]byte{}}
	var told []string
	var log bytes.Buffer
	p, err := wasmplug.Load(context.Background(), wasm, wasmplug.Config{Name: "mapper", Data: t.TempDir(), Out: d, Log: &log, Tick: -1,
		Env:     map[string]string{"NINA_PLUGIN_CONFIG": `{}`},
		SignIns: []string{"google"},
		Token:   func(_ context.Context, name string, _ bool) (string, error) { return "at-1", nil },
		Tell:    func(action string, arg []byte) error { told = append(told, action+" "+string(arg)); return nil }})
	if err != nil {
		t.Fatal(err)
	}
	defer p.Close(context.Background())
	last := func(kind string) map[string]any {
		for k := len(told) - 1; k >= 0; k-- {
			var e struct {
				Kind string         `json:"kind"`
				Data map[string]any `json:"data"`
			}
			if a, ok := strings.CutPrefix(told[k], "plugin_event "); ok && json.Unmarshal([]byte(a), &e) == nil && e.Kind == kind {
				return e.Data
			}
		}
		return nil
	}
	routes, err := os.ReadFile("../mapper/testdata/routes.json")
	if err != nil {
		t.Fatal(err)
	}
	// the editor saves the site and its directions, as her panel passes its calls on (each a POST)
	site := []byte(`{"format":"nina.site/1","name":"Garden offices","buildings":[{"levels":[],"zones":[{"id":"building","class":"building","name":"Main","part_of":""}],"editor":{"version":1}}]}`)
	for _, c := range []struct {
		path string
		body []byte
	}{{"/ui/map/save/site", site}, {"/ui/map/save/routes", routes}} {
		code, b, err := p.UI(context.Background(), []byte("POST"), []byte(c.path), c.body)
		if err != nil || code != 200 || last("mapper_saved")["done"] != true {
			t.Fatalf("%s: %d %s %v %v (log %s)", c.path, code, b, err, last("mapper_saved"), &log)
		}
	}
	if string(d.body["MAP-ROUTES"]) != string(routes) || d.marks["MAP-SITE"] != "map-site" {
		t.Fatalf("in her Drive: %q", d.seen)
	}
	// her task asks the way; her card hears the route
	s, err := p.Tool(context.Background(), []byte("directions"), []byte(`{"to": "room 214"}`))
	if err != nil || !strings.Contains(string(s), "to Cedar (Ground floor)") || !strings.Contains(string(s), "3. Turn right into Cedar.") {
		t.Fatalf("directions: %s %v (log %s)", s, err, &log)
	}
	if r := last("mapper_route"); r["to"] != "Cedar" || len(r["say"].([]any)) != 3 || r["floors"].(map[string]any)["b0l0"] == nil {
		t.Fatalf("her card: %v", r)
	}
	// the editor opens what is saved: larger than the module's out-buffer, it comes on her stream
	code, b, err := p.UI(context.Background(), []byte("POST"), []byte("/ui/map/open"), nil)
	if o := last("mapper_site"); err != nil || code != 200 || o["routes"].(map[string]any)["from"] != "Reception" || o["site"].(map[string]any)["name"] != "Garden offices" {
		t.Fatalf("opened: %d %s %v %v", code, b, err, o)
	}
}
