import { init, track } from "@plausible-analytics/tracker";
import { z } from "zod";
import { event, Trace } from "@priemskiyyy/trace";
import type { AnalyticsAdapter } from "@priemskiyyy/trace";
import { plausible } from "@priemskiyyy/trace-plausible";
import { umami } from "@priemskiyyy/trace-umami";

const PropertiesSchema = z.record(z.string(), z.json());

/** What a test asks of the page, in the address after the `#`. */
const JobSchema = z.object({
  /** The website's id at Umami, or null for Plausible. */
  website: z.string().nullable(),
  events: z.array(
    z.object({
      user: z.string().nullable(),
      name: z.string(),
      properties: PropertiesSchema,
    }),
  ),
});

const openUmami = (website: string) =>
  new Promise<AnalyticsAdapter>((resolve) => {
    const script = document.createElement("script");

    script.src = "http://127.0.0.1:4500/script.js";
    script.dataset.websiteId = website;
    script.dataset.autoTrack = "false";

    script.onload = () => {
      resolve(umami({ sdk: window.umami }));
    };

    document.head.append(script);
  });

const openPlausible = (): AnalyticsAdapter => {
  init({
    domain: "trace.test",
    endpoint: "http://127.0.0.1:4510/api/event",
    captureOnLocalhost: true,
    autoCapturePageviews: false,
  });

  return plausible({ sdk: { track } });
};

const { website, events } = JobSchema.parse(
  JSON.parse(decodeURIComponent(location.hash.slice(1))),
);

// Each event carries the page's address, and Plausible refuses one over 2000 bytes.
history.replaceState(null, "", "/");

const trace = new Trace({
  events: Object.fromEntries(
    events.map(({ name }) => [name, event(PropertiesSchema)]),
  ),
  destinations: {
    site: website === null ? openPlausible() : await openUmami(website),
  },
});

const answers = [];

trace.start();

for (const { user, name, properties } of events) {
  if (user !== null) {
    trace.user({ id: user });
  }

  answers.push(await trace.track(name, properties).settled);
}

document.querySelector("output")?.append(JSON.stringify(answers));
