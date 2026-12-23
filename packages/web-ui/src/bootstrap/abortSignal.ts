import {
  AbortController as PonyfillController,
  AbortSignal as PonyfillSignal,
} from 'abortcontroller-polyfill/dist/abortsignal-ponyfill.js'

// The auto-installer checks for "reason", which predates any() in WebView.
// Keep native constructors and fetch, and fill only missing methods.
AbortSignal.any ??= PonyfillSignal.any
AbortSignal.timeout ??= PonyfillSignal.timeout
// The library installs this method on individual signals, not its prototype.
AbortSignal.prototype.throwIfAborted ??= new PonyfillController().signal.throwIfAborted
