import { expect, mock, test } from "bun:test";
const config = { yandexToken: "account-a" };
const pending: { language: string; resolve: (value: any[]) => void; reject: (error: Error) => void }[] = [];
mock.module("../src/lib/config", () => ({ useConfig: { getState: () => ({ config }) } }));
mock.module("../src/lib/ipc", () => ({ ipc: (_cmd: string, args: any) => new Promise((resolve, reject) => pending.push({ language: args.language, resolve, reject })) }));
const { useStations } = await import("../src/lib/stations");
const station = (title: string) => [{ seed: "genre:rock", category: "genre", title }];

test("a language switch during loading discards the old response and coalesces duplicates", async () => {
  const ru = useStations.getState().load("ru");
  const en = useStations.getState().load("en");
  const enAgain = useStations.getState().load("en");
  expect(pending).toHaveLength(2);
  pending[1].resolve(station("Rock")); await en; await enAgain;
  pending[0].resolve(station("Рок")); await ru;
  expect(useStations.getState().stations[0].title).toBe("Rock");
});
test("changing accounts reloads the catalog and failed refreshes remain retryable", async () => {
  config.yandexToken = "account-b";
  const load = useStations.getState().load("en");
  expect(pending).toHaveLength(3);
  pending[2].resolve(station("New catalog")); await load;
  const refresh = useStations.getState().load("en", true);
  pending[3].reject(new Error("offline")); await refresh;
  expect(useStations.getState().error).toBe(true);
  const retry = useStations.getState().load("en");
  expect(pending).toHaveLength(5);
  pending[4].resolve(station("Recovered")); await retry;
  expect(useStations.getState().stations[0].title).toBe("Recovered");
});

test("an empty successful response is retryable rather than a permanent loading screen",async()=>{
 const empty=useStations.getState().load("en",true);pending[5].resolve([]);await empty;
 expect(useStations.getState().error).toBe(true);
 const retry=useStations.getState().load("en");pending[6].resolve(station("Restored"));await retry;
 expect(useStations.getState().error).toBe(false);
});
