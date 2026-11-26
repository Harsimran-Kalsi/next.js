package greet

import (
	gocontext "context"
	"errors"
	"time"
)

type arrival struct {
	name  string
	reply chan string
}

// Where two calls of Meet find each other. Any two calls in the process can pair, so
// two renders in flight at once (say, a retried request while the first is still
// running) can cross and pair a with a. The tests render one page at a time.
var arrivals = make(chan arrival)

// Meet waits for a second call and returns who met whom. Two calls can only meet if they
// run at the same time, so called one after the other, blocking the thread, the first gives
// up after 5 seconds.
func Meet(ctx gocontext.Context, name string) (string, error) {
	me := arrival{name, make(chan string, 1)}
	timeout := time.After(5 * time.Second)
	select {
	case other := <-arrivals:
		other.reply <- name
		return name + " met " + other.name, nil
	case arrivals <- me:
		select {
		case other := <-me.reply:
			return name + " met " + other, nil
		case <-ctx.Done():
			return "", ctx.Err()
		}
	case <-ctx.Done():
		return "", ctx.Err()
	case <-timeout:
		return "", errors.New(name + " waited 5 seconds and met nobody")
	}
}

func RefuseLater(ctx gocontext.Context, reason string) (string, error) {
	return "", errors.New("Go refused later: " + reason)
}

func ExplodeLater(_ gocontext.Context, message string) string {
	panic(message)
}
