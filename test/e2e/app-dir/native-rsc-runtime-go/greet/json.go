package greet

import "encoding/json"

// Named like the JS global that encodes a call's arguments and decodes its result.
func JSON(value map[string]string) (string, error) {
	b, err := json.Marshal(value)
	return string(b), err
}
