//go:build wasip1

// nina-mapper: the office map plugin as a WASM module on Nina's contract (nina-live wasmplug/ABI.md), loaded into
// her own process (TinyGo: tinygo build -target=wasip1 -buildmode=c-shared). This file is the edge: her facilities
// (imports, module "nina") as the plugin's Host, and its exports over buffers made once. The plugin itself is package
// mapper.
package main

import (
	"errors"
	"runtime"
	"strconv"
	"syscall"
	"time"
	"unsafe"

	"github.com/nina-ai-dev/nina-mapper/mapper"
)

func main() {} // a reactor: Nina calls its exports

var (
	in  [1 << 20]byte   // Nina writes a request here (nina_in): the editor saves a site file of up to 900 KB
	out [256 << 10]byte // an answer (a tool's words, a card call's short answer)
	why [4 << 10]byte   // a facility's reason
	g   *mapper.G
)

func ptr(b []byte) uint32 {
	if cap(b) == 0 {
		return 0
	}
	return uint32(uintptr(unsafe.Pointer(unsafe.SliceData(b[:1]))))
}

func sptr(s string) uint32 {
	if len(s) == 0 {
		return 0
	}
	return uint32(uintptr(unsafe.Pointer(unsafe.StringData(s))))
}

func answer(b []byte) uint64 { return uint64(ptr(out[:]))<<32 | uint64(copy(out[:], b)) }

func fail(reason string) uint64 {
	return 1<<63 | uint64(ptr(out[:]))<<32 | uint64(copy(out[:], reason))
}

//go:wasmexport nina_in
func ninaIn(n uint32) uint32 {
	if int(n) > len(in) {
		return 0
	}
	return ptr(in[:])
}

//go:wasmexport nina_start
func ninaStart() uint64 {
	g = mapper.New(host{})
	if err := g.Start(); err != nil {
		return fail(err.Error())
	}
	return answer(nil)
}

//go:wasmexport nina_tick
func ninaTick(now int64) { g.Tick(time.UnixMilli(now)) }

//go:wasmexport nina_tool
func ninaTool(nlen, alen uint32) uint64 {
	s, err := g.Tool(string(in[:nlen]), in[nlen:nlen+alen])
	if err != nil {
		return fail(err.Error())
	}
	if len(s) > len(out) {
		return fail("its answer is larger than its buffer")
	}
	return answer(unsafe.Slice(unsafe.StringData(s), len(s)))
}

//go:wasmexport nina_ui
func ninaUI(n uint32) uint64 { // its card and its map editor (web/mapper-card.js, walk/nina.js)
	req := in[:n]
	line := req
	for k, c := range req {
		if c == '\n' {
			line, req = req[:k], req[k+1:]
			break
		}
	}
	method, path := line, line[:0]
	for k, c := range line {
		if c == ' ' {
			method, path = line[:k], line[k+1:]
			break
		}
	}
	code, body := g.UI(string(method), string(path), req)
	o := strconv.AppendInt(out[:0], int64(code), 10)
	o = append(o, '\n')
	if len(o)+len(body) > len(out) {
		return fail("its answer is larger than its buffer")
	}
	o = append(o, body...)
	return uint64(ptr(out[:]))<<32 | uint64(len(o))
}

// Nina's facilities.

//go:wasmimport nina http
func hostHTTP(reqP, reqN, outP, outCap uint32) int64

//go:wasmimport nina json
func hostJSON(docP, docN, pathP, pathN, outP, outCap uint32) int32

//go:wasmimport nina token
func hostToken(specP, specN, outP, outCap uint32) int32

//go:wasmimport nina http_relay
func hostRelay(fromP, fromN, toP, toN, outP, outCap uint32) int64

//go:wasmimport nina clock
func hostClock(outP, outCap uint32) int32

//go:wasmimport nina tell
func hostTell(actP, actN, argP, argN, outP, outCap uint32) int32

//go:wasmimport nina log
func hostLog(p, n uint32)

type host struct{}

func n32(b []byte) uint32 { return uint32(len(b)) }

// result is a facility's length, or its reason (in the buffer it wrote into) as an error.
func result(n int32, buf []byte) (int, error) {
	if n < 0 {
		return 0, errors.New(string(buf[:min(int(-n), len(buf))]))
	}
	return int(n), nil
}

func (host) HTTP(req, o []byte) (int, int, error) {
	r := hostHTTP(ptr(req), n32(req), ptr(o), n32(o))
	runtime.KeepAlive(req)
	if r < 0 {
		_, err := result(int32(r), o)
		return 0, 0, err
	}
	return int(r >> 32), int(uint32(r)), nil
}

func (host) JSON(doc []byte, path string, o []byte) (int, error) {
	n := hostJSON(ptr(doc), n32(doc), sptr(path), uint32(len(path)), ptr(o), n32(o))
	runtime.KeepAlive(doc)
	runtime.KeepAlive(path)
	return result(n, o)
}

func (host) Token(spec string, o []byte) (int, error) {
	n := hostToken(sptr(spec), uint32(len(spec)), ptr(o), n32(o))
	runtime.KeepAlive(spec)
	return result(n, o)
}

func (host) Relay(from, to, o []byte) (int, int, error) {
	r := hostRelay(ptr(from), n32(from), ptr(to), n32(to), ptr(o), n32(o))
	runtime.KeepAlive(from)
	runtime.KeepAlive(to)
	if r < 0 {
		_, err := result(int32(r), o)
		return 0, 0, err
	}
	return int(r >> 32), int(uint32(r)), nil
}

func (host) Clock(o []byte) (int, error) { return result(hostClock(ptr(o), n32(o)), o) }

func (host) Tell(action string, arg []byte) error {
	_, err := result(hostTell(sptr(action), uint32(len(action)), ptr(arg), n32(arg), ptr(why[:]), n32(why[:])), why[:])
	runtime.KeepAlive(arg)
	return err
}

func (host) Log(line string) { hostLog(sptr(line), uint32(len(line))); runtime.KeepAlive(line) }

func (host) Env(key string) string { v, _ := syscall.Getenv(key); return v }
