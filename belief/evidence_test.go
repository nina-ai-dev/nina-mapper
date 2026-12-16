package belief

import (
	"fmt"
	"math"
	"os"
	"os/exec"
	"slices"
	"strings"
	"testing"
)

var door = Claim{"p1-to-p11", "connects", "plan-3"}
var lift = Claim{"east", "blocked", "check-7"}

func report(c Claim, id, finding string) Observation {
	return Observation{Claim: c, ID: id, Root: id, Observed: 60, Until: 3660, Finding: finding}
}

func estimate(t *testing.T, key Claim, when int64, events ...Observation) Estimate {
	t.Helper()
	got, err := Replay(key, when, events)
	if err != nil {
		t.Fatal(err)
	}
	return got
}

func TestIndependentRoots(t *testing.T) {
	first := report(door, "walk-a", "supports")
	copyOfFirst := report(door, "email", "supports")
	copyOfFirst.Root = first.ID
	other := report(door, "walk-b", "supports")
	unseen := report(door, "partial-plan", "unobserved")
	one := estimate(t, door, 60, first, first, copyOfFirst, unseen)
	if one.Roots != 1 || math.Abs(one.Support-2.0/3) > 1e-6 || one.Level != "mid" {
		t.Fatal(one)
	}
	two := estimate(t, door, 60, other, first)
	if two.Roots != 2 || math.Abs(two.Support-0.8) > 1e-6 || two.Level != "high" {
		t.Fatal(two)
	}
	if two != estimate(t, door, 60, first, copyOfFirst, other) {
		t.Fatal("arrival order or copy changed projection")
	}
	if got := estimate(t, door, 60, copyOfFirst, unseen); got.Level != "unknown" {
		t.Fatal(got)
	}
	if _, err := Replay(door, 60, []Observation{first, report(door, "walk-a", "opposes")}); err == nil {
		t.Fatal("mutated event ID")
	}
}

func TestExpiryAndScope(t *testing.T) {
	a, b := report(lift, "a", "supports"), report(lift, "b", "supports")
	if got := estimate(t, lift, 60, a, b); got.Level != "high" {
		t.Fatal(got)
	}
	if got := estimate(t, lift, 960, a, b); got.Level != "mid" {
		t.Fatal(got)
	}
	for _, when := range []int64{59, 3660} {
		if got := estimate(t, lift, when, a, b); got.Level != "unknown" {
			t.Fatal(got)
		}
	}
	for _, key := range []Claim{door, {"east", "blocked", "check-8"}, {"west", "blocked", "check-7"}} {
		if got := estimate(t, key, 60, a, b); got.Roots != 0 {
			t.Fatal(got)
		}
	}
	if _, err := Replay(Claim{"east", "visitor_permission", "check-7"}, 60, nil); err == nil {
		t.Fatal("scored a permission")
	}
	a.Claim, b.Claim = door, door
	if got := estimate(t, door, 960, a, b); got.Level != "high" {
		t.Fatal(got)
	}
}

func TestConflictEvenWithMajority(t *testing.T) {
	ev := []Observation{report(door, "against", "opposes")}
	for i := 0; i < 10; i++ {
		ev = append(ev, report(door, fmt.Sprint(i), "supports"))
	}
	got := estimate(t, door, 60, ev...)
	if got.Level != "high" || got.Reading() != "conflicting" {
		t.Fatal(got)
	}
}

// Exercise the numerical host → level → Metis action boundary, without the live office.
func TestMetisInspection(t *testing.T) {
	metis := os.Getenv("METIS")
	if metis == "" {
		t.Skip("set METIS to the path to the Metis shell")
	}
	listing := Claim{"engineering-welcome", "label_matches", "directory-2"}
	for _, tc := range []struct {
		findings     []string
		wantA, wantB string
	}{
		{nil, "ask_scope(patcha)", "ask_scope(patchb)"},
		{[]string{"opposes", "opposes"}, "check_counterexample(patcha)", "check_counterexample(patchb)"},
		{[]string{"supports"}, "seek_independent_report(patcha)", "seek_independent_report(patchb)"},
		{[]string{"supports", "supports"}, "suggest_check(patcha,walk_passage)", "suggest_check(patchb,check_directory)"},
		{[]string{"supports", "supports", "opposes"}, "reconcile_reports(patcha)", "reconcile_reports(patchb)"},
	} {
		var events []Observation
		for i, finding := range tc.findings {
			events = append(events, report(door, fmt.Sprint("walk", i), finding),
				report(listing, fmt.Sprint("listing", i), finding))
		}
		a := estimate(t, door, 60, events...).Reading()
		b := estimate(t, listing, 60, events...).Reading()
		cmd := exec.Command(metis, "inspect.llp")
		cmd.Stdin = strings.NewReader(fmt.Sprintf(`member passage_change patcha
member listing_change patchb
assert inquiry(patcha)
assert inquiry(patchb)
assert evidence_level(patcha,%s)
assert evidence_level(patchb,%s)
run 20
state
`, a, b))
		out, err := cmd.CombinedOutput()
		state := strings.Fields(string(out))
		if err != nil || !slices.Contains(state, tc.wantA) || !slices.Contains(state, tc.wantB) || strings.Contains(string(out), "commit_request") {
			t.Fatalf("%s / %s: %v\n%s", a, b, err, out)
		}
		t.Logf("%s → %s and %s", a, tc.wantA, tc.wantB)
	}
}

func TestClarifyOnlyPublicSigns(t *testing.T) {
	signs := map[string]Sign{
		"p1":  {"Reception", true, []string{"front", "desk"}},
		"p6":  {"Garden exit", true, []string{"garden", "exit"}},
		"p7":  {"Garden entrance", true, []string{"garden", "entrance"}},
		"p10": {"Records", false, []string{"garden", "records"}},
	}
	for _, tc := range []struct {
		words []string
		want  string
	}{
		{nil, "Reception|Garden exit|Garden entrance"},
		{[]string{"records"}, "Reception|Garden exit|Garden entrance"},
		{[]string{"garden", "garden"}, "Garden exit|Garden entrance|Reception"},
		{[]string{"garden", "entrance"}, "Garden entrance|Garden exit|Reception"},
		{[]string{"garden", "garden", "front"}, "Reception|Garden exit|Garden entrance"},
	} {
		if got := strings.Join(Clarify(signs, tc.words), "|"); got != tc.want {
			t.Errorf("%v: %s, expected %s", tc.words, got, tc.want)
		}
	}
}
