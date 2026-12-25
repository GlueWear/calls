# Third-party components

These parts of Calls are included under their own licenses, not the MIT license
in [LICENSE](LICENSE).

- Standard Urbit libraries, marks and docket types: lib/default-agent,
  lib/docket, lib/server, lib/skeleton, sur/docket, and the marks directly in
  mar/ other than svg. From [urbit/urbit](https://github.com/urbit/urbit),
  later kept in [tloncorp/landscape](https://github.com/tloncorp/landscape).
  Copyright (c) 2015 Urbit. MIT license; the full text is in
  [licenses/urbit.txt](licenses/urbit.txt).

- Galène's client protocol: web/protocol.js, from
  [jech/galene](https://github.com/jech/galene). Copyright (c) 2020 by Juliusz
  Chroboczek. MIT license; the full text is at the top of the file.

- Google's Selfie Segmentation model (MediaPipe), by Tingbo Hou, Siargey
  Pisarchyk and Karthik Raveendran: the model inside web/person.js, which was
  changed into a small WebAssembly program. Apache License 2.0; the full text
  is in [web/blur-license.txt](web/blur-license.txt).

Everything else was made for Calls.
