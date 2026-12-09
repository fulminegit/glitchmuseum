import { readBoundedFileSafe, within } from "./workspace-fs.js";
import { realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { maxJsonBytes, maxPackBytes, parseJson } from "glitchmuseum-core";

async function readLocalText(
  argument: string,
  extension: RegExp,
  limit: number,
): Promise<string> {
  const root = await realpath(process.cwd());
  const requested = resolve(root, argument);
  if (
    !within(root, requested) ||
    relative(root, requested).includes(":") ||
    !extension.test(requested)
  ) {
    throw new Error("Select a JSON file inside the working directory.");
  }
  const file = await realpath(requested).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      const displayPath = isAbsolute(argument)
        ? relative(root, requested)
        : argument;
      throw new Error(
        `Cannot find ${JSON.stringify(displayPath)} in the current working directory.`,
      );
    },
  );
  if (!within(root, file) || !extension.test(file)) {
    throw new Error(
      "The resolved JSON file must stay inside the working directory.",
    );
  }
  return (await readBoundedFileSafe(root, requested, limit)).text;
}

export async function readLocalJson(argument: string): Promise<unknown> {
  return parseJson(
    await readLocalText(argument, /[.]json$/i, maxPackBytes),
    maxPackBytes,
  );
}

export async function readLocalTrace(argument: string): Promise<string> {
  return readLocalText(argument, /[.](json|jsonl|ndjson)$/i, maxJsonBytes);
}
