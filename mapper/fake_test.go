package mapper

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"
)

// fake is Nina as the module sees her: HTTP for real (to test servers), JSON by path, her MCP client answered by a
// table of tools, its data folder a map, her clock fixed.
type fake struct {
	t     *testing.T
	files map[string]string
	tools map[string]func(args map[string]any) (any, error) // "server tool" → its structured result
	calls []string                                          // "tool args-JSON auth stateless"
	told  []string
	logs  []string
	env   map[string]string
	now   time.Time
	// Nina's sign-in: the access token she gives ("" none held), what it was asked (specs), the files it read (read);
	// renewTo: her next token when asked to renew
	access, renewTo string
	specs, read     []string
	// project: the person's project Nina gives (`google project`; "" none); userProject: each MCP call's
	// x-goog-user-project ("" none); oldHost: a Nina whose token facility knows no `project`
	project     string
	userProject []string
	oldHost     bool
}

func (f *fake) Token(spec string, out []byte) (int, error) {
	f.specs = append(f.specs, spec)
	if spec == "google project" {
		if f.oldHost {
			return 0, errors.New("token: NAME, or NAME renew")
		}
		return copy(out, f.project), nil
	}
	if f.access == "" {
		return 0, errors.New("token: not signed in to Google")
	}
	if spec == "google renew" && f.renewTo != "" {
		f.access = f.renewTo
	}
	return copy(out, f.access), nil
}

func (f *fake) HTTP(req, out []byte) (int, int, error) {
	head, body, _ := bytes.Cut(req, []byte("\n\n"))
	lines := strings.Split(string(head), "\n")
	method, u, _ := strings.Cut(lines[0], " ")
	r, _ := http.NewRequest(method, u, bytes.NewReader(body))
	for _, l := range lines[1:] {
		k, v, _ := strings.Cut(l, ": ")
		r.Header.Set(k, v)
	}
	resp, err := http.DefaultClient.Do(r)
	if err != nil {
		return 0, 0, err
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, copy(out, b), nil
}

func (f *fake) JSON(doc []byte, path string, out []byte) (int, error) {
	var v any
	if err := json.Unmarshal(doc, &v); err != nil {
		return 0, err
	}
	count := strings.HasSuffix(path, "#")
	path = strings.TrimSuffix(strings.TrimSuffix(path, "#"), ".")
	if path != "" {
		for _, seg := range strings.Split(path, ".") {
			switch x := v.(type) {
			case map[string]any:
				var ok bool
				if v, ok = x[seg]; !ok {
					return 0, errors.New("missing")
				}
			case []any:
				k, err := strconv.Atoi(seg)
				if err != nil || k >= len(x) {
					return 0, errors.New("missing")
				}
				v = x[k]
			default:
				return 0, errors.New("missing")
			}
		}
	}
	if count {
		switch x := v.(type) {
		case map[string]any:
			return copy(out, strconv.Itoa(len(x))), nil
		case []any:
			return copy(out, strconv.Itoa(len(x))), nil
		}
		return 0, errors.New("not an array")
	}
	if s, ok := v.(string); ok {
		return copy(out, s), nil
	}
	b, _ := json.Marshal(v)
	return copy(out, b), nil
}

func (f *fake) MCP(req, out []byte) (int, error) {
	head, args, _ := bytes.Cut(req, []byte("\n\n"))
	lines := strings.Split(string(head), "\n")
	server, tool, _ := strings.Cut(lines[0], " ")
	auth, stateless, project := "", false, ""
	for _, l := range lines[1:] {
		if strings.HasPrefix(l, "Authorization: ") {
			auth = strings.TrimPrefix(l, "Authorization: ")
		}
		if strings.HasPrefix(l, "x-goog-user-project: ") {
			project = strings.TrimPrefix(l, "x-goog-user-project: ")
		}
		stateless = stateless || l == "Mcp-Form: stateless"
	}
	var a map[string]any
	if err := json.Unmarshal(args, &a); err != nil {
		f.t.Errorf("%s: its arguments are not JSON: %s", tool, args)
	}
	f.calls = append(f.calls, tool+" "+string(args)+" "+auth+" "+strconv.FormatBool(stateless))
	f.userProject = append(f.userProject, project)
	h := f.tools[server+" "+tool]
	if h == nil {
		return 0, errors.New("no tool " + tool + " at " + server)
	}
	if a == nil {
		a = map[string]any{}
	}
	a["_userProject"] = project
	v, err := h(a)
	if err != nil {
		return 0, err
	}
	b, _ := json.Marshal(v)
	return copy(out, b), nil
}

func (f *fake) DataGet(name string, out []byte) (int, error) {
	f.read = append(f.read, name)
	return copy(out, f.files[name]), nil
}

func (f *fake) Relay(from, to, out []byte) (int, int, error) {
	st, n, err := f.HTTP(from, out)
	if err != nil || st >= 300 {
		return 0, 0, errors.New("from: " + strconv.Itoa(st))
	}
	body := append([]byte(nil), out[:n]...)
	return f.HTTP(append(to, body...), out)
}

func (f *fake) Clock(out []byte) (int, error) {
	return copy(out, f.now.Format(time.RFC3339)+" Europe/Bucharest"), nil
}
func (f *fake) Tell(action string, arg []byte) error {
	f.told = append(f.told, action+" "+string(arg))
	return nil
}
func (f *fake) Log(line string)       { f.logs = append(f.logs, line) }
func (f *fake) Env(key string) string { return f.env[key] }
