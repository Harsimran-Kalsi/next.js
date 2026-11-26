// The Node engine fork of `#engine-native-imports` (see engine-native-imports.d.ts):
// calls through the native imports addon, which ships in `next`. Engine forks are the
// only renderer modules that may use Node APIs.

import {
  load,
  callSync,
  callAsync,
  type CallResult,
  type Library,
} from 'next/dist/server/lib/native-imports-addon.external'

// Loaded libraries, by path, so the exit signals below are computed only on a
// library's first load. (The addon also loads each library once per process.)
const libraries = new Map<string, Library>()

function loadLibrary(path: string): Library {
  let library = libraries.get(path)
  if (library === undefined) {
    // The exit signals still on Node's default handler. A signal with a listener
    // belongs to libuv, so the addon leaves it alone (see its `restore_exit_signals`).
    const nodeDefaultSignals = (['SIGINT', 'SIGTERM'] as const).filter(
      (signal) => process.listenerCount(signal) === 0
    )
    library = load(path, nodeDefaultSignals)
    libraries.set(path, library)
  }
  return library
}

export function callNativeSync(
  library: string,
  id: number,
  args: Uint8Array
): Uint8Array {
  return unwrap(library, callSync(loadLibrary(library), id, args))
}

// The addon's promise resolves with any status, so failures reject here, the same way
// sync calls throw. So does a library that doesn't load.
export async function callNativeAsync(
  library: string,
  id: number,
  args: Uint8Array
): Promise<Uint8Array> {
  return unwrap(library, await callAsync(loadLibrary(library), id, args))
}

function unwrap(library: string, result: CallResult): Uint8Array {
  switch (result.status) {
    case 'ok':
      return result.output!
    // The function returned an error, or its arguments didn't decode.
    case 'guest-error':
      throw new Error(result.message)
    // The message names the function; the stack is the guest language's.
    case 'panic':
      throw new Error(
        result.stack ? `${result.message}\n\n${result.stack}` : result.message
      )
    case 'abi-mismatch':
    case 'unknown':
      throw new Error(
        `The native library ${library} failed (${result.status}): ${result.message}`
      )
  }
}
