#!/usr/bin/env bash
# Verify actual JSON decoding and event application without modifying the Go checkout.
set -euo pipefail
cd "$(dirname "$0")/.."
worlds=${METIS_WORLDS:-"$HOME/repo/perotheia-packages/metis-worlds"}
revision=${PLACE_REVISION:-d0d763e}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git -C "$worlds" archive "$revision" libs/semantic-world/go | tar -xf - -C "$tmp"
LEVEL_OUTPUT="$tmp" node walk/test_level.cjs
for file in "$@"; do cp "$file" "$tmp/map-$(basename "$file")"; done
cd "$tmp/libs/semantic-world/go"
cat > editor_check.go <<'EOF'
package main
import (
  "os"
  "fmt"
  "encoding/json"
  "github.com/metis-lang-dev/metis-worlds/libs/semantic-world/go/place"
  "github.com/metis-lang-dev/metis-worlds/libs/semantic-world/go/home"
)
func must(err error){ if err!=nil {panic(err)} }
func main(){
  b,err:=os.ReadFile(os.Args[1]);must(err)
  var rows []home.Event
  must(json.Unmarshal(b,&rows))
  base,err:=home.LoadMap("testdata/home.map.json");must(err)
  h:=home.New(base,home.DefaultParams)
  for _,ev:=range rows { _,err:=h.Apply(ev);must(err) }
  fmt.Println("home.Apply",len(rows),"events")
  for _,path:=range os.Args[2:]{
    b,err=os.ReadFile(path);must(err)
    m,err:=place.ReadMap(b);must(err)
    fmt.Println("place.ReadMap",len(m.Levels),"levels",len(m.Spaces),"spaces",len(m.Gates),"gates")
  }
}
EOF
shopt -s nullglob
go run editor_check.go "$tmp/events.json" "$tmp/level.json" "$tmp"/map-*.json
