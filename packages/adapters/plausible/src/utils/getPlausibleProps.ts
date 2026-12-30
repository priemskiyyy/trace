import type { MappingLoss, TrackedEvent } from "@priemskiyyy/trace";
import {
  MAX_NAME_BYTES,
  MAX_PROPERTIES,
  MAX_VALUE_BYTES,
} from "src/utils/constants/limits";
import { TIMESTAMP_LOSS } from "src/utils/constants/losses";
import { cutToBytes } from "src/utils/cutToBytes";

export const getPlausibleProps = ({ properties, context }: TrackedEvent) => {
  const props: Record<string, string> = {};
  const losses: MappingLoss[] = [];

  const entries = [
    ...Object.entries(properties).map(([name, value]) => ({
      name,
      value,
      path: `properties.${name}`,
      isShadowed: false,
    })),
    ...Object.entries(context).map(([name, value]) => ({
      name,
      value,
      path: `context.${name}`,
      isShadowed: Object.hasOwn(properties, name),
    })),
  ];

  for (const { name, value, path, isShadowed } of entries) {
    if (isShadowed) {
      losses.push({ path, reason: "omitted" });

      continue;
    }

    if (cutToBytes(name, MAX_NAME_BYTES) !== name) {
      losses.push({ path, reason: "invalid" });

      continue;
    }

    if (
      typeof value !== "string" &&
      typeof value !== "number" &&
      typeof value !== "boolean"
    ) {
      losses.push({ path, reason: "unsupported" });

      continue;
    }

    if (Object.keys(props).length >= MAX_PROPERTIES) {
      losses.push({ path, reason: "truncated" });

      continue;
    }

    if (typeof value !== "string") {
      losses.push({ path, reason: "coerced" });
    }

    const text = String(value);

    props[name] = cutToBytes(text, MAX_VALUE_BYTES);

    if (props[name] !== text) {
      losses.push({ path, reason: "truncated" });
    }
  }

  return { props, losses: [...losses, TIMESTAMP_LOSS] };
};
