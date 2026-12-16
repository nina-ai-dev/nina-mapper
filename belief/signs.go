package belief

import (
	"sort"

	"github.com/metis-lang-dev/metis-worlds/libs/semantic-world/go/semworld"
)

// Sign is a reviewed public sign in the current revision. Clues are the
// operator's normalised words a visitor can read at this point.
type Sign struct {
	Label  string
	Public bool
	Clues  []string
}

// Clarify returns display labels only. The caller must resolve a confirmed
// sign with mapper_find before using any point as a route origin.
// Recompute from the current conversation. No position or identity is saved.
func Clarify(candidates map[string]Sign, words []string) []string {
	var ids []string
	for id, s := range candidates {
		if s.Public && s.Label != "" {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	sort.Strings(ids)
	d := semworld.NewDoc(ids...)
	d.Belief["start"] = d.Uniform("start")
	seen := map[string]bool{}
	for _, word := range words {
		if word == "" || seen[word] {
			continue
		}
		seen[word] = true
		like := semworld.Belief{}
		for _, id := range ids {
			for _, clue := range candidates[id].Clues {
				if clue == word {
					like[id] = 0.75
					break
				}
			}
		}
		// Silence or a word absent from the public index supplies no evidence.
		if len(like) > 0 {
			d.Update("start", like, 0.25, nil)
		}
	}
	sort.SliceStable(ids, func(i, j int) bool {
		return d.Belief["start"][ids[i]] > d.Belief["start"][ids[j]]
	})
	var choices []string
	for _, id := range ids {
		choices = append(choices, candidates[id].Label)
	}
	return choices
}
