package mapper

import (
	"errors"
	"strings"
	"testing"
)

// What her card says of an error: the person's words, never a dial or Google's codes (the user, 2027-01-01).
func TestPlainWordsOnHerCard(t *testing.T) {
	for _, c := range []struct{ err, want string }{
		{"google: the maps folder: http: Get: dial tcp [2001:db8::1]:443: connect: network is unreachable", "can't be reached"},
		{"google: the maps folder: Google Play services needs you to sign in again (consent_required): Google no longer accepts the sign-in (invalid_grant)", "sign in again in her Settings"},
		{"no office map saved to Nina yet", "no office map saved to Nina yet"}, // CONTROL: her own words stay
	} {
		got := plain(errors.New(c.err))
		if !strings.Contains(got, c.want) || strings.Contains(got, "dial tcp") || strings.Contains(got, "invalid_grant") {
			t.Errorf("%q: %q", c.err, got)
		}
	}
}
