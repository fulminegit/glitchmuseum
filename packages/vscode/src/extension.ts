import * as vscode from "vscode";
import {
  analyzeFixtureAnomalies,
  importOtlpTools,
  importTrace,
  importUniversalTrace,
  traceFormats,
  maxJsonBytes,
  maxPackBytes,
  parseJson,
  runAssertions,
  summarizeSafetyReport,
  validateBundle,
  validateFixture,
} from "glitchmuseum-core";

const importFormats = [...traceFormats, "otlp"] as const;

async function boundedText(uri: vscode.Uri, limit = maxJsonBytes) {
  const stat = await vscode.workspace.fs.stat(uri);
  if (stat.type !== vscode.FileType.File || stat.size > limit)
    throw new Error("Choose a regular file within the size limit.");
  const bytes = await vscode.workspace.fs.readFile(uri);
  if (bytes.length > limit) throw new Error("File exceeds the size limit.");
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

async function selectLocal(
  title: string,
  preferred?: vscode.Uri,
  extensions = ["json"],
) {
  const selection =
    preferred ??
    (
      await vscode.window.showOpenDialog({
        title,
        canSelectMany: false,
        filters: { Evidence: extensions },
      })
    )?.[0];
  if (selection && selection.scheme !== "file")
    throw new Error("Select a local file.");
  return selection;
}

async function chooseJson(title: string, preferred?: vscode.Uri) {
  const selection = await selectLocal(title, preferred);
  if (selection) return parseJson(await boundedText(selection));
}

async function showJson(value: unknown) {
  const document = await vscode.workspace.openTextDocument({
    language: "json",
    content: JSON.stringify(value, null, 2),
  });
  await vscode.window.showTextDocument(document);
}

export function activate(context: vscode.ExtensionContext) {
  const output = vscode.window.createOutputChannel("GlitchMuseum");
  const diagnostics =
    vscode.languages.createDiagnosticCollection("GlitchMuseum");
  const handle = (operation: () => Promise<void>) => async () => {
    if (!vscode.workspace.isTrusted) {
      void vscode.window.showWarningMessage(
        "GlitchMuseum requires Workspace Trust.",
      );
      return;
    }
    diagnostics.clear();
    try {
      await operation();
    } catch {
      void vscode.window.showErrorMessage(
        "GlitchMuseum could not validate the selected data. Check the bundle and fixture format.",
      );
    }
  };
  context.subscriptions.push(
    output,
    diagnostics,
    vscode.commands.registerCommand(
      "glitchmuseum.importTrace",
      handle(async () => {
        const format = await vscode.window.showQuickPick(
          importFormats.map((format) => ({
            label: format === "otlp" ? "OTLP JSON (single trace)" : format,
            format,
          })),
          {
            title: "Trace format",
          },
        );
        if (!format) return;
        const id = await vscode.window.showInputBox({
          title: "Exhibit ID",
          validateInput: (value) =>
            /^GM-[0-9]{3,8}$/.test(value)
              ? undefined
              : "Use an exhibit ID such as GM-001.",
        });
        if (!id) return;
        const trace = await selectLocal("Choose a local trace", undefined, [
          "json",
          "jsonl",
          "ndjson",
        ]);
        if (!trace) return;
        const text = await boundedText(trace);
        const fixture =
          format.format === "otlp"
            ? importOtlpTools(parseJson(text), id).fixture
            : validateFixture({
                schemaVersion: "1.0.0",
                exhibitId: id,
                mode: "observed",
                initialState: {},
                events: importTrace(text, format.format).events,
                finalState: {},
              });
        await showJson(fixture);
        void vscode.window.showInformationMessage(
          "Review retained evidence before saving or sharing it.",
        );
      }),
    ),
    vscode.commands.registerCommand(
      "glitchmuseum.explore",
      handle(async () => {
        const uri = vscode.Uri.joinPath(
          context.extensionUri,
          "dist",
          "catalog.json",
        );
        const catalog = parseJson(
          await boundedText(uri, maxPackBytes),
          maxPackBytes,
        ) as { bundles: unknown[] };
        const items = catalog.bundles.map((item) => {
          const bundle = validateBundle(item);
          return {
            label: bundle.exhibit.id + " · " + bundle.exhibit.title,
            description: bundle.exhibit.sourceType,
            bundle,
          };
        });
        const item = await vscode.window.showQuickPick(items, {
          title: "Built-in exhibits",
        });
        if (item) await showJson(item.bundle);
      }),
    ),
    vscode.commands.registerCommand(
      "glitchmuseum.validate",
      handle(async () => {
        const current = vscode.window.activeTextEditor?.document;
        const active = current?.languageId === "json" &&
          (current.uri.scheme === "file" || current.isUntitled) ? current : undefined;
        const selection = active?.uri ?? await selectLocal("Choose a GlitchSpec contract");
        if (!selection) return;
        let exhibit;
        try {
          if (active && active.offsetAt(active.lineAt(active.lineCount - 1).range.end) > maxJsonBytes)
            throw new Error("Document exceeds the size limit.");
          const text = active ? active.getText() : await boundedText(selection);
          ({ exhibit } = validateBundle(parseJson(text)));
        } catch (error) {
          if (current?.uri.toString() === selection.toString()) {
            diagnostics.set(selection, [
              new vscode.Diagnostic(
                current.lineAt(0).range,
                "This file is not a valid GlitchSpec contract bundle.",
                vscode.DiagnosticSeverity.Error,
              ),
            ]);
          }
          throw error;
        }
        void vscode.window.showInformationMessage(
          "Valid GlitchMuseum contract " + exhibit.id,
        );
      }),
    ),
    vscode.commands.registerCommand(
      "glitchmuseum.verify",
      handle(async () => {
        const bundle = await chooseJson("Choose a GlitchSpec contract");
        if (bundle === undefined) return;
        const fixture = await chooseJson("Choose a recorded fixture");
        if (fixture === undefined) return;
        const report = runAssertions(bundle, fixture);
        const document = await vscode.workspace.openTextDocument({
          language: "markdown",
          content: [
            "# " + report.exhibitId + " " + report.status.toUpperCase(),
            "",
            report.counts.passed + "/" + report.counts.total + " checks passed",
            "",
            ...report.results.map(
              (check) =>
                "- " +
                (check.passed ? "PASS" : "FAIL") +
                " — " +
                check.id +
                " (" +
                check.operator +
                ")",
            ),
          ].join("\n"),
        });
        const errors = report.results.flatMap((check, index) =>
          check.passed
            ? []
            : [
                new vscode.Diagnostic(
                  new vscode.Range(
                    index + 4,
                    0,
                    index + 4,
                    document.lineAt(index + 4).text.length,
                  ),
                  "GlitchSpec assertion failed",
                  vscode.DiagnosticSeverity.Error,
                ),
              ],
        );
        diagnostics.set(document.uri, errors);
        output.appendLine(
          report.exhibitId + ": " + report.status.toUpperCase(),
        );
        await vscode.window.showTextDocument(document);
      }),
    ),
    vscode.commands.registerCommand(
      "glitchmuseum.analyzeTrace",
      handle(async () => {
        const selection = await selectLocal(
          "Choose a GlitchSpec fixture or trace file",
          undefined,
          ["json", "jsonl", "ndjson"],
        );
        if (!selection) return;
        const text = await boundedText(selection);
        let fixture;
        try {
          const parsed = parseJson(text);
          fixture = validateFixture(parsed);
        } catch {
          fixture = importUniversalTrace(text, "GM-900001", "auto").fixture;
        }
        const analysis = analyzeFixtureAnomalies(fixture);
        const safeSafety = summarizeSafetyReport(analysis.safety);
        const document = await vscode.workspace.openTextDocument({
          language: "markdown",
          content: [
            `# GlitchMuseum Sentinel Analysis · ${analysis.exhibitId}`,
            "",
            `Status: **${analysis.status}**`,
            `Anomalies: ${analysis.counts.anomalies} (deterministic: ${analysis.counts.deterministic}, suspect: ${analysis.counts.suspect}, inference: ${analysis.counts.inference})`,
            `Safety findings (post-hoc detection): ${safeSafety.counts.total}`,
            "",
            ...analysis.anomalies.map(
              (a, index) =>
                `- #${index + 1} [${a.severity.toUpperCase()} / ${a.classification}] ${a.category} — ${a.reason}`,
            ),
            ...(analysis.anomalies.length === 0 ? ["- No anomalies detected."] : []),
          ].join("\n"),
        });
        await vscode.window.showTextDocument(document);
      }),
    ),
  );
}
