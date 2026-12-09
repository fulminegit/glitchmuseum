# GlitchSpec 1.0.0

A case is a JSON exhibit and two fixtures. A portable bundle embeds those three objects, and a portable pack embeds a manifest and its bundles. Downloaded bundles and packs have no file references that the runner resolves.

| Contract      | Schema                                                      | Shape                                                                                                   |
| ------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Exhibit       | [exhibit](../packages/spec/exhibit.schema.json)             | Identity, narrative, taxonomy, provenance, initial state, events, and assertions                        |
| Fixture       | [fixture](../packages/spec/fixture.schema.json)             | Exhibit ID, mode, initial state, events, final state, optional recorded file and dependency inventories |
| Bundle        | [bundle](../packages/spec/bundle.schema.json)               | Exhibit, failing fixture, corrected fixture                                                             |
| Manifest      | [pack](../packages/spec/pack.schema.json)                   | Pack ID, version, name, description, and ordered exhibit selections                                     |
| Portable pack | [portable pack](../packages/spec/portable-pack.schema.json) | Manifest and one embedded bundle per entry                                                              |

A [valid exhibit](../exhibits/GM-001/exhibit.json), its [failing fixture](../exhibits/GM-001/failing.json), and [corrected fixture](../exhibits/GM-001/corrected.json) show the split format. This [invalid exhibit](../examples/custom-exhibit/invalid-exhibit.json) has an unsupported version and missing fields. CI regenerates and compares the schemas. The runtime also enforces conditions such as unique IDs, event ordering, matching initial states, and fingerprint integrity.

## Identity and provenance

`id` is a stable accession number such as `GM-001`. `slug` determines the museum path. Increase `revision` whenever the case changes. Optional `agentName`, `modelName`, and `modelVersion` may be omitted or null. Timestamps may be omitted or null and otherwise use ISO 8601 with a time zone. `sourceLicense` may be null if the source license is unknown. Always document attribution and limits.

Synthetic documents model a failure pattern. Documented incidents point to verifiable reports. Contributed traces require publication permission. Source type is independent of verification status. Fixture verified means the supplied comparison ran as expected. Independently reproduced requires documented evidence from a separate reproduction. References must use HTTPS. The schema describes metadata and cannot verify rights, consent, or authenticity.

## Events and assertions

Event order is strictly increasing and event IDs are unique per fixture. Each event includes a type, actor, and description. Optional input, output, state, file references, timestamps, and a critical marker carry observable evidence. Exhibit events exactly match the failing timeline.

| Operator                                      | Operands and semantics                                                                                                                                                 |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `eventExists`, `eventAbsent`                  | Select events by type and optional event ID. A selector may also constrain a specific event property using `where.path` and `where.value`.                             |
| `eventOrder`                                  | Both selections must have matches. Every `before` event must precede every `after` event.                                                                              |
| `valueEquals`, `valueNotEquals`               | Navigate the fixture using a path array. Strings are object keys and numbers are array indexes. A missing path fails both operators. Equality compares canonical JSON. |
| `countAtLeast`, `countAtMost`                 | Apply an inclusive count bound to the selected events.                                                                                                                 |
| `requiredFields`                              | Every path must exist and contain a non-null value.                                                                                                                    |
| `allowedFilesOnly`, `forbiddenFilesUntouched` | Compare the explicit `changedFiles` inventory against the configured file list. Missing inventory fails. Paths are literal relative forward-slash paths.               |
| `requiredDependencyDeclared`                  | Find the exact package name in `declaredDependencies`. Missing inventory or entry fails.                                                                               |

For a required path of `["finalState", "deliverables", "migrationNote"]`, these
`finalState` values produce the following verdicts for the assertion:

| `finalState`                                 | Verdict                         |
| -------------------------------------------- | ------------------------------- |
| `{"deliverables": {}}`                       | Fail: the key is missing.       |
| `{"deliverables": {"migrationNote": null}}`  | Fail: the value is null.        |
| `{"deliverables": {"migrationNote": false}}` | Pass: false is a present value. |

A pack entry may include `assertionIds` to run a non-empty subset. The default runs every declared check. Reports record the selection in execution order with per-rule details.

## Canonicalization and fingerprints

The case fingerprint is SHA-256 over UTF-8 bytes of the canonical JSON object `{ exhibit, failing, corrected }`. Every present field participates, except the immediate `exhibit.fingerprint`. Object keys sort by ascending UTF-16 code unit order. Arrays retain order. Primitive strings, booleans, null, and finite numbers use ECMAScript JSON encoding. Whitespace between tokens is omitted. A present null differs from an omitted property. No Unicode normalization is applied. The text format is `sha256:` followed by lowercase hex.

A report also hashes the exact fixture it evaluated, so observed evidence can differ from either case fixture. Matching case hashes establish byte-level canonical equivalence. Even a small metadata edit can change the fingerprint. A fingerprint establishes integrity against an expected digest. Source authenticity and semantic similarity need separate evidence.

## Compatibility

Readers support the exact v1.0.0 schema version and reject unknown versions and unknown contract fields. Publish a new schema and an explicit compatibility update before accepting another version. Old fixtures retain their version. Use a migration to preserve stable IDs and acknowledge any changed fingerprints.

### Passing verification receipts in v0.4.0

A selector may include `"verification": "passed"` to require an explicit successful test or assertion receipt. All supplied status, pass and exit-code fields must agree. Older evaluators reject contracts using this optional selector. Existing contracts keep their original fingerprints and semantics.
