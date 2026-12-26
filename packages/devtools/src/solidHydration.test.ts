import { TraceProvider } from "@priemskiyyy/trace-solid";
import { createComponent } from "solid-js";
import { getNextElement, hydrate, template } from "solid-js/web";
import { createTrace } from "src/createTrace.fixture";
import { TraceDevtools as SolidDevtools } from "src/solid";
import { expect, test } from "vitest";

const nextMacrotask = () => new Promise((resolve) => setTimeout(resolve, 0));

test("the Solid wrapper mounts the inspector in an application that hydrates server markup", async () => {
  Object.assign(globalThis, {
    _$HY: { events: [], completed: new WeakSet(), r: {}, fe: () => {} },
  });

  const { trace } = createTrace();
  const container = document.body.appendChild(document.createElement("div"));
  const getMain = template("<main>App</main>");

  container.innerHTML = '<main data-hk="0000">App</main>';

  const dispose = hydrate(
    () =>
      createComponent(TraceProvider, {
        trace,
        get children() {
          return [
            createComponent(() => getNextElement(getMain), {}),
            createComponent(SolidDevtools, {}),
          ];
        },
      }),
    container,
  );

  await nextMacrotask();

  expect(container.querySelector("main")?.textContent).toBe("App");
  expect(document.querySelector("[data-trace-devtools]")).not.toBeNull();
  dispose();

  expect(document.querySelector("[data-trace-devtools]")).toBeNull();
  Reflect.deleteProperty(globalThis, "_$HY");
});
