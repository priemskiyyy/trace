import { TraceError } from "@priemskiyyy/trace";
import { isUserPropertyName } from "src/utils/isUserPropertyName";

/** The names every reset nulls, checked and copied when the adapter is created. */
export const readUserProperties = (names: string[]) =>
  names.map((name) => {
    if (!isUserPropertyName(name)) {
      throw new TraceError({
        code: "INVALID_CONFIGURATION",
        message: `userProperties names ${JSON.stringify(name)}, which Firebase cannot keep as a user property.`,
      });
    }

    return name;
  });
