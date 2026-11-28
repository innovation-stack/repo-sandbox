import { Config, Effect, FileSystem, Layer, Logger, Option } from "effect";

/**
 * With `LOG_DIR` set, every log is also written as one JSON line to `<LOG_DIR>/<service>.log`, a fresh file at each
 * start, so a person or an agent can read what the process said while debugging; unset, nothing is written. Provide it
 * after the other loggers, which it joins, and with a `FileSystem`.
 * @param service the file's name, without its extension
 * @returns the layer that adds the file logger
 */
export const FileLog = (service: string) =>
    Layer.unwrap(
        Effect.gen(function* () {
            const dir = yield* Config.option(Config.String("LOG_DIR"));
            if (Option.isNone(dir)) {
                return Layer.empty;
            }
            yield* FileSystem.FileSystem.pipe(Effect.flatMap((fs) => fs.makeDirectory(dir.value, { recursive: true })));
            return Logger.layer([Logger.toFile(Logger.formatJson, `${dir.value}/${service}.log`, { flag: "w" })], {
                mergeWithExisting: true,
            });
        }),
    );
