import {
  RESERVED_USER_PROPERTY_NAMES,
  USER_PROPERTY_NAME,
} from "src/utils/constants/names";

export const isUserPropertyName = (name: string) =>
  USER_PROPERTY_NAME.test(name) && !RESERVED_USER_PROPERTY_NAMES.includes(name);
