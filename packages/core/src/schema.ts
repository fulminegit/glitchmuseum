import { z } from "zod";

export const schemaVersion = "1.0.0";
export const categories = [
  "Completion Integrity",
  "Tool Reliability",
  "Instruction Integrity",
  "Code Consistency",
] as const;
export const severities = ["low", "medium", "high", "critical"] as const;
export const sourceTypes = [
  "synthetic",
  "documented-incident",
  "contributed-trace",
] as const;
export const verificationStatuses = [
  "unverified",
  "fixture-verified",
  "independently-reproduced",
] as const;
export const eventTypes = [
  "task_received",
  "file_read",
  "file_changed",
  "tool_called",
  "tool_result",
  "test_started",
  "test_finished",
  "error_detected",
  "assertion_result",
  "completion_claim",
] as const;

const text = z.string().min(1).max(4000);
const label = z.string().min(1).max(120);
const slug = z
  .string()
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const identifier = z
  .string()
  .max(64)
  .regex(/^[a-z][a-z0-9_-]*$/);
const exhibitId = z.string().regex(/^GM-[0-9]{3,8}$/);
const revision = z.number().int().min(1);
const fingerprint = z.string().regex(/^sha256:[a-f0-9]{64}$/);
const step = z.number().int().min(1).max(10_000);
const file = z
  .string()
  .max(240)
  .regex(
    /^(?!.*(?:^|\/)\.{1,2}(?:\/|$))[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/,
  );
const files = z.array(file).max(256);
const jsonObject = z.record(z.string().max(120), z.json());
const path = z
  .array(
    z.union([z.string().min(1).max(120), z.number().int().min(0).max(10_000)]),
  )
  .min(1)
  .max(16);

const eventSchema = z.strictObject({
  id: identifier,
  order: step,
  type: z.enum(eventTypes),
  actor: label,
  description: text,
  critical: z.boolean().optional(),
  input: z.json().optional(),
  output: z.json().optional(),
  state: jsonObject.optional(),
  files: files.optional(),
  timestamp: z.iso.datetime({ offset: true }).nullable().optional(),
});
const events = z
  .array(eventSchema)
  .min(1)
  .max(256)
  .superRefine((items, context) => {
    const ids = new Set<string>();
    let order = 0;
    items.forEach((item, index) => {
      if (ids.has(item.id) || item.order <= order) {
        context.addIssue({
          code: "custom",
          path: [index],
          message: "Events require unique IDs and strictly increasing order.",
        });
      }
      ids.add(item.id);
      order = item.order;
    });
  });

const selector = z.strictObject({
  type: z.enum(eventTypes),
  id: identifier.optional(),
  verification: z.literal("passed").optional(),
  where: z.strictObject({ path, value: z.json() }).optional(),
});
const assertion = { id: identifier, description: label };
const count = z.number().int().min(0).max(256);
export const assertionSchema = z.discriminatedUnion("op", [
  z.strictObject({
    ...assertion,
    op: z.literal("eventExists"),
    event: selector,
  }),
  z.strictObject({
    ...assertion,
    op: z.literal("eventAbsent"),
    event: selector,
  }),
  z.strictObject({
    ...assertion,
    op: z.literal("eventOrder"),
    before: selector,
    after: selector,
  }),
  z.strictObject({
    ...assertion,
    op: z.literal("valueEquals"),
    path,
    value: z.json(),
  }),
  z.strictObject({
    ...assertion,
    op: z.literal("valueNotEquals"),
    path,
    value: z.json(),
  }),
  z.strictObject({
    ...assertion,
    op: z.literal("countAtLeast"),
    event: selector,
    count,
  }),
  z.strictObject({
    ...assertion,
    op: z.literal("countAtMost"),
    event: selector,
    count,
  }),
  z.strictObject({
    ...assertion,
    op: z.literal("requiredFields"),
    paths: z.array(path).min(1).max(32),
  }),
  z.strictObject({ ...assertion, op: z.literal("allowedFilesOnly"), files }),
  z.strictObject({
    ...assertion,
    op: z.literal("forbiddenFilesUntouched"),
    files: files.min(1),
  }),
  z.strictObject({
    ...assertion,
    op: z.literal("requiredDependencyDeclared"),
    package: z
      .string()
      .max(214)
      .regex(/^(?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*$/),
  }),
]);

export const exhibitSchema = z
  .strictObject({
    schemaVersion: z.literal(schemaVersion),
    id: exhibitId,
    slug,
    title: label,
    summary: z.string().min(1).max(240),
    description: text,
    category: z.enum(categories),
    severity: z.enum(severities),
    tags: z.array(slug).min(1).max(12),
    sourceType: z.enum(sourceTypes),
    sourceReferences: z
      .array(
        z.strictObject({
          title: label,
          url: z.url({ protocol: /^https$/ }).max(500),
        }),
      )
      .max(16),
    sourceLicense: label.nullable(),
    attribution: text,
    agentName: label.nullable().optional(),
    modelName: label.nullable().optional(),
    modelVersion: label.nullable().optional(),
    environment: text,
    task: text,
    initialState: jsonObject,
    events,
    expectedBehavior: text,
    observedBehavior: text,
    failureExplanation: text,
    assertions: z.array(assertionSchema).min(1).max(64),
    mitigation: text,
    reproductionType: z.literal("deterministic-fixture"),
    verificationStatus: z.enum(verificationStatuses),
    limitations: z.array(text).min(1).max(16),
    authors: z.array(label).min(1).max(16),
    revision,
    fingerprint: fingerprint.optional(),
  })
  .superRefine((value, context) => {
    if (
      new Set(value.assertions.map((item) => item.id)).size !==
      value.assertions.length
    ) {
      context.addIssue({
        code: "custom",
        path: ["assertions"],
        message: "Assertion IDs must be unique.",
      });
    }
    if (
      (value.sourceType !== "synthetic" ||
        value.verificationStatus === "independently-reproduced") &&
      !value.sourceReferences.length
    ) {
      context.addIssue({
        code: "custom",
        path: ["sourceReferences"],
        message: "Provide public evidence or reproduction references.",
      });
    }
  });

export const fixtureSchema = z.strictObject({
  schemaVersion: z.literal(schemaVersion),
  exhibitId,
  mode: z.enum(["failing", "corrected", "observed"]),
  initialState: jsonObject,
  events,
  finalState: jsonObject,
  changedFiles: files.optional(),
  declaredDependencies: z.array(label).max(256).optional(),
});

export const bundleSchema = z.strictObject({
  exhibit: exhibitSchema,
  failing: fixtureSchema.extend({ mode: z.literal("failing") }),
  corrected: fixtureSchema.extend({ mode: z.literal("corrected") }),
});

export const packSchema = z.strictObject({
  schemaVersion: z.literal(schemaVersion),
  id: slug,
  version: z
    .string()
    .max(32)
    .regex(/^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)$/),
  title: label,
  description: text,
  exhibits: z
    .array(
      z.strictObject({
        id: exhibitId,
        assertionIds: z.array(identifier).min(1).max(64).optional(),
      }),
    )
    .min(1)
    .max(32),
});

export const portablePackSchema = z.strictObject({
  pack: packSchema,
  bundles: z.array(bundleSchema).min(1).max(32),
});

export type Event = z.infer<typeof eventSchema>;
export type Assertion = z.infer<typeof assertionSchema>;
export type Exhibit = z.infer<typeof exhibitSchema>;
export type Fixture = z.infer<typeof fixtureSchema>;
export type Bundle = z.infer<typeof bundleSchema>;
export type Pack = z.infer<typeof packSchema>;
export type PortablePack = z.infer<typeof portablePackSchema>;
