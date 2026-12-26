import type { RegisteredTrace } from "src/types/Register";
import type { ComputedRef, InjectionKey } from "vue";

export const TRACE_CONTEXT: InjectionKey<ComputedRef<RegisteredTrace>> =
  Symbol("trace");
