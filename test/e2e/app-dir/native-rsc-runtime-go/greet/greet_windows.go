package greet

// Excluded by its file name on every other platform, as `go build` excludes it. On those,
// the scanner doesn't see this unsupported export either.
func Watch(ch chan string) {}
