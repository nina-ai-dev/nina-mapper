// Package belief is an offline experiment for Mapper's staff review queue.
// It has no graph writer, permission model or dependency on the visitor router.
package belief

import (
	"fmt"
	"math"
	"sort"

	"github.com/metis-lang-dev/metis-worlds/libs/semantic-world/go/semworld"
)

// Subject identifies a directed passage, directory listing or operating resource.
// Epoch changes after a remap or a new authoritative condition check.
type Claim struct {
	Subject, Predicate, Epoch string
}

// Input after host reconciliation. IDs and roots are source-qualified.
// The canonical observation has ID == Root. Copies never count as new evidence.
type Observation struct {
	Claim           Claim
	ID, Root        string
	Observed, Until int64  // seconds, same clock for all inputs
	Finding         string // supports, opposes, unobserved
}

type Estimate struct {
	Roots    int
	Support  float64 // meaningful only with Roots > 0
	Level    string  // unknown, low, mid, high
	Conflict bool
}

// Replay rebuilds one claim from non-superseded events available at the cutoff.
// Fixture likelihood ratios and half-life are illustrative, not calibrated.
func Replay(key Claim, now int64, events []Observation) (Estimate, error) {
	if key.Subject == "" || key.Epoch == "" || (key.Predicate != "connects" && key.Predicate != "label_matches" && key.Predicate != "blocked") {
		return Estimate{}, fmt.Errorf("invalid claim %v", key)
	}
	byID := make(map[string]Observation)
	for _, e := range events {
		if e.Claim != key {
			continue
		}
		if e.ID == "" || e.Root == "" || e.Observed < 0 || e.Until <= e.Observed {
			return Estimate{}, fmt.Errorf("invalid observation %q", e.ID)
		}
		if prev, exists := byID[e.ID]; exists && prev != e {
			return Estimate{}, fmt.Errorf("event %q changed", e.ID)
		}
		byID[e.ID] = e
	}
	ids := make([]string, 0, len(byID))
	for id := range byID {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	var positive, negative int
	var delta float64
	for _, id := range ids {
		e := byID[id]
		if id != e.Root || now < e.Observed || now >= e.Until {
			continue
		}
		weight := math.Ln2
		if key.Predicate == "blocked" {
			weight *= math.Exp2(-float64(now-e.Observed) / 900)
		}
		switch e.Finding {
		case "supports":
			positive++
			delta += weight
		case "opposes":
			negative++
			delta -= weight
		case "unobserved":
			continue
		default:
			return Estimate{}, fmt.Errorf("unknown finding %q", e.Finding)
		}
	}
	if positive+negative == 0 {
		return Estimate{Level: "unknown"}, nil
	}

	// Clamp once after aggregation. Clipping after each report would make the
	// result depend on which group's reports arrived first.
	w := semworld.New()
	v := w.Declare(key.Subject, key.Predicate, semworld.VOdds, nil, nil)
	w.ObserveOdds(key.Subject, key.Predicate, delta, semworld.Source{Kind: "world", Ref: key.Epoch}, float64(now))
	p := v.P("")
	level := semworld.Quantise(p, []float64{0.3, 0.7}, []string{"low", "mid", "high"})
	return Estimate{Roots: positive + negative, Support: p, Level: level, Conflict: positive > 0 && negative > 0}, nil
}

// Reading projects one exclusive input per review. A conflict survives a strong majority.
func (e Estimate) Reading() string {
	if e.Conflict {
		return "conflicting"
	}
	return e.Level
}
