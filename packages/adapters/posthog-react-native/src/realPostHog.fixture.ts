import { createRequire } from "node:module";
import { dirname } from "node:path";
import type { PostHog as RealPostHog } from "posthog-react-native";
import { onTestFinished, vi } from "vitest";

type Sent = {
  event: string;
  distinct_id: string;
  properties: Record<string, unknown>;
};

const requireHere = createRequire(import.meta.url);

/**
 * The real posthog-react-native 4.77.0 in Node. Only its host is a stub: the
 * `react-native` module it requires, `fetch`, and a storage in memory that a
 * second client can be given, as after a relaunch. `answer` is what PostHog
 * says to each batch, and `changeAppState` tells the client what the operating
 * system would.
 */
export const createRealPostHog = ({
  answer = () => Promise.resolve(200),
  storage = new Map<string, string>(),
  options = {},
}: {
  answer?: () => Promise<number>;
  storage?: Map<string, string>;
  options?: {
    defaultOptIn?: boolean;
    flushAt?: number;
    maxBatchSize?: number;
    fetchRetryCount?: number;
  };
} = {}) => {
  const entry = requireHere.resolve("posthog-react-native");
  const requireClient = createRequire(entry);

  // Each client gets its own copy of the package, or it would keep the host of the one before.
  for (const file of Object.keys(requireClient.cache)) {
    if (file.startsWith(dirname(entry))) {
      Reflect.deleteProperty(requireClient.cache, file);
    }
  }

  const host = requireClient.resolve("react-native");
  const listeners: ((state: string) => void)[] = [];
  const batches: Sent[][] = [];

  Reflect.set(requireClient.cache, host, {
    id: host,
    filename: host,
    loaded: true,
    exports: {
      AppState: {
        currentState: "active",
        addEventListener: (
          _type: string,
          listener: (state: string) => void,
        ) => {
          listeners.push(listener);

          return { remove: () => {} };
        },
      },
      Dimensions: { get: () => ({ height: 1, width: 1 }) },
      Linking: {
        addEventListener: () => ({ remove: () => {} }),
        getInitialURL: () => Promise.resolve(null),
      },
      NativeModules: {},
      Platform: { OS: "ios", constants: {} },
      TurboModuleRegistry: { get: () => null },
    },
  });

  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    if (!url.includes("/batch/")) {
      return new Response("{}", { status: 200 });
    }

    const { batch }: { batch: Sent[] } = JSON.parse(init.body);

    batches.push(batch);

    return new Response("{}", { status: await answer() });
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(requireClient.cache, host);
  });

  // The file, because the package's entry loads its React components too.
  const { PostHog }: { PostHog: typeof RealPostHog } =
    requireClient("./posthog-rn.js");

  const sdk = new PostHog("phc_test", {
    host: "https://posthog.example.test",
    customStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => {
        storage.set(key, value);
      },
    },
    captureAppLifecycleEvents: false,
    disableCompression: true,
    disableRemoteFeatureFlags: true,
    disableSurveys: true,
    preloadFeatureFlags: false,
    ...options,
  });

  const changeAppState = (state: string) => {
    for (const listener of listeners) {
      listener(state);
    }
  };

  return { sdk, batches, changeAppState };
};
