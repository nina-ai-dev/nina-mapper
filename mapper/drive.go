package mapper

// The office map in her Google Drive (the user, 2026-12-26: "The maps stored on the Nina drive"). Two files in her
// folder "Maps" (made by her at the first save, found again by its appProperties nina=maps; drive.file writes only
// into what she made): the editor's site file (nina.site/1, for the staff to open it again) and the directions it
// published (nina.routes/1, what Nina says). Each is found by its own appProperties, whatever the office names it.
//
//	find:     GET    drive/v3/files?q=appProperties has {key='nina' and value='…'}
//	read:     GET    drive/v3/files/{id}?alt=media
//	make:     POST   upload/drive/v3/files?uploadType=multipart   {name, parents, appProperties, mimeType} + JSON
//	replace:  PATCH  upload/drive/v3/files/{id}?uploadType=multipart  {name} + JSON

import (
	"errors"
	"strings"
)

const (
	DriveAPI       = "https://www.googleapis.com/drive/v3"
	DriveUploadAPI = "https://www.googleapis.com/upload/drive/v3"
	folderMime     = "application/vnd.google-apps.folder"
	mapsFolder     = "Maps"
	mapsMark       = "maps"       // the folder's appProperties nina=maps
	siteMark       = "map-site"   // the editor's site file
	routesMark     = "map-routes" // the directions Nina says
	boundary       = "nina-mapper-boundary"
)

// drive: one Drive REST call on her token; its status and answer (a copy). ctype "" sends no body's type.
func (g *G) drive(method, u, ctype string, body []byte) (int, []byte, error) {
	tok, err := g.token()
	if err != nil {
		return 0, nil, err
	}
	head := func(tok string) []string {
		h := []string{method + " " + u, "Authorization: Bearer " + tok}
		if ctype != "" {
			h = append(h, "Content-Type: "+ctype)
		}
		return h
	}
	status, b, err := g.get(head(tok), body)
	if err == nil && status == 401 { // the token refused: a new one, once
		if tok, err = g.renew(); err != nil {
			return 0, nil, err
		}
		status, b, err = g.get(head(tok), body)
	}
	return status, b, err
}

// driveJSON: a Drive call whose answer is JSON; a status of 300 or more is an error in Google's words.
func (g *G) driveJSON(what, method, u, ctype string, body []byte) (doc, error) {
	status, b, err := g.drive(method, u, ctype, body)
	if err != nil {
		return doc{}, errors.New("google: " + what + ": " + err.Error())
	}
	if status >= 300 {
		return doc{}, g.apiErr(what, status, b)
	}
	return doc{g.H, b}, nil
}

// findOne: the id of the file the Drive query q finds, the last changed first ("" none).
func (g *G) findOne(what, q string) (string, error) {
	d, err := g.driveJSON(what, "GET", g.driveAPI()+"/files?pageSize=1&orderBy=modifiedTime%20desc&fields=files(id)&q="+esc(q), "", nil)
	if err != nil {
		return "", err
	}
	return d.s("files.0.id"), nil
}

func (g *G) driveAPI() string {
	if g.DriveAPI != "" {
		return g.DriveAPI
	}
	return DriveAPI
}

func (g *G) driveUpload() string {
	if g.DriveUploadAPI != "" {
		return g.DriveUploadAPI
	}
	return DriveUploadAPI
}

// quoteQ: a value inside a Drive query's single quotes.
func quoteQ(s string) string { return strings.NewReplacer(`\`, `\\`, `'`, `\'`).Replace(s) }

func marked(mark string) string {
	return "appProperties has { key='nina' and value='" + mark + "' } and trashed = false"
}

// folderID: her folder "Maps": the setting's, else the one marked maps; made when missing and make is true.
func (g *G) folderID(make bool) (string, error) {
	if g.folder != "" {
		return g.folder, nil
	}
	id, err := g.findOne("the maps folder", marked(mapsMark)+" and mimeType = '"+folderMime+"'")
	if err != nil || id != "" || !make {
		return id, err
	}
	d, err := g.driveJSON("the maps folder", "POST", g.driveAPI()+"/files?fields=id", "application/json",
		obj("name", mapsFolder, "mimeType", folderMime, "appProperties=", string(obj("nina", mapsMark))))
	if err != nil {
		return "", err
	}
	if d.s("id") == "" {
		return "", errors.New("google: the maps folder: made, but Drive gave no id")
	}
	g.H.Log(`mapper: made her folder "` + mapsFolder + `" in her Google Drive`)
	return d.s("id"), nil
}

// fileID: the file marked mark in her maps folder ("" none, or no folder yet).
func (g *G) fileID(mark string) (string, error) {
	folder, err := g.folderID(false)
	if err != nil || folder == "" {
		return "", err
	}
	return g.findOne("the map", marked(mark)+" and '"+quoteQ(folder)+"' in parents")
}

// read: the file marked mark, its bytes (nil: none yet).
func (g *G) read(mark string) ([]byte, error) {
	id, err := g.fileID(mark)
	if err != nil || id == "" {
		return nil, err
	}
	status, b, err := g.drive("GET", g.driveAPI()+"/files/"+esc(id)+"?alt=media", "", nil)
	if err != nil {
		return nil, errors.New("google: the map: " + err.Error())
	}
	if status >= 300 {
		return nil, g.apiErr("the map", status, b)
	}
	return b, nil
}

// keep: body kept as the file marked mark, named name, in her maps folder: replaced if there, else made.
func (g *G) keep(mark, name string, body []byte) error {
	folder, err := g.folderID(true)
	if err != nil {
		return err
	}
	id, err := g.findOne("the map", marked(mark)+" and '"+quoteQ(folder)+"' in parents")
	if err != nil {
		return err
	}
	method, u, meta := "POST", g.driveUpload()+"/files?uploadType=multipart&fields=id", obj("name", name, "mimeType", "application/json",
		"parents=", strs([]string{folder}), "appProperties=", string(obj("nina", mark)))
	if id != "" {
		method, u, meta = "PATCH", g.driveUpload()+"/files/"+esc(id)+"?uploadType=multipart&fields=id", obj("name", name)
	}
	b := []byte("--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n")
	b = append(append(b, meta...), "\r\n--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"...)
	b = append(append(b, body...), "\r\n--"+boundary+"--"...)
	d, err := g.driveJSON("the map", method, u, "multipart/related; boundary="+boundary, b)
	if err != nil {
		return err
	}
	if d.s("id") == "" {
		return errors.New("google: the map: kept, but Drive gave no id")
	}
	return nil
}
