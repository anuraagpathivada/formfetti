# The runners

The pages behind **Run in Pega** and the Constellation preview: Formfetti's own code (`src/studio`, `src/samples/StudioRunner`, `scripts`) on
top of Pega's [Constellation React SDK](https://github.com/pegasystems/react-sdk), release 25.1.10. `sdk26` holds the packages for Pega
Infinity 26.1.

- Start one from the main folder: `npm run runner` (25.1, port 3502) or `npm run runner26` (26.1, port 3503).
- Tests: `npm run test:runner`.
- How it fits together: [Architecture](../docs/architecture.md). Problems with the runner: see [Security](../SECURITY.md) or open an issue
  in this repository, not with Pega.

The SDK is Pega's, under the Apache License 2.0 ([LICENSE](LICENSE), [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES)). Its own documentation is at
[docs.pega.com](https://docs.pega.com/bundle/constellation-sdk/page/constellation-sdks/sdks/constellation-sdks.html).
